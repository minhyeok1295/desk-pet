// Smoke test: launch the app with temp data, click through the main flows in the overlay
// and the Tasks/Settings windows, check that data syncs between them, and save screenshots.
// Example:  $env:DESKDOG_SMOKE="C:\temp\shots"; npx electron .
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, screen } = require('electron');

module.exports = ({ overlay, openWindow, wins }, outDir) => {
  fs.mkdirSync(outDir, { recursive: true });
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const run = (w, code) => w.webContents.executeJavaScript(`(() => { ${code} })()`);
  const val = (w, expr) => w.webContents.executeJavaScript(`(${expr})`);
  const ov = expr => val(overlay, expr);
  const shot = async (w, name) => {
    const img = await w.webContents.capturePage();
    fs.writeFileSync(path.join(outDir, name + '.png'), img.toPNG());
    console.log('[smoke] saved', name);
  };
  let pass = 0, fail = 0;
  const check = (label, ok) => { ok ? pass++ : fail++; console.log(`[smoke] ${ok ? 'PASS' : 'FAIL'}: ${label}`); };
  // Poll until fn() is truthy (sync across windows is async), or give up
  const until = async (fn, ms = 2000) => {
    const t0 = Date.now();
    for (;;) {
      try { const v = await fn(); if (v) return v; } catch {}
      if (Date.now() - t0 > ms) return false;
      await wait(50);
    }
  };
  const loaded = w => new Promise(r => (w.webContents.isLoading() ? w.webContents.once('did-finish-load', r) : r()));
  const S = (w, expr) => val(w, `(S => ${expr})(DD.__test.S)`);

  overlay.webContents.once('did-finish-load', async () => {
    try {
      await wait(1500);
      await shot(overlay, '01-overlay-idle');

      /* ---------- 3D dog (the default look) ---------- */
      check('3D look is on and drawing', await until(() => ov(`DD.dogLook() === '3d' && !document.getElementById('dog3d').hidden`), 4000));
      check('3D: click area still in the SVG layer', await ov(`!!document.querySelector('#dogsvg .hit rect')`));
      // One screenshot per pose, for a visual check
      for (const [mode, extra] of [['sit', ''], ['walk', 'd.x = 80; d.target = 300; d.dir = 1;'], ['sniff', ''], ['stretch', ''], ['bark', ''], ['sleep', ''], ['zoom', 'd.x = 260; d.target = 40; d.dir = -1;']]) {
        await run(overlay, `const d = DD.dog; d.mode = '${mode}'; d.t = 99; ${extra}`);
        await wait(mode === 'walk' || mode === 'zoom' ? 450 : 900);
        await shot(overlay, `00-3d-${mode}`);
      }
      await run(overlay, `const d = DD.dog; d.mode = 'sit'; d.t = 2; d.heart = 2; d.eat = 1.5;`);
      await wait(600);
      await shot(overlay, '00-3d-eat-heart');
      /* ---------- Overlay keeps only the dog and the bar ---------- */
      check('Overlay: no settings panel or extra forms', await ov(`!document.getElementById('pSet') && !document.getElementById('name') && document.querySelectorAll('form').length === 1`));
      check('Overlay: bar has grip, Focus, Tasks, Treat, Settings', await ov(`['bFocus','bTasks','bTreat','bSet'].every(id => document.getElementById(id)) && !!document.querySelector('#bar .grip')`));

      /* ---------- Tasks popover: quick add, pick, done ---------- */
      await run(overlay, `document.getElementById('bTasks').click();
        const i = document.getElementById('addInput');
        for (const t of ['Reply to emails', 'Draft the proposal']) { i.value = t; document.getElementById('addForm').requestSubmit(); }
        document.querySelector('[data-pick="2"]').click();`);
      await wait(300);
      check('Popover: quick add + pick current', (await S(overlay, `S.tasks.length === 3 && S.cur === 2`)));
      await shot(overlay, '02-overlay-tasks-popover');

      const b0 = JSON.parse(await S(overlay, `JSON.stringify({ xp: S.xp, p: S.pocket })`));
      await run(overlay, `document.querySelector('#list [data-ok="1"]').click()`);
      const b1 = JSON.parse(await S(overlay, `JSON.stringify({ xp: S.xp, p: S.pocket, d: S.tasks.find(t => t.id === 1).d })`));
      check('Complete task → bond +10, treat +1', b1.xp === b0.xp + 10 && b1.p === b0.p + 1 && b1.d === true);

      await run(overlay, `DD.__test.openPanel(null); DD.__test.S.mood = 40; document.getElementById('bTreat').click();`);
      await wait(2500);
      const fed = JSON.parse(await S(overlay, `JSON.stringify({ p: S.pocket, m: S.mood })`));
      check('Give treat → pocket -1, mood +15', fed.p === 0 && fed.m === 55);

      /* ---------- Opening windows ---------- */
      await run(overlay, `document.getElementById('bTasks').click(); document.getElementById('manage').click();`);
      const tw = await until(() => wins.tasks && wins.tasks.isVisible() && wins.tasks);
      check('"Manage tasks" opens the Tasks window', !!tw);
      await loaded(tw);
      await until(() => val(tw, `!!(window.DD && DD.__test)`));
      check('Tasks popover closes after Manage tasks', await ov(`document.getElementById('pTasks').hidden`));

      await run(overlay, `document.getElementById('bSet').click()`);
      const sw = await until(() => wins.settings && wins.settings.isVisible() && wins.settings);
      check('⚙ opens the Settings window', !!sw);
      await loaded(sw);
      await until(() => val(sw, `!!(window.DD && DD.__test)`));

      const wa = screen.getPrimaryDisplay().workArea;
      const centered = w => { const b = w.getBounds(); return Math.abs(b.x + b.width / 2 - (wa.x + wa.width / 2)) <= 2 && Math.abs(b.y + b.height / 2 - (wa.y + wa.height / 2)) <= 2; };
      check('Windows: framed (not transparent), not always-on-top, centered', !tw.isAlwaysOnTop() && !sw.isAlwaysOnTop() && centered(tw) && centered(sw) && overlay.isAlwaysOnTop());
      check('Window titles', tw.getTitle() === 'DeskDog — Tasks' && sw.getTitle() === 'DeskDog — Settings');

      // Opening again (overlay button, then the function the tray menu uses) reuses the same windows
      const ids = [tw.id, sw.id];
      await run(overlay, `document.getElementById('bSet').click(); window.desk.openWindow('tasks');`);
      await wait(400);
      openWindow('tasks'); openWindow('settings');
      await wait(300);
      check('Only one of each window (3 windows total)', BrowserWindow.getAllWindows().length === 3 && wins.tasks.id === ids[0] && wins.settings.id === ids[1]);
      wins.tasks.minimize();
      await wait(400);
      openWindow('tasks');
      await wait(400);
      check('Opening a minimized window restores and focuses it', !wins.tasks.isMinimized() && wins.tasks.isVisible());

      /* ---------- Sync: Tasks window ⇄ overlay ---------- */
      await run(tw, `DD.__test.addTask('Write tests')`);
      check('Tasks window add → overlay sees it', await until(() => S(overlay, `S.tasks.some(t => t.t === 'Write tests')`)));
      check('Overlay bar count updates', await until(() => ov(`document.getElementById('bTasks').textContent === 'Tasks 3'`)));

      await run(overlay, `document.getElementById('bTasks').click(); const i = document.getElementById('addInput'); i.value = 'Call the vet'; document.getElementById('addForm').requestSubmit(); DD.__test.openPanel(null);`);
      check('Overlay quick add → Tasks window list updates', await until(() => val(tw, `[...document.querySelectorAll('#list .pick')].some(b => b.textContent === 'Call the vet')`)));

      await run(tw, `DD.__test.startEdit(3); const e = document.querySelector('#list input.editing'); e.value = 'Draft the Q1 proposal';
        e.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));`);
      check('Rename in Tasks window → overlay', await until(() => S(overlay, `S.tasks.find(t => t.id === 3).t === 'Draft the Q1 proposal'`)));

      await run(tw, `DD.__test.moveTask(5, 2, false)`); // "Call the vet" to the top of the open tasks
      const order1 = await until(() => S(overlay, `S.tasks.filter(t => !t.d).map(t => t.id).join(',') === '5,2,3,4' && '5,2,3,4'`));
      await run(tw, `document.querySelector('[data-pick="5"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }))`);
      const order2 = await until(() => S(overlay, `S.tasks.filter(t => !t.d).map(t => t.id).join(',') === '2,5,3,4' && '2,5,3,4'`));
      check('Reorder (drag + Alt+↓) in Tasks window → overlay order', order1 && order2);

      await run(tw, `DD.__test.pickTask(3)`);
      check('Set current task in Tasks window → overlay', await until(() => S(overlay, `S.cur === 3`)));

      await run(tw, `DD.__test.deleteTask(5)`);
      check('Delete in Tasks window → overlay', await until(() => S(overlay, `!S.tasks.some(t => t.id === 5)`)));

      const c0 = JSON.parse(await S(overlay, `JSON.stringify({ xp: S.xp, p: S.pocket })`));
      await run(tw, `document.querySelector('#list [data-ok="4"]').click()`);
      const c1 = await until(async () => { const v = JSON.parse(await S(overlay, `JSON.stringify({ xp: S.xp, p: S.pocket, d: S.tasks.find(t => t.id === 4).d })`)); return v.d && v; });
      check('Done in Tasks window → overlay runs game logic (bond +10, treat +1)', c1 && c1.xp === c0.xp + 10 && c1.p === c0.p + 1);
      check('Tasks window shows it under Completed today', await until(() => val(tw, `[...document.querySelectorAll('#doneList .pick')].some(b => b.textContent === 'Write tests') && document.getElementById('doneCount').textContent === '· 2'`)));
      await shot(tw, '03-tasks-window');

      /* ---------- Sync: Settings window → overlay ---------- */
      await run(sw, `const o = document.getElementById('op'); o.value = 50; o.dispatchEvent(new Event('input'));`);
      check('Opacity 50% → overlay', await until(() => ov(`getComputedStyle(document.documentElement).getPropertyValue('--op').trim() === '0.5'`)));
      await run(sw, `document.querySelector('[data-look="2d"]').click()`);
      check('Look 2D → overlay hides the 3D canvas and draws the SVG dog', await until(() => ov(`DD.dogLook() === '2d' && document.getElementById('dog3d').hidden && document.querySelectorAll('#dogsvg .hit :is(ellipse, circle, path)').length > 4`)));
      await shot(overlay, '00-2d-look');
      await run(sw, `document.querySelector('[data-look="3d"]').click()`);
      check('Look 3D → overlay back to 3D', await until(() => ov(`DD.dogLook() === '3d' && !document.getElementById('dog3d').hidden`)));
      await run(sw, `document.getElementById('sound').click()`);
      check('Sound off → overlay', await until(() => S(overlay, `S.settings.sound === false`)));
      await run(sw, `document.getElementById('sound').click()`);
      await run(sw, `const n = document.getElementById('name'); n.value = 'Mochi'; n.dispatchEvent(new Event('change'));`);
      check('Rename dog → overlay', await until(() => S(overlay, `S.name === 'Mochi'`)));

      check('Focus lengths: 30/60/90 + Custom', await val(sw, `[...document.querySelectorAll('#lens button')].map(b => b.textContent).join('|')`) === '10 sec|30 min|60 min|90 min|Custom');
      await run(sw, `document.querySelector('[data-len="custom"]').click(); const c = document.getElementById('customMin'); c.value = '45'; c.dispatchEvent(new Event('change'));`);
      check('Custom 45 min → overlay bar says Focus 45m', await until(() => ov(`document.getElementById('bFocus').textContent === 'Focus 45m'`)));
      await run(sw, `const c = document.getElementById('customMin'); c.value = '999'; c.dispatchEvent(new Event('change'));`);
      check('Custom clamps to 240', await until(() => S(overlay, `S.focusLen === 240`)));
      await run(sw, `document.querySelector('[data-len="${10 / 60}"]').click()`);
      check('10 sec preset → overlay bar', await until(() => ov(`document.getElementById('bFocus').textContent === 'Focus 10s'`)));

      await run(sw, `document.querySelector('[data-size="l"]').click()`);
      await wait(800);
      const [w, h] = overlay.getSize();
      check(`Size Large → overlay window ${w}x${h}`, w === 425 && h === 675);
      await run(sw, `document.querySelector('[data-size="m"]').click()`);
      await wait(500);

      // Overlay → Settings: a treat changes mood/stats, Settings shows it
      await S(overlay, `S.pocket`).then(async p => { if (!p) await run(overlay, `DD.__test.S.pocket = 1; DD.__test.save();`); });
      await run(overlay, `document.getElementById('bTreat').click()`);
      check('Overlay treat → Settings stats update', await until(() => val(sw, `/2 treats/.test(document.getElementById('statTxt').textContent)`), 4000));

      /* ---------- Focus (unchanged behavior, new entry point) ---------- */
      await run(overlay, `DD.__test.openPanel(null); document.getElementById('bFocus').click();`);
      await wait(1200);
      check('Focus button starts focus → dog sleeps', await ov(`DD.dog.mode === 'sleep' && !!DD.__test.S.focus`));
      await run(overlay, `document.getElementById('bFocus').click()`);
      await wait(200);
      check('Focus button while running → timer popover with Stop', await ov(`!document.getElementById('pFocus').hidden && !document.getElementById('fRun').hidden`));
      await shot(overlay, '04-overlay-focus-running');
      const f0 = JSON.parse(await S(overlay, `JSON.stringify({ xp: S.xp, p: S.pocket })`));
      await wait(10000);
      const fin = JSON.parse(await S(overlay, `JSON.stringify({ f: S.focus, xp: S.xp, p: S.pocket, h: S.history[DD.today()], open: !document.getElementById('pFocus').hidden, ask: !document.getElementById('fAsk').hidden })`));
      check('Focus ends → wakes, bond +5, treat +1, asks if done', fin.f === null && fin.xp === f0.xp + 5 && fin.p === f0.p + 1 && fin.open && fin.ask);
      check('Focus logged → Settings history shows 1 session today', await until(() => val(sw, `/1 session/.test(document.getElementById('fToday').textContent)`)));
      await shot(overlay, '05-overlay-focus-done');
      await run(overlay, `document.getElementById('fAskYes').click()`);
      check('"Yes, done" completes the current task', await until(() => S(overlay, `S.tasks.find(t => t.id === 3).d`)));

      // Tray "Start / stop focus" goes through the same action path
      overlay.webContents.send('action', 'focus:toggle');
      check('Tray focus action starts focus', await until(() => S(overlay, `!!S.focus`)));
      await run(overlay, `document.getElementById('bFocus').click(); document.getElementById('fStop').click();`);
      check('Stop focus → no reward, dog awake', await until(() => S(overlay, `!S.focus`)));

      /* ---------- History in Settings ---------- */
      await run(sw, `const S = DD.__test.S, ds = DD.lastDays(3); S.history = { ...S.history, [ds[0].key]: { min: 50, n: 2 }, [ds[1].key]: { min: 25, n: 1 } }; DD.__test.save(); DD.__test.renderAll();`);
      check('Streak = 3 days (shown in Settings, synced to overlay)', /3-day streak/.test(await val(sw, `document.getElementById('fToday').textContent`)) && await until(() => S(overlay, `DD.streak(S) === 3`)));
      check('7-day chart has 7 columns', await val(sw, `document.querySelectorAll('#fChart .col').length`) === 7);
      check('Startup + update rows (dev: disabled)', await val(sw, `document.getElementById('login').disabled && document.getElementById('updTxt').textContent === 'Off in dev mode'`));
      await shot(sw, '06-settings-window');

      /* ---------- Closing and reopening ---------- */
      wins.tasks.close();
      await until(() => !wins.tasks);
      const tw2 = openWindow('tasks');
      await loaded(tw2);
      check('Reopened Tasks window loads current data', await until(() => val(tw2, `!!(window.DD && DD.__test) && DD.__test.S.tasks.some(t => t.t === 'Draft the Q1 proposal')`)));

      /* ---------- Saved locally ---------- */
      await wait(800);
      const saved = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'state.json'), 'utf8'));
      check('Saved locally (one store, all windows)', saved.settings.opacity === 50 && saved.name === 'Mochi' && saved.tasks.some(t => t.t === 'Draft the Q1 proposal') && saved.history[saved.day] && saved.history[saved.day].n === 1);
    } catch (e) {
      fail++;
      console.log('[smoke] error', (e && e.stack) || e);
    }
    console.log(`[smoke] ${pass} passed, ${fail} failed`);
    app.quit();
  });
};
