import { AlertTriangle, CheckCircle2, Copy } from 'lucide-react';

/**
 * Bag scan feedback: Web Audio sounds, Vibration API patterns and a visual
 * indicator. Scanning never depends on sound or vibration support.
 */

let audioCtx = null;
let audioOut = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
      // A compressor/limiter lets the beeps run at full loudness without
      // harsh clipping, so scan feedback is as loud as the device allows.
      try {
        const comp = audioCtx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-14, audioCtx.currentTime);
        comp.knee.setValueAtTime(0, audioCtx.currentTime);
        comp.ratio.setValueAtTime(20, audioCtx.currentTime);
        comp.attack.setValueAtTime(0.002, audioCtx.currentTime);
        comp.release.setValueAtTime(0.12, audioCtx.currentTime);
        const makeup = audioCtx.createGain();
        makeup.gain.setValueAtTime(2.4, audioCtx.currentTime);
        comp.connect(makeup);
        makeup.connect(audioCtx.destination);
        audioOut = comp;
      } catch {
        audioOut = audioCtx.destination;
      }
    } catch {
      audioCtx = null;
      audioOut = null;
    }
  }
  return audioCtx;
}

/** Call from a user gesture so mobile browsers allow later beeps. */
export function unlockAudio() {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  } catch {
    /* audio unavailable */
  }
}

function playTone(ctx, freq, startOffset, duration, type = 'sine', peak = 0.9) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const t0 = ctx.currentTime + startOffset;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.012);
  gain.gain.setValueAtTime(peak, t0 + Math.max(0.02, duration - 0.03));
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain);
  gain.connect(audioOut || ctx.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.03);
}

/**
 * Play a scan sound at maximum loudness.
 * Success = bright rising double beep. Error = deep low double buzz.
 * @param {'success'|'error'|'duplicate'} type
 */
export function playScanSound(type) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (type === 'success') {
      playTone(ctx, 987.8, 0, 0.1, 'square', 0.95);
      playTone(ctx, 987.8, 0, 0.1, 'sine', 1);
      playTone(ctx, 1568, 0.1, 0.2, 'square', 0.95);
      playTone(ctx, 1568, 0.1, 0.2, 'sine', 1);
    } else if (type === 'duplicate') {
      playTone(ctx, 660, 0, 0.08, 'triangle', 0.9);
      playTone(ctx, 660, 0.12, 0.08, 'triangle', 0.9);
      playTone(ctx, 880, 0.24, 0.12, 'triangle', 0.9);
    } else {
      playTone(ctx, 196, 0, 0.22, 'sawtooth', 0.95);
      playTone(ctx, 196, 0, 0.22, 'square', 0.7);
      playTone(ctx, 130.8, 0.24, 0.32, 'sawtooth', 0.95);
      playTone(ctx, 130.8, 0.24, 0.32, 'square', 0.7);
    }
  } catch {
    /* sound is optional */
  }
}

/**
 * Trigger a strong vibration pattern where the device supports it.
 * @param {'success'|'error'|'duplicate'} type
 */
export function vibratePattern(type) {
  const patterns = {
    success: [140, 60, 240],
    error: [450, 120, 450],
    duplicate: [70, 50, 70, 50, 70],
  };
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(patterns[type] || patterns.error);
    }
  } catch {
    /* vibration is optional */
  }
}

const FEEDBACK_STYLE = {
  success: {
    box: 'border-teal-200 bg-teal-50 text-teal-800',
    icon: CheckCircle2,
    label: 'Scan verified',
  },
  error: {
    box: 'border-rose-200 bg-rose-50 text-rose-800',
    icon: AlertTriangle,
    label: 'Scan failed',
  },
  duplicate: {
    box: 'border-amber-200 bg-amber-50 text-amber-800',
    icon: Copy,
    label: 'Duplicate scan',
  },
};

/** Visual indicator for the latest scan result. */
export function BagScanFeedback({ feedback, onDismiss }) {
  if (!feedback) return null;
  const meta = FEEDBACK_STYLE[feedback.type] || FEEDBACK_STYLE.error;
  const Icon = meta.icon;
  return (
    <div
      role="status"
      aria-live="polite"
      className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 ${meta.box}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-[12px] font-bold uppercase tracking-wide">{meta.label}</p>
        <p className="mt-0.5 text-[13px] leading-relaxed">{feedback.message}</p>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 text-[11px] font-semibold opacity-70 hover:opacity-100"
          aria-label="Dismiss scan message"
        >
          Close
        </button>
      )}
    </div>
  );
}
