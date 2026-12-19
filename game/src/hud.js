// hud.js — the lit instruments: compass tape, airspeed and altitude
// tapes, artificial horizon, throttle / fuel / hull gauges, a valley
// minimap, the mission card and the next-ring marker.

import { groundHeight, RUNWAY, WATER_Y } from './terrain.js';
import { nextRing, clamp, STALL_SPEED } from './flight.js';
import { project } from './render.js';

const INK = '#f4ead8';
const DIM = 'rgba(244,234,216,0.62)';
const PANEL = 'rgba(10,24,36,0.55)';
const AMBER = '#ffcf87';

export function drawHud(ctx, view, state, cam, strings, time) {
  const portrait = view.w < view.h;
  if (!portrait) drawCompass(ctx, view, state);
  drawSpeedTape(ctx, view, state, strings);
  drawAltitudeTape(ctx, view, state, strings);
  if (!portrait) drawHorizon(ctx, view, state);
  drawGauges(ctx, view, state, strings);
  drawMissionCard(ctx, view, state, strings);
  drawMinimap(ctx, view, state);
  drawTargetMarker(ctx, view, state, cam, strings, time);
  drawReticle(ctx, view, state);
  drawMessage(ctx, view, state, strings, time);
}

function panel(ctx, x, y, w, h, r = 12) {
  ctx.fillStyle = PANEL;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,207,135,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function text(ctx, str, x, y, size, colour = INK, align = 'left', weight = 600) {
  ctx.fillStyle = colour;
  ctx.font = `${weight} ${size}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

// Heading tape across the top centre: N E S W with degree ticks.
function drawCompass(ctx, view, state) {
  const w = Math.min(430, view.w * (view.w < view.h ? 0.52 : 0.44)), h = 40;
  const x = view.cx - w / 2, y = 14;
  panel(ctx, x, y, w, h);
  const headingDeg = ((state.heading * 180 / Math.PI) % 360 + 360) % 360;
  const pxPerDeg = w / 110;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.clip();
  for (let d = -60; d <= 60; d += 5) {
    const deg = Math.round((headingDeg + d) / 5) * 5;
    const off = (deg - headingDeg) * pxPerDeg;
    const sx = view.cx + off;
    const norm = ((deg % 360) + 360) % 360;
    const major = norm % 45 === 0;
    ctx.strokeStyle = major ? AMBER : DIM;
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(sx, y + h - 6);
    ctx.lineTo(sx, y + h - (major ? 16 : 11));
    ctx.stroke();
    if (major) {
      const label = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[norm];
      text(ctx, label, sx, y + 13, label.length > 1 ? 12 : 15, label === 'N' ? '#ff9a5c' : INK, 'center', 800);
    }
  }
  ctx.restore();
  // Centre caret and digital heading.
  ctx.fillStyle = '#ff9a5c';
  ctx.beginPath();
  ctx.moveTo(view.cx - 7, y + h + 1);
  ctx.lineTo(view.cx + 7, y + h + 1);
  ctx.lineTo(view.cx, y + h + 10);
  ctx.closePath(); ctx.fill();
  panel(ctx, view.cx - 34, y + h + 8, 68, 26, 13);
  text(ctx, String(Math.round(headingDeg)).padStart(3, '0') + '°',
    view.cx, y + h + 22, 15, INK, 'center', 800);
}

// Vertical tape helper: values scroll past a fixed window.
function tape(ctx, x, y, w, h, value, step, format, colourFor) {
  panel(ctx, x, y, w, h);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.clip();
  const pxPerUnit = h / (step * 6);
  const first = Math.floor((value - step * 3.4) / step) * step;
  for (let v = first; v < value + step * 3.6; v += step) {
    if (v < 0) continue;
    const sy = y + h / 2 - (v - value) * pxPerUnit;
    ctx.strokeStyle = DIM;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + w - 14, sy); ctx.lineTo(x + w - 5, sy);
    ctx.stroke();
    text(ctx, format(v), x + w - 18, sy, 12.5, DIM, 'right');
  }
  if (colourFor) colourFor(x, y, w, h, value, pxPerUnit);
  ctx.restore();
  // Current value window.
  ctx.fillStyle = 'rgba(232,135,58,0.92)';
  ctx.beginPath();
  ctx.roundRect(x + 4, y + h / 2 - 15, w - 8, 30, 8);
  ctx.fill();
  text(ctx, format(Math.round(value)), x + w / 2, y + h / 2 + 1, 17, '#fff7e8', 'center', 800);
}

function drawSpeedTape(ctx, view, state, strings) {
  const knots = state.speed * 1.944;
  const w = Math.min(84, view.w * 0.19), h = Math.min(300, view.h * (view.w < view.h ? 0.3 : 0.42));
  const x = 12, y = view.cy - h / 2;
  tape(ctx, x, y, w, h, knots, 20, (v) => String(v), (tx, ty, tw, th, value, px) => {
    // Red stall band at the bottom of the tape.
    const stallKt = STALL_SPEED * 1.944;
    const sy = ty + th / 2 - (stallKt - value) * px;
    ctx.fillStyle = 'rgba(220,70,50,0.5)';
    ctx.fillRect(tx + tw - 9, Math.max(ty, sy), 5, ty + th - Math.max(ty, sy));
  });
  text(ctx, strings.speed, x + w / 2, y - 14, 12, AMBER, 'center', 700);
}

function drawAltitudeTape(ctx, view, state, strings) {
  const feet = state.y * 3.281;
  const w = Math.min(92, view.w * 0.21), h = Math.min(300, view.h * (view.w < view.h ? 0.3 : 0.42));
  const x = view.w - w - 12, y = view.cy - h / 2;
  tape(ctx, x, y, w, h, feet, 200, (v) => String(v));
  text(ctx, strings.altitude, x + w / 2, y - 14, 12, AMBER, 'center', 700);
  // Height above ground, the number that matters near the hills.
  const agl = Math.max(0, Math.round((state.y - Math.max(groundHeight(state.x, state.z), WATER_Y)) * 3.281));
  panel(ctx, x, y + h + 10, w, 34, 9);
  text(ctx, `${strings.agl} ${agl}`, x + w / 2, y + h + 28, 13.5,
    agl < 120 && state.airborne ? '#ff9a5c' : INK, 'center', 700);
  // Vertical speed arrow.
  const vs = state.vertical;
  if (Math.abs(vs) > 0.6) {
    text(ctx, (vs > 0 ? '▲ ' : '▼ ') + Math.abs(Math.round(vs * 197)),
      x + w / 2, y + h + 58, 13, vs > 0 ? '#9fe8a8' : '#ffb08a', 'center', 700);
  }
}

// Artificial horizon with pitch ladder, bottom centre.
function drawHorizon(ctx, view, state) {
  const r = Math.min(64, view.h * 0.1);
  const cx = view.cx, cy = view.h - r - 18;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(state.roll);
  const pitchPx = state.pitch * r * 1.5;
  ctx.fillStyle = '#5d8fb8';
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#7a5c38';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx); ctx.stroke();
  ctx.lineWidth = 1.4;
  for (const deg of [-20, -10, 10, 20]) {
    const ly = pitchPx - deg * r * 0.026;
    const half = deg % 20 === 0 ? r * 0.42 : r * 0.26;
    ctx.beginPath(); ctx.moveTo(-half, ly); ctx.lineTo(half, ly); ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol and bezel.
  ctx.strokeStyle = '#ffcf87';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.2, cy);
  ctx.lineTo(cx - r * 0.2, cy + r * 0.14);
  ctx.moveTo(cx + r * 0.62, cy); ctx.lineTo(cx + r * 0.2, cy);
  ctx.lineTo(cx + r * 0.2, cy + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = '#ffcf87';
  ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(244,234,216,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
}

// Throttle, fuel and hull, bottom left; score and clock bottom right.
function drawGauges(ctx, view, state, strings) {
  const w = Math.min(196, view.w * 0.44), rowH = 27;
  const x = 12, y = view.h - rowH * 3 - 26;
  panel(ctx, x, y, w, rowH * 3 + 12);
  gauge(ctx, x + 12, y + 18, w - 24, strings.throttle, state.throttle, '#e8873a');
  gauge(ctx, x + 12, y + 18 + rowH, w - 24, strings.fuel, state.fuel / 100,
    state.fuel < 18 ? '#e04a3a' : '#7fc46a');
  gauge(ctx, x + 12, y + 18 + rowH * 2, w - 24, strings.hull, state.hull / 100,
    state.hull < 35 ? '#e04a3a' : '#6aa8c8');

  const sw = Math.min(176, view.w * 0.4);
  const sx = view.w - sw - 12, sy = view.h - 92;
  panel(ctx, sx, sy, sw, 76);
  text(ctx, strings.score, sx + 14, sy + 20, 12, AMBER, 'left', 700);
  text(ctx, String(state.score).padStart(6, '0'), sx + sw - 14, sy + 20, 19, INK, 'right', 800);
  const mins = Math.floor(state.time / 60);
  const secs = Math.floor(state.time % 60);
  text(ctx, strings.time, sx + 14, sy + 52, 12, AMBER, 'left', 700);
  text(ctx, `${mins}:${String(secs).padStart(2, '0')}`, sx + sw - 14, sy + 52, 17, INK, 'right', 800);
}

function gauge(ctx, x, y, w, label, frac, colour) {
  text(ctx, label, x, y, 12, AMBER, 'left', 700);
  const barX = x + 62, barW = w - 62;
  ctx.fillStyle = 'rgba(244,234,216,0.18)';
  ctx.beginPath(); ctx.roundRect(barX, y - 6, barW, 12, 6); ctx.fill();
  ctx.fillStyle = colour;
  const filled = clamp(frac, 0, 1) * barW;
  if (filled > 2) {
    ctx.beginPath(); ctx.roundRect(barX, y - 6, filled, 12, 6); ctx.fill();
  }
}

// Mission card, top left: rings flown, parcels, next instruction.
function drawMissionCard(ctx, view, state, strings) {
  const w = Math.min(252, view.w * 0.56), h = 104;
  const x = 16, y = 14;
  panel(ctx, x, y, w, h);
  text(ctx, state.mission.name[strings.lang], x + 14, y + 22, 15, INK, 'left', 800);
  const total = state.mission.rings.length;
  for (let i = 0; i < total; i++) {
    const cx = x + 22 + i * Math.min(26, 148 / total), cy = y + 50;
    ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI * 2);
    if (i < state.ringIndex) {
      ctx.fillStyle = '#7fc46a'; ctx.fill();
      text(ctx, '✓', cx, cy + 0.5, 11, '#10241a', 'center', 900);
    } else {
      ctx.strokeStyle = i === state.ringIndex ? '#ff8a3a' : DIM;
      ctx.lineWidth = i === state.ringIndex ? 3 : 2;
      ctx.stroke();
    }
  }
  const parcels = state.parcelsTaken.filter(Boolean).length;
  text(ctx, `${strings.parcels} ${parcels}/${state.mission.parcels.length}`,
    x + w - 14, y + 50, 13, AMBER, 'right', 700);
  const goal = state.ringIndex < total ? strings.goalRing : strings.goalLand;
  text(ctx, goal, x + 14, y + 82, 13.5, DIM, 'left', 600);
  void view;
}

// Round minimap, top right: lake, river, runway, rings, the plane.
function drawMinimap(ctx, view, state) {
  const r = Math.min(84, view.h * 0.14, view.w * 0.17);
  const cx = view.w - r - 18, cy = r + 18;
  const scale = r / 2650;
  const mapX = (x) => cx + x * scale;
  const mapY = (z) => cy - z * scale;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = 'rgba(46,74,52,0.88)';
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  // Lake.
  ctx.fillStyle = '#4d84a8';
  ctx.beginPath();
  ctx.ellipse(mapX(780), mapY(1250), 620 * scale, 460 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  // River.
  ctx.strokeStyle = '#5d94b8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let z = -2600; z <= 1900; z += 160) {
    const px = mapX(260 * Math.sin(z * 0.0011 + 0.7) + 120 * Math.sin(z * 0.0027));
    const py = mapY(z);
    if (z === -2600) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
  // Village dot and runway.
  ctx.fillStyle = '#e8dcc4';
  ctx.beginPath(); ctx.arc(mapX(-520), mapY(620), 4, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#f2ecd8';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(mapX(RUNWAY.x), mapY(RUNWAY.z0));
  ctx.lineTo(mapX(RUNWAY.x), mapY(RUNWAY.z1));
  ctx.stroke();
  // Rings.
  state.mission.rings.forEach((ring, i) => {
    ctx.beginPath();
    ctx.arc(mapX(ring[0]), mapY(ring[2]), i === state.ringIndex ? 5 : 3.4, 0, Math.PI * 2);
    ctx.fillStyle = i < state.ringIndex ? '#7fc46a' : (i === state.ringIndex ? '#ff8a3a' : '#ffcf87');
    ctx.fill();
  });
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,207,135,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  text(ctx, 'N', cx, cy - r + 13, 12, AMBER, 'center', 800);
  // The plane as a little dart, rotated to heading.
  ctx.save();
  ctx.translate(mapX(state.x), mapY(state.z));
  ctx.rotate(state.heading);
  ctx.fillStyle = '#fff3da';
  ctx.strokeStyle = '#e8873a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -10); ctx.lineTo(6, 7); ctx.lineTo(0, 3.4); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}

// Diamond marker on the next ring (or the runway), with distance;
// an edge arrow when it is off-screen.
function drawTargetMarker(ctx, view, state, cam, strings, time) {
  const ring = nextRing(state);
  const target = ring || [RUNWAY.x, RUNWAY.y + 26, (RUNWAY.z0 + RUNWAY.z1) / 2];
  const label = ring ? strings.ring : strings.runway;
  const dist = Math.round(Math.hypot(
    state.x - target[0], state.y - target[1], state.z - target[2]));
  const p = project(cam, view, target[0], target[1], target[2]);
  const margin = 64;
  let mx, my, off = false;
  if (p && p[0] > margin && p[0] < view.w - margin && p[1] > margin && p[1] < view.h - margin) {
    mx = p[0]; my = p[1];
  } else {
    off = true;
    // Direction from heading difference when behind / off-frame.
    const bearing = Math.atan2(target[0] - state.x, target[2] - state.z);
    let rel = bearing - state.heading;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const elev = clamp((target[1] - state.y) / Math.max(120, dist), -0.6, 0.6);
    mx = clamp(view.cx + Math.sin(rel) * view.w * 0.42, margin, view.w - margin);
    my = clamp(view.cy - elev * view.h * 0.5 - (Math.abs(rel) > 2.2 ? -view.h * 0.3 : 0),
      margin + 30, view.h - margin - 40);
    void off;
  }
  const pulse = 13 + Math.sin(time * 4) * 2.4;
  ctx.strokeStyle = '#ffb43a';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(mx, my - pulse); ctx.lineTo(mx + pulse, my);
  ctx.lineTo(mx, my + pulse); ctx.lineTo(mx - pulse, my);
  ctx.closePath(); ctx.stroke();
  ctx.fillStyle = '#ffb43a';
  ctx.beginPath(); ctx.arc(mx, my, 3, 0, Math.PI * 2); ctx.fill();
  const distText = dist >= 1000 ? `${(dist / 1000).toFixed(1)} km` : `${dist} m`;
  text(ctx, `${label} · ${distText}`, mx, my - pulse - 14, 14, '#ffe9b8', 'center', 800);
}

function drawReticle(ctx, view, state) {
  if (!state.airborne) return;
  const cx = view.cx, cy = view.cy - view.h * 0.02;
  ctx.strokeStyle = 'rgba(244,234,216,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, 15, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 26, cy); ctx.lineTo(cx - 18, cy);
  ctx.moveTo(cx + 18, cy); ctx.lineTo(cx + 26, cy);
  ctx.moveTo(cx, cy - 26); ctx.lineTo(cx, cy - 18);
  ctx.stroke();
  ctx.fillStyle = '#ffcf87';
  ctx.beginPath(); ctx.arc(cx, cy, 2.4, 0, Math.PI * 2); ctx.fill();
}

// Transient message line and standing warnings.
function drawMessage(ctx, view, state, strings, time) {
  let msg = '';
  let colour = INK;
  if (state.warning === 'stall') {
    msg = strings.warnStall;
    colour = Math.sin(time * 9) > 0 ? '#ff6a4a' : '#ffb08a';
  } else if (state.warning === 'edge') {
    msg = strings.warnEdge;
    colour = '#ffb08a';
  } else if (state.fuel <= 0 && state.airborne) {
    msg = strings.warnFuel;
    colour = '#ff6a4a';
  } else if (state.message) {
    msg = strings.messages[state.message] || '';
  }
  if (!msg) return;
  ctx.font = '800 21px "Avenir Next", "Segoe UI", system-ui, sans-serif';
  const w = ctx.measureText(msg).width + 44;
  panel(ctx, view.cx - w / 2, view.h * 0.16, w, 42, 21);
  text(ctx, msg, view.cx, view.h * 0.16 + 22, 20, colour, 'center', 800);
}
