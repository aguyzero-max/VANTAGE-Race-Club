import * as THREE from 'three';
import { buildTrackGeometry, TrackLocator } from '../systems/TrackGeometry.js';
import { seededRandom, wrapIndex, smoothstep, hashString, clamp } from '../systems/utils.js';
import {
  addBox, addBillboard, canvasTexture, makeAsphaltTexture, makeCheckerTexture, clearOfTrack, scatterSpots
} from './EnvironmentKit.js';
import { THEME_BUILDERS } from './themes.js';
import { cityWaveDip, cityPumpDip, cityJoltLift } from '../systems/RallyShow.js';

// Music Rally city show: red tint targets for building lights and the night environment.
const RED_LIGHT = new THREE.Color(0xff1628);
const _cityColor = new THREE.Color();
const RED_ENV = {
  skyTop: new THREE.Color(0x14020a), skyHorizon: new THREE.Color(0x9a0e1c), skyBottom: new THREE.Color(0x0f0105),
  fog: new THREE.Color(0x36050b), hemiSky: new THREE.Color(0xff4d5c), hemiGround: new THREE.Color(0x1c0407),
  dir: new THREE.Color(0xff6a6a), line: new THREE.Color(0xff3040)
};

export const TRACK_THEMES = {
  metropolis: {
    skyTop: 0x02030b, skyHorizon: 0x14275e, skyBottom: 0x010205,
    fogColor: 0x060a18, fogNear: 75, fogFar: 560,
    hemiSky: 0x7b9dff, hemiGround: 0x05050a, hemiIntensity: 1.05,
    dirColor: 0xc0d7ff, dirIntensity: 2.35, accent: 0x39c6ff,
    roadTint: 0xd4dfee, roadMetalness: 0.64, roadRoughness: 0.27,
    shoulder: 0x121924, curbA: 0xe8eef6, curbB: 0xff2d52, line: 0x65e2ff,
    terrain: 0x080b13, terrainHalf: 28, slopeWidth: 22, ground: 0x05070d, groundY: -2.6,
    pillar: 0x0a0e17, railColor: 0x8fa3bc, railRoughness: 0.26,
    tunnel: 0x0c1423, tunnelLight: 0x9fdcff, stars: true,
    sun: { color: 0xc8ddff, offset: [170, 175, -430], size: 24 }, bloom: 0.62
  },
  coastline: {
    skyTop: 0x171b4c, skyHorizon: 0xff7d5a, skyBottom: 0x2b1d2a,
    fogColor: 0xf08d70, fogNear: 130, fogFar: 780,
    hemiSky: 0xffc49a, hemiGround: 0x35201c, hemiIntensity: 1.25,
    dirColor: 0xffd2a4, dirIntensity: 3.1, accent: 0xffa25a,
    roadTint: 0xe3e5ea, roadMetalness: 0.58, roadRoughness: 0.26,
    shoulder: 0x3a3330, curbA: 0xf0ece6, curbB: 0xff773e, line: 0xffd9a8,
    terrain: 0x5c5343, terrainHalf: 44, slopeWidth: 18, ground: 0x6a5a44, groundY: -4.9,
    pillar: 0x8a7c6b, railColor: 0xc4c9d0, railRoughness: 0.3,
    tunnel: 0x4e3c34, tunnelLight: 0xffc27d, stars: true,
    sun: { color: 0xffc06e, offset: [-190, 56, -470], size: 40 }, bloom: 0.5
  },
  industrial: {
    skyTop: 0x0b111a, skyHorizon: 0xb8683e, skyBottom: 0x1d1a1b,
    fogColor: 0x3a4048, fogNear: 80, fogFar: 560,
    hemiSky: 0x9fb6cc, hemiGround: 0x231c17, hemiIntensity: 1.12,
    dirColor: 0xffb77d, dirIntensity: 2.55, accent: 0xffa04a,
    roadTint: 0xd4d7db, roadMetalness: 0.46, roadRoughness: 0.44,
    shoulder: 0x2b3037, curbA: 0xe4e1da, curbB: 0xff7b2a, line: 0xffb45c,
    terrain: 0x33373a, terrainHalf: 30, slopeWidth: 20, ground: 0x2b2e31, groundY: -1.6,
    pillar: 0x24282d, railColor: 0x7f8994, railRoughness: 0.38,
    tunnel: 0x2a2d31, tunnelLight: 0xffb862, stars: false,
    sun: { color: 0xff9b58, offset: [-250, 48, -440], size: 34 }, bloom: 0.5
  },
  mountain: {
    skyTop: 0x15345c, skyHorizon: 0xf2c8a2, skyBottom: 0x40546b,
    fogColor: 0xb8c5ce, fogNear: 95, fogFar: 720,
    hemiSky: 0xffe0c4, hemiGround: 0x1d2824, hemiIntensity: 1.25,
    dirColor: 0xffd8b2, dirIntensity: 3.0, accent: 0xffd08a,
    roadTint: 0xcfd2d6, roadMetalness: 0.4, roadRoughness: 0.5,
    shoulder: 0x403d38, curbA: 0xebe7df, curbB: 0xd24c3c, line: 0xfff0d8,
    terrain: 0x314538, terrainHalf: 52, slopeWidth: 20, ground: 0x24352d, groundY: -3.0,
    pillar: 0x4a4f52, railColor: 0xaeb8c2, railRoughness: 0.36,
    tunnel: 0x393b3d, tunnelLight: 0xffc27a, stars: false,
    sun: { color: 0xffd3a0, offset: [270, 96, -430], size: 29 }, bloom: 0.45
  },
  future: {
    skyTop: 0x020e18, skyHorizon: 0x15506c, skyBottom: 0x020609,
    fogColor: 0x071b26, fogNear: 100, fogFar: 700,
    hemiSky: 0x9fdfff, hemiGround: 0x04090d, hemiIntensity: 1.2,
    dirColor: 0xdaf4ff, dirIntensity: 2.9, accent: 0x45e8ff,
    roadTint: 0xdce6f0, roadMetalness: 0.72, roadRoughness: 0.22,
    shoulder: 0x101a24, curbA: 0xeaf4f8, curbB: 0x38cfff, line: 0x5ceaff,
    terrain: 0x0b1820, terrainHalf: 32, slopeWidth: 22, ground: 0x071116, groundY: -1.3,
    pillar: 0x0d161f, railColor: 0xc2d4e2, railRoughness: 0.22,
    tunnel: 0x14222c, tunnelLight: 0x9ff0ff, stars: true,
    sun: null, bloom: 0.68
  },
  // Fraud Layer (alternate track exclusive to The Shattering Circle): warm decaying hotel ring,
  // cold office / supermarket pocket rings. Main lights are re-tinted live by the Fraud controller.
  fraud: {
    skyTop: 0x030203, skyHorizon: 0x1c0c0c, skyBottom: 0x030202,
    fogColor: 0x150b0b, fogNear: 60, fogFar: 430,
    hemiSky: 0xffb78a, hemiGround: 0x1a0d0a, hemiIntensity: 0.95,
    dirColor: 0xffc890, dirIntensity: 1.35, accent: 0xd0313f,
    roadTint: 0xa8404a, roadMetalness: 0.1, roadRoughness: 0.88,
    shoulder: 0x5c0f17, curbA: 0xe0b45a, curbB: 0x6a1019, line: 0xe6bf68,
    terrain: 0x120a09, terrainHalf: 30, slopeWidth: 16, ground: 0x060404, groundY: -14,
    pillar: 0x1c1210, railColor: 0xb08a48, railRoughness: 0.35,
    tunnel: 0x1a0f0e, tunnelLight: 0xffc47a, stars: false,
    sun: null, bloom: 0.42
  }
};

function buildRibbon(geo, offA, offB, yA, yB, material, uvScale = 9) {
  const N = geo.N, samples = geo.samples;
  const positions = [], uvs = [], indices = [];
  const stepLen = geo.length / N;
  for (let i = 0; i <= N; i++) {
    const s = samples[i % N];
    const a = typeof offA === 'function' ? offA(s, i) : offA;
    const b = typeof offB === 'function' ? offB(s, i) : offB;
    const ya = typeof yA === 'function' ? yA(s, i) : yA;
    const yb = typeof yB === 'function' ? yB(s, i) : yB;
    positions.push(s.pos.x + s.right.x * a, s.pos.y + ya, s.pos.z + s.right.z * a);
    positions.push(s.pos.x + s.right.x * b, s.pos.y + yb, s.pos.z + s.right.z * b);
    const v = (i * stepLen) / uvScale;
    uvs.push(0, v, 1, v);
    if (i < N) {
      const k = i * 2;
      indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  return mesh;
}

/** Ribbon between two absolute offsets whose outer edge drops to an absolute world y. */
function buildSlopeRibbon(geo, innerOff, outerOff, innerDrop, outerAbsoluteY, material, uvScale = 20) {
  const N = geo.N, samples = geo.samples;
  const positions = [], uvs = [], indices = [];
  const stepLen = geo.length / N;
  for (const side of [-1, 1]) {
    const start = positions.length / 3;
    for (let i = 0; i <= N; i++) {
      const s = samples[i % N];
      const a = s.pos.x + s.right.x * side * innerOff;
      const b = s.pos.x + s.right.x * side * outerOff;
      positions.push(a, s.pos.y + innerDrop, s.pos.z + s.right.z * side * innerOff);
      positions.push(b, outerAbsoluteY, s.pos.z + s.right.z * side * outerOff);
      const v = (i * stepLen) / uvScale;
      uvs.push(0, v, 1, v);
      if (i < N) {
        const k = start + i * 2;
        indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  material.side = THREE.DoubleSide;
  return mesh;
}

function buildCurb(geo, side, innerOff, width, yAdd, colors) {
  const N = geo.N, samples = geo.samples;
  const positions = [], cols = [], indices = [];
  const cA = new THREE.Color(colors[0]), cB = new THREE.Color(colors[1]);
  const block = 5;
  for (let i = 0; i <= N; i++) {
    const s = samples[i % N];
    const a = side * innerOff, b = side * (innerOff + width);
    positions.push(s.pos.x + s.right.x * a, s.pos.y + yAdd, s.pos.z + s.right.z * a);
    positions.push(s.pos.x + s.right.x * b, s.pos.y + yAdd + 0.035, s.pos.z + s.right.z * b);
    const c = Math.floor(i / block) % 2 === 0 ? cA : cB;
    cols.push(c.r, c.g, c.b, c.r, c.g, c.b);
    if (i < N) {
      const k = i * 2;
      indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.2, emissive: colors[1], emissiveIntensity: 0.05 });
  return new THREE.Mesh(g, mat);
}

/** Vertical guardrail ribbon at a fixed lateral offset. */
function buildWallRibbon(geo, offset, yLow, yHigh, material) {
  const N = geo.N, samples = geo.samples;
  const positions = [], indices = [];
  for (let i = 0; i <= N; i++) {
    const s = samples[i % N];
    const x = s.pos.x + s.right.x * offset, z = s.pos.z + s.right.z * offset;
    positions.push(x, s.pos.y + yLow, z, x, s.pos.y + yHigh, z);
    if (i < N) {
      const k = i * 2;
      indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

function makeStartTexture(themeColor) {
  return canvasTexture(1024, 192, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(4,8,13,.92)'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = themeColor; ctx.lineWidth = 5; ctx.globalAlpha = 0.8; ctx.strokeRect(10, 10, w - 20, h - 20); ctx.globalAlpha = 1;
    ctx.fillStyle = themeColor; ctx.fillRect(28, 28, 76, 7); ctx.fillRect(w - 104, 28, 76, 7);
    ctx.fillStyle = '#f4f8fc'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = '900 100px "Arial Narrow", Arial, sans-serif';
    ctx.fillText('VANTAGE', w / 2, 116);
    ctx.font = '700 28px Arial, sans-serif'; ctx.fillStyle = themeColor;
    ctx.fillText('RACE CLUB  //  START  //  TIMING LIVE', w / 2, 160);
  });
}

function makeCheckpointTexture(number, accent) {
  return canvasTexture(512, 160, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(4,8,13,.9)'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = accent; ctx.lineWidth = 4; ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = accent; ctx.fillRect(18, 20, 48, 6);
    ctx.fillStyle = '#f4f8fc'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.font = '700 30px Arial, sans-serif';
    ctx.fillText('CHECKPOINT', 20, 66);
    ctx.font = '900 92px "Arial Narrow", Arial, sans-serif';
    ctx.fillText(String(number).padStart(2, '0'), 18, 136);
    ctx.textAlign = 'right'; ctx.font = '700 24px Arial, sans-serif'; ctx.fillStyle = accent;
    ctx.fillText('SECTOR', w - 20, 100);
    ctx.fillText('SPLIT', w - 20, 128);
  });
}

function buildStartGate(geo, theme, track, group) {
  const samples = geo.samples;
  const s = samples[0];
  const half = geo.width / 2;
  const gate = new THREE.Group();
  gate.position.copy(s.pos);
  gate.rotation.y = s.heading;
  gate.name = 'start_gate';
  const steel = new THREE.MeshStandardMaterial({ color: 0x151c26, metalness: 0.86, roughness: 0.28 });
  const accentHex = theme.accent;
  const lightMat = new THREE.MeshBasicMaterial({ color: accentHex, toneMapped: false });
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const postH = 8.4;
  const span = half * 2 + 5.2;
  for (const sx of [-1, 1]) {
    addBox(gate, 0.8, postH, 0.8, steel, sx * (half + 2.0), postH / 2, 0);
    addBox(gate, 0.16, postH - 2.2, 0.1, lightMat, sx * (half + 2.0) - sx * 0.45, postH / 2, -0.43);
    addBox(gate, 0.16, postH - 2.2, 0.1, lightMat, sx * (half + 2.0) - sx * 0.45, postH / 2, 0.43);
    addBox(gate, 1.3, 0.35, 1.3, steel, sx * (half + 2.0), 0.18, 0);
  }
  addBox(gate, span, 0.85, 0.9, steel, 0, postH + 0.2, 0);
  addBox(gate, span - 1.0, 0.12, 0.1, lightMat, 0, postH - 0.28, -0.47);
  addBox(gate, span - 1.0, 0.12, 0.1, lightMat, 0, postH - 0.28, 0.47);
  addBox(gate, span - 1.0, 0.12, 0.1, beamMat, 0, postH + 0.66, -0.47);
  addBox(gate, span - 1.0, 0.12, 0.1, beamMat, 0, postH + 0.66, 0.47);
  const tex = makeStartTexture('#' + new THREE.Color(accentHex).getHexString());
  const signMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false });
  const signGeo = new THREE.PlaneGeometry(8.6, 1.62);
  const front = new THREE.Mesh(signGeo, signMat);
  front.position.set(0, postH + 0.22, -0.475); front.rotation.y = Math.PI;
  const back = new THREE.Mesh(signGeo, signMat);
  back.position.set(0, postH + 0.22, 0.475);
  gate.add(front, back);
  // Hanging timing lights.
  for (let i = -4; i <= 4; i++) {
    addBox(gate, 0.18, 0.28, 0.18, i % 2 === 0 ? lightMat : beamMat, i * 1.15, postH - 0.72, -0.52);
  }
  group.add(gate);
  return gate;
}

function buildCheckpoint(geo, theme, fraction, number, group) {
  const s = geo.samples[wrapIndex(Math.round(fraction * geo.N), geo.N)];
  const half = geo.width / 2;
  const g = new THREE.Group();
  g.position.copy(s.pos);
  g.rotation.y = s.heading;
  g.name = `checkpoint_${number}`;
  const steel = new THREE.MeshStandardMaterial({ color: 0x121924, metalness: 0.85, roughness: 0.3 });
  const accentHex = theme.accent;
  const archMat = new THREE.MeshStandardMaterial({
    color: 0x0a1520, emissive: accentHex, emissiveIntensity: 1.1, metalness: 0.5, roughness: 0.3, toneMapped: false
  });
  const span = half * 2 + 4.2;
  for (const sx of [-1, 1]) {
    addBox(g, 0.48, 6.8, 0.5, steel, sx * (half + 1.95), 3.4, 0);
    addBox(g, 0.15, 5.9, 0.08, archMat, sx * (half + 1.95), 3.45, 0.29);
    addBox(g, 0.15, 5.9, 0.08, archMat, sx * (half + 1.95), 3.45, -0.29);
    addBox(g, 0.9, 0.26, 0.9, steel, sx * (half + 1.95), 0.13, 0);
  }
  addBox(g, span, 0.68, 0.74, steel, 0, 6.85, 0);
  addBox(g, span - 0.7, 0.12, 0.08, archMat, 0, 7.27, 0.39);
  addBox(g, span - 0.7, 0.12, 0.08, archMat, 0, 7.27, -0.39);
  // Chevron marker lights.
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      addBox(g, 0.26, 0.09, 0.07, archMat, sx * (1.2 + k * 0.55), 6.85 + k * 0.1, -0.41, 0, sx * -0.55, 0);
    }
  }
  const tex = makeCheckpointTexture(number, '#' + new THREE.Color(accentHex).getHexString());
  const signMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 1.03), signMat);
  sign.position.set(0, 6.83, -0.4); sign.rotation.y = Math.PI;
  g.add(sign);
  group.add(g);
  return { fraction, number, group: g, material: archMat, sign, sample: s };
}

function buildTunnel(geo, theme, startF, endF, group, pulses) {
  const N = geo.N, samples = geo.samples;
  const half = geo.width / 2 + 2.55;
  const height = 7.9;
  const i0 = Math.round(startF * N);
  let rows = Math.round((endF - startF) * N);
  if (rows < 4) rows = 4;
  const A = 8;
  const positions = [], uvs = [], indices = [];
  const len = (rows + 1) * (A + 1);
  for (let r = 0; r <= rows; r++) {
    const s = samples[wrapIndex(i0 + r, N)];
    for (let k = 0; k <= A; k++) {
      const theta = Math.PI - (k / A) * Math.PI;
      const lat = Math.cos(theta) * half;
      const h = Math.pow(Math.max(0, Math.sin(theta)), 0.72) * height;
      positions.push(s.pos.x + s.right.x * lat, s.pos.y + h, s.pos.z + s.right.z * lat);
      uvs.push(k / A * 2, r * 0.6);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < A; k++) {
      const a = r * (A + 1) + k, b = a + 1, c = a + (A + 1), d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  tg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  tg.setIndex(indices);
  tg.computeVertexNormals();
  const tunnelMat = new THREE.MeshStandardMaterial({ color: theme.tunnel, roughness: 0.82, metalness: 0.16, side: THREE.DoubleSide, envMapIntensity: 0.6 });
  const tunnel = new THREE.Mesh(tg, tunnelMat);
  group.add(tunnel);

  // Portal rings at both ends.
  const accentHex = theme.accent;
  const rings = [];
  for (const idx of [i0, i0 + rows]) {
    const s = samples[wrapIndex(idx, N)];
    const pts = [];
    for (let k = 0; k <= A * 2; k++) {
      const theta = Math.PI - (k / (A * 2)) * Math.PI;
      const lat = Math.cos(theta) * (half + 0.3);
      const h = Math.pow(Math.max(0, Math.sin(theta)), 0.72) * (height + 0.25);
      pts.push(new THREE.Vector3(s.pos.x + s.right.x * lat, s.pos.y + h, s.pos.z + s.right.z * lat));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const ringMat = new THREE.MeshBasicMaterial({ color: accentHex, transparent: true, opacity: 0.8, toneMapped: false });
    const ring = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.15, 6, false), ringMat);
    group.add(ring);
    pulses.push({ mat: ringMat, kind: 'opacity', base: 0.75, gain: 0.25, gainScale: 0.6 });
    rings.push(ring);
  }

  // Ceiling light strips.
  const lightMat = new THREE.MeshBasicMaterial({ color: theme.tunnelLight, toneMapped: false });
  for (let r = 2; r < rows - 1; r += 6) {
    const s = samples[wrapIndex(i0 + r, N)];
    const strip = addBox(group, geo.width * 0.46, 0.07, 0.3, lightMat, s.pos.x, s.pos.y + height - 0.3, s.pos.z);
    strip.rotation.y = s.heading;
  }
  // Two practical lights inside each tunnel keep the car readable.
  for (const frac of [0.3, 0.72]) {
    const s = samples[wrapIndex(i0 + Math.round(rows * frac), N)];
    const light = new THREE.PointLight(new THREE.Color(theme.tunnelLight), 130, 62, 2);
    light.position.set(s.pos.x, s.pos.y + 4.8, s.pos.z);
    group.add(light);
  }
  return { startF, endF, rows, i0 };
}

/**
 * Build a complete theme world for a track.
 * @param {object} trackDef from data/tracks.js
 * @param {{preview?:boolean, quality?:'low'|'medium'|'high'}} options
 */
export function buildTrackWorld(trackDef, options = {}) {
  const preview = !!options.preview;
  const quality = options.quality || 'high';
  const themeId = trackDef.theme;
  const theme = TRACK_THEMES[themeId] || TRACK_THEMES.metropolis;
  const geo = buildTrackGeometry(trackDef, preview ? 380 : 520);
  const N = geo.N, samples = geo.samples, width = geo.width, half = width / 2;
  const rand = seededRandom(hashString(trackDef.id + '::scenery'));
  const group = new THREE.Group();
  group.name = `track_world_${trackDef.id}`;

  // Average track position keeps the skyline / ocean centred around the course.
  const center = new THREE.Vector3();
  for (const s of samples) center.add(s.pos);
  center.multiplyScalar(1 / N);

  // --- Sky, fog, sun and lights -------------------------------------------------------------
  const uniforms = {
    top: { value: new THREE.Color(theme.skyTop) },
    horizon: { value: new THREE.Color(theme.skyHorizon) },
    bottom: { value: new THREE.Color(theme.skyBottom) }
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; varying vec3 vDir;
      void main(){ float h = normalize(vDir).y; vec3 col = mix(horizon, top, smoothstep(-0.02, 0.62, h)); col = mix(col, bottom, smoothstep(0.0, -0.38, h)); gl_FragColor = vec4(col, 1.0); }`
  });
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), skyMat);
  skyMesh.renderOrder = -20;
  skyMesh.frustumCulled = false;
  group.add(skyMesh);

  const fog = new THREE.Fog(theme.fogColor, theme.fogNear * (preview ? 1.3 : 1), theme.fogFar * (preview ? 1.2 : 1));

  if (theme.stars) {
    const starCount = 520;
    const pos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const a = rand() * Math.PI * 2;
      const elev = 0.08 + rand() * 1.25;
      const r = 760;
      pos[i * 3] = Math.cos(a) * Math.cos(elev) * r;
      pos[i * 3 + 1] = Math.sin(elev) * r;
      pos[i * 3 + 2] = Math.sin(a) * Math.cos(elev) * r;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const stars = new THREE.Points(sg, new THREE.PointsMaterial({
      color: themeId === 'coastline' ? 0xffe6cf : 0xcfe2ff, size: themeId === 'coastline' ? 1.5 : 2.2,
      sizeAttenuation: true, transparent: true, opacity: themeId === 'coastline' ? 0.4 : 0.8, depthWrite: false, fog: false, toneMapped: false
    }));
    stars.renderOrder = -15;
    group.add(stars);
  }

  if (theme.sun) {
    const sunMat = new THREE.MeshBasicMaterial({ color: theme.sun.color, fog: false, toneMapped: false });
    const sun = new THREE.Mesh(new THREE.SphereGeometry(theme.sun.size, 24, 16), sunMat);
    sun.position.set(center.x + theme.sun.offset[0], theme.sun.offset[1], center.z + theme.sun.offset[2]);
    group.add(sun);
    // Soft halo around the sun / moon.
    const haloMat = new THREE.MeshBasicMaterial({ color: theme.sun.color, transparent: true, opacity: 0.11, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
    const halo = new THREE.Mesh(new THREE.SphereGeometry(theme.sun.size * 2.15, 20, 12), haloMat);
    halo.position.copy(sun.position);
    group.add(halo);
  }

  const hemi = new THREE.HemisphereLight(theme.hemiSky, theme.hemiGround, theme.hemiIntensity);
  group.add(hemi);
  const keyLight = new THREE.DirectionalLight(theme.dirColor, theme.dirIntensity);
  keyLight.position.set(24, 34, 16);
  keyLight.castShadow = options.shadows !== false && quality !== 'low';
  if (keyLight.castShadow) {
    keyLight.shadow.mapSize.set(quality === 'high' ? 1024 : 512, quality === 'high' ? 1024 : 512);
    keyLight.shadow.camera.left = -20; keyLight.shadow.camera.right = 20;
    keyLight.shadow.camera.top = 20; keyLight.shadow.camera.bottom = -20;
    keyLight.shadow.camera.near = 1; keyLight.shadow.camera.far = 110;
    keyLight.shadow.bias = -0.0006; keyLight.shadow.normalBias = 0.035;
  }
  const keyTarget = new THREE.Object3D();
  keyTarget.position.set(0, 0, 0);
  group.add(keyLight, keyTarget);
  keyLight.target = keyTarget;

  // --- Ground, terrain terraces and supports -------------------------------------------------
  const terrainMat = new THREE.MeshStandardMaterial({ color: theme.terrain, metalness: 0.12, roughness: 0.92 });
  const terrainHalf = half + theme.terrainHalf;
  const terrain = buildRibbon(geo, -terrainHalf, terrainHalf, -0.32, -0.32, terrainMat, 26);
  terrain.receiveShadow = false;
  group.add(terrain);
  group.add(buildSlopeRibbon(geo, terrainHalf, terrainHalf + theme.slopeWidth, -0.32, theme.groundY - 0.03, terrainMat));

  if (themeId !== 'coastline') {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(2600, 2600),
      new THREE.MeshStandardMaterial({ color: theme.ground, metalness: themeId === 'future' ? 0.55 : 0.18, roughness: themeId === 'future' ? 0.5 : 0.9 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(center.x, theme.groundY, center.z);
    ground.receiveShadow = true;
    group.add(ground);
  }

  // Support columns under elevated sections.
  const pillarMat = new THREE.MeshStandardMaterial({ color: theme.pillar, metalness: 0.35, roughness: 0.62 });
  const pillarData = [];
  for (let i = 0; i < N; i += 22) {
    const s = samples[i];
    for (const side of [-1, 1]) {
      const top = s.pos.y - 0.32;
      const h = top - theme.groundY;
      if (h < 1.2) continue;
      const off = side * width * 0.26;
      pillarData.push({ x: s.pos.x + s.right.x * off, z: s.pos.z + s.right.z * off, y: theme.groundY + h / 2, h, yaw: s.heading });
    }
  }
  if (pillarData.length) {
    const pillars = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), pillarMat, pillarData.length);
    const dummy = new THREE.Object3D();
    pillarData.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z); dummy.rotation.set(0, p.yaw, 0); dummy.scale.set(1.5, p.h, 1.5); dummy.updateMatrix();
      pillars.setMatrixAt(i, dummy.matrix);
    });
    pillars.instanceMatrix.needsUpdate = true; pillars.frustumCulled = false;
    group.add(pillars);
  }

  // --- Road surface, shoulders, curbs, lines, barriers ---------------------------------------
  const asphalt = makeAsphaltTexture(hashString(trackDef.id) % 1000 + 1);
  const roadMat = new THREE.MeshStandardMaterial({
    map: asphalt, color: theme.roadTint, metalness: theme.roadMetalness, roughness: theme.roadRoughness, envMapIntensity: 1.25
  });
  const road = buildRibbon(geo, -half, half, 0.02, 0.02, roadMat, 11);
  road.receiveShadow = true;
  road.name = 'road_surface';
  group.add(road);

  const shoulderMat = new THREE.MeshStandardMaterial({ color: theme.shoulder, roughness: 0.82, metalness: 0.18 });
  group.add(buildRibbon(geo, -half - 1.3, -half, 0.014, 0.014, shoulderMat, 10));
  group.add(buildRibbon(geo, half, half + 1.3, 0.014, 0.014, shoulderMat, 10));

  group.add(buildCurb(geo, -1, half, 0.95, 0.032, [theme.curbA, theme.curbB]));
  group.add(buildCurb(geo, 1, half, 0.95, 0.032, [theme.curbA, theme.curbB]));

  const lineMat = new THREE.MeshBasicMaterial({ color: theme.line, transparent: true, opacity: 0.86, toneMapped: false });
  for (const side of [-1, 1]) {
    const off = side * (half - 0.44);
    group.add(buildRibbon(geo, off - 0.075, off + 0.075, 0.045, 0.045, lineMat, 10));
  }

  // Guardrail beams + posts.
  const railMat = new THREE.MeshStandardMaterial({ color: theme.railColor, metalness: 0.86, roughness: theme.railRoughness, envMapIntensity: 1.2, side: THREE.DoubleSide });
  for (const side of [-1, 1]) {
    const off = side * (half + 1.42);
    group.add(buildWallRibbon(geo, off, 0.52, 0.96, railMat));
    group.add(buildWallRibbon(geo, off, 0.18, 0.27, railMat));
  }
  const postCount = Math.ceil(N / 5) * 2;
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 1.0, 0.14), new THREE.MeshStandardMaterial({ color: theme.pillar, metalness: 0.7, roughness: 0.35 }), postCount);
  {
    const dummy = new THREE.Object3D(); let pi = 0;
    for (let i = 0; i < N && pi < postCount; i += 5) {
      const s = samples[i];
      for (const side of [-1, 1]) {
        const off = side * (half + 1.5);
        dummy.position.set(s.pos.x + s.right.x * off, s.pos.y + 0.52, s.pos.z + s.right.z * off);
        dummy.rotation.set(0, s.heading, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        posts.setMatrixAt(pi++, dummy.matrix);
      }
    }
    posts.instanceMatrix.needsUpdate = true; posts.frustumCulled = false;
    group.add(posts);
  }

  // Start line, grid box and gantry.
  const checkerTex = makeCheckerTexture();
  const startGeo = new THREE.PlaneGeometry(width, 2.6);
  startGeo.rotateX(-Math.PI / 2);
  const startLine = new THREE.Mesh(startGeo, new THREE.MeshBasicMaterial({ map: checkerTex, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  const s0 = samples[0];
  startLine.position.set(s0.pos.x, s0.pos.y + 0.058, s0.pos.z);
  startLine.rotation.y = s0.heading;
  group.add(startLine);
  const startGate = buildStartGate(geo, theme, trackDef, group);

  // Grid slot markings just behind the start line.
  const gridMat = new THREE.MeshBasicMaterial({ color: 0xf2f6fa, transparent: true, opacity: 0.8, toneMapped: false });
  for (let g = 0; g < 3; g++) {
    const s = samples[wrapIndex(N - 4 - g * 5, N)];
    for (const side of [-1, 1]) {
      const slot = addBox(group, 0.12, 0.01, 1.6, gridMat, s.pos.x + s.right.x * side * width * 0.2, s.pos.y + 0.05, s.pos.z + s.right.z * side * width * 0.2);
      slot.rotation.y = s.heading;
    }
  }

  // Checkpoint arches.
  const checkpoints = (trackDef.checkpoints || [0.17, 0.35, 0.53, 0.71, 0.87]).map((f, i) =>
    buildCheckpoint(geo, theme, f, i + 1, group)
  );

  // --- Theme scenery --------------------------------------------------------------------------
  const pulseMats = [];
  const sectionMats = [];
  const updaters = [];
  const rotators = [];
  const avoid = [];
  // City registry, filled by theme builders with buildings (metropolis): movable towers,
  // window glow materials and neon strip lights driven by the Music Rally show.
  const city = { buildings: [], windowMats: [], lightMats: [], maxDist: 1, red: 0 };
  const ctx = {
    group, geo, samples, N, width, half, rand, theme: themeId, accent: theme.accent,
    groundY: theme.groundY, center,
    scatter: (count, minOff, maxOff, minR, opts = {}) => scatterSpots(geo, rand, count, minOff, maxOff, minR, { groundY: theme.groundY, ...opts }),
    addPulse: (mat, { kind = 'opacity', base = 0.8, gain = 0.25, gainScale = 1 } = {}) => { pulseMats.push({ mat, kind, base, gain, gainScale }); },
    addSection: (mat, hex) => { sectionMats.push({ mat, base: new THREE.Color(hex) }); },
    addUpdater: (fn) => { updaters.push(fn); },
    addBuilding: (obj, info) => {
      const dist = Math.hypot(info.x - center.x, info.z - center.z);
      city.buildings.push({ obj, height: info.height, baseY: info.baseY ?? theme.groundY, x: info.x, z: info.z, dist, dip: 0 });
      if (dist > city.maxDist) city.maxDist = dist;
    },
    addWindowLight: (mat, hex, intensity = 0.92) => { city.windowMats.push({ mat, baseColor: new THREE.Color(hex), baseIntensity: intensity }); },
    addCityLight: (mat, hex, { baseOpacity = 0.85 } = {}) => { city.lightMats.push({ mat, baseColor: new THREE.Color(hex), baseOpacity }); },
    env: { hemi, keyLight, keyTarget, fog, uniforms },
    preview,
    rotators, avoid
  };
  const builder = THEME_BUILDERS[themeId];
  const scene = builder ? builder(ctx) : null;

  // Tunnels.
  const tunnels = [];
  for (const [a, b] of trackDef.tunnels || []) {
    tunnels.push(buildTunnel(geo, theme, a, b, group, pulseMats));
  }

  // A soft additive pool under the start line helps the grid read from a distance.
  const startGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 1.6, 14),
    new THREE.MeshBasicMaterial({ color: theme.accent, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
  );
  startGlow.rotation.x = -Math.PI / 2; startGlow.rotation.z = s0.heading;
  startGlow.position.set(s0.pos.x, s0.pos.y + 0.065, s0.pos.z);
  group.add(startGlow);

  // Base colours for the red-city tint and the building-light show.
  const envBase = {
    skyTop: uniforms.top.value.clone(), skyHorizon: uniforms.horizon.value.clone(), skyBottom: uniforms.bottom.value.clone(),
    fog: fog.color.clone(), hemiSky: hemi.color.clone(), hemiGround: hemi.groundColor.clone(), dir: keyLight.color.clone(),
    line: lineMat.color.clone(), startGlow: startGlow.material.color.clone()
  };

  const locator = new TrackLocator(geo);
  const world = {
    group, geo, locator, track: trackDef, themeId, theme, center, skyMesh, fog, keyLight, keyTarget, hemi,
    startGate, checkpoints, tunnels, pulseMats, sectionMats, updaters, rotators, city, scene,
    activeCheckpoint: -1,
    preview,
    update(dt, t, beatState = null, activeCheckpoint = -1, show = null) {
      for (const fn of updaters) fn(dt, t, beatState);
      for (const r of rotators) r.obj.rotation[r.axis || 'y'] += dt * r.speed;
      const idle = 0.5 + 0.5 * Math.sin(t * 0.55);
      const beatPhase = beatState ? clamp(beatState.beatPhase, 0, 1) : 1;
      const beatPulse = beatState ? Math.pow(1 - beatPhase, 2.2) * (beatState.energy ?? 0.75) : 0;
      for (const item of pulseMats) {
        const p = item.base + idle * item.gain * 0.12 * item.gainScale + beatPulse * item.gain * item.gainScale;
        if (item.kind === 'dim') {
          const v = clamp(p, 0.25, 1.35);
          item.mat.color.setRGB(v, v, v);
        } else if (item.kind === 'emissive') {
          item.mat.emissiveIntensity = p;
        } else {
          item.mat.opacity = clamp(p, 0, 1);
        }
      }

      // ---- Music Rally show: section colour lights, red city, tower waves / pumps / jolts ----
      const accent = beatState?.accent || null;
      const targetRed = show && show.red ? clamp(show.red, 0, 1) : 0;
      // Red rolls in quickly and drains more slowly (for example on REPRISE).
      const redRate = targetRed > city.red ? 3.2 : 1.6;
      city.red += (targetRed - city.red) * (1 - Math.exp(-redRate * Math.max(0, dt)));
      const red = city.red;
      if (accent) _cityColor.set(accent); else _cityColor.set(theme.accent);
      if (red > 0.001) _cityColor.lerp(RED_LIGHT, red);
      const flash = show && show.flash ? show.flash * Math.pow(1 - beatPhase, 2.0) : 0;
      const followSection = !!accent || red > 0.001;
      for (const wl of city.windowMats) {
        if (followSection) {
          wl.mat.emissive.copy(_cityColor);
          wl.mat.emissiveIntensity = wl.baseIntensity * (1 + 0.22 * red + flash * 2.1);
        } else {
          wl.mat.emissive.copy(wl.baseColor);
          wl.mat.emissiveIntensity = wl.baseIntensity;
        }
      }
      for (const cl of city.lightMats) {
        if (followSection) {
          cl.mat.color.copy(_cityColor);
          cl.mat.opacity = clamp(cl.baseOpacity * (0.86 + idle * 0.14 + flash * 0.5), 0, 1);
        } else {
          cl.mat.color.copy(cl.baseColor);
          cl.mat.opacity = cl.baseOpacity;
        }
      }
      for (const s of sectionMats) {
        if (accent) s.mat.color.set(accent); else s.mat.color.copy(s.base);
        if (red > 0.001) s.mat.color.lerp(RED_LIGHT, red);
      }
      // Night sky, fog, scene lights and road lines turn red with the city.
      uniforms.top.value.copy(envBase.skyTop).lerp(RED_ENV.skyTop, red * 0.7);
      uniforms.horizon.value.copy(envBase.skyHorizon).lerp(RED_ENV.skyHorizon, red * 0.85);
      uniforms.bottom.value.copy(envBase.skyBottom).lerp(RED_ENV.skyBottom, red * 0.8);
      fog.color.copy(envBase.fog).lerp(RED_ENV.fog, red * 0.8);
      hemi.color.copy(envBase.hemiSky).lerp(RED_ENV.hemiSky, red * 0.7);
      hemi.groundColor.copy(envBase.hemiGround).lerp(RED_ENV.hemiGround, red * 0.6);
      keyLight.color.copy(envBase.dir).lerp(RED_ENV.dir, red * 0.65);
      lineMat.color.copy(envBase.line).lerp(RED_ENV.line, red * 0.85);
      startGlow.material.color.copy(envBase.startGlow).lerp(RED_ENV.line, red * 0.85);

      // Tower motion: slow radial waves, beat-locked pumps, or the snap-back jolt.
      if (city.buildings.length) {
        const mode = show ? show.mode : 'normal';
        const beatFloat = beatState ? (beatState.beatFloat || 0) : 0;
        // Pumps hit on quarter notes: every written beat in x/4 metres, every second beat in x/8.
        const pumpUnit = beatState && Array.isArray(beatState.timeSignature) && beatState.timeSignature[1] === 8 ? 0.5 : 1;
        const quarterBeat = beatFloat * pumpUnit;
        const jolt = show && show.jolt > 0 ? show.jolt : 0;
        for (const b of city.buildings) {
          let target = 0;
          if (mode === 'wave' && show.wave) {
            target = cityWaveDip(show.wave, show.sinceCue, b.dist, b.height);
          } else if (mode === 'pump' && show.pump) {
            target = cityPumpDip(show.pump, quarterBeat, b.dist, city.maxDist, b.height);
          }
          // Waves sink slowly; pumps and snap-backs move fast.
          const rate = mode === 'wave' ? 3.0 : (mode === 'pump' ? 28 : 22);
          b.dip += (target - b.dip) * (1 - Math.exp(-rate * Math.max(0, dt)));
          const lift = cityJoltLift(jolt, b.height);
          b.obj.position.y = b.baseY - b.dip + lift;
        }
      }

      for (let i = 0; i < checkpoints.length; i++) {
        const cp = checkpoints[i];
        const active = i === activeCheckpoint;
        const boost = beatState ? beatPulse * 1.6 : 0;
        cp.material.emissiveIntensity = (active ? 2.6 : 0.55) + idle * 0.18 + boost;
        cp.material.emissive.set(active ? theme.accent : 0x244a5c);
      }
      // Theme-level show controller (Fraud Layer track): moves rooms, portals, lights and debris.
      if (scene && scene.update) scene.update(dt, t, beatState, preview);
    }
  };
  return world;
}
