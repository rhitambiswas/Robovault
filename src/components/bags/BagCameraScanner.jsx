import {
  AlertTriangle,
  Camera,
  Flashlight,
  FlashlightOff,
  Loader2,
  QrCode,
  SwitchCamera,
} from 'lucide-react';
import { Button, Card } from '../ui';
import { cn } from '../../lib/utils';

/** Camera preview with overlay, torch/switch controls and error states. */
export function BagCameraScanner({ scanner, overlayText }) {
  const {
    videoRef,
    status,
    error: camError,
    start,
    stop,
    switchCamera,
    torchSupported,
    torchOn,
    toggleTorch,
    facing,
  } = scanner;

  return (
    <Card className="overflow-hidden">
      <div
        className={cn(
          'relative w-full overflow-hidden bg-navy-950',
          status === 'error' ? 'min-h-[300px]' : 'aspect-[4/3]',
        )}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          aria-label="Camera preview for bag QR scanning"
          className={cn(
            'pointer-events-none h-full w-full object-cover transition-opacity duration-300',
            status === 'running' ? 'opacity-100' : 'opacity-0',
          )}
        />

        {status === 'running' && (
          <>
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative aspect-square h-[62%] max-h-[300px] min-h-[140px]">
                <span className="absolute left-0 top-0 h-8 w-8 rounded-tl-2xl border-l-4 border-t-4 border-teal-300" />
                <span className="absolute right-0 top-0 h-8 w-8 rounded-tr-2xl border-r-4 border-t-4 border-teal-300" />
                <span className="absolute bottom-0 left-0 h-8 w-8 rounded-bl-2xl border-b-4 border-l-4 border-teal-300" />
                <span className="absolute bottom-0 right-0 h-8 w-8 rounded-br-2xl border-b-4 border-r-4 border-teal-300" />
                <span className="absolute inset-x-3 h-0.5 animate-scanline rounded-full bg-teal-300 shadow-[0_0_18px_3px_rgba(45,212,191,0.75)]" />
              </div>
            </div>

            <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-[11px] font-semibold text-white backdrop-blur">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-teal-400" aria-hidden="true" />
              {facing === 'environment' ? 'Rear camera' : 'Front camera'} · Scanning
            </div>

            <div className="absolute right-3 top-2.5 flex gap-2">
              <button
                type="button"
                onClick={toggleTorch}
                aria-pressed={torchOn}
                className={cn(
                  'flex h-11 w-11 items-center justify-center rounded-full backdrop-blur transition active:scale-95',
                  torchOn
                    ? 'bg-amber-400 text-navy-900 shadow-lg shadow-amber-400/40'
                    : torchSupported
                      ? 'bg-black/45 text-white hover:bg-black/65'
                      : 'bg-black/35 text-white/60 hover:bg-black/55',
                )}
                aria-label={torchOn ? 'Turn flashlight off' : 'Turn flashlight on'}
                title={torchSupported ? 'Flashlight' : 'Flashlight (supported mobile cameras only)'}
              >
                {torchOn ? <Flashlight className="h-5 w-5" /> : <FlashlightOff className="h-5 w-5" />}
              </button>
              <button
                type="button"
                onClick={switchCamera}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/65 active:scale-95"
                aria-label="Switch camera"
                title="Switch camera"
              >
                <SwitchCamera className="h-5 w-5" />
              </button>
            </div>

            {overlayText && (
              <div className="pointer-events-none absolute inset-x-4 bottom-3 flex justify-center">
                <span className="rounded-full bg-black/55 px-3.5 py-1.5 text-center text-[11px] font-medium text-white backdrop-blur">
                  {overlayText}
                </span>
              </div>
            )}
          </>
        )}

        {status === 'starting' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center text-white">
            <Loader2 className="h-7 w-7 animate-spin text-teal-300" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold">Starting camera…</p>
            <p className="mt-1 text-xs text-navy-200">Allow camera access if your browser asks.</p>
          </div>
        )}

        {status === 'error' && camError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-white">
            <AlertTriangle className="h-7 w-7 text-amber-300" aria-hidden="true" />
            <p className="text-sm font-bold">{camError.title || 'Camera unavailable'}</p>
            <p className="max-w-sm text-[12px] leading-relaxed text-navy-200">{camError.message}</p>
            <div className="mt-1 flex flex-wrap justify-center gap-2">
              <Button variant="white" size="sm" onClick={() => start()}>
                <Camera className="h-4 w-4" aria-hidden="true" /> Allow camera access
              </Button>
              <Button variant="secondary" size="sm" onClick={() => stop()}>
                Pause
              </Button>
            </div>
          </div>
        )}

        {status === 'idle' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-white">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-teal-300">
              <QrCode className="h-6 w-6" aria-hidden="true" />
            </span>
            <p className="text-sm font-bold">Camera is off</p>
            <Button variant="teal" size="sm" onClick={() => start()}>
              <Camera className="h-4 w-4" aria-hidden="true" /> Start camera
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}
