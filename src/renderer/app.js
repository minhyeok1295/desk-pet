// UI behavior: buttons, panels, focus mode, tasks, bond/mood/treats
(() => {
  const $ = id => document.getElementById(id);
  const R = DD.RULES;
  const INFO = window.desk.info();
  let S = DD.load();
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  /* ---------- Saving ---------- */
  let saveT = null;
  function save() {
    S.lastSeen = Date.now();
    clearTimeout(saveT);
    saveT = setTimeout(() => window.desk.save(S), 400);
  }
  addEventListener('beforeunload', () => { S.lastSeen = Date.now(); window.desk.saveNow(S); });

  /* ---------- Clicks pass through empty areas ---------- */
  let through = true;
  const setThrough = v => { if (v !== through) { through = v; window.desk.ignoreMouse(v); } };
  addEventListener('mousemove', e => {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    setThrough(!(el && el.closest('.hit')));
  });
  document.documentElement.addEventListener('mouseleave', () => setThrough(true));

  /* ---------- Panels ---------- */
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

  setInterval(() => { addMood(-1); save(); if (open === 'settings') renderSettings(); }, R.moodDecayMin * 60000);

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
    onAte: () => {
      addMood(R.treatMood); S.stats.treats++;
      DD.say(['Nom nom!', 'Yummy!', 'Best ever!'][Math.floor(Math.random() * 3)], 2);
      save(); if (open === 'settings') renderSettings();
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
  const curTask = () => S.tasks.find(t => t.id === S.cur && !t.d);

  let editing = 0; // id of the task being renamed

  function renderTasks() {
    const list = S.tasks.slice().sort((a, b) => a.d - b.d); // stable: keeps your order, finished tasks last
    $('list').innerHTML = list.length
      ? list.map(t => `<li class="${t.d ? 'done' : ''}" data-id="${t.id}">
          <span class="drag ${t.d ? 'none' : ''}" draggable="${!t.d}" title="Drag to reorder" aria-hidden="true">⋮⋮</span>
          ${editing === t.id
            ? `<input type="text" class="editing" maxlength="80" value="${DD.esc(t.t)}" aria-label="Task name">`
            : `<button class="pick" data-pick="${t.id}" aria-pressed="${t.id === S.cur && !t.d}" ${t.d ? 'disabled' : ''} title="${t.d ? '' : 'Alt+↑/↓ to reorder'}">${DD.esc(t.t)}</button>`}
          ${t.d || editing === t.id ? '' : `<button class="edit" data-edit="${t.id}" aria-label="Edit" title="Edit">✎</button><button class="ok" data-ok="${t.id}">Done</button>`}
          <button class="del" data-del="${t.id}" aria-label="Delete" title="Delete">×</button></li>`).join('')
      : '<li class="empty">No tasks yet. Add one above.</li>';
    const n = S.tasks.filter(t => t.d).length;
    $('doneToday').textContent = n ? `${n} done today.` : '';
    const inp = $('list').querySelector('input.editing');
    if (inp) { inp.focus(); inp.select(); }
    renderBar();
  }

  function startEdit(id) { editing = id; renderTasks(); }
  function finishEdit(keep) {
    const inp = $('list').querySelector('input.editing');
    const t = S.tasks.find(x => x.id === editing);
    const id = editing;
    editing = 0;
    if (keep && t && inp && inp.value.trim()) t.t = inp.value.trim();
    save(); renderTasks();
    const b = $('list').querySelector(`[data-pick="${id}"]`);
    if (b) b.focus();
  }

  // Move task `id` next to task `targetId` (before it, or after it if `after`)
  function moveTask(id, targetId, after) {
    if (id === targetId) return;
    const i = S.tasks.findIndex(t => t.id === id);
    if (i < 0) return;
    const [t] = S.tasks.splice(i, 1);
    let j = S.tasks.findIndex(x => x.id === targetId);
    if (j < 0) { S.tasks.splice(i, 0, t); return; }
    S.tasks.splice(after ? j + 1 : j, 0, t);
    save(); renderTasks();
  }
  // Alt+↑/↓: swap with the neighbouring unfinished task
  function nudgeTask(id, dir) {
    const open = S.tasks.filter(t => !t.d);
    const k = open.findIndex(t => t.id === id);
    const other = open[k + dir];
    if (!other) return;
    moveTask(id, other.id, dir > 0);
    const b = $('list').querySelector(`[data-pick="${id}"]`);
    if (b) b.focus();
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
    else if (b.dataset.edit) startEdit(+b.dataset.edit);
  });
  $('list').addEventListener('keydown', e => {
    if (e.target.matches('input.editing')) {
      if (e.key === 'Enter') { e.preventDefault(); finishEdit(true); }
      if (e.key === 'Escape') { e.stopPropagation(); finishEdit(false); } // don't close the panel
      return;
    }
    const pick = e.target.closest('[data-pick]');
    if (pick && e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      nudgeTask(+pick.dataset.pick, e.key === 'ArrowUp' ? -1 : 1);
    }
  });
  $('list').addEventListener('focusout', e => { if (e.target.matches('input.editing') && editing) finishEdit(true); });

  // Drag ⋮⋮ to reorder
  let dragId = 0;
  const clearDrop = () => $('list').querySelectorAll('.drop-before, .drop-after, .dragging').forEach(li => li.classList.remove('drop-before', 'drop-after', 'dragging'));
  $('list').addEventListener('dragstart', e => {
    const li = e.target.closest('li[data-id]');
    if (!li || !e.target.classList.contains('drag')) { e.preventDefault(); return; }
    dragId = +li.dataset.id;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(dragId));
    e.dataTransfer.setDragImage(li, 12, 16);
    li.classList.add('dragging');
  });
  const dropTarget = e => {
    const li = e.target.closest('li[data-id]');
    if (!dragId || !li || li.classList.contains('done') || +li.dataset.id === dragId) return null;
    const r = li.getBoundingClientRect();
    return { li, id: +li.dataset.id, after: e.clientY > r.top + r.height / 2 };
  };
  $('list').addEventListener('dragover', e => {
    const d = dropTarget(e);
    if (!d) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    $('list').querySelectorAll('.drop-before, .drop-after').forEach(li => li.classList.remove('drop-before', 'drop-after'));
    d.li.classList.add(d.after ? 'drop-after' : 'drop-before');
  });
  $('list').addEventListener('drop', e => {
    const d = dropTarget(e);
    e.preventDefault();
    const id = dragId;
    dragId = 0; clearDrop();
    if (d) moveTask(id, d.id, d.after);
  });
  $('list').addEventListener('dragend', () => { dragId = 0; clearDrop(); });

  /* ---------- Focus mode ---------- */
  const LENS = [[30, '30 min'], [60, '60 min'], [90, '90 min']];
  if (INFO.dev) LENS.unshift([10 / 60, '10 sec']); // test option, dev mode only
  const CUSTOM_MIN = 1, CUSTOM_MAX = 240;
  const isPreset = m => LENS.some(l => l[0] === m);
  const clampMin = m => Math.max(CUSTOM_MIN, Math.min(CUSTOM_MAX, Math.round(m) || S.customLen));
  // Anything that isn't a preset is a custom length (also covers old 15/25/50 saves)
  if (!isPreset(S.focusLen)) { S.customLen = clampMin(S.focusLen); S.focusLen = S.customLen; }
  let doneInfo = null; // result of the focus session that just ended (for the panel)

  function renderFocus() {
    const f = S.focus;
    $('fIdle').hidden = !!f || !!doneInfo;
    $('fRun').hidden = !f;
    $('fDone').hidden = !doneInfo || !!f;
    const custom = !isPreset(S.focusLen);
    $('lens').innerHTML = LENS.map(([m, l]) => `<button data-len="${m}" aria-pressed="${S.focusLen === m}">${l}</button>`).join('') +
      `<button data-len="custom" aria-pressed="${custom}">Custom</button>`;
    $('customRow').hidden = !custom;
    if (document.activeElement !== $('customMin')) $('customMin').value = S.customLen;
    const ct = curTask();
    $('fTask').innerHTML = ct ? `Working on: <b>${DD.esc(ct.t)}</b>` : 'Pick a current task in the task list to show it here';
    if (!f && !doneInfo) renderHistory();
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
  }
  const lenLabel = m => (LENS.find(l => l[0] === m) || [0, `${m} min`])[1];
  const minText = m => (m > 0 && m < 1 ? '<1 min' : m < 60 ? `${Math.round(m)} min` : `${Math.floor(m / 60)}h ${Math.round(m % 60)}m`);

  // Today's total, streak, and a 7-day bar chart of focus minutes
  function renderHistory() {
    const tk = DD.today(), today = S.history[tk] || { min: 0, n: 0 }, streak = DD.streak(S);
    $('fToday').innerHTML = `Today: ${minText(today.min)} <span class="soft">· ${plural(today.n, 'session')}</span>` +
      (streak ? ` <span class="soft">·</span> 🔥 ${streak}-day streak` : '');
    const days = DD.lastDays(7).map(d => ({ ...d, ...(S.history[d.key] || { min: 0, n: 0 }) }));
    const el = $('fChart');
    const W = el.clientWidth || 300, H = 76, top = 14, base = 58, colW = W / 7, barW = Math.min(24, colW - 8);
    const max = Math.max(25, ...days.map(d => d.min));
    const cols = days.map((d, i) => {
      const cx = colW * i + colW / 2, isToday = d.key === tk;
      const h = d.min > 0 ? Math.max(3, (d.min / max) * (base - top)) : 0, y = base - h, r = Math.min(4, h, barW / 2);
      const x0 = cx - barW / 2, x1 = cx + barW / 2;
      const day = isToday ? 'Today' : d.date.toLocaleDateString('en-US', { weekday: 'short' });
      const mark = h
        ? `<path class="bar" d="M${x0} ${base}V${y + r}Q${x0} ${y} ${x0 + r} ${y}H${x1 - r}Q${x1} ${y} ${x1} ${y + r}V${base}z"/>
           <text class="v" x="${cx}" y="${y - 3}">${Math.round(d.min) || '<1'}</text>`
        : `<rect class="zero" x="${x0}" y="${base - 2}" width="${barW}" height="2" rx="1"/>`;
      return `<g class="col" data-i="${i}" data-x="${cx}" data-y="${h ? y : base}">
        <rect x="${colW * i}" y="0" width="${colW}" height="${H}" fill="transparent"/>${mark}
        <text class="${isToday ? 'today' : ''}" x="${cx}" y="${H - 4}">${day}</text></g>`;
    }).join('');
    const total = days.reduce((a, d) => a + d.min, 0);
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Focus minutes, last 7 days: ${days.map(d => `${d.date.toLocaleDateString('en-US', { weekday: 'short' })} ${Math.round(d.min)}`).join(', ')}">
      <line class="base" x1="0" x2="${W}" y1="${base + 0.5}" y2="${base + 0.5}"/>${cols}</svg><div class="tip" hidden></div>`;
    el.title = `Last 7 days: ${minText(total)}`;
    el.onmouseover = e => {
      const g = e.target.closest('.col');
      const tip = el.querySelector('.tip');
      if (!g) return;
      const d = days[+g.dataset.i];
      tip.textContent = `${d.date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })} · ${minText(d.min)} · ${plural(d.n, 'session')}`;
      tip.hidden = false;
      const w = tip.offsetWidth;
      tip.style.left = Math.max(w / 2, Math.min(W - w / 2, +g.dataset.x)) + 'px';
      tip.style.top = (+g.dataset.y - 4) + 'px';
    };
    el.onmouseleave = () => { el.querySelector('.tip').hidden = true; };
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

  $('lens').addEventListener('click', e => {
    const v = e.target.dataset.len;
    if (!v) return;
    S.focusLen = v === 'custom' ? S.customLen : +v;
    save(); renderFocus(); renderBar();
    if (v === 'custom') { $('customMin').focus(); $('customMin').select(); }
  });
  const setCustom = (commit) => {
    const raw = +$('customMin').value;
    if (!commit && !(raw >= CUSTOM_MIN && raw <= CUSTOM_MAX)) return; // wait until the number is valid
    S.customLen = S.focusLen = clampMin(raw);
    if (commit) $('customMin').value = S.customLen;
    save(); renderBar();
  };
  $('customMin').addEventListener('input', () => setCustom(false));
  $('customMin').addEventListener('change', () => setCustom(true));
  $('customMin').addEventListener('keydown', e => { if (e.key === 'Enter') { setCustom(true); startFocus(); } });
  $('fStart').addEventListener('click', startFocus);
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
    if (S.focus) tick(); else b.textContent = 'Focus ' + lenLabel(S.focusLen).replace(' min', 'm').replace(' sec', 's');
    $('pocket').textContent = S.pocket;
    $('bTreat').disabled = !!S.focus;
    $('bTreat').title = S.focus ? "Can't give treats while it's sleeping" : S.pocket ? 'Give a treat' : 'Finish a task to earn a treat';
    const left = S.tasks.filter(t => !t.d).length;
    $('bTasks').textContent = left ? `Tasks ${left}` : 'Tasks';
  }
  $('bFocus').addEventListener('click', () => togglePanel('focus'));
  $('bTasks').addEventListener('click', () => togglePanel('tasks'));
  $('bSet').addEventListener('click', () => togglePanel('settings'));
  $('bTreat').addEventListener('click', feed);

  /* ---------- Settings ---------- */
  const LOGIN = window.desk.loginItem();
  let UPD = window.desk.updateStatus();
  window.desk.onUpdate(u => {
    const was = UPD.state;
    UPD = u;
    if (u.state === 'ready' && was !== 'ready') DD.say('A new version is ready!', 4);
    if (open === 'settings') renderSettings();
  });
  function updText(u) {
    switch (u.state) {
      case 'off': return u.reason === 'dev' ? 'Off in dev mode' : u.reason === 'unconfigured' ? 'Not set up yet' : 'Not available';
      case 'checking': return 'Checking…';
      case 'latest': return 'Up to date';
      case 'downloading': return `Downloading v${u.version}… ${u.pct || 0}%`;
      case 'ready': return `v${u.version} is ready`;
      case 'error': return "Couldn't check";
      default: return '';
    }
  }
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
    $('statTxt').textContent = `So far: ${plural(S.stats.focus, 'focus session')} (${Math.round(S.stats.focusMin)} min), ${plural(S.stats.tasks, 'task')}, ${plural(S.stats.treats, 'treat')}`;
    document.querySelectorAll('#sizes button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.size === S.settings.size)));
    $('op').value = S.settings.opacity;
    $('opTxt').textContent = S.settings.opacity + '%';
    $('sound').checked = S.settings.sound;
    $('login').checked = LOGIN.on;
    $('login').disabled = !LOGIN.supported;
    $('loginRow').classList.toggle('off', !LOGIN.supported);
    $('loginNote').textContent = LOGIN.supported ? '' : '(installed app only)';
    $('updTxt').textContent = updText(UPD);
    $('updTxt').title = UPD.state === 'error' ? UPD.message || '' : '';
    const ub = $('updBtn'), ready = UPD.state === 'ready';
    ub.textContent = ready ? 'Restart' : 'Check';
    ub.title = ready ? 'Restart to update' : 'Check for updates';
    ub.classList.toggle('go', ready);
    ub.disabled = UPD.state === 'off' || UPD.state === 'checking' || UPD.state === 'downloading';
    $('ver').textContent = `Version ${INFO.version}${INFO.dev ? ' · dev mode' : ''}`;
  }
  $('name').addEventListener('change', e => { S.name = e.target.value.trim() || DD.DEFAULT_NAME; e.target.value = S.name; save(); });
  $('name').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
  $('sizes').addEventListener('click', e => {
    const s = e.target.dataset.size;
    if (!s) return;
    S.settings.size = s; window.desk.setSize(s); save(); renderSettings();
  });
  $('op').addEventListener('input', e => { S.settings.opacity = +e.target.value; applyLook(); renderSettings(); save(); });
  $('sound').addEventListener('change', e => { S.settings.sound = e.target.checked; save(); });
  $('testSound').addEventListener('click', () => DD.woof(1));
  $('login').addEventListener('change', e => { LOGIN.on = e.target.checked; window.desk.setLoginItem(LOGIN.on); });
  $('updBtn').addEventListener('click', () => (UPD.state === 'ready' ? window.desk.installUpdate() : window.desk.checkUpdate()));
  $('resetPos').addEventListener('click', () => window.desk.resetPos());
  $('hideBtn').addEventListener('click', () => { closePanel(); window.desk.hide(); });
  $('quitBtn').addEventListener('click', () => window.desk.quit());

  /* ---------- Startup ---------- */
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
  DD.__test = { get S() { return S; }, openPanel, completeTask, startFocus, feed, save, moveTask, nudgeTask, startEdit, finishEdit };
})();
