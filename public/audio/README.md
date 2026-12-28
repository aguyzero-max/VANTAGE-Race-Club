# Audio files

Every file listed in `src/data/audio.js` (and the Music Rally entries in `src/data/music.js`)
is fetched and decoded once at boot before the title or menu music starts. Menu tracks are
scheduled on the Web Audio clock, and every hand-over between supplied tracks (track to track
and loop wrap) overlaps the next track 10 ms (0.01 s) over the outgoing tail with an
equal-power crossfade. The supplied files end with a short (about 10–15 ms) fade to silence;
the short overlap blends that fade under the incoming start so each track plays to its
natural end (`MENU_SEAM` in `src/audio/AudioManager.js`).

## Supplied menu music (in `public/audio/menu/`)

| File | Length | Role |
| --- | --- | --- |
| `titleintro.ogg` | 11.87 s | Loops on the title screen while the visitor stays there. |
| `introtransistion.ogg` | 5.94 s | Plays on the first main-menu visit, straight after the current `titleintro` pass finishes. File name kept exactly as supplied. |
| `titlemain.ogg` | 189.65 s | Plays straight after `introtransistion.ogg`, then loops for the rest of the session. |

Sequence rules (implemented in `AudioManager.js`):

1. **Title screen**: `titleintro.ogg` starts as the boot splash text begins to fade out and
   loops forever; each pass starts 10 ms before the previous pass ends, crossfading into it.
   Browsers block sound until the first key press or click; if the browser blocked it at
   splash time, the loop starts on that first input and is already playing if the browser
   allowed autoplay.
2. **First main-menu visit in a session**: pressing Enter lets the current `titleintro` pass
   run to its hand-over boundary. `introtransistion.ogg` starts 10 ms before that pass ends
   (equal-power crossfade), and `titlemain.ogg` starts 10 ms before the transition ends.
   Then `titlemain` loops with the same 10 ms overlap. A `titleintro` pass already queued
   for the hand-over boundary is cancelled, so nothing doubles up.
3. **Later main-menu visits**: `titlemain.ogg` starts directly; the intro sequence is not
   replayed. "First" means the first visit since the page was loaded, not the first visit ever.
4. The intro chain is cancelled (with the room music fade-out) if the player leaves the main
   menu before `titlemain` begins.

A browser that refuses OGG Vorbis (for example older Safari) falls back to the procedural
track. Check the browser console or the Credits screen for the current list.

## Room music (optional, not supplied yet)

Each room (missions, time attack, garage, records, settings, credits) has a slot in
`ROOM_MUSIC` in `src/data/audio.js`. Put a looping file under `public/audio/rooms/` and set:

```js
garage: { label: 'Garage', file: 'audio/rooms/garage.ogg', proc: 'menu' },
```

Until a room has a file, its procedural fallback track plays. This is automatic; no code
changes are needed once the mapping is added.

## Music Rally songs

Add the file under `public/audio/` and list it in `src/data/music.js`. Preload checks each
path in `files` in order. Current songs:

- `theshatteringcircle` — **supplied**: `audio/theshatteringcircle.ogg` (9.2 MB, 381.34 s stereo
  44.1 kHz OGG Vorbis; music runs 0:00–6:03.43, then an 18 s ring-out). Heaven Pierce Her,
  ULTRAKILL Fraud OST. The beat grid is the `timeline` array in `src/data/music.js`: 68 lines
  with playback time in seconds, quarter-note BPM and time signature at every change (179
  measures, 14 signatures, 63 signature changes, tempo 90/113/180/225 BPM, final held chord
  slows to 90 BPM). It was generated from the supplied MIDI file with
  `node scripts/midi-timeline.mjs "song.mid"`. The audio starts on bar 1 at 0.000 s, so
  `beatOffset` is 0. In x/8 metres one beat is an eighth note, in x/4 metres a quarter note;
  the HUD beat strip is rebuilt at every signature change.
- `tabloidjargonpress` — **not supplied yet**. Candidate paths:
  `audio/tabloidjargonpress.ogg`, then `audio/tabloidjargonpress.mp3`.
  The mission runs on the clearly labelled live beat clock until one of these files exists.
  Set `supplied: true` when the real file is in place so the briefing stops showing the
  missing-asset notice.

To add a song with changing BPM or time signatures: put the MIDI file next to the audio,
run `node scripts/midi-timeline.mjs <file.mid>`, and paste the printed lines into the song's
`timeline` in `src/data/music.js`. Add the song id and the measure count to a mission in
`src/data/missions.js` (`rallyMeasures`, `beatOffset`, `timeSignature`, `bpm`). A song with
one fixed metre can keep using only `bpm` / `timeSignature` / `bpmChanges`.

## Sound effects (supplied, in `public/sfx/`)

All 23 supplied WAV files are mapped in `SFX_FILES` in `src/data/audio.js`, preloaded at boot,
and played through the UI volume bus. Each entry also has a `gain` value that balances the
recorded loudness of the file against the others. Only one instance of a given name plays at
a time; a new trigger replaces the previous one.

| Game event (`sfx` name) | File |
| --- | --- |
| Focus moves between items (`move`) | `selectmove.wav` |
| Tab or category switch (`tab`) | `selectmove.wav` |
| Scroll and ticking-number click (`tick`) | `scrollmoveclick.wav` |
| Ordinary confirm (`confirm`) | `enter.wav` |
| Back (`back`) | `normalback.wav` |
| Blocked / not enough credits (`lock`, `error`) | `negative.wav` |
| Positive confirmation — select car, change paint (`positive`) | `positive.wav` |
| Controller or system notice (`message`) | `messgae.wav` |
| Launch an event (`important`) | `importantenter.wav` |
| Major room fades into view (`majorEnter`) | `MAJOREnter.wav` |
| Main menu fades back into view (`majorBack`) | `majorback.wav` |
| Ghost loaded for a run (`ghostIn`) | `ghostviewenter.wav` |
| Live run abandoned with a ghost (`ghostOut`) | `ghostviewexit.wav` |
| Upgrade purchased (`buy`) | `buy.wav` |
| Vehicle unlocked (`unlock`) | `unlock.wav` |
| S / SS / X / X+ vehicle unlocked (`rareUnlock`) | `rareunlock.wav` |
| First-time mission completion (`achievement`) | `achivement.wav` |
| Finish — normal or bronze/silver (`finish`) | `tier1championwin.wav` |
| Finish — gold (`champion`) | `tier2championwin.wav` |
| Bronze crowd reaction (`applause`) | `applaud.wav` |
| Silver crowd reaction (`applauseBig`) | `majorapplaud.wav` |
| Gold crowd reaction (`applauseHuge`) | `VERYbigapplaud.wav` |
| Gold + new personal best (`applauseMax`) | `VERYVERYBIGStadiumApplaud.wav` |
| Failed run crowd reaction (`boo`) | `crowdboo.wav` |
| Reward chime (`cash`) | `buy.wav` |

### `scrollmoveclick.wav` (the `tick` sound)

This file is used for scrolling sequences and rolling numbers:

- **List scrolling:** when a focus move scrolls a list or panel to reveal the next item,
  one tick plays for each item passed (up to eight per move), spaced over the scroll.
  Pointer hover and programmatic focus refreshes do not tick.
- **Rolling numbers:** reward credits and VXP on the result screen, the top-bar credit
  balance after purchases or rewards, and the VPI readouts after buying an upgrade roll
  from the old value to the new value with an ease-out stop. Each step of the displayed
  value plays a tick, so the clicks slow down and stop with the number. Large values
  advance in tens or hundreds so the ticker stays readable.
- Reduced-motion setting: numbers jump straight to the final value with no ticks.

## Engine loops (supplied, in `public/audio/engines/`)

Source library: **Car Engine Sounds** by JasonBurke, Internet Archive item
[`car-engines`](https://archive.org/details/car-engines), released under **CC0 1.0**
(public domain, no credit required). The archive holds 71 recordings of real cars. From six
of them, one low-rpm and one high-rpm steady section were cut into seamless 2.2 s loops
(44.1 kHz stereo, normalised RMS, high-passed at 35 Hz, equal-power 0.35 s crossfade at
the loop wrap). Both `.ogg` and `.mp3` copies are shipped; preload tries `.ogg` first and
falls back to `.mp3`.

| Profile (vehicles) | Source recording | Files |
| --- | --- | --- |
| `inline4` | Honda Civic Type R | `inline4_lo`, `inline4_hi` |
| `inline4_turbo` | Lancia Delta HF Integrale | `inline4_turbo_lo`, `inline4_turbo_hi` |
| `flat6` | Porsche Cayman S | `flat6_lo`, `flat6_hi` |
| `v8` | Dodge Challenger Hellcat | `v8_lo`, `v8_hi` |
| `v8_high` | McLaren 720S | `v8_high_lo`, `v8_high_hi` |
| `v12` | Aston Martin Vulcan | `v12_lo`, `v12_hi` |

How they play (`src/audio/AudioManager.js`):

- Both loops for the current profile run at the same time. Their playback rate climbs with
  RPM (roughly 0.72×–1.3× for the low loop and 0.74×–1.6× for the high loop, per profile).
- The high-rpm loop fades in as RPM crosses the profile's `hiMix` window with an equal-power
  crossfade, so idle and low revs use the low loop and high revs move to the high loop.
- A lowpass filter on the recorded layers opens with throttle, RPM and speed; the overall
  level follows throttle and RPM. The two synthesised oscillators remain underneath as a
  quiet sub layer, and become the full engine voice again if a loop is missing.
- `ev` has no recording and keeps the synthesised electric motor voice.

The loops are mapped in `ENGINE_LOOPS` in `src/data/audio.js` and preloaded with the rest
of the audio, under the `engine.<profile>.<low|high>` keys in `audio.buffers`.

### Not supplied (synthesised at runtime)

`countdown`, `go`, `checkpoint`, `collision`, `beat`, `beatAccent`, the tyre, wind and
ambience layers, and the electric (`ev`) engine voice. Race music and rooms without a
mapped track are also synthesised.

To add another sound, put the file under `public/sfx/` and add `{ file, gain }` to
`SFX_FILES`. Any name without a file keeps its built-in synthesised sound.
