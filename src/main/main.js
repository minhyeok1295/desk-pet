// DeskDog: main process
// - The overlay: a transparent, frameless, always-on-top window in the bottom-right corner (dog + button bar)
// - The Tasks and Settings windows: normal framed windows, one of each at most
// - The shared data store: every window reads it and sends changes here; changes are forwarded to the others
// - The tray icon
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

let win = null; // the overlay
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
  // On Windows only the 'pop-up-menu' and 'screen-saver' levels really keep a window on top
  // ('floating' looks right but leaves it under other windows); 'pop-up-menu' is the milder one.
  win.setAlwaysOnTop(true, 'pop-up-menu');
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
  logConsole(win, 'overlay');
}

function logConsole(w, name) {
  if (!DEV && !SMOKE) return;
  w.webContents.on('console-message', e => {
    const { level, message, lineNumber, sourceId } = e;
    if (level === 'error' || level === 'warning' || SMOKE) console.log(`[${name} ${level}] ${message} (${path.basename(sourceId || '')}:${lineNumber})`);
  });
}

/* ---------- Tasks and Settings windows ---------- */
const WINDOWS = {
  tasks: { file: 'tasks.html', width: 440, height: 600, minWidth: 360, minHeight: 380 },
  settings: { file: 'settings.html', width: 440, height: 720, minWidth: 380, minHeight: 420 },
};
const wins = { tasks: null, settings: null };

// Open a window, or bring it to the front if it's already open (one of each at most)
function openWindow(kind) {
  const spec = WINDOWS[kind];
  if (!spec) return null;
  let w = wins[kind];
  if (w && !w.isDestroyed()) {
    if (w.isMinimized()) w.restore();
    w.show(); w.focus();
    return w;
  }
  w = wins[kind] = new BrowserWindow({
    width: spec.width, height: spec.height, minWidth: spec.minWidth, minHeight: spec.minHeight,
    center: true,
    icon: ICON,
    show: false,
    backgroundColor: '#fff7ea',
    alwaysOnTop: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  w.removeMenu();
  w.loadFile(path.join(__dirname, '..', 'renderer', spec.file));
  w.once('ready-to-show', () => { w.show(); w.focus(); });
  w.on('closed', () => { if (wins[kind] === w) wins[kind] = null; });
  logConsole(w, kind);
  return w;
}

/* ---------- Shared data store ---------- */
let state = null; // the one copy everyone syncs with; written to state.json
let flushT = null;
function flushState() {
  clearTimeout(flushT);
  if (state) { try { store.write('state.json', state); } catch (err) { console.error(err); } }
}
// Merge the changed top-level keys and forward them to every other window
function applyPatch(sender, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return;
  state = { ...(state || {}), ...patch };
  clearTimeout(flushT);
  flushT = setTimeout(flushState, 300);
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed() && w.webContents !== sender) w.webContents.send('state:changed', patch);
  }
}
const broadcast = (ch, ...args) => BrowserWindow.getAllWindows().forEach(w => !w.isDestroyed() && w.webContents.send(ch, ...args));
// Game actions (complete a task, start/stop focus) run in the overlay, which owns the game logic
const actOnDog = (type, payload) => { if (win) win.webContents.send('action', type, payload); };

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


function createTray() {
  let img = nativeImage.createFromPath(ICON);
  if (!img.isEmpty()) img = img.resize({ width: 32, height: 32 });
  tray = new Tray(img);
  tray.setToolTip('DeskDog');
  const menu = Menu.buildFromTemplate([
    { label: 'Show / hide dog', click: toggle },
    { type: 'separator' },
    { label: 'Start / stop focus', click: () => { if (win) win.showInactive(); actOnDog('focus:toggle'); } },
    { label: 'Tasks…', click: () => openWindow('tasks') },
    { label: 'Settings…', click: () => openWindow('settings') },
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
ipcMain.on('state:get', e => { e.returnValue = state; });
ipcMain.on('state:patch', (e, p) => applyPatch(e.sender, p));
ipcMain.on('state:patchSync', (e, p) => { applyPatch(e.sender, p); flushState(); e.returnValue = true; });
ipcMain.on('act', (_e, type, payload) => actOnDog(type, payload));
ipcMain.on('win:open', (_e, kind) => openWindow(kind));
ipcMain.on('win:toggle', () => toggle());
ipcMain.on('app:info', e => { e.returnValue = { dev: DEV, version: app.getVersion(), dataDir: store.dir() }; });
ipcMain.on('win:ignore', (e, on) => { if (win && e.sender === win.webContents) win.setIgnoreMouseEvents(!!on, { forward: true }); });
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
    t1 = setTimeout(() => BrowserWindow.getAllWindows().forEach(w => w.webContents.reloadIgnoringCache()), 150);
  });
  const restart = () => { clearTimeout(t2); t2 = setTimeout(() => { app.relaunch(); app.quit(); }, 300); };
  fs.watch(__dirname, { recursive: true }, restart);
  fs.watch(path.join(__dirname, '..', 'preload.js'), restart);
  console.log('Dev mode: editing src/renderer reloads the windows; editing src/main or preload.js restarts the app.');
}

/* ---------- Startup ---------- */
if (!SMOKE && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId('com.deskdog.app');
  app.on('second-instance', () => win && win.showInactive());
  app.whenReady().then(() => {
    state = store.read('state.json', null);
    createWindow();
    if (SMOKE) { require(path.join(ROOT, 'scripts', 'smoke.js'))({ overlay: win, openWindow, wins, WINDOWS }, SMOKE); return; }
    createTray();
    if (DEV) watchDev();
    updater.setupAutoUpdate(st => broadcast('update', st));
  });
  app.on('before-quit', flushState);
  app.on('window-all-closed', () => app.quit());
}
