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

The dog lives in a small overlay in the bottom-right corner. Lists and settings open in their own windows.

**On the dog (overlay)**

| Button | What it does |
|---|---|
| ⋮⋮ | Drag to move the dog |
| Focus | Starts a focus session right away, using the length picked in Settings (30/60/90 min or custom 1–240). The dog naps while it runs; click the button again to see the timer or stop. When time's up it wakes up, barks, does a happy zoom and shows what you earned: bond (30 min = +24, 90 min = +72) and treats (1 per 30 min, at least 1) |
| Tasks | A small popover: quick-add a task (Enter), pick your current task, mark tasks done. **Manage tasks** opens the Tasks window |
| Treat | Gives the dog one treat from your pocket. Mood +15 |
| ⚙ | Opens the Settings window |

**Tasks window:** the full list. Add, rename (✎), delete (×), reorder (drag ⋮⋮ or Alt+↑/↓), set the current task, mark done, and see what you completed today. Each finished task gives bond +10 and 1 treat.

**Settings window:** the dog's name, bond, mood, stats and focus history (today, streak, 7-day chart), focus length, look (3D or 2D), size, opacity, bark sound, reset position, show/hide the dog, start with Windows, updates, and Quit.

Both windows also open from the tray menu (**Tasks…**, **Settings…**), along with **Start / stop focus**. There's only ever one of each: opening it again brings the existing one to the front. Everything stays in sync: a change in any window shows up in the others right away.

- **Look:** the dog is 3D by default (Three.js, cartoon shading). Switch to the original 2D dog in Settings → On screen → Look. If the PC has no WebGL, the dog falls back to 2D on its own. The 3D dog draws at most 30 frames a second (15 while asleep) to keep GPU use low.
- Click the dog to pet it (small mood boost).
- Bond never goes down. Mood slowly drops over time (by 1 every 5 min while running, every 15 min while closed, at most 30).
- If you focus with a current task picked, the dog asks "Did you finish it?" when the session ends.
- Clicks on empty areas of the overlay pass through to whatever is behind. Only the dog, the buttons and an open popover catch clicks.
- When the date changes, finished tasks are cleared and unfinished ones stay.
- **Streak:** days in a row with at least one finished focus session. The first session of each streak day gives bonus bond (+5 per day, up to +25). Missing today doesn't break it until the day is over.
- **Start with Windows** only works in the installed app (in dev mode it's greyed out).

## Data

`%APPDATA%\DeskDog\state.json` (dog, tasks, settings, 60 days of focus history) and `window.json` (window position and size). The previous save is kept as `.bak`.

Saves from the earlier Korean version still load. The default dog name and the starter task are switched to English, and everything else is kept.

## Layout

```
src/main/main.js        overlay window, Tasks/Settings windows, shared data store, tray, dev-mode auto reload
src/main/store.js       local JSON storage
src/main/updater.js     auto-update (GitHub Releases)
src/preload.js          the functions exposed to the windows
src/renderer/
  state.js              rules and data helpers, plus DD.sync (talks to the shared store); used by every window
  index.html, app.js    the overlay: dog, button bar, popovers, and the game logic
  dog.js, sound.js      the dog's movement and 2D drawing, the bark
  dog3d.js              the 3D dog (an ES module; loads Three.js from node_modules)
  tasks.html, tasks.js  Tasks window
  settings.html, settings.js  Settings window
  common.css, style.css, window.css  shared styles, overlay styles, window styles
scripts/smoke.js        smoke test
scripts/make-icon.js    draws the icon
```

**How sync works:** the main process holds the one copy of the data and writes it to `state.json`. Each window keeps a local copy, and after every change sends only the top-level keys that changed (`tasks`, `settings`, …). Main merges them and forwards them to the other windows. Game actions, like marking a task done from the Tasks window, are sent to the overlay, which runs the same game logic as before (bond, treat, the dog's reaction).

The rule numbers (bond points, mood changes) are all in `RULES` at the top of `src/renderer/state.js`.

## Smoke test

```powershell
$env:DESKDOG_SMOKE="$env:TEMP\deskdog-shots"; npx electron .; Remove-Item Env:DESKDOG_SMOKE
```

Launches with temporary data and runs 42 checks: the overlay popovers, opening the Tasks and Settings windows (one of each, framed, centered, not on top), sync in both directions (add, rename, reorder, current task, delete, done, opacity, sound, name, focus length, size, stats, history), focus start, finish and rewards, streak, closing and reopening a window, and saving. Saves screenshots as PNG and ends with a pass/fail count.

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
