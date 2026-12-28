import * as THREE from 'three';
import { wrapIndex, wrapAngle, clamp } from './utils.js';

/**
 * Build arc-length spaced samples for a closed track.
 * Each sample has position, tangent, right vector, heading and distance.
 */
export function buildTrackGeometry(trackDef, sampleCount = 520) {
  const curve = new THREE.CatmullRomCurve3(
    trackDef.points.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    true, 'catmullrom', 0.35
  );
  curve.arcLengthDivisions = 900;
  const length = curve.getLength();
  const samples = [];
  for (let i = 0; i < sampleCount; i++) {
    const t = i / sampleCount;
    const curveT = (t + (trackDef.startOffset || 0)) % 1;
    const pos = curve.getPointAt(curveT);
    const fullTangent = curve.getTangentAt(curveT).normalize();
    const flat = new THREE.Vector3(fullTangent.x, 0, fullTangent.z);
    if (flat.lengthSq() < 1e-6) flat.set(0, 0, 1);
    flat.normalize();
    const right = new THREE.Vector3(flat.z, 0, -flat.x);
    samples.push({
      i, t, pos, tangent: fullTangent, flat, right,
      heading: Math.atan2(flat.x, flat.z),
      distance: length * t,
      y: pos.y
    });
  }
  return { track: trackDef, curve, length, width: trackDef.width, samples, N: sampleCount };
}

export class TrackLocator {
  constructor(geometry) {
    this.geo = geometry;
    this.samples = geometry.samples;
    this.N = geometry.N;
    this.width = geometry.width;
    this.hint = 0;
  }

  /** Find nearest centerline sample. Uses a local window after the first lookup. */
  locate(position, hint = this.hint) {
    const samples = this.samples;
    const N = this.N;
    let best = -1;
    let bestDist = Infinity;
    if (hint === null || hint === undefined || hint < 0) {
      for (let i = 0; i < N; i += 2) {
        const s = samples[i];
        const dx = position.x - s.pos.x;
        const dz = position.z - s.pos.z;
        const d = dx * dx + dz * dz;
        if (d < bestDist) { bestDist = d; best = i; }
      }
      // Refine local to ensure exact nearest.
      const base = best;
      for (let k = -2; k <= 2; k++) {
        const i = wrapIndex(base + k, N);
        const s = samples[i];
        const dx = position.x - s.pos.x;
        const dz = position.z - s.pos.z;
        const d = dx * dx + dz * dz;
        if (d < bestDist) { bestDist = d; best = i; }
      }
    } else {
      for (let k = -20; k <= 20; k++) {
        const i = wrapIndex(hint + k, N);
        const s = samples[i];
        const dx = position.x - s.pos.x;
        const dz = position.z - s.pos.z;
        const d = dx * dx + dz * dz;
        if (d < bestDist) { bestDist = d; best = i; }
      }
    }
    this.hint = best;
    const s = samples[best];
    const dx = position.x - s.pos.x;
    const dz = position.z - s.pos.z;
    const lateral = dx * s.right.x + dz * s.right.z;
    const forward = dx * s.flat.x + dz * s.flat.z;
    // Interpolated progress between neighbouring samples (arc-length spacing).
    const step = this.geo.length / N;
    const progress = (((best + (forward / step)) / N) % 1 + 1) % 1;
    return { index: best, sample: s, lateral, forward, progress, distanceSq: bestDist };
  }

  /** Heading difference needed to face along the road at a sample. */
  roadHeading(index) { return this.samples[wrapIndex(index, this.N)].heading; }

  /** Sample index a given arc-distance ahead of an index. */
  indexAhead(index, metres) {
    const step = this.geo.length / this.N;
    return wrapIndex(index + Math.round(metres / step), this.N);
  }
}

export function findStartTransform(geo) {
  const s = geo.samples[geo.N - 1];
  return {
    position: s.pos.clone().addScaledVector(s.flat, 0.4),
    yaw: Math.atan2(geo.samples[0].flat.x, geo.samples[0].flat.z)
  };
}

/** Point at a progress value, offset sideways from the centerline. */
export function pointOnTrack(geo, t, lateral = 0, lift = 0) {
  const raw = ((t % 1) + 1) % 1;
  const fi = raw * geo.N;
  const i0 = Math.floor(fi) % geo.N;
  const i1 = (i0 + 1) % geo.N;
  const a = fi - Math.floor(fi);
  const s0 = geo.samples[i0];
  const s1 = geo.samples[i1];
  const pos = s0.pos.clone().lerp(s1.pos, a);
  const right = s0.right.clone().lerp(s1.right, a).normalize();
  pos.addScaledVector(right, lateral);
  pos.y += lift;
  return { pos, right, heading: s0.heading + wrapAngle(s1.heading - s0.heading) * a };
}

/** Signed turn angle in radians between tangents at two samples. */
export function turnAngle(geo, from, to) {
  return wrapAngle(geo.samples[wrapIndex(to, geo.N)].heading - geo.samples[wrapIndex(from, geo.N)].heading);
}
