# DeskDog

A focus-buddy dog that lives in the bottom-right corner of your desktop. An Electron app for Windows.

## Running it

In PowerShell, go to this folder:

```powershell
cd $HOME\Desktop\desk-dog
npm start
```

- On a fresh machine, run `npm install` once first. Or double-click `Start DeskDog.cmd`, which installs if needed and starts the app.
- To quit: Settings (⚙) → Quit, or the dog icon in the system tray → Quit.
- In dev mode (`npm start`), saving a file in `src/renderer` reloads the window right away, and saving `src/main` or `src/preload.js` restarts the app. Focus mode also shows a `10 sec` test option.

## Building an installer

```powershell
npm run dist
```

This creates `dist\DeskDog Setup 0.1.0.exe`. Running it installs the app and adds "DeskDog" to the Start menu.

## How to use it

| Button | What it does |
|---|---|
| ⋮⋮ | Drag to move the dog |
| Focus | 30/60/90-minute focus mode, or **Custom** for any length from 1 to 240 minutes. The dog naps quietly while it runs, then wakes up, barks and does a happy zoom when time's up. Each finished session gives bond (30 min = +24, 90 min = +72) and treats (1 per 30 min, at least 1). The panel shows today's total, your streak and a 7-day chart |
| Tasks | Add today's tasks, click one to make it your current task, ✎ to rename, drag ⋮⋮ (or Alt+↑/↓) to reorder, mark it done. Each finished task gives bond +10 and 1 treat |
| Treat | Gives the dog one treat from your pocket. Mood +15 |
| ⚙ | Bond and mood, name, size, opacity, sound, start with Windows, updates, reset position, hide, quit |

- Click the dog to pet it (small mood boost).
- Bond never goes down. Mood slowly drops over time (by 1 every 5 min while running, every 15 min while closed, at most 30).
- If you focus with a current task picked, the dog asks "Did you finish it?" when the session ends.
- Clicks on empty areas pass through to whatever is behind. Only the dog, the buttons and an open panel catch clicks.
- When the date changes, finished tasks are cleared and unfinished ones stay.
- **Streak:** days in a row with at least one finished focus session. The first session of each streak day gives bonus bond (+5 per day, up to +25). Missing today doesn't break it until the day is over.
- **Start with Windows** only works in the installed app (in dev mode it's greyed out).

## Data

`%APPDATA%\DeskDog\state.json` (dog, tasks, settings, 60 days of focus history) and `window.json` (window position and size). The previous save is kept as `.bak`.

Saves from the earlier Korean version still load. The default dog name and the starter task are switched to English, and everything else is kept.

## Layout

```
src/main/main.js      window, tray, dev-mode auto reload
src/main/store.js     local JSON storage
src/main/updater.js   placeholder for auto-update (off for now)
src/preload.js        the functions exposed to the renderer
src/renderer/         UI: state.js (rules) dog.js (the dog) sound.js (bark) app.js (buttons and panels)
scripts/smoke.js      smoke test
scripts/make-icon.js  draws the icon
```

The rule numbers (bond points, mood changes) are all in `RULES` at the top of `src/renderer/state.js`.

## Smoke test

```powershell
$env:DESKDOG_SMOKE="$env:TEMP\deskdog-shots"; npx electron .; Remove-Item Env:DESKDOG_SMOKE
```

Launches with temporary data and checks editing, reordering and completing tasks, giving a treat, focus start, finish and rewards, history and streak, the Settings rows, resizing and saving. Saves screenshots as PNG.

## Auto-update

The installed app checks GitHub Releases at startup and every 6 hours. It downloads a new version in the background, and Settings then shows **Restart** (it also installs on the next quit). In dev mode, or until a repo is set, Settings shows "Off in dev mode" or "Not set up yet".

One-time setup:

1. Create a GitHub repo and push this project to it (done: `minhyeok1295/desk-pet`).
2. In `package.json`, `build.publish` points at that repo (owner `minhyeok1295`, repo `desk-pet`).
3. Create a GitHub token that can write to the repo (fine-grained: *Contents: Read and write*).

Publishing a version:

```powershell
# 1. bump "version" in package.json (e.g. 0.1.0 -> 0.2.0)
$env:GH_TOKEN="<your token>"; npm run release
```

This builds the installer and uploads it to a draft release on GitHub. Publish the draft on GitHub, and installed apps pick it up on their next check. The repo must be public for installed apps to download updates (a private repo needs a token in every app, which isn't safe to ship).
