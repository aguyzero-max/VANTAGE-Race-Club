// Central tuning file. Change these values to rebalance the game without touching gameplay code.

export const CONFIG = {
  saveKey: 'vantage-race-club.save.v1',
  startingCredits: 5000,

  vpi: {
    // Weights must add up to 1.0.
    weights: {
      acceleration: 0.20,
      topSpeed: 0.20,
      cornering: 0.20,
      braking: 0.15,
      grip: 0.15,
      powerToWeight: 0.10
    },
    scale: { intercept: 100, multiplier: 8.8, min: 100, max: 1000 },
    ranges: {
      acceleration: [4.5, 22.0],   // m/s^2
      topSpeed: [150, 430],        // km/h
      braking: [14, 52],           // m/s^2
      grip: [6.5, 14.5],           // lateral damping
      powerToWeight: [60, 750],    // kW per tonne
      steeringSensitivity: [0.75, 1.25],
      steeringResponse: [4.5, 12.5],
      downforce: [0.2, 2.4]
    },
    corneringWeights: { steeringSensitivity: 0.35, steeringResponse: 0.20, grip: 0.25, downforce: 0.20 }
  },

  // Tier limits are inclusive lower bounds. Change them freely; the VPI formula stays the same.
  tiers: [
    { id: 'E',  min: 100, max: 199,  label: 'Entry',        color: '#8b929c' },
    { id: 'D',  min: 200, max: 299,  label: 'Basic',        color: '#4ea8ff' },
    { id: 'C',  min: 300, max: 399,  label: 'Intermediate', color: '#43d68a' },
    { id: 'B',  min: 400, max: 499,  label: 'Sport',        color: '#f2dc4b' },
    { id: 'A',  min: 500, max: 599,  label: 'High',         color: '#ff9838' },
    { id: 'S',  min: 600, max: 699,  label: 'Super',        color: '#ff4d5f' },
    { id: 'SS', min: 700, max: 799,  label: 'Extreme',      color: '#b06cff' },
    { id: 'X',  min: 800, max: 899,  label: 'Experimental', color: '#3ce8ff' },
    { id: 'X+', min: 900, max: 1000, label: 'Maximum',      color: '#ffd66b' }
  ],

  xpLevels: [
    { level: 1,  name: 'New Arrival', xp: 0 },
    { level: 2,  name: 'Familiar',    xp: 120 },
    { level: 3,  name: 'Experienced', xp: 320 },
    { level: 4,  name: 'Skilled',     xp: 650 },
    { level: 5,  name: 'Proven',      xp: 1100 },
    { level: 6,  name: 'Advanced',    xp: 1700 },
    { level: 7,  name: 'Specialist',  xp: 2500 },
    { level: 8,  name: 'Expert',      xp: 3500 },
    { level: 9,  name: 'Master',      xp: 4800 },
    { level: 10, name: 'Elite',       xp: 6500 }
  ],

  // Each upgrade stage applies its effect per level. Costs rise with each stage.
  upgrades: {
    engine:       { name: 'Engine',        tag: 'Power',      baseCost: 700, maxLevel: 3, effect: { accel: 0.45, powerPct: 0.07, topSpeedPct: 0.012 } },
    transmission: { name: 'Transmission',  tag: 'Shift',      baseCost: 550, maxLevel: 3, effect: { accel: 0.30, topSpeedPct: 0.015, steeringResponse: 0.15 } },
    tires:        { name: 'Tires',         tag: 'Traction',   baseCost: 500, maxLevel: 3, effect: { grip: 0.38, braking: 1.0, driftGrip: 0.04 } },
    suspension:   { name: 'Suspension',    tag: 'Response',   baseCost: 450, maxLevel: 3, effect: { steeringResponse: 0.45, steeringSensitivity: 0.015, grip: 0.12, driftGrip: 0.04 } },
    brakes:       { name: 'Brakes',        tag: 'Stopping',   baseCost: 400, maxLevel: 3, effect: { braking: 1.7, mass: 8 } },
    weight:       { name: 'Weight Cut',    tag: 'Agility',    baseCost: 800, maxLevel: 3, effect: { massPct: -0.035, accel: 0.28, grip: 0.12, steeringResponse: 0.12, driftGrip: 0.03, downforce: -0.03 } },
    aero:         { name: 'Aerodynamics',  tag: 'Downforce',  baseCost: 750, maxLevel: 3, effect: { downforce: 0.22, topSpeedPct: 0.008, dragPct: -0.025, mass: 6 } },
    drivetrain:   { name: 'Drivetrain',    tag: 'Drift',      baseCost: 600, maxLevel: 3, effect: { accel: 0.25, driftGrip: -0.10, driftStrength: 0.07, driftInit: 0.03, steeringSensitivity: 0.008 } }
  },

  paints: [
    { id: 'electric', name: 'Electric Blue',  hex: '#1f8fff', metalness: 0.72, roughness: 0.22, level: 0 },
    { id: 'circuit',  name: 'Circuit White',  hex: '#e8edf2', metalness: 0.55, roughness: 0.2,  level: 0 },
    { id: 'ember',    name: 'Ember Red',      hex: '#e5323f', metalness: 0.7,  roughness: 0.22, level: 0 },
    { id: 'graphite', name: 'Graphite',       hex: '#252b33', metalness: 0.82, roughness: 0.26, level: 0 },
    { id: 'sunburst', name: 'Sunburst',       hex: '#ff9a1f', metalness: 0.68, roughness: 0.24, level: 0 },
    { id: 'volt',     name: 'Volt Yellow',    hex: '#f2dc4b', metalness: 0.7,  roughness: 0.22, level: 0 },
    { id: 'violet',   name: 'Ultra Violet',   hex: '#b06cff', metalness: 0.76, roughness: 0.2,  level: 0 },
    { id: 'teal',     name: 'Ion Teal',       hex: '#3cffdf', metalness: 0.78, roughness: 0.19, level: 0 },
    { id: 'rose',     name: 'Pulse Rose',     hex: '#ff3bd4', metalness: 0.76, roughness: 0.2,  level: 0 },
    { id: 'chrome',   name: 'Liquid Chrome',  hex: '#cdd7e2', metalness: 1.0,  roughness: 0.08, level: 3 },
    { id: 'plasma',   name: 'Neon Plasma',    hex: '#ff3bd4', metalness: 0.82, roughness: 0.18, level: 5 },
    { id: 'gold',     name: 'Forged Gold',    hex: '#e7b34c', metalness: 0.96, roughness: 0.14, level: 8 }
  ],

  // Time Attack medal thresholds on each track are written for Sport class.
  // Other classes scale them here so a Street car and a Hyper car both have a fair target.
  trackMedalFactor: { street: 1.08, sport: 1.0, muscle: 1.05, super: 0.94, hyper: 0.87, drift: 1.02, special: 0.85 },

  classAccent: {
    street: '#38b6ff', sport: '#f4f7fb', muscle: '#ff7a1a', super: '#ff3b4e',
    hyper: '#b06cff', drift: '#ff3bd4', special: '#3cffdf'
  },

  difficulty: {
    beginner:     { label: 'Beginner',     level: 1, color: '#43d68a' },
    amateur:      { label: 'Amateur',      level: 2, color: '#4ea8ff' },
    intermediate: { label: 'Intermediate', level: 3, color: '#f2dc4b' },
    advanced:     { label: 'Advanced',     level: 4, color: '#ff9838' },
    expert:       { label: 'Expert',       level: 5, color: '#ff4d5f' }
  },

  categories: {
    time_attack:     { label: 'Time Attack',     short: 'TA',  description: 'Beat the clock and set a clean lap.' },
    drift:           { label: 'Drift',           short: 'DR',  description: 'Carry angle and build a drift score.' },
    speed:           { label: 'Speed',           short: 'SPD', description: 'Find top speed and hold your nerve.' },
    precision:       { label: 'Precision',       short: 'PRC', description: 'Clean driving. No contact.' },
    endurance:       { label: 'Endurance',       short: 'END', description: 'Multiple laps. Consistent pace.' },
    music_rally:     { label: 'Music Rally',     short: 'MR',  description: 'Race to the rhythm of the soundtrack.' },
    class_specific:  { label: 'Class Series',    short: 'CLS', description: 'Events built for one vehicle class.' },
    special:         { label: 'Special Events',  short: 'SPC', description: 'Invitational and experimental runs.' }
  },

  rewards: {
    timeAttackBase: 180,
    timeAttackCumulative: [0, 150, 350, 700],
    timeAttackPersonalBest: 75,
    timeAttackVxpBase: 45,
    missionPersonalBestCredits: 60,
    vxp: { finish: 40, bronze: 20, silver: 40, gold: 80, personalBest: 30, clean: 15 }
  },

  defaultSettings: {
    // dynamicResolution (2.0): with resolution 'auto', lower the 3D render scale in heavy scenes.
    graphics: { resolution: 'auto', dynamicResolution: true, windowMode: 'windowed', vsync: true, fpsLimit: 0, shadows: 'high', reflections: 'high', textures: 'high', effects: 'high', antialiasing: true },
    audio: { master: 0.8, music: 0.55, engine: 0.7, environment: 0.55, ui: 0.7 },
    // impactFlash (2.0): edge flashes for contact, GO, checkpoints and best laps.
    gameplay: { steeringSensitivity: 1.0, cameraSensitivity: 1.0, cameraDistance: 6.6, cameraShake: 0.6, fov: 64, impactFlash: true, vibration: true },
    controls: { deadzone: 0.14, steerCurve: 1.35, keyboard: { throttle: 'KeyW', brake: 'KeyS', left: 'KeyA', right: 'KeyD', handbrake: 'Space', reset: 'KeyR' } }
  }
};

export const KEYBOARD_ACTIONS = [
  { id: 'throttle', label: 'Throttle' },
  { id: 'brake', label: 'Brake / Reverse' },
  { id: 'left', label: 'Steer Left' },
  { id: 'right', label: 'Steer Right' },
  { id: 'handbrake', label: 'Handbrake' },
  { id: 'reset', label: 'Reset to Track' }
];
