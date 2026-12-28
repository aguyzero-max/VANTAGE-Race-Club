// Musical timing for Music Rally.
// Uses the audio playback position when the supplied file is available, and a live
// audio-clock beat grid when it is missing. Beats, measures, sections and mission length
// are all derived from the music configuration. 4/4 is not assumed: the time signature
// numerator sets beats per measure, and optional BPM changes are supported.

export class BeatSynchronizer {
  constructor(musicTrack, mission, audioManager) {
    this.track = musicTrack;
    this.mission = mission;
    this.audio = audioManager;
    this.timeSignature = musicTrack.timeSignature || [4, 4];
    this.beatsPerMeasure = this.timeSignature[0];
    this.beatOffset = (mission.beatOffset ?? musicTrack.beatOffset ?? 0) / 1000;
    this.totalMeasures = mission.rallyMeasures || musicTrack.defaultRallyMeasures || 32;
    this.totalBeats = this.totalMeasures * this.beatsPerMeasure;
    this.running = false;
    this.lastBeat = -1;
    this.startPerf = 0;
    this.paused = false;
    this.pauseAt = 0;
    this.pausedAccumMs = 0;
    this.startMode = 'beatClock';
    this.audioState = null;

    // Build a beat-to-time map that supports optional BPM changes.
    const changes = [{ beat: 0, bpm: musicTrack.bpm || 120 }];
    if (Array.isArray(musicTrack.bpmChanges)) {
      for (const change of musicTrack.bpmChanges) {
        if (change && Number.isFinite(change.beat) && Number.isFinite(change.bpm) && change.beat > 0) {
          changes.push({ beat: change.beat, bpm: change.bpm });
        }
      }
    }
    changes.sort((a, b) => a.beat - b.beat);
    this.changePoints = [];
    let startTime = 0;
    let prevBeat = 0;
    let prevBpm = changes[0].bpm;
    for (let i = 0; i < changes.length; i++) {
      const c = changes[i];
      if (i > 0) {
        startTime += (c.beat - prevBeat) * (60 / prevBpm);
        prevBeat = c.beat;
        prevBpm = c.bpm;
      }
      this.changePoints.push({ beat: c.beat, bpm: c.bpm, startTime });
    }
    this.duration = this._timeAtBeat(this.totalBeats);
    this.sections = (musicTrack.sections || []).slice().sort((a, b) => a.startMeasure - b.startMeasure);
  }

  get beatIntervalMs() { return 60000 / (this.track.bpm || 120); }
  get measureDurationMs() { return this.beatIntervalMs * this.beatsPerMeasure; }

  _timeAtBeat(beat) {
    const cps = this.changePoints;
    let cp = cps[0];
    for (let i = 0; i < cps.length; i++) if (cps[i].beat <= beat) cp = cps[i];
    return cp.startTime + (beat - cp.beat) * (60 / cp.bpm);
  }

  _beatAtTime(seconds) {
    const cps = this.changePoints;
    let cp = cps[0];
    for (let i = 0; i < cps.length; i++) {
      if (seconds >= cps[i].startTime) cp = cps[i]; else break;
    }
    return cp.beat + (seconds - cp.startTime) * (cp.bpm / 60);
  }

  _sectionForMeasure(measure) {
    if (!this.sections.length) return { name: 'RALLY', accent: '#39c6ff', energy: 0.75, startMeasure: 0 };
    let current = this.sections[0];
    for (const s of this.sections) if (measure >= s.startMeasure) current = s;
    return current;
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
    if (this.startMode === 'audio') this.audio.seekRally(0);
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
    const beatIndex = Math.floor(beatFloat);
    const beatInMeasure = ((beatIndex % this.beatsPerMeasure) + this.beatsPerMeasure) % this.beatsPerMeasure;
    const measure = Math.floor(beatFloat / this.beatsPerMeasure);
    const measureFloat = beatFloat / this.beatsPerMeasure;
    const measureInSection = measure - (this._sectionForMeasure(Math.max(0, measure)).startMeasure || 0);
    const beatPhase = beatFloat - beatIndex;
    const section = this._sectionForMeasure(Math.max(0, measure));
    const finished = this.running && (beatFloat >= this.totalBeats || (useAudio && audioState.ended));
    return {
      seconds, adjustedSeconds: adjusted, beatFloat, beatIndex, beatInMeasure, beatPhase,
      measure, measureFloat, measureInSection, measurePhase: beatFloat - measure * this.beatsPerMeasure,
      totalMeasures: this.totalMeasures, totalBeats: this.totalBeats,
      section, energy: section.energy ?? 0.75, accent: section.accent || '#39c6ff',
      beatIntervalMs: this.beatIntervalMs, measureDurationMs: this.measureDurationMs,
      sectionDurationMs: this.measureDurationMs * Math.max(1, this._sectionLength(section)),
      secondsLeft: Math.max(0, this.duration - seconds), duration: this.duration, finished,
      mode: useAudio ? 'audio' : 'beatClock', beatEvent: false
    };
  }

  _sectionLength(section) {
    if (!section) return this.totalMeasures;
    const next = this.sections.find((s) => s.startMeasure > section.startMeasure);
    return next ? next.startMeasure - section.startMeasure : this.totalMeasures - section.startMeasure;
  }
}
