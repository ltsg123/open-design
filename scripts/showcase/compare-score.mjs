// Original 120 BPM score for the 40-second comparison. Each bar lasts two seconds.
// node scripts/showcase/compare-score.mjs /tmp/compare.pcm
import { writeFile } from 'node:fs/promises';

const output = process.argv[2];
if (!output) throw Error('Pass an output path for 48 kHz stereo s16le audio');
const rate = 48000, frames = 40 * rate;
const mono = () => new Float32Array(frames);
const stereo = () => [mono(), mono()];
const rhythm = stereo(), bed = stereo(), lead = stereo(), air = stereo();
const duck = mono();
const hz = midi => 440 * 2 ** ((midi - 69) / 12);
const { sin, cos, exp, PI } = Math;
let seed = 240611;
const noise = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 2147483648 - 1;

function play([left, right], start, length, volume, pan, sound) {
  const at = Math.round(start * rate);
  const n = Math.min(frames - at, Math.round(length * rate));
  const l = volume * cos((pan + 1) * PI / 4), r = volume * sin((pan + 1) * PI / 4);
  for (let i = 0; i < n; i++) {
    const v = sound(i / rate) * Math.min(1, (n - i) / 320);
    left[at + i] += v * l;
    right[at + i] += v * r;
  }
}

// Soft hammer, vibrating tine and a detuned sustain. Staggered attacks avoid
// a single hard transient when several keys are played together.
function keys(start, chord, duration, gain) {
  chord.forEach((m, j) => {
    const w = 2 * PI * hz(m);
    const pan = [-.32, .4, -.57, .24, .55][j];
    const drift = .5 + .4 * noise();
    play(bed, start + .011 * j, duration + .35, gain * (1 + .08 * noise()), pan, t => {
      const x = t * w;
      const env = (1 - exp(-220 * t)) * exp(-1.25 * t - 15 * Math.max(0, t - duration));
      const tine = sin(x + .52 * exp(-8 * t) * sin(2.006 * x));
      const hammer = .085 * sin(x * 5.07) * exp(-42 * t);
      return env * (.77 * tine + .23 * sin(x + t * 2 * PI * drift) + .13 * sin(2.001 * x) + hammer);
    });
  });
}

// Damped string modes, with a small pitch bend from the initial tension.
function pluck(start, m, volume, pan = 0, decay = 5) {
  const w = 2 * PI * hz(m);
  const position = .2 + .04 * noise();
  const modes = [2, 3, 4, 5, 7].map(k => [
    k * Math.sqrt(1 + .00013 * k * k), sin(PI * k * position) / k ** 1.42
  ]);
  play(lead, start, 6 / decay, volume, pan, t => {
    const x = w * (t + .00019 * (1 - exp(-40 * t)));
    let v = sin(x);
    for (const [ratio, strength] of modes) v += strength * exp(-1.8 * ratio * t) * sin(ratio * x);
    return (1 - exp(-740 * t)) * exp(-decay * t) * v;
  });
}

function bass(start, m, duration, gain) {
  const w = 2 * PI * hz(m);
  play(bed, start, duration + .09, gain, 0, t => {
    const x = w * (t + .0011 * (1 - exp(-25 * t)));
    const tail = exp(-1.5 * t - 46 * Math.max(0, t - duration));
    return (1 - exp(-180 * t)) * tail *
      (sin(x) + .34 * sin(2 * x) + exp(-9 * t) * (.21 * sin(3 * x) + .08 * sin(5 * x)));
  });
}

function kick(start, velocity) {
  const at = Math.round(start * rate);
  play(rhythm, start, .33, velocity * .61, 0, t => {
    const x = 2 * PI * (49 * t + 1.98 * (1 - exp(-51 * t)) + .26 * (1 - exp(-245 * t)));
    const impact = .12 * noise() * exp(-460 * t);
    return (1 - exp(-1500 * t)) * exp(-12 * t) * (sin(x) + .18 * sin(2 * x) + impact);
  });
  for (let i = 0; i < .25 * rate && i + at < frames; i++) {
    duck[at + i] += velocity * .41 * (1 - exp(-i / 70)) * exp(-i / 4100);
  }
}

function snap(start, velocity) {
  play(rhythm, start, .145, .24 * velocity, .04, t =>
    (1 - exp(-1900 * t)) * exp(-37 * t) * (sin(1460 * t) + .43 * sin(2860 * t)));
  for (const [delay, pan, tail] of [[0,-.23,110], [.011,.29,98], [.023,.04,26]]) {
    let a = 0, b = 0;
    play(rhythm, start + delay, .21, .37 * velocity, pan, t => {
      a += .53 * (noise() - a);
      b += .16 * (a - b);
      return (a - b) * exp(-t * tail);
    });
  }
}

function shaker(start, strength, pan, open = false) {
  let prev = 0, low = 0;
  play(rhythm, start, open ? .27 : .11, strength, pan, t => {
    const x = noise();
    low += .48 * (x - prev - low);
    prev = x;
    return low * (1 - exp(-580 * t)) * exp(-(open ? 21 : 65) * t);
  });
}

function tap(start, pan, pitch) {
  play(air, start, .067, .13, pan, t =>
    (1 - exp(-3400 * t)) * exp(-125 * t) *
    (sin(pitch * t) + .43 * sin(2.6 * pitch * t) + .28 * noise()));
}

function sweep(end, level) {
  for (const side of [-1, 1]) {
    let low = 0, high = 0;
    play(air, end - .72, 1.32, level, side * .78, t => {
      const d = t - .7 + side * .016;
      const env = exp(-Math.abs(d) * (d < 0 ? 5 : 13));
      low += (.06 + .21 * env) * (noise() - low);
      high += .037 * (low - high);
      return env * (low - high);
    });
  }
}

const D = [38, 54, 57, 61, 64], E = [40, 54, 57, 59, 62];
const A = [33, 52, 56, 59, 61], Fm = [30, 52, 56, 57, 61];
const Bm = [35, 54, 57, 61, 62], Cm = [37, 52, 56, 59, 64];
const home = [33, 52, 57, 59, 61, 66];
const bars = [D, E, A, Fm, D, E, Bm, Cm, D, E, Fm, Cm, D, E, A, Fm, D, E, home];
// Melody entries give the position within a bar in eighth notes and MIDI pitch.
const melody = [
  [[0,73],[1.5,76],[3,78],[6,73]], [[0,71],[2,69],[3.5,66],[6,68],[7,71]],
  [[0,73],[3,76],[4.5,73]], [[1,69],[2.5,68],[5,66]],
  [[0,66],[1.5,69],[3,73],[6,71]], [[1,69],[3,66],[6,64]],
  [[0,62],[3,66],[5,69]], [[0,68],[3,64],[6,71]],
  [[0,73],[1.5,76],[3,78],[6,76]], [[1,71],[3,69],[6,68],[7,71]],
  [[0,73],[2,76],[3.5,73],[6,69]], [[0,68],[2,71],[5,76]],
  [[0,78],[1.5,76],[3,73],[5,69],[6,71]], [[1,69],[3,66],[5,64]],
  [[0,73],[1.5,76],[3,81],[6,76]], [[1,73],[3,69],[5,68],[6,66]],
  [[0,66],[1.5,69],[3,73],[5,76],[6,78]], [[0,76],[2,71],[4,68],[6,71]],
  [[0,69],[1.5,73],[3,76],[4,81]]
];
bars.forEach(([root, ...voicing], bar) => {
  const s = bar * 2, tag = bar === 18, lift = bar >= 10 && !tag;
  const breakBar = bar < 2 || bar === 6 || bar === 9 || bar === 17 || tag;
  keys(s, voicing, tag ? 2.5 : breakBar ? 1.65 : .55, .094);
  if (!breakBar) {
    keys(s + .762, voicing.slice(1), .31, .065);
    keys(s + (bar % 2 ? 1.51 : 1.385), voicing, .28, .074);
  }
  bass(s, root, tag ? 1.85 : breakBar ? 1.18 : .58, .33);
  if (!breakBar) {
    bass(s + .756, root + 12, .18, .18);
    bass(s + 1, root, .31, .27);
    bass(s + (bar % 2 ? 1.51 : 1.38), root + 7, .2, .19);
  }
  melody[bar].forEach(([step,m], i) => {
    pluck(s + step / 4 + (step % 1 ? .012 : .003), m,
      (i ? .129 : .154) * (m > 76 ? .85 : 1), .17 * sin(i * 4 + bar), tag ? 2.4 : 5.3);
  });
  if (lift && !breakBar) {
    for (const [step, note] of [[1,0],[4,2],[5.5,1],[7,3]]) {
      pluck(s + step / 4 + .008, voicing[note], .067, step < 5 ? -.62 : .63, 9);
    }
  }
  for (const beat of breakBar ? [0] : bar % 2 ? [0, 1, 1.375] : [0, .75, 1.25]) {
    kick(s + beat, beat === 0 ? 1 : beat === 1 ? .92 : .73);
  }
  if (!breakBar || bar === 1 || bar === 17) {
    snap(s + .509, .81);
    if (!breakBar) snap(s + 1.506, .9);
    if (lift && bar % 2) snap(s + 1.765, .23);
    for (let j = 0; j < 8; j++) {
      const off = j % 2;
      shaker(s + j * .25 + .006 * off, off ? .129 : .059, .38 * sin(j * 2), j === 7 && !breakBar);
      if (lift && j % 3 === 1) shaker(s + j * .25 + .143, .061, -.41);
    }
  }
});
for (const end of [4, 8, 12, 16, 20, 24, 28, 32, 36]) sweep(end, end % 8 === 4 ? .14 : .068);
for (const [t, pan] of [[3.75,-.3],[8.25,.3],[12.25,.43],[15,-.33],[17.75,.3],[20,.21],[24.25,-.25],[28,-.2],[32.25,.32],[34.5,.21]]) {
  tap(t, pan, 6250);
  tap(t + .054, pan, 4880);
}

// Dotted eighth-note delay crosses the stereo field. Diffuse the room returns
// separately, leaving low-end transients dry.
function room(input, side) {
  const wet = mono();
  for (const lag of [1423, 1679, 1931, 2131, 2447, 2633]) {
    const delay = lag + side * 43, ring = new Float32Array(delay);
    let low = 0;
    for (let i = 0; i < frames; i++) {
      const j = i % delay;
      low += .43 * (ring[j] - low);
      ring[j] = input[i] + low * .72;
      wet[i] += low * .13;
    }
  }
  for (const delay of [601 + side * 19, 263 + side * 23, 113 + side * 11]) {
    const ring = new Float32Array(delay);
    for (let i = 0; i < frames; i++) {
      const j = i % delay, v = wet[i] + .62 * ring[j];
      wet[i] = ring[j] - .62 * v;
      ring[j] = v;
    }
  }
  return wet;
}

for (let i = .375 * rate; i < frames; i++) {
  for (const side of [0, 1]) lead[side][i] += lead[1 - side][i - .375 * rate] * (side ? .26 : .16);
}
const mix = stereo();
let power = 0;
for (const side of [0, 1]) {
  const send = mono();
  for (let i = 0; i < frames; i++) {
    send[i] = lead[side][i] + .28 * bed[side][i] + .45 * air[side][i];
  }
  const wet = room(send, side);
  let dc = 0;
  for (let i = 0; i < frames; i++) {
    const v = rhythm[side][i] + air[side][i] + .51 * wet[i] +
      (bed[side][i] + lead[side][i]) * (1 - duck[i]);
    dc += .0024 * (v - dc);
    const out = (v - dc) * Math.min(1, i / 220, (frames - i) / (rate * .6));
    mix[side][i] = out;
    power += out * out;
  }
}
const gain = .17 / Math.sqrt(power / (frames * 2));
const data = Buffer.alloc(frames * 4);
for (let i = 0; i < frames; i++) {
  for (const side of [0, 1]) {
    const value = 27100 * Math.tanh(gain * mix[side][i] / .83);
    data.writeInt16LE(Math.round(value), i * 4 + side * 2);
  }
}
await writeFile(output, data);
