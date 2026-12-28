# VANTAGE: Race Club

A controller-first 3D arcade racing game for the browser. Built with Vite, Three.js and the
Web Audio API; it runs without a backend.

**Play online:** https://aguyzero-max.github.io/VANTAGE-Race-Club/

Pushing to `main` publishes the game to GitHub Pages through
`.github/workflows/deploy.yml` (install, build, upload `dist/`, deploy). The site uses
relative paths, so it works from the `/VANTAGE-Race-Club/` sub-path.

## Run it

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # production bundle in dist/
npm run preview  # serve the production bundle on port 3000
```

## Controls

| Action | Controller (standard mapping) | Keyboard |
| --- | --- | --- |
| Throttle | RT | W |
| Brake / reverse | LT | S |
| Steer | Left stick | A / D |
| Handbrake / drift | A | Space |
| Reset to track | Y | R |
| Pause | Start | Esc / P |
| Menus | D-pad / left stick, A confirm, B back, LB / RB tabs | Arrows, Enter, Esc, Q / E |

In the garage, Q / E (or triggers) rotate the showroom camera. Keyboard bindings, deadzone
and steering curve are editable in Settings → Controls. The controller layout is fixed to the
standard gamepad map.

## Main features

- **Time Attack**: five circuits, countdown, laps, checkpoints, medals, personal bests,
  per-track/class records, a 20 Hz ghost that is replayed on retries, and live split delta.
- **Music Rally**: data-driven songs with BPM, time signature, offset, optional BPM changes,
  section markers and measure counts. The first mission is TabloidJargonPress at 133 BPM in
  4/4, 40 measures (72.18 s).
- **Missions**: 17 data-driven events across Time Attack, Drift, Speed, Precision, Endurance,
  Music Rally, Class Series and Special. Each has eligibility rules, medals, rewards, unlock
  requirements and optional bonus objectives. Blocked events show every unmet requirement.
- **Vehicles and Garage**: 14 original procedural cars in seven classes. VPI is a calculated
  performance index separate from class and price. VXP is per-vehicle experience that never
  changes performance. Eight upgrade categories recalculate VPI, tier and eligibility live.
  Vehicle comparison, paint unlocks and snapshots are included.
- **Records**: personal bests, mission log, garage progress, local leaderboards with vehicle
  snapshots, and career statistics. All data stays in local storage.
- **Settings**: graphics, audio, gameplay and controls; changes apply live and persist.
- **Presentation**: live 3D showroom on the boot, main menu and garage screens; animated
  track previews on the mission and Time Attack screens; a single shared WebGL renderer with
  HDR bloom, PMREM reflections, dynamic shadows and procedural track worlds.

## Audio system

All audio listed in `src/data/audio.js` is fetched and decoded once at boot.

- **Boot splash**: every page load opens on a black screen while everything important
  preloads (decoded audio, bundled fonts, boot screen, first 3D showroom frames).
  "AGuyProductions", "ABot Intelligence" and "presents…" pop up, hold for 2 s, then the
  corner loading wheel fades in and stays until preloading is done. The text then fades out
  over 3 s while `titleintro.ogg` starts, and the black fades away as the title screen
  settles into frame. Input is ignored until the black is gone.
- **Title screen**: `titleintro.ogg` loops, started as the splash text begins to fade.
- **Seam-free joins**: every supplied-music hand-over (title intro loop, intro → transition,
  transition → main, main loop and room loops) overlaps the next track 0.12 s over the
  outgoing tail with an equal-power crossfade. The supplied files end with a short fade to
  silence; the overlap hides it, so there is no dip or hole at any track start or end.
- **First main-menu visit in a session**: the current `titleintro` pass finishes, then
  `introtransistion.ogg` and `titlemain.ogg` play with that 0.12 s crossfade between them (the
  chain starts 0.12 s before the pass boundary and each track starts 0.12 s before the
  previous one ends), and `titlemain` loops. Later visits to the main menu start `titlemain`
  directly.
- **Room transitions**: going between the main menu and a major room (mission browser, Time
  Attack, garage, records, settings, credits) fades the screen and music out over 0.7 s,
  holds pure black for 1.0 s, shows a spinner in the bottom-right corner while the room is
  prepared, then fades into the room while its track starts. Same-room navigation (tabs,
  categories, track choice) changes instantly.
- **Room tracks**: each room has a slot in `ROOM_MUSIC`. Rooms without a supplied file use the
  procedural fallback track.
- **Sound effects**: the supplied 23-file SFX pack (`public/sfx/`) is preloaded at boot and
  mapped in `SFX_FILES` with a per-sound loudness balance. It covers menu movement, tabs,
  confirm/back/blocked, positive confirmations, major room enter/back, event launch, notices,
  purchases, unlocks (normal and rare), achievement, finish/champion jingles, crowd applause
  and boos, ghost view in/out, and the scroll/ticker click. Unmapped names keep their
  built-in sound.
- **Scroll and ticker click (`scrollmoveclick.wav`)**: plays once per item passed when a focus
  move scrolls a list or panel, and once per step when reward credits/VXP, the top-bar credit
  balance, or garage VPI after an upgrade roll to their new value and ease to a stop.
- **Engines, tyres, countdown/beat cues and race music** stay synthesised at runtime.

See `public/audio/README.md` for exactly which files go where and how to add more.

## Current asset status

- **Supplied and wired**: main menu music — `public/audio/menu/titleintro.ogg`,
  `introtransistion.ogg`, `titlemain.ogg`; sound effects — all 23 files of the supplied pack
  in `public/sfx/`.
- **Not supplied yet**: the Music Rally song TabloidJargonPress and room music for the other
  rooms. Music Rally shows a clear beat-clock fallback and HUD warning until the song is
  added; it never substitutes another song. Rooms without a track use the procedural fallback.
- **Original/procedural**: all vehicles, circuits, scenery, textures, engine and tyre sounds,
  countdown/beat cues, race music and fallback room music.

## Verification notes

Tested in a desktop Chromium browser: preload and decode of all three menu tracks and all 26
mapped SFX names (23 unique supplied files, per-sound gains applied); the title loop; the
seam-free overlaps (music-bus output tapped during the title intro loop wrap, the
intro → transition and the transition → main hand-offs: level stayed steady with no drop,
where plain back-to-back playback showed a 20–27 dB hole for about 10 ms); cancellation of an
already-queued intro pass when Enter is pressed just before a hand-over; the later-visit main
theme; stopping the chain on a room transition; the full
fade/black/spinner/fade-in room transition with majorEnter / majorBack stingers; return to
main; Music Rally with a temporary test track in real-audio mode (start, pause, resume) and
the missing-file beat-clock path; Time Attack race flow with the rewritten audio system
(important → ghostIn → countdown → go → finish → crowd → reward tick); scroll ticks when
focus moves scroll the garage list and tab strip; tick-by-tick rolling of the reward VXP,
result credits probe, top-bar credit balance and garage VPI after an upgrade; and production
build.

Not verified here: real controller hardware, audible playback on a phone or Safari, supplied
Music Rally audio, and the timing/feel of the rolling animations and scroll ticks in a
non-throttled browser (the preview browser stretches timers, so rolls were observed in a
few large steps instead of a smooth ease-out). Music room tracks were tested with a
temporary buffer alias to confirm the per-room loop path.

`scripts/calibrate.mjs` is a developer sanity tool for checking track drivability. It is not
part of the game.
