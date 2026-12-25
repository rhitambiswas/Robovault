import { useRef, useState } from 'react';
import { AlertTriangle, Camera, ImagePlus, Trash2 } from 'lucide-react';
import { Button } from '../ui';
import { ItemCameraModal } from '../inventory/ItemPhotoField';
import ProfilePhotoCropModal from './ProfilePhotoCropModal';
import { useToast } from '../../context/ToastContext';
import { deleteProfileImage, isItemImageStorageReady, uploadProfileImage } from '../../lib/itemImages';
import { updateOwnPhoto } from '../../lib/services';
import { cn } from '../../lib/utils';

const MAX_INPUT_BYTES = 8 * 1024 * 1024;

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read that file. Try again.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Profile picture actions for the signed-in participant.
 * Text data stays in Firestore. Supabase Storage holds only the image file.
 * Every photo (from the device or the camera) goes through the crop and zoom step first.
 */
export default function ProfilePhotoActions({ user, className }) {
  const toast = useToast();
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cropSrc, setCropSrc] = useState('');

  const storageReady = isItemImageStorageReady();
  const cameraSupported =
    typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function';
  const hasPhoto = Boolean(user?.photoUrl || user?.photo);

  const savePhoto = async (dataUrl) => {
    setError('');
    setBusy(true);
    try {
      const oldPath = user?.photoPath || '';
      const { url, path } = await uploadProfileImage(dataUrl, user.id);
      const res = await updateOwnPhoto(user.id, { photoUrl: url, photoPath: path });
      if (!res.ok) {
        await deleteProfileImage(path);
        setError(res.error || 'Could not save the photo.');
        return;
      }
      if (oldPath) await deleteProfileImage(oldPath);
      toast.success('Profile picture updated');
    } catch (err) {
      setError(err?.message || 'Could not upload the photo. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const onFileChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    if (!/^image\//.test(file.type || '')) {
      setError('Choose an image file (JPG, PNG or WebP).');
      return;
    }
    if (file.size > MAX_INPUT_BYTES) {
      setError('That image is larger than 8 MB. Choose a smaller one.');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setCropSrc(dataUrl);
    } catch (err) {
      setError(err?.message || 'Could not read that file. Try again.');
    }
  };

  const removePhoto = async () => {
    setError('');
    setRemoving(true);
    try {
      const oldPath = user?.photoPath || '';
      const res = await updateOwnPhoto(user.id, { photoUrl: '', photoPath: '' });
      if (!res.ok) {
        setError(res.error || 'Could not remove the photo.');
        return;
      }
      if (oldPath) await deleteProfileImage(oldPath);
      toast.success('Profile picture removed');
    } finally {
      setRemoving(false);
    }
  };

  const disabled = busy || removing;

  return (
    <div className={cn('min-w-0', className)}>
      <div className="flex flex-wrap gap-2 sm:justify-end">
        {cameraSupported && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={!storageReady || disabled}
            onClick={() => setCameraOpen(true)}
          >
            <Camera className="h-3.5 w-3.5" aria-hidden="true" /> Open camera
          </Button>
        )}
        <Button
          type="button"
          variant="secondary"
          size="sm"
          loading={busy}
          disabled={!storageReady || disabled}
          onClick={() => fileRef.current?.click()}
        >
          <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" /> Update photo
        </Button>
        <Button
          type="button"
          variant="dangerSoft"
          size="sm"
          loading={removing}
          disabled={!hasPhoto || disabled}
          onClick={removePhoto}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete photo
        </Button>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose a profile picture from this device"
        onChange={onFileChange}
      />

      {!storageReady && (
        <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-2 text-[11.5px] leading-relaxed text-amber-800 sm:max-w-[300px]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Photo storage is not set up yet. Add your Supabase URL and key to the .env file, then restart the app.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 flex items-start gap-1.5 rounded-lg bg-rose-50 px-2.5 py-2 text-[11.5px] leading-relaxed text-rose-700 sm:max-w-[300px]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}

      <ItemCameraModal
        open={cameraOpen}
        title="Take profile picture"
        description="Point the camera at yourself, then press Capture photo. You can adjust the photo after."
        onClose={() => setCameraOpen(false)}
        onCapture={(dataUrl) => {
          setCameraOpen(false);
          setCropSrc(dataUrl);
        }}
      />

      <ProfilePhotoCropModal
        open={Boolean(cropSrc)}
        source={cropSrc}
        busy={busy}
        onCancel={() => {
          if (!busy) setCropSrc('');
        }}
        onApply={async (dataUrl) => {
          setCropSrc('');
          await savePhoto(dataUrl);
        }}
      />
    </div>
  );
}
