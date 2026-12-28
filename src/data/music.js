// Expandable music database for Music Rally.
//
// To add a song:
//   1. Put the audio file in public/audio/.
//   2. Add an entry below. For a song with a fixed tempo and time signature use `bpm`,
//      `timeSignature`, `beatOffset` and optionally `bpmChanges`. For a song that changes
//      BPM and/or time signature, run `node scripts/midi-timeline.mjs song.mid` and paste the
//      printed `timeline` into the entry: one line per BPM or time-signature change with its
//      playback time in seconds. `music.js` + `missions.js` (rallyMeasures) are all the game
//      needs; BeatSynchronizer derives beats, measures, sections and mission length.
//   3. Add a mission in missions.js that references the song id and the measure count.
//
// One beat (pulse) is the denominator note of the active signature (an eighth in x/8, a
// quarter in x/4) and a measure holds the numerator's worth of beats. `bpm` is always the
// quarter-note tempo from the score. Nothing in Music Rally is tied to one song or to 4/4.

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
  },
  {
    id: 'theshatteringcircle',
    title: 'The Shattering Circle',
    subtitle: 'Heaven Pierce Her · ULTRAKILL Fraud OST',
    file: 'audio/theshatteringcircle.ogg',
    files: ['audio/theshatteringcircle.ogg'],
    supplied: true,
    // Opening metre and tempo. The full metrical map is in `timeline` below.
    bpm: 180,
    bpmLabel: '90–225 BPM',
    timeSignature: [15, 8],
    beatOffset: 0,
    bpmChanges: [],
    // Metrical map measured from the supplied MIDI file (480 PPQ, format 1) with
    // scripts/midi-timeline.mjs. One entry at every BPM or time-signature change:
    //   t   = playback position in seconds (the audio starts at 0.000 s on bar 1)
    //   bpm = quarter-note tempo at that point
    //   sig = [numerator, denominator]
    // 179 measures, 0.000–363.429 s; the audio file rings out to 381.3 s after the last bar.
    // The score prints 45/8 in the bars where the MIDI and the audio play 15/8 (same notes,
    // same 2.5 s bar length at 180 BPM), so the game follows the MIDI/audio values.
    timeline: [
      { t: 0.0000, bpm: 180, sig: [15, 8] },      // bar 1
      { t: 20.0000, bpm: 180, sig: [5, 4] },      // bar 9
      { t: 33.3333, bpm: 180, sig: [15, 8] },     // bar 17 (repeat passage, played 8 bars)
      { t: 53.3333, bpm: 180, sig: [11, 4] },     // bar 25
      { t: 56.9999, bpm: 180, sig: [9, 4] },      // bar 26
      { t: 59.9999, bpm: 180, sig: [11, 4] },     // bar 27
      { t: 67.3333, bpm: 180, sig: [6, 4] },      // bar 29
      { t: 73.3333, bpm: 180, sig: [8, 4] },      // bar 32
      { t: 75.9999, bpm: 180, sig: [5, 4] },      // bar 33
      { t: 77.6666, bpm: 180, sig: [6, 4] },      // bar 34
      { t: 81.6666, bpm: 180, sig: [8, 4] },      // bar 36
      { t: 84.3332, bpm: 180, sig: [13, 8] },     // bar 37
      { t: 86.4999, bpm: 180, sig: [14, 8] },     // bar 38
      { t: 88.8332, bpm: 180, sig: [13, 8] },     // bar 39
      { t: 90.9999, bpm: 180, sig: [15, 8] },     // bar 40
      { t: 93.4999, bpm: 180, sig: [13, 8] },     // bar 41
      { t: 95.6666, bpm: 180, sig: [14, 8] },     // bar 42
      { t: 97.9999, bpm: 180, sig: [13, 8] },     // bar 43
      { t: 100.1666, bpm: 180, sig: [15, 8] },    // bar 44
      { t: 102.6666, bpm: 180, sig: [2, 4] },     // bar 45
      { t: 103.3332, bpm: 113, sig: [4, 4] },     // bar 46
      { t: 120.3244, bpm: 113, sig: [7, 8] },     // bar 54
      { t: 122.1828, bpm: 113, sig: [5, 8] },     // bar 55
      { t: 123.5102, bpm: 113, sig: [7, 8] },     // bar 56
      { t: 125.3687, bpm: 113, sig: [5, 8] },     // bar 57
      { t: 126.6961, bpm: 113, sig: [7, 8] },     // bar 58
      { t: 128.5545, bpm: 113, sig: [5, 8] },     // bar 59
      { t: 129.8819, bpm: 113, sig: [7, 8] },     // bar 60
      { t: 131.7403, bpm: 113, sig: [6, 8] },     // bar 61
      { t: 133.3333, bpm: 113, sig: [11, 8] },    // bar 62
      { t: 145.0147, bpm: 225, sig: [13, 8] },    // bar 66
      { t: 158.8814, bpm: 225, sig: [5, 4] },     // bar 74
      { t: 178.8814, bpm: 180, sig: [5, 4] },     // bar 89
      { t: 180.5481, bpm: 180, sig: [15, 8] },    // bar 90 (reprise)
      { t: 200.5480, bpm: 180, sig: [5, 4] },     // bar 98
      { t: 213.8814, bpm: 180, sig: [15, 8] },    // bar 106
      { t: 233.8813, bpm: 180, sig: [11, 4] },    // bar 114
      { t: 237.5480, bpm: 180, sig: [9, 4] },     // bar 115
      { t: 240.5480, bpm: 180, sig: [11, 4] },    // bar 116
      { t: 247.8813, bpm: 180, sig: [6, 4] },     // bar 118
      { t: 253.8813, bpm: 180, sig: [8, 4] },     // bar 121
      { t: 256.5480, bpm: 180, sig: [5, 4] },     // bar 122
      { t: 258.2147, bpm: 180, sig: [6, 4] },     // bar 123
      { t: 262.2146, bpm: 180, sig: [8, 4] },     // bar 125
      { t: 264.8813, bpm: 180, sig: [13, 8] },    // bar 126
      { t: 267.0480, bpm: 180, sig: [14, 8] },    // bar 127
      { t: 269.3813, bpm: 180, sig: [13, 8] },    // bar 128
      { t: 271.5480, bpm: 180, sig: [15, 8] },    // bar 129
      { t: 274.0480, bpm: 180, sig: [13, 8] },    // bar 130
      { t: 276.2146, bpm: 180, sig: [14, 8] },    // bar 131
      { t: 278.5480, bpm: 180, sig: [13, 8] },    // bar 132
      { t: 280.7146, bpm: 180, sig: [15, 8] },    // bar 133
      { t: 283.2146, bpm: 180, sig: [2, 4] },     // bar 134
      { t: 283.8813, bpm: 113, sig: [4, 4] },     // bar 135
      { t: 300.8725, bpm: 113, sig: [7, 8] },     // bar 143
      { t: 302.7309, bpm: 113, sig: [5, 8] },     // bar 144
      { t: 304.0583, bpm: 113, sig: [7, 8] },     // bar 145
      { t: 305.9167, bpm: 113, sig: [5, 8] },     // bar 146
      { t: 307.2441, bpm: 113, sig: [7, 8] },     // bar 147
      { t: 309.1026, bpm: 113, sig: [5, 8] },     // bar 148
      { t: 310.4300, bpm: 113, sig: [7, 8] },     // bar 149
      { t: 312.2884, bpm: 113, sig: [6, 8] },     // bar 150
      { t: 313.8813, bpm: 113, sig: [11, 8] },    // bar 151
      { t: 325.5628, bpm: 225, sig: [13, 8] },    // bar 155
      { t: 339.4294, bpm: 225, sig: [5, 4] },     // bar 163
      { t: 359.4295, bpm: 180, sig: [5, 4] },     // bar 178
      { t: 362.0961, bpm: 90, sig: [5, 4] },      // final held chord slows down
      { t: 363.4281, bpm: 180, sig: [5, 4] }      // end of bar 179
    ],
    endTime: 363.4288,
    // Visual section markers, expressed in measures from the start of the rally.
    sections: [
      { name: 'IGNITION',   startMeasure: 0,   accent: '#39c6ff', energy: 0.8 },
      { name: 'ORBIT',      startMeasure: 8,   accent: '#5c8cff', energy: 0.7 },
      { name: 'RETURN',     startMeasure: 16,  accent: '#ff4fa3', energy: 0.9 },
      { name: 'FRACTURE',   startMeasure: 24,  accent: '#ff9a1f', energy: 0.95 },
      { name: 'DESCENT',    startMeasure: 44,  accent: '#8f7bff', energy: 0.65 },
      { name: 'OVERDRIVE',  startMeasure: 65,  accent: '#ff3bd4', energy: 1.0 },
      { name: 'REPRISE',    startMeasure: 89,  accent: '#39c6ff', energy: 0.85 },
      { name: 'REFRACTURE', startMeasure: 106, accent: '#ff9a1f', energy: 0.95 },
      { name: 'ECLIPSE',    startMeasure: 134, accent: '#8f7bff', energy: 0.65 },
      { name: 'SHATTER',    startMeasure: 154, accent: '#f6c453', energy: 0.95 }
    ],
    // Environmental show (see systems/RallyShow.js). Building lights follow the section colour
    // for the whole song; these cues add the scripted city events. Measures are 0-based
    // (bar = measure + 1).
    show: {
      red: '#ff1628',
      cues: [
        // Bars 37-44, 84.33 s - 102.67 s (about 1:24 to 1:43): the 13/8, 14/8 and 15/8 run
        // inside FRACTURE that leads into DESCENT. Buildings sink and rise in slow waves and
        // flash on the beat; the camera field of view lifts from +2.5 to +8 degrees.
        { fromMeasure: 36, toMeasure: 44, wave: { depth: 0.52, period: 5.0, length: 250, ramp: 2.4 }, flash: 1.0, fov: { from: 2.5, to: 8 }, shakeBeat: 0.1 },
        // DESCENT (bars 45-65, 102.67 s - 145.01 s): the towers jolt back into place with a hop
        // and camera jolt, and the city turns red. The field of view settles back to normal.
        { fromMeasure: 44, toMeasure: 65, red: 1, jolt: 900, fov: 0 },
        // OVERDRIVE (bars 66-89, 145.01 s - 180.55 s): still red, towers pump hard on every
        // quarter-note beat in a wave from the city centre, with stronger light flashes.
        { fromMeasure: 65, toMeasure: 89, red: 1, pump: { depth: 0.62, spread: 1.6 }, flash: 1.3, shake: 0.55, shakeBeat: 0.08 }
        // REPRISE (bar 90, 180.55 s) and the rest of the song have no cue: normal city,
        // tower lights in the section colour.
      ]
    },
    defaultRallyMeasures: 179
  }
];

export const MUSIC_BY_ID = Object.fromEntries(MUSIC_TRACKS.map(m => [m.id, m]));
