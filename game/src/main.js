// main.js — Emberwing Courier's cockpit: menu, keyboard / mouse /
// touch controls, the frame loop, particles and the sortie flow.
// The submitted game speaks English; the phone copy sets
// window.EMBER_LANG = 'zh' and gets the Chinese interface.

import { MISSIONS, PALETTES } from './world.js';
import { newSortie, stepFlight, sortieStars, clamp } from './flight.js';
import { drawWorld } from './render.js';
import { drawHud } from './hud.js';
import {
  initSound, setMuted, updateEngine, ringChime, parcelChime,
  touchdownSound, thudSound, crashSound, completeFanfare, stallBeep,
} from './sound.js';

const LANG = window.EMBER_LANG === 'zh' ? 'zh' : 'en';

const STRINGS = {
  en: {
    lang: 'en',
    eyebrow: 'EMBERWING COURIER',
    title: 'Fly the morning post<br>over Larkspur Valley',
    lede: 'Thread the glowing rings, gather lost parcels, mind your fuel and hull, then bring her home to the runway.',
    controls: '<b>↑</b><b>↓</b> pitch &nbsp;<b>←</b><b>→</b> bank &nbsp;<b>Shift</b>/<b>Ctrl</b> throttle<br>' +
      '<b>Mouse</b> steer · <b>wheel</b> throttle · <b>Space</b> brake · <b>P</b> pause · <b>M</b> mute · <b>R</b> restart',
    tiny: 'Take off first: full throttle, then ease the nose up past 55 knots. Land gently on the strip to finish a sortie.',
    speed: 'KNOTS', altitude: 'FEET', agl: 'AGL',
    throttle: 'THR', fuel: 'FUEL', hull: 'HULL', score: 'SCORE', time: 'TIME',
    parcels: 'Parcels', goalRing: 'Fly through the orange ring', goalLand: 'All rings flown — land home',
    ring: 'Ring', runway: 'Runway',
    warnStall: 'STALL — nose down, add power', warnEdge: 'Turn back — the valley ends here',
    warnFuel: 'OUT OF FUEL — glide her home',
    messages: {
      airborne: 'Airborne — climb away, courier',
      ring: 'Ring flown — lovely flying',
      'rings-done': 'All rings flown — bring her home',
      parcel: 'Parcel gathered (+fuel)',
      hard: 'That bent something — check the hull',
      refuel: 'Refuelled and patched — off you go again',
      field: 'Down in a field — take off again when ready',
    },
    paused: 'Paused', resume: 'Keep flying', restart: 'Restart sortie', menu: 'Sorties',
    landedTitle: 'Home safe, courier', crashedTitle: 'She came down hard',
    landedBody: (s) => `Score ${s.score} · hull ${Math.round(s.hull)}% · fuel ${Math.round(s.fuel)}%`,
    crashedBody: (s) => `Rings ${s.ringIndex}/${s.mission.rings.length} · score ${s.score}. The valley forgives — try again.`,
    again: 'Fly it again', next: 'Next sortie',
  },
  zh: {
    lang: 'zh',
    eyebrow: '云岭信使',
    title: '开着小飞机<br>给山谷送信',
    lede: '穿过发光的光环，捡回丢失的包裹，看好油量和机身，最后稳稳降落回跑道。',
    controls: '<b>在下方滑动</b> 飞机就往哪飞 &nbsp;<b>推油门滑杆</b> 加速<br>' +
      '起飞：先把油门推满，速度够了再向上滑拉起机头。降落时放慢、放平，落在跑道上。',
    tiny: '也可以用键盘：方向键驾驶，Shift／Ctrl 油门，空格刹车。',
    speed: '速度·节', altitude: '高度·英尺', agl: '离地',
    throttle: '油门', fuel: '油量', hull: '机身', score: '得分', time: '时间',
    parcels: '包裹', goalRing: '飞进橙色的光环', goalLand: '光环全穿完啦——回跑道降落',
    ring: '光环', runway: '跑道',
    warnStall: '要失速啦——压低机头、加油门', warnEdge: '调头吧，山谷到头啦',
    warnFuel: '没油啦——滑翔回家',
    messages: {
      airborne: '飞起来啦，信使',
      ring: '穿过光环啦，飞得真好',
      'rings-done': '光环全穿完——回家降落吧',
      parcel: '捡到包裹啦（油量＋）',
      hard: '哎呀磕了一下——看看机身',
      refuel: '加好油、补好机身——再出发',
      field: '停在田野里啦——准备好再起飞',
    },
    paused: '暂停啦', resume: '继续飞', restart: '重飞这一趟', menu: '选任务',
    landedTitle: '平安回家啦，信使', crashedTitle: '摔得有点重',
    landedBody: (s) => `得分 ${s.score} · 机身 ${Math.round(s.hull)}% · 油量 ${Math.round(s.fuel)}%`,
    crashedBody: (s) => `光环 ${s.ringIndex}/${s.mission.rings.length} · 得分 ${s.score}。山谷不记仇，再来一次。`,
    again: '再飞一次', next: '下一趟',
  },
};
const S = STRINGS[LANG];

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const menuEl = document.getElementById('menu');
const bannerEl = document.getElementById('banner');

let state = null;
let mode = 'menu';            // menu | flying | paused | done
let particles = [];
let lastTime = performance.now();
let elapsed = 0;
let muted = false;
let shotMode = false;         // screenshot poses hold still
let quality = 1;              // drops to 0 if frames run long
let slowFrames = 0;

// --- menu ----------------------------------------------------------------

function starString(n) {
  return '★★★'.slice(0, n) + '☆☆☆'.slice(0, 3 - n);
}

function bestStars(i) {
  try { return Number(localStorage.getItem(`emberwing-stars-${i}`) || 0); }
  catch { return 0; }
}

function buildMenu() {
  document.getElementById('menu-eyebrow').textContent = S.eyebrow;
  document.getElementById('menu-title').innerHTML = S.title;
  document.getElementById('menu-lede').textContent = S.lede;
  document.getElementById('controls-card').innerHTML = S.controls;
  document.getElementById('menu-tiny').textContent = S.tiny;
  const list = document.getElementById('missions');
  list.innerHTML = '';
  MISSIONS.forEach((mission, i) => {
    const btn = document.createElement('button');
    btn.className = 'mission';
    btn.innerHTML =
      `<span class="m-top"><span class="m-name">${mission.name[LANG]}</span>` +
      `<span class="m-stars">${starString(bestStars(i))}</span></span>` +
      `<span class="m-desc">${mission.desc[LANG]}</span>` +
      `<span class="m-meta">${mission.meta[LANG]} · ${mission.rings.length} ${LANG === 'zh' ? '个光环' : 'rings'}</span>`;
    btn.addEventListener('click', () => startSortie(i));
    list.appendChild(btn);
  });
}

function startSortie(i) {
  initSound();
  state = newSortie(i);
  particles = [];
  mode = 'flying';
  menuEl.classList.add('hidden');
  bannerEl.classList.add('hidden');
  document.body.classList.add('playing');
}

function showMenu() {
  mode = 'menu';
  buildMenu();
  menuEl.classList.remove('hidden');
  bannerEl.classList.add('hidden');
  document.body.classList.remove('playing');
  // Park the camera on the dawn valley behind the menu.
  if (!state) state = newSortie(0);
  poseForMenu();
}

function poseForMenu() {
  Object.assign(state, {
    missionIndex: 0, mission: MISSIONS[0],
    x: -260, y: 300, z: -420, heading: 0.32, pitch: -0.04, roll: 0.18,
    speed: 44, throttle: 0.62, airborne: true, ringIndex: 0,
    parcelsTaken: MISSIONS[0].parcels.map(() => false),
    fuel: 88, hull: 100, score: 0, time: 0, message: '', warning: '',
    finished: false, landed: false, crashed: false,
  });
}

function showBanner(html) {
  bannerEl.innerHTML = html;
  bannerEl.classList.remove('hidden');
}

function finishSortie() {
  mode = 'done';
  document.body.classList.remove('playing');
  const stars = sortieStars(state);
  if (stars > bestStars(state.missionIndex)) {
    try { localStorage.setItem(`emberwing-stars-${state.missionIndex}`, String(stars)); } catch { /* private mode */ }
  }
  const hasNext = state.landed && state.missionIndex < MISSIONS.length - 1;
  showBanner(
    `<h2>${state.landed ? S.landedTitle : S.crashedTitle}</h2>` +
    (state.landed ? `<div class="stars">${starString(stars)}</div>` : '') +
    `<p>${state.landed ? S.landedBody(state) : S.crashedBody(state)}</p>` +
    `<button id="b-again">${S.again}</button>` +
    (hasNext ? `<button id="b-next">${S.next}</button>` : '') +
    `<button id="b-menu" class="ghost">${S.menu}</button>`,
  );
  document.getElementById('b-again').addEventListener('click', () => startSortie(state.missionIndex));
  document.getElementById('b-menu').addEventListener('click', showMenu);
  if (hasNext) {
    document.getElementById('b-next').addEventListener('click', () => startSortie(state.missionIndex + 1));
  }
}

function togglePause() {
  if (mode === 'flying') {
    mode = 'paused';
    showBanner(
      `<h2>${S.paused}</h2>` +
      `<button id="b-resume">${S.resume}</button>` +
      `<button id="b-restart" class="ghost">${S.restart}</button>` +
      `<button id="b-menu" class="ghost">${S.menu}</button>`,
    );
    document.getElementById('b-resume').addEventListener('click', togglePause);
    document.getElementById('b-restart').addEventListener('click', () => startSortie(state.missionIndex));
    document.getElementById('b-menu').addEventListener('click', showMenu);
  } else if (mode === 'paused') {
    mode = 'flying';
    bannerEl.classList.add('hidden');
  }
}

// --- input ---------------------------------------------------------------

const keys = new Set();
const mouse = { active: false, x: 0, y: 0 };
// Slide steering: the finger drags, the aeroplane follows it across
// the screen (stick.x/y is where the finger has pulled to, -1..1),
// and the camera trails behind so the world flows past her.
const stick = { active: false, x: 0, y: 0, startX: 0, startY: 0, id: null };
let touchBrake = false;
// Where the plane sits on screen, eased toward the finger's pull.
const planeOffset = { x: 0, y: 0 };
// Smoothed camera attitude; it lags the plane so she visibly moves
// across the frame when she turns, climbs or dives.
const camLag = { heading: null, pitch: 0, roll: 0 };

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  if (e.code === 'KeyM') muted = setMuted(!muted);
  if (e.code === 'KeyR' && state && mode !== 'menu') startSortie(state.missionIndex);
  initSound();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || stick.active) return;
  const rect = canvas.getBoundingClientRect();
  mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = ((e.clientY - rect.top) / rect.height) * 2 - 1;
  mouse.active = true;
});
// Dragging on the picture itself also flies her: pull the finger
// and the plane follows it, exactly like the pad below.
canvas.addEventListener('pointerdown', (e) => {
  if (mode !== 'flying') return;
  stickBegin(e);
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => { if (stick.active && e.pointerId === stick.id) stickDrag(e); });
canvas.addEventListener('pointerup', (e) => { if (e.pointerId === stick.id) stickEnd(); });
canvas.addEventListener('pointercancel', (e) => { if (e.pointerId === stick.id) stickEnd(); });
canvas.addEventListener('wheel', (e) => {
  if (mode !== 'flying' || !state) return;
  e.preventDefault();
  state.throttle = clamp(state.throttle - Math.sign(e.deltaY) * 0.07, 0, 1);
}, { passive: false });

// Touch deck: left stick steers, right buttons work the throttle.
if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
  document.body.classList.add('touch');
}
const stickZone = document.getElementById('stick-zone');
const stickKnob = document.getElementById('stick-knob');
const DRAG_RANGE = 78; // px of finger travel for full deflection
function stickBegin(e) {
  stick.active = true;
  stick.id = e.pointerId;
  stick.startX = e.clientX;
  stick.startY = e.clientY;
  stick.x = 0; stick.y = 0;
  initSound();
}
function stickDrag(e) {
  // Finger pulls right -> plane flies right; pulls up -> she climbs.
  stick.x = clamp((e.clientX - stick.startX) / DRAG_RANGE, -1, 1);
  stick.y = clamp((e.clientY - stick.startY) / DRAG_RANGE, -1, 1);
  stickKnob.style.transform =
    `translate(calc(-50% + ${stick.x * 38}px), calc(-50% + ${stick.y * 38}px)) rotate(${stick.x * 38}deg)`;
}
function stickEnd() {
  stick.active = false; stick.id = null; stick.x = 0; stick.y = 0;
  stickKnob.style.transform = 'translate(-50%, -50%)';
}
stickZone.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  stickBegin(e);
  stickZone.setPointerCapture(e.pointerId);
});
stickZone.addEventListener('pointermove', (e) => { if (stick.active && e.pointerId === stick.id) stickDrag(e); });
stickZone.addEventListener('pointerup', (e) => { if (e.pointerId === stick.id) stickEnd(); });
stickZone.addEventListener('pointercancel', (e) => { if (e.pointerId === stick.id) stickEnd(); });

// Throttle slider: drag the knob up for power, down to idle.
const thrTrack = document.getElementById('thr-track');
let thrDragId = null;
function thrSet(e) {
  if (!state) return;
  const rect = thrTrack.getBoundingClientRect();
  state.throttle = clamp(1 - (e.clientY - rect.top) / rect.height, 0, 1);
}
thrTrack.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  thrDragId = e.pointerId;
  thrTrack.setPointerCapture(e.pointerId);
  initSound();
  thrSet(e);
});
thrTrack.addEventListener('pointermove', (e) => { if (e.pointerId === thrDragId) thrSet(e); });
const thrEnd = (e) => { if (e.pointerId === thrDragId) thrDragId = null; };
thrTrack.addEventListener('pointerup', thrEnd);
thrTrack.addEventListener('pointercancel', thrEnd);

function holdButton(id, on, off) {
  const el = document.getElementById(id);
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); initSound(); on(); });
  el.addEventListener('pointerup', off);
  el.addEventListener('pointerleave', off);
  el.addEventListener('pointercancel', off);
}
holdButton('btn-brake', () => { touchBrake = true; }, () => { touchBrake = false; });
document.getElementById('btn-pause').addEventListener('click', togglePause);

function readInput() {
  let pitch = 0, roll = 0, throttleDelta = 0;
  if (keys.has('ArrowUp') || keys.has('KeyW')) pitch += 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) pitch -= 1;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) roll -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) roll += 1;
  if (keys.has('ShiftLeft') || keys.has('ShiftRight')) throttleDelta += 1;
  if (keys.has('ControlLeft') || keys.has('ControlRight')) throttleDelta -= 1;
  if (stick.active) {
    roll = stick.x;
    pitch = -stick.y;
  } else if (mouse.active && pitch === 0 && roll === 0 && mode === 'flying') {
    // Mouse steering: offset from centre banks and pitches her.
    roll = clamp(mouse.x * 1.5, -1, 1);
    pitch = clamp(-(mouse.y + 0.08) * 1.4, -1, 1);
    if (Math.abs(roll) < 0.08) roll = 0;
    if (Math.abs(pitch) < 0.08) pitch = 0;
  }
  return {
    pitch, roll, throttleDelta,
    brake: keys.has('Space') || touchBrake,
  };
}

// --- particles -------------------------------------------------------------

function burst(x, y, z, colour, count, speed, size, life) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const b = (Math.random() - 0.5) * Math.PI;
    particles.push({
      x, y, z,
      vx: Math.cos(a) * Math.cos(b) * speed * Math.random(),
      vy: Math.sin(b) * speed * Math.random() + 4,
      vz: Math.sin(a) * Math.cos(b) * speed * Math.random(),
      colour, size: size * (0.6 + Math.random() * 0.8),
      life, maxLife: life,
    });
  }
}

function stepParticles(dt) {
  for (const p of particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.vy -= 9 * dt;
    p.life -= dt / p.maxLife;
  }
  particles = particles.filter((p) => p.life > 0);
}

// Exhaust puffs and wingtip trails while she flies.
let puffTimer = 0;
function emitTrail(dt) {
  if (!state.airborne || state.throttle < 0.15) return;
  puffTimer -= dt;
  if (puffTimer > 0) return;
  puffTimer = 0.05;
  const back = 16;
  particles.push({
    x: state.x - Math.sin(state.heading) * back,
    y: state.y - 1.5, z: state.z - Math.cos(state.heading) * back,
    vx: 0, vy: 1.2, vz: 0,
    colour: 'rgba(245,242,238,A)', size: 3.2, life: 0.8, maxLife: 0.8,
  });
  if (Math.abs(state.roll) > 0.55) {
    for (const side of [-1, 1]) {
      const rx = Math.cos(state.heading) * side * 15;
      const rz = -Math.sin(state.heading) * side * 15;
      particles.push({
        x: state.x + rx, y: state.y, z: state.z + rz,
        vx: 0, vy: 0, vz: 0,
        colour: 'rgba(255,255,255,A)', size: 2.2, life: 0.55, maxLife: 0.55,
      });
    }
  }
}

// --- flight events ---------------------------------------------------------

const events = {
  ring(done, total) {
    const r = state.mission.rings[done - 1];
    burst(r[0], r[1], r[2], 'rgba(255,196,80,A)', 42, 26, 3.4, 1.1);
    ringChime(done, total);
  },
  parcel() {
    burst(state.x, state.y, state.z, 'rgba(255,220,120,A)', 26, 16, 3, 0.9);
    parcelChime();
  },
  liftoff() {
    burst(state.x, state.y - 4, state.z, 'rgba(220,205,175,A)', 18, 10, 4, 0.8);
  },
  touchdown() {
    burst(state.x, state.y - 3, state.z, 'rgba(225,215,195,A)', 22, 12, 4.4, 0.9);
    touchdownSound();
  },
  thud(damage) {
    burst(state.x, state.y, state.z, 'rgba(200,180,150,A)', 34, 20, 4.6, 1);
    thudSound(damage);
  },
  crash() {
    burst(state.x, state.y + 4, state.z, 'rgba(240,140,70,A)', 70, 30, 5.4, 1.6);
    burst(state.x, state.y + 6, state.z, 'rgba(90,84,80,A)', 40, 16, 6.4, 2.2);
    crashSound();
    setTimeout(finishSortie, 1400);
  },
  complete() {
    burst(state.x, state.y + 14, state.z, 'rgba(255,207,135,A)', 60, 24, 3.6, 1.5);
    completeFanfare();
    setTimeout(finishSortie, 1100);
  },
  stall() { stallBeep(elapsed); },
};

// --- frame loop --------------------------------------------------------------

function resize() {
  const rect = canvas.parentElement.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.max(320, Math.round(rect.width * dpr));
  canvas.height = Math.max(240, Math.round(rect.height * dpr));
}
window.addEventListener('resize', resize);
resize();

function frame(now) {
  requestAnimationFrame(frame);
  const frameMs = now - lastTime;
  let dt = Math.min(0.05, frameMs / 1000);
  lastTime = now;
  if (frameMs > 34 && mode === 'flying') {
    if (++slowFrames > 90) quality = 0;
  }

  if (mode === 'flying' && state && !shotMode) {
    const input = readInput();
    stepFlight(state, input, dt, events);
    emitTrail(dt);
    updateEngine(state.throttle, state.speed, state.airborne);
    const pct = Math.round(state.throttle * 100);
    document.getElementById('thr-fill').style.height = `${pct}%`;
    document.getElementById('thr-knob').style.bottom = `${pct}%`;
    document.getElementById('thr-pct').textContent = `${pct}%`;
    // The plane chases the finger across the screen, then settles
    // back toward centre when the finger lets go.
    const pullX = stick.active ? stick.x : input.roll * 0.55;
    const pullY = stick.active ? stick.y : -input.pitch * 0.55;
    const ease = Math.min(1, dt * (stick.active ? 9 : 3.2));
    planeOffset.x += (pullX - planeOffset.x) * ease;
    planeOffset.y += (pullY - planeOffset.y) * ease;
  }
  // Camera attitude trails the plane (shortest-way heading lerp).
  if (state) {
    if (camLag.heading === null || shotMode) {
      camLag.heading = state.heading; camLag.pitch = state.pitch; camLag.roll = state.roll;
    } else {
      let dh = state.heading - camLag.heading;
      while (dh > Math.PI) dh -= Math.PI * 2;
      while (dh < -Math.PI) dh += Math.PI * 2;
      const k = Math.min(1, dt * 2.6);
      camLag.heading += dh * k;
      camLag.pitch += (state.pitch - camLag.pitch) * Math.min(1, dt * 3.2);
      camLag.roll += (state.roll - camLag.roll) * Math.min(1, dt * 3.4);
    }
  } else if (mode === 'menu' && state) {
    // Slow scenic drift behind the menu.
    elapsed += dt;
    state.heading += dt * 0.016;
    state.x += Math.sin(state.heading) * 26 * dt;
    state.z += Math.cos(state.heading) * 26 * dt;
    state.y = 300 + Math.sin(elapsed * 0.24) * 26;
    state.roll = Math.sin(elapsed * 0.3) * 0.22;
    state.time += dt;
  }
  if (mode !== 'paused') {
    elapsed += mode === 'menu' ? 0 : dt;
    stepParticles(dt);
  }

  const view = {
    w: canvas.width, h: canvas.height,
    cx: canvas.width / 2, cy: canvas.height * 0.46,
    // Portrait phones get a wider lens so the valley still reads.
    focal: Math.max(canvas.height, canvas.width * 0.92) * 1.02,
    quality,
    planeOffset,
    camLag,
  };
  const pal = PALETTES[state.mission.palette];
  const cam = drawWorld(ctx, view, state, pal, elapsed, particles);
  if (mode !== 'menu') drawHud(ctx, view, state, cam, S, elapsed);
}

// --- screenshot poses (?shot=cover|rings|dusk|landing) ---------------------
// Deterministic scenes of the real game for the entry screenshots.

function applyShot(name) {
  const poses = {
    cover: { mission: 0, x: -30, y: 214, z: -260, heading: 0.18, pitch: 0.02, roll: 0.26, speed: 47, ringIndex: 1 },
    rings: { mission: 0, x: 290, y: 238, z: 690, heading: 0.7, pitch: 0.02, roll: -0.24, speed: 49, ringIndex: 2 },
    dusk: { mission: 1, x: 470, y: 165, z: 790, heading: 0.6, pitch: 0.01, roll: 0.34, speed: 45, ringIndex: 3 },
    landing: { mission: 0, x: 150, y: 132, z: -1500, heading: -0.21, pitch: -0.08, roll: 0.06, speed: 31, ringIndex: 6 },
    // Phone layout check: touch deck below, finger pulling up-right.
    phone: { mission: 0, x: -30, y: 214, z: -260, heading: 0.18, pitch: 0.1, roll: 0.42, speed: 52, ringIndex: 1, phone: true },
  };
  const pose = poses[name];
  if (!pose) return false;
  state = newSortie(pose.mission);
  Object.assign(state, {
    x: pose.x, y: pose.y, z: pose.z, heading: pose.heading,
    pitch: pose.pitch, roll: pose.roll, speed: pose.speed,
    throttle: 0.72, airborne: true, ringIndex: pose.ringIndex,
    fuel: 76, hull: 94, score: 1850, time: 96,
    parcelsTaken: state.mission.parcels.map((_, i) => i === 0),
  });
  mode = 'flying';
  shotMode = true;
  menuEl.classList.add('hidden');
  if (pose.phone) {
    document.body.classList.add('touch', 'playing');
    planeOffset.x = 0.62; planeOffset.y = -0.48;
    stickKnob.style.transform = 'translate(calc(-50% + 24px), calc(-50% - 18px)) rotate(24deg)';
    document.getElementById('thr-fill').style.height = '72%';
    document.getElementById('thr-knob').style.bottom = '72%';
    document.getElementById('thr-pct').textContent = '72%';
    resize();
  }
  elapsed = 12.4;
  return true;
}

const shotName = new URLSearchParams(location.search).get('shot');
if (!applyShot(shotName)) {
  state = newSortie(0);
  showMenu();
}
requestAnimationFrame(frame);
