// Auto-update via electron-updater + GitHub Releases.
// Only runs in the installed app, and only once "build.publish" in package.json
// points at a real GitHub repo (owner is not the placeholder).
// Publishing a new version: bump "version" in package.json, then
//   $env:GH_TOKEN="<token with repo access>"; npm run release
// Installed apps find it on their next check, download it in the background,
// and offer "Restart to update" in Settings.
const { app } = require('electron');
const path = require('path');

const CHECK_EVERY_MS = 6 * 60 * 60 * 1000; // every 6 hours while running

let status = { state: 'off', reason: 'dev' }; // off | checking | latest | downloading | ready | error
let notify = () => {};
let updater = null;

function set(s) { status = s; notify(status); }

function configured() {
  try {
    const pub = require(path.join(__dirname, '..', '..', 'package.json')).build.publish;
    return !!(pub && pub.owner && !/^YOUR_/.test(pub.owner));
  } catch { return false; }
}

function setupAutoUpdate(onStatus) {
  notify = onStatus || notify;
  if (!app.isPackaged) return set({ state: 'off', reason: 'dev' });
  if (!configured()) return set({ state: 'off', reason: 'unconfigured' });
  try {
    ({ autoUpdater: updater } = require('electron-updater'));
  } catch {
    return set({ state: 'off', reason: 'missing' });
  }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.on('checking-for-update', () => set({ state: 'checking' }));
  updater.on('update-not-available', () => set({ state: 'latest', at: Date.now() }));
  updater.on('update-available', i => set({ state: 'downloading', version: i.version, pct: 0 }));
  updater.on('download-progress', p => set({ ...status, state: 'downloading', pct: Math.round(p.percent) }));
  updater.on('update-downloaded', i => set({ state: 'ready', version: i.version }));
  updater.on('error', e => set({ state: 'error', message: String((e && e.message) || e).split('\n')[0] }));
  check();
  setInterval(check, CHECK_EVERY_MS);
}

function check() {
  if (!updater || status.state === 'downloading' || status.state === 'ready') return;
  updater.checkForUpdates().catch(() => {}); // failures arrive through the 'error' event
}

function install() {
  if (updater && status.state === 'ready') updater.quitAndInstall();
}

module.exports = { setupAutoUpdate, check, install, getStatus: () => status };
