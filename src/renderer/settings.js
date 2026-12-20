// Settings window: the dog's name and stats, focus length, size, opacity, sound,
// start with Windows, updates, and quitting the app. Changes go to the shared store
// and show up on the dog right away.
(() => {
  const $ = id => document.getElementById(id);
  const INFO = window.desk.info();
  let S = DD.normalize(window.desk.getState());
  DD.sync.mark(S);
  const save = () => DD.sync.commit(S);
  const plural = DD.plural, minText = DD.minText;

  /* ---------- Your dog ---------- */
  function renderDog() {
    if (document.activeElement !== $('name')) $('name').value = S.name;
    const L = DD.level(S.xp);
    $('lv').textContent = 'Lv.' + L.lv;
    $('xpBar').style.width = (L.cur / L.need * 100).toFixed(1) + '%';
    $('xpTxt').textContent = `${L.cur}/${L.need}`;
    $('moodBar').style.width = S.mood + '%';
    $('moodTxt').textContent = DD.moodText(S.mood);
    $('statTxt').textContent = `So far: ${plural(S.stats.focus, 'focus session')} (${Math.round(S.stats.focusMin)} min), ${plural(S.stats.tasks, 'task')}, ${plural(S.stats.treats, 'treat')}`;
    renderHistory();
  }
  $('name').addEventListener('change', e => { S.name = e.target.value.trim() || DD.DEFAULT_NAME; e.target.value = S.name; save(); });
  $('name').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });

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
  let lastW = 0;
  addEventListener('resize', () => { const w = $('fChart').clientWidth; if (w !== lastW) { lastW = w; renderHistory(); } });

  /* ---------- Focus length ---------- */
  const LENS = DD.focusLens(INFO.dev);
  function renderFocus() {
    const custom = !DD.isPreset(S.focusLen, INFO.dev);
    $('lens').innerHTML = LENS.map(([m, l]) => `<button data-len="${m}" aria-pressed="${S.focusLen === m}">${l}</button>`).join('') +
      `<button data-len="custom" aria-pressed="${custom}">Custom</button>`;
    $('customRow').hidden = !custom;
    if (document.activeElement !== $('customMin')) $('customMin').value = S.customLen;
  }
  $('lens').addEventListener('click', e => {
    const v = e.target.dataset.len;
    if (!v) return;
    S.focusLen = v === 'custom' ? S.customLen : +v;
    save(); renderFocus();
    if (v === 'custom') { $('customMin').focus(); $('customMin').select(); }
  });
  const setCustom = commit => {
    const raw = +$('customMin').value;
    if (!commit && !(raw >= DD.CUSTOM_MIN && raw <= DD.CUSTOM_MAX)) return; // wait until the number is valid
    S.customLen = S.focusLen = DD.clampMin(raw, S.customLen);
    if (commit) $('customMin').value = S.customLen;
    save();
  };
  $('customMin').addEventListener('input', () => setCustom(false));
  $('customMin').addEventListener('change', () => setCustom(true));
  $('customMin').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });

  /* ---------- On screen ---------- */
  // Same GPU as the overlay, so if WebGL is missing here the dog fell back to 2D there too
  const HAS_WEBGL = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();
  function renderLook() {
    document.querySelectorAll('#looks button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.look === S.settings.look)));
    $('lookNote').hidden = HAS_WEBGL || S.settings.look !== '3d';
    document.querySelectorAll('#sizes button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.size === S.settings.size)));
    $('op').value = S.settings.opacity;
    $('opTxt').textContent = S.settings.opacity + '%';
    $('sound').checked = S.settings.sound;
  }
  $('sizes').addEventListener('click', e => {
    const s = e.target.dataset.size;
    if (!s) return;
    S.settings.size = s; window.desk.setSize(s); save(); renderLook();
  });
  $('looks').addEventListener('click', e => {
    const l = e.target.dataset.look;
    if (!l) return;
    S.settings.look = l; save(); renderLook();
  });
  $('op').addEventListener('input', e => { S.settings.opacity = +e.target.value; renderLook(); save(); });
  $('sound').addEventListener('change', e => { S.settings.sound = e.target.checked; save(); });
  $('testSound').addEventListener('click', () => DD.woof(1));
  $('resetPos').addEventListener('click', () => window.desk.resetPos());
  $('toggleDog').addEventListener('click', () => window.desk.toggleDog());

  /* ---------- App ---------- */
  const LOGIN = window.desk.loginItem();
  let UPD = window.desk.updateStatus();
  window.desk.onUpdate(u => { UPD = u; renderApp(); });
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
  function renderApp() {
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
  $('login').addEventListener('change', e => { LOGIN.on = e.target.checked; window.desk.setLoginItem(LOGIN.on); });
  $('updBtn').addEventListener('click', () => (UPD.state === 'ready' ? window.desk.installUpdate() : window.desk.checkUpdate()));
  $('quitBtn').addEventListener('click', () => window.desk.quit());

  /* ---------- Changes from the overlay or the Tasks window ---------- */
  DD.sync.listen(() => S, keys => {
    if (keys.some(k => ['name', 'xp', 'mood', 'stats', 'history'].includes(k))) renderDog();
    if (keys.some(k => k === 'focusLen' || k === 'customLen')) renderFocus();
    if (keys.includes('settings')) renderLook();
  });

  function renderAll() { renderDog(); renderFocus(); renderLook(); renderApp(); }
  renderAll();

  // For the smoke test (not used normally)
  DD.__test = { get S() { return S; }, save, renderAll };
})();
