// Developer calibration helper (not used by the game at runtime).
// Runs a simple pure-pursuit driver through every track to validate that each course is
// completable and to sanity-check medal thresholds and the VPI spread.
import { VEHICLES, VEHICLE_BY_ID } from '../src/data/vehicles.js';
import { TRACKS } from '../src/data/tracks.js';
import { buildTrackGeometry, TrackLocator, findStartTransform } from '../src/systems/TrackGeometry.js';
import { VehiclePhysics } from '../src/systems/VehiclePhysics.js';
import { getVehicleView, computeProfile, computeVPI, getTier } from '../src/systems/VehicleSystem.js';
import { wrapAngle, clamp } from '../src/systems/utils.js';
import { SaveManager } from '../src/systems/SaveManager.js';

const save = new SaveManager().data;
console.log('--- VPI TABLE ---');
for (const v of VEHICLES) {
  const view = getVehicleView(save, v.id);
  console.log(`${v.name.padEnd(14)} ${v.class.padEnd(8)} VPI ${String(view.vpi).padStart(3)} ${view.tier.id.padEnd(2)} | A ${view.profile.acceleration.toFixed(0)} T ${view.profile.topSpeed.toFixed(0)} C ${view.profile.cornering.toFixed(0)} B ${view.profile.braking.toFixed(0)} G ${view.profile.grip.toFixed(0)} P ${view.profile.powerToWeight.toFixed(0)}`);
}

function simulate(vehicleId, trackId, laps, opts = {}) {
  const track = TRACKS.find(t => t.id === trackId);
  const geo = buildTrackGeometry(track);
  const locator = new TrackLocator(geo);
  const start = findStartTransform(geo);
  const view = getVehicleView(save, vehicleId);
  const car = new VehiclePhysics(view.stats);
  car.reset(start.position, start.yaw);
  locator.hint = geo.N - 1;
  const dt = 1 / 120;
  let t = 0, collisions = 0, topSpeed = 0, driftScore = 0, lapsDone = 0, cp = 0, lastProgress = 1;
  let collisionCooldown = 0;
  let maxSlip = 0;
  const cpCount = track.checkpoints.length;
  // Pretend all checkpoints are passed at the line at the start.
  cp = 0;
  let passedStart = false;
  const limit = track.width / 2 + 0.85;
  for (let step = 0; step < 120 * 420 && lapsDone < laps; step++) {
    const loc = locator.locate(car.position, locator.hint);
    const speed = Math.abs(car.speed);
    const lookDist = 7 + speed * (opts.look ?? 0.62);
    const targetIdx = locator.indexAhead(loc.index, lookDist);
    const tp = geo.samples[targetIdx].pos;
    const dx = tp.x - car.position.x, dz = tp.z - car.position.z;
    const desired = Math.atan2(dx, dz);
    const diff = wrapAngle(desired - car.yaw);
    let steer = clamp(diff * (opts.steerGain ?? 2.0) - loc.lateral * 0.011, -1, 1);
    // curvature ahead over roughly the next second
    const a = locator.indexAhead(loc.index, Math.max(8, speed * 0.45));
    const b = locator.indexAhead(loc.index, Math.max(22, speed * 1.75 + 12));
    const curveAngle = Math.abs(wrapAngle(geo.samples[b].heading - geo.samples[a].heading));
    const turnDemand = Math.abs(diff) + curveAngle * 0.95;
    let throttle = 1, brake = 0;
    if (turnDemand > 0.22) throttle = clamp(1 - (turnDemand - 0.22) * 4.2, 0.12, 1);
    if (turnDemand > 0.62) brake = clamp((turnDemand - 0.62) * 3.0, 0, 1);
    const input = { throttle, brake, steer, handbrake: false };
    const out = car.step(dt, input, { offRoad: Math.abs(loc.lateral) > track.width / 2 - 0.8 });
    t += dt;
    driftScore += out.driftScoreRate * dt;
    topSpeed = Math.max(topSpeed, car.speedKmh);
    maxSlip = Math.max(maxSlip, Math.abs(car.slipAngle));
    // wall collision
    const loc2 = locator.locate(car.position, locator.hint);
    if (Math.abs(loc2.lateral) > limit) {
      const s = loc2.sample;
      const over = loc2.lateral - Math.sign(loc2.lateral) * limit;
      car.position.x -= s.right.x * over;
      car.position.z -= s.right.z * over;
      car.yaw = wrapAngle(car.yaw - Math.sign(loc2.lateral) * 0.025);
      car.speed *= 0.72;
      if (collisionCooldown <= 0) { collisions++; collisionCooldown = 0.35; }
      locator.hint = loc2.index;
    }
    collisionCooldown -= dt;
    car.position.y = loc2.sample.y;
    // checkpoints / wrap
    const progress = loc2.progress;
    if (cp < cpCount && progress >= track.checkpoints[cp] && progress < track.checkpoints[cp] + 0.12) cp++;
    if (lastProgress > 0.8 && progress < 0.2) {
      if (cp >= cpCount) { lapsDone++; cp = 0; }
    }
    lastProgress = progress;
  }
  return { time: Math.round(t * 1000), laps: lapsDone, collisions, topSpeed: Math.round(topSpeed), driftScore: Math.round(driftScore), maxSlipDeg: Math.round(maxSlip * 180 / Math.PI), cp, lastProgress: +lastProgress.toFixed(3), x: Math.round(car.position.x), z: Math.round(car.position.z) };
}

console.log('\n--- AUTOPILOT CALIBRATION ---');
const pairs = [
  ['falcon_s', 'metropolis'], ['apex_gt', 'metropolis'], ['stratos_v8', 'metropolis'],
  ['falcon_s', 'coastline'], ['apex_gt', 'coastline'], ['vortex_r', 'coastline'], ['stratos_v8', 'coastline'], ['nocturne_one', 'coastline'],
  ['falcon_s', 'industrial'], ['brute_440', 'industrial'], ['slide_86', 'industrial'], ['apex_gt', 'industrial'],
  ['apex_gt', 'mountain'], ['stratos_v8', 'mountain'], ['slide_86', 'mountain'],
  ['apex_gt', 'future'], ['stratos_v8', 'future'], ['valkyrie_x', 'future'], ['solstice_01', 'future']
];
for (const [vid, tid] of pairs) {
  const r = simulate(vid, tid, 2);
  console.log(`${vid.padEnd(13)} @ ${tid.padEnd(10)} laps ${r.laps} time ${(r.time / 1000).toFixed(2)}s coll ${String(r.collisions).padStart(2)} top ${String(r.topSpeed).padStart(3)} drift ${String(r.driftScore).padStart(5)} slip ${r.maxSlipDeg} cp ${r.cp} prog ${r.lastProgress} pos ${r.x},${r.z}`);
}
