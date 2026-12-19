// flight.js — the aeroplane and the rules of a sortie.
// Arcade flight model: throttle sets a target speed, pitch trades speed
// for height, bank turns the nose, and slow flight stalls. Fuel, hull,
// rings, parcels and the final landing decide the score.

import { groundHeight, onRunway, RUNWAY, WATER_Y, WORLD_R } from './terrain.js';
import { MISSIONS } from './world.js';

export const STALL_SPEED = 23;      // m/s (~45 kt), below this she mushes down
export const MAX_SPEED = 64;       // m/s (~124 kt) flat out
export const RING_RADIUS = 46;

export function newSortie(missionIndex) {
  const mission = MISSIONS[missionIndex];
  return {
    missionIndex,
    mission,
    // Parked at the south end of the runway, nose north, engine idling.
    x: RUNWAY.x, y: RUNWAY.y + 3, z: RUNWAY.z0 + 90,
    heading: 0, pitch: 0, roll: 0,
    speed: 0, throttle: 0.12, vertical: 0,
    airborne: false, landed: false, crashed: false,
    fuel: mission.fuel, hull: 100,
    ringIndex: 0, parcelsTaken: mission.parcels.map(() => false),
    score: 0, time: 0, message: '', messageUntil: 0,
    warning: '', shake: 0, finished: false,
  };
}

export function nextRing(state) {
  return state.mission.rings[state.ringIndex] || null;
}

function say(state, text, seconds = 3.2) {
  state.message = text;
  state.messageUntil = state.time + seconds;
}

// input: { pitch, roll, throttleDelta, brake } each roughly -1..1.
// events: callbacks { ring, parcel, thud, crash, touchdown, stall }.
export function stepFlight(state, input, dt, events) {
  if (state.finished) return;
  state.time += dt;
  const m = state.mission;

  // --- controls ---------------------------------------------------------
  state.throttle = clamp(state.throttle + input.throttleDelta * dt * 0.55, 0, 1);
  const authority = clamp(state.speed / 32, 0.25, 1); // controls bite with speed
  const targetRoll = input.roll * 1.05;
  state.roll += (targetRoll - state.roll) * Math.min(1, dt * 3.4);
  if (state.airborne) {
    state.pitch = clamp(state.pitch + input.pitch * dt * 0.85 * authority, -0.72, 0.62);
    // Nose gently settles toward level when hands are off.
    if (Math.abs(input.pitch) < 0.05) state.pitch *= Math.pow(0.35, dt);
  } else {
    // On the ground the stick only rotates her once she is fast enough.
    state.pitch = state.speed > 24 ? clamp(input.pitch, 0, 1) * 0.34 : 0;
  }

  // --- engine, drag, gravity -------------------------------------------
  const engineSpeed = state.fuel > 0 ? 7 + state.throttle * (MAX_SPEED - 7) : 0;
  const climbCost = Math.sin(state.pitch) * 22;
  const targetSpeed = clamp(engineSpeed - climbCost, 0, MAX_SPEED + 26);
  // Acceleration is capped, so the takeoff roll takes a real stretch
  // of runway and throttle changes spool up like a little engine.
  const accelCap = state.airborne ? 6.5 : 3.4;
  state.speed += clamp((targetSpeed - state.speed) * dt * 0.55, -dt * 10, dt * accelCap);
  if (!state.airborne && input.brake) {
    state.speed = Math.max(0, state.speed - dt * 13);
  }
  if (state.fuel > 0 && state.throttle > 0.05) {
    state.fuel = Math.max(0, state.fuel - dt * (0.22 + state.throttle * 0.85));
  }

  // --- move -------------------------------------------------------------
  const gust = m.wind * Math.sin(state.time * 0.7) * Math.sin(state.time * 0.23 + 2);
  if (state.airborne) {
    state.heading += Math.sin(state.roll) * dt * (30 / Math.max(26, state.speed)) * 1.55;
    state.heading += gust * dt * 0.0016;
  }
  const fx = Math.sin(state.heading), fz = Math.cos(state.heading);
  state.x += (fx * state.speed + gust * 0.35) * dt;
  state.z += fz * state.speed * dt;

  const lift = clamp((state.speed - STALL_SPEED) / 26, 0, 1);
  if (state.airborne) {
    state.vertical = Math.sin(state.pitch) * state.speed - (1 - lift) * 17;
    state.y += state.vertical * dt;
    if (state.speed < STALL_SPEED + 4 && state.pitch > 0.12) {
      state.warning = 'stall';
      events.stall && events.stall();
    } else if (state.warning === 'stall') {
      state.warning = '';
    }
  }

  // Soft world edge: a warning, and the valley wind pushes her back.
  const distHome = Math.hypot(state.x, state.z);
  if (distHome > WORLD_R) {
    state.warning = 'edge';
    const push = (distHome - WORLD_R) * dt * 0.6;
    state.x -= (state.x / distHome) * push;
    state.z -= (state.z / distHome) * push;
  } else if (state.warning === 'edge') {
    state.warning = '';
  }

  // --- ground -----------------------------------------------------------
  const ground = Math.max(groundHeight(state.x, state.z), WATER_Y);
  const gearY = ground + 3;
  if (!state.airborne) {
    state.y = gearY;
    if (state.speed > 26 && state.pitch > 0.1) {
      state.airborne = true;
      say(state, 'airborne');
      events.liftoff && events.liftoff();
    }
  } else if (state.y <= gearY) {
    touchDown(state, ground, events);
  }

  // --- rings and parcels --------------------------------------------------
  if (state.airborne && !state.finished) {
    const ring = nextRing(state);
    if (ring) {
      const d = Math.hypot(state.x - ring[0], state.y - ring[1], state.z - ring[2]);
      if (d < RING_RADIUS) {
        state.ringIndex += 1;
        const centreBonus = Math.round(220 * (1 - d / RING_RADIUS));
        state.score += 500 + centreBonus;
        say(state, state.ringIndex >= m.rings.length ? 'rings-done' : 'ring');
        events.ring && events.ring(state.ringIndex, m.rings.length);
      }
    }
    m.parcels.forEach((p, i) => {
      if (state.parcelsTaken[i]) return;
      const d = Math.hypot(state.x - p[0], state.y - p[1], state.z - p[2]);
      if (d < 34) {
        state.parcelsTaken[i] = true;
        state.score += 300;
        state.fuel = Math.min(100, state.fuel + 6);
        say(state, 'parcel');
        events.parcel && events.parcel();
      }
    });
  }

  if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 1.8);
  if (state.message && state.time > state.messageUntil) state.message = '';
}

function touchDown(state, ground, events) {
  const sink = -state.vertical;
  const gentle = sink < 7.5 && Math.abs(state.roll) < 0.34 && state.pitch > -0.24;
  const onStrip = onRunway(state.x, state.z);
  state.y = ground + 3;

  if (!gentle || state.speed > 52) {
    // A arrival she cannot walk away from, or one that bends her.
    const damage = clamp((sink - 6) * 7 + Math.max(0, state.speed - 44) * 1.6, 14, 100);
    state.hull -= damage;
    state.shake = 1;
    events.thud && events.thud(damage);
    if (state.hull <= 0 || sink > 21) {
      state.hull = Math.max(0, state.hull);
      state.crashed = true;
      state.finished = true;
      state.speed = 0;
      events.crash && events.crash();
      return;
    }
    say(state, 'hard');
    state.airborne = false;
    state.pitch = 0; state.roll = 0;
    state.speed *= 0.55;
    return;
  }

  // A proper landing.
  state.airborne = false;
  state.pitch = 0; state.roll = 0;
  state.vertical = 0;
  events.touchdown && events.touchdown(onStrip);
  const ringsDone = state.ringIndex >= state.mission.rings.length;
  if (onStrip && ringsDone) {
    state.landed = true;
    state.finished = true;
    const timeBonus = Math.max(0, 900 - Math.round(state.time) * 2);
    state.score += 800 + Math.round(state.hull) * 6 +
      Math.round(state.fuel) * 4 + timeBonus;
    events.complete && events.complete();
  } else if (onStrip) {
    say(state, 'refuel');
    state.fuel = Math.min(100, state.fuel + 45);
    state.hull = Math.min(100, state.hull + 25);
  } else {
    say(state, 'field');
  }
}

// Stars for a finished sortie, from hull, fuel and parcels.
export function sortieStars(state) {
  if (!state.landed) return 0;
  let stars = 1;
  if (state.hull >= 70) stars += 1;
  const parcels = state.parcelsTaken.filter(Boolean).length;
  if (state.fuel >= 22 && parcels >= 2) stars += 1;
  return stars;
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
