// Expandable music database for Music Rally.
//
// To add a song:
//   1. Put the audio file in public/audio/.
//   2. Add an entry below with its BPM, time signature, offset and section markers.
//   3. Add a mission in missions.js that references the song id and the measure count.
//
// beatIntervalMs = 60000 / bpm. Measures and beats are always calculated from these values.
// Nothing in Music Rally is tied to one song or to 4/4 time.

export const MUSIC_TRACKS = [
  {
    id: 'tabloidjargonpress',
    title: 'TabloidJargonPress',
    file: 'audio/tabloidjargonpress.mp3',
    // Preload checks each path in order. Add the supplied file at one of these paths;
    // OGG is preferred when present.
    files: ['audio/tabloidjargonpress.ogg', 'audio/tabloidjargonpress.mp3'],
    // The soundtrack file has not been supplied with the project yet.
    // The game detects this and clearly labels the mission as running on the beat clock.
    supplied: false,
    bpm: 133,
    timeSignature: [4, 4],
    beatOffset: 0,
    bpmChanges: [],
    // Visual section markers, expressed in measures from the start of the rally.
    // Replace these with the real arrangement markers when the final audio is supplied.
    sections: [
      { name: 'IGNITION',   startMeasure: 0,  accent: '#39c6ff', energy: 0.55 },
      { name: 'ACCELERATE', startMeasure: 8,  accent: '#ff9a1f', energy: 0.75 },
      { name: 'OVERDRIVE',  startMeasure: 20, accent: '#ff3bd4', energy: 1.0 },
      { name: 'AFTERGLOW',  startMeasure: 34, accent: '#f6c453', energy: 0.7 }
    ],
    defaultRallyMeasures: 40
  }
];

export const MUSIC_BY_ID = Object.fromEntries(MUSIC_TRACKS.map(m => [m.id, m]));
