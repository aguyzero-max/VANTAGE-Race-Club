// Mission definitions. Add new events here; MissionDatabase, UI, validation and rewards pick them up.
// Time-style medals are in milliseconds and lower is better.
// Score-style medals (drift / topSpeed / musicScore) are higher-is-better.

export const MISSIONS = [
  {
    id: 'ta_metropolis_first_light', name: 'First Light', category: 'time_attack', difficulty: 'beginner',
    description: 'Your first lap of the night district. Learn the line, stay off the barriers and post a clean two-lap time.',
    track: 'metropolis', laps: 2, scoreType: 'time',
    vehicleRestrictions: { classes: ['street'], minimumVPI: 200, maximumVPI: 360 },
    recommendedVPI: 290,
    medals: { bronze: 88000, silver: 82000, gold: 77000 },
    rewards: { bronze: 400, silver: 900, gold: 1800 }, vxp: 70, unlock: {}, featured: true
  },
  {
    id: 'ta_coastline_sunset_line', name: 'Sunset Line', category: 'time_attack', difficulty: 'amateur',
    description: 'A relaxed run down the coast highway. Use the opening straight, then carry momentum through the cliff sweepers.',
    track: 'coastline', laps: 2, scoreType: 'time',
    vehicleRestrictions: { classes: ['street', 'sport'], maximumVPI: 520 },
    recommendedVPI: 430,
    medals: { bronze: 104000, silver: 95000, gold: 88500 },
    rewards: { bronze: 550, silver: 1200, gold: 2200 }, vxp: 85, unlock: { completedMissions: 1 }
  },
  {
    id: 'metropolis_speed_trial_01', name: 'Metropolis Speed Trial', category: 'time_attack', difficulty: 'advanced',
    description: 'A Super-class test on the tightest line in the city. VPI is capped to keep the field honest.',
    track: 'metropolis', laps: 2, scoreType: 'time',
    vehicleRestrictions: { classes: ['super'], minimumVPI: 550, maximumVPI: 699 },
    recommendedVPI: 640,
    medals: { bronze: 72000, silver: 68000, gold: 64500 },
    rewards: { bronze: 700, silver: 1500, gold: 2800 }, vxp: 120, unlock: { completedMissions: 2 }, featured: true
  },
  {
    id: 'drift_industrial_loading_bay', name: 'Loading Bay Slide', category: 'drift', difficulty: 'intermediate',
    description: 'Build drift score through the freight terminal. Muscle cars and purpose-built drift machines are welcome. Finish inside the time limit.',
    track: 'industrial', laps: 2, scoreType: 'drift', timeLimitMs: 140000,
    vehicleRestrictions: { classes: ['drift', 'muscle'], maximumVPI: 520 },
    recommendedVPI: 410,
    medals: { bronze: 1200, silver: 2200, gold: 3500 },
    rewards: { bronze: 600, silver: 1300, gold: 2500 }, vxp: 110, unlock: { completedMissions: 1 }
  },
  {
    id: 'speed_coastline_topspeed', name: 'Coastal Ton', category: 'speed', difficulty: 'amateur',
    description: 'Reach a target speed anywhere on the coast highway. Smooth steering and a late brake matter more than bravery.',
    track: 'coastline', laps: 2, scoreType: 'topSpeed',
    vehicleRestrictions: { classes: ['sport', 'muscle', 'super'], minimumVPI: 380, maximumVPI: 640 },
    recommendedVPI: 480,
    medals: { bronze: 205, silver: 220, gold: 235 },
    rewards: { bronze: 500, silver: 1100, gold: 2100 }, vxp: 90, unlock: {}
  },
  {
    id: 'precision_future_clean_room', name: 'Clean Room', category: 'precision', difficulty: 'advanced',
    description: 'One touch of the barrier ends the run. Keep the car inside the white lines for two flawless laps of the flagship circuit.',
    track: 'future', laps: 2, scoreType: 'time', maxCollisions: 0, failOnCollision: true,
    vehicleRestrictions: { classes: [], minimumVPI: 450, maximumVPI: 720 },
    recommendedVPI: 620,
    medals: { bronze: 82000, silver: 75000, gold: 70500 },
    rewards: { bronze: 750, silver: 1600, gold: 3000 }, vxp: 130, unlock: { completedMissions: 2 }
  },
  {
    id: 'precision_mountain_apex', name: 'Apex Discipline', category: 'precision', difficulty: 'intermediate',
    description: 'A narrow mountain pass with no room for mistakes. Any contact invalidates the run, so brake early and turn once.',
    track: 'mountain', laps: 2, scoreType: 'time', maxCollisions: 0, failOnCollision: true,
    vehicleRestrictions: { classes: ['sport', 'super', 'drift'], minimumVPI: 350, maximumVPI: 680 },
    recommendedVPI: 500,
    medals: { bronze: 83000, silver: 77000, gold: 72500 },
    rewards: { bronze: 650, silver: 1400, gold: 2600 }, vxp: 120, unlock: { completedMissions: 2 }
  },
  {
    id: 'endurance_future_five', name: 'Future Five', category: 'endurance', difficulty: 'advanced',
    description: 'Five laps around Vantage Circuit. Save the tyres, find a rhythm and do not chase a perfect lap at the cost of the next one.',
    track: 'future', laps: 5, scoreType: 'time',
    vehicleRestrictions: { classes: ['super', 'hyper'], minimumVPI: 500 },
    recommendedVPI: 650,
    medals: { bronze: 185000, silver: 172000, gold: 162000 },
    rewards: { bronze: 900, silver: 1900, gold: 3500 }, vxp: 170, unlock: { completedMissions: 3 }
  },
  {
    id: 'endurance_industrial_night_shift', name: 'Night Shift', category: 'endurance', difficulty: 'intermediate',
    description: 'Five laps of the docklands on a long evening. Consistency wins; a VPI cap of 700 keeps the race about driving.',
    track: 'industrial', laps: 5, scoreType: 'time',
    vehicleRestrictions: { classes: [], maximumVPI: 700 },
    recommendedVPI: 500,
    medals: { bronze: 205000, silver: 192000, gold: 183000 },
    rewards: { bronze: 800, silver: 1700, gold: 3200 }, vxp: 160, unlock: { completedMissions: 2 }
  },
  {
    id: 'class_street_league_final', name: 'Street League Final', category: 'class_specific', difficulty: 'intermediate',
    description: 'Three laps, Street class only. No power advantage, no excuses. This is where smooth lines beat big numbers.',
    track: 'metropolis', laps: 3, scoreType: 'time',
    vehicleRestrictions: { classes: ['street'], minimumVPI: 200, maximumVPI: 360 },
    recommendedVPI: 300,
    medals: { bronze: 116000, silver: 109000, gold: 104500 },
    rewards: { bronze: 700, silver: 1500, gold: 2900 }, vxp: 150, unlock: { completedMissions: 2 }, badge: 'STREET'
  },
  {
    id: 'class_muscle_big_block', name: 'Big Block Run', category: 'class_specific', difficulty: 'amateur',
    description: 'Muscle class only. Use the torque out of the slow corners and let the long legs pull on the coast straight.',
    track: 'coastline', laps: 2, scoreType: 'topSpeed',
    vehicleRestrictions: { classes: ['muscle'], minimumVPI: 340, maximumVPI: 520 },
    recommendedVPI: 430,
    medals: { bronze: 215, silver: 228, gold: 240 },
    rewards: { bronze: 650, silver: 1300, gold: 2400 }, vxp: 120, unlock: { completedMissions: 1 }, badge: 'MUSCLE'
  },
  {
    id: 'class_supercar_sprint', name: 'Supercar Sprint', category: 'class_specific', difficulty: 'advanced',
    description: 'Super class, VPI 520 to 699. High grip and high speed make the difference on the future circuit.',
    track: 'future', laps: 2, scoreType: 'time',
    vehicleRestrictions: { classes: ['super'], minimumVPI: 520, maximumVPI: 699 },
    recommendedVPI: 630,
    medals: { bronze: 76000, silver: 70000, gold: 66500 },
    rewards: { bronze: 800, silver: 1700, gold: 3100 }, vxp: 160, unlock: { completedMissions: 3 }, badge: 'SUPER'
  },
  {
    id: 'class_drift_sector_nine', name: 'Drift Sector 9', category: 'class_specific', difficulty: 'advanced',
    description: 'Drift class only. Link the docklands corners for a huge score. Handbrake early, hold the angle, unwind smoothly.',
    track: 'industrial', laps: 2, scoreType: 'drift', timeLimitMs: 135000,
    vehicleRestrictions: { classes: ['drift'], minimumVPI: 340, maximumVPI: 540 },
    recommendedVPI: 430,
    medals: { bronze: 1800, silver: 3200, gold: 4800 },
    rewards: { bronze: 850, silver: 1800, gold: 3300 }, vxp: 170, unlock: { completedMissions: 3 }, badge: 'DRIFT'
  },
  {
    id: 'class_hyper_velocity', name: 'Hyper Velocity', category: 'class_specific', difficulty: 'expert',
    description: 'Hyper class only. Reach an outrageous speed on the Vantage Circuit straight. Keep it together when the braking zone arrives.',
    track: 'future', laps: 2, scoreType: 'topSpeed',
    vehicleRestrictions: { classes: ['hyper'], minimumVPI: 700 },
    recommendedVPI: 760,
    medals: { bronze: 275, silver: 292, gold: 310 },
    rewards: { bronze: 1000, silver: 2200, gold: 4000 }, vxp: 210, unlock: { completedMissions: 4 }, badge: 'HYPER'
  },
  {
    id: 'special_project_solstice', name: 'Project Solstice', category: 'special', difficulty: 'expert',
    description: 'An invitational for the Solstice 01 electric prototype. Three laps of the flagship circuit, one gear, no hiding.',
    track: 'future', laps: 3, scoreType: 'time',
    vehicleRestrictions: { classes: ['special'], vehicleId: 'solstice_01' },
    recommendedVPI: 768,
    medals: { bronze: 108000, silver: 101000, gold: 96000 },
    rewards: { bronze: 1200, silver: 2600, gold: 4800 }, vxp: 240, unlock: { completedMissions: 5 }, badge: 'SOLSTICE'
  },
  {
    id: 'special_vpi_five_hundred_club', name: 'VPI 500 Club', category: 'special', difficulty: 'advanced',
    description: 'Any class, but the VPI window is tight: 500 to 600. Build a balanced car and prove that pace is not about the biggest number.',
    track: 'mountain', laps: 2, scoreType: 'time',
    vehicleRestrictions: { classes: [], minimumVPI: 500, maximumVPI: 600 },
    recommendedVPI: 550,
    medals: { bronze: 78000, silver: 72500, gold: 68500 },
    rewards: { bronze: 900, silver: 1900, gold: 3600 }, vxp: 190, unlock: { completedMissions: 4 }, badge: 'BALANCED'
  },
  {
    id: 'music_rally_tabloid_001', name: 'TabloidJargonPress', category: 'music_rally', difficulty: 'beginner',
    description: 'Race the night district while TabloidJargonPress drives the light show. Hold speed, collect checkpoints and build a Music Rally score before the final measure.',
    track: 'metropolis', laps: 99, scoreType: 'musicScore',
    audio: 'tabloidjargonpress', bpm: 133, timeSignature: [4, 4], beatOffset: 0, rallyMeasures: 40,
    vehicleRestrictions: { classes: [] },
    recommendedVPI: 450,
    medals: { bronze: 5500, silver: 7500, gold: 9500 },
    rewards: { bronze: 600, silver: 1400, gold: 3000 }, vxp: 140, unlock: {}, featured: true,
    musicNote: 'AUDIO ASSET MISSING — running on the live beat clock. Add public/audio/tabloidjargonpress.ogg (or .mp3) to enable the supplied soundtrack.'
  },
  {
    id: 'music_rally_shattering_001', name: 'The Shattering Circle', category: 'music_rally', difficulty: 'expert',
    description: 'Race the night district while The Shattering Circle (Heaven Pierce Her, ULTRAKILL Fraud OST) drives the light show through 14 time signatures and tempos from 90 to 225 BPM. Hold speed, collect checkpoints and build a Music Rally score before the final measure.',
    track: 'metropolis', laps: 99, scoreType: 'musicScore',
    audio: 'theshatteringcircle', bpm: 180, timeSignature: [15, 8], beatOffset: 0, rallyMeasures: 179,
    vehicleRestrictions: { classes: [] },
    recommendedVPI: 500,
    medals: { bronze: 26000, silver: 36000, gold: 48000 },
    rewards: { bronze: 2400, silver: 5200, gold: 9000 }, vxp: 320, unlock: {}, featured: true,
    musicNote: 'Supplied soundtrack: public/audio/theshatteringcircle.ogg. Beat grid measured from the song MIDI: 179 measures, 0:00 to 6:03, 14 time signatures, 90 to 225 BPM.'
  },
  {
    // Alternate track for The Shattering Circle: the Fraud Layer visualizer (hotel / office / supermarket).
    // Exclusive option: the 'fraud' track is hidden from Time Attack and no other mission uses it.
    id: 'music_rally_shattering_fraud_001', name: 'The Shattering Circle // Fraud Layer', category: 'music_rally', difficulty: 'expert',
    description: 'Exclusive alternate track for The Shattering Circle. Race a circular hotel corridor whose doors open into pocket office floors and supermarket aisles. Rooms slide, rotate, flip and break on the song’s section and tempo markers; the camera stays calm while the Fraud layer tears itself apart.',
    track: 'fraud', laps: 99, scoreType: 'musicScore',
    audio: 'theshatteringcircle', bpm: 180, timeSignature: [15, 8], beatOffset: 0, rallyMeasures: 179,
    exclusive: true, exclusiveTo: 'theshatteringcircle',
    vehicleRestrictions: { classes: [] },
    recommendedVPI: 500,
    medals: { bronze: 26000, silver: 36000, gold: 48000 },
    rewards: { bronze: 2400, silver: 5200, gold: 9000 }, vxp: 320, unlock: {}, featured: false,
    musicNote: 'Same supplied soundtrack and beat grid as The Shattering Circle (179 measures, 0:00 to 6:03, 90 to 225 BPM). Scene events follow the section and tempo markers; see README for the timestamp table.'
  }
];

export const MISSION_BY_ID = Object.fromEntries(MISSIONS.map(m => [m.id, m]));

export const MEDAL_RANK = { none: 0, bronze: 1, silver: 2, gold: 3 };
export const MEDAL_LABEL = { none: 'FINISH', bronze: 'BRONZE', silver: 'SILVER', gold: 'GOLD' };
