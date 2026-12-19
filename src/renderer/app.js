// 화면 동작: 버튼, 패널, 집중 모드, 할 일, 친밀도/기분/간식
(() => {
  const $ = id => document.getElementById(id);
  const R = DD.RULES;
  const INFO = window.desk.info();
  let S = DD.load();

  /* ---------- 저장 ---------- */
  let saveT = null;
  function save() {
    S.lastSeen = Date.now();
    clearTimeout(saveT);
    saveT = setTimeout(() => window.desk.save(S), 400);
  }
  addEventListener('beforeunload', () => { S.lastSeen = Date.now(); window.desk.saveNow(S); });

  /* ---------- 빈 곳은 클릭 통과 ---------- */
  let through = true;
  const setThrough = v => { if (v !== through) { through = v; window.desk.ignoreMouse(v); } };
  addEventListener('mousemove', e => {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    setThrough(!(el && el.closest('.hit')));
  });
  document.documentElement.addEventListener('mouseleave', () => setThrough(true));

  /* ---------- 패널 ---------- */
  const PANELS = { focus: 'pFocus', tasks: 'pTasks', settings: 'pSet' };
  const BTN = { focus: 'bFocus', tasks: 'bTasks', settings: 'bSet' };
  let open = null;
  function openPanel(name) {
    open = name;
    for (const [k, id] of Object.entries(PANELS)) {
      $(id).hidden = k !== name;
      $(BTN[k]).setAttribute('aria-expanded', String(k === name));
    }
    if (name === 'tasks') { renderTasks(); setTimeout(() => $('addInput').focus(), 0); }
    if (name === 'settings') renderSettings();
    if (name === 'focus') renderFocus();
  }
  const closePanel = () => openPanel(null);
  const togglePanel = name => (open === name ? closePanel() : openPanel(name));
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closePanel));
  addEventListener('keydown', e => { if (e.key === 'Escape') closePanel(); });
  window.desk.onCommand(c => {
    const name = c.replace('panel:', '');
    if (PANELS[name]) openPanel(name);
  });

  /* ---------- 친밀도·기분 ---------- */
  function addXp(n) {
    const before = DD.level(S.xp).lv;
    S.xp += n;
    const after = DD.level(S.xp).lv;
    if (after > before) {
      setTimeout(() => { DD.dogHeart(3); DD.say(`친밀도 Lv.${after}! 더 친해졌어요`, 4); if (S.settings.sound) DD.woof(1); }, 2600);
    }
  }
  function addMood(n) { S.mood = Math.max(0, Math.min(100, S.mood + n)); }

  setInterval(() => { addMood(-1); save(); if (open === 'settings') renderSettings(); }, R.moodDecayMin * 60000);

  // 기분이 낮으면 가끔 말을 걺 (집중 중엔 조용)
  let lastSulk = Date.now();
  setInterval(() => {
    if (S.focus || Date.now() - lastSulk < 20 * 60000) return;
    if (S.mood <= 25) { lastSulk = Date.now(); DD.say(S.pocket ? '간식 먹고 싶어요…' : '심심해요… 할 일 하나 끝내 볼까요?', 5); }
  }, 60000);

  /* ---------- 간식 ---------- */
  function feed() {
    if (S.focus) return;
    if (S.pocket <= 0) { DD.say('할 일을 끝내면 간식이 생겨요', 3.5); return; }
    S.pocket--;
    DD.dropTreat();
    renderBar(); save();
  }
  DD.dogHooks({
    focusing: () => !!S.focus,
    mood: () => S.mood,
    onAte: () => {
      addMood(R.treatMood); S.stats.treats++;
      DD.say(['냠냠!', '맛있어요!', '최고예요!'][Math.floor(Math.random() * 3)], 2);
      save(); if (open === 'settings') renderSettings();
    },
  });

  // 강아지 쓰다듬기
  let lastPet = 0;
  document.getElementById('dogsvg').addEventListener('click', e => {
    if (!e.target.closest('.hit')) return;
    DD.dogHeart();
    if (S.focus) return; // 자는 중엔 하트만
    DD.dogWake();
    if (Date.now() - lastPet > 20000) { lastPet = Date.now(); addMood(R.petMood); save(); }
    if (Math.random() < 0.35) DD.say(['헤헤', '좋아요!', '더 해 주세요', '멍!'][Math.floor(Math.random() * 4)], 1.8);
  });

  /* ---------- 할 일 ---------- */
  function rollDay() {
    if (S.day === DD.today()) return;
    S.day = DD.today();
    S.tasks = S.tasks.filter(t => !t.d); // 어제 끝낸 일은 정리, 못 끝낸 일은 남김
    save();
  }
  const curTask = () => S.tasks.find(t => t.id === S.cur && !t.d);

  function renderTasks() {
    const list = S.tasks.slice().sort((a, b) => a.d - b.d);
    $('list').innerHTML = list.length
      ? list.map(t => `<li class="${t.d ? 'done' : ''}">
          <button class="pick" data-pick="${t.id}" aria-pressed="${t.id === S.cur && !t.d}" ${t.d ? 'disabled' : ''}>${DD.esc(t.t)}</button>
          ${t.d ? '' : `<button class="ok" data-ok="${t.id}">완료</button>`}
          <button class="del" data-del="${t.id}" aria-label="삭제" title="삭제">×</button></li>`).join('')
      : '<li class="empty">아직 할 일이 없어요. 위에 적어 보세요.</li>';
    const n = S.tasks.filter(t => t.d).length;
    $('doneToday').textContent = n ? `오늘 ${n}개 끝냈어요.` : '';
    renderBar();
  }

  function completeTask(id) {
    const t = S.tasks.find(x => x.id === id);
    if (!t || t.d) return;
    t.d = true; t.doneAt = Date.now();
    if (S.cur === id) S.cur = 0;
    S.pocket++; S.stats.tasks++;
    addXp(R.taskXp);
    DD.dogHeart(2);
    DD.say('잘했어요! 간식 하나 생겼어요', 3);
    save(); renderTasks();
  }

  $('addForm').addEventListener('submit', e => {
    e.preventDefault();
    const v = $('addInput').value.trim();
    if (!v) return;
    S.tasks.push({ id: S.next++, t: v, d: false });
    $('addInput').value = '';
    save(); renderTasks();
  });
  $('list').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.ok) completeTask(+b.dataset.ok);
    else if (b.dataset.del) { const id = +b.dataset.del; S.tasks = S.tasks.filter(t => t.id !== id); if (S.cur === id) S.cur = 0; save(); renderTasks(); }
    else if (b.dataset.pick) { const id = +b.dataset.pick; S.cur = S.cur === id ? 0 : id; save(); renderTasks(); }
  });

  /* ---------- 집중 모드 ---------- */
  const LENS = [[15, '15분'], [25, '25분'], [50, '50분']];
  if (INFO.dev) LENS.unshift([10 / 60, '10초']); // 개발 모드에서만 보이는 시험용
  if (!LENS.some(l => l[0] === S.focusLen)) S.focusLen = 25;
  let doneInfo = null; // 방금 끝난 집중 결과 (패널 표시용)

  function renderFocus() {
    const f = S.focus;
    $('fIdle').hidden = !!f || !!doneInfo;
    $('fRun').hidden = !f;
    $('fDone').hidden = !doneInfo || !!f;
    $('lens').innerHTML = LENS.map(([m, l]) => `<button data-len="${m}" aria-pressed="${S.focusLen === m}">${l}</button>`).join('');
    const ct = curTask();
    $('fTask').innerHTML = ct ? `지금 하는 일: <b>${DD.esc(ct.t)}</b>` : '할 일 목록에서 지금 하는 일을 골라 두면 같이 보여요';
    if (f) {
      const t = S.tasks.find(x => x.id === f.taskId && !x.d);
      $('fTask2').innerHTML = t ? `<b>${DD.esc(t.t)}</b> 하는 중` : '';
      tick();
    }
    if (doneInfo) {
      $('fDoneMsg').textContent = `${doneInfo.label} 집중했어요. 친밀도 +${doneInfo.xp}`;
      const t = S.tasks.find(x => x.id === doneInfo.taskId && !x.d);
      $('fAsk').hidden = !t;
      $('fOk').hidden = !!t;
      if (t) $('fAskTask').textContent = t.t;
    }
  }
  const lenLabel = m => (LENS.find(l => l[0] === m) || [0, `${m}분`])[1];

  function startFocus() {
    S.focus = { end: Date.now() + S.focusLen * 60000, len: S.focusLen, taskId: S.cur || 0 };
    doneInfo = null;
    DD.dogSleep();
    save(); renderBar(); closePanel();
  }
  function stopFocus() {
    S.focus = null;
    DD.dogWake();
    save(); renderBar(); renderFocus();
  }
  function finishFocus() {
    const f = S.focus;
    S.focus = null;
    const xp = R.focusXp(f.len);
    S.stats.focus++; S.stats.focusMin += f.len;
    addXp(xp);
    addMood(3);
    doneInfo = { label: lenLabel(f.len), xp, taskId: f.taskId };
    // 깨어나서 멍멍
    DD.dogBark();
    DD.say('멍멍! 집중 끝!', 3);
    if (S.settings.sound) DD.woof(3);
    save(); renderBar(); openPanel('focus');
  }

  $('lens').addEventListener('click', e => { const m = +e.target.dataset.len; if (m) { S.focusLen = m; save(); renderFocus(); renderBar(); } });
  $('fStart').addEventListener('click', startFocus);
  $('fStop').addEventListener('click', stopFocus);
  const doneOk = () => { doneInfo = null; closePanel(); };
  $('fOk').addEventListener('click', doneOk);
  $('fAskYes').addEventListener('click', () => { const id = doneInfo.taskId; doneOk(); completeTask(id); });
  $('fAskNo').addEventListener('click', () => { doneOk(); DD.say('조금만 더 힘내요!', 2.5); });

  function tick() {
    rollDay();
    const f = S.focus;
    if (f && f.end <= Date.now()) { finishFocus(); return; }
    if (f) {
      const left = f.end - Date.now(), total = f.len * 60000;
      $('fClock').textContent = DD.fmt(left);
      $('fProg').style.width = ((1 - left / total) * 100).toFixed(1) + '%';
      $('bFocus').textContent = '💤 ' + DD.fmt(left);
    }
  }
  setInterval(tick, 1000);

  /* ---------- 아래 버튼 줄 ---------- */
  function renderBar() {
    const b = $('bFocus');
    b.classList.toggle('sleeping', !!S.focus);
    if (S.focus) tick(); else b.textContent = '집중 ' + lenLabel(S.focusLen);
    $('pocket').textContent = S.pocket;
    $('bTreat').disabled = !!S.focus;
    $('bTreat').title = S.focus ? '자는 중엔 간식을 줄 수 없어요' : S.pocket ? '간식 주기' : '할 일을 끝내면 간식이 생겨요';
    const left = S.tasks.filter(t => !t.d).length;
    $('bTasks').textContent = left ? `할 일 ${left}` : '할 일';
  }
  $('bFocus').addEventListener('click', () => togglePanel('focus'));
  $('bTasks').addEventListener('click', () => togglePanel('tasks'));
  $('bSet').addEventListener('click', () => togglePanel('settings'));
  $('bTreat').addEventListener('click', feed);

  /* ---------- 설정 ---------- */
  function applyLook() {
    document.documentElement.style.setProperty('--op', S.settings.opacity / 100);
  }
  function renderSettings() {
    if (document.activeElement !== $('name')) $('name').value = S.name;
    const L = DD.level(S.xp);
    $('lv').textContent = 'Lv.' + L.lv;
    $('xpBar').style.width = (L.cur / L.need * 100).toFixed(1) + '%';
    $('xpTxt').textContent = `${L.cur}/${L.need}`;
    $('moodBar').style.width = S.mood + '%';
    $('moodTxt').textContent = DD.moodText(S.mood);
    $('statTxt').textContent = `지금까지 집중 ${S.stats.focus}번 (${Math.round(S.stats.focusMin)}분), 할 일 ${S.stats.tasks}개, 간식 ${S.stats.treats}개`;
    document.querySelectorAll('#sizes button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.size === S.settings.size)));
    $('op').value = S.settings.opacity;
    $('opTxt').textContent = S.settings.opacity + '%';
    $('sound').checked = S.settings.sound;
    $('ver').textContent = `버전 ${INFO.version}${INFO.dev ? ' · 개발 모드' : ''}`;
  }
  $('name').addEventListener('change', e => { S.name = e.target.value.trim() || '콩이'; e.target.value = S.name; save(); });
  $('name').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
  $('sizes').addEventListener('click', e => {
    const s = e.target.dataset.size;
    if (!s) return;
    S.settings.size = s; window.desk.setSize(s); save(); renderSettings();
  });
  $('op').addEventListener('input', e => { S.settings.opacity = +e.target.value; applyLook(); renderSettings(); save(); });
  $('sound').addEventListener('change', e => { S.settings.sound = e.target.checked; save(); });
  $('testSound').addEventListener('click', () => DD.woof(1));
  $('resetPos').addEventListener('click', () => window.desk.resetPos());
  $('hideBtn').addEventListener('click', () => { closePanel(); window.desk.hide(); });
  $('quitBtn').addEventListener('click', () => window.desk.quit());

  /* ---------- 시작 ---------- */
  rollDay();
  applyLook();
  window.desk.setSize(S.settings.size);
  renderBar();
  DD.dogStart();
  if (S.focus) {
    if (S.focus.end <= Date.now()) setTimeout(finishFocus, 800); // 꺼져 있는 동안 끝났음
    else DD.dogSleep();
  } else {
    setTimeout(() => DD.say(`${S.name} 왔어요!`, 2.5), 700);
  }
  save();

  // 자동 점검용 (평소엔 쓰지 않음)
  DD.__test = { get S() { return S; }, openPanel, completeTask, startFocus, feed, save };
})();
