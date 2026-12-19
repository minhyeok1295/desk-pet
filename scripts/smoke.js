// 자동 점검: 앱을 임시 데이터로 띄워서 주요 흐름을 눌러 보고 화면을 PNG로 저장.
// 실행 예:  $env:DESKDOG_SMOKE="C:\temp\shots"; npx electron .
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
    console.log('[점검] 저장', name);
  };
  const check = (label, ok) => console.log(`[점검] ${ok ? '통과' : '실패'}: ${label}`);

  wc.once('did-finish-load', async () => {
    try {
      await wait(1500);
      await shot('1-idle');

      await js(`DD.__test.openPanel('tasks');
        const i=document.getElementById('addInput');
        for (const t of ['메일 답장하기','기획안 초안 쓰기']) { i.value=t; document.getElementById('addForm').requestSubmit(); }
        document.querySelector('[data-pick="2"]').click();`);
      await wait(300);
      await shot('2-tasks');

      const before = await js('JSON.stringify({xp:DD.__test.S.xp,p:DD.__test.S.pocket})');
      await js(`document.querySelector('[data-ok="1"]').click()`);
      const after = await js('JSON.stringify({xp:DD.__test.S.xp,p:DD.__test.S.pocket,d:DD.__test.S.tasks.find(t=>t.id===1).d})');
      const a = JSON.parse(after), b = JSON.parse(before);
      check('할 일 완료 → 친밀도 +10, 간식 +1', a.xp === b.xp + 10 && a.p === b.p + 1 && a.d === true);

      await js(`DD.__test.openPanel(null); DD.__test.S.mood = 40; document.getElementById('bTreat').click();`);
      await wait(2500);
      const fed = JSON.parse(await js('JSON.stringify({p:DD.__test.S.pocket,m:DD.__test.S.mood})'));
      check('간식 주기 → 주머니 -1, 기분 +15', fed.p === 0 && fed.m === 55);
      await shot('3-fed');

      await js(`document.getElementById('bFocus').click()`);
      await wait(300);
      await shot('4-focus-panel');
      await js(`document.querySelector('[data-len="${10 / 60}"]').click(); document.getElementById('fStart').click();`);
      await wait(1500);
      check('집중 시작 → 강아지 잠', await js(`DD.dog.mode === 'sleep' && !!DD.__test.S.focus`));
      await shot('5-focus-sleep');
      await wait(10000);
      const fin = JSON.parse(await js(`JSON.stringify({f:DD.__test.S.focus, xp:DD.__test.S.xp, open:!document.getElementById('pFocus').hidden, ask:!document.getElementById('fAsk').hidden})`));
      check('집중 끝 → 깨어남, 친밀도 +5, 완료 질문', fin.f === null && fin.xp === a.xp + 5 && fin.open && fin.ask);
      await shot('6-focus-done');

      await js(`document.getElementById('fAskYes').click(); DD.__test.openPanel('settings');`);
      await wait(400);
      await shot('7-settings');
      check('Lv 표시', await js(`document.getElementById('lv').textContent`) === 'Lv.1');

      await js(`document.querySelector('[data-size="l"]').click()`);
      await wait(800);
      const [w, h] = win.getSize();
      check(`크게 → 창 ${w}x${h}`, w === 425 && h === 625);
      await shot('8-large');

      await js(`DD.__test.S.settings.opacity=50; document.getElementById('op').value=50; document.getElementById('op').dispatchEvent(new Event('input'));`);
      await js('DD.__test.save()');
      await wait(800);
      const saved = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'state.json'), 'utf8'));
      check('로컬 저장', saved.settings.opacity === 50 && saved.tasks.length === 3);
    } catch (e) {
      console.log('[점검] 오류', e && e.stack || e);
    }
    app.quit();
  });
};
