import { Camera, CameraOff, RotateCcw, ShieldAlert } from 'lucide-react';
import { Button } from '../ui';
import { cn } from '../../lib/utils';

/**
 * Camera error / permission-denied panel shared by the QR Scanner and the
 * "Who has what" scanner.
 *
 * When the camera permission was denied, a single "Allow camera access" button
 * appears automatically. Tapping it re-runs getUserMedia from a real user
 * gesture, which makes the browser's permission popup come up again (when the
 * browser still allows prompting), and scanning resumes as soon as the user
 * taps Allow. If Chrome remembers a previous block it refuses to pop up again,
 * so the card explains how to switch Camera back on from the site controls —
 * the scanner then restarts on its own when the permission flips to granted.
 */
export default function CameraErrorCard({ error, permission = 'unknown', onAllow, tone = 'dark', compact = false }) {
  if (!error) return null;
  const dark = tone === 'dark';
  const denied = error.code === 'denied';
  const hardBlocked = denied && permission === 'denied';
  const Icon = denied ? ShieldAlert : CameraOff;

  return (
    <div
      className={cn(
        'flex w-full flex-col items-center text-center',
        compact ? 'px-4 py-4 sm:px-6' : 'px-5 py-6 sm:px-8',
        dark ? 'text-white' : 'text-navy-900',
      )}
    >
      <span
        className={cn(
          'flex items-center justify-center rounded-2xl',
          compact ? 'h-10 w-10' : 'h-12 w-12',
          dark ? 'bg-white/10 text-amber-300' : 'bg-amber-50 text-amber-600',
        )}
      >
        <Icon className={compact ? 'h-5 w-5' : 'h-6 w-6'} aria-hidden="true" />
      </span>

      <h3 className={cn('mt-2.5 font-display font-bold', compact ? 'text-[15px]' : 'text-base')}>
        {error.title}
      </h3>
      <p
        className={cn(
          'mt-1 max-w-sm text-[12.5px] leading-relaxed',
          dark ? 'text-navy-200' : 'text-slate-600',
        )}
      >
        {error.message}
      </p>

      {denied ? (
        <>
          <div className="mt-3.5 flex flex-wrap justify-center gap-2">
            <Button size="md" variant={dark ? 'white' : 'primary'} onClick={onAllow} className="active:scale-[0.98]">
              <Camera className="h-4 w-4" aria-hidden="true" />
              Allow camera access
            </Button>
          </div>

          <div
            className={cn(
              'mt-3 w-full max-w-sm rounded-xl px-3.5 py-3 text-left text-[11.5px] leading-relaxed',
              dark ? 'bg-white/10 text-navy-100' : 'bg-slate-50 text-slate-600',
            )}
          >
            {hardBlocked ? (
              <>
                <p className={cn('font-semibold', dark ? 'text-white' : 'text-navy-900')}>
                  No popup appeared? Chrome remembers the earlier block.
                </p>
                <ol className="mt-1.5 list-decimal space-y-1 pl-4">
                  <li>
                    Click the <span className="font-semibold">lock / settings icon</span> next to the website address.
                  </li>
                  <li>
                    Set <span className="font-semibold">Camera</span> to <span className="font-semibold">Allow</span>.
                  </li>
                  <li>Come back to this tab — scanning starts by itself.</li>
                </ol>
              </>
            ) : (
              <>
                <p>
                  Tap <span className={cn('font-semibold', dark ? 'text-white' : 'text-navy-900')}>Allow camera access</span>{' '}
                  and choose <span className={cn('font-semibold', dark ? 'text-white' : 'text-navy-900')}>Allow</span> in
                  the browser popup that appears. Scanning starts by itself.
                </p>
                <p className="mt-1.5">
                  No popup? Click the <span className="font-semibold">lock / settings icon</span> next to the website
                  address → <span className="font-semibold">Camera</span> → <span className="font-semibold">Allow</span>.
                </p>
              </>
            )}
          </div>
        </>
      ) : (
        <div className="mt-3.5 flex flex-wrap justify-center gap-2">
          <Button size="md" variant={dark ? 'white' : 'primary'} onClick={onAllow}>
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Try again
          </Button>
        </div>
      )}
    </div>
  );
}
