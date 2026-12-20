// Smoke test: launch the app with temp data, click through the main flows, save screenshots as PNG.
// Example:  $env:DESKDOG_SMOKE="C:\temp\shots"; npx electron .
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

module.exports = (win, outDir) => {
  fs.mkdirSync(outDir, { recursive: true });
  const wc = win.webContents;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const js = code => wc.executeJavaScript(code);
  const shot = async name => {
    const img = await wc.capturePage();
    fs.writeFileSync(path.join(outDir, name + '.png'), img.toPNG());
    console.log('[smoke] saved', name);
  };
  const check = (label, ok) => console.log(`[smoke] ${ok ? 'PASS' : 'FAIL'}: ${label}`);

  wc.once('did-finish-load', async () => {
    try {
      await wait(1500);
      await shot('1-idle');

      await js(`DD.__test.openPanel('tasks');
        const i=document.getElementById('addInput');
        for (const t of ['Reply to emails','Draft the proposal']) { i.value=t; document.getElementById('addForm').requestSubmit(); }
        document.querySelector('[data-pick="2"]').click();`);
      await wait(300);
      await shot('2-tasks');

      // Edit: rename task 3 through the ✎ button
      await js(`document.querySelector('[data-edit="3"]').click();
        const e=document.querySelector('#list input.editing'); e.value='Draft the Q1 proposal';
        e.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));`);
      check('Edit task → renamed', await js(`DD.__test.S.tasks.find(t=>t.id===3).t`) === 'Draft the Q1 proposal');
      // Reorder: move task 3 to the top, then Alt+↓ moves it back down one
      await js(`DD.__test.moveTask(3, 1, false)`);
      const order1 = await js(`DD.__test.S.tasks.map(t=>t.id).join(',')`);
      await js(`DD.__test.nudgeTask(3, 1)`);
      const order2 = await js(`DD.__test.S.tasks.map(t=>t.id).join(',')`);
      check(`Reorder → ${order1} then ${order2}`, order1 === '3,1,2' && order2 === '1,3,2');
      await js(`DD.__test.moveTask(3, 2, true)`); // restore 1,2,3 for the checks below

      const before = await js('JSON.stringify({xp:DD.__test.S.xp,p:DD.__test.S.pocket})');
      await js(`document.querySelector('[data-ok="1"]').click()`);
      const after = await js('JSON.stringify({xp:DD.__test.S.xp,p:DD.__test.S.pocket,d:DD.__test.S.tasks.find(t=>t.id===1).d})');
      const a = JSON.parse(after), b = JSON.parse(before);
      check('Complete task → bond +10, treat +1', a.xp === b.xp + 10 && a.p === b.p + 1 && a.d === true);

      await js(`DD.__test.openPanel(null); DD.__test.S.mood = 40; document.getElementById('bTreat').click();`);
      await wait(2500);
      const fed = JSON.parse(await js('JSON.stringify({p:DD.__test.S.pocket,m:DD.__test.S.mood})'));
      check('Give treat → pocket -1, mood +15', fed.p === 0 && fed.m === 55);
      await shot('3-fed');

      await js(`document.getElementById('bFocus').click()`);
      await wait(300);
      await shot('4-focus-panel');
      await js(`document.querySelector('[data-len="${10 / 60}"]').click(); document.getElementById('fStart').click();`);
      await wait(1500);
      check('Start focus → dog sleeps', await js(`DD.dog.mode === 'sleep' && !!DD.__test.S.focus`));
      await shot('5-focus-sleep');
      await wait(10000);
      const fin = JSON.parse(await js(`JSON.stringify({f:DD.__test.S.focus, xp:DD.__test.S.xp, p:DD.__test.S.pocket, h:DD.__test.S.history[DD.today()], open:!document.getElementById('pFocus').hidden, ask:!document.getElementById('fAsk').hidden})`));
      check('Focus ends → wakes, bond +5, asks if done', fin.f === null && fin.xp === a.xp + 5 && fin.open && fin.ask);
      check('Focus reward → treat +1, logged in history', fin.p === 1 && fin.h && fin.h.n === 1);
      await shot('6-focus-done');

      // Streak: pretend the last two days had sessions too, then check the panel shows it
      await js(`document.getElementById('fAskYes').click();
        const ds=DD.lastDays(3); DD.__test.S.history[ds[0].key]={min:50,n:2}; DD.__test.S.history[ds[1].key]={min:25,n:1};
        DD.__test.openPanel('focus');`);
      await wait(300);
      check('Streak = 3 days', await js(`DD.streak(DD.__test.S)`) === 3 && /3-day streak/.test(await js(`document.getElementById('fToday').textContent`)));
      check('7-day chart has 7 columns', await js(`document.querySelectorAll('#fChart .col').length`) === 7);
      await shot('6b-history');

      // Presets 30/60/90 + custom length
      check('Presets 30/60/90 + Custom', await js(`[...document.querySelectorAll('#lens button')].map(b=>b.textContent).join('|')`) === '10 sec|30 min|60 min|90 min|Custom');
      await js(`{ document.querySelector('[data-len="custom"]').click();
        const c=document.getElementById('customMin'); c.value='45'; c.dispatchEvent(new Event('change')); }`);
      await wait(200);
      check('Custom 45 min → selected, bar says Focus 45m', await js(`DD.__test.S.focusLen===45 && !document.getElementById('customRow').hidden && document.getElementById('bFocus').textContent==='Focus 45m'`));
      await shot('6c-custom');
      await js(`{ const c=document.getElementById('customMin'); c.value='999'; c.dispatchEvent(new Event('change')); }`);
      check('Custom clamps to 240', await js(`DD.__test.S.focusLen`) === 240);
      await js(`document.querySelector('[data-len="60"]').click()`);
      check('Back to preset 60', await js(`DD.__test.S.focusLen===60 && document.getElementById('customRow').hidden`));
      await js(`DD.__test.openPanel('settings');`);
      await wait(400);
      await shot('7-settings');
      check('Level shown', await js(`document.getElementById('lv').textContent`) === 'Lv.1');
      check('Startup + update rows (dev: disabled)', await js(`document.getElementById('login').disabled && document.getElementById('updTxt').textContent === 'Off in dev mode'`));

      await js(`document.querySelector('[data-size="l"]').click()`);
      await wait(800);
      const [w, h] = win.getSize();
      check(`Large → window ${w}x${h}`, w === 425 && h === 675);
      await shot('8-large');

      await js(`DD.__test.S.settings.opacity=50; document.getElementById('op').value=50; document.getElementById('op').dispatchEvent(new Event('input'));`);
      await js('DD.__test.save()');
      await wait(800);
      const saved = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'state.json'), 'utf8'));
      check('Saved locally', saved.settings.opacity === 50 && saved.tasks.length === 3);
    } catch (e) {
      console.log('[smoke] error', e && e.stack || e);
    }
    app.quit();
  });
};
