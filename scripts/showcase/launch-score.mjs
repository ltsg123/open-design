// Original 120 BPM launch theme. Render locally with Node, no samples required.
// node scripts/showcase/launch-score.mjs /tmp/launch.pcm
import { writeFile } from 'node:fs/promises';

const output = process.argv[2];
if (!output) throw Error('Supply an output file for the 48 kHz stereo s16le score');
const sr = 48000, samples = 55 * sr;
const channel = () => new Float32Array(samples);
const pair = () => [channel(), channel()];
const kit = pair(), sub = pair(), chords = pair(), strings = pair(), fx = pair();
const pump = channel();
const { sin, cos, exp, tanh, PI } = Math;
const tau = 2 * PI;
const pitch = n => tau * 440 * 2 ** ((n - 69) / 12);
let state = 229494;
const rand = () => (state = Math.imul(state, 1664525) + 1013904223 >>> 0) / 2 ** 31 - 1;

function voice([left, right], at, duration, gain, pan, oscillator) {
  const start = Math.round(at * sr);
  const count = Math.min(samples - start, Math.round(duration * sr));
  const l = gain * cos((pan + 1) * PI / 4), r = gain * sin((pan + 1) * PI / 4);
  for (let i = 0; i < count; i++) {
    const sample = oscillator(i / sr) * Math.min(1, i / 18, (count - i) / 320);
    left[start + i] += l * sample;
    right[start + i] += r * sample;
  }
}

// A short picked attack over a sustained tone from a second vibrating string.
function picking(s, midi, level, pan, sustain = .28) {
  const w = pitch(midi), pick = rand() * .08;
  voice(strings, s, sustain * 6, level, pan, t => {
    const x = w * (t + .00012 * (1 - exp(-66 * t)));
    const body = sin(x) + .21 * sin(x * 1.0018);
    const overtones = (.26 + pick) * sin(2.001 * x) + .23 * sin(3.002 * x) * exp(-8 * t)
      + .091 * sin(5.016 * x) * exp(-22 * t);
    return (1 - exp(-600 * t)) * exp(-t / sustain) * (body + overtones * exp(-7 * t));
  });
}

// Felt hammer and reed. Short stabs interlock with the bass on syncopated beats.
function keyboard(s, notes, duration, gain) {
  notes.forEach((n, index) => {
    const w = pitch(n);
    voice(chords, s + .009 * index, duration + .25, gain * (1 + rand() * .08),
      [-.38, .38, -.24, .65, -.65][index], t => {
        const x = w * t;
        const env = (1 - exp(-215 * t)) * exp(-1.52 * t - 20 * Math.max(0, t - duration));
        const tine = sin(x + .27 * exp(-6 * t) * sin(2.013 * x));
        return env * (tine + .31 * sin(x * 1.002) + .17 * sin(x * 2) + .12 * exp(-27 * t) * sin(4.87 * x));
      });
  });
}

function halo(s, notes, duration, level) {
  // The oscillators start at different phases, then drift apart in stereo.
  notes.forEach((n, i) => {
    const w = pitch(n), phase = rand() * PI;
    for (const side of [-1, 1]) {
      const drift = (.28 + .22 * rand()) * tau * side;
      voice(chords, s, duration + .62, level, side * .87, t => {
        const x = (w + drift) * t + phase + .38 * sin(3.1 * t + i);
        const env = (1 - exp(-4.7 * t)) * exp(-.28 * t - 8 * Math.max(0, t - duration));
        return env * (sin(x) + .22 * sin(2 * x) + .095 * sin(3 * x));
      });
    }
  });
}

function bass(s, note, duration, level, slide = 0) {
  const w = pitch(note);
  voice(sub, s, duration + .1, level, 0, t => {
    const x = w * (t + .00074 * (1 - exp(-62 * t)) + slide * .022 * (1 - exp(-45 * t)));
    const env = (1 - exp(-185 * t)) * exp(-1.15 * t - 52 * Math.max(0, t - duration));
    return env * (sin(x) + .38 * sin(2 * x) + exp(-6 * t) * (.21 * sin(3 * x) + .11 * sin(4 * x)));
  });
}

function drum(s, gain) {
  const offset = Math.round(s * sr);
  voice(kit, s, .35, gain * .6, 0, t => {
    const x = tau * (48 * t + 1.76 * (1 - exp(-55 * t)) + .33 * (1 - exp(-310 * t)));
    return exp(-12 * t) * (sin(x) + .14 * sin(2 * x) + .12 * rand() * exp(-520 * t));
  });
  for (let i = 0; i < .4 * sr; i++) {
    pump[offset + i] += gain * .57 * (1 - exp(-i / 70)) * exp(-i / 4550);
  }
}

function rim(s, gain) {
  voice(kit, s, .15, .22 * gain, .05, t =>
    exp(-33 * t) * (sin(1250 * t + .47 * (1 - exp(-125 * t))) + .58 * sin(2780 * t)));
  for (const [delay, pan, slope] of [[0,0,145], [.009,.42,92], [.017,-.42,27]]) {
    let a = 0, b = 0;
    voice(kit, s + delay, .22, .37 * gain, pan, t => {
      a += .58 * (rand() - a);
      b += .16 * (a - b);
      return (a - b) * exp(-slope * t);
    });
  }
}

function silk(s, gain, pan, decay) {
  let previous = 0, low = 0;
  voice(kit, s, .3, gain, pan, t => {
    const noise = rand();
    low += .51 * (noise - previous - low);
    previous = noise;
    return low * (1 - exp(-450 * t)) * exp(-t * decay);
  });
}

function air(s, gain, duration, direction = 1) {
  for (const side of [-1, 1]) {
    let low = 0, mid = 0;
    voice(fx, s - duration, duration + .54, gain, side * .75, t => {
      const d = t - duration + side * direction * .039;
      const env = exp(-Math.abs(d) * (d < 0 ? 4 / duration : 12));
      low += (.043 + .16 * env) * (rand() - low);
      mid += .037 * (low - mid);
      return (low - mid) * env;
    });
  }
}

function click(s, pan, gain = 1) {
  for (const [delay, w, level] of [[0, 6920, .157], [.061, 4650, .092]]) {
    voice(fx, s + delay, .064, level * gain, pan, t =>
      exp(-127 * t) * (sin(w * t) + .41 * sin(2.74 * w * t) + .25 * rand()));
  }
}

function send(s, pan) {
  air(s + .13, .135, .14, pan < 0 ? 1 : -1);
  voice(fx, s, .31, .103, pan, t => {
    const x = tau * (880 * t - 20 * (1 - exp(-18 * t)));
    return (1 - exp(-135 * t)) * exp(-17 * t) * (sin(x) + .12 * sin(2 * x));
  });
}

// Bass root followed by the keyboard voicing. Melody positions use eighth notes.
const G = [31, 50, 54, 57, 59], D = [38, 50, 54, 57, 64];
const A = [33, 52, 54, 59, 61], Bm = [35, 50, 54, 57, 61];
const Em = [28, 50, 54, 55, 59], Fm = [30, 52, 57, 61, 66];
const suspension = [33, 52, 55, 59, 62], resolve = [38, 50, 54, 57, 59, 64];
const bars = [
  // The opening motif moves between the two halves of the split screen.
  [0, G, 0, [[0,66],[1.5,69],[3,71],[6,74]]],
  [2, Bm, 1, [[0,73],[3,71],[5,69],[6.5,66]]],
  [4, A, 1, [[0,64],[2,69],[3.5,71],[6,73]]],
  // Codex draft. A two-beat suspension sets up the edit at 13 seconds.
  [6, D, 2, [[0,74],[3,69],[5,66]]],
  [8, Fm, 2, [[1,64],[3,61],[6,69]]],
  [10,G, 2, [[0,66],[1.5,69],[3,71],[6,74]]],
  [12,suspension, 0, [[0,76],[1.5,74],[3,69]]],
  // Manual edits, colour and alignment.
  [13,D, 3, [[0,66],[1.5,69],[3,74],[6,69]]],
  [15,Bm,3, [[0,71],[3,69],[5,66]]],
  [17,G, 3, [[0,62],[2,66],[3.5,69],[6,71]]],
  [19,Em,3, [[1,67],[3,66],[6,64]]],
  [21,Fm,3, [[0,61],[1.5,64],[3,69],[6,73]]],
  [23,suspension, 2, [[0,71],[3,69],[5,64]]],
  // Remove the beat for the comment, pick it back up with the answer.
  [25,G, 0, [[0,66],[1.5,69],[3,71]]],
  [27,A, 0, [[0,64],[3,69],[6,73]]],
  [29,Bm,2, [[0,74],[2,73],[3.5,71],[6,69]]],
  [31,Fm,2, [[1,66],[3,64],[6,69]]],
  [33,suspension, 1, [[0,71],[1.5,74],[3,76],[6,73]]],
  // Working prototypes. Raise the melody an octave and widen the strings.
  [35,D, 4, [[0,78],[1.5,81],[3,83],[6,81]]],
  [37,Fm,4, [[0,76],[3,73],[5,69]]],
  [39,G, 4, [[0,71],[2,74],[3.5,78],[6,76]]],
  [41,Bm,4, [[1,74],[3,71],[6,69]]],
  [43,Em,4, [[0,67],[1.5,71],[3,76],[5,74],[6.5,71]]],
  // Implementation and route page.
  [45,G, 3, [[0,66],[1.5,69],[3,71],[6,74]]],
  [47,Bm,3, [[0,73],[2,74],[3.5,76],[6,78]]],
  [49,A, 1, [[0,76],[2,73],[4,69],[6,64]]],
  // Resolving brand signature.
  [51,resolve, 0, [[0,66],[1.5,69],[3,71],[5,74]]]
];

for (const [s, [root, ...notes], energy, melody] of bars) {
  const end = s === 51, span = end ? 4 : s === 12 ? 1 : 2;
  const accent = energy === 4;
  const space = energy < 2;
  keyboard(s, notes, space ? span * .72 : .44, .071);
  if (space || accent || s === 13 || s === 21 || s === 45) {
    halo(s, notes, span * .82, accent ? .046 : .036);
  }
  bass(s, root, space ? span * .58 : .45, energy ? .389 : .216);
  if (s !== 25 && s !== 27) drum(s, energy ? 1 : .71);
  if (!space) {
    keyboard(s + .759, notes.slice(1), .16, .051);
    keyboard(s + 1.39, notes, .27, .061);
    bass(s + .634, root + 12, .168, .184);
    bass(s + .998, root, .23, .299, .21);
    bass(s + 1.38, root + 7, .23, .224);
    drum(s + (energy >= 3 ? 1 : .75), .9);
    drum(s + (energy >= 3 ? 1.38 : 1.25), .7);
    if (accent) drum(s + .76, .52);
    rim(s + .506, .84);
    rim(s + 1.507, .93);
    if (energy >= 3 && s % 4 === 1) rim(s + 1.777, .26);
  }
  if (energy) {
    for (let j = 0; j < (space ? 6 : 8); j++) {
      const off = j % 2;
      silk(s + j / 4 + off * .006, off ? .112 : .048, .44 * sin(2 * j), j === 7 ? 17 : 54);
      if (energy >= 3 && j % 3 === 1) silk(s + j / 4 + .142, .059, -.47, 69);
    }
    if (space) rim(s + .507, .57);
  }
  if (energy >= 3) {
    for (const [step, i] of [[1,0],[4,2],[5.5,1],[7,3]]) {
      picking(s + step / 4 + .011, notes[i] + (accent ? 12 : 0), .053, step < 5 ? -.64 : .62, .086);
    }
  }
  if (accent) keyboard(s + .255, notes.slice(1).map(n => n + 12), .17, .034);
  melody.forEach(([step,n], i) => {
    const pan = (s < 6 ? .46 : .18) * sin(i * 3.9 + s);
    const gain = (i ? .113 : .141) * (n > 76 ? .79 : 1);
    picking(s + step / 4 + (step % 1 ? .013 : .003), n, gain, pan, end ? .63 : space ? .35 : .218);
    if (accent || end) picking(s + step / 4 + .029, n + (end ? 12 : -12), gain * .34, -.51, .31);
  });
}

// Scene transitions and small UI transients. All offsets are seconds on the film.
for (const s of [6,13,25,35,45,51]) air(s, .165, .69, s % 3 ? 1 : -1);
for (const s of [2,10,17,21,29,33,39,43,49]) air(s, .082, .34);
// Physical clicks and short, quieter fingertip gestures.
for (const [time, pan, level] of [
  [9.5, .27], [13.65, .36], [16.3, -.4], [20, .49], [23.9, .22, 1.2],
  [26.1, .33], [28.6, .38], [31.35, -.14, .88], [36.3, .24],
  [37.25, -.15], [38.25, .18], [40.25, .21], [43.6, -.36, .82],
  [46.5, -.31], [48.65, .23, 1.16], [50, .3]
]) click(time, pan, level);
for (const s of [16.3, 26.1]) {
  for (const offset of [.16,.27,.415,.51,.62]) click(s + offset, .22 * rand(), .34);
}
send(9.54, .28);
send(28.64, -.33);
send(46.54, .27);
picking(31.385, 73, .067, -.22, .17);
picking(31.482, 76, .058, .23, .2);
air(13.96, .093, .29, 1);
air(23.92, .109, .22, -1);
air(48.85, .104, .19, 1);

// Buildups are intentionally brief. Leave the last half beat open before the cut.
for (const [s, gain] of [[12,.42],[24,.35],[34,.72],[44,.48],[50,.34]]) {
  for (let i = 0; i < 6; i++) silk(s + i / 8, gain * (.045 + i * .032), -.58 + i * .23, 39);
}

// An eight-line feedback delay network. The reflection matrix keeps energy
// even between channels. High frequencies dissipate faster on each bounce.
const delays = [1543, 1811, 1999, 2237, 2549, 2731, 2953, 3221];
const taps = delays.map(size => new Float32Array(size));
const feedback = new Float64Array(delays.length);
const wet = pair();
for (let i = 0; i < samples; i++) {
  let mean = 0;
  for (let j = 0; j < taps.length; j++) {
    const line = taps[j];
    feedback[j] += .46 * (line[i % line.length] - feedback[j]);
    mean += feedback[j] * .25;
  }
  for (let j = 0; j < taps.length; j++) {
    const k = j % 2, line = taps[j];
    const send = strings[k][i] + .52 * chords[k][i] + .63 * fx[k][i] + .069 * kit[k][i];
    line[i % line.length] = send * (j < 4 ? 1 : -1) + (mean - feedback[j]) * .767;
    wet[k][i] += (j % 4 < 2 ? 1 : -1) * feedback[j] * .135;
  }
}
// Pull back for the comment. Leave the timing cues audible across that break.
const levels = [[0,.96],[4,.86],[5.99,.92],[6,1],[12,.87],[13,1.03],[24.65,.94],
  [25,.75],[28.4,.74],[29,1],[33,.98],[34.88,.8],[35,1.1],[44.9,1.055],
  [45,1.025],[49,.97],[50.8,.85],[51,1.01],[55,.84]];
const mixed = pair();
let segment = 0;
let power = 0;
for (let i = 0; i < samples; i++) {
  const t = i / sr;
  while (t > levels[segment + 1][0]) segment++;
  const [t0, a] = levels[segment], [t1, b] = levels[segment + 1];
  const level = a + (b - a) * (t - t0) / (t1 - t0);
  for (const k of [0, 1]) {
    const echo = i < .375 * sr ? 0 : strings[1 - k][i - .375 * sr] * (k ? .227 : .169);
    strings[k][i] += echo;
    mixed[k][i] = fx[k][i] + level * (kit[k][i] + wet[k][i] * .94 + sub[k][i] * (1 - pump[i])
      + (chords[k][i] + strings[k][i]) * (1 - .67 * pump[i]));
  }
}
for (const track of mixed) {
  let low = 0;
  for (let i = 0; i < samples; i++) {
    low += .0021 * (track[i] - low);
    track[i] = (track[i] - low) * Math.min(1, i / 175, (samples - i) / (.67 * sr));
    power += track[i] ** 2;
  }
}
const gain = .171 / Math.sqrt(power / (samples * 2));
const pcm = Buffer.alloc(samples * 4);
for (let i = 0; i < samples; i++) {
  for (const side of [0,1]) {
    pcm.writeInt16LE(Math.round(27700 * tanh(mixed[side][i] * gain / .845)), i * 4 + side * 2);
  }
}
await writeFile(output, pcm);
