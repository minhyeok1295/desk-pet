// Bark sound: synthesized with Web Audio, no files
(() => {
  let ac = null;
  const audio = () => {
    try {
      ac = ac || new AudioContext();
      if (ac.state === 'suspended') ac.resume();
    } catch { ac = null; }
    return ac;
  };

  function woof(t0) {
    const a = ac;
    const o = a.createOscillator(), f = a.createBiquadFilter(), g = a.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(520, t0);
    o.frequency.exponentialRampToValueAtTime(170, t0 + 0.16);
    f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 1.2;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.55, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.2);
    const n = a.createBufferSource(), b = a.createBuffer(1, a.sampleRate * 0.08, a.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const ng = a.createGain(); ng.gain.value = 0.25; n.buffer = b;
    o.connect(f); n.connect(ng).connect(f); f.connect(g).connect(a.destination);
    o.start(t0); o.stop(t0 + 0.22); n.start(t0);
  }

  // "woof woof" `times` times
  DD.woof = (times = 2) => {
    if (!audio()) return;
    const t = ac.currentTime + 0.05;
    for (let r = 0; r < times; r++) { woof(t + r * 0.75); woof(t + r * 0.75 + 0.28); }
  };
})();
