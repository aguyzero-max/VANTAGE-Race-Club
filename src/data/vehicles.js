// Every vehicle is data-driven. Stats use consistent units:
// accel m/s^2, topSpeed km/h, braking m/s^2, power kW, mass kg,
// grip = lateral damping, driftGrip = lateral damping while sliding (lower = more slide).

export const VEHICLE_CLASSES = [
  { id: 'street',  name: 'Street',  index: 1, tagline: 'Balanced. Forgiving. Quick to learn.', accent: '#38b6ff' },
  { id: 'sport',   name: 'Sport',   index: 2, tagline: 'Sharp road performance with high grip.', accent: '#f4f7fb' },
  { id: 'muscle',  name: 'Muscle',  index: 3, tagline: 'Heavy metal. Huge thrust. Big angles.', accent: '#ff7a1a' },
  { id: 'super',   name: 'Super',   index: 4, tagline: 'Low, fast and built for the apex.', accent: '#ff3b4e' },
  { id: 'hyper',   name: 'Hyper',   index: 5, tagline: 'Extreme speed. Demands precision.', accent: '#b06cff' },
  { id: 'drift',   name: 'Drift',   index: 6, tagline: 'Purpose-built sideways specialists.', accent: '#ff3bd4' },
  { id: 'special', name: 'Special', index: 7, tagline: 'Experimental engineering. No rules.', accent: '#3cffdf' }
];

export const VEHICLES = [
  {
    id: 'falcon_s', name: 'Falcon S', class: 'street', model: 'hatch',
    tagline: 'The everyday hero. Light, honest and happy to be pushed.',
    mass: 1240, power: 132, accel: 6.6, topSpeed: 208, braking: 22,
    steeringSensitivity: 0.98, steeringResponse: 8.5, grip: 9.0,
    driftGrip: 2.9, driftStrength: 1.0, driftInit: 0.8,
    suspensionStiffness: 0.5, suspensionDamping: 0.56, downforce: 0.35, drag: 0.33, gears: 6,
    engineAudio: 'inline4', tireAudio: 'street', paint: '#1f8fff', unlock: { credits: 0 }
  },
  {
    id: 'corsa_line', name: 'Corsa Line', class: 'street', model: 'sedan',
    tagline: 'A tidy four-door with a surprising turn of pace.',
    mass: 1320, power: 156, accel: 7.0, topSpeed: 218, braking: 24,
    steeringSensitivity: 0.96, steeringResponse: 8.0, grip: 9.1,
    driftGrip: 2.85, driftStrength: 1.02, driftInit: 0.82,
    suspensionStiffness: 0.52, suspensionDamping: 0.58, downforce: 0.38, drag: 0.32, gears: 6,
    engineAudio: 'inline4', tireAudio: 'street', paint: '#e8edf2', unlock: { credits: 1600 }
  },
  {
    id: 'apex_gt', name: 'Apex GT', class: 'sport', model: 'coupe',
    tagline: 'The reference point for a quick road car. Precise and planted.',
    mass: 1420, power: 246, accel: 8.8, topSpeed: 272, braking: 29,
    steeringSensitivity: 1.02, steeringResponse: 9.2, grip: 10.2,
    driftGrip: 2.6, driftStrength: 1.08, driftInit: 0.9,
    suspensionStiffness: 0.64, suspensionDamping: 0.68, downforce: 0.85, drag: 0.31, gears: 7,
    engineAudio: 'flat6', tireAudio: 'sport', paint: '#e8edf2', unlock: { credits: 0 }
  },
  {
    id: 'vortex_r', name: 'Vortex R', class: 'sport', model: 'coupe_wide',
    tagline: 'More boost, more wing, more reward for a clean line.',
    mass: 1470, power: 286, accel: 9.5, topSpeed: 288, braking: 31,
    steeringSensitivity: 1.04, steeringResponse: 9.8, grip: 10.5,
    driftGrip: 2.55, driftStrength: 1.1, driftInit: 0.95,
    suspensionStiffness: 0.68, suspensionDamping: 0.72, downforce: 0.95, drag: 0.3, gears: 7,
    engineAudio: 'flat6', tireAudio: 'sport', paint: '#e5323f', unlock: { credits: 4200 }
  },
  {
    id: 'brute_440', name: 'Brute 440', class: 'muscle', model: 'muscle',
    tagline: 'A big heart under a long hood. Rotate it with throttle.',
    mass: 1650, power: 340, accel: 10.2, topSpeed: 264, braking: 29,
    steeringSensitivity: 0.9, steeringResponse: 7.5, grip: 9.1,
    driftGrip: 2.0, driftStrength: 1.25, driftInit: 1.12,
    suspensionStiffness: 0.46, suspensionDamping: 0.48, downforce: 0.4, drag: 0.38, gears: 5,
    engineAudio: 'v8', tireAudio: 'muscle', paint: '#ff9a1f', unlock: { credits: 0 }
  },
  {
    id: 'warhorse', name: 'Warhorse', class: 'muscle', model: 'muscle_lwb',
    tagline: 'Long wheelbase, huge torque and a taste for tyre smoke.',
    mass: 1800, power: 400, accel: 10.9, topSpeed: 284, braking: 31,
    steeringSensitivity: 0.86, steeringResponse: 6.8, grip: 9.0,
    driftGrip: 1.9, driftStrength: 1.32, driftInit: 1.18,
    suspensionStiffness: 0.44, suspensionDamping: 0.46, downforce: 0.36, drag: 0.4, gears: 6,
    engineAudio: 'v8', tireAudio: 'muscle', paint: '#252b33', unlock: { credits: 4800 }
  },
  {
    id: 'stratos_v8', name: 'Stratos V8', class: 'super', model: 'super',
    tagline: 'A mid-engine scalpel with a naturally aspirated scream.',
    mass: 1460, power: 412, accel: 11.4, topSpeed: 322, braking: 36,
    steeringSensitivity: 1.08, steeringResponse: 10.4, grip: 11.6,
    driftGrip: 2.3, driftStrength: 1.12, driftInit: 1.0,
    suspensionStiffness: 0.78, suspensionDamping: 0.82, downforce: 1.45, drag: 0.29, gears: 7,
    engineAudio: 'v8_high', tireAudio: 'super', paint: '#f2dc4b', unlock: { credits: 0 }
  },
  {
    id: 'meridian_sv', name: 'Meridian SV', class: 'super', model: 'super_track',
    tagline: 'Track-biased aero and a chassis that loves late braking.',
    mass: 1380, power: 486, accel: 12.2, topSpeed: 338, braking: 39,
    steeringSensitivity: 1.1, steeringResponse: 10.8, grip: 12.0,
    driftGrip: 2.25, driftStrength: 1.15, driftInit: 1.02,
    suspensionStiffness: 0.84, suspensionDamping: 0.88, downforce: 1.65, drag: 0.28, gears: 7,
    engineAudio: 'v8_high', tireAudio: 'super', paint: '#38b6ff', unlock: { credits: 7500 }
  },
  {
    id: 'valkyrie_x', name: 'Valkyrie X', class: 'hyper', model: 'hyper',
    tagline: 'Road-legal in name only. Brutal pace, razor responses.',
    mass: 1490, power: 760, accel: 14.6, topSpeed: 388, braking: 44,
    steeringSensitivity: 1.12, steeringResponse: 11.2, grip: 12.8,
    driftGrip: 2.45, driftStrength: 1.15, driftInit: 1.05,
    suspensionStiffness: 0.9, suspensionDamping: 0.94, downforce: 2.05, drag: 0.26, gears: 8,
    engineAudio: 'v12', tireAudio: 'hyper', paint: '#c9d4e0', unlock: { credits: 0 }
  },
  {
    id: 'nocturne_one', name: 'Nocturne One', class: 'hyper', model: 'hyper_longtail',
    tagline: 'A longtail missile. The faster it goes, the more it bites.',
    mass: 1340, power: 895, accel: 16.2, topSpeed: 412, braking: 47,
    steeringSensitivity: 1.15, steeringResponse: 11.8, grip: 13.2,
    driftGrip: 2.5, driftStrength: 1.18, driftInit: 1.08,
    suspensionStiffness: 0.94, suspensionDamping: 0.98, downforce: 2.2, drag: 0.25, gears: 8,
    engineAudio: 'v12', tireAudio: 'hyper', paint: '#b06cff', unlock: { credits: 12500 }
  },
  {
    id: 'slide_86', name: 'Slide 86', class: 'drift', model: 'drift',
    tagline: 'Low power, huge angle. The classic way to learn to slide.',
    mass: 1190, power: 238, accel: 8.4, topSpeed: 242, braking: 28,
    steeringSensitivity: 1.12, steeringResponse: 10.5, grip: 8.8,
    driftGrip: 1.05, driftStrength: 1.6, driftInit: 1.25,
    suspensionStiffness: 0.62, suspensionDamping: 0.6, downforce: 0.45, drag: 0.34, gears: 6,
    engineAudio: 'inline4_turbo', tireAudio: 'drift', paint: '#ff3bd4', unlock: { credits: 0 }
  },
  {
    id: 'kaze_r', name: 'Kaze R', class: 'drift', model: 'drift_wide',
    tagline: 'Widebody, big wing and an appetite for long smokey arcs.',
    mass: 1280, power: 360, accel: 9.4, topSpeed: 266, braking: 31,
    steeringSensitivity: 1.16, steeringResponse: 11.2, grip: 9.2,
    driftGrip: 0.92, driftStrength: 1.72, driftInit: 1.32,
    suspensionStiffness: 0.66, suspensionDamping: 0.64, downforce: 0.65, drag: 0.33, gears: 6,
    engineAudio: 'inline4_turbo', tireAudio: 'drift', paint: '#3cffdf', unlock: { credits: 5600 }
  },
  {
    id: 'solstice_01', name: 'Solstice 01', class: 'special', model: 'special_arrow',
    tagline: 'An electric arrow. Instant torque, one gear, zero hesitation.',
    mass: 980, power: 610, accel: 15.4, topSpeed: 365, braking: 43,
    steeringSensitivity: 1.18, steeringResponse: 12.0, grip: 12.4,
    driftGrip: 1.65, driftStrength: 1.2, driftInit: 1.05,
    suspensionStiffness: 0.86, suspensionDamping: 0.9, downforce: 1.9, drag: 0.24, gears: 1,
    engineAudio: 'ev', tireAudio: 'hyper', paint: '#e8edf2', unlock: { credits: 0 }
  },
  {
    id: 'phantom_gtx', name: 'Phantom GTX', class: 'special', model: 'special_proto',
    tagline: 'A closed-canopy prototype. The closest thing to a road missile.',
    mass: 860, power: 820, accel: 18.2, topSpeed: 405, braking: 50,
    steeringSensitivity: 1.2, steeringResponse: 12.5, grip: 13.5,
    driftGrip: 1.55, driftStrength: 1.22, driftInit: 1.1,
    suspensionStiffness: 0.96, suspensionDamping: 1.0, downforce: 2.35, drag: 0.22, gears: 1,
    engineAudio: 'ev', tireAudio: 'hyper', paint: '#3cffdf', unlock: { credits: 18000 }
  }
];

export const VEHICLE_BY_ID = Object.fromEntries(VEHICLES.map(v => [v.id, v]));
export const CLASS_BY_ID = Object.fromEntries(VEHICLE_CLASSES.map(c => [c.id, c]));
