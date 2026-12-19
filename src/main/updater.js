// 자동 업데이트 자리.
// 지금은 아무것도 하지 않아요. 나중에 붙이려면:
//   1) npm install electron-updater
//   2) package.json "build"에 "publish" 설정 추가 (예: GitHub Releases)
//   3) npm run dist 로 만든 설치 파일을 그곳에 올리기
// 그러면 설치된 앱이 켜질 때마다 아래 코드가 새 버전을 확인해요.
const { app } = require('electron');

function setupAutoUpdate() {
  if (!app.isPackaged) return; // 개발 모드에선 확인하지 않음
  let autoUpdater;
  try {
    ({ autoUpdater } = require('electron-updater'));
  } catch {
    return; // 아직 electron-updater 를 설치하지 않음
  }
  autoUpdater.checkForUpdatesAndNotify().catch(() => {});
}

module.exports = { setupAutoUpdate };
