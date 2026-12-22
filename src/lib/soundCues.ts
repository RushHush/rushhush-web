// Synthesized acoustic cues via Web Audio API (zero external audio files).
export type CueKind = 'join' | 'leave' | 'mute' | 'unmute' | 'deafen';

let sharedCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    if (!sharedCtx) {
      sharedCtx = new AudioContext();
    }
    if (sharedCtx.state === 'suspended') {
      void sharedCtx.resume();
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

export function playCue(kind: CueKind, enabled = true) {
  if (!enabled) return;
  const ctx = getCtx();
  if (!ctx) return;

  const tones: [number, number, number][] =
    kind === 'join'
      ? [
          [440, 0, 0.08],
          [587.33, 0.08, 0.1],
        ]
      : kind === 'leave'
        ? [
            [523.25, 0, 0.08],
            [349.23, 0.08, 0.1],
          ]
        : kind === 'mute'
          ? [[330, 0, 0.07]]
          : kind === 'unmute'
            ? [[520, 0, 0.07]]
            : [[260, 0, 0.1]];

  const base = ctx.currentTime;
  for (const [freq, offset, dur] of tones) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, base + offset);
    gain.gain.setValueAtTime(0.0001, base + offset);
    gain.gain.exponentialRampToValueAtTime(0.06, base + offset + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, base + offset + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(base + offset);
    osc.stop(base + offset + dur + 0.01);
  }
}
