// 로컬 저장소: %APPDATA%\DeskDog 아래 JSON 파일.
// state.json  = 강아지·할 일·설정 (화면이 관리)
// window.json = 창 위치·크기 (메인 프로세스가 관리)
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

const file = name => path.join(app.getPath('userData'), name);

function read(name, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file(name), 'utf8'));
  } catch {
    // 본 파일이 깨졌으면 직전 백업으로
    try { return JSON.parse(fs.readFileSync(file(name) + '.bak', 'utf8')); } catch { return fallback; }
  }
}

function write(name, data) {
  const f = file(name);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
  try { fs.copyFileSync(f, f + '.bak'); } catch { /* 처음엔 없음 */ }
  fs.renameSync(tmp, f);
}

module.exports = { read, write, dir: () => app.getPath('userData') };
