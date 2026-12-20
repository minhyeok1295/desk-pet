// Dog movement and drawing (2D SVG here; the 3D look is in dog3d.js)
(() => {
  const W = 328, GY = 116, K = 1.1; // stage width, ground height, dog scale
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const svg = document.getElementById('dogsvg');
  const bubbleEl = document.getElementById('bubble');
  svg.setAttribute('viewBox', `0 0 ${W} 130`);

  const dog = (DD.dog = { x: W * 0.6, dir: -1, mode: 'sit', t: 2, target: 200, phase: 0, heart: 0, eat: 0, say: '', sayT: 0 });
  const snacks = [];
  // hooks filled in by app.js
  let hooks = { focusing: () => false, mood: () => 70, onAte: () => {}, want3d: () => false };
  DD.dogHooks = h => { hooks = { ...hooks, ...h }; };

  function pick() {
    const r = Math.random();
    if (snacks.length) { dog.mode = 'treat'; return; }
    if (hooks.focusing()) { dog.mode = 'sleep'; dog.t = 60; return; }
    const mood = hooks.mood();
    if (mood < 25 && r < 0.5) { dog.mode = 'sleep'; dog.t = 14 + Math.random() * 10; return; }
    if (r < 0.42) { dog.mode = 'walk'; dog.target = 40 + Math.random() * (W - 80); dog.t = 9; }
    else if (r < 0.62) { dog.mode = 'sit'; dog.t = 4 + Math.random() * 4; }
    else if (r < 0.77) { dog.mode = 'sniff'; dog.t = 3 + Math.random() * 2; }
    else if (r < 0.85 && mood > 55) { dog.mode = 'zoom'; dog.target = dog.x < W / 2 ? W - 40 : 40; dog.t = 5; }
    else if (r < 0.92) { dog.mode = 'stretch'; dog.t = 2.5; }
    else { dog.mode = 'sleep'; dog.t = 10 + Math.random() * 12; }
  }

  DD.dogSleep = () => { dog.mode = 'sleep'; dog.t = 60; dog.sayT = 0; };
  DD.dogWake = () => { if (dog.mode === 'sleep') { dog.mode = 'stretch'; dog.t = 1.5; } };
  DD.dogBark = () => { dog.mode = 'bark'; dog.t = 2.2; };
  DD.dogZoom = () => { dog.mode = 'zoom'; dog.target = dog.x < W / 2 ? W - 40 : 40; dog.t = 5; };
  DD.dogHeart = (sec = 1.8) => { dog.heart = sec; };
  DD.dogBox = () => {
    // rough position of the dog on screen (stage coordinates)
    return { x: dog.x, y: GY };
  };
  DD.say = (text, sec = 3) => {
    if (hooks.focusing()) return; // stay quiet during focus
    dog.say = text; dog.sayT = sec;
  };
  DD.dropTreat = () => {
    const x = Math.max(30, Math.min(W - 30, dog.x + (Math.random() < 0.5 ? -1 : 1) * (40 + Math.random() * 50)));
    snacks.push({ x, y: -10, vy: 0, land: false });
    if (dog.mode === 'sleep') { dog.mode = 'sit'; dog.t = 0.5; }
  };

  function step(dt) {
    dog.phase += dt; dog.t -= dt;
    if (dog.sayT > 0) dog.sayT -= dt;
    if (dog.heart > 0) dog.heart -= dt;
    if (dog.eat > 0) dog.eat -= dt;
    for (const s of snacks) if (!s.land) { s.vy += 500 * dt; s.y += s.vy * dt; if (s.y >= GY - 2) { s.y = GY - 2; s.land = true; } }
    if (snacks.length && dog.mode !== 'bark' && dog.mode !== 'treat' && dog.eat <= 0) dog.mode = 'treat';
    if (hooks.focusing() && dog.mode !== 'sleep' && dog.mode !== 'treat') DD.dogSleep();

    const mv = (goal, sp) => {
      const d = goal - dog.x;
      if (Math.abs(d) < 3) return true;
      dog.dir = d > 0 ? 1 : -1;
      dog.x += Math.sign(d) * Math.min(Math.abs(d), sp * dt);
      return false;
    };
    switch (dog.mode) {
      case 'walk': if (mv(dog.target, 36) || dog.t < 0) pick(); break;
      case 'zoom': if (mv(dog.target, 130) || dog.t < 0) pick(); break;
      case 'treat': {
        if (!snacks.length) { pick(); break; }
        const s = snacks.reduce((a, b) => (Math.abs(a.x - dog.x) < Math.abs(b.x - dog.x) ? a : b));
        if (mv(s.x + (dog.x < s.x ? -18 : 18), 110) && s.land) {
          dog.dir = s.x > dog.x ? 1 : -1;
          snacks.splice(snacks.indexOf(s), 1);
          dog.eat = 1.8; dog.heart = 2; dog.mode = 'sit'; dog.t = 2.5;
          hooks.onAte();
        }
        break;
      }
      default: if (dog.t < 0) pick();
    }
    dog.x = Math.max(34, Math.min(W - 34, dog.x));
  }

  /* ---------- Drawing ---------- */
  function dogSVG() {
    const m = dog.mode, p = dog.phase, moving = isMoving();
    const sp = m === 'zoom' || m === 'treat' ? 18 : 9;
    const leg = moving && !reduce ? Math.sin(p * sp) * 5 : 0;
    const wag = reduce ? 0 : Math.sin(p * (m === 'sleep' ? 1 : m === 'bark' || dog.heart > 0 ? 28 : 12)) * (m === 'sleep' ? 3 : 16);
    const bob = moving && !reduce ? Math.abs(Math.sin(p * sp)) * -2 : 0;
    const fur = '#e8a15c', dark = '#b8733a', belly = '#fbe3c2';
    if (m === 'sleep') {
      const br = reduce ? 0 : Math.sin(p * 2) * 1;
      return `<ellipse cx="0" cy="2" rx="30" ry="5" fill="#000" opacity=".18"/>
      <path d="M-28 0 Q-30 -${18 + br} 0 -${20 + br} Q26 -${20 + br} 28 0z" fill="${fur}"/>
      <path d="M24 -4 Q36 -${8 + wag * 0.3} 32 2" stroke="${fur}" stroke-width="6" fill="none" stroke-linecap="round"/>
      <circle cx="-22" cy="-10" r="12" fill="${fur}"/><path d="M-30 -18 Q-40 -12 -32 -2 Q-28 -10 -26 -16z" fill="${dark}"/>
      <ellipse cx="-31" cy="-5" rx="5" ry="3.5" fill="${belly}"/><circle cx="-35" cy="-6" r="1.8" fill="#2a1a10"/>
      <path d="M-24 -11 q3 2 6 0" stroke="#2a1a10" stroke-width="1.5" fill="none" stroke-linecap="round"/>
      ${zzSVG(-28)}`;
    }
    const sit = m === 'sit' || m === 'bark' || dog.eat > 0, str = m === 'stretch', sniff = m === 'sniff';
    const headY = sit ? -40 : sniff || str ? -14 : -30, headX = sit ? 14 : str ? 24 : 20;
    const mouth = m === 'bark' && Math.sin(p * 14) > 0;
    const body = sit
      ? `<path d="M-12 0 Q-18 -24 0 -30 Q14 -30 14 -14 L12 0z" fill="${fur}"/><ellipse cx="6" cy="-16" rx="6" ry="10" fill="${belly}"/>
        <rect x="2" y="-12" width="6" height="12" rx="3" fill="${fur}"/><rect x="9" y="-12" width="6" height="12" rx="3" fill="${dark}"/>
        <ellipse cx="-10" cy="-3" rx="10" ry="6" fill="${dark}"/>
        <path d="M-14 -6 Q-24 ${-12 - wag * 0.4} -26 ${-20 - wag * 0.3}" stroke="${fur}" stroke-width="5" fill="none" stroke-linecap="round"/>`
      : `<g transform="translate(0 ${bob}) ${str ? 'rotate(14 20 -4)' : ''}">
        <rect x="-18" y="-10" width="6" height="${10 + leg * 0.2}" rx="3" fill="${dark}" transform="rotate(${-leg * 3} -15 -10)"/>
        <rect x="10" y="-10" width="6" height="${10 - leg * 0.2}" rx="3" fill="${dark}" transform="rotate(${leg * 3} 13 -10)"/>
        <path d="M-24 -16 Q-30 ${-22 - wag * 0.5} -34 ${-30 - wag * 0.2}" stroke="${fur}" stroke-width="5" fill="none" stroke-linecap="round"/>
        <ellipse cx="0" cy="-18" rx="25" ry="12" fill="${fur}"/><ellipse cx="2" cy="-12" rx="17" ry="5" fill="${belly}"/>
        <rect x="-14" y="-10" width="6" height="${10 - leg * 0.2}" rx="3" fill="${fur}" transform="rotate(${leg * 3} -11 -10)"/>
        <rect x="14" y="-10" width="6" height="${10 + leg * 0.2}" rx="3" fill="${fur}" transform="rotate(${-leg * 3} 17 -10)"/></g>`;
    const head = `<g transform="translate(${headX} ${headY + (sit ? 0 : bob)}) rotate(${sniff ? 20 : m === 'bark' ? -12 : 0})">
      <circle r="13" fill="${fur}"/>
      <path d="M-8 -10 Q-18 -6 -12 8 Q-6 2 -4 -8z" fill="${dark}"/>
      <ellipse cx="11" cy="4" rx="9" ry="6.5" fill="${belly}"/>
      <ellipse cx="18" cy="1" rx="3" ry="2.4" fill="#2a1a10"/>
      ${dog.heart > 0 || mouth ? `<path d="M3 -4 q3 -3 6 0" stroke="#2a1a10" stroke-width="1.8" fill="none" stroke-linecap="round"/>` : `<circle cx="6" cy="-3" r="2.2" fill="#2a1a10"/><circle cx="6.7" cy="-3.8" r=".7" fill="#fff"/>`}
      ${mouth ? `<path d="M8 8 Q14 16 19 7z" fill="#7a2a20"/><path d="M11 10 q3 4 6 0" fill="#ff8a8a"/>` : `<path d="M10 8 q4 3 8 0" stroke="#2a1a10" stroke-width="1.4" fill="none" stroke-linecap="round"/>`}
      ${dog.eat > 0 ? `<rect x="16" y="6" width="12" height="4" rx="2" fill="#f3e2c0" stroke="#c9a46a"/>` : ''}
      <circle cx="-2" cy="4" r="3" fill="#ff9e9e" opacity=".5"/></g>
      <path d="M${headX - 10} ${headY + 10} q10 6 20 0" stroke="#ff6f4f" stroke-width="3.5" fill="none" stroke-linecap="round"/>`;
    return `<ellipse cx="0" cy="2" rx="26" ry="4.5" fill="#000" opacity=".18"/>${body}${head}${heartSVG(headX, headY)}`;
  }

  // Hearts and "z z" float above the dog in both the 2D and 3D looks (dog-local coordinates)
  function zzSVG(y) {
    return `<g transform="scale(${dog.dir} 1)"><text x="${dog.dir > 0 ? -2 : -16}" y="${y}" font-size="${11 + Math.sin(dog.phase * 1.5) * 2}" font-weight="700" fill="#5a6f9a" stroke="#fff" stroke-width="3" paint-order="stroke">z z</text></g>`;
  }
  function heartSVG(headX, headY) {
    return dog.heart > 0
      ? `<path transform="translate(${headX} ${headY - 24 - (1.8 - dog.heart) * 10})" d="M0 4 C-10 -4 -6 -12 0 -6 C6 -12 10 -4 0 4z" fill="#ff5a7a" opacity="${Math.min(1, dog.heart)}"/>`
      : '';
  }
  function overlay3d() {
    if (dog.mode === 'sleep') return zzSVG(-34);
    const sit = dog.mode === 'sit' || dog.mode === 'bark' || dog.eat > 0;
    return heartSVG(sit ? 16 : 22, sit ? -46 : -36);
  }
  function isMoving() {
    return dog.mode === 'walk' || dog.mode === 'zoom' || (dog.mode === 'treat' && snacks.length > 0);
  }

  const treatSVG = s => `<g transform="translate(${s.x.toFixed(1)} ${s.y.toFixed(1)}) rotate(${s.land ? 0 : s.y * 3})"><path d="M-9 -3a3 3 0 0 1 5 0h8a3 3 0 1 1 1 4 3 3 0 1 1-1 4h-8a3 3 0 1 1-5 0 3 3 0 0 1 0-8z" fill="#f3e2c0" stroke="#c9a46a" stroke-width="1.2"/></g>`;

  // 3D look: dog3d.js (an ES module) sets DD.r3 when it loads. If it never loads
  // or WebGL isn't available, fall back to the 2D dog.
  const started = performance.now();
  function look() {
    if (!hooks.want3d()) return '2d';
    if (DD.r3) return DD.r3.failed() ? '2d' : '3d';
    return performance.now() - started > 4000 ? '2d' : 'wait';
  }
  DD.dogLook = look;

  function draw() {
    const lk = look();
    let drawn = '';
    if (lk === '3d') {
      if (DD.r3.draw(dog, snacks, { W, H: 130, GY, K, reduce, moving: isMoving() })) drawn = overlay3d();
    } else if (lk === '2d') {
      if (DD.r3) DD.r3.hide();
      drawn = dogSVG();
    }
    // A transparent .hit rect so only the area around the dog catches clicks
    svg.innerHTML = (lk === '2d' ? snacks.map(treatSVG).join('') : '') +
      `<g class="hit" id="dogHit" transform="translate(${dog.x.toFixed(1)} ${GY}) scale(${dog.dir * K} ${K})">` +
      `<rect x="-38" y="-62" width="76" height="68" fill="transparent"/>${drawn}</g>`;
    const show = dog.sayT > 0 && dog.say && !hooks.focusing();
    if (show) {
      if (bubbleEl.textContent !== dog.say) bubbleEl.textContent = dog.say;
      bubbleEl.hidden = false;
      const w = bubbleEl.offsetWidth, h = bubbleEl.offsetHeight;
      const headTop = dog.mode === 'sleep' ? GY - 40 : GY - 66;
      bubbleEl.style.left = Math.max(2, Math.min(W - w - 2, dog.x - w / 2)) + 'px';
      bubbleEl.style.top = Math.max(0, headTop - h - 4) + 'px';
    } else bubbleEl.hidden = true;
  }

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    step(dt); draw();
    requestAnimationFrame(loop);
  }
  DD.dogStart = () => requestAnimationFrame(loop);
})();
