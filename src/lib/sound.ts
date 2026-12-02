type SoundEffectKind = 'xp' | 'quiz_complete' | 'achievement' | 'level_up' | 'daily_reward';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtor) {
      audioCtx = new AudioCtor();
    }
  }
  return audioCtx;
}

export function playLearningSound(kind: SoundEffectKind, enabled = true) {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime;
    const notesByKind: Record<SoundEffectKind, number[]> = {
      xp: [523.25, 659.25],
      quiz_complete: [523.25, 659.25, 783.99],
      daily_reward: [587.33, 739.99, 880],
      achievement: [523.25, 659.25, 783.99, 1046.5],
      level_up: [440, 554.37, 659.25, 880, 1174.66],
    };

    const notes = notesByKind[kind];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      gain.gain.setValueAtTime(0.001, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.08 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.26);
    });
  } catch {
    // Ignore audio context blocks
  }
}
