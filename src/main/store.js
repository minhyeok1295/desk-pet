// Local storage: JSON files under %APPDATA%\DeskDog.
// state.json  = dog, tasks, settings (owned by the renderer)
// window.json = window position and size (owned by the main process)
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

const file = name => path.join(app.getPath('userData'), name);

function read(name, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file(name), 'utf8'));
  } catch {
    // If the main file is corrupt, use the previous backup
    try { return JSON.parse(fs.readFileSync(file(name) + '.bak', 'utf8')); } catch { return fallback; }
  }
}

function write(name, data) {
  const f = file(name);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
  try { fs.copyFileSync(f, f + '.bak'); } catch { /* doesn't exist the first time */ }
  fs.renameSync(tmp, f);
}

module.exports = { read, write, dir: () => app.getPath('userData') };
