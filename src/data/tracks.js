// Track control points are [x, y, z] in metres. Each track is a closed Catmull-Rom loop.
// Medal times are in milliseconds. Change them here; nothing is hardcoded in race code.

// Evenly spaced points on a flat circle (used by the circular Fraud Layer track).
const circlePoints = (radius, count) => Array.from({ length: count }, (_, k) => {
  const a = (k / count) * Math.PI * 2;
  return [Math.round(Math.sin(a) * radius * 100) / 100, 0, Math.round(Math.cos(a) * radius * 100) / 100];
});

export const TRACKS = [
  {
    id: 'metropolis',
    name: 'Metropolis Pulse',
    subtitle: 'Sector 01 // Night District',
    theme: 'metropolis',
    description: 'An elevated sprint through the core of a sleepless megacity. Long sight lines, late neon and a tight technical middle sector.',
    width: 25,
    laps: 2,
    difficulty: 'intermediate',
    accent: '#39c6ff',
    atmosphere: 'Rain-washed asphalt / Electric night',
    musicRally: true,
    medals: { bronze: 80000, silver: 74000, gold: 69000 },
    points: [
      [0, 14, 0], [95, 16, 10], [180, 12, 55], [230, 8, 140], [190, 5, 225],
      [95, 3, 260], [15, 4, 225], [-35, 7, 155], [-70, 13, 80], [-45, 15, 20]
    ],
    checkpoints: [0.16, 0.34, 0.52, 0.70, 0.86]
  },
  {
    id: 'coastline',
    name: 'Coastline Run',
    subtitle: 'Sector 02 // Sunset Highway',
    theme: 'coastline',
    description: 'A high-speed coastal highway that hangs over the ocean. A huge opening straight gives way to fast sweepers and a cliffside return.',
    width: 26,
    laps: 2,
    difficulty: 'amateur',
    accent: '#ff8a4c',
    atmosphere: 'Golden hour / Ocean spray',
    musicRally: true,
    medals: { bronze: 104000, silver: 95000, gold: 89000 },
    points: [
      [0, 15, 0], [140, 18, 0], [270, 20, -40], [370, 18, -130], [380, 14, -250],
      [280, 9, -340], [140, 6, -360], [20, 9, -300], [-60, 12, -200], [-120, 14, -100], [-80, 15, -10]
    ],
    checkpoints: [0.18, 0.36, 0.54, 0.72, 0.88]
  },
  {
    id: 'industrial',
    name: 'Iron District',
    subtitle: 'Sector 03 // Docklands',
    theme: 'industrial',
    description: 'A concrete circuit through a working freight terminal. Heavy stop-go corners reward torque, patience and a clean drift exit.',
    width: 28,
    laps: 2,
    difficulty: 'amateur',
    accent: '#ff9840',
    atmosphere: 'Dusk haze / Furnace orange',
    musicRally: true,
    medals: { bronze: 96000, silver: 86000, gold: 80000 },
    points: [
      [0, 6, 0], [110, 6, 0], [210, 8, -45], [250, 8, -150], [190, 6, -240],
      [60, 4, -250], [-50, 4, -190], [-110, 4, -90], [-70, 5, -15]
    ],
    checkpoints: [0.17, 0.35, 0.53, 0.71, 0.87]
  },
  {
    id: 'mountain',
    name: 'Alpine Ascent',
    subtitle: 'Sector 04 // High Pass',
    theme: 'mountain',
    description: 'A narrow mountain course that climbs through forest and rock. Blind crests, tunnels and a fast plunge back to the start line.',
    width: 22,
    laps: 2,
    difficulty: 'advanced',
    accent: '#ffd08a',
    atmosphere: 'Dawn mist / Pine forest',
    musicRally: true,
    medals: { bronze: 90000, silver: 82000, gold: 76500 },
    points: [
      [0, 24, 0], [80, 26, 35], [135, 31, 115], [95, 38, 195],
      [-15, 44, 215], [-105, 38, 155], [-140, 30, 60], [-90, 25, -10]
    ],
    checkpoints: [0.17, 0.35, 0.53, 0.71, 0.87],
    tunnels: [[0.64, 0.76]]
  },
  {
    id: 'future',
    name: 'Vantage Circuit',
    subtitle: 'Sector 05 // Future Circuit',
    theme: 'future',
    accent: '#40f0ff',
    description: 'The flagship VANTAGE racing facility. Wide, fast and unapologetically modern, with a stadium straight and a sweeping final complex.',
    width: 30,
    laps: 2,
    difficulty: 'intermediate',
    atmosphere: 'Floodlit / Clean energy',
    musicRally: true,
    medals: { bronze: 100000, silver: 92000, gold: 86000 },
    points: [
      [0, 0, 0], [130, 0, 0], [260, 0, 0], [390, 3, 25], [400, 9, 135],
      [335, 15, 250], [200, 16, 335], [50, 12, 340], [-60, 8, 270], [-95, 4, 140], [-50, 1, 45]
    ],
    checkpoints: [0.16, 0.34, 0.52, 0.70, 0.86],
    tunnels: [[0.08, 0.16]]
  },
  {
    // Alternate visualizer track, exclusive to The Shattering Circle Music Rally mission.
    // `exclusive: true` keeps it out of Time Attack and every other event.
    id: 'fraud',
    name: 'Fraud Layer',
    subtitle: 'Anomaly // The Shattering Circle',
    theme: 'fraud',
    accent: '#d0313f',
    description: 'Alternate visualizer circuit exclusive to The Shattering Circle. A circular hotel corridor whose doors open onto pocket office floors and supermarket aisles. Rooms slide, rotate, flip and break in time with the song.',
    width: 24,
    laps: 2,
    difficulty: 'expert',
    atmosphere: 'Hotel / Office / Supermarket — pocket dimensions',
    musicRally: false,
    exclusive: true,
    medals: { bronze: 95000, silver: 88000, gold: 83000 },
    points: circlePoints(160, 24),
    checkpoints: [0.17, 0.35, 0.53, 0.71, 0.87]
  }
];

export const TRACK_BY_ID = Object.fromEntries(TRACKS.map(t => [t.id, t]));
