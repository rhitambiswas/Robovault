import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, ZoomIn, ZoomOut } from 'lucide-react';
import { Button, Modal } from '../ui';

const VIEW = 280;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const OUTPUT = 512;

/**
 * Square crop and zoom step for a profile picture.
 * The circle shows how the round avatar will look. Returns a 512 x 512 JPEG data URL.
 */
export default function ProfilePhotoCropModal({ open, source, busy, onCancel, onApply }) {
  const [img, setImg] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [error, setError] = useState('');
  const dragRef = useRef(null);

  useEffect(() => {
    if (!open || !source) return undefined;
    let cancelled = false;
    setImg(null);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setError('');
    const image = new Image();
    image.onload = () => {
      if (!cancelled) setImg(image);
    };
    image.onerror = () => {
      if (!cancelled) setError('Could not read that image. Try a JPG, PNG or WebP file.');
    };
    image.src = source;
    return () => {
      cancelled = true;
    };
  }, [open, source]);

  // Scale that makes the image just cover the circle at zoom 1.
  const base = img ? VIEW / Math.min(img.naturalWidth, img.naturalHeight) : 1;
  const shownW = img ? img.naturalWidth * base * zoom : VIEW;
  const shownH = img ? img.naturalHeight * base * zoom : VIEW;

  const clamp = useCallback(
    (x, y, z) => {
      if (!img) return { x: 0, y: 0 };
      const s = base * z;
      const w = img.naturalWidth * s;
      const h = img.naturalHeight * s;
      return {
        x: Math.min(0, Math.max(VIEW - w, x)),
        y: Math.min(0, Math.max(VIEW - h, y)),
      };
    },
    [base, img],
  );

  const changeZoom = (next) => {
    if (!img) return;
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(next) || 1));
    const ratio = z / zoom;
    setOffset((o) => {
      const centre = VIEW / 2;
      return clamp(centre - (centre - o.x) * ratio, centre - (centre - o.y) * ratio, z);
    });
    setZoom(z);
  };

  const onPointerDown = (e) => {
    if (!img) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = { px: e.clientX, py: e.clientY, ox: offset.x, oy: offset.y };
  };

  const onPointerMove = (e) => {
    const d = dragRef.current;
    if (!d || !img) return;
    setOffset(clamp(d.ox + (e.clientX - d.px), d.oy + (e.clientY - d.py), zoom));
  };

  const onPointerUp = () => {
    dragRef.current = null;
  };

  const apply = () => {
    if (!img) return;
    const s = base * zoom;
    const size = VIEW / s;
    const sx = -offset.x / s;
    const sy = -offset.y / s;
    const canvas = document.createElement('canvas');
    canvas.width = OUTPUT;
    canvas.height = OUTPUT;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setError('Your browser could not process this image.');
      return;
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, OUTPUT, OUTPUT);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, size, size, 0, 0, OUTPUT, OUTPUT);
    onApply(canvas.toDataURL('image/jpeg', 0.9));
  };

  return (
    <Modal
      open={open}
      onClose={busy ? () => {} : onCancel}
      title="Adjust profile picture"
      description="Drag to move the photo. Use the slider or the buttons to zoom. The circle shows how your avatar will look."
      size="sm"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onCancel} disabled={busy} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button type="button" onClick={apply} loading={busy} disabled={!img || busy} className="w-full sm:w-auto">
            Save photo
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {error ? (
          <div role="alert" className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-3 text-[12.5px] leading-relaxed text-rose-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {error}
          </div>
        ) : (
          <>
            <div className="flex justify-center">
              <div
                role="application"
                aria-label="Crop and zoom area. Drag to move the photo."
                className="relative shrink-0 cursor-grab touch-none select-none overflow-hidden rounded-full border border-slate-200 bg-slate-100 shadow-card active:cursor-grabbing"
                style={{ width: VIEW, height: VIEW }}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
              >
                {img ? (
                  <img
                    src={source}
                    alt="Photo to adjust"
                    draggable={false}
                    className="pointer-events-none absolute max-w-none"
                    style={{ width: shownW, height: shownH, left: offset.x, top: offset.y }}
                  />
                ) : (
                  <span className="absolute inset-0 flex items-center justify-center text-xs text-slate-500">
                    Loading photo…
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="iconSm"
                aria-label="Zoom out"
                disabled={!img || zoom <= MIN_ZOOM}
                onClick={() => changeZoom(zoom - 0.25)}
              >
                <ZoomOut className="h-4 w-4" aria-hidden="true" />
              </Button>
              <input
                type="range"
                min={MIN_ZOOM}
                max={MAX_ZOOM}
                step={0.01}
                value={zoom}
                disabled={!img}
                onChange={(e) => changeZoom(e.target.value)}
                aria-label="Zoom"
                className="h-2 w-full cursor-pointer accent-blue-600 disabled:cursor-not-allowed"
              />
              <Button
                type="button"
                variant="secondary"
                size="iconSm"
                aria-label="Zoom in"
                disabled={!img || zoom >= MAX_ZOOM}
                onClick={() => changeZoom(zoom + 0.25)}
              >
                <ZoomIn className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
