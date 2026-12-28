import * as THREE from 'three';
import { seededRandom } from '../systems/utils.js';

export const UP = new THREE.Vector3(0, 1, 0);

export function canvasTexture(width, height, draw, { repeat = false, anisotropy = 4 } = {}) {
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  const ctx = c.getContext('2d');
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  return tex;
}

export function addBox(parent, w, h, d, mat, x, y, z, ry = 0, rz = 0, rx = 0, cast = false) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = cast;
  parent.add(m);
  return m;
}

export function addBeamBetween(parent, a, b, radius, mat, radial = 6) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, radial), mat);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
  parent.add(mesh);
  return mesh;
}

/** True if a circular footprint is far enough from every part of the track. */
export function clearOfTrack(geo, x, z, radius, margin = 4.5) {
  const limit = geo.width / 2 + margin + radius;
  const limit2 = limit * limit;
  const samples = geo.samples;
  for (let i = 0; i < geo.N; i += 3) {
    const s = samples[i];
    const dx = x - s.pos.x, dz = z - s.pos.z;
    if (dx * dx + dz * dz < limit2) return false;
  }
  return true;
}

/**
 * Find valid scenery spots beside the track. Offsets are measured from the barrier.
 * Returns { x, z, y, side, sample, index }.
 */
export function scatterSpots(geo, rand, count, minOff, maxOff, minR, { groundY = 0, jitter = 9, maxTries = 30, avoid = null, yFromRoad = false } = {}) {
  const spots = [];
  const half = geo.width / 2;
  for (let n = 0; n < count; n++) {
    for (let t = 0; t < maxTries; t++) {
      const idx = Math.floor(rand() * geo.N);
      const s = geo.samples[idx];
      const side = rand() < 0.5 ? -1 : 1;
      const off = half + minOff + rand() * (maxOff - minOff);
      const fwd = (rand() - 0.5) * jitter;
      const x = s.pos.x + s.right.x * side * off + s.flat.x * fwd;
      const z = s.pos.z + s.right.z * side * off + s.flat.z * fwd;
      if (!clearOfTrack(geo, x, z, minR)) continue;
      if (avoid && avoid(x, z, minR)) continue;
      spots.push({ x, z, y: yFromRoad ? s.pos.y : groundY, side, sample: s, index: idx });
      break;
    }
  }
  return spots;
}

/** Instanced street-light pylons. Two draw calls per set, regardless of count. */
export function addPylons(parent, geo, {
  step = 10, height = 7, offset = 3.0, colors = [0xbfe4ff], poleMat = null, glowGain = 1, scale = 1
}) {
  const positions = [];
  for (let i = 0; i < geo.N; i += step) {
    const s = geo.samples[i];
    for (const side of [-1, 1]) {
      positions.push({
        x: s.pos.x + s.right.x * side * (geo.width / 2 + offset),
        y: s.pos.y, z: s.pos.z + s.right.z * side * (geo.width / 2 + offset), side, i
      });
    }
  }
  const poleGeo = new THREE.BoxGeometry(0.15 * scale, 1, 0.15 * scale);
  const pm = poleMat || new THREE.MeshStandardMaterial({ color: 0x1a222c, metalness: 0.85, roughness: 0.32 });
  const poles = new THREE.InstancedMesh(poleGeo, pm, positions.length);
  const lightGeo = new THREE.BoxGeometry(0.2 * scale, 0.72 * scale, 0.2 * scale);
  const lm = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const lights = new THREE.InstancedMesh(lightGeo, lm, positions.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  positions.forEach((p, idx) => {
    const h = (height + (p.side > 0 ? 0.4 : 0)) * scale;
    dummy.position.set(p.x, p.y + h / 2, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, h, 1);
    dummy.updateMatrix();
    poles.setMatrixAt(idx, dummy.matrix);
    dummy.position.set(p.x, p.y + h + 0.25 * scale, p.z);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    lights.setMatrixAt(idx, dummy.matrix);
    color.set(colors[idx % colors.length]).multiplyScalar(glowGain);
    lights.setColorAt(idx, color);
  });
  poles.instanceMatrix.needsUpdate = true;
  lights.instanceMatrix.needsUpdate = true;
  if (lights.instanceColor) lights.instanceColor.needsUpdate = true;
  poles.frustumCulled = false; lights.frustumCulled = false;
  parent.add(poles, lights);
  return { poles, lights, material: lm };
}

/** A glowing roadside billboard facing the track. */
export function addBillboard(parent, {
  title, subtitle = '', x, y, z, yaw, width = 15, height = 5.5, accent = '#39c6ff', dark = '#050b12', align = 'left'
}) {
  const tex = canvasTexture(768, 288, (ctx, w, h) => {
    ctx.fillStyle = dark; ctx.fillRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, accent + '33'); g.addColorStop(0.45, 'rgba(0,0,0,0)'); g.addColorStop(1, '#00000066');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = accent; ctx.lineWidth = 5; ctx.globalAlpha = 0.75;
    ctx.strokeRect(12, 12, w - 24, h - 24);
    ctx.globalAlpha = 1;
    ctx.fillStyle = accent; ctx.fillRect(34, 34, 72, 7);
    ctx.fillRect(w - 106, 34, 72, 7);
    ctx.textBaseline = 'alphabetic';
    const size = title.length > 16 ? 66 : title.length > 10 ? 88 : 112;
    ctx.font = `900 ${size}px "Arial Narrow", Arial, sans-serif`;
    ctx.fillStyle = '#f4f8fc';
    ctx.textAlign = align === 'center' ? 'center' : 'left';
    ctx.fillText(title, align === 'center' ? w / 2 : 38, subtitle ? 172 : 196);
    if (subtitle) {
      ctx.font = '600 30px Arial, sans-serif';
      ctx.fillStyle = accent;
      ctx.fillText(subtitle, align === 'center' ? w / 2 : 40, 226);
    }
    // Decorative ticks.
    ctx.fillStyle = accent; ctx.globalAlpha = 0.65;
    for (let i = 0; i < 20; i++) ctx.fillRect(38 + i * 35, 258, i % 4 === 0 ? 20 : 8, 3);
  });
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 1, toneMapped: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.y = yaw;
  parent.add(mesh);
  return { mesh, material: mat, texture: tex };
}

export function windowsTexture(seed = 1, palette = ['#ffd28a', '#8fd4ff', '#ff8fbf', '#fff4dc']) {
  const rand = seededRandom(seed);
  return canvasTexture(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#05070d'; ctx.fillRect(0, 0, w, h);
    const cols = 8, rows = 20;
    const cw = w / cols, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lit = rand() < 0.42;
        if (!lit) continue;
        const col = palette[Math.floor(rand() * palette.length)];
        ctx.globalAlpha = 0.45 + rand() * 0.55;
        ctx.fillStyle = col;
        ctx.fillRect(c * cw + cw * 0.2, r * rh + rh * 0.22, cw * 0.6, rh * 0.5);
      }
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(0,0,0,.55)';
    for (let c = 0; c <= cols; c++) ctx.fillRect(c * cw - 1, 0, 2, h);
    for (let r = 0; r <= rows; r++) ctx.fillRect(0, r * rh - 1, w, 2);
  }, { repeat: true });
}

export function makeAsphaltTexture(seed = 7) {
  const rand = seededRandom(seed);
  return canvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#151a20'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      const g = 18 + Math.floor(rand() * 34);
      ctx.fillStyle = `rgba(${g},${g + 3},${g + 8},${0.25 + rand() * 0.45})`;
      const s = 1 + rand() * 2.2;
      ctx.fillRect(rand() * w, rand() * h, s, s);
    }
    // Subtle wet streaks along the driving direction.
    for (let i = 0; i < 22; i++) {
      const x = rand() * w;
      ctx.strokeStyle = `rgba(170,205,240,${0.018 + rand() * 0.04})`;
      ctx.lineWidth = 2 + rand() * 12;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + (rand() - 0.5) * 20, h); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0,0,0,.14)';
    for (const x of [w * 0.3, w * 0.7]) ctx.fillRect(x - 24, 0, 48, h);
  }, { repeat: true, anisotropy: 8 });
}

export function makeCheckerTexture() {
  return canvasTexture(256, 48, (ctx, w, h) => {
    const cols = 16, rows = 3, cw = w / cols, ch = h / rows;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 ? '#f3f6fa' : '#090b0e';
      ctx.fillRect(c * cw, r * ch, cw, ch);
    }
  }, { anisotropy: 8 });
}

export function makeCrowdTexture(seed = 3) {
  const rand = seededRandom(seed);
  return canvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#0b1320'; ctx.fillRect(0, 0, w, h);
    const palette = ['#e8edf2', '#3cb7ff', '#ff4d5f', '#ffb347', '#b06cff', '#3cffdf', '#7b8494'];
    for (let y = 10; y < h; y += 14) {
      for (let x = 5 + ((y / 14) % 2) * 7; x < w; x += 14) {
        ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
        ctx.globalAlpha = 0.55 + rand() * 0.45;
        ctx.beginPath(); ctx.arc(x + (rand() - 0.5) * 4, y + (rand() - 0.5) * 3, 3 + rand() * 1.8, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }, { repeat: true });
}

/** A soft light pool on the floor (additive radial gradient). */
export function makeGlowTexture(color = '#ffffff') {
  return canvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    g.addColorStop(0, color); g.addColorStop(0.35, color + 'aa'); g.addColorStop(1, '#00000000');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}
