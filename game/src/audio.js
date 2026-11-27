// Ringway Air sound: a WebAudio engine and wind bed whose pitch and volume follow the aircraft,
// plus small synthesized effects. No audio files: every sound is made here, and the engine only
// starts after the first user gesture, as browsers require.
'use strict';

const FlightAudio = (() => {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let engineFilter = null;
  let windGain = null;
  let muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      // Engine: a detuned saw pair through a low-pass, gain and pitch driven by setEngine.
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      const sub = ctx.createOscillator();
      sub.type = 'square';
      sub.frequency.value = 27.5;
      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 320;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(engineFilter);
      sub.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      sub.start();
      // Wind: looped noise buffer through a band-pass, gain driven by airspeed.
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 700;
      bp.Q.value = 0.6;
      windGain = ctx.createGain();
      windGain.gain.value = 0;
      noise.connect(bp);
      bp.connect(windGain);
      windGain.connect(ctx.destination);
      noise.start();
      return true;
    } catch (e) {
      return false;
    }
  }

  // throttle 0..1, speedKts 40..170: the engine note climbs with both.
  function setEngine(throttle, speedKts, running) {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const rpm = 50 + throttle * 65 + Math.max(0, speedKts - 60) * 0.22;
    engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    engineFilter.frequency.setTargetAtTime(240 + throttle * 700, t, 0.1);
    engineGain.gain.setTargetAtTime(running ? 0.028 + throttle * 0.05 : 0, t, 0.12);
    windGain.gain.setTargetAtTime(running ? Math.max(0, (speedKts - 45)) * 0.00045 : 0, t, 0.15);
  }

  function blip(freq, dur, type, vol, when = 0, slideTo = null) {
    if (!ctx || muted) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo !== null) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  function noiseBurst(dur, vol, freq) {
    if (!ctx || muted) return;
    const t = ctx.currentTime;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f);
    f.connect(g);
    g.connect(ctx.destination);
    src.start(t);
  }

  return {
    unlock: ensure,
    setEngine,
    ring() { blip(880, 0.16, 'sine', 0.16); blip(1318, 0.3, 'sine', 0.14, 0.07); },
    clip() { blip(520, 0.14, 'triangle', 0.12); },
    miss() { blip(196, 0.25, 'triangle', 0.08); },
    stall() { blip(1180, 0.09, 'square', 0.045); },
    touchdown() { noiseBurst(0.28, 0.22, 300); blip(72, 0.3, 'sine', 0.2); },
    crash() { noiseBurst(0.7, 0.3, 500); blip(55, 0.6, 'sawtooth', 0.16, 0, 30); },
    fanfare() { [523, 659, 784, 1046].forEach((f, i) => blip(f, 0.34, 'triangle', 0.13, i * 0.11)); },
    click() { blip(660, 0.06, 'triangle', 0.08); },
    toggleMute() {
      muted = !muted;
      if (ctx && engineGain) engineGain.gain.value = 0;
      if (ctx && windGain) windGain.gain.value = 0;
      return muted;
    },
    get muted() { return muted; },
  };
})();
