// world.js — what lives in Larkspur Valley: the three courier sorties,
// their rings and parcels, and the scenery (pines, village, lighthouse,
// windmill, clouds) placed once from the heightfield.

import { groundHeight, cellHash, riverX } from './terrain.js';

// One palette per sortie: dawn, dusk lanterns, storm ridge.
export const PALETTES = [
  {
    skyTop: '#4f83b8', skyMid: '#9fc3dd', skyLow: '#f6d9a8', sun: '#fff3cf',
    haze: '#cfe0e8', water: '#3e7fa8', shore: '#d9c493', snow: '#f4f7f9',
    rock: '#7d7163', rockDark: '#5f554b', forest: '#3f6b3a', forestDark: '#2f5530',
    meadow: '#7fae4e', meadowDark: '#679243', field: '#c2a95c', cloud: 'rgba(255,252,246,',
    ring: '#ffb43a', ringNext: '#ff7a2f',
  },
  {
    skyTop: '#2e3a63', skyMid: '#7a5f8e', skyLow: '#f2a56b', sun: '#ffd9a0',
    haze: '#a58bb0', water: '#37557e', shore: '#b99a76', snow: '#e8e4ee',
    rock: '#6f6470', rockDark: '#554c58', forest: '#2c4a34', forestDark: '#213a2a',
    meadow: '#55763f', meadowDark: '#456234', field: '#9a7f4c', cloud: 'rgba(246,220,214,',
    ring: '#ffd23a', ringNext: '#ff8a3a',
  },
  {
    skyTop: '#3d5566', skyMid: '#6d8a96', skyLow: '#c3cfc9', sun: '#eef2e4',
    haze: '#9db3b4', water: '#33606e', shore: '#a8a184', snow: '#eef3f4',
    rock: '#6e6f6a', rockDark: '#52534f', forest: '#33503c', forestDark: '#27402f',
    meadow: '#5f7f4a', meadowDark: '#4c6a3e', field: '#8f8558', cloud: 'rgba(232,238,240,',
    ring: '#ffd23a', ringNext: '#ff7a2f',
  },
];

// Rings are [x, y, z]; parcels are golden mail bundles worth a bonus.
// Every sortie ends with a landing back on the home runway.
export const MISSIONS = [
  {
    name: { en: 'Sortie 1 · Dawn Post Run', zh: '第一趟 · 清晨送信' },
    desc: {
      en: 'Six rings down the valley and over the lake, then home for breakfast.',
      zh: '穿过山谷和湖面上的六个光环，再飞回来降落吃早饭。',
    },
    meta: { en: 'Calm air · generous fuel', zh: '风平浪静 · 油量充足' },
    palette: 0, wind: 0, fuel: 100,
    rings: [
      [-40, 150, 60], [180, 190, 520], [520, 230, 980],
      [900, 260, 1500], [260, 300, 1900], [-420, 260, 1300],
    ],
    parcels: [[60, 170, 300], [700, 245, 1240], [-80, 285, 1650]],
  },
  {
    name: { en: 'Sortie 2 · Lake Lanterns', zh: '第二趟 · 湖上灯火' },
    desc: {
      en: 'Eight low rings skim the river and the dusk lake. Mind the lighthouse.',
      zh: '八个低空光环贴着河面和黄昏的湖面，小心灯塔。',
    },
    meta: { en: 'Low flying · light breeze', zh: '低空飞行 · 微风' },
    palette: 1, wind: 3.5, fuel: 92,
    rings: [
      [120, 110, 180], [300, 95, 640], [640, 105, 1020], [980, 120, 1330],
      [760, 100, 1680], [330, 130, 1620], [-160, 150, 1180], [-430, 170, 640],
    ],
    parcels: [[450, 100, 830], [880, 110, 1520], [-300, 160, 900]],
  },
  {
    name: { en: 'Sortie 3 · Storm Ridge', zh: '第三趟 · 风暴山脊' },
    desc: {
      en: 'Eight high rings around the snowy peaks, in gusting crosswinds.',
      zh: '在阵风里绕着雪峰穿过八个高空光环。',
    },
    meta: { en: 'Gusts · tight fuel · high rings', zh: '阵风 · 油量紧张 · 高空光环' },
    palette: 2, wind: 9, fuel: 84,
    rings: [
      [-500, 420, 300], [-1150, 560, 950], [-700, 640, 1850], [250, 700, 2250],
      [1250, 620, 1850], [1500, 520, 800], [800, 430, 80], [-150, 360, -60],
    ],
    parcels: [[-900, 600, 1400], [750, 670, 2100], [1150, 470, 430]],
  },
];

// --- scenery, scattered once -------------------------------------------

function scatterTrees() {
  const trees = [];
  for (let ix = -34; ix <= 34; ix++) {
    for (let iz = -34; iz <= 34; iz++) {
      const h1 = cellHash(ix * 3 + 11, iz * 5 + 7);
      if (h1 < 0.42) continue;
      const x = ix * 118 + (cellHash(ix, iz) - 0.5) * 90;
      const z = iz * 118 + (cellHash(iz, ix + 40) - 0.5) * 90;
      const y = groundHeight(x, z);
      if (y < 16 || y > 330) continue;
      if (Math.abs(x - riverX(z)) < 70) continue;
      if (Math.abs(x + 60) < 190 && z > -1250 && z < 60) continue; // airfield
      const slope = Math.abs(groundHeight(x + 24, z) - y) / 24;
      if (slope > 0.85) continue;
      trees.push({ x, y, z, s: 0.75 + h1 * 0.8, tone: cellHash(ix + 90, iz) });
    }
  }
  return trees;
}

function villageHouses() {
  const houses = [];
  const rows = [
    [-640, 470], [-540, 430], [-440, 470], [-660, 600], [-545, 575],
    [-430, 610], [-620, 730], [-505, 715], [-395, 745], [-560, 845],
    [-450, 860], [-700, 830],
  ];
  rows.forEach(([x, z], i) => {
    houses.push({
      x, z, y: groundHeight(x, z),
      w: 34 + (i % 3) * 7, d: 28 + (i % 2) * 8, h: 17 + (i % 4) * 3,
      rot: (i % 5 - 2) * 0.16,
      wall: ['#e8dcc4', '#dfc9a8', '#e4d4b8', '#d8c2a0'][i % 4],
      roof: ['#a44a32', '#8c4a38', '#b05a36', '#7c4636'][i % 4],
    });
  });
  return houses;
}

function scatterClouds() {
  const clouds = [];
  for (let i = 0; i < 30; i++) {
    const a = cellHash(i, 7) * Math.PI * 2;
    const r = 500 + cellHash(i, 13) * 3200;
    clouds.push({
      x: Math.cos(a) * r, z: Math.sin(a) * r,
      y: 540 + cellHash(i, 21) * 320,
      s: 95 + cellHash(i, 31) * 165,
      drift: 1.5 + cellHash(i, 41) * 2.5,
    });
  }
  return clouds;
}

export const TREES = scatterTrees();
export const HOUSES = villageHouses();
export const CLOUDS = scatterClouds();

// Landmarks the pilot can navigate by.
export const LIGHTHOUSE = { x: 330, z: 1560 };
LIGHTHOUSE.y = groundHeight(LIGHTHOUSE.x, LIGHTHOUSE.z);
export const WINDMILL = { x: -760, z: 260 };
WINDMILL.y = groundHeight(WINDMILL.x, WINDMILL.z);
export const BRIDGE = { z: 330 };
BRIDGE.x = riverX(BRIDGE.z);
BRIDGE.y = Math.max(
  groundHeight(BRIDGE.x - 150, BRIDGE.z),
  groundHeight(BRIDGE.x + 150, BRIDGE.z),
) + 7;
