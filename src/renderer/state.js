// 데이터와 규칙 (친밀도·기분·간식·할 일). 화면 그리기와는 분리.
(() => {
  const DD = (window.DD = {});

  DD.RULES = {
    focusXp: min => Math.max(5, Math.round(min * 0.8)), // 25분 집중 = +20
    taskXp: 10,               // 할 일 완료 = +10, 간식 +1
    needForLevel: lv => 40 + (lv - 1) * 20, // Lv1→2: 40, Lv2→3: 60 ...
    treatMood: 15,            // 간식 하나에 기분 +15
    petMood: 2,               // 쓰다듬기 +2 (20초에 한 번)
    moodDecayMin: 5,          // 켜져 있을 때 5분마다 기분 -1
    offlineDecayMin: 15,      // 꺼져 있던 동안 15분마다 -1
    offlineDecayMax: 30,      // 꺼져 있던 동안 최대 -30
    moodFloor: 5,
  };

  DD.fresh = () => ({
    v: 1,
    name: '콩이',
    xp: 0,        // 친밀도 경험치: 줄지 않음
    mood: 70,     // 기분 0~100: 시간이 지나면 조금씩 내려감
    pocket: 0,    // 주머니 속 간식
    tasks: [],    // {id, t, d, doneAt}
    cur: 0,       // 지금 하는 일 id
    next: 1,
    day: '',
    focusLen: 25,
    focus: null,  // {end, len, taskId}
    settings: { size: 'm', opacity: 100, sound: true },
    stats: { focus: 0, focusMin: 0, tasks: 0, treats: 0 },
    lastSeen: 0,
  });

  DD.load = () => {
    const raw = window.desk.load();
    const S = Object.assign(DD.fresh(), raw || {});
    S.settings = Object.assign(DD.fresh().settings, S.settings || {});
    S.stats = Object.assign(DD.fresh().stats, S.stats || {});
    if (!raw) S.tasks = [{ id: S.next++, t: '첫 할 일을 적어 보세요', d: false }];
    // 꺼져 있던 동안의 기분 변화
    if (S.lastSeen) {
      const mins = (Date.now() - S.lastSeen) / 60000;
      const drop = Math.min(DD.RULES.offlineDecayMax, Math.floor(mins / DD.RULES.offlineDecayMin));
      S.mood = Math.max(Math.min(S.mood, DD.RULES.moodFloor), S.mood - drop);
    }
    return S;
  };

  DD.level = xp => {
    let lv = 1, rest = xp, need = DD.RULES.needForLevel(1);
    while (rest >= need) { rest -= need; lv++; need = DD.RULES.needForLevel(lv); }
    return { lv, cur: rest, need };
  };

  DD.moodText = m => (m > 75 ? '신남' : m > 45 ? '좋음' : m > 20 ? '심심' : '시무룩');

  DD.today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  };

  DD.fmt = ms => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  };

  DD.esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
})();
