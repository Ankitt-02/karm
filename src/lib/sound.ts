/**
 * Local Web Audio synthesizer for KARM session completion chimes.
 * Generates clean tones locally without external network fetches so it works offline and in Tauri desktop.
 */

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

/**
 * Subtle single chime when a focus work block finishes.
 */
export function playFocusCompletionChime(): void {
  const AudioCtx = getAudioContextConstructor();
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(528, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    // Ignore audio context blocks in headless/sandbox environments
  }
}

/**
 * Plays four distinct, pleasant bell chimes ("Ting. Ting. Ting. Ting.") when an active
 * YouTube or Instagram entertainment timer reaches 00:00.
 */
export function playEntertainmentEndBell(): boolean {
  const AudioCtx = getAudioContextConstructor();
  if (!AudioCtx) return false;

  try {
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }

    const baseTime = ctx.currentTime + 0.02;
    const chimeOffsets = [0, 0.36, 0.72, 1.08]; // 4 distinct chimes

    chimeOffsets.forEach((offset, idx) => {
      const startAt = baseTime + offset;
      const stopAt = startAt + 0.32;

      // Fundamental crisp bell tone + gentle harmonic shimmer on the 4th strike
      const fundamental = ctx.createOscillator();
      const harmonic = ctx.createOscillator();
      const gain = ctx.createGain();
      const harmonicGain = ctx.createGain();

      const freq = idx === 3 ? 1174.66 : 1046.5; // C6, C6, C6, D6 crisp bell cadence
      fundamental.type = 'sine';
      fundamental.frequency.setValueAtTime(freq, startAt);

      harmonic.type = 'sine';
      harmonic.frequency.setValueAtTime(freq * 2.0, startAt);

      gain.gain.setValueAtTime(0.001, startAt);
      gain.gain.linearRampToValueAtTime(0.11, startAt + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, stopAt);

      harmonicGain.gain.setValueAtTime(0.001, startAt);
      harmonicGain.gain.linearRampToValueAtTime(0.035, startAt + 0.01);
      harmonicGain.gain.exponentialRampToValueAtTime(0.0005, startAt + 0.22);

      fundamental.connect(gain);
      harmonic.connect(harmonicGain);
      gain.connect(ctx.destination);
      harmonicGain.connect(ctx.destination);

      fundamental.start(startAt);
      fundamental.stop(stopAt);
      harmonic.start(startAt);
      harmonic.stop(stopAt);
    });

    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        void ctx.close().catch(() => undefined);
      }, 2200);
    }
    return true;
  } catch {
    return false;
  }
}
