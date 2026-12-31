// Small sounds, made on the fly with Web Audio (no files to download). Off unless turned on in Settings.
let ac = null;
const ctx = () => (ac ||= new (window.AudioContext || window.webkitAudioContext)());

function tone(freq, start, dur, { type = 'sine', vol = 0.12, to = null } = {}) {
  const a = ctx(), o = a.createOscillator(), g = a.createGain(), t = a.currentTime + start;
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t); o.stop(t + dur + 0.02);
}

const SOUNDS = {
  tick: () => tone(1046, 0, 0.09, { type: 'triangle', vol: 0.09 }),
  bloom: () => { tone(784, 0, 0.18, { vol: 0.08 }); tone(988, 0.07, 0.2, { vol: 0.07 }); tone(1318, 0.14, 0.3, { vol: 0.06 }); },
  drop: () => tone(900, 0, 0.16, { vol: 0.1, to: 380 }),
  coin: () => { tone(1318, 0, 0.08, { type: 'square', vol: 0.04 }); tone(1760, 0.07, 0.22, { type: 'square', vol: 0.035 }); },
  chime: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.08, 0.35, { vol: 0.07 })),
  level: () => [392, 523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, i * 0.07, 0.4, { type: 'triangle', vol: 0.07 })),
};

export function play(name) {
  try { const a = ctx(); if (a.state === 'suspended') a.resume(); SOUNDS[name]?.(); } catch (e) {}
}
