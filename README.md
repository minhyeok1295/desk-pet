# 옆자리 강아지 (DeskDog)

바탕화면 오른쪽 아래에 사는 집중 도우미 강아지. Windows용 Electron 앱.

## 실행하기

PowerShell에서 이 폴더로 이동한 뒤:

```powershell
cd $HOME\Desktop\desk-dog
npm start
```

- 처음 받은 컴퓨터라면 먼저 `npm install` 한 번.
- 끄기: 설정(⚙) → 종료, 또는 작업 표시줄 오른쪽 트레이의 강아지 아이콘 → 종료.
- 개발 모드(`npm start`)에서는 `src/renderer` 파일을 저장하면 화면이 바로 새로고침되고, `src/main`이나 `src/preload.js`를 저장하면 앱이 다시 켜져요. 집중 시간에 `10초` 시험용 버튼도 보여요.

## 설치 파일 만들기

```powershell
npm run dist
```

`dist\DeskDog Setup 0.1.0.exe` 가 생겨요. 실행하면 설치되고 시작 메뉴에 ‘옆자리 강아지’가 생겨요.

## 쓰는 법

| 버튼 | 하는 일 |
|---|---|
| ⋮⋮ | 끌어서 위치 옮기기 |
| 집중 | 15/25/50분 집중 모드. 켜면 강아지가 조용히 자고, 끝나면 깨어나 멍멍 짖어요. 친밀도 상승 (25분 = +20) |
| 할 일 | 오늘 할 일 추가, 이름을 눌러 ‘지금 하는 일’ 고르기, 완료. 완료하면 친밀도 +10, 간식 +1 |
| 간식 | 주머니에 모인 간식을 하나 줘요. 기분 +15 |
| ⚙ | 친밀도·기분 보기, 이름, 크기, 투명도, 소리, 위치 초기화, 숨기기, 종료 |

- 강아지를 누르면 쓰다듬어요 (기분 조금 상승).
- 친밀도는 절대 줄지 않아요. 기분은 시간이 지나면 조금씩 내려가요 (켜져 있을 때 5분에 1, 꺼져 있을 때 15분에 1, 최대 30).
- ‘지금 하는 일’을 고른 채 집중하면, 집중이 끝날 때 “다 끝냈어요?” 하고 물어봐요.
- 빈 곳은 클릭이 뒤로 통과해요. 강아지·버튼·열린 패널만 눌려요.
- 날짜가 바뀌면 끝낸 할 일은 정리되고, 못 끝낸 일은 남아요.

## 데이터

`%APPDATA%\DeskDog\state.json` (강아지·할 일·설정), `window.json` (창 위치·크기). 직전 저장본은 `.bak`.

## 구조

```
src/main/main.js      창, 트레이, 개발 모드 자동 반영
src/main/store.js     로컬 JSON 저장
src/main/updater.js   자동 업데이트 자리 (지금은 꺼짐)
src/preload.js        화면에 열어 주는 기능 목록
src/renderer/         화면: state.js(규칙) dog.js(강아지) sound.js(짖는 소리) app.js(버튼·패널)
scripts/smoke.js      자동 점검
scripts/make-icon.js  아이콘 그리기
```

규칙 숫자(경험치, 기분 변화)는 `src/renderer/state.js` 맨 위 `RULES`에 모여 있어요.

## 자동 점검

```powershell
$env:DESKDOG_SMOKE="$env:TEMP\deskdog-shots"; npx electron .; Remove-Item Env:DESKDOG_SMOKE
```

임시 데이터로 띄워서 할 일 완료, 간식, 집중 시작/끝, 크기 변경, 저장을 확인하고 화면을 PNG로 남겨요.

## 나중에 자동 업데이트 붙이기

1. `npm install electron-updater`
2. `package.json`의 `build`에 `publish` 설정 추가 (예: GitHub Releases)
3. `npm run dist`로 만든 파일을 그곳에 올리기

`src/main/updater.js`가 이미 설치된 앱에서만 새 버전을 확인하도록 준비돼 있어요.
