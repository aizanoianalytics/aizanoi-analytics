/** AizanoiOS system sounds — short synthesized tones, no audio files to download. */

let contextPromise = null;

function audioContext() {
  if (!contextPromise) {
    contextPromise = new Promise((resolve, reject) => {
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) { reject(new Error('Web Audio unavailable')); return; }
        resolve(new Ctx());
      } catch (error) { reject(error); }
    });
  }
  return contextPromise;
}

/* [startFreq, endFreq, oscillatorType] */
const toneMap = {
  click: [650, 0, 'square'],
  open: [440, 660, 'triangle'],
  close: [330, 220, 'triangle'],
  error: [160, 110, 'sawtooth'],
  notification: [784, 988, 'sine'],
  startup: [523, 880, 'sine'],
  shutdown: [440, 220, 'sine'],
  camera: [900, 300, 'square'],
  trash: [300, 200, 'triangle'],
};

async function playTone(name) {
  const tone = toneMap[name];
  if (!tone) return false;
  try {
    const ctx = await audioContext();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const [start, end, type] = tone;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(start, ctx.currentTime);
    if (end && end !== start) osc.frequency.exponentialRampToValueAtTime(end, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.2);
    return true;
  } catch (_) {
    return false;
  }
}

/** Play a named system sound. Never throws: a blocked AudioContext only means silence. */
export function playSound(name = 'click') {
  return playTone(name);
}
