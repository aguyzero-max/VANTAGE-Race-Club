// Musical timing for Music Rally.
// Uses the audio playback position when the supplied file is available, and a live
// audio-clock beat grid when it is missing. Beats, measures, sections and mission length
// are all derived from the music configuration.
//
// A song can be described in two ways:
//  - `timeline`: the metrical map measured from the supplied song (scripts/midi-timeline.mjs
//    turns a MIDI file into it): one entry { t, bpm, sig: [numerator, denominator] } at every
//    BPM or time-signature change. This supports songs whose BPM and time signatures change.
//  - legacy fields: `bpm`, `timeSignature`, `beatOffset` and optional `bpmChanges`
//    ([{ beat, bpm }] with beat counted in quarter notes). Used by fixed-metre songs.
//
// One beat (pulse) is the denominator note of the active time signature: an eighth note in
// x/8 metres, a quarter note in x/4 metres. A measure holds `numerator` beats. BPM is always
// the quarter-note tempo from the score, so a pulse lasts (60 / bpm) * (4 / denominator)
// seconds. 4/4 is never assumed.

/** Build the measure table and the constant-metre segments for a song + mission. */
export function buildMetre(musicTrack, mission = {}) {
  const track = musicTrack || {};
  const maxMeasures = Math.max(1, Math.round(mission?.rallyMeasures || track.defaultRallyMeasures || 32));
  const events = [];
  if (Array.isArray(track.timeline) && track.timeline.length) {
    for (const e of track.timeline) {
      if (!e || !Number.isFinite(e.t) || !Number.isFinite(e.bpm)) continue;
      const sig = e.sig || track.timeSignature || [4, 4];
      events.push({ t: Math.max(0, e.t), bpm: e.bpm, num: Math.max(1, Math.round(sig[0] || 4)), den: Math.max(1, Math.round(sig[1] || 4)) });
    }
  }
  if (!events.length) {
    const baseBpm = track.bpm || 120;
    const sig = track.timeSignature || [4, 4];
    const num = Math.max(1, Math.round(sig[0] || 4));
    const den = Math.max(1, Math.round(sig[1] || 4));
    events.push({ t: 0, bpm: baseBpm, num, den });
    const changes = Array.isArray(track.bpmChanges)
      ? track.bpmChanges.filter((c) => c && Number.isFinite(c.beat) && Number.isFinite(c.bpm) && c.beat > 0).sort((a, b) => a.beat - b.beat)
      : [];
    let acc = 0;
    let prevBeat = 0;
    let prevBpm = baseBpm;
    for (const c of changes) {
      acc += ((c.beat - prevBeat) * 60) / prevBpm;
      prevBeat = c.beat;
      prevBpm = c.bpm;
      events.push({ t: acc, bpm: c.bpm, num, den });
    }
  }
  events.sort((a, b) => a.t - b.t);
  if (events[0].t > 1e-9) events.unshift({ t: 0, bpm: events[0].bpm, num: events[0].num, den: events[0].den });

  const measures = [];
  const segments = [];
  let beat = 0;        // cumulative pulses at the current cursor time
  let inMeasure = 0;   // pulses already taken in the measure being filled
  let cur = null;
  let truncated = false;
  for (let k = 0; k < events.length && !truncated; k++) {
    const e = events[k];
    const t0 = Math.max(0, e.t);
    const tNext = k + 1 < events.length ? events[k + 1].t : Infinity;
    const spanPulse = (60 / e.bpm) * (4 / e.den);
    const seg = { t0, b0: beat, pulse: spanPulse, bpm: e.bpm, num: e.num, den: e.den, t1: t0, b1: beat };
    let t = t0;
    while (t < tNext - 1e-9) {
      if (!cur) {
        if (measures.length >= maxMeasures) { truncated = true; break; }
        cur = { index: measures.length, startPulse: Math.round(beat), startTime: t, pulses: e.num, den: e.den, bpm: e.bpm, endTime: null };
        measures.push(cur);
        inMeasure = 0;
      }
      const pulseDur = (60 / e.bpm) * (4 / cur.den);
      const remain = cur.pulses - inMeasure;
      const avail = tNext === Infinity ? Infinity : (tNext - t) / pulseDur;
      const take = Math.min(remain, avail);
      beat += take;
      t += take * pulseDur;
      inMeasure += take;
      if (inMeasure >= cur.pulses - 1e-6) {
        cur.endTime = t;
        cur = null;
        inMeasure = 0;
      } else {
        // The tempo changed in the middle of a measure; the next span finishes it.
        break;
      }
    }
    seg.t1 = t;
    seg.b1 = beat;
    if (seg.t1 > seg.t0 + 1e-9) segments.push(seg);
  }
  if (cur && cur.endTime == null) {
    cur.endTime = segments.length ? segments[segments.length - 1].t1 : cur.startTime;
  }
  const last = measures[measures.length - 1] || null;
  const totalBeats = measures.reduce((n, m) => n + m.pulses, 0);
  const duration = last ? last.endTime : 0;
  return { measures, segments, totalBeats, duration };
}

export class BeatSynchronizer {
  constructor(musicTrack, mission, audioManager) {
    this.track = musicTrack || {};
    this.mission = mission || {};
    this.audio = audioManager;
    const metre = buildMetre(this.track, this.mission);
    this.measures = metre.measures;
    this.segments = metre.segments;
    this.totalMeasures = this.measures.length;
    this.totalBeats = metre.totalBeats;
    this.duration = metre.duration;
    this.beatOffset = (this.mission.beatOffset ?? this.track.beatOffset ?? 0) / 1000;
    this.sections = (this.track.sections || []).slice().sort((a, b) => a.startMeasure - b.startMeasure);
    this._sectionMs = new Map();
    for (const s of this.sections) {
      const next = this.sections.find((x) => x.startMeasure > s.startMeasure);
      const from = Math.max(0, Math.min(this.measures.length - 1, s.startMeasure || 0));
      const to = next ? Math.min(this.measures.length - 1, next.startMeasure - 1) : this.measures.length - 1;
      this._sectionMs.set(s, to >= from ? (this.measures[to].endTime - this.measures[from].startTime) * 1000 : 0);
    }
    this.running = false;
    this.lastBeat = -1;
    this.startPerf = 0;
    this.paused = false;
    this.pauseAt = 0;
    this.pausedAccumMs = 0;
    this.startMode = 'beatClock';
    this.audioState = null;
    this._curSeg = this.segments[0] || { t0: 0, t1: 0, b0: 0, pulse: 0.5, bpm: 120, num: 4, den: 4 };
    this._curMeasure = this.measures[0] || null;
  }

  // Current-metre convenience values (before the first frame they describe the opening bar).
  get beatIntervalMs() { return this._curSeg.pulse * 1000; }
  get measureDurationMs() { const m = this._curMeasure; return m ? (m.endTime - m.startTime) * 1000 : this.beatIntervalMs * this.beatsPerMeasure; }
  get beatsPerMeasure() { return this._curMeasure ? this._curMeasure.pulses : (this.track.timeSignature?.[0] || 4); }
  get timeSignature() { return this._curMeasure ? [this._curMeasure.pulses, this._curMeasure.den] : (this.track.timeSignature || [4, 4]); }
  get bpm() { return this._curSeg.bpm; }

  _segmentAtTime(t) {
    const segs = this.segments;
    if (!segs.length) return this._curSeg;
    let lo = 0;
    let hi = segs.length - 1;
    let found = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (segs[mid].t0 <= t) { found = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return segs[found];
  }

  _beatAtTime(t) {
    const first = this.segments[0] || this._curSeg;
    if (!this.segments.length || t < first.t0) return (t - first.t0) / first.pulse;
    const s = this._segmentAtTime(t);
    return s.b0 + (t - s.t0) / s.pulse;
  }

  _timeAtBeat(beat) {
    const segs = this.segments;
    if (!segs.length) return 0;
    let s = segs[0];
    for (let i = 0; i < segs.length; i++) {
      if (segs[i].b0 <= beat + 1e-9) s = segs[i];
      else break;
    }
    return s.t0 + (beat - s.b0) * s.pulse;
  }

  _measureAtBeat(beat) {
    const ms = this.measures;
    if (!ms.length) return null;
    let lo = 0;
    let hi = ms.length - 1;
    let found = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (ms[mid].startPulse <= beat + 1e-9) { found = mid; lo = mid + 1; } else hi = mid - 1;
    }
    return ms[found];
  }

  _sectionForMeasure(measure) {
    if (!this.sections.length) return { name: 'RALLY', accent: '#39c6ff', energy: 0.75, startMeasure: 0 };
    let current = this.sections[0];
    for (const s of this.sections) if (measure >= s.startMeasure) current = s;
    return current;
  }

  _sectionLength(section) {
    if (!section) return this.totalMeasures;
    const next = this.sections.find((s) => s.startMeasure > section.startMeasure);
    return next ? next.startMeasure - section.startMeasure : this.totalMeasures - section.startMeasure;
  }

  start() {
    this.running = true;
    this.paused = false;
    this.pauseAt = 0;
    this.pausedAccumMs = 0;
    this.startPerf = performance.now();
    this.lastBeat = -1;
    this.audioState = this.audio?.getRallyState?.() || null;
    this.startMode = this.audioState?.mode === 'audio' ? 'audio' : 'beatClock';
    // Make sure the audio clock and mission start line up.
    if (this.startMode === 'audio') this.audio?.seekRally?.(0);
  }

  stop() { this.running = false; }

  pause() {
    if (!this.running || this.paused) return;
    this.paused = true;
    this.pauseAt = performance.now();
    this.audio?.pauseRally?.();
  }

  resume() {
    if (!this.paused) return;
    this.pausedAccumMs += performance.now() - this.pauseAt;
    this.paused = false;
    this.audio?.resumeRally?.();
  }

  /** Call once per frame. Returns full musical state plus a one-frame beat event flag. */
  update() {
    const state = this.getState();
    if (this.running && state.beatIndex >= 0 && state.beatIndex > this.lastBeat) {
      state.beatEvent = true;
      state.beatEventIndex = state.beatIndex;
      this.lastBeat = state.beatIndex;
    } else {
      state.beatEvent = false;
    }
    return state;
  }

  getState() {
    const audioState = this.audio?.getRallyState?.() || null;
    this.audioState = audioState;
    const useAudio = audioState?.mode === 'audio' && !audioState.ended;
    const nowMs = performance.now();
    const pausedNow = this.paused ? Math.max(0, nowMs - this.pauseAt) : 0;
    const seconds = useAudio
      ? Math.max(0, audioState.currentTime)
      : Math.max(0, (nowMs - this.startPerf - this.pausedAccumMs - pausedNow) / 1000);
    const adjusted = seconds - this.beatOffset;
    const beatFloat = Math.max(-1, this._beatAtTime(adjusted));
    const beatIndex = Math.floor(beatFloat + 1e-9);
    const seg = this._segmentAtTime(Math.max(0, adjusted));
    this._curSeg = seg;

    let measure = -1;
    let beatInMeasure = 0;
    let measureFloat = -1;
    let measurePhase = 0;
    let beatsPerMeasure = this.measures[0]?.pulses || this.track.timeSignature?.[0] || 4;
    let den = this.measures[0]?.den || this.track.timeSignature?.[1] || 4;
    let measureDurationMs = this.measureDurationMs;
    let curMeasure = this.measures[0] || null;
    if (beatFloat >= 0 && this.measures.length) {
      const m = this._measureAtBeat(beatFloat);
      this._curMeasure = m;
      curMeasure = m;
      measure = m.index;
      beatsPerMeasure = m.pulses;
      den = m.den;
      measurePhase = Math.max(0, beatFloat - m.startPulse);
      beatInMeasure = Math.max(0, beatIndex - m.startPulse);
      measureFloat = m.index + measurePhase / m.pulses;
      measureDurationMs = (m.endTime - m.startTime) * 1000;
    }
    const section = this._sectionForMeasure(Math.max(0, measure));
    const measureInSection = measure - (section.startMeasure || 0);
    const beatPhase = beatFloat - beatIndex;
    const finished = this.running && (beatFloat >= this.totalBeats - 1e-6 || (useAudio && audioState.ended));
    return {
      seconds, adjustedSeconds: adjusted, beatFloat, beatIndex, beatInMeasure, beatPhase,
      measure, measureFloat, measureInSection, measurePhase,
      totalMeasures: this.totalMeasures, totalBeats: this.totalBeats,
      beatsPerMeasure, timeSignature: [beatsPerMeasure, den],
      bpm: seg.bpm, pulseUnit: den,
      section, energy: section.energy ?? 0.75, accent: section.accent || '#39c6ff',
      beatIntervalMs: seg.pulse * 1000, measureDurationMs, measureIndex: curMeasure ? curMeasure.index : 0,
      sectionDurationMs: this._sectionMs.get(section) ?? measureDurationMs * Math.max(1, this._sectionLength(section)),
      secondsLeft: Math.max(0, this.duration - seconds), duration: this.duration, finished,
      mode: useAudio ? 'audio' : 'beatClock', beatEvent: false
    };
  }
}
