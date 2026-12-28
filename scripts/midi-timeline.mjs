// Convert a Standard MIDI File (format 0/1) into the metrical timeline used by Music Rally.
// Usage: node scripts/midi-timeline.mjs "song.mid" [--js]
// Prints one entry per BPM or time-signature change: { t: seconds, bpm, sig: [num, den] }.
import { readFileSync } from 'node:fs';

function readVlq(b, i) {
  let v = 0;
  for (;;) { const c = b[i++]; v = (v << 7) | (c & 0x7f); if (!(c & 0x80)) return [v, i]; }
}

export function parseMidi(buf) {
  const hlen = buf.readUInt32BE(4), ntrk = buf.readUInt16BE(10), div = buf.readUInt16BE(12);
  let p = 8 + hlen;
  const tempos = new Map(), sigs = new Map();
  let endTick = 0;
  for (let tr = 0; tr < ntrk; tr++) {
    if (buf.toString('latin1', p, p + 4) !== 'MTrk') throw new Error('Bad MTrk chunk');
    const len = buf.readUInt32BE(p + 4); let i = p + 8, tick = 0, status = 0;
    const end = p + 8 + len;
    while (i < end) {
      let dt; [dt, i] = readVlq(buf, i); tick += dt;
      let b0 = buf[i];
      if (b0 & 0x80) { status = b0; i++; }
      if (status === 0xff) {
        const type = buf[i++]; let ln; [ln, i] = readVlq(buf, i);
        const pl = buf.subarray(i, i + ln); i += ln;
        if (type === 0x51) tempos.set(tick, (pl[0] << 16) | (pl[1] << 8) | pl[2]);
        else if (type === 0x58) sigs.set(tick, [pl[0], 2 ** pl[1]]);
        else if (type === 0x2f) endTick = Math.max(endTick, tick);
        status = 0;
      } else if (status === 0xf0 || status === 0xf7) { let ln; [ln, i] = readVlq(buf, i); i += ln; status = 0; }
      else i += (status & 0xf0) === 0xc0 || (status & 0xf0) === 0xd0 ? 1 : 2;
    }
    endTick = Math.max(endTick, tick);
    p = end;
  }
  return { div, tempos, sigs, endTick };
}

export function buildTimeline({ div, tempos, sigs, endTick }) {
  const tempoList = [...tempos.entries()].sort((a, b) => a[0] - b[0]);
  // tick -> seconds
  const timeAt = (tick) => {
    let t = 0, prevTick = 0, us = 500000;
    for (const [tk, v] of tempoList) { if (tk >= tick) break; t += ((tk - prevTick) * us) / div / 1e6; prevTick = tk; us = v; }
    return t + ((tick - prevTick) * us) / div / 1e6;
  };
  const ticks = new Set([...tempos.keys(), ...sigs.keys()]);
  const bpmAt = (tick) => { let us = 500000; for (const [tk, v] of tempoList) { if (tk <= tick) us = v; } return 60e6 / us; };
  const sigAt = (tick) => { let s = [4, 4]; for (const [tk, v] of [...sigs.entries()].sort((a, b) => a[0] - b[0])) { if (tk <= tick) s = v; } return s; };
  const events = [];
  let last = null;
  for (const tick of [...ticks].sort((a, b) => a - b)) {
    if (tick > endTick) continue;
    const bpm = Math.round(bpmAt(tick) * 1000) / 1000;
    const sig = sigAt(tick);
    const key = `${bpm}|${sig[0]}/${sig[1]}`;
    if (key === last) continue;
    last = key;
    events.push({ t: Math.round(timeAt(tick) * 10000) / 10000, bpm, sig });
  }
  return { events, endTime: Math.round(timeAt(endTick) * 10000) / 10000 };
}

if (process.argv[1] && process.argv[1].endsWith('midi-timeline.mjs')) {
  const file = process.argv[2];
  if (!file) { console.error('Usage: node scripts/midi-timeline.mjs <file.mid>'); process.exit(1); }
  const buf = readFileSync(file);
  const res = buildTimeline(parseMidi(buf));
  console.log(`// ${res.events.length} metrical events, music length ${res.endTime} s`);
  for (const e of res.events) console.log(`    { t: ${e.t.toFixed(4)}, bpm: ${e.bpm}, sig: [${e.sig[0]}, ${e.sig[1]}] },`);
  console.log(`// endTime: ${res.endTime.toFixed(4)}`);
}
