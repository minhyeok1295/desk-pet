// 옆자리 강아지: 메인 프로세스
// 투명·테두리 없음·항상 위 창을 오른쪽 아래에 띄우고, 트레이 아이콘을 만든다.
const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const store = require('./store');
const { setupAutoUpdate } = require('./updater');

const DEV = !app.isPackaged;
const SMOKE = process.env.DESKDOG_SMOKE; // 자동 점검용 (scripts/smoke.js)
if (SMOKE) app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'deskdog-')));

const ROOT = path.join(__dirname, '..', '..');
const ICON = path.join(ROOT, 'assets', 'icon.png');
const BASE = { w: 340, h: 500 };            // '보통' 크기일 때 창 크기 (CSS 픽셀)
const SCALE = { s: 0.8, m: 1, l: 1.25 };   // 작게 / 보통 / 크게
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

// 저장된 위치가 지금 화면 밖이면 기본 위치로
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
    title: '옆자리 강아지',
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
  win.setIgnoreMouseEvents(true, { forward: true }); // 빈 곳은 클릭이 뒤로 통과
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  win.webContents.on('did-finish-load', () => win.webContents.setZoomFactor(sizeOf(winCfg.size).zoom));
  win.once('ready-to-show', () => win.showInactive());
  win.on('moved', () => {
    const [x, y] = win.getPosition();
    winCfg.x = x; winCfg.y = y; saveWin();
  });
  // Ctrl +/- 확대·축소로 비율이 틀어지지 않게 막음 (크기는 설정에서)
  win.webContents.on('before-input-event', (e, input) => {
    if (input.control && ['+', '-', '=', '0'].includes(input.key)) e.preventDefault();
  });
  win.on('closed', () => { win = null; });

  if (DEV || SMOKE) {
    win.webContents.on('console-message', e => {
      const { level, message, lineNumber, sourceId } = e;
      if (level === 'error' || level === 'warning' || SMOKE) console.log(`[화면 ${level}] ${message} (${path.basename(sourceId || '')}:${lineNumber})`);
    });
  }
}

function setSize(size) {
  if (!win || !SCALE[size]) return;
  const old = win.getBounds();
  const { width, height, zoom } = sizeOf(size);
  // 오른쪽 아래 모서리를 기준으로 크기를 바꿈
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
  tray.setToolTip('옆자리 강아지');
  const menu = Menu.buildFromTemplate([
    { label: '강아지 보이기 / 숨기기', click: toggle },
    { type: 'separator' },
    { label: '집중 모드', click: () => send('panel:focus') },
    { label: '오늘 할 일', click: () => send('panel:tasks') },
    { label: '설정', click: () => send('panel:settings') },
    { label: '위치 초기화', click: resetPos },
    { type: 'separator' },
    { label: '종료', click: () => app.quit() },
  ]);
  tray.setContextMenu(menu);
  tray.on('click', toggle);
}

function toggle() {
  if (!win) return;
  if (win.isVisible()) win.hide(); else win.showInactive();
}

/* ---------- 화면과 주고받기 ---------- */
ipcMain.on('state:load', e => { e.returnValue = store.read('state.json', null); });
ipcMain.on('state:save', (_e, s) => { try { store.write('state.json', s); } catch (err) { console.error(err); } });
ipcMain.on('state:saveSync', (e, s) => { try { store.write('state.json', s); } catch {} e.returnValue = true; });
ipcMain.on('app:info', e => { e.returnValue = { dev: DEV, version: app.getVersion(), dataDir: store.dir() }; });
ipcMain.on('win:ignore', (_e, on) => { if (win) win.setIgnoreMouseEvents(!!on, { forward: true }); });
ipcMain.on('win:size', (_e, s) => setSize(s));
ipcMain.on('win:resetPos', resetPos);
ipcMain.on('win:hide', () => win && win.hide());
ipcMain.on('app:quit', () => app.quit());

/* ---------- 개발 모드: 파일을 고치면 바로 반영 ---------- */
function watchDev() {
  let t1, t2;
  fs.watch(path.join(__dirname, '..', 'renderer'), { recursive: true }, () => {
    clearTimeout(t1);
    t1 = setTimeout(() => win && win.webContents.reloadIgnoringCache(), 150);
  });
  const restart = () => { clearTimeout(t2); t2 = setTimeout(() => { app.relaunch(); app.quit(); }, 300); };
  fs.watch(__dirname, { recursive: true }, restart);
  fs.watch(path.join(__dirname, '..', 'preload.js'), restart);
  console.log('개발 모드: src/renderer 를 고치면 화면이 새로고침되고, src/main 이나 preload.js 를 고치면 앱이 다시 켜져요.');
}

/* ---------- 시작 ---------- */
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
    setupAutoUpdate();
  });
  app.on('window-all-closed', () => app.quit());
}
