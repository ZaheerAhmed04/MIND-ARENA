let audioCtx = null;

function getCtx() {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) audioCtx = new AudioContextClass();
  }
  return audioCtx;
}

function playTone(freq, duration = 0.12, type = 'sine', gainVal = 0.08) {
  try {
    const ctx = getCtx();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(gainVal, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch {
    // Ignore audio context autoplay blocks
  }
}

export const soundFX = {
  correct(enabled = true) {
    if (!enabled) return;
    playTone(523.25, 0.1, 'triangle', 0.08);
    setTimeout(() => playTone(659.25, 0.14, 'triangle', 0.08), 75);
  },
  wrong(enabled = true) {
    if (!enabled) return;
    playTone(220, 0.18, 'sawtooth', 0.06);
    setTimeout(() => playTone(165, 0.22, 'sawtooth', 0.06), 90);
  },
  join(enabled = true) {
    if (!enabled) return;
    playTone(440, 0.09, 'sine', 0.06);
  },
  eliminated(enabled = true) {
    if (!enabled) return;
    playTone(196, 0.2, 'sawtooth', 0.08);
    setTimeout(() => playTone(130.8, 0.35, 'sawtooth', 0.08), 150);
  },
  victory(enabled = true) {
    if (!enabled) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      setTimeout(() => playTone(f, 0.18, 'triangle', 0.09), i * 110);
    });
  },
};
