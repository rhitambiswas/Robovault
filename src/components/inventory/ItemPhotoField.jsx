import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Camera, Image as ImageIcon, ImagePlus, Trash2 } from 'lucide-react';
import { Button, Modal } from '../ui';
import { isItemImageStorageReady } from '../../lib/itemImages';

/**
 * Item photo picker used by the Add Item form and the Edit Item modal.
 * Three actions: take a photo with the camera, choose a file from the device,
 * and delete the current photo.
 */
export function ItemPhotoField({ formApi }) {
  const { imagePreview, imageError, imageBusy, applyImage, removeImage } = formApi;
  const fileRef = useRef(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const storageReady = isItemImageStorageReady();
  const cameraSupported =
    typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function';

  const onFileChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) await applyImage(file);
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 sm:p-4">
      <div className="flex flex-col gap-3.5 sm:flex-row sm:items-start">
        <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
          {imagePreview ? (
            <img src={imagePreview} alt="Item photo preview" className="h-full w-full object-cover" />
          ) : (
            <ImageIcon className="h-8 w-8 text-slate-300" aria-hidden="true" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-navy-900">Item photo</p>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
            Take a photo with the camera or choose one from your device. You can change or remove it any time.
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={imageBusy}
              disabled={!storageReady || !cameraSupported || imageBusy}
              onClick={() => setCameraOpen(true)}
            >
              <Camera className="h-3.5 w-3.5" aria-hidden="true" /> Take photo
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={imageBusy}
              disabled={!storageReady || imageBusy}
              onClick={() => fileRef.current?.click()}
            >
              <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" /> Choose from device
            </Button>
            {imagePreview && (
              <Button
                type="button"
                variant="dangerSoft"
                size="sm"
                disabled={imageBusy}
                onClick={removeImage}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Remove photo
              </Button>
            )}
          </div>

          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            tabIndex={-1}
            aria-label="Choose an item photo from this device"
            onChange={onFileChange}
          />

          {!storageReady && (
            <p className="mt-2.5 flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-2 text-[11.5px] leading-relaxed text-amber-800">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Photo storage is not set up yet. Add your Supabase URL and key to the .env file, then restart the app.
            </p>
          )}
          {!cameraSupported && storageReady && (
            <p className="mt-2.5 text-[11.5px] leading-relaxed text-slate-500">
              This browser does not support camera access. Use “Choose from device” instead.
            </p>
          )}
          {imageError && (
            <p role="alert" className="mt-2.5 flex items-start gap-1.5 rounded-lg bg-rose-50 px-2.5 py-2 text-[11.5px] leading-relaxed text-rose-700">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {imageError}
            </p>
          )}
        </div>
      </div>

      <ItemCameraModal
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCapture={async (dataUrl) => {
          setCameraOpen(false);
          await applyImage(dataUrl);
        }}
      />
    </div>
  );
}

export function ItemCameraModal({
  open,
  onClose,
  onCapture,
  title = 'Take item photo',
  description = 'Point the camera at the item, then press Capture photo.',
}) {
  const videoRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    let stream = null;
    setReady(false);
    setError('');

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        if (cancelled) return;
        const name = err?.name || '';
        if (name === 'NotAllowedError' || name === 'SecurityError') {
          setError('Camera permission was blocked. Allow camera access in the browser, or choose a photo from the device.');
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setError('No camera was found on this device. Use “Choose from device” instead.');
        } else {
          setError('Could not open the camera. Use “Choose from device” instead.');
        }
      }
    })();

    return () => {
      cancelled = true;
      if (stream) stream.getTracks().forEach((t) => t.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [open]);

  const capture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const max = 1024;
    const scale = Math.min(1, max / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setError('Could not capture the photo in this browser.');
      return;
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    onCapture(canvas.toDataURL('image/jpeg', 0.88));
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="md"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={onClose} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button type="button" onClick={capture} disabled={!ready} className="w-full sm:w-auto">
            <Camera className="h-4 w-4" aria-hidden="true" /> Capture photo
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        {error ? (
          <div role="alert" className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-3 text-[12.5px] leading-relaxed text-rose-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {error}
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-900">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              onLoadedMetadata={() => setReady(true)}
              onCanPlay={() => setReady(true)}
              className="aspect-[4/3] w-full object-contain"
            />
          </div>
        )}
        {!error && !ready && (
          <p className="text-center text-xs text-slate-500">Opening camera…</p>
        )}
      </div>
    </Modal>
  );
}
