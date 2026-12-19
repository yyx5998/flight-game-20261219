// sound.js — every sound is synthesized with WebAudio: the little
// engine, wind over the wings, ring chimes and landing thuds.
// No audio files, so the game plays offline from its own folder.

let audioCtx = null;
let engineOsc = null, engineGain = null;
let windGain = null;
let soundMuted = false;
let lastStallBeep = 0;

export function initSound() {
  if (audioCtx) { if (audioCtx.state === 'suspended') audioCtx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  audioCtx = new AC();

  // Engine: a low sawtooth through a muffling filter, pitch follows rpm.
  engineOsc = audioCtx.createOscillator();
  engineOsc.type = 'sawtooth';
  engineOsc.frequency.value = 52;
  const engineFilter = audioCtx.createBiquadFilter();
  engineFilter.type = 'lowpass';
  engineFilter.frequency.value = 420;
  engineGain = audioCtx.createGain();
  engineGain.gain.value = 0;
  engineOsc.connect(engineFilter).connect(engineGain).connect(audioCtx.destination);
  engineOsc.start();

  // Wind: looped filtered noise, louder with airspeed.
  const len = audioCtx.sampleRate * 2;
  const buffer = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const wind = audioCtx.createBufferSource();
  wind.buffer = buffer;
  wind.loop = true;
  const windFilter = audioCtx.createBiquadFilter();
  windFilter.type = 'bandpass';
  windFilter.frequency.value = 700;
  windFilter.Q.value = 0.6;
  windGain = audioCtx.createGain();
  windGain.gain.value = 0;
  wind.connect(windFilter).connect(windGain).connect(audioCtx.destination);
  wind.start();
}

export function setMuted(value) {
  soundMuted = value;
  if (audioCtx && soundMuted) {
    engineGain.gain.value = 0;
    windGain.gain.value = 0;
  }
  return soundMuted;
}

// Called every frame with the flight state.
export function updateEngine(throttle, speed, airborne) {
  if (!audioCtx || soundMuted) return;
  const t = audioCtx.currentTime;
  const rpm = 46 + throttle * 96 + speed * 0.22;
  engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
  engineGain.gain.setTargetAtTime(0.028 + throttle * 0.075, t, 0.1);
  windGain.gain.setTargetAtTime(airborne ? Math.min(0.11, speed * 0.0009) : 0.008, t, 0.15);
}

function tone(freq, start, dur, type = 'sine', gain = 0.16) {
  if (!audioCtx || soundMuted) return;
  const osc = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  const t0 = audioCtx.currentTime + start;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
  osc.connect(g).connect(audioCtx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

export function ringChime(done, total) {
  const base = 660 + done * 55;
  tone(base, 0, 0.5, 'sine', 0.18);
  tone(base * 1.5, 0.07, 0.55, 'sine', 0.14);
  if (done >= total) {
    tone(880, 0.16, 0.6, 'sine', 0.16);
    tone(1174, 0.28, 0.8, 'sine', 0.16);
  }
}

export function parcelChime() {
  tone(987, 0, 0.35, 'triangle', 0.16);
  tone(1318, 0.09, 0.45, 'triangle', 0.14);
}

export function touchdownSound() {
  tone(120, 0, 0.22, 'sine', 0.22);
  tone(84, 0.03, 0.3, 'sine', 0.18);
}

export function thudSound(damage) {
  tone(64, 0, 0.5, 'sine', Math.min(0.4, 0.16 + damage * 0.004));
  tone(210, 0, 0.14, 'square', 0.05);
}

export function crashSound() {
  tone(52, 0, 0.9, 'sine', 0.42);
  tone(160, 0, 0.3, 'sawtooth', 0.1);
  tone(96, 0.12, 0.7, 'triangle', 0.16);
}

export function completeFanfare() {
  [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.14, 0.75, 'triangle', 0.17));
  tone(1318, 0.6, 1.1, 'sine', 0.14);
}

export function stallBeep(now) {
  if (now - lastStallBeep < 0.55) return;
  lastStallBeep = now;
  tone(1180, 0, 0.16, 'square', 0.045);
}
