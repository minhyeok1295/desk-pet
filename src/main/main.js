// DeskDog: main process
// Shows a transparent, frameless, always-on-top window in the bottom-right corner and creates the tray icon.
const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const store = require('./store');
const updater = require('./updater');

const DEV = !app.isPackaged;
const SMOKE = process.env.DESKDOG_SMOKE; // for the smoke test (scripts/smoke.js)
if (SMOKE) app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'deskdog-')));

const ROOT = path.join(__dirname, '..', '..');
const ICON = path.join(ROOT, 'assets', 'icon.png');
const BASE = { w: 340, h: 540 };            // window size at 'Medium' (CSS pixels)
const SCALE = { s: 0.8, m: 1, l: 1.25 };   // Small / Medium / Large
const MARGIN = 12;

let win = null;
let tray = null;
let winCfg = { size: 'm', x: null, y: null };

const sizeOf = s => {
  const k = SCALE[s] || 1;
  return { width: Math.round(BASE.w * k), height: Math.round(BASE.h * k), zoom: k };
};

function defaultPos(width, height) {
  const wa = screen.getPrimaryDisplay().workArea;
  return { x: wa.x + wa.width - width - MARGIN, y: wa.y + wa.height - height };
}

// If the saved position is off-screen now, fall back to the default
function onScreen(b) {
  return screen.getAllDisplays().some(d => {
    const a = d.workArea;
    return b.x + b.width > a.x + 40 && b.x < a.x + a.width - 40 && b.y + b.height > a.y + 40 && b.y < a.y + a.height;
  });
}

function initialBounds() {
  const { width, height } = sizeOf(winCfg.size);
  let b = { width, height, ...defaultPos(width, height) };
  if (winCfg.x != null && winCfg.y != null) {
    const saved = { width, height, x: winCfg.x, y: winCfg.y };
    if (onScreen(saved)) b = saved;
  }
  return b;
}

let saveWinT = null;
function saveWin() {
  clearTimeout(saveWinT);
  saveWinT = setTimeout(() => { try { store.write('window.json', winCfg); } catch {} }, 300);
}

function createWindow() {
  winCfg = { ...winCfg, ...(store.read('window.json', {}) || {}) };
  win = new BrowserWindow({
    ...initialBounds(),
    title: 'DeskDog',
    icon: ICON,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  win.setAlwaysOnTop(true, 'floating');
  win.setIgnoreMouseEvents(true, { forward: true }); // clicks on empty areas pass through
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  win.webContents.on('did-finish-load', () => win.webContents.setZoomFactor(sizeOf(winCfg.size).zoom));
  win.once('ready-to-show', () => win.showInactive());
  win.on('moved', () => {
    const [x, y] = win.getPosition();
    winCfg.x = x; winCfg.y = y; saveWin();
  });
  // Block Ctrl +/- zoom so the layout doesn't break (size is set in Settings)
  win.webContents.on('before-input-event', (e, input) => {
    if (input.control && ['+', '-', '=', '0'].includes(input.key)) e.preventDefault();
  });
  win.on('closed', () => { win = null; });

  if (DEV || SMOKE) {
    win.webContents.on('console-message', e => {
      const { level, message, lineNumber, sourceId } = e;
      if (level === 'error' || level === 'warning' || SMOKE) console.log(`[renderer ${level}] ${message} (${path.basename(sourceId || '')}:${lineNumber})`);
    });
  }
}

function setSize(size) {
  if (!win || !SCALE[size]) return;
  const old = win.getBounds();
  const { width, height, zoom } = sizeOf(size);
  // Resize anchored to the bottom-right corner
  let b = { width, height, x: old.x + old.width - width, y: old.y + old.height - height };
  if (!onScreen(b)) b = { width, height, ...defaultPos(width, height) };
  win.setBounds(b);
  win.webContents.setZoomFactor(zoom);
  winCfg = { ...winCfg, size, x: b.x, y: b.y };
  saveWin();
}

function resetPos() {
  if (!win) return;
  const { width, height } = sizeOf(winCfg.size);
  const p = defaultPos(width, height);
  win.setBounds({ width, height, ...p });
  winCfg.x = p.x; winCfg.y = p.y; saveWin();
  win.showInactive();
}

const send = c => { if (win) { win.showInactive(); win.webContents.send('cmd', c); } };

function createTray() {
  let img = nativeImage.createFromPath(ICON);
  if (!img.isEmpty()) img = img.resize({ width: 32, height: 32 });
  tray = new Tray(img);
  tray.setToolTip('DeskDog');
  const menu = Menu.buildFromTemplate([
    { label: 'Show / hide dog', click: toggle },
    { type: 'separator' },
    { label: 'Focus mode', click: () => send('panel:focus') },
    { label: "Today's tasks", click: () => send('panel:tasks') },
    { label: 'Settings', click: () => send('panel:settings') },
    { label: 'Reset position', click: resetPos },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() },
  ]);
  tray.setContextMenu(menu);
  tray.on('click', toggle);
}

function toggle() {
  if (!win) return;
  if (win.isVisible()) win.hide(); else win.showInactive();
}

/* ---------- Talking to the renderer ---------- */
ipcMain.on('state:load', e => { e.returnValue = store.read('state.json', null); });
ipcMain.on('state:save', (_e, s) => { try { store.write('state.json', s); } catch (err) { console.error(err); } });
ipcMain.on('state:saveSync', (e, s) => { try { store.write('state.json', s); } catch {} e.returnValue = true; });
ipcMain.on('app:info', e => { e.returnValue = { dev: DEV, version: app.getVersion(), dataDir: store.dir() }; });
ipcMain.on('win:ignore', (_e, on) => { if (win) win.setIgnoreMouseEvents(!!on, { forward: true }); });
ipcMain.on('win:size', (_e, s) => setSize(s));
ipcMain.on('win:resetPos', resetPos);
ipcMain.on('win:hide', () => win && win.hide());
ipcMain.on('app:quit', () => app.quit());

// Launch at startup: only the installed app registers itself (dev mode would register electron.exe)
ipcMain.on('login:get', e => {
  e.returnValue = { supported: app.isPackaged, on: app.isPackaged && app.getLoginItemSettings().openAtLogin };
});
ipcMain.on('login:set', (_e, on) => { if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: !!on }); });

// Auto-update
ipcMain.on('update:get', e => { e.returnValue = updater.getStatus(); });
ipcMain.on('update:check', () => updater.check());
ipcMain.on('update:install', () => updater.install());

/* ---------- Dev mode: apply file changes right away ---------- */
function watchDev() {
  let t1, t2;
  fs.watch(path.join(__dirname, '..', 'renderer'), { recursive: true }, () => {
    clearTimeout(t1);
    t1 = setTimeout(() => win && win.webContents.reloadIgnoringCache(), 150);
  });
  const restart = () => { clearTimeout(t2); t2 = setTimeout(() => { app.relaunch(); app.quit(); }, 300); };
  fs.watch(__dirname, { recursive: true }, restart);
  fs.watch(path.join(__dirname, '..', 'preload.js'), restart);
  console.log('Dev mode: editing src/renderer reloads the window; editing src/main or preload.js restarts the app.');
}

/* ---------- Startup ---------- */
if (!SMOKE && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId('com.deskdog.app');
  app.on('second-instance', () => win && win.showInactive());
  app.whenReady().then(() => {
    createWindow();
    if (SMOKE) { require(path.join(ROOT, 'scripts', 'smoke.js'))(win, SMOKE); return; }
    createTray();
    if (DEV) watchDev();
    updater.setupAutoUpdate(st => win && win.webContents.send('update', st));
  });
  app.on('window-all-closed', () => app.quit());
}
