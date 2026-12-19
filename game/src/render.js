// render.js — draws Larkspur Valley from a chase camera behind the
// aeroplane: heightfield terrain, river and lake, pines, the village,
// lighthouse and windmill, glowing rings, the runway, clouds, and the
// little courier plane herself, all with canvas paths.

import {
  groundHeight, groundColour, cellHash, WATER_Y, RUNWAY, riverX,
} from './terrain.js';
import { TREES, HOUSES, CLOUDS, LIGHTHOUSE, WINDMILL, BRIDGE } from './world.js';
import { RING_RADIUS, clamp } from './flight.js';

// Camera basis from heading / pitch / roll.
export function makeCamera(state, time, view) {
  // The camera trails the plane's attitude (view.camLag, smoothed in
  // main.js): when she banks or climbs she first moves across the
  // screen, and the world swings after her — she is being flown,
  // not dragging the ground around.
  const lag = view && view.camLag && view.camLag.heading !== null ? view.camLag : null;
  const heading = lag ? lag.heading : state.heading;
  const pitch = lag ? lag.pitch : state.pitch;
  const ch = Math.cos(heading), sh = Math.sin(heading);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const forward = [sh * cp, sp, ch * cp];
  const right0 = [ch, 0, -sh];
  const up0 = cross(forward, right0);
  const cr = Math.cos(state.roll), sr = Math.sin(state.roll);
  // Banking right drops the right wing: the camera rolls with her, a
  // little less than the plane so the horizon stays readable.
  const camRoll = (lag ? lag.roll : state.roll) * 0.42;
  const ccr = Math.cos(camRoll), scr = Math.sin(camRoll);
  const right = add(scale(right0, ccr), scale(up0, -scr));
  const up = cross(forward, right);
  void cr; void sr;

  const back = state.airborne ? 54 + state.speed * 0.12 : 42;
  const lift = state.airborne ? 8 : 7;
  const shakeX = state.shake ? (Math.random() - 0.5) * state.shake * 1.6 : 0;
  const shakeY = state.shake ? (Math.random() - 0.5) * state.shake * 1.6 : 0;
  const pos = [
    state.x - forward[0] * back + shakeX,
    state.y - forward[1] * back + lift + shakeY,
    state.z - forward[2] * back,
  ];
  // Never let the camera sink under the hillside behind her.
  const floor = groundHeight(pos[0], pos[2]) + 4;
  if (pos[1] < floor) pos[1] = floor;
  return { pos, forward, right, up, time };
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function scale(a, k) { return [a[0] * k, a[1] * k, a[2] * k]; }
function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

// Project a world point; returns [screenX, screenY, depth] or null
// when it is behind the camera.
export function project(cam, view, x, y, z) {
  const rel = [x - cam.pos[0], y - cam.pos[1], z - cam.pos[2]];
  const depth = dot(rel, cam.forward);
  if (depth < 2.5) return null;
  const sx = view.cx + (dot(rel, cam.right) / depth) * view.focal;
  const sy = view.cy - (dot(rel, cam.up) / depth) * view.focal;
  return [sx, sy, depth];
}

export function drawWorld(ctx, view, state, pal, time, particles) {
  const cam = makeCamera(state, time, view);
  drawSky(ctx, view, state, pal, time);
  drawTerrain(ctx, view, cam, state, pal, time);
  drawRunway(ctx, view, cam, state, pal, time);
  drawBridge(ctx, view, cam, pal);
  const sprites = collectSprites(cam, state, time);
  drawSprites(ctx, view, cam, sprites, pal, time);
  drawRings(ctx, view, cam, state, pal, time);
  drawParcels(ctx, view, cam, state, time);
  drawClouds(ctx, view, cam, state, pal, time);
  drawPlaneShadow(ctx, view, cam, state);
  drawParticles(ctx, view, cam, particles);
  drawAircraft(ctx, view, state, time);
  drawSpeedStreaks(ctx, view, state, time);
  drawVignette(ctx, view, pal);
  return cam;
}

function drawSky(ctx, view, state, pal, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, view.h);
  grad.addColorStop(0, shade(pal.skyTop, 0.82));
  grad.addColorStop(0.34, pal.skyTop);
  grad.addColorStop(0.58, pal.skyMid);
  grad.addColorStop(0.8, pal.skyLow);
  grad.addColorStop(1, shade(pal.skyLow, 1.04));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, view.w, view.h);

  // The sun (or low dusk sun) swings with the heading.
  const sunHeading = state.missionIndex === 1 ? -2.25 : 0.85;
  let rel = sunHeading - state.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  if (Math.abs(rel) < 1.35) {
    const sx = view.cx + Math.tan(rel) * view.focal;
    const sy = view.cy - view.h * (state.missionIndex === 1 ? 0.1 : 0.3) +
      state.pitch * view.focal * 0.7;
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, view.h * 0.46);
    glow.addColorStop(0, pal.sun);
    glow.addColorStop(0.1, 'rgba(255,240,205,0.6)');
    glow.addColorStop(0.45, 'rgba(255,226,170,0.18)');
    glow.addColorStop(1, 'rgba(255,240,205,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sx - view.h * 0.46, sy - view.h * 0.46, view.h * 0.92, view.h * 0.92);
    // Soft rays.
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(time * 0.02);
    ctx.fillStyle = 'rgba(255,240,205,0.07)';
    for (let i = 0; i < 6; i++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(view.h * 0.42, -view.h * 0.035);
      ctx.lineTo(view.h * 0.42, view.h * 0.035);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = pal.sun;
    ctx.beginPath();
    ctx.arc(sx, sy, view.h * 0.035, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,250,0.9)';
    ctx.beginPath();
    ctx.arc(sx, sy, view.h * 0.024, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant ridge silhouettes, two parallax layers that slide
  // against the heading so turns feel like turning.
  drawRidge(ctx, view, state, pal, 0.16, 0.30, 0.55, 7);
  drawRidge(ctx, view, state, pal, 0.30, 0.42, 0.8, 23);

  // Birds wheeling over the valley.
  ctx.strokeStyle = 'rgba(38,52,64,0.65)';
  ctx.lineWidth = Math.max(1.4, view.h * 0.0022);
  ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const bx = ((cellHash(i, 71) * 1.4 + time * 0.008 * (1 + i * 0.13)) % 1.3 - 0.15) * view.w
      - Math.sin(state.heading) * view.w * 0.05;
    const by = view.h * (0.14 + cellHash(i, 73) * 0.2) + Math.sin(time * 1.3 + i * 2) * 6
      + state.pitch * view.h * 0.3;
    const flap = Math.sin(time * 7 + i * 1.7) * view.h * 0.008;
    const wing = view.h * 0.016;
    ctx.beginPath();
    ctx.moveTo(bx - wing, by + flap);
    ctx.quadraticCurveTo(bx - wing * 0.4, by - wing * 0.35, bx, by);
    ctx.quadraticCurveTo(bx + wing * 0.4, by - wing * 0.35, bx + wing, by + flap);
    ctx.stroke();
  }

  // A few early stars on the dusk sortie.
  if (state.missionIndex === 1) {
    ctx.fillStyle = 'rgba(255,250,230,0.75)';
    for (let i = 0; i < 70; i++) {
      const x = cellHash(i, 99) * view.w;
      const y = cellHash(i, 55) * view.h * 0.34;
      const tw = 0.5 + 0.5 * Math.sin(time * 2 + i);
      ctx.globalAlpha = 0.25 + tw * 0.55;
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.globalAlpha = 1;
  }
}

// One hazy mountain silhouette band across the horizon.
function drawRidge(ctx, view, state, pal, baseFrac, ampFrac, hazeK, seed) {
  const horizonY = view.cy + state.pitch * view.focal * 0.72 + view.h * 0.06;
  const baseY = horizonY + view.h * baseFrac * 0.4;
  const amp = view.h * ampFrac * 0.42;
  const shift = state.heading * view.w * (0.22 + baseFrac);
  ctx.fillStyle = haze(shade(pal.forestDark, 0.9), 900 + hazeK * 2600, pal);
  ctx.globalAlpha = 0.5 + hazeK * 0.3;
  ctx.beginPath();
  ctx.moveTo(-4, view.h + 4);
  for (let x = -4; x <= view.w + 8; x += Math.max(14, view.w / 46)) {
    const u = (x + shift) / view.w;
    const peak = Math.abs(Math.sin(u * 9.1 + seed) * 0.62 + Math.sin(u * 23.7 + seed * 2) * 0.38);
    ctx.lineTo(x, baseY - peak * amp);
  }
  ctx.lineTo(view.w + 4, view.h + 4);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
}

// Heightfield quads around the plane, far to near, hazed with distance.
function drawTerrain(ctx, view, cam, state, pal, time) {
  const step = view.quality > 0 ? 58 : 118;
  const radius = view.quality > 0 ? 2950 : 2400;
  const gx0 = Math.floor((state.x - radius) / step);
  const gx1 = Math.ceil((state.x + radius) / step);
  const gz0 = Math.floor((state.z - radius) / step);
  const gz1 = Math.ceil((state.z + radius) / step);

  // Cache projected grid corners so each is computed once.
  const cols = gx1 - gx0 + 1;
  const corners = new Array(cols * (gz1 - gz0 + 1));
  for (let iz = gz0; iz <= gz1; iz++) {
    for (let ix = gx0; ix <= gx1; ix++) {
      const x = ix * step, z = iz * step;
      const h = groundHeight(x, z);
      const y = h < WATER_Y ? WATER_Y : h;
      corners[(iz - gz0) * cols + (ix - gx0)] = { p: project(cam, view, x, y, z), h, x, z };
    }
  }

  const quads = [];
  for (let iz = gz0; iz < gz1; iz++) {
    for (let ix = gx0; ix < gx1; ix++) {
      const a = corners[(iz - gz0) * cols + (ix - gx0)];
      const b = corners[(iz - gz0) * cols + (ix - gx0) + 1];
      const c = corners[(iz - gz0 + 1) * cols + (ix - gx0) + 1];
      const d = corners[(iz - gz0 + 1) * cols + (ix - gx0)];
      if (!a.p || !b.p || !c.p || !d.p) continue;
      const depth = (a.p[2] + b.p[2] + c.p[2] + d.p[2]) / 4;
      if (depth > radius + step) continue;
      const h = (a.h + b.h + c.h + d.h) / 4;
      const slope = Math.max(Math.abs(b.h - a.h), Math.abs(d.h - a.h)) / step;
      quads.push({ a, b, c, d, depth, h, slope, hash: cellHash(ix, iz) });
    }
  }
  quads.sort((p, q) => q.depth - p.depth);

  for (const q of quads) {
    let colour = groundColour(q.h, q.slope, q.hash, pal);
    // Slope shading: faces turned toward the sun catch the light,
    // valley bottoms sit in soft shadow.
    const gradX = ((q.b.h + q.c.h) - (q.a.h + q.d.h)) / (2 * step);
    const gradZ = ((q.d.h + q.c.h) - (q.a.h + q.b.h)) / (2 * step);
    let lit = clamp(1.04 - gradX * 0.52 + gradZ * 0.3, 0.62, 1.28);
    if (q.h < 90) lit *= 0.9 + q.h / 900;
    // Patchwork fields: plough stripes on the flat valley floor.
    if (q.h > WATER_Y + 4 && q.h < 150 && q.slope < 0.35) {
      const stripe = Math.sin((q.a.x * 0.7 + q.a.z) * 0.055 + q.hash * 6) > 0 ? 1.035 : 0.97;
      lit *= stripe;
    }
    // Per-quad tint jitter breaks up the flat colour bands.
    lit *= 0.96 + q.hash * 0.08;
    if (q.h >= WATER_Y) colour = shade(colour, lit);
    if (q.h < WATER_Y) {
      // Water: depth tint, moving sun sparkle, pale foam at shores.
      const sparkle = Math.sin(time * 2.4 + q.hash * 40 + q.a.x * 0.02) > 0.86;
      colour = shade(colour, sparkle ? 1.28 : 0.97 + q.hash * 0.1);
      if (q.h > WATER_Y - 1.6) colour = shade(pal.shore, 1.06);
    }
    // Snow glints.
    if (q.h > 700 && q.hash > 0.9) colour = shade(colour, 1.1);
    ctx.fillStyle = haze(colour, q.depth, pal);
    ctx.beginPath();
    ctx.moveTo(q.a.p[0], q.a.p[1]);
    ctx.lineTo(q.b.p[0], q.b.p[1]);
    ctx.lineTo(q.c.p[0], q.c.p[1]);
    ctx.lineTo(q.d.p[0], q.d.p[1]);
    ctx.closePath();
    ctx.fill();
    // Hairline same-colour stroke hides seams between quads.
    if (q.depth < 950) {
      ctx.strokeStyle = ctx.fillStyle;
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }
  void time;
}

function drawRunway(ctx, view, cam, state, pal, time) {
  const { x, z0, z1, halfWidth, y } = RUNWAY;
  const corners = [
    [x - halfWidth, z0], [x + halfWidth, z0], [x + halfWidth, z1], [x - halfWidth, z1],
  ].map(([px, pz]) => project(cam, view, px, y + 0.4, pz));
  if (corners.some((p) => !p)) return;
  // Concrete apron beside the strip, then the asphalt itself with
  // a worn centre band.
  const apron = [
    [x + halfWidth, z0 + 60], [x + halfWidth + 92, z0 + 60],
    [x + halfWidth + 92, z0 + 300], [x + halfWidth, z0 + 300],
  ].map(([px, pz]) => project(cam, view, px, y + 0.25, pz));
  if (apron.every((p) => p)) {
    ctx.fillStyle = '#8d8a80';
    poly(ctx, apron); ctx.fill();
  }
  ctx.fillStyle = '#43464a';
  poly(ctx, corners);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  strip(ctx, view, cam, x - halfWidth * 0.55, z0, x + halfWidth * 0.55, z1, y + 0.55);
  // White edge lines.
  ctx.fillStyle = '#e8e2d2';
  strip(ctx, view, cam, x - halfWidth + 1.5, z0, x - halfWidth + 4, z1, y + 0.6);
  strip(ctx, view, cam, x + halfWidth - 4, z0, x + halfWidth - 1.5, z1, y + 0.6);
  // Orange cones along the apron edge.
  for (let z = z0 + 70; z < z0 + 300; z += 46) {
    const p = project(cam, view, x + halfWidth + 8, y + 1, z);
    if (!p || p[2] > 1500) continue;
    const r = clamp(300 / p[2], 1.4, 7);
    ctx.fillStyle = '#e8873a';
    ctx.beginPath();
    ctx.moveTo(p[0] - r, p[1]); ctx.lineTo(p[0] + r, p[1]); ctx.lineTo(p[0], p[1] - r * 2);
    ctx.closePath(); ctx.fill();
  }

  // Threshold bars and centreline dashes.
  ctx.fillStyle = '#f2ecd8';
  for (let i = -2; i <= 2; i++) {
    strip(ctx, view, cam, x + i * 9 - 2.4, z0 + 14, x + i * 9 + 2.4, z0 + 52, y + 0.7);
    strip(ctx, view, cam, x + i * 9 - 2.4, z1 - 52, x + i * 9 + 2.4, z1 - 14, y + 0.7);
  }
  for (let z = z0 + 90; z < z1 - 70; z += 74) {
    strip(ctx, view, cam, x - 1.8, z, x + 1.8, z + 38, y + 0.7);
  }
  // Edge lights, lit and blinking gently — home is easy to find.
  const blink = 0.65 + 0.35 * Math.sin(time * 3.2);
  for (let z = z0; z <= z1; z += 80) {
    for (const side of [-1, 1]) {
      const p = project(cam, view, x + side * (halfWidth + 5), y + 2.2, z);
      if (!p || p[2] > 2400) continue;
      const r = clamp(260 / p[2], 1.2, 5);
      ctx.fillStyle = `rgba(255,214,120,${blink})`;
      ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Windsock beside the threshold.
  const sockBase = project(cam, view, x + halfWidth + 34, y, z0 + 120);
  const sockTop = project(cam, view, x + halfWidth + 34, y + 26, z0 + 120);
  if (sockBase && sockTop && sockBase[2] < 1600) {
    ctx.strokeStyle = '#e8e2d2';
    ctx.lineWidth = Math.max(1, 130 / sockBase[2]);
    line(ctx, sockBase, sockTop);
    const sway = Math.sin(time * 2.1) * 4;
    const tip = project(cam, view,
      x + halfWidth + 34 + 17, y + 23 + sway * 0.2, z0 + 120 + sway);
    if (tip) {
      ctx.strokeStyle = '#e8873a';
      ctx.lineWidth = Math.max(2, 340 / sockBase[2]);
      line(ctx, sockTop, tip);
    }
  }
  void state; void pal;
}

function strip(ctx, view, cam, x0, z0, x1, z1, y) {
  const pts = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]
    .map(([px, pz]) => project(cam, view, px, y, pz));
  if (pts.some((p) => !p)) return;
  poly(ctx, pts);
  ctx.fill();
}

function drawBridge(ctx, view, cam, pal) {
  const bx = BRIDGE.x, bz = BRIDGE.z;
  const deckY = BRIDGE.y;
  const ends = [
    [bx - 150, bz - 13], [bx + 150, bz - 13], [bx + 150, bz + 13], [bx - 150, bz + 13],
  ].map(([px, pz]) => project(cam, view, px, deckY, pz));
  if (ends.some((p) => !p) || ends[0][2] > 2600) return;
  ctx.fillStyle = '#8a6a4a';
  poly(ctx, ends); ctx.fill();
  // Stone piers down to the river.
  ctx.strokeStyle = '#7a7268';
  ctx.lineWidth = Math.max(2, 520 / ends[0][2]);
  for (const px of [bx - 78, bx, bx + 78]) {
    const topP = project(cam, view, px, deckY, bz);
    const botP = project(cam, view, px, WATER_Y, bz);
    if (topP && botP) line(ctx, topP, botP);
  }
  ctx.strokeStyle = '#6d5136';
  ctx.lineWidth = Math.max(1, 220 / ends[0][2]);
  for (const side of [-13, 13]) {
    const a = project(cam, view, bx - 150, deckY + 9, bz + side);
    const b = project(cam, view, bx + 150, deckY + 9, bz + side);
    if (a && b) line(ctx, a, b);
  }
  void pal; void riverX;
}

// Trees, houses and landmarks as depth-sorted billboards / boxes.
function collectSprites(cam, state, time) {
  const sprites = [];
  const near = (x, z, r) => Math.hypot(x - state.x, z - state.z) < r;
  for (const tree of TREES) {
    if (!near(tree.x, tree.z, 1750)) continue;
    const rel = [tree.x - cam.pos[0], tree.y - cam.pos[1], tree.z - cam.pos[2]];
    const depth = dot(rel, cam.forward);
    if (depth > 6) sprites.push({ kind: 'tree', tree, depth });
  }
  for (const house of HOUSES) {
    if (!near(house.x, house.z, 2400)) continue;
    const rel = [house.x - cam.pos[0], house.y - cam.pos[1], house.z - cam.pos[2]];
    const depth = dot(rel, cam.forward);
    if (depth > 6) sprites.push({ kind: 'house', house, depth });
  }
  for (const [kind, obj] of [['lighthouse', LIGHTHOUSE], ['windmill', WINDMILL]]) {
    const rel = [obj.x - cam.pos[0], obj.y - cam.pos[1], obj.z - cam.pos[2]];
    const depth = dot(rel, cam.forward);
    if (depth > 6 && depth < 3200) sprites.push({ kind, obj, depth });
  }
  sprites.sort((a, b) => b.depth - a.depth);
  void time;
  return sprites;
}

function drawSprites(ctx, view, cam, sprites, pal, time) {
  for (const s of sprites) {
    if (s.kind === 'tree') drawPine(ctx, view, cam, s.tree, pal);
    else if (s.kind === 'house') drawHouse(ctx, view, cam, s.house, pal);
    else if (s.kind === 'lighthouse') drawLighthouse(ctx, view, cam, time);
    else if (s.kind === 'windmill') drawWindmill(ctx, view, cam, time);
  }
}

function drawPine(ctx, view, cam, tree, pal) {
  const base = project(cam, view, tree.x, tree.y, tree.z);
  const top = project(cam, view, tree.x, tree.y + 34 * tree.s, tree.z);
  if (!base || !top) return;
  const hgt = base[1] - top[1];
  if (hgt < 3) return;
  const w = hgt * 0.34;
  // Soft ground shadow.
  ctx.fillStyle = 'rgba(20,40,26,0.30)';
  ctx.beginPath();
  ctx.ellipse(base[0] + w * 0.34, base[1], w * 0.85, Math.max(1.2, hgt * 0.045), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5d4630';
  ctx.fillRect(base[0] - w * 0.07, base[1] - hgt * 0.22, w * 0.14, hgt * 0.22);
  const greens = [pal.forestDark, pal.forest, '#477a3e'];
  for (let tier = 0; tier < 3; tier++) {
    const ty = base[1] - hgt * (0.16 + tier * 0.27);
    const tw = w * (1 - tier * 0.26);
    ctx.fillStyle = greens[(tier + (tree.tone > 0.5 ? 1 : 0)) % 3];
    ctx.beginPath();
    ctx.moveTo(base[0] - tw, ty);
    ctx.lineTo(base[0] + tw, ty);
    ctx.lineTo(base[0], ty - hgt * 0.42);
    ctx.closePath();
    ctx.fill();
    // Sunlit right flank.
    ctx.fillStyle = 'rgba(190,230,150,0.20)';
    ctx.beginPath();
    ctx.moveTo(base[0], ty);
    ctx.lineTo(base[0] + tw, ty);
    ctx.lineTo(base[0], ty - hgt * 0.42);
    ctx.closePath();
    ctx.fill();
  }
}

function drawHouse(ctx, view, cam, house, pal) {
  const cos = Math.cos(house.rot), sin = Math.sin(house.rot);
  const corner = (lx, ly, lz) => project(cam, view,
    house.x + lx * cos - lz * sin, house.y + ly, house.z + lx * sin + lz * cos);
  const hw = house.w / 2, hd = house.d / 2, hh = house.h;
  const c = [
    corner(-hw, 0, -hd), corner(hw, 0, -hd), corner(hw, 0, hd), corner(-hw, 0, hd),
    corner(-hw, hh, -hd), corner(hw, hh, -hd), corner(hw, hh, hd), corner(-hw, hh, hd),
  ];
  if (c.some((p) => !p)) return;
  // Walls (all four; depth order within one house is close enough).
  ctx.fillStyle = house.wall;
  poly(ctx, [c[0], c[1], c[5], c[4]]); ctx.fill();
  ctx.fillStyle = shade(house.wall, 0.86);
  poly(ctx, [c[1], c[2], c[6], c[5]]); ctx.fill();
  poly(ctx, [c[2], c[3], c[7], c[6]]); ctx.fill();
  ctx.fillStyle = shade(house.wall, 0.94);
  poly(ctx, [c[3], c[0], c[4], c[7]]); ctx.fill();
  // Pitched roof.
  const r0 = corner(-hw - 3, hh, 0), r1 = corner(hw + 3, hh, 0);
  const peak0 = corner(-hw - 3, hh + house.h * 0.62, 0);
  const peak1 = corner(hw + 3, hh + house.h * 0.62, 0);
  if (r0 && r1 && peak0 && peak1) {
    ctx.fillStyle = house.roof;
    poly(ctx, [c[4], c[5], peak1, peak0]); ctx.fill();
    ctx.fillStyle = shade(house.roof, 0.82);
    poly(ctx, [c[7], c[6], peak1, peak0]); ctx.fill();
    poly(ctx, [c[5], c[6], peak1]); ctx.fill();
    poly(ctx, [c[4], c[7], peak0]); ctx.fill();
  }
  // Windows (warm-lit at dusk), a door and a chimney.
  const winColour = pal && pal.skyTop === '#2e3a63' ? '#ffd98a' : '#9fc3dd';
  for (const lx of [-hw * 0.52, hw * 0.52]) {
    const wp = corner(lx, hh * 0.52, hd + 0.6);
    if (wp) {
      const s2 = clamp(340 / wp[2], 1.2, 9);
      ctx.fillStyle = winColour;
      ctx.fillRect(wp[0] - s2 * 0.7, wp[1] - s2, s2 * 1.4, s2 * 2);
      ctx.strokeStyle = 'rgba(70,50,34,0.8)';
      ctx.lineWidth = 1;
      ctx.strokeRect(wp[0] - s2 * 0.7, wp[1] - s2, s2 * 1.4, s2 * 2);
    }
  }
  const door = corner(0, 0, hd + 0.6);
  const doorTop = corner(0, hh * 0.62, hd + 0.6);
  if (door && doorTop) {
    const s2 = clamp(340 / door[2], 1.2, 9);
    ctx.fillStyle = '#6d4a30';
    ctx.fillRect(door[0] - s2 * 0.75, doorTop[1], s2 * 1.5, door[1] - doorTop[1]);
  }
  const chim = corner(hw * 0.55, hh + house.h * 0.5, 0);
  if (chim) {
    const s2 = clamp(420 / chim[2], 1.4, 11);
    ctx.fillStyle = '#8a6a58';
    ctx.fillRect(chim[0] - s2 * 0.5, chim[1] - s2 * 1.6, s2, s2 * 1.8);
  }
}

function drawLighthouse(ctx, view, cam, time) {
  const { x, y, z } = LIGHTHOUSE;
  const base = project(cam, view, x, y, z);
  const top = project(cam, view, x, y + 92, z);
  if (!base || !top) return;
  const hgt = base[1] - top[1];
  const w = Math.max(2, hgt * 0.16);
  for (let i = 0; i < 4; i++) {
    const y0 = base[1] - hgt * (i / 4);
    const y1 = base[1] - hgt * ((i + 1) / 4);
    const w0 = w * (1 - i * 0.1), w1 = w * (1 - (i + 1) * 0.1);
    ctx.fillStyle = i % 2 ? '#c8452c' : '#f2ead8';
    ctx.beginPath();
    ctx.moveTo(base[0] - w0, y0); ctx.lineTo(base[0] + w0, y0);
    ctx.lineTo(base[0] + w1, y1); ctx.lineTo(base[0] - w1, y1);
    ctx.closePath(); ctx.fill();
  }
  // Lamp room and its slow rotating beam.
  ctx.fillStyle = '#33414e';
  ctx.fillRect(top[0] - w * 0.62, top[1] - hgt * 0.09, w * 1.24, hgt * 0.09);
  const beamA = time * 0.55;
  const beamLen = hgt * 5.2;
  const grad = ctx.createLinearGradient(top[0], top[1], top[0] + Math.cos(beamA) * beamLen, top[1]);
  grad.addColorStop(0, 'rgba(255,236,170,0.5)');
  grad.addColorStop(1, 'rgba(255,236,170,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(top[0], top[1] - hgt * 0.05);
  ctx.lineTo(top[0] + Math.cos(beamA) * beamLen, top[1] - hgt * 0.34);
  ctx.lineTo(top[0] + Math.cos(beamA) * beamLen, top[1] + hgt * 0.24);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.arc(top[0], top[1] - hgt * 0.045, Math.max(2, w * 0.34), 0, Math.PI * 2); ctx.fill();
}

function drawWindmill(ctx, view, cam, time) {
  const { x, y, z } = WINDMILL;
  const base = project(cam, view, x, y, z);
  const top = project(cam, view, x, y + 64, z);
  if (!base || !top) return;
  const hgt = base[1] - top[1];
  const w = hgt * 0.2;
  ctx.fillStyle = '#e3d5ba';
  ctx.beginPath();
  ctx.moveTo(base[0] - w, base[1]); ctx.lineTo(base[0] + w, base[1]);
  ctx.lineTo(top[0] + w * 0.55, top[1]); ctx.lineTo(top[0] - w * 0.55, top[1]);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#8c4a38';
  ctx.beginPath();
  ctx.moveTo(top[0] - w * 0.8, top[1]); ctx.lineTo(top[0] + w * 0.8, top[1]);
  ctx.lineTo(top[0], top[1] - hgt * 0.22);
  ctx.closePath(); ctx.fill();
  // Four sails turning in the valley breeze.
  ctx.strokeStyle = '#f0e6cf';
  ctx.lineWidth = Math.max(1.5, hgt * 0.045);
  for (let i = 0; i < 4; i++) {
    const a = time * 0.9 + i * Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(top[0], top[1] - hgt * 0.06);
    ctx.lineTo(top[0] + Math.cos(a) * hgt * 0.52, top[1] - hgt * 0.06 + Math.sin(a) * hgt * 0.52);
    ctx.stroke();
  }
}

// Rings: the next one burns orange with a beacon of light, the rest
// wait gold; flown rings fade to a faint green memory.
function drawRings(ctx, view, cam, state, pal, time) {
  const rings = state.mission.rings;
  const order = rings.map((r, i) => i)
    .sort((a, b) => dist2(state, rings[b]) - dist2(state, rings[a]));
  for (const i of order) {
    const [rx, ry, rz] = rings[i];
    const centre = project(cam, view, rx, ry, rz);
    if (!centre) continue;
    // A flown ring right beside the camera would fill the screen.
    if (i < state.ringIndex && centre[2] < 560) continue;
    const isNext = i === state.ringIndex;
    const done = i < state.ringIndex;
    const radiusPx = (RING_RADIUS / centre[2]) * view.focal;
    if (radiusPx < 2) continue;

    if (isNext) {
      // Light pillar so the goal reads from across the valley.
      const topP = project(cam, view, rx, ry + 260, rz);
      const botP = project(cam, view, rx, Math.max(groundHeight(rx, rz), WATER_Y), rz);
      if (topP && botP) {
        const grad = ctx.createLinearGradient(0, topP[1], 0, botP[1]);
        grad.addColorStop(0, 'rgba(255,170,60,0)');
        grad.addColorStop(0.5, 'rgba(255,170,60,0.20)');
        grad.addColorStop(1, 'rgba(255,170,60,0)');
        ctx.fillStyle = grad;
        const w = Math.max(3, radiusPx * 0.55);
        ctx.fillRect(centre[0] - w / 2, topP[1], w, botP[1] - topP[1]);
      }
    }

    const pulse = isNext ? 1 + Math.sin(time * 4) * 0.045 : 1;
    if (!done) {
      // Halo glow so rings read as light, not wire.
      ctx.beginPath();
      ctx.arc(centre[0], centre[1], radiusPx * pulse, 0, Math.PI * 2);
      ctx.strokeStyle = isNext ? 'rgba(255,140,50,0.30)' : 'rgba(255,196,80,0.20)';
      ctx.lineWidth = clamp(radiusPx * 0.3, 4, 42);
      ctx.stroke();
      // Slowly rotating dashed outer ring.
      ctx.save();
      ctx.setLineDash([radiusPx * 0.22, radiusPx * 0.16]);
      ctx.lineDashOffset = -time * radiusPx * 0.35;
      ctx.beginPath();
      ctx.arc(centre[0], centre[1], radiusPx * pulse * 1.12, 0, Math.PI * 2);
      ctx.strokeStyle = isNext ? 'rgba(255,190,90,0.75)' : 'rgba(255,220,150,0.45)';
      ctx.lineWidth = clamp(radiusPx * 0.045, 1.4, 7);
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(centre[0], centre[1], radiusPx * pulse, 0, Math.PI * 2);
    ctx.strokeStyle = done ? 'rgba(140,220,150,0.35)' : (isNext ? pal.ringNext : pal.ring);
    ctx.lineWidth = clamp(radiusPx * 0.09, 2, 15);
    ctx.globalAlpha = done ? 0.7 : 0.96;
    ctx.stroke();
    ctx.globalAlpha = 1;
    // Inner bright rim.
    ctx.beginPath();
    ctx.arc(centre[0], centre[1], radiusPx * pulse * 0.93, 0, Math.PI * 2);
    ctx.strokeStyle = done ? 'rgba(200,255,210,0.3)' : 'rgba(255,246,220,0.85)';
    ctx.lineWidth = clamp(radiusPx * 0.03, 1, 5);
    ctx.stroke();
    // Orbiting sparkles on the next ring.
    if (isNext) {
      ctx.fillStyle = '#ffe9a8';
      for (let k = 0; k < 6; k++) {
        const a = time * 2.2 + k * Math.PI / 3;
        const sx = centre[0] + Math.cos(a) * radiusPx * pulse;
        const sy = centre[1] + Math.sin(a) * radiusPx * pulse;
        ctx.beginPath();
        ctx.arc(sx, sy, clamp(radiusPx * 0.05, 1.5, 6), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawParcels(ctx, view, cam, state, time) {
  state.mission.parcels.forEach((p, i) => {
    if (state.parcelsTaken[i]) return;
    const bob = Math.sin(time * 2 + i * 2) * 4;
    const c = project(cam, view, p[0], p[1] + bob, p[2]);
    if (!c) return;
    const s = clamp((15 / c[2]) * view.focal, 2, 44);
    if (s < 3) return;
    // Golden mail bundle with a red ribbon and a soft halo.
    const halo = ctx.createRadialGradient(c[0], c[1], 1, c[0], c[1], s * 1.9);
    halo.addColorStop(0, 'rgba(255,214,110,0.55)');
    halo.addColorStop(1, 'rgba(255,214,110,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(c[0] - s * 1.9, c[1] - s * 1.9, s * 3.8, s * 3.8);
    // Little parachute canopy and strings above the bundle.
    ctx.fillStyle = '#e8873a';
    ctx.beginPath();
    ctx.arc(c[0], c[1] - s * 1.05, s * 0.95, Math.PI, 0);
    ctx.quadraticCurveTo(c[0], c[1] - s * 0.78, c[0] - s * 0.95, c[1] - s * 1.05);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f4ead8';
    ctx.beginPath();
    ctx.arc(c[0], c[1] - s * 1.05, s * 0.95, Math.PI * 1.28, Math.PI * 1.72);
    ctx.lineTo(c[0], c[1] - s * 1.05);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(244,234,216,0.85)';
    ctx.lineWidth = Math.max(1, s * 0.05);
    for (const sx of [-0.9, -0.3, 0.3, 0.9]) {
      ctx.beginPath();
      ctx.moveTo(c[0] + sx * s, c[1] - s * 1.02);
      ctx.lineTo(c[0], c[1] - s * 0.42);
      ctx.stroke();
    }
    ctx.fillStyle = '#d9a441';
    ctx.fillRect(c[0] - s * 0.62, c[1] - s * 0.45, s * 1.24, s * 0.9);
    ctx.fillStyle = '#b9822e';
    ctx.fillRect(c[0] - s * 0.62, c[1] - s * 0.45, s * 1.24, s * 0.22);
    ctx.fillStyle = '#c8452c';
    ctx.fillRect(c[0] - s * 0.09, c[1] - s * 0.45, s * 0.18, s * 0.9);
    ctx.fillRect(c[0] - s * 0.62, c[1] - s * 0.09, s * 1.24, s * 0.18);
  });
}

function drawClouds(ctx, view, cam, state, pal, time) {
  const sorted = CLOUDS
    .map((cloud) => ({ cloud, d: dist2(state, [cloud.x, cloud.y, cloud.z]) }))
    .sort((a, b) => b.d - a.d);
  for (const { cloud } of sorted) {
    const x = cloud.x + ((time * cloud.drift) % 600);
    const c = project(cam, view, x, cloud.y, cloud.z);
    if (!c) continue;
    const s = (cloud.s / c[2]) * view.focal;
    if (s < 8 || c[0] < -s * 2 || c[0] > view.w + s * 2) continue;
    const alpha = clamp(0.95 - c[2] / 3400, 0.1, 0.62);
    const puffs = [[0, 0, 0.52], [-0.55, 0.12, 0.38], [0.55, 0.1, 0.42], [-0.2, -0.22, 0.4], [0.28, -0.18, 0.36], [-0.85, 0.2, 0.28], [0.88, 0.18, 0.3]];
    // Shadowed bellies first, then bright tops offset toward the sun.
    ctx.fillStyle = `rgba(120,140,165,${alpha * 0.55})`;
    for (const [ox, oy, r] of puffs) {
      ctx.beginPath();
      ctx.ellipse(c[0] + ox * s, c[1] + oy * s * 0.5 + s * 0.07, r * s, r * s * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = pal.cloud + alpha + ')';
    for (const [ox, oy, r] of puffs) {
      ctx.beginPath();
      ctx.ellipse(c[0] + ox * s, c[1] + oy * s * 0.5, r * s, r * s * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = `rgba(255,246,225,${alpha * 0.7})`;
    for (const [ox, oy, r] of puffs.slice(0, 5)) {
      ctx.beginPath();
      ctx.ellipse(c[0] + ox * s - r * s * 0.18, c[1] + oy * s * 0.5 - r * s * 0.2, r * s * 0.62, r * s * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Flying through cloud whites the world out for a breath.
  for (const cloud of CLOUDS) {
    const d = Math.hypot(state.x - cloud.x, state.y - cloud.y, state.z - cloud.z);
    if (d < cloud.s * 0.85) {
      ctx.fillStyle = `rgba(248,250,252,${clamp(0.75 - d / cloud.s, 0, 0.62)})`;
      ctx.fillRect(0, 0, view.w, view.h);
      break;
    }
  }
}

function drawParticles(ctx, view, cam, particles) {
  for (const p of particles) {
    const s = project(cam, view, p.x, p.y, p.z);
    if (!s) continue;
    const r = clamp((p.size / s[2]) * view.focal, 0.6, 26);
    ctx.fillStyle = p.colour.replace('A', String(clamp(p.life, 0, 1) * 0.85));
    ctx.beginPath();
    ctx.arc(s[0], s[1], r, 0, Math.PI * 2);
    ctx.fill();
  }
}

// The courier plane, seen from behind and slightly above: cream and
// ember-orange, banked with the turn, prop a spinning blur.
function drawAircraft(ctx, view, state, time) {
  // She sits where the finger pulled her (view.planeOffset, -1..1),
  // bobbing gently on the air; the world flows behind her.
  const off = view.planeOffset || { x: 0, y: 0 };
  const bob = Math.sin(time * 2.1) * view.h * 0.006 * (state.airborne ? 1 : 0.3);
  const cx = view.cx + off.x * view.w * 0.17;
  const cy = view.cy + view.h * 0.19 - state.pitch * view.h * 0.08
    + off.y * view.h * 0.15 + bob;
  const s = Math.min(view.w, view.h) * 0.0026; // unit scale
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-state.roll * 0.92);
  ctx.scale(s, s);

  // Soft shadow blob is drawn on the ground by the HUD pass instead.

  // Wing struts down to the fuselage.
  ctx.strokeStyle = 'rgba(90,74,52,0.85)';
  ctx.lineWidth = 3.4;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 62, 12); ctx.lineTo(side * 13, 30);
    ctx.moveTo(side * 88, 10); ctx.lineTo(side * 13, 30);
    ctx.stroke();
  }
  // Main wing (behind fuselage), ember tips.
  wing(ctx, -118, 6, 118, 6, 26, '#e8ddc6', '#e8873a');
  // Tailplane.
  wing(ctx, -52, 52, 52, 52, 15, '#e8ddc6', '#e8873a');

  // Fuselage: tapered body from tail (near us) to nose (away).
  const body = ctx.createLinearGradient(0, -34, 0, 62);
  body.addColorStop(0, '#f4e9d2');
  body.addColorStop(0.55, '#e2d2ae');
  body.addColorStop(1, '#c9b184');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -58);                    // nose
  ctx.bezierCurveTo(17, -44, 21, -16, 19, 12);
  ctx.bezierCurveTo(17, 38, 11, 56, 0, 64);   // tail cone
  ctx.bezierCurveTo(-11, 56, -17, 38, -19, 12);
  ctx.bezierCurveTo(-21, -16, -17, -44, 0, -58);
  ctx.fill();
  // Ember cheatline.
  ctx.fillStyle = '#e8873a';
  ctx.beginPath();
  ctx.moveTo(-19, 2); ctx.quadraticCurveTo(0, 12, 19, 2);
  ctx.lineTo(17, 16); ctx.quadraticCurveTo(0, 25, -17, 16);
  ctx.closePath(); ctx.fill();

  // Canopy glass with a sky reflection.
  const glass = ctx.createLinearGradient(-12, -38, 12, -6);
  glass.addColorStop(0, '#bfe0f2');
  glass.addColorStop(0.5, '#5d87a8');
  glass.addColorStop(1, '#33566e');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.ellipse(0, -20, 12.5, 19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-4.5, -28, 4, 8, -0.4, 0, Math.PI * 2);
  ctx.fill();
  // The courier herself: leather cap, goggles strap, and a scarf
  // streaming in the slipstream.
  ctx.fillStyle = '#8c5a38';
  ctx.beginPath(); ctx.arc(0, -13, 7.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f0c8a0';
  ctx.beginPath(); ctx.arc(0, -10.5, 5.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5d4630';
  ctx.fillRect(-7.6, -16.5, 15.2, 3.4);
  const scarfWave = Math.sin(time * 11) * 3.4 * (0.4 + state.throttle);
  ctx.fillStyle = '#c8452c';
  ctx.beginPath();
  ctx.moveTo(-4, -4);
  ctx.quadraticCurveTo(-13 - state.speed * 0.06, 4 + scarfWave, -9 - state.speed * 0.1, 15 + scarfWave * 1.6);
  ctx.quadraticCurveTo(-3, 12, 1, 3);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8873a';
  ctx.beginPath();
  ctx.moveTo(4, -4);
  ctx.quadraticCurveTo(12 + state.speed * 0.05, 3 - scarfWave, 8 + state.speed * 0.08, 13 - scarfWave * 1.4);
  ctx.quadraticCurveTo(3, 11, -1, 3);
  ctx.closePath(); ctx.fill();

  // Vertical fin with a roundel.
  ctx.fillStyle = '#e8873a';
  ctx.beginPath();
  ctx.moveTo(-3, 30); ctx.lineTo(3, 30); ctx.lineTo(2.5, 74);
  ctx.quadraticCurveTo(0, 80, -2.5, 74);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f4ead8';
  ctx.beginPath(); ctx.arc(0, 56, 7.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#c8452c';
  ctx.beginPath(); ctx.arc(0, 56, 4, 0, Math.PI * 2); ctx.fill();

  // Propeller: translucent disc plus two blurred blades.
  const propSpeed = 6 + state.throttle * 46 + state.speed * 0.25;
  ctx.fillStyle = 'rgba(40,36,32,0.13)';
  ctx.beginPath(); ctx.ellipse(0, -60, 46, 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.translate(0, -60);
  ctx.rotate(Math.sin(time * propSpeed) * 0.16);
  ctx.fillStyle = 'rgba(52,44,38,0.75)';
  ctx.beginPath(); ctx.ellipse(-24, 0, 24, 3.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(24, 0, 24, 3.6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#8c4a38';
  ctx.beginPath(); ctx.arc(0, -60, 5.5, 0, Math.PI * 2); ctx.fill();

  // Landing gear when slow or low.
  const gearDown = !state.airborne || state.speed < 36;
  if (gearDown) {
    ctx.strokeStyle = '#4a4238';
    ctx.lineWidth = 4;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 14, 16);
      ctx.lineTo(side * 26, 44);
      ctx.stroke();
      ctx.fillStyle = '#2e2a26';
      ctx.beginPath(); ctx.ellipse(side * 27, 48, 6, 9, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#c9b184';
      ctx.beginPath(); ctx.arc(side * 27, 48, 2.6, 0, Math.PI * 2); ctx.fill();
    }
  }

  // Exhaust shimmer / flame when she is working hard.
  if (state.throttle > 0.55 && state.fuel > 0) {
    const flick = 0.75 + Math.random() * 0.5;
    const flame = ctx.createRadialGradient(0, 68, 1, 0, 68 + 26 * flick, 30 * flick);
    flame.addColorStop(0, 'rgba(255,220,150,0.85)');
    flame.addColorStop(0.4, 'rgba(255,150,60,0.45)');
    flame.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.ellipse(0, 68 + 13 * flick, 7.5, 17 * flick, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Navigation lights: red left, green right, white tail strobe.
  const strobe = (time % 1.1) < 0.09;
  light(ctx, -118, 4, '#ff4a3a', 4.5);
  light(ctx, 118, 4, '#3aff7a', 4.5);
  if (strobe) light(ctx, 0, 66, '#ffffff', 6);

  ctx.restore();
}

// The plane's shadow racing over the ground sells height and speed.
function drawPlaneShadow(ctx, view, cam, state) {
  if (!state.airborne) return;
  const gy = Math.max(groundHeight(state.x, state.z), WATER_Y);
  const agl = state.y - gy;
  if (agl > 420) return;
  const p = project(cam, view, state.x + agl * 0.16, gy + 0.6, state.z - agl * 0.05);
  if (!p) return;
  const s = clamp((30 / p[2]) * view.focal, 3, 90);
  const alpha = clamp(0.42 - agl / 1100, 0.05, 0.42);
  ctx.save();
  ctx.translate(p[0], p[1]);
  ctx.rotate(-state.roll * 0.5);
  ctx.fillStyle = `rgba(18,34,24,${alpha})`;
  ctx.beginPath(); ctx.ellipse(0, 0, s * 1.7, s * 0.34, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, s * 0.1, s * 0.34, s * 0.85, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// Wind streaks past the wingtips when she is moving fast.
function drawSpeedStreaks(ctx, view, state, time) {
  if (!state.airborne || state.speed < 38) return;
  const k = clamp((state.speed - 38) / 30, 0, 1);
  ctx.strokeStyle = `rgba(255,252,244,${0.05 + k * 0.13})`;
  ctx.lineWidth = Math.max(1.2, view.h * 0.0024);
  ctx.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const seed = cellHash(i, 131);
    const phase = (seed + time * (0.55 + k * 0.9) * (0.7 + seed)) % 1;
    const side = i % 2 ? 1 : -1;
    const x = view.cx + side * view.w * (0.16 + seed * 0.34);
    const y = view.h * (0.08 + phase * 0.84);
    const len = view.h * (0.03 + k * 0.075) * (0.6 + seed);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + side * len * 0.24, y + len);
    ctx.stroke();
  }
}

// Warm vignette to finish the picture.
function drawVignette(ctx, view, pal) {
  const r = Math.max(view.w, view.h) * 0.72;
  const grad = ctx.createRadialGradient(view.cx, view.h * 0.44, r * 0.42, view.cx, view.h * 0.5, r);
  grad.addColorStop(0, 'rgba(20,16,8,0)');
  grad.addColorStop(1, 'rgba(20,16,8,0.26)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, view.w, view.h);
  void pal;
}

function wing(ctx, x0, y0, x1, y1, chord, fill, tip) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(0, y0 - chord * 0.5, x1, y1);
  ctx.lineTo(x1 - Math.sign(x1) * 6, y1 + chord * 0.72);
  ctx.quadraticCurveTo(0, y0 + chord * 0.62, x0 + Math.sign(x0) * -6 * -1, y0 + chord * 0.72);
  ctx.closePath();
  ctx.fill();
  // Ember tips.
  ctx.fillStyle = tip;
  for (const side of [-1, 1]) {
    const tx = side > 0 ? x1 : x0;
    ctx.beginPath();
    ctx.moveTo(tx, y0);
    ctx.lineTo(tx - side * Math.abs(x1) * 0.2, y0 + chord * 0.1);
    ctx.lineTo(tx - side * Math.abs(x1) * 0.2, y0 + chord * 0.62);
    ctx.lineTo(tx - side * 6, y0 + chord * 0.72);
    ctx.closePath();
    ctx.fill();
  }
  // Aileron hinge line.
  ctx.strokeStyle = 'rgba(90,74,52,0.5)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x0 * 0.94, y0 + chord * 0.52);
  ctx.quadraticCurveTo(0, y0 + chord * 0.34, x1 * 0.94, y1 + chord * 0.52);
  ctx.stroke();
}

function light(ctx, x, y, colour, r) {
  const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 3.4);
  glow.addColorStop(0, colour);
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y, r * 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.arc(x, y, r * 0.55, 0, Math.PI * 2); ctx.fill();
}

function poly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

function line(ctx, a, b) {
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
}

function dist2(state, p) {
  const dx = state.x - p[0], dy = state.y - p[1], dz = state.z - p[2];
  return dx * dx + dy * dy + dz * dz;
}

// Blend a hex colour toward the haze colour with distance.
export function haze(hex, depth, pal) {
  const k = clamp((depth - 950) / 3300, 0, 0.55);
  if (k <= 0) return hex;
  const a = parseHex(hex), b = parseHex(pal.haze);
  const mix = (i) => Math.round(a[i] + (b[i] - a[i]) * k);
  return `rgb(${mix(0)},${mix(1)},${mix(2)})`;
}

export function shade(hex, factor) {
  const [r, g, b] = parseHex(hex);
  const c = (v) => clamp(Math.round(v * factor), 0, 255);
  return `rgb(${c(r)},${c(g)},${c(b)})`;
}

function parseHex(hex) {
  if (hex[0] !== '#') {
    const m = hex.match(/\d+/g);
    return m ? m.slice(0, 3).map(Number) : [128, 128, 128];
  }
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}
