// terrain.js — the shape of Larkspur Valley.
// One deterministic heightfield drives the rendered ground, the ground
// collision, tree placement and the minimap, so what you see is what
// you can hit. World units are metres; x is east, z is north, y is up.

export const WATER_Y = 7;
export const WORLD_R = 4300;

// The runway: a north–south strip on the valley floor, south of the lake.
export const RUNWAY = { x: -60, z0: -980, z1: -180, halfWidth: 26, y: 14 };

// Named peaks ring the valley; each is a smooth gaussian cone.
const PEAKS = [
  [-2100, 1500, 980, 1050], [-2500, -200, 1120, 1200], [-1900, -1700, 900, 1000],
  [2200, 1700, 1040, 1100], [2600, 100, 1180, 1250], [2000, -1800, 940, 1050],
  [-900, 2900, 1080, 1150], [700, 3100, 1240, 1300], [1900, 2700, 980, 1000],
  [-700, -2900, 1020, 1100], [900, -3000, 1160, 1200], [-2300, 2900, 900, 950],
  [2900, -1500, 1020, 1100], [-2900, 900, 960, 1000],
];

// The lake: an ellipse east of the valley centre, fed by the river.
const LAKE = { x: 780, z: 1250, rx: 620, rz: 460 };

// The river meanders down the valley floor from the lake to the south.
export function riverX(z) {
  return 260 * Math.sin(z * 0.0011 + 0.7) + 120 * Math.sin(z * 0.0027);
}

function smoothstep(a, b, t) {
  const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
}

// Gentle rolling noise from layered sines — no tables, no randomness,
// so every visit finds the same valley.
function rolling(x, z) {
  return (
    26 * Math.sin(x * 0.0016 + z * 0.0009) +
    18 * Math.sin(x * 0.0034 - z * 0.0021 + 1.7) +
    9 * Math.sin(x * 0.008 + z * 0.006 + 4.1) +
    5 * Math.sin(x * 0.021 - z * 0.017)
  );
}

export function groundHeight(x, z) {
  // Valley floor with rolling meadows.
  let h = 34 + rolling(x, z);

  // Walls rise away from the valley axis.
  const ax = Math.abs(x);
  h += 400 * Math.pow(smoothstep(1600, 3700, ax), 1.7);
  h += 340 * Math.pow(smoothstep(2800, 4500, Math.abs(z)), 1.7);

  // The named peaks.
  for (const [px, pz, height, radius] of PEAKS) {
    const dx = x - px, dz = z - pz;
    const d2 = (dx * dx + dz * dz) / (radius * radius);
    if (d2 < 4) h += height * 0.44 * Math.exp(-d2 * 1.35);
  }

  // Carve the river channel, easing the banks down first so the
  // river sits in a green vale rather than a gorge.
  const rd = Math.abs(x - riverX(z));
  const bankEase = smoothstep(420, 90, rd);
  h = h * (1 - bankEase * 0.8) + Math.min(h, 24) * bankEase * 0.8;
  const riverCut = smoothstep(150, 26, rd);
  h = h * (1 - riverCut) + 2 * riverCut;

  // Scoop the lake basin below water level.
  const lx = (x - LAKE.x) / LAKE.rx, lz = (z - LAKE.z) / LAKE.rz;
  const lakeD = lx * lx + lz * lz;
  const shoreEase = smoothstep(2.6, 1.05, lakeD);
  h = h * (1 - shoreEase * 0.85) + Math.min(h, 22) * shoreEase * 0.85;
  const lakeCut = smoothstep(1.3, 0.7, lakeD);
  h = h * (1 - lakeCut) + -6 * lakeCut;

  // Flatten the airfield apron around the runway.
  const fx = smoothstep(300, 90, Math.abs(x - RUNWAY.x));
  const fz = smoothstep(320, 120, Math.abs(z - (RUNWAY.z0 + RUNWAY.z1) / 2) - 330);
  const flat = fx * fz;
  h = h * (1 - flat) + RUNWAY.y * flat;

  // Flatten the village green west of the lake.
  const vx = (x + 520) / 330, vz = (z - 620) / 300;
  const villageCut = smoothstep(1.5, 0.6, vx * vx + vz * vz);
  h = h * (1 - villageCut) + 30 * villageCut;

  return h;
}

export function onRunway(x, z) {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.halfWidth + 6 &&
    z >= RUNWAY.z0 - 10 && z <= RUNWAY.z1 + 10;
}

// Colour of a ground quad from its height, slope and a stable hash so
// neighbouring fields differ a little. `pal` is the mission palette.
export function groundColour(h, slope, hash, pal) {
  if (h < WATER_Y) return pal.water;
  // Jitter the height bands so slopes do not stripe like a contour map.
  h += (hash - 0.5) * 44;
  if (h < WATER_Y + 4) return pal.shore;
  if (h > 720) return pal.snow;
  if (h > 620) return slope > 0.55 ? pal.rockDark : pal.rock;
  if (h > 470) return slope > 0.9 ? pal.rock : pal.forestDark;
  if (h > 300) return slope > 1.6 ? pal.rock : pal.forestDark;
  if (slope > 1.7) return pal.rock;
  if (h > 130) return hash < 0.5 ? pal.forest : pal.forestDark;
  // Meadow patchwork on the valley floor.
  if (hash < 0.34) return pal.meadow;
  if (hash < 0.62) return pal.field;
  if (hash < 0.85) return pal.meadowDark;
  return pal.forest;
}

// Small stable hash of a grid cell, 0..1.
export function cellHash(ix, iz) {
  let n = (ix * 374761393 + iz * 668265263) | 0;
  n = (n ^ (n >> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}
