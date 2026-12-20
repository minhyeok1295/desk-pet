// Data and rules (bond, mood, treats, tasks), shared by every window. Kept separate from drawing.
(() => {
  const DD = (window.DD = {});

  DD.RULES = {
    focusXp: min => Math.max(5, Math.round(min * 0.8)), // 30 min = +24, 60 = +48, 90 = +72
    taskXp: 10,               // finishing a task = +10, plus 1 treat
    needForLevel: lv => 40 + (lv - 1) * 20, // Lv1→2: 40, Lv2→3: 60 ...
    treatMood: 15,            // each treat = mood +15
    petMood: 2,               // petting = +2 (once per 20 s)
    moodDecayMin: 5,          // while running: mood -1 every 5 min
    offlineDecayMin: 15,      // while closed: -1 every 15 min
    offlineDecayMax: 30,      // while closed: at most -30
    moodFloor: 5,
    focusTreats: min => Math.max(1, Math.floor(min / 30)), // treats per finished session: 1 per 30 min (at least 1)
    streakBonus: days => Math.min(25, days * 5),           // first session of the day: +5 bond per streak day, up to +25
    historyDays: 60,                                       // how many days of focus history to keep
  };

  const DEFAULT_NAME = 'Bean';
  const STARTER_TASK = 'Write your first task';

  DD.fresh = () => ({
    v: 1,
    name: DEFAULT_NAME,
    xp: 0,        // bond points: never go down
    mood: 70,     // mood 0–100: slowly drops over time
    pocket: 0,    // treats in the pocket
    tasks: [],    // {id, t, d, doneAt}
    cur: 0,       // id of the current task
    next: 1,
    day: '',
    focusLen: 30,
    customLen: 45, // last custom focus length in minutes
    focus: null,  // {end, len, taskId}
    settings: { size: 'm', opacity: 100, sound: true, look: '3d' }, // look: '3d' or '2d'
    stats: { focus: 0, focusMin: 0, tasks: 0, treats: 0 },
    history: {},  // { dayKey: { min, n } } finished focus minutes and sessions per day
    lastSeen: 0,
  });

  // Fill in defaults and migrate old saves. Safe to run in any window.
  DD.normalize = raw => {
    const S = Object.assign(DD.fresh(), raw || {});
    S.settings = Object.assign(DD.fresh().settings, S.settings || {});
    S.stats = Object.assign(DD.fresh().stats, S.stats || {});
    S.history = S.history || {};
    if (!raw) S.tasks = [{ id: S.next++, t: STARTER_TASK, d: false }];
    // Saves from the Korean version: swap the untouched defaults for English ones
    if (S.name === '콩이') S.name = DEFAULT_NAME;
    for (const t of S.tasks) if (t.t === '첫 할 일을 적어 보세요') t.t = STARTER_TASK;
    return S;
  };

  // Overlay only: load from the shared store and apply the mood drop for the time the app was closed
  DD.load = () => {
    const S = DD.normalize(window.desk.getState());
    if (S.lastSeen) {
      const mins = (Date.now() - S.lastSeen) / 60000;
      const drop = Math.min(DD.RULES.offlineDecayMax, Math.floor(mins / DD.RULES.offlineDecayMin));
      S.mood = Math.max(Math.min(S.mood, DD.RULES.moodFloor), S.mood - drop);
    }
    return S;
  };
  DD.DEFAULT_NAME = DEFAULT_NAME;

  DD.level = xp => {
    let lv = 1, rest = xp, need = DD.RULES.needForLevel(1);
    while (rest >= need) { rest -= need; lv++; need = DD.RULES.needForLevel(lv); }
    return { lv, cur: rest, need };
  };

  DD.moodText = m => (m > 75 ? 'Excited' : m > 45 ? 'Happy' : m > 20 ? 'Bored' : 'Sulky');

  DD.dayKey = d => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  DD.today = () => DD.dayKey(new Date());
  // The last n days, oldest first: [{ key, date }]
  DD.lastDays = n => Array.from({ length: n }, (_, i) => {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - (n - 1 - i));
    return { key: DD.dayKey(d), date: d };
  });

  // Record a finished focus session for today; drops days older than RULES.historyDays
  DD.logFocus = (S, min) => {
    const k = DD.today();
    const h = (S.history[k] = S.history[k] || { min: 0, n: 0 });
    h.min += min; h.n++;
    const keep = new Set(DD.lastDays(DD.RULES.historyDays).map(d => d.key));
    for (const key of Object.keys(S.history)) if (!keep.has(key)) delete S.history[key];
  };

  // Days in a row with at least one finished session, ending today
  // (or yesterday, so the streak isn't lost before today's first session)
  DD.streak = S => {
    const days = DD.lastDays(DD.RULES.historyDays).reverse();
    let i = S.history[days[0].key] ? 0 : 1, n = 0;
    while (i < days.length && S.history[days[i].key]) { n++; i++; }
    return n;
  };

  DD.fmt = ms => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  };

  DD.plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  DD.minText = m => (m > 0 && m < 1 ? '<1 min' : m < 60 ? `${Math.round(m)} min` : `${Math.floor(m / 60)}h ${Math.round(m % 60)}m`);

  /* ---------- Focus lengths ---------- */
  DD.CUSTOM_MIN = 1; DD.CUSTOM_MAX = 240;
  // Presets as [minutes, label]; the 10-second one is a test option shown only in dev mode
  DD.focusLens = dev => (dev ? [[10 / 60, '10 sec']] : []).concat([[30, '30 min'], [60, '60 min'], [90, '90 min']]);
  DD.isPreset = (m, dev) => DD.focusLens(dev).some(l => l[0] === m);
  DD.lenLabel = (m, dev) => (DD.focusLens(dev).find(l => l[0] === m) || [0, `${m} min`])[1];
  DD.clampMin = (m, fallback) => Math.max(DD.CUSTOM_MIN, Math.min(DD.CUSTOM_MAX, Math.round(m) || fallback));

  /* ---------- Sync with the shared store in the main process ----------
     Each window keeps a local copy S. commit(S) sends only the top-level keys
     that changed since the last commit or incoming change, so two windows
     editing different things don't overwrite each other. */
  DD.sync = (() => {
    let snap = {};
    const j = v => JSON.stringify(v === undefined ? null : v);
    return {
      mark(S) { snap = {}; for (const k of Object.keys(S)) snap[k] = j(S[k]); },
      commit(S, now) {
        const patch = {};
        let n = 0;
        for (const k of Object.keys(S)) {
          const v = j(S[k]);
          if (v !== snap[k]) { patch[k] = S[k]; snap[k] = v; n++; }
        }
        if (n) (now ? window.desk.patchNow : window.desk.patch)(patch);
        return n;
      },
      // fn(keys) runs after the incoming change has been merged into S
      listen(getS, fn) {
        window.desk.onState(patch => {
          const S = getS();
          for (const k of Object.keys(patch)) { S[k] = patch[k]; snap[k] = j(patch[k]); }
          fn(Object.keys(patch));
        });
      },
    };
  })();

  DD.esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
})();
