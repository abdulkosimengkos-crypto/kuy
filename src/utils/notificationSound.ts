export const PROFESSIONAL_MOTTO =
  'Terencana, Disiplin, dan Memberi Manfaat Berkelanjutan';

export interface NotificationSoundHandle {
  stop: () => void;
  played: Promise<boolean>;
}

function normalizeVolume(volume: number): number {
  if (!Number.isFinite(volume)) return 0.65;
  return Math.max(0, Math.min(1, volume));
}

function createAudioEngine(): {
  startCtx: () => Promise<AudioContext | null>;
  stop: () => void;
  isStopped: () => boolean;
  registerTimer: (id: number) => void;
} {
  let stopped = false;
  let audioCtx: AudioContext | null = null;
  const timers: number[] = [];

  const stop = () => {
    stopped = true;
    while (timers.length > 0) {
      const id = timers.pop();
      if (id !== undefined) window.clearTimeout(id);
    }
    if (audioCtx) {
      try {
        void audioCtx.close();
      } catch {
        // ignore close errors
      }
      audioCtx = null;
    }
  };

  const startCtx = async (): Promise<AudioContext | null> => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') {
        try {
          await audioCtx.resume();
        } catch {
          stop();
          return null;
        }
      }
      if (audioCtx.state !== 'running' || stopped) {
        stop();
        return null;
      }
      return audioCtx;
    } catch {
      stop();
      return null;
    }
  };

  return {
    startCtx,
    stop,
    isStopped: () => stopped,
    registerTimer: (id: number) => timers.push(id),
  };
}

/**
 * Plays a pleasant 5-second harmonic notification chime scaled by user volume (0..1).
 */
export function playFiveSecondNotificationChime(
  volume = 0.65
): NotificationSoundHandle {
  const safeVol = normalizeVolume(volume);
  if (safeVol <= 0) {
    return { stop: () => {}, played: Promise.resolve(true) };
  }

  const engine = createAudioEngine();
  const played = (async (): Promise<boolean> => {
    const ctx = await engine.startCtx();
    if (!ctx || engine.isStopped()) return false;

    try {
      const master = ctx.createGain();
      // Scale 0..1 cleanly to audible 0..0.75 headroom
      master.gain.setValueAtTime(safeVol * 0.75, ctx.currentTime);
      master.connect(ctx.destination);

      const notes: { offset: number; freq: number; duration: number }[] = [
        { offset: 0.0, freq: 523.25, duration: 0.55 }, // C5
        { offset: 0.22, freq: 659.25, duration: 0.6 }, // E5
        { offset: 0.44, freq: 783.99, duration: 0.75 }, // G5
        { offset: 0.68, freq: 1046.5, duration: 0.9 }, // C6
        { offset: 1.65, freq: 587.33, duration: 0.55 }, // D5
        { offset: 1.87, freq: 739.99, duration: 0.6 }, // F#5
        { offset: 2.09, freq: 880.0, duration: 0.75 }, // A5
        { offset: 2.33, freq: 1046.5, duration: 0.9 }, // C6
        { offset: 3.3, freq: 523.25, duration: 0.55 }, // C5
        { offset: 3.55, freq: 659.25, duration: 0.65 }, // E5
        { offset: 3.8, freq: 783.99, duration: 0.8 }, // G5
        { offset: 4.05, freq: 1046.5, duration: 0.95 }, // C6
      ];

      const now = ctx.currentTime;
      for (const n of notes) {
        const osc = ctx.createOscillator();
        const noteGain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.freq, now + n.offset);

        noteGain.gain.setValueAtTime(0.0001, now + n.offset);
        noteGain.gain.exponentialRampToValueAtTime(0.85, now + n.offset + 0.03);
        noteGain.gain.exponentialRampToValueAtTime(0.0001, now + n.offset + n.duration);

        osc.connect(noteGain);
        noteGain.connect(master);
        osc.start(now + n.offset);
        osc.stop(now + n.offset + n.duration + 0.02);
      }

      engine.registerTimer(window.setTimeout(() => engine.stop(), 5150));
      return true;
    } catch {
      engine.stop();
      return false;
    }
  })();

  return { stop: engine.stop, played };
}

/**
 * Plays a loud, brutal, high-impact dual-oscillator klaxon & siren alarm for ~15 seconds until stopped.
 */
export function playAlarmSound(volume = 0.65): NotificationSoundHandle {
  const safeVol = normalizeVolume(volume);
  if (safeVol <= 0) {
    return { stop: () => {}, played: Promise.resolve(true) };
  }

  const engine = createAudioEngine();
  const played = (async (): Promise<boolean> => {
    const ctx = await engine.startCtx();
    if (!ctx || engine.isStopped()) return false;

    try {
      // Limiter/compressor lets us push maximum perceived loudness without harsh clipping
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-10, ctx.currentTime);
      compressor.knee.setValueAtTime(6, ctx.currentTime);
      compressor.ratio.setValueAtTime(10, ctx.currentTime);
      compressor.attack.setValueAtTime(0.002, ctx.currentTime);
      compressor.release.setValueAtTime(0.08, ctx.currentTime);

      const master = ctx.createGain();
      // Full-strength scaling for loud & punchy alarm output
      master.gain.setValueAtTime(Math.min(1.0, safeVol * 1.15), ctx.currentTime);

      compressor.connect(master);
      master.connect(ctx.destination);

      const now = ctx.currentTime;
      // 12 urgent brutal cycles (each 1.2s -> ~14.4s total)
      for (let cycle = 0; cycle < 12; cycle++) {
        const base = now + cycle * 1.2;

        // 4 rapid, piercing square + sawtooth klaxon stabs per cycle
        const bursts = [
          { offset: 0.0, f1: 1046.5, f2: 1567.98, sub: 523.25, dur: 0.14 },
          { offset: 0.18, f1: 1396.91, f2: 1975.53, sub: 698.46, dur: 0.14 },
          { offset: 0.36, f1: 1046.5, f2: 1567.98, sub: 523.25, dur: 0.14 },
          { offset: 0.56, f1: 1567.98, f2: 2093.0, sub: 783.99, dur: 0.34 },
        ];

        for (const b of bursts) {
          const oscSquare = ctx.createOscillator();
          const oscSaw = ctx.createOscillator();
          const oscSub = ctx.createOscillator();
          const g = ctx.createGain();

          oscSquare.type = 'square';
          oscSaw.type = 'sawtooth';
          oscSub.type = 'sawtooth';

          oscSquare.frequency.setValueAtTime(b.f1, base + b.offset);
          oscSaw.frequency.setValueAtTime(b.f2, base + b.offset);
          oscSub.frequency.setValueAtTime(b.sub, base + b.offset);

          // Slight urgent siren pitch bend on the longer final burst
          if (b.dur > 0.25) {
            oscSquare.frequency.linearRampToValueAtTime(b.f1 * 1.14, base + b.offset + b.dur * 0.6);
            oscSaw.frequency.linearRampToValueAtTime(b.f2 * 1.12, base + b.offset + b.dur * 0.6);
          }

          g.gain.setValueAtTime(0.0001, base + b.offset);
          g.gain.linearRampToValueAtTime(0.95, base + b.offset + 0.008);
          g.gain.setValueAtTime(0.9, base + b.offset + Math.max(0.02, b.dur - 0.025));
          g.gain.exponentialRampToValueAtTime(0.0001, base + b.offset + b.dur);

          const subGain = ctx.createGain();
          subGain.gain.setValueAtTime(0.55, base + b.offset);

          oscSquare.connect(g);
          oscSaw.connect(g);
          oscSub.connect(subGain);
          subGain.connect(g);
          g.connect(compressor);

          oscSquare.start(base + b.offset);
          oscSaw.start(base + b.offset);
          oscSub.start(base + b.offset);
          oscSquare.stop(base + b.offset + b.dur + 0.02);
          oscSaw.stop(base + b.offset + b.dur + 0.02);
          oscSub.stop(base + b.offset + b.dur + 0.02);
        }
      }

      engine.registerTimer(window.setTimeout(() => engine.stop(), 14600));
      return true;
    } catch {
      engine.stop();
      return false;
    }
  })();

  return { stop: engine.stop, played };
}

export function playReminderAudio(options: {
  mode: 'notif' | 'alarm';
  volume: number;
  forceAlarm?: boolean;
}): NotificationSoundHandle {
  if (options.forceAlarm || options.mode === 'alarm') {
    return playAlarmSound(options.volume);
  }
  return playFiveSecondNotificationChime(options.volume);
}

/**
 * Safely parses a YouTube link and extracts an 11-character video ID.
 */
export function extractYouTubeVideoId(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    let candidate: string | null = null;

    if (host === 'youtu.be') {
      candidate = parsed.pathname.replace(/^\//, '').split('/')[0] || null;
    } else if (
      host === 'youtube.com' ||
      host === 'www.youtube.com' ||
      host === 'm.youtube.com'
    ) {
      if (parsed.pathname === '/watch') {
        candidate = parsed.searchParams.get('v');
      } else {
        const match = parsed.pathname.match(
          /^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})/
        );
        candidate = match?.[1] || null;
      }
    }

    if (candidate && /^[A-Za-z0-9_-]{11}$/.test(candidate)) {
      return candidate;
    }
    return null;
  } catch {
    return null;
  }
}
