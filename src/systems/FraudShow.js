// Fraud Layer show: the alternate visualizer track for The Shattering Circle.
//
// The song's section and tempo markers are the hard triggers. Each phase below switches
// which Fraud environments are present (hotel / office / supermarket) and how they move.
// Measures are 0-based (bar = measure + 1), the same indexing as the Metropolis show cues
// in data/music.js. Times are the real positions in the supplied song (theshatteringcircle.ogg).
// No THREE or DOM here, so the table and helpers can be checked headlessly.

export const FRAUD_ENVS = ['hotel', 'office', 'mart'];

export const FRAUD_PHASES = [
  {
    id: 'opening', name: 'OPENING CHARADE', bars: '1-24', fromMeasure: 0, toMeasure: 24,
    startTime: 0.0, endTime: 53.3333, tempo: '180 BPM',
    env: { hotel: 1, office: 0, mart: 0 }, dominant: 'hotel',
    note: 'Hotel corridor only. Red carpet, chandeliers swaying unevenly on the 15/8 bar-end pulse, tall doors, some opening into darkness. The corridor ring turns slowly and the carpet starts to ripple.'
  },
  {
    id: 'development', name: 'FIRST DEVELOPMENT', bars: '25-45', fromMeasure: 24, toMeasure: 44,
    startTime: 53.3333, endTime: 102.6666, tempo: '180 BPM',
    env: { hotel: 1, office: 0.6, mart: 0.5 }, dominant: 'hotel',
    note: 'FRACTURE. Hotel splits: outer doors become portals into an office floor (cold fluorescent light flickers on), inner doors into a supermarket aisle. A vending machine (bar 29) and a grocery shelf (bar 37) slide in and lock on accents. The 13/8 and 15/8 run (bars 37-44) drives chandelier waves, portal pulses and long carpet ripples.'
  },
  {
    id: 'collapse', name: 'SLOW COLLAPSE', bars: '45-65', fromMeasure: 44, toMeasure: 65,
    startTime: 102.6666, endTime: 145.0147, tempo: '113 BPM',
    env: { hotel: 1, office: 0.8, mart: 0.8 }, dominant: 'hotel',
    note: 'DESCENT. Tempo drops to 113. Rotation slows almost to a stop. The carpet sags and sways, office ceiling tiles drop on the beat, supermarket freezers tilt and swing open, and warm hotel light mixes with cold fluorescent light.'
  },
  {
    id: 'reassembly', name: 'VIOLENT REASSEMBLY', bars: '66-89', fromMeasure: 65, toMeasure: 89,
    startTime: 145.0147, endTime: 180.5481, tempo: '225 BPM',
    env: { hotel: 1, office: 1, mart: 1 }, dominant: 'cycle',
    note: 'OVERDRIVE. Sudden 225 BPM. Everything snaps back: the hotel, office and supermarket rings phase through each other at different speeds and directions. Cubicle clusters slam into place on bar-end accents, shelves rotate through hotel walls, the lights strobe warm/cold on every quarter-note beat.'
  },
  {
    id: 'chaos', name: 'PEAK CHAOS / LAYER FRACTURE', bars: '90-154', fromMeasure: 89, toMeasure: 154,
    startTime: 180.5481, endTime: 325.5628, tempo: '180 BPM, 113 BPM in ECLIPSE',
    env: { hotel: 1, office: 1, mart: 1 }, dominant: 'cycle',
    note: 'REPRISE, REFRACTURE and ECLIPSE. All three environments overwrite each other. Rooms slide in and out across the corridor and shift vertically; one environment dominates for 4 measures (and at every section marker) before another crashes in. During ECLIPSE (113 BPM) the office ring flips over so its ceiling becomes the floor; office chairs, mannequins and carts tumble through the collisions.'
  },
  {
    id: 'return', name: 'RETURN & RECAPITULATION', bars: '155-177', fromMeasure: 154, toMeasure: 177,
    startTime: 325.5628, endTime: 359.4295, tempo: '225 BPM',
    env: { hotel: 1, office: 0.35, mart: 0.35 }, dominant: 'hotel',
    note: 'SHATTER. Fragments of the hotel corridor try to lock back into the opening shape every 4 measures and fail: the rings are thrown apart again, cubicles and shelves stay embedded at the walls, doors and chandeliers are missing.'
  },
  {
    id: 'coda', name: 'CODA / DISINTEGRATION LOOP', bars: '178-179', fromMeasure: 177, toMeasure: 179,
    startTime: 359.4295, endTime: 363.4288, tempo: '180 BPM to 90 BPM',
    env: { hotel: 1, office: 1, mart: 1 }, dominant: 'none',
    note: 'Hotel carpet, office tiles and supermarket flooring collapse inward toward the centre of the circle and shatter. The scene resets into a slightly more broken version of the opening hotel corridor (missing doors, dark chandeliers, ajar portals, a ripple that will not settle).'
  }
];

export const FRAUD_CHAOS_SUBS = [
  { id: 'reprise', fromMeasure: 89, toMeasure: 106, startTime: 180.5481, tempo: '180 BPM', baseEnv: 'hotel' },
  { id: 'refracture', fromMeasure: 106, toMeasure: 134, startTime: 216.3813, tempo: '180 BPM', baseEnv: 'office' },
  { id: 'eclipse', fromMeasure: 134, toMeasure: 154, startTime: 283.8813, tempo: '113 BPM', baseEnv: 'mart' }
];

const byMeasure = (list, measure) => list.find((p) => measure >= p.fromMeasure && measure < p.toMeasure) || list[list.length - 1];

/** Phase for a 0-based measure (clamped to the song). */
export function fraudPhaseAt(measure) {
  const m = Math.max(0, measure);
  for (const p of FRAUD_PHASES) if (m >= p.fromMeasure && m < p.toMeasure) return p;
  return FRAUD_PHASES[FRAUD_PHASES.length - 1];
}

/** Sub-section inside PEAK CHAOS (reprise / refracture / eclipse); null in other phases. */
export function fraudChaosSubAt(measure) {
  if (fraudPhaseAt(measure).id !== 'chaos') return null;
  return byMeasure(FRAUD_CHAOS_SUBS, measure);
}

/** Which environment dominates the lighting and room scale right now. */
export function fraudDominantAt(measure) {
  const phase = fraudPhaseAt(measure);
  if (phase.dominant !== 'cycle') return phase.dominant;
  if (phase.id === 'chaos') {
    const sub = byMeasure(FRAUD_CHAOS_SUBS, measure);
    const base = FRAUD_ENVS.indexOf(sub.baseEnv);
    return FRAUD_ENVS[(base + Math.floor((measure - sub.fromMeasure) / 4)) % 3];
  }
  // Reassembly: cycle every 2 measures.
  return FRAUD_ENVS[Math.floor((measure - phase.fromMeasure) / 2) % 3];
}

/** Preset environment weights per phase (hotel 1 = present, 0 = hidden). */
export function fraudEnvWeightsAt(measure) {
  return { ...fraudPhaseAt(measure).env };
}

/** Seconds since the phase started, from the beat grid time. */
export function fraudPhaseTime(phase, adjustedSeconds) {
  return Math.max(0, adjustedSeconds - phase.startTime);
}

/** Discrete environment events, matched to the pre-existing Metropolis show cues (same measures). */
export const FRAUD_EVENTS = [
  { measure: 0, time: '0:00.00', event: 'Hotel corridor starts: slow ring turn, chandelier sway, carpet ripple begins' },
  { measure: 8, time: '0:20.00', event: 'ORBIT: ripple grows; chandeliers swing wider' },
  { measure: 16, time: '0:33.33', event: 'RETURN: hotel loop repeats' },
  { measure: 24, time: '0:53.33', event: 'FRACTURE: hotel splits; first office portals flicker open (cold light)' },
  { measure: 28, time: '1:07.33', event: 'Vending machine slides in and locks' },
  { measure: 32, time: '1:17.00', event: 'All office portals open' },
  { measure: 36, time: '1:24.33', event: '13/8 run, same measure as the Metropolis wave cue: portal doors to the supermarket open, grocery shelf slides in; alternating 13/8 and 14/8 shift chandelier waves, portal pulses and carpet ripples' },
  { measure: 43, time: '1:40.17', event: '15/8 bar ends the build' },
  { measure: 44, time: '1:42.67', event: 'Same measure as the Metropolis jolt/red cue: collapse hit; rotation slows, carpet starts to sag' },
  { measure: 45, time: '1:43.33', event: 'DESCENT at 113 BPM: SLOW COLLAPSE; ceiling tiles drop, freezers tilt open, warm and cold light mix' },
  { measure: 65, time: '2:25.01', event: 'OVERDRIVE at 225 BPM, same measure as the Metropolis pump cue: VIOLENT REASSEMBLY; all rings phase, cubicle slams, warm/cold strobe' },
  { measure: 89, time: '3:00.55', event: 'REPRISE: PEAK CHAOS; dominance cycle starts (hotel, then switches every 4 measures)' },
  { measure: 106, time: '3:33.88', event: 'REFRACTURE: office crashes in as dominant; rooms slide and lift' },
  { measure: 134, time: '4:43.21', event: 'ECLIPSE: gravity flips (office ceiling becomes floor); motion slows to 113 BPM; tumbling furniture' },
  { measure: 154, time: '5:25.56', event: 'SHATTER at 225 BPM: RETURN; hotel tries to lock back every 4 measures and fails' },
  { measure: 177, time: '5:59.43', event: 'CODA at 180 BPM: all three environments collapse inward and shatter' },
  { measure: 178, time: '6:02.10', event: 'Final held chord (90 BPM): reset to a more broken opening hotel corridor' }
];
