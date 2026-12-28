// Fraud Layer kit: procedural materials and reusable building blocks for the Fraud theme.
// Every surface is real-world inspired: carpet, wallpaper, wood, tile, metal shelves, glass, fluorescent tubes.

import * as THREE from 'three';
import { addBox, canvasTexture } from './EnvironmentKit.js';
import { seededRandom } from '../systems/utils.js';

// ---- Geometry helpers ----------------------------------------------------------------------------

/** Flat annulus band in the XZ plane with metre-based UVs. radial > 1 adds rings across the band. */
export function ringBand(r0, r1, y, segs, material, tileR = 2, tileA = 2, radial = 1) {
  const pos = [], uv = [], idx = [];
  const cols = radial + 1;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const s = Math.sin(a), c = Math.cos(a);
    const v = (a * ((r0 + r1) / 2)) / tileA;
    for (let j = 0; j <= radial; j++) {
      const r = r0 + ((r1 - r0) * j) / radial;
      pos.push(s * r, y, c * r);
      uv.push(r / tileR, v);
    }
    if (i < segs) {
      for (let j = 0; j < radial; j++) {
        const k = i * cols + j;
        idx.push(k, k + 1, k + cols, k + cols, k + 1, k + cols + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

/** Cylindrical wall (or several arcs) around the ring centre, with vertical gaps for portals. */
export function ringWallArcs(radius, y0, y1, material, holes = [], tileMetres = 4) {
  const group = new THREE.Group();
  const hs = holes.map((h) => ({ a: h.a, half: h.half })).sort((p, q) => p.a - q.a);
  const arcs = [];
  if (!hs.length) arcs.push([0, Math.PI * 2]);
  else {
    for (let i = 0; i < hs.length; i++) {
      const a0 = hs[i].a + hs[i].half;
      let a1 = hs[(i + 1) % hs.length].a - hs[(i + 1) % hs.length].half;
      if (i === hs.length - 1) a1 += Math.PI * 2;
      if (a1 > a0) arcs.push([a0, a1]);
    }
  }
  for (const [a0, a1] of arcs) {
    const segs = Math.max(2, Math.round(((a1 - a0) * radius) / 6));
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const a = a0 + ((a1 - a0) * i) / segs;
      const x = Math.sin(a) * radius, z = Math.cos(a) * radius;
      const u = (a * radius) / tileMetres;
      pos.push(x, y0, z, x, y1, z);
      uv.push(u, 0, u, (y1 - y0) / tileMetres);
      if (i < segs) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    group.add(new THREE.Mesh(g, material));
  }
  return group;
}

// ---- Procedural textures -------------------------------------------------------------------------

export function makeFraudTextures() {
  const T = {};
  // Heavy red hotel carpet with a damask lattice.
  T.carpet = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#6a0c15'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const px = x * 64 + 32, py = y * 64 + 32;
      g.fillStyle = (x + y) % 2 ? '#7e131d' : '#5a0912';
      g.beginPath(); g.moveTo(px, py - 26); g.lineTo(px + 22, py); g.lineTo(px, py + 26); g.lineTo(px - 22, py); g.closePath(); g.fill();
      g.strokeStyle = '#9c2b2c'; g.lineWidth = 2; g.stroke();
      g.fillStyle = '#8f1b23'; g.fillRect(px - 4, py - 4, 8, 8);
    }
    const rnd = seededRandom(11);
    for (let i = 0; i < 600; i++) { g.fillStyle = `rgba(0,0,0,${(0.04 + rnd() * 0.08).toFixed(2)})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
  }, { repeat: true });
  // Faded burgundy damask wallpaper.
  T.wallpaper = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#741c1b'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) { g.fillStyle = x % 64 ? 'rgba(30,6,6,0.25)' : 'rgba(160,60,40,0.16)'; g.fillRect(x, 0, 16, h); }
    g.strokeStyle = '#4c1011'; g.lineWidth = 3;
    for (let y = -32; y < h + 32; y += 64) for (let x = 0; x <= w; x += 64) {
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + 22, y + 22); g.lineTo(x, y + 44); g.lineTo(x - 22, y + 22); g.closePath(); g.stroke();
    }
    g.fillStyle = '#8d2a24';
    for (let y = 0; y < h; y += 64) for (let x = 32; x <= w; x += 64) g.fillRect(x - 4, y + 26, 8, 8);
    const rnd = seededRandom(23);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${(0.03 + rnd() * 0.06).toFixed(2)})`; g.fillRect(rnd() * w, rnd() * h, 3, 3); }
  }, { repeat: true });
  // Dark wood panelling / wainscot.
  T.wood = canvasTexture(256, 256, (g, w, h) => {
    const rnd = seededRandom(31);
    const shades = ['#5c3620', '#6b4026', '#4a2a18', '#57311c', '#64391f'];
    let x = 0;
    while (x < w) {
      const pw = 18 + Math.floor(rnd() * 20);
      g.fillStyle = shades[Math.floor(rnd() * shades.length)]; g.fillRect(x, 0, pw, h);
      g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(x, 0, 2, h); g.fillRect(x + pw - 1, 0, 2, h);
      for (let k = 0; k < 5; k++) { g.fillStyle = 'rgba(20,8,2,0.25)'; g.fillRect(x + 3 + rnd() * (pw - 6), 0, 1, h); }
      x += pw;
    }
    g.fillStyle = 'rgba(255,220,160,0.06)'; g.fillRect(0, 0, w, 8);
  }, { repeat: true });
  // Coffered dark ceiling.
  T.hotelCeil = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#2a1810'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#140a06'; g.lineWidth = 8;
    for (let k = 0; k <= 4; k++) { g.beginPath(); g.moveTo(k * 64, 0); g.lineTo(k * 64, h); g.stroke(); g.beginPath(); g.moveTo(0, k * 64); g.lineTo(w, k * 64); g.stroke(); }
    g.strokeStyle = '#3d2416'; g.lineWidth = 2;
    for (let k = 0; k <= 4; k++) { g.beginPath(); g.moveTo(k * 64 + 7, 0); g.lineTo(k * 64 + 7, h); g.stroke(); g.beginPath(); g.moveTo(0, k * 64 + 7); g.lineTo(w, k * 64 + 7); g.stroke(); }
  }, { repeat: true });
  // Tall dark four-panel hotel door (texture spans the whole leaf).
  T.door = canvasTexture(128, 256, (g, w, h) => {
    g.fillStyle = '#2c180e'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#3c2214'; g.fillRect(10, 10, w - 20, h - 20);
    for (const [py, ph] of [[24, 70], [106, 62], [180, 58]]) {
      g.fillStyle = '#1c0e07'; g.fillRect(24, py, w - 48, ph);
      g.fillStyle = '#46281a'; g.fillRect(30, py + 6, w - 60, ph - 12);
    }
    g.fillStyle = '#c9a250'; g.beginPath(); g.arc(w - 26, 138, 5, 0, Math.PI * 2); g.fill();
  });
  // Office grey floor tiles.
  T.officeFloor = canvasTexture(256, 256, (g, w, h) => {
    const rnd = seededRandom(41);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const v = 82 + Math.floor(rnd() * 16);
      g.fillStyle = `rgb(${v},${v + 5},${v + 12})`; g.fillRect(x * 64, y * 64, 64, 64);
    }
    g.strokeStyle = '#23272d'; g.lineWidth = 4;
    for (let k = 0; k <= 4; k++) { g.beginPath(); g.moveTo(k * 64, 0); g.lineTo(k * 64, h); g.stroke(); g.beginPath(); g.moveTo(0, k * 64); g.lineTo(w, k * 64); g.stroke(); }
    for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(255,255,255,${(rnd() * 0.05).toFixed(2)})`; g.fillRect(rnd() * w, rnd() * h, 3, 3); }
  }, { repeat: true });
  // Drop ceiling tiles.
  T.officeCeil = canvasTexture(256, 256, (g, w, h) => {
    const rnd = seededRandom(43);
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
      g.fillStyle = '#b9bec4'; g.fillRect(x * 128, y * 128, 128, 128);
      for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(70,75,82,${(0.08 + rnd() * 0.12).toFixed(2)})`; g.fillRect(x * 128 + rnd() * 128, y * 128 + rnd() * 128, 2, 2); }
    }
    g.strokeStyle = '#585e66'; g.lineWidth = 7;
    for (let k = 0; k <= 2; k++) { g.beginPath(); g.moveTo(k * 128, 0); g.lineTo(k * 128, h); g.stroke(); g.beginPath(); g.moveTo(0, k * 128); g.lineTo(w, k * 128); g.stroke(); }
  }, { repeat: true });
  // Cubicle fabric.
  T.cubicle = canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#5b6a7c'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.06)';
    for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
    for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 1, h);
    g.fillStyle = 'rgba(0,0,0,0.1)';
    for (let i = 0; i < 70; i++) g.fillRect((i * 37) % w, (i * 53) % h, 3, 3);
  }, { repeat: true });
  // Filing cabinet front: five labelled drawers.
  T.cabinet = canvasTexture(128, 256, (g, w, h) => {
    g.fillStyle = '#1d2b3a'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 5; k++) {
      const y = 6 + k * 49;
      g.fillStyle = '#2b3f52'; g.fillRect(8, y, w - 16, 43);
      g.strokeStyle = '#16222e'; g.lineWidth = 3; g.strokeRect(8, y, w - 16, 43);
      g.fillStyle = '#b9c4c9'; g.fillRect(42, y + 6, 44, 9);
      g.fillStyle = '#0f1822'; g.fillRect(40, y + 24, 48, 7);
    }
  });
  // Vending machine front.
  T.vending = canvasTexture(128, 256, (g, w, h) => {
    const rnd = seededRandom(53);
    g.fillStyle = '#14181d'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#0a0d10'; g.fillRect(8, 10, 78, 170);
    const pal = ['#e04b3c', '#f2b134', '#3fa66a', '#3d7bd9', '#e8e2d2', '#b05ad6', '#e77b2d', '#50c6c9'];
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
      g.fillStyle = pal[Math.floor(rnd() * pal.length)]; g.fillRect(13 + c * 15, 16 + r * 33, 10, 24);
      g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(13 + c * 15, 16 + r * 33 + 10, 10, 4);
    }
    g.fillStyle = '#ff3fd0'; g.fillRect(92, 14, 26, 62);
    g.fillStyle = '#3fe0ff'; g.fillRect(92, 84, 26, 44);
    g.fillStyle = '#e8eef4'; for (let k = 0; k < 4; k++) g.fillRect(96, 96 + k * 9, 18, 4);
    g.fillStyle = '#05070a'; g.fillRect(14, 198, 84, 34);
    g.fillStyle = '#c8d0d8'; g.fillRect(104, 190, 8, 22);
  });
  // Cream diamond-tile supermarket floor.
  T.superFloor = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#d9b56a'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const px = x * 32 + ((y % 2) ? 16 : 0), py = y * 32 + 16;
      g.fillStyle = (x + y) % 2 ? '#efd89c' : '#c79a52';
      g.beginPath(); g.moveTo(px, py - 15); g.lineTo(px + 15, py); g.lineTo(px, py + 15); g.lineTo(px - 15, py); g.closePath(); g.fill();
    }
    g.strokeStyle = 'rgba(120,80,30,0.35)'; g.lineWidth = 1;
    for (let k = 0; k <= 8; k++) { g.beginPath(); g.moveTo(k * 32, 0); g.lineTo(k * 32, h); g.stroke(); }
  }, { repeat: true });
  // Yellow supermarket wall tiles.
  T.superWall = canvasTexture(256, 256, (g, w, h) => {
    const rnd = seededRandom(61);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const pal = ['#e8a632', '#dd9828', '#efb03a', '#e39e2e'];
      g.fillStyle = pal[Math.floor(rnd() * pal.length)]; g.fillRect(x * 32, y * 32, 32, 32);
    }
    g.strokeStyle = '#f4d27a'; g.lineWidth = 3;
    for (let k = 0; k <= 8; k++) { g.beginPath(); g.moveTo(k * 32, 0); g.lineTo(k * 32, h); g.stroke(); g.beginPath(); g.moveTo(0, k * 32); g.lineTo(w, k * 32); g.stroke(); }
  }, { repeat: true });
  // Grocery shelves full of colourful products.
  T.products = canvasTexture(256, 256, (g, w, h) => {
    const rnd = seededRandom(67);
    g.fillStyle = '#2a2622'; g.fillRect(0, 0, w, h);
    const pal = ['#e04b3c', '#f2b134', '#3fa66a', '#3d7bd9', '#ece4d2', '#b05ad6', '#e77b2d', '#50c6c9', '#d94f7d', '#8fc93a'];
    for (let r = 0; r < 4; r++) {
      const base = 8 + r * 62;
      let x = 6;
      while (x < w - 8) {
        const bw = 14 + Math.floor(rnd() * 16), bh = 30 + Math.floor(rnd() * 16);
        g.fillStyle = pal[Math.floor(rnd() * pal.length)]; g.fillRect(x, base + 46 - bh, bw - 2, bh);
        g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(x + 2, base + 46 - bh + 12, bw - 6, 5);
        g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, base + 46 - 5, bw - 2, 5);
        x += bw;
      }
      g.fillStyle = '#3a3632'; g.fillRect(0, base + 46, w, 8);
      g.fillStyle = '#c9c2b4'; g.fillRect(0, base + 46, w, 2);
    }
  }, { repeat: true });
  // Glass-door freezer with pale frozen goods and cold light.
  T.freezer = canvasTexture(256, 256, (g, w, h) => {
    const rnd = seededRandom(71);
    g.fillStyle = '#dfe6ea'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#b9e6f5'; g.fillRect(14, 12, 108, 232); g.fillRect(134, 12, 108, 232);
    const pal = ['#e8f4fb', '#cfe6f2', '#f4d9c2', '#bfe0c8', '#e6d4f0', '#f7e7a8'];
    for (let r = 0; r < 6; r++) for (const ox of [20, 140]) {
      g.fillStyle = 'rgba(40,70,90,0.5)'; g.fillRect(ox, 190 - r * 32, 96, 3);
      for (let c = 0; c < 6; c++) { g.fillStyle = pal[Math.floor(rnd() * pal.length)]; g.fillRect(ox + 3 + c * 15, 194 - r * 32 - 22, 11, 21); }
    }
    g.fillStyle = '#8fa9b8'; g.fillRect(124, 12, 6, 232);
    g.fillStyle = '#5c7482'; g.fillRect(118, 110, 4, 40); g.fillRect(133, 110, 4, 40);
  });
  return T;
}

// ---- Shared materials ----------------------------------------------------------------------------

export function makeFraudMats(T) {
  return {
    carpet: new THREE.MeshStandardMaterial({ map: T.carpet, roughness: 0.96, metalness: 0.02 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xd8ac52, metalness: 0.8, roughness: 0.32, emissive: 0x3a2708, emissiveIntensity: 0.5 }),
    wallpaper: new THREE.MeshStandardMaterial({ map: T.wallpaper, roughness: 0.9, side: THREE.DoubleSide }),
    patch: new THREE.MeshStandardMaterial({ color: 0x5e1616, roughness: 0.9 }),
    wood: new THREE.MeshStandardMaterial({ map: T.wood, roughness: 0.72, side: THREE.DoubleSide }),
    woodSolid: new THREE.MeshStandardMaterial({ map: T.wood, roughness: 0.72 }),
    hotelCeil: new THREE.MeshStandardMaterial({ map: T.hotelCeil, roughness: 0.9, side: THREE.DoubleSide }),
    trim: new THREE.MeshStandardMaterial({ color: 0xcfc3ad, roughness: 0.7 }),
    door: new THREE.MeshStandardMaterial({ map: T.door, roughness: 0.55, metalness: 0.08 }),
    black: new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide }),
    curtain: new THREE.MeshStandardMaterial({ color: 0x5e0a14, roughness: 0.95 }),
    brass: new THREE.MeshStandardMaterial({ color: 0x9a7430, metalness: 0.85, roughness: 0.28, emissive: 0x3a2508, emissiveIntensity: 0.55 }),
    crystal: new THREE.MeshStandardMaterial({ color: 0xfff2dc, roughness: 0.15, metalness: 0.1, emissive: 0xffcf94, emissiveIntensity: 0.5, transparent: true, opacity: 0.9 }),
    warm: new THREE.MeshBasicMaterial({ color: 0xffc47a, toneMapped: false }),
    warmDim: new THREE.MeshBasicMaterial({ color: 0x4a2e1c, toneMapped: false }),
    officeFloor: new THREE.MeshStandardMaterial({ map: T.officeFloor, roughness: 0.45, metalness: 0.15 }),
    officeCeil: new THREE.MeshStandardMaterial({ map: T.officeCeil, roughness: 0.92, side: THREE.DoubleSide }),
    officeWallLo: new THREE.MeshStandardMaterial({ color: 0xcdd1d4, roughness: 0.8, side: THREE.DoubleSide }),
    officeWallHi: new THREE.MeshStandardMaterial({ color: 0x4a5f7a, roughness: 0.85, side: THREE.DoubleSide }),
    panel: new THREE.MeshBasicMaterial({ color: 0xe4f2ff, toneMapped: false, side: THREE.DoubleSide }),
    cubicle: new THREE.MeshStandardMaterial({ map: T.cubicle, roughness: 0.95 }),
    cubicleCap: new THREE.MeshStandardMaterial({ color: 0x8a949c, metalness: 0.5, roughness: 0.4 }),
    desk: new THREE.MeshStandardMaterial({ color: 0x4c4034, roughness: 0.6 }),
    monitor: new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.5 }),
    screen: new THREE.MeshBasicMaterial({ color: 0x9fd9ff, toneMapped: false }),
    cabinet: new THREE.MeshStandardMaterial({ map: T.cabinet, roughness: 0.6, metalness: 0.3 }),
    chair: new THREE.MeshStandardMaterial({ color: 0x23272d, roughness: 0.7 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x3a4148, metalness: 0.6, roughness: 0.45, side: THREE.DoubleSide }),
    vendingSide: new THREE.MeshStandardMaterial({ color: 0x202830, roughness: 0.5, metalness: 0.3 }),
    vendingFront: new THREE.MeshBasicMaterial({ map: T.vending, toneMapped: false }),
    superFloor: new THREE.MeshStandardMaterial({ map: T.superFloor, roughness: 0.5, metalness: 0.05 }),
    superWall: new THREE.MeshStandardMaterial({ map: T.superWall, roughness: 0.55, side: THREE.DoubleSide }),
    martCeil: new THREE.MeshStandardMaterial({ color: 0x2a231c, roughness: 0.95, side: THREE.DoubleSide }),
    products: new THREE.MeshStandardMaterial({ map: T.products, roughness: 0.8 }),
    freezerSide: new THREE.MeshStandardMaterial({ color: 0xdfe6ea, roughness: 0.4, metalness: 0.3 }),
    freezerFront: new THREE.MeshBasicMaterial({ map: T.freezer, color: 0xd8ecf5, toneMapped: false }),
    freezerDoor: new THREE.MeshStandardMaterial({ color: 0xdfeef5, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.38, emissive: 0x9fd8f0, emissiveIntensity: 0.25 }),
    martFluoro: new THREE.MeshBasicMaterial({ color: 0xf0fbff, toneMapped: false }),
    mannequin: new THREE.MeshStandardMaterial({ color: 0xe9e4da, roughness: 0.38, metalness: 0.05 }),
    cart: new THREE.MeshStandardMaterial({ color: 0x9aa5b0, roughness: 0.4, metalness: 0.7, transparent: true, opacity: 0.72 }),
    counter: new THREE.MeshStandardMaterial({ color: 0x8f979d, roughness: 0.5, metalness: 0.3 }),
    belt: new THREE.MeshStandardMaterial({ color: 0x1e2124, roughness: 0.8 }),
    debrisTile: new THREE.MeshStandardMaterial({ color: 0xb9bec4, roughness: 0.9, side: THREE.DoubleSide }),
    debrisCarpet: new THREE.MeshStandardMaterial({ map: T.carpet, roughness: 0.96, side: THREE.DoubleSide }),
    glowOffice: new THREE.MeshBasicMaterial({ color: 0xaee2ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
    glowMart: new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
  };
}

// ---- Reusable object builders --------------------------------------------------------------------

export function makeFraudGeos() {
  const flatTorus = (r, tube, rs, ts) => { const g = new THREE.TorusGeometry(r, tube, rs, ts); g.rotateX(Math.PI / 2); return g; };
  return {
    chain: new THREE.CylinderGeometry(0.035, 0.035, 1.5, 6),
    crown: new THREE.CylinderGeometry(0.16, 0.42, 0.36, 10),
    stem: new THREE.CylinderGeometry(0.1, 0.16, 1.0, 8),
    tier1: flatTorus(1.55, 0.055, 6, 28),
    tier2: flatTorus(0.92, 0.045, 6, 20),
    bulb: new THREE.CylinderGeometry(0.045, 0.045, 0.26, 6),
    drop: new THREE.OctahedronGeometry(0.085),
    seat: new THREE.BoxGeometry(0.46, 0.08, 0.46),
    back: new THREE.BoxGeometry(0.44, 0.5, 0.07),
    post: new THREE.CylinderGeometry(0.04, 0.04, 0.36, 6),
    base: new THREE.CylinderGeometry(0.26, 0.3, 0.05, 8),
    chest: new THREE.CapsuleGeometry(0.2, 0.42, 4, 10),
    leg: new THREE.CylinderGeometry(0.085, 0.105, 0.82, 8),
    head: new THREE.SphereGeometry(0.125, 10, 8),
    stand: new THREE.CylinderGeometry(0.2, 0.24, 0.05, 10),
    basket: new THREE.BoxGeometry(0.95, 0.48, 0.6),
    wheel: new THREE.CylinderGeometry(0.06, 0.06, 0.05, 8),
    shelfGondola: new THREE.BoxGeometry(3.4, 2.12, 1.0),
    freezerBody: new THREE.BoxGeometry(1.9, 2.25, 0.95),
    freezerPanel: new THREE.PlaneGeometry(1.72, 1.98),
    freezerDoor: new THREE.BoxGeometry(1.8, 2.02, 0.06),
    vendorBody: new THREE.BoxGeometry(1.15, 2.05, 0.95),
    vendorFront: new THREE.PlaneGeometry(1.02, 1.86)
  };
}

export function makeChandelier(mats, geos, R, HH, a) {
  const pivot = new THREE.Group();
  pivot.position.set(Math.sin(a) * R, HH, Math.cos(a) * R);
  const body = new THREE.Group();
  pivot.add(body);
  const chain = new THREE.Mesh(geos.chain, mats.brass); chain.position.y = -0.75;
  const crown = new THREE.Mesh(geos.crown, mats.brass); crown.position.y = -1.62;
  const stem = new THREE.Mesh(geos.stem, mats.brass); stem.position.y = -2.12;
  const tier1 = new THREE.Mesh(geos.tier1, mats.brass); tier1.position.y = -2.0;
  const tier2 = new THREE.Mesh(geos.tier2, mats.brass); tier2.position.y = -2.76;
  body.add(chain, crown, stem, tier1, tier2);
  const dummy = new THREE.Object3D();
  const bulbs = new THREE.InstancedMesh(geos.bulb, mats.warm, 14);
  for (let k = 0; k < 14; k++) {
    const outer = k < 8;
    const n = outer ? 8 : 6;
    const ang = ((outer ? k : k - 8) / n) * Math.PI * 2;
    const rad = outer ? 1.55 : 0.92;
    dummy.position.set(Math.cos(ang) * rad, outer ? -1.82 : -2.58, Math.sin(ang) * rad);
    dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    bulbs.setMatrixAt(k, dummy.matrix);
  }
  bulbs.instanceMatrix.needsUpdate = true; bulbs.frustumCulled = false;
  const drops = new THREE.InstancedMesh(geos.drop, mats.crystal, 12);
  for (let k = 0; k < 12; k++) {
    const outer = k < 8;
    const n = outer ? 8 : 4;
    const ang = ((outer ? k : k - 8) / n) * Math.PI * 2 + 0.4;
    const rad = outer ? 1.55 : 0.92;
    dummy.position.set(Math.cos(ang) * rad, outer ? -2.34 : -3.06, Math.sin(ang) * rad);
    dummy.scale.set(1, 1.9, 1); dummy.updateMatrix();
    drops.setMatrixAt(k, dummy.matrix);
  }
  drops.instanceMatrix.needsUpdate = true; drops.frustumCulled = false;
  body.add(bulbs, drops);
  return { pivot, body, bulbs };
}

export function makeChair(mats, geos) {
  const g = new THREE.Group();
  const seat = new THREE.Mesh(geos.seat, mats.chair); seat.position.y = 0.47;
  const back = new THREE.Mesh(geos.back, mats.chair); back.position.set(0, 0.78, -0.2);
  const post = new THREE.Mesh(geos.post, mats.metal); post.position.y = 0.25;
  const base = new THREE.Mesh(geos.base, mats.metal); base.position.y = 0.03;
  g.add(seat, back, post, base);
  return g;
}

export function makeMannequin(mats, geos) {
  const g = new THREE.Group();
  const chest = new THREE.Mesh(geos.chest, mats.mannequin); chest.position.y = 1.2;
  const legL = new THREE.Mesh(geos.leg, mats.mannequin); legL.position.set(-0.1, 0.43, 0);
  const legR = new THREE.Mesh(geos.leg, mats.mannequin); legR.position.set(0.1, 0.43, 0);
  const head = new THREE.Mesh(geos.head, mats.mannequin); head.position.y = 1.72;
  const stand = new THREE.Mesh(geos.stand, mats.mannequin); stand.position.y = 0.03;
  g.add(chest, legL, legR, head, stand);
  return g;
}

export function makeCart(mats, geos) {
  const g = new THREE.Group();
  const basket = new THREE.Mesh(geos.basket, mats.cart); basket.position.y = 0.62;
  const handle = addBox(g, 0.95, 0.05, 0.05, mats.metal, 0, 0.93, -0.34);
  const frame = addBox(g, 0.9, 0.04, 0.55, mats.metal, 0, 0.3, 0);
  const wheels = new THREE.InstancedMesh(geos.wheel, mats.chair, 4);
  const dummy = new THREE.Object3D();
  let i = 0;
  for (const wx of [-0.4, 0.4]) for (const wz of [-0.22, 0.22]) {
    dummy.position.set(wx, 0.06, wz); dummy.rotation.set(0, 0, Math.PI / 2); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
    wheels.setMatrixAt(i++, dummy.matrix);
  }
  wheels.instanceMatrix.needsUpdate = true; wheels.frustumCulled = false;
  g.add(basket, handle, frame, wheels);
  return g;
}

/** Two-cubicle office cluster. Local X is tangent, local Z is radial. */
export function makeCubicleCluster(mats, geos) {
  const g = new THREE.Group();
  const panels = new THREE.Group();
  g.add(panels);
  // Back panel, two sides, centre divider. Height 1.8 m fabric partitions.
  addBox(panels, 5.2, 1.8, 0.08, mats.cubicle, 0, 0.9, 2.2);
  addBox(panels, 0.08, 1.8, 2.2, mats.cubicle, -2.6, 0.9, 1.1);
  addBox(panels, 0.08, 1.8, 2.2, mats.cubicle, 2.6, 0.9, 1.1);
  addBox(panels, 0.08, 1.8, 2.2, mats.cubicle, 0, 0.9, 1.1);
  for (const [w, d, x, z] of [[5.24, 0.12, 0, 2.2], [0.12, 2.24, -2.6, 1.1], [0.12, 2.24, 2.6, 1.1], [0.12, 2.24, 0, 1.1]]) {
    addBox(panels, w, 0.06, d, mats.cubicleCap, x, 1.83, z);
  }
  for (const x of [-1.3, 1.3]) {
    addBox(g, 1.9, 0.06, 0.68, mats.desk, x, 0.74, 1.82);
    addBox(g, 0.55, 0.34, 0.05, mats.monitor, x, 1.08, 2.06);
    addBox(g, 0.48, 0.28, 0.02, mats.screen, x, 1.08, 2.03);
    const ch = makeChair(mats, geos);
    ch.position.set(x + 0.1, 0, 1.15);
    g.add(ch);
  }
  return { group: g, panels };
}
