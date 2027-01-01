// Makes the calm music of the app from nothing but math: no recordings, so no licence is needed.
// bun scripts/calm-strings.js
// ffmpeg -i calm-strings.wav -af volume=-3.7dB -c:a aac -b:a 80k src/assets/calm-strings.m4a && rm calm-strings.wav
import { writeFileSync } from "node:fs";

const SR = 44100;
const midi = (n) => 440 * 2 ** ((n - 69) / 12);
let seed = 7;
function rnd() {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
}

function track(seconds) {
  const n = Math.round(seconds * SR);
  return { n, dry: [new Float32Array(n), new Float32Array(n)], wet: new Float32Array(n) };
}
function add(t, at, pan, send, samples) {
  const start = Math.round(at * SR);
  const l = Math.cos((pan * Math.PI) / 2),
    r = Math.sin((pan * Math.PI) / 2);
  for (let i = 0; i < samples.length; i++) {
    const k = (start + i) % t.n; // what rings past the end comes back at the start
    t.dry[0][k] += samples[i] * l;
    t.dry[1][k] += samples[i] * r;
    t.wet[k] += samples[i] * send;
  }
}
// Bowed strings: a few players, each a little out of tune, slow bow and slow vibrato.
function bow(note, dur, vol, soft = 1.9, attack = 2.5, release = 3.5) {
  const n = Math.round((dur + release) * SR),
    out = new Float32Array(n),
    f = midi(note);
  const top = Math.min(14, Math.floor(6000 / f));
  for (let v = 0; v < 4; v++) {
    const detune = 2 ** (((rnd() - 0.5) * 14) / 1200),
      rate = 4.2 + rnd() * 1.1,
      ph0 = rnd() * 6.28;
    const size = 2048,
      table = new Float32Array(size + 1);
    for (let h = 1; h <= top; h++) {
      const a = 1 / h ** soft,
        p = rnd() * 6.28;
      for (let i = 0; i <= size; i++) table[i] += a * Math.sin((2 * Math.PI * h * i) / size + p);
    }
    let ph = rnd();
    for (let i = 0; i < n; i++) {
      const s = i / SR,
        vib = 1 + 0.0022 * Math.min(1, s / 3) * Math.sin(6.28 * rate * s + ph0);
      ph += (f * detune * vib) / SR;
      ph -= Math.floor(ph);
      const x = ph * size,
        k = x | 0;
      const up = Math.min(1, s / attack),
        down = s > dur ? Math.max(0, 1 - (s - dur) / release) : 1;
      const env = (0.5 - 0.5 * Math.cos(Math.PI * up)) * (0.5 - 0.5 * Math.cos(Math.PI * down));
      out[i] +=
        ((table[k] + (table[k + 1] - table[k]) * (x - k)) *
          env *
          vol *
          (0.92 + 0.08 * Math.sin(0.9 * s + ph0))) /
        4;
    }
  }
  return out;
}
// A small bell: a few pure tones that fade at their own speed.
function bell(note, vol, long = 1) {
  const f = midi(note),
    n = Math.round(6 * long * SR),
    out = new Float32Array(n);
  for (const [ratio, a, fade] of [
    [1, 1, 2.2],
    [1.003, 0.5, 2.0],
    [2.01, 0.28, 1.1],
    [2.99, 0.14, 0.6],
    [5.4, 0.05, 0.18],
  ])
    if (f * ratio < 12000)
      for (let i = 0; i < n; i++) {
        const s = i / SR;
        out[i] +=
          vol *
          a *
          Math.sin(6.2832 * f * ratio * s) *
          Math.exp(-s / (fade * long)) *
          Math.min(1, s / 0.006);
      }
  for (let i = 0; i < SR; i++) out[n - 1 - i] *= i / SR;
  return out;
}
// A large, soft room. It runs around the loop twice, so its tail crosses the seam.
function room(t, amount, decay) {
  const sizes = [
    [1687, 1933, 2311, 2741, 3137, 3673],
    [1723, 1987, 2269, 2801, 3203, 3593],
  ];
  return sizes.map((side, c) => {
    const combs = side.map((d) => ({
      b: new Float32Array(d),
      i: 0,
      g: 0.001 ** (d / SR / decay),
      z: 0,
    }));
    const alls = [
      [556 + c * 23, 0],
      [441 + c * 23, 0],
      [341 + c * 23, 0],
    ].map(([d]) => ({ b: new Float32Array(d), i: 0 }));
    const out = new Float32Array(t.n);
    for (let pass = 0; pass < 2; pass++)
      for (let i = 0; i < t.n; i++) {
        const x = t.wet[(i - 900 + t.n) % t.n];
        let y = 0;
        for (const m of combs) {
          const v = m.b[m.i];
          m.z = v * 0.55 + m.z * 0.45;
          m.b[m.i] = x + m.z * m.g;
          m.i = (m.i + 1) % m.b.length;
          y += v;
        }
        y /= 6;
        for (const m of alls) {
          const v = m.b[m.i],
            w = y + v * 0.5;
          m.b[m.i] = w;
          m.i = (m.i + 1) % m.b.length;
          y = v - w * 0.5;
        }
        out[i] = t.dry[c][i] + y * amount;
      }
    return out;
  });
}
function save(name, chans) {
  let peak = 0;
  for (const c of chans) for (const x of c) peak = Math.max(peak, Math.abs(x));
  const n = chans[0].length,
    b = Buffer.alloc(44 + n * 4),
    g = 0.7 / peak;
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + n * 4, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(2, 22);
  b.writeUInt32LE(SR, 24);
  b.writeUInt32LE(SR * 4, 28);
  b.writeUInt16LE(4, 32);
  b.writeUInt16LE(16, 34);
  b.write("data", 36);
  b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 2; c++)
      b.writeInt16LE(Math.round(chans[c][i] * g * 32767), 44 + i * 4 + c * 2);
  writeFileSync(`${name}.wav`, b);
}

// Slow chords in D, a bell on some of the changes.
{
  const bar = 8,
    chords = [
      [38, 57, 62, 66],
      [43, 55, 59, 66],
      [47, 57, 62, 66],
      [45, 57, 61, 64],
      [43, 59, 62, 67],
      [38, 57, 62, 69],
      [40, 55, 59, 64],
      [45, 57, 62, 64],
    ];
  const t = track(bar * chords.length);
  for (const [i, notes] of chords.entries())
    for (const [v, n] of notes.entries())
      add(t, i * bar, [0.5, 0.3, 0.7, 0.55][v], 0.5, bow(n, bar - 1.2, v ? 0.3 : 0.42));
  const bells = [
    [3, 86, 0.6],
    [12.5, 81, 0.4],
    [19, 90, 0.65],
    [20.2, 86, 0.6],
    [30, 88, 0.35],
    [36, 83, 0.6],
    [44.5, 86, 0.4],
    [45.7, 93, 0.45],
    [54, 88, 0.6],
    [60.5, 81, 0.4],
  ];
  for (const [at, n, pan] of bells) add(t, at, pan, 0.8, bell(n, 0.075));
  // A quarter second more on each side: the player can loop inside the file, away from its ends.
  const edge = SR / 4;
  const loop = room(t, 0.9, 3.5).map((c) =>
    Float32Array.from({ length: t.n + 2 * edge }, (_, i) => c[(i - edge + t.n) % t.n]),
  );
  save("calm-strings", loop);
}
