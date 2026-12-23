import { create } from "zustand";

/**
 * Music for the 3D lab: three short loops in 90s styles, written here as patterns
 * and played by a small drum machine and synth built from Web Audio nodes. No
 * recordings or samples, so nothing to license and nothing to download.
 *
 * Nothing plays until a visitor chooses a loop (browsers only allow sound after a
 * click or tap anyway), and the 3D view stops it when it closes.
 *
 * Timing: a short timer looks ahead and schedules each 16th note on the audio
 * clock, so the beat stays steady even when frames are slow. In a background tab
 * the timer only runs about once a second, so it then schedules further ahead.
 */

export type TrackId = "boombap" | "hiplife" | "lofi";

export interface Track {
  id: TrackId;
  name: string;
  /** One line, for the menu. */
  style: string;
  bpm: number;
  /** 0.5 is straight; higher delays every second 16th, for swing. */
  swing: number;
  /** Master brightness: lower is duller, like an old tape. */
  cutoff: number;
  crackle: boolean;
  bars: Bar[];
}

/** One bar of 16 steps. Drum lanes are strings: "x" hit, "o" soft hit, "." rest. */
interface Bar {
  kick?: string;
  snare?: string;
  hat?: string;
  shaker?: string;
  bell?: string;
  /** [step, MIDI note, length in steps] */
  bass?: [number, number, number][];
  /** [step, MIDI notes, length in steps] */
  keys?: [number, number[], number][];
  /** [step, MIDI note] */
  pluck?: [number, number][];
}

/* ------------------------------------------------------------------------ */
/* The loops                                                                 */
/* ------------------------------------------------------------------------ */

// Chords, as MIDI notes.
const Am9 = [57, 60, 64, 67, 71];
const Dm9 = [53, 57, 60, 64, 69];
const E7s9 = [56, 62, 64, 67];
const Fmaj7 = [53, 57, 60, 64];
const Em7 = [52, 55, 59, 62];
const Dm7 = [50, 53, 57, 60];
const Cmaj7 = [48, 52, 55, 59];

/** A highlife guitar figure over a chord: a rolling, interlocking 16th pattern. */
const palmwine = (root: number, third: number, fifth: number): [number, number][] => [
  [0, root + 12],
  [2, fifth],
  [3, third + 12],
  [5, root + 12],
  [6, fifth + 12],
  [8, third + 12],
  [10, fifth],
  [11, root + 12],
  [13, third + 12],
  [14, fifth + 12],
];

const BOOM_HAT = "xoxoxoxoxoxoxoxo";

export const tracks: Track[] = [
  {
    id: "boombap",
    name: "Boom Bap ’94",
    style: "Dusty drums, walking bass, jazzy keys",
    bpm: 90,
    swing: 0.58,
    cutoff: 9000,
    crackle: false,
    bars: [
      { kick: "x.........x.....", snare: "....x.......x...", hat: BOOM_HAT, bass: [[0, 33, 5], [6, 33, 2], [10, 31, 3], [14, 36, 2]], keys: [[0, Am9, 6], [10, Am9, 5]] },
      { kick: "x.....x...x.....", snare: "....x.......x..o", hat: BOOM_HAT, bass: [[0, 33, 5], [6, 36, 2], [10, 40, 3], [14, 38, 2]], keys: [[0, Am9, 6], [10, Am9, 5]] },
      { kick: "x.........x.x...", snare: "....x.......x...", hat: BOOM_HAT, bass: [[0, 38, 5], [6, 38, 2], [10, 33, 3], [14, 36, 2]], keys: [[0, Dm9, 6], [10, Dm9, 5]] },
      { kick: "x.....x...x.....", snare: "....x.......x.oo", hat: "xoxoxoxoxoxox.x.", bass: [[0, 40, 5], [6, 40, 2], [10, 44, 3], [14, 43, 2]], keys: [[0, E7s9, 6], [10, E7s9, 4]] },
    ],
  },
  {
    id: "hiplife",
    name: "Hiplife ’97",
    style: "Highlife guitar over a hip-hop beat, Accra style",
    bpm: 100,
    swing: 0.53,
    cutoff: 12000,
    crackle: false,
    bars: [
      { kick: "x.....x.x.......", snare: "....x.......x...", shaker: "oxooxoxooxooxoxo", bell: "x..x..x...x..x..", bass: [[0, 36, 3], [6, 43, 2], [8, 36, 2], [11, 48, 2], [14, 43, 2]], pluck: palmwine(60, 64, 67) },
      { kick: "x.....x.x.......", snare: "....x.......x...", shaker: "oxooxoxooxooxoxo", bell: "x..x..x...x..x..", bass: [[0, 41, 3], [6, 48, 2], [8, 41, 2], [11, 53, 2], [14, 48, 2]], pluck: palmwine(65, 69, 72) },
      { kick: "x.....x.x.......", snare: "....x.......x...", shaker: "oxooxoxooxooxoxo", bell: "x..x..x...x..x..", bass: [[0, 43, 3], [6, 50, 2], [8, 43, 2], [11, 55, 2], [14, 50, 2]], pluck: palmwine(67, 71, 74) },
      { kick: "x.....x.x...x...", snare: "....x.......x.o.", shaker: "oxooxoxooxooxoxo", bell: "x..x..x...x..x..", bass: [[0, 36, 3], [6, 43, 2], [8, 36, 2], [11, 48, 2], [14, 47, 2]], pluck: palmwine(60, 64, 67) },
    ],
  },
  {
    id: "lofi",
    name: "Lo-fi Study",
    style: "Slow, soft and warm, for reading",
    bpm: 74,
    swing: 0.62,
    cutoff: 3200,
    crackle: true,
    bars: [
      { kick: "x......x..x.....", snare: "....o.......o...", hat: "o.o.o.o.o.o.o.o.", bass: [[0, 41, 7], [10, 48, 4]], keys: [[0, Fmaj7, 15]], pluck: [[8, 81], [11, 79]] },
      { kick: "x......x..x.....", snare: "....o.......o...", hat: "o.o.o.o.o.o.o...", bass: [[0, 40, 7], [10, 47, 4]], keys: [[0, Em7, 15]], pluck: [[8, 79], [12, 76]] },
      { kick: "x......x..x.....", snare: "....o.......o...", hat: "o.o.o.o.o.o.o.o.", bass: [[0, 38, 7], [10, 45, 4]], keys: [[0, Dm7, 15]], pluck: [[8, 77], [11, 76]] },
      { kick: "x......x..x..x..", snare: "....o.......o..o", hat: "o.o.o.o.o.o.o.o.", bass: [[0, 36, 7], [10, 43, 4]], keys: [[0, Cmaj7, 15]], pluck: [[8, 74], [12, 72]] },
    ],
  },
];

/* ------------------------------------------------------------------------ */
/* The instruments                                                           */
/* ------------------------------------------------------------------------ */

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

class Machine {
  ctx: AudioContext;
  master: GainNode;
  tone: BiquadFilterNode;
  reverb: ConvolverNode;
  private noise: AudioBuffer;

  constructor() {
    this.ctx = new AudioContext({ latencyHint: "playback" });
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.tone = ctx.createBiquadFilter();
    this.tone.type = "lowpass";
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -14;
    glue.ratio.value = 3;
    glue.attack.value = 0.01;
    glue.release.value = 0.2;
    this.tone.connect(glue).connect(this.master).connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const n = this.noise.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;

    // A small room: decaying noise as the impulse.
    this.reverb = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 1.4);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    this.reverb.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    this.reverb.connect(wet).connect(this.tone);
  }

  private env(out: AudioNode, t: number, peak: number, attack: number, decay: number) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(out);
    return g;
  }

  private noiseHit(out: AudioNode, t: number, dur: number) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.connect(out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  private osc(type: OscillatorType, freq: number, out: AudioNode, t: number, dur: number) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }

  kick(out: AudioNode, t: number, v: number) {
    const g = this.env(out, t, 0.9 * v, 0.003, 0.38);
    const o = this.osc("sine", 120, g, t, 0.45);
    o.frequency.exponentialRampToValueAtTime(44, t + 0.12);
    const click = this.ctx.createBiquadFilter();
    click.type = "highpass";
    click.frequency.value = 2500;
    click.connect(this.env(out, t, 0.12 * v, 0.001, 0.01));
    this.noiseHit(click, t, 0.02);
  }

  snare(out: AudioNode, t: number, v: number) {
    const band = this.ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 1900;
    band.Q.value = 0.7;
    band.connect(this.env(out, t, 0.42 * v, 0.002, 0.17));
    this.noiseHit(band, t, 0.2);
    this.osc("triangle", 190, this.env(out, t, 0.25 * v, 0.002, 0.07), t, 0.1);
  }

  hat(out: AudioNode, t: number, v: number) {
    const high = this.ctx.createBiquadFilter();
    high.type = "highpass";
    high.frequency.value = 7500;
    high.connect(this.env(out, t, 0.16 * v, 0.001, 0.045));
    this.noiseHit(high, t, 0.06);
  }

  shaker(out: AudioNode, t: number, v: number) {
    const band = this.ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 5200;
    band.Q.value = 1.2;
    band.connect(this.env(out, t, 0.13 * v, 0.012, 0.07));
    this.noiseHit(band, t, 0.1);
  }

  bell(out: AudioNode, t: number, v: number) {
    const g = this.env(out, t, 0.07 * v, 0.001, 0.16);
    this.osc("sine", 1245, g, t, 0.2);
    this.osc("sine", 1866, this.env(out, t, 0.03 * v, 0.001, 0.08), t, 0.12);
  }

  bass(out: AudioNode, t: number, midi: number, dur: number) {
    const low = this.ctx.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.value = 520;
    low.connect(out);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.28, t + dur * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
    g.connect(low);
    this.osc("sine", hz(midi), g, t, dur + 0.1);
    this.osc("triangle", hz(midi), this.env(low, t, 0.12, 0.01, dur), t, dur + 0.1);
  }

  /** Electric piano: a soft fundamental and a quicker bell-like overtone. */
  keys(out: AudioNode, t: number, notes: number[], dur: number) {
    const per = 0.11 / Math.sqrt(notes.length);
    for (const midi of notes) {
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(per, t + 0.008);
      g.gain.exponentialRampToValueAtTime(per * 0.35, t + Math.min(dur, 1.2));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.35);
      g.connect(out);
      g.connect(this.reverb);
      this.osc("sine", hz(midi), g, t, dur + 0.4);
      this.osc("sine", hz(midi) * 2.01, this.env(out, t, per * 0.25, 0.004, 0.25), t, 0.3);
    }
  }

  /** A plucked string: a bright buzz whose brightness falls away fast. */
  pluck(out: AudioNode, t: number, midi: number) {
    const low = this.ctx.createBiquadFilter();
    low.type = "lowpass";
    low.Q.value = 2;
    low.frequency.setValueAtTime(3200, t);
    low.frequency.exponentialRampToValueAtTime(700, t + 0.22);
    const g = this.env(out, t, 0.075, 0.002, 0.34);
    g.connect(this.reverb);
    low.connect(g);
    this.osc("sawtooth", hz(midi), low, t, 0.4);
    this.osc("triangle", hz(midi), low, t, 0.4);
  }

  /** Record crackle: sparse clicks over faint hiss, looped for as long as the track plays. */
  crackle(out: AudioNode): () => void {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 4;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.012 + (Math.random() < 0.0004 ? (Math.random() - 0.5) * 0.9 : 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const g = ctx.createGain();
    g.gain.value = 0.5;
    src.connect(g).connect(out);
    src.start();
    return () => src.stop();
  }
}

/* ------------------------------------------------------------------------ */
/* Playing                                                                   */
/* ------------------------------------------------------------------------ */

let machine: Machine | null = null;
let session: { stop: (fade: number) => void } | null = null;

function start(track: Track, volume: number) {
  machine ??= new Machine();
  const m = machine;
  void m.ctx.resume();
  m.master.gain.setTargetAtTime(volume, m.ctx.currentTime, 0.05);
  m.tone.frequency.setTargetAtTime(track.cutoff, m.ctx.currentTime, 0.1);

  // Each play has its own gain, so switching loops crossfades.
  const out = m.ctx.createGain();
  out.gain.setValueAtTime(0.0001, m.ctx.currentTime);
  out.gain.exponentialRampToValueAtTime(1, m.ctx.currentTime + 0.5);
  out.connect(m.tone);
  const stopCrackle = track.crackle ? m.crackle(out) : null;

  const step = 60 / track.bpm / 4;
  let next = m.ctx.currentTime + 0.08;
  let index = 0;
  const lane = (s: string | undefined, i: number) => (s ? ({ x: 1, o: 0.45 } as Record<string, number>)[s[i]] ?? 0 : 0);

  const tick = () => {
    const ahead = document.hidden ? 1.6 : 0.15;
    while (next < m.ctx.currentTime + ahead) {
      const bar = track.bars[Math.floor(index / 16) % track.bars.length];
      const i = index % 16;
      const t = next + (i % 2 === 1 ? (2 * track.swing - 1) * step : 0);
      let v: number;
      if ((v = lane(bar.kick, i))) m.kick(out, t, v);
      if ((v = lane(bar.snare, i))) m.snare(out, t, v);
      if ((v = lane(bar.hat, i))) m.hat(out, t, v);
      if ((v = lane(bar.shaker, i))) m.shaker(out, t, v);
      if ((v = lane(bar.bell, i))) m.bell(out, t, v);
      for (const [s, note, len] of bar.bass ?? []) if (s === i) m.bass(out, t, note, len * step);
      for (const [s, notes, len] of bar.keys ?? []) if (s === i) m.keys(out, t, notes, len * step);
      for (const [s, note] of bar.pluck ?? []) if (s === i) m.pluck(out, t, note);
      next += step;
      index++;
    }
  };
  tick();
  const timer = window.setInterval(tick, 25);

  return {
    stop: (fade: number) => {
      window.clearInterval(timer);
      const now = m.ctx.currentTime;
      out.gain.cancelScheduledValues(now);
      out.gain.setValueAtTime(Math.max(out.gain.value, 0.0001), now);
      out.gain.exponentialRampToValueAtTime(0.0001, now + fade);
      window.setTimeout(() => {
        stopCrackle?.();
        out.disconnect();
      }, fade * 1000 + 1700);
    },
  };
}

interface BeatsState {
  playing: TrackId | null;
  volume: number;
  play: (id: TrackId) => void;
  stop: () => void;
  /** Off, then each loop in turn, then off: for the VR menu's one button. */
  next: () => void;
  setVolume: (volume: number) => void;
}

/** The loops' own state. The radio (radio.ts) drives it and owns the volume. */
export const useBeats = create<BeatsState>()((set, get) => ({
  playing: null,
  volume: 0.6,
  play: (id) => {
    const track = tracks.find((t) => t.id === id);
    if (!track || typeof AudioContext === "undefined") return;
    session?.stop(0.45);
    session = start(track, get().volume);
    set({ playing: id });
  },
  stop: () => {
    session?.stop(0.35);
    session = null;
    set({ playing: null });
  },
  next: () => {
    const { playing, play, stop } = get();
    const i = playing ? tracks.findIndex((t) => t.id === playing) : -1;
    if (i === tracks.length - 1) stop();
    else play(tracks[i + 1].id);
  },
  setVolume: (volume) => {
    if (machine) machine.master.gain.setTargetAtTime(volume, machine.ctx.currentTime, 0.05);
    set({ volume });
  },
}));

export const trackName = (id: TrackId | null) => tracks.find((t) => t.id === id)?.name ?? null;
