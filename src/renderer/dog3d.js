// 3D dog: draws the same dog state as the SVG renderer in dog.js, with Three.js.
// dog.js keeps the behavior (walk, sit, sniff, zoom, stretch, sleep, bark, treats)
// and calls DD.r3.draw() each frame when the 3D look is on. The click area, hearts
// and "z z" stay in the SVG layer on top, so petting and click-through work the same.
import * as THREE from '../../node_modules/three/build/three.module.js';

const DD = window.DD;
const FUR = '#e8a15c', DARK = '#b8733a', BELLY = '#fbe3c2', INK = '#2a1a10', LINE = '#5a3a22';
const TILT = 0.22;            // camera looks down a little, so the dog has depth
const FACE = 0.45;            // the dog turns this far toward the viewer when walking
const FPS = 30, FPS_SLEEP = 15;

let R = null;                 // { renderer, scene, camera, canvas, rig, ... } once set up
let failed = false;
let lost = false;

/* ---------- Materials ---------- */
// 3-step toon shading for a soft cartoon look
function toonRamp() {
  const data = new Uint8Array([90, 90, 90, 255, 180, 180, 180, 255, 255, 255, 255, 255]);
  const t = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

function makeMaterials() {
  const ramp = toonRamp();
  const toon = c => new THREE.MeshToonMaterial({ color: c, gradientMap: ramp });
  return {
    fur: toon(FUR), dark: toon(DARK), belly: toon(BELLY), collar: toon('#ff6f4f'), tag: toon('#f2c94c'),
    bone: toon('#f3e2c0'), mouth: toon('#7a2a20'), tongue: toon('#ff8a8a'),
    ink: new THREE.MeshBasicMaterial({ color: INK }),
    shine: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    blush: new THREE.MeshBasicMaterial({ color: '#ff9e9e', transparent: true, opacity: 0.5, depthWrite: false }),
    line: new THREE.MeshBasicMaterial({ color: LINE, side: THREE.BackSide }),
    shadow: new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.18, depthWrite: false }),
  };
}

/* ---------- Building the dog from simple shapes ---------- */
const SPHERE = new THREE.SphereGeometry(1, 24, 16);
const SPHERE_LO = new THREE.SphereGeometry(1, 12, 8);

// A mesh with an optional outline (an inverted copy, slightly larger)
function part(geo, mat, { pos = [0, 0, 0], scale = [1, 1, 1], rot = [0, 0, 0], outline = 0, M } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(...pos); m.scale.set(...scale); m.rotation.set(...rot);
  if (outline) {
    const o = new THREE.Mesh(geo, M.line);
    o.scale.setScalar(1 + outline);
    m.add(o);
  }
  return m;
}
const group = (parent, pos = [0, 0, 0]) => { const g = new THREE.Group(); g.position.set(...pos); parent.add(g); return g; };

// Model units match the SVG dog: +x is forward, +y is up, the ground is y = 0.
function buildDog(M) {
  const root = new THREE.Group();
  const P = { M };

  // Soft shadow on the ground (doesn't turn with the dog)
  P.shadow = part(new THREE.CircleGeometry(1, 32), M.shadow, { pos: [0, 0.2, -16], scale: [27, 5, 1] });
  P.shadow.renderOrder = -1;
  root.add(P.shadow);

  P.yaw = group(root);                         // turns the whole dog left/right
  P.lift = group(P.yaw);                       // moves it up/down (bob, hop, lying down)
  P.torso = group(P.lift, [-13, 12, 0]);       // pivot at the rear hip: tilts up to sit, down to bow

  const at = (x, y, z = 0) => [x + 13, y - 12, z]; // model position → torso-local position
  P.body = part(SPHERE, M.fur, { pos: at(0, 18), scale: [24, 12.5, 12.5], outline: 0.06, M });
  P.torso.add(P.body);
  P.torso.add(part(SPHERE, M.belly, { pos: at(3, 13.5), scale: [16, 7, 10] }));
  for (const z of [-7.5, 7.5]) P.torso.add(part(SPHERE, M.fur, { pos: at(-12, 14, z), scale: [9, 9, 5], outline: 0.08, M })); // haunches

  // Legs: each hangs from a hip pivot, so rotating the pivot swings the leg
  const LEG = new THREE.CapsuleGeometry(3.4, 6, 4, 12);
  const leg = (x, z, mat) => {
    const hip = group(P.torso, at(x, 11, z));
    hip.add(part(LEG, mat, { pos: [0, -5.6, 0], outline: 0.12, M }));
    return hip;
  };
  P.legs = {
    fl: leg(13, 6.5, M.fur), fr: leg(13, -6.5, M.dark),
    rl: leg(-13, 6.5, M.fur), rr: leg(-13, -6.5, M.dark),
  };

  // Tail: wag (around x) → lift (around z) → the tail itself pointing up
  P.tailBase = group(P.torso, at(-22, 21));
  P.tailTilt = group(P.tailBase);
  P.tailTilt.add(part(new THREE.CapsuleGeometry(2.6, 10, 4, 10), M.fur, { pos: [0, 7, 0], outline: 0.12, M }));

  // Collar with a little tag
  const collar = part(new THREE.TorusGeometry(9.5, 1.7, 8, 24), M.collar, { pos: at(16.5, 24), rot: [0, Math.PI / 2, 0] });
  collar.rotation.order = 'YXZ'; collar.rotation.x = -0.75;
  P.torso.add(collar);
  P.torso.add(part(SPHERE_LO, M.tag, { pos: at(22, 17.5, 0), scale: [2, 2, 1.2] }));

  // Head
  P.head = group(P.torso, at(18, 30));
  const H = P.head;
  H.add(part(SPHERE, M.fur, { pos: [2, 2, 0], scale: [12.5, 12.5, 12.5], outline: 0.06, M }));
  H.add(part(SPHERE, M.belly, { pos: [12, -2, 0], scale: [7.5, 6, 7], outline: 0.08, M }));  // snout
  H.add(part(SPHERE_LO, M.ink, { pos: [19.2, 0.5, 0], scale: [2.6, 2.2, 2.6] }));            // nose
  H.add(part(SPHERE_LO, M.shine, { pos: [20.3, 1.6, 1.2], scale: [0.7, 0.6, 0.7] }));
  P.eyes = [];
  for (const s of [1, -1]) {
    const eye = group(H, [9.9, 6, 8.2 * s]);
    eye.add(part(SPHERE_LO, M.ink, { scale: [2.3, 2.3, 2.3] }));
    eye.add(part(SPHERE_LO, M.shine, { pos: [1, 0.9, 1.4 * s], scale: [0.7, 0.7, 0.7] }));
    P.eyes.push(eye);
    H.add(part(SPHERE_LO, M.blush, { pos: [7, -1.5, 10.6 * s], scale: [2.6, 1.6, 0.6] }));
  }
  // Floppy ears hang from the top of the head
  P.ears = [];
  for (const s of [1, -1]) {
    const ear = group(H, [0, 10, 10 * s]);
    ear.add(part(SPHERE, M.dark, { pos: [0, -7.5, 0], scale: [5.8, 10, 2.4], outline: 0.1, M }));
    ear.userData.side = s;
    P.ears.push(ear);
  }
  // Mouth: a dark inside, and a lower jaw that opens when barking or chewing
  H.add(part(SPHERE_LO, M.mouth, { pos: [11, -5, 0], scale: [6, 2.2, 4.6] }));
  P.jaw = group(H, [7, -5, 0]);
  P.jaw.add(part(SPHERE, M.belly, { pos: [5.5, -1.5, 0], scale: [6.5, 2.6, 5.4], outline: 0.1, M }));
  P.jaw.add(part(SPHERE_LO, M.tongue, { pos: [6, -0.2, 0], scale: [4, 1, 3] }));
  P.boneInMouth = makeBone(M);
  P.boneInMouth.position.set(12, 0.5, 0);
  P.boneInMouth.rotation.y = Math.PI / 2;
  P.boneInMouth.scale.setScalar(0.8);
  P.jaw.add(P.boneInMouth);

  P.root = root;
  return P;
}

function makeBone(M) {
  const g = new THREE.Group();
  g.add(part(new THREE.CylinderGeometry(1.6, 1.6, 11, 10), M.bone, { rot: [0, 0, Math.PI / 2], outline: 0.15, M }));
  for (const x of [-5.5, 5.5]) for (const y of [-1.8, 1.8]) g.add(part(SPHERE_LO, M.bone, { pos: [x, y, 0], scale: [2.5, 2.5, 2.5], outline: 0.12, M }));
  return g;
}

/* ---------- Setup ---------- */
function setup(stage) {
  const canvas = document.createElement('canvas');
  canvas.id = 'dog3d';
  canvas.setAttribute('aria-hidden', 'true');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  } catch (e) {
    console.warn('3D dog: WebGL is not available, using the 2D dog', e);
    failed = true;
    return null;
  }
  renderer.setClearColor(0x000000, 0);
  stage.insertBefore(canvas, stage.firstChild);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; });

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#fff6e8', '#8a6a50', 1.6));
  const sun = new THREE.DirectionalLight('#ffffff', 2.2);
  sun.position.set(-0.6, 1, 0.9);
  scene.add(sun);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -400, 400);
  camera.position.set(0, Math.sin(TILT) * 100, Math.cos(TILT) * 100);
  camera.lookAt(0, 0, 0);

  const M = makeMaterials();
  const dog = buildDog(M);
  scene.add(dog.root);

  return { renderer, scene, camera, canvas, stage, M, dog, treats: [], pose: null, yaw: -FACE, last: 0, size: '' };
}

/* ---------- Poses ---------- */
// Target values for each behavior. The drawn pose eases toward the target,
// so switching behaviors blends smoothly instead of snapping.
const BASE = { torso: 0, lift: 0, fl: 0, fr: 0, rl: 0, rr: 0, flLen: 1, head: 0, headYaw: 0, tail: 0.9, ear: 0, eyes: 1, jaw: 0 };

function targetPose(d, moving, t, reduce) {
  const p = { ...BASE };
  const m = d.mode, sit = m === 'sit' || m === 'bark' || d.eat > 0;
  const sp = m === 'zoom' || m === 'treat' ? 18 : 9;
  const toViewer = d.dir > 0 ? -1 : 1; // head turn toward the camera (depends on which way the dog faces)

  if (m === 'sleep') {
    Object.assign(p, { lift: -6, fl: 1.45, fr: 1.4, rl: 1.35, rr: 1.3, head: -0.3, headYaw: toViewer * 0.25, tail: 2.1, eyes: 0.12, ear: 0.25 });
    if (!reduce) p.torsoBreath = Math.sin(t * 2) * 0.03;
  } else if (sit) {
    Object.assign(p, { torso: 0.6, lift: -4, fl: -0.6, fr: -0.6, rl: 0.6, rr: 0.6, flLen: 1.75, head: -0.55, tail: 1.6 });
    if (m === 'sit' && d.eat <= 0) p.headYaw = toViewer * 0.45; // looks at you while sitting
    if (m === 'bark') {
      p.head = -0.3; p.ear = -0.35;
      p.jaw = !reduce && Math.sin(t * 14) > 0 ? -0.55 : -0.05;
      if (!reduce) p.lift += Math.abs(Math.sin(t * 7)) * 2;
    }
    if (d.eat > 0) p.jaw = reduce ? -0.15 : -0.15 - Math.abs(Math.sin(t * 16)) * 0.25;
  } else if (m === 'sniff') {
    Object.assign(p, { torso: -0.1, head: -0.55, tail: 0.6 });
    if (!reduce) p.head += Math.sin(t * 12) * 0.06;
  } else if (m === 'stretch') {
    Object.assign(p, { torso: -0.35, fl: 1.55, fr: 1.45, rl: 0.35, rr: 0.35, head: 0.4, tail: 0.3, ear: 0.2 });
  }

  if (moving && !reduce) {
    const s = Math.sin(t * sp) * (m === 'zoom' || m === 'treat' ? 0.75 : 0.55);
    p.fl += s; p.rr += s; p.fr -= s; p.rl -= s;
    p.lift += Math.abs(Math.sin(t * sp)) * 1.6;
    p.ear += Math.sin(t * sp * 2) * 0.15;
  }
  if (d.heart > 0 && m !== 'sleep') p.eyes = 0.35; // happy squint
  return p;
}

const ease = (a, b, k) => a + (b - a) * k;

/* ---------- Drawing ---------- */
function resize(r, W, H) {
  const w = r.stage.clientWidth, h = r.stage.clientHeight, dpr = devicePixelRatio || 1;
  const key = `${w}x${h}@${dpr}`;
  if (key === r.size || !w || !h) return;
  r.size = key;
  r.renderer.setPixelRatio(dpr);
  r.renderer.setSize(w, h, false);
  // 1 world unit = 1 stage unit (the SVG viewBox is W × H), centered
  const cam = r.camera;
  cam.left = -W / 2; cam.right = W / 2; cam.top = H / 2; cam.bottom = -H / 2;
  cam.updateProjectionMatrix();
}

function syncTreats(r, snacks, toWorld, K, t) {
  while (r.treats.length < snacks.length) { const b = makeBone(r.M); r.scene.add(b); r.treats.push(b); }
  r.treats.forEach((b, i) => {
    const s = snacks[i];
    b.visible = !!s;
    if (!s) return;
    const p = toWorld(s.x, s.y);
    b.position.set(p.x, p.y + 3 * K, 14);
    b.scale.setScalar(K * 0.95);
    b.rotation.set(0.5, 0.4, s.land ? 0 : t * 9);
  });
}

function draw(d, snacks, { W, H, GY, K, reduce, moving }) {
  if (failed) return false;
  const stage = document.getElementById('stage');
  if (!R) { R = setup(stage); if (!R) return false; }
  if (lost) return false;
  R.canvas.hidden = false;

  const now = performance.now();
  if (now - R.last < 1000 / (d.mode === 'sleep' ? FPS_SLEEP : FPS) - 2) return true; // frame cap, saves GPU
  const dt = Math.min(0.1, (now - (R.last || now)) / 1000);
  R.last = now;

  resize(R, W, H);
  // Stage coordinates (x right, y down) → world (centered, y up). The camera tilt
  // squashes heights by cos(TILT), so the ground line is placed to land on GY.
  const toWorld = (x, y) => ({ x: x - W / 2, y: (H / 2 - y) / Math.cos(TILT) });

  const P = R.dog;
  const g = toWorld(d.x, GY);
  P.root.position.set(g.x, g.y, 0);
  P.root.scale.setScalar(K);

  // Turn smoothly; passing through "facing the viewer" rather than away
  const wantYaw = d.dir > 0 ? -FACE : -Math.PI + FACE;
  R.yaw = ease(R.yaw, wantYaw, Math.min(1, dt * 8));
  P.yaw.rotation.y = R.yaw;

  const target = targetPose(d, moving, d.phase, reduce);
  const k = Math.min(1, dt * 12);
  const p = (R.pose = R.pose || { ...target });
  for (const key of Object.keys(BASE)) p[key] = ease(p[key], target[key], k);

  P.lift.position.y = p.lift;
  P.torso.rotation.z = p.torso;
  P.body.scale.y = 12.5 * (1 + (target.torsoBreath || 0));
  P.legs.fl.rotation.z = p.fl; P.legs.fr.rotation.z = p.fr;
  P.legs.rl.rotation.z = p.rl; P.legs.rr.rotation.z = p.rr;
  P.legs.fl.scale.y = P.legs.fr.scale.y = p.flLen;
  P.head.rotation.order = 'YZX';
  P.head.rotation.z = p.head;
  P.head.rotation.y = p.headYaw;
  P.jaw.rotation.z = p.jaw;
  for (const e of P.eyes) e.scale.y = p.eyes;
  for (const e of P.ears) e.rotation.set(e.userData.side * 0.5, 0, p.ear);
  P.boneInMouth.visible = d.eat > 0;

  // Tail wag: slow while asleep, fast when happy or barking
  const wagSpeed = d.mode === 'sleep' ? 1 : d.mode === 'bark' || d.heart > 0 ? 28 : 12;
  const wagAmp = reduce ? 0 : d.mode === 'sleep' ? 0.12 : 0.6;
  P.tailBase.rotation.x = Math.sin(d.phase * wagSpeed) * wagAmp;
  P.tailTilt.rotation.z = p.tail;

  P.shadow.scale.x = d.mode === 'sleep' ? 30 : 27;
  syncTreats(R, snacks, toWorld, K, d.phase);

  R.renderer.render(R.scene, R.camera);
  return true;
}

function hide() { if (R) R.canvas.hidden = true; }

DD.r3 = { draw, hide, failed: () => failed };
