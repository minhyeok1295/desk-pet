// The overlay: dog, button bar, Tasks popover, focus popover.
// It also owns the game logic (bond, mood, treats, focus). The Tasks and Settings
// windows edit plain data through the shared store and ask the overlay to run game actions.
(() => {
  const $ = id => document.getElementById(id);
  const R = DD.RULES;
  const INFO = window.desk.info();
  let S = DD.load();
  const plural = DD.plural;

  /* ---------- Saving: send changed keys to the shared store ---------- */
  function save() {
    S.lastSeen = Date.now();
    DD.sync.commit(S);
  }
  addEventListener('beforeunload', () => { S.lastSeen = Date.now(); DD.sync.commit(S, true); });

  /* ---------- Clicks pass through empty areas ---------- */
  let through = true;
  const setThrough = v => { if (v !== through) { through = v; window.desk.ignoreMouse(v); } };
  addEventListener('mousemove', e => {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    setThrough(!(el && el.closest('.hit')));
  });
  document.documentElement.addEventListener('mouseleave', () => setThrough(true));

  /* ---------- Popovers ---------- */
  const PANELS = { focus: 'pFocus', tasks: 'pTasks' };
  let open = null;
  function openPanel(name) {
    open = PANELS[name] ? name : null;
    for (const [k, id] of Object.entries(PANELS)) $(id).hidden = k !== open;
    $('bTasks').setAttribute('aria-expanded', String(open === 'tasks'));
    if (open === 'tasks') { renderTasks(); setTimeout(() => $('addInput').focus(), 0); }
    if (open === 'focus') renderFocus();
  }
  const closePanel = () => openPanel(null);
  const togglePanel = name => (open === name ? closePanel() : openPanel(name));
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closePanel));
  addEventListener('keydown', e => { if (e.key === 'Escape') closePanel(); });

  /* ---------- Bond & mood ---------- */
  function addXp(n) {
    const before = DD.level(S.xp).lv;
    S.xp += n;
    const after = DD.level(S.xp).lv;
    if (after > before) {
      setTimeout(() => { DD.dogHeart(3); DD.say(`Bond Lv.${after}! We're closer now`, 4); if (S.settings.sound) DD.woof(1); }, 2600);
    }
  }
  function addMood(n) { S.mood = Math.max(0, Math.min(100, S.mood + n)); }

  setInterval(() => { addMood(-1); save(); }, R.moodDecayMin * 60000);

  // When mood is low, the dog speaks up now and then (quiet during focus)
  let lastSulk = Date.now();
  setInterval(() => {
    if (S.focus || Date.now() - lastSulk < 20 * 60000) return;
    if (S.mood <= 25) { lastSulk = Date.now(); DD.say(S.pocket ? 'I want a treat…' : "I'm bored… finish a task?", 5); }
  }, 60000);

  /* ---------- Treats ---------- */
  function feed() {
    if (S.focus) return;
    if (S.pocket <= 0) { DD.say('Finish a task to earn a treat', 3.5); return; }
    S.pocket--;
    DD.dropTreat();
    renderBar(); save();
  }
  DD.dogHooks({
    focusing: () => !!S.focus,
    mood: () => S.mood,
    want3d: () => S.settings.look === '3d',
    onAte: () => {
      addMood(R.treatMood); S.stats.treats++;
      DD.say(['Nom nom!', 'Yummy!', 'Best ever!'][Math.floor(Math.random() * 3)], 2);
      save();
    },
  });

  // Petting the dog
  let lastPet = 0;
  document.getElementById('dogsvg').addEventListener('click', e => {
    if (!e.target.closest('.hit')) return;
    DD.dogHeart();
    if (S.focus) return; // only a heart while asleep
    DD.dogWake();
    if (Date.now() - lastPet > 20000) { lastPet = Date.now(); addMood(R.petMood); save(); }
    if (Math.random() < 0.35) DD.say(['Hehe', 'I like that!', 'More please', 'Woof!'][Math.floor(Math.random() * 4)], 1.8);
  });

  /* ---------- Tasks ---------- */
  function rollDay() {
    if (S.day === DD.today()) return;
    S.day = DD.today();
    S.tasks = S.tasks.filter(t => !t.d); // clear yesterday's finished tasks, keep unfinished ones
    save();
  }

  function completeTask(id) {
    const t = S.tasks.find(x => x.id === id);
    if (!t || t.d) return;
    t.d = true; t.doneAt = Date.now();
    if (S.cur === id) S.cur = 0;
    S.pocket++; S.stats.tasks++;
    addXp(R.taskXp);
    DD.dogHeart(2);
    DD.say('Nice work! You earned a treat', 3);
    save(); renderTasks();
  }

  // Popover: quick add + a short list of open tasks (pick current, mark done)
  const POP_MAX = 5;
  function renderTasks() {
    renderBar();
    if (open !== 'tasks') return;
    const openTasks = S.tasks.filter(t => !t.d);
    const shown = openTasks.slice(0, POP_MAX);
    $('list').innerHTML = shown.length
      ? shown.map(t => `<li data-id="${t.id}">
          <button class="pick" data-pick="${t.id}" aria-pressed="${t.id === S.cur}" title="Make this your current task">${DD.esc(t.t)}</button>
          <button class="ok" data-ok="${t.id}">Done</button></li>`).join('')
      : '<li class="empty">Nothing left for today. Add one above.</li>';
    const rest = openTasks.length - shown.length;
    $('more').hidden = rest <= 0;
    $('more').textContent = `+${rest} more in Manage tasks`;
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
    else if (b.dataset.pick) { const id = +b.dataset.pick; S.cur = S.cur === id ? 0 : id; save(); renderTasks(); }
  });
  $('manage').addEventListener('click', () => { closePanel(); window.desk.openWindow('tasks'); });

  /* ---------- Focus mode ---------- */
  // Anything that isn't a preset is a custom length (also covers old 15/25/50 saves)
  if (!DD.isPreset(S.focusLen, INFO.dev)) { S.customLen = DD.clampMin(S.focusLen, S.customLen); S.focusLen = S.customLen; }
  const lenLabel = m => DD.lenLabel(m, INFO.dev);
  let doneInfo = null; // result of the focus session that just ended (for the popover)

  function renderFocus() {
    const f = S.focus;
    $('fRun').hidden = !f;
    $('fDone').hidden = !doneInfo || !!f;
    if (f) {
      const t = S.tasks.find(x => x.id === f.taskId && !x.d);
      $('fTask2').innerHTML = t ? `Working on <b>${DD.esc(t.t)}</b>` : '';
      tick();
    }
    if (doneInfo) {
      $('fDoneMsg').textContent = `You focused for ${doneInfo.label}. Bond +${doneInfo.xp - doneInfo.bonus}`;
      $('fReward').innerHTML = `🦴 +${plural(doneInfo.treats, 'treat')}` +
        (doneInfo.bonus ? `<br>🔥 ${doneInfo.streak}-day streak! Bonus bond +${doneInfo.bonus}` : doneInfo.streak > 1 ? `<br>🔥 ${doneInfo.streak}-day streak` : '');
      const t = S.tasks.find(x => x.id === doneInfo.taskId && !x.d);
      $('fAsk').hidden = !t;
      $('fOk').hidden = !!t;
      if (t) $('fAskTask').textContent = t.t;
    }
    if (!f && !doneInfo && open === 'focus') closePanel();
  }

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
    const firstToday = !S.history[DD.today()];
    DD.logFocus(S, f.len);
    const streak = DD.streak(S);
    const bonus = firstToday && streak > 1 ? R.streakBonus(streak) : 0; // first session of a streak day
    const xp = R.focusXp(f.len) + bonus;
    const treats = R.focusTreats(f.len);
    S.stats.focus++; S.stats.focusMin += f.len;
    S.pocket += treats;
    addXp(xp);
    addMood(5);
    doneInfo = { label: lenLabel(f.len), xp, bonus, treats, streak, taskId: f.taskId };
    // wake up, bark, then a happy zoom around the desk
    DD.dogBark();
    DD.dogHeart(3);
    setTimeout(() => { if (!S.focus) DD.dogZoom(); }, 2300);
    DD.say(streak > 1 ? `Woof! ${streak} days in a row!` : 'Woof woof! Focus done!', 3);
    if (S.settings.sound) DD.woof(3);
    save(); renderBar(); openPanel('focus');
  }
  // Bar button / tray: start a session, or show the timer (with Stop) while one runs
  function focusButton() {
    if (S.focus) togglePanel('focus');
    else startFocus();
  }

  $('fStop').addEventListener('click', stopFocus);
  const doneOk = () => { doneInfo = null; closePanel(); };
  $('fOk').addEventListener('click', doneOk);
  $('fAskYes').addEventListener('click', () => { const id = doneInfo.taskId; doneOk(); completeTask(id); });
  $('fAskNo').addEventListener('click', () => { doneOk(); DD.say('You can do it, keep going!', 2.5); });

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

  /* ---------- Bottom button bar ---------- */
  function renderBar() {
    const b = $('bFocus');
    b.classList.toggle('sleeping', !!S.focus);
    if (S.focus) { tick(); b.title = 'Show the timer'; }
    else { b.textContent = 'Focus ' + lenLabel(S.focusLen).replace(' min', 'm').replace(' sec', 's'); b.title = `Start a ${lenLabel(S.focusLen)} focus session (change the length in Settings)`; }
    $('pocket').textContent = S.pocket;
    $('bTreat').disabled = !!S.focus;
    $('bTreat').title = S.focus ? "Can't give treats while it's sleeping" : S.pocket ? 'Give a treat' : 'Finish a task to earn a treat';
    const left = S.tasks.filter(t => !t.d).length;
    $('bTasks').textContent = left ? `Tasks ${left}` : 'Tasks';
  }
  $('bFocus').addEventListener('click', focusButton);
  $('bTasks').addEventListener('click', () => togglePanel('tasks'));
  $('bSet').addEventListener('click', () => { closePanel(); window.desk.openWindow('settings'); });
  $('bTreat').addEventListener('click', feed);

  /* ---------- Look ---------- */
  function applyLook() {
    document.documentElement.style.setProperty('--op', S.settings.opacity / 100);
  }

  /* ---------- Changes from the other windows ---------- */
  DD.sync.listen(() => S, keys => {
    if (keys.includes('settings')) applyLook();
    renderBar();
    renderTasks();
    if (open === 'focus') renderFocus();
  });
  // Game actions requested by the Tasks window or the tray
  window.desk.onAction((type, payload) => {
    if (type === 'completeTask') completeTask(+payload);
    else if (type === 'focus:toggle') focusButton();
  });
  let UPD = window.desk.updateStatus();
  window.desk.onUpdate(u => {
    if (u.state === 'ready' && UPD.state !== 'ready') DD.say('A new version is ready!', 4);
    UPD = u;
  });

  /* ---------- Startup ---------- */
  DD.sync.mark({}); // nothing is in the store yet from this window: the first save sends everything
  rollDay();
  applyLook();
  window.desk.setSize(S.settings.size);
  renderBar();
  DD.dogStart();
  if (S.focus) {
    if (S.focus.end <= Date.now()) setTimeout(finishFocus, 800); // ended while the app was closed
    else DD.dogSleep();
  } else {
    setTimeout(() => DD.say(`${S.name} is here!`, 2.5), 700);
  }
  save();

  // For the smoke test (not used normally)
  DD.__test = { get S() { return S; }, openPanel, completeTask, startFocus, feed, save, focusButton };
})();
