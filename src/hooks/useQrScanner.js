import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';

/**
 * Real camera QR scanner built on getUserMedia + jsQR.
 * - Prefers the rear camera (facingMode: environment)
 * - Supports camera switching (multiple video inputs or facing toggle)
 * - Supports torch/flashlight where the browser exposes it
 * - Handles permission, missing-camera, busy-camera and insecure-context states
 */
export function useQrScanner({ onDetected } = {}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const trackRef = useRef(null);
  const timerRef = useRef(null);
  const canvasRef = useRef(null);
  const mountedRef = useRef(true);
  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;

  const facingRef = useRef('environment');
  const deviceIndexRef = useRef(0);
  const [devices, setDevices] = useState([]);
  const [status, setStatus] = useState('idle'); // idle | starting | running | error
  const [error, setError] = useState(null);
  const [facing, setFacing] = useState('environment');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const clearLoop = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopStream = useCallback(() => {
    clearLoop();
    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          /* ignore */
        }
      });
    }
    streamRef.current = null;
    trackRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, [clearLoop]);

  const stop = useCallback(() => {
    stopStream();
    setStatus('idle');
    setTorchOn(false);
    setTorchSupported(false);
  }, [stopStream]);

  const start = useCallback(
    async ({ cycleDevice = false } = {}) => {
      setError(null);

      if (typeof window !== 'undefined' && !window.isSecureContext) {
        setStatus('error');
        setError({
          code: 'insecure',
          title: 'Camera needs a secure connection',
          message:
            'Browsers only allow camera access over HTTPS or localhost. Open RoboVault over HTTPS on your phone, or enter the item ID manually below.',
        });
        return;
      }
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        setStatus('error');
        setError({
          code: 'unsupported',
          title: 'Camera is not supported',
          message: 'This browser does not expose camera access. Try a recent version of Chrome, Safari, Edge or Firefox, or use manual item ID entry.',
        });
        return;
      }

      stopStream();
      setTorchOn(false);
      setTorchSupported(false);
      setStatus('starting');

      let videoInputs = [];
      try {
        const all = await navigator.mediaDevices.enumerateDevices();
        videoInputs = all.filter((d) => d.kind === 'videoinput');
      } catch {
        videoInputs = [];
      }

      let constraints;
      if (cycleDevice && videoInputs.length > 1) {
        deviceIndexRef.current = (deviceIndexRef.current + 1) % videoInputs.length;
        constraints = {
          audio: false,
          video: {
            deviceId: { exact: videoInputs[deviceIndexRef.current].deviceId },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        };
      } else {
        if (cycleDevice) {
          // Single camera: fall back to toggling the preferred facing mode.
          facingRef.current = facingRef.current === 'environment' ? 'user' : 'environment';
          setFacing(facingRef.current);
        }
        constraints = {
          audio: false,
          video: {
            facingMode: { ideal: facingRef.current },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        };
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        if (!mountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const track = stream.getVideoTracks()[0] || null;
        trackRef.current = track;

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          video.setAttribute('playsinline', 'true');
          try {
            await video.play();
          } catch {
            /* autoplay is best-effort; muted inline video normally succeeds */
          }
        }

        if (track?.getCapabilities) {
          try {
            const caps = track.getCapabilities();
            setTorchSupported(Boolean(caps.torch));
          } catch {
            setTorchSupported(false);
          }
        }

        try {
          const all = await navigator.mediaDevices.enumerateDevices();
          const inputs = all.filter((d) => d.kind === 'videoinput');
          setDevices(inputs);
        } catch {
          /* ignore */
        }

        if (!mountedRef.current) {
          stopStream();
          return;
        }
        setStatus('running');

        const canvas = canvasRef.current || document.createElement('canvas');
        canvasRef.current = canvas;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        let lastScan = 0;

        timerRef.current = setInterval(() => {
          const v = videoRef.current;
          if (!v || v.readyState < 2 || !v.videoWidth || !v.videoHeight) return;
          const now = performance.now();
          if (now - lastScan < 180) return;
          lastScan = now;
          const scale = Math.min(1, 640 / v.videoWidth);
          const w = Math.max(1, Math.round(v.videoWidth * scale));
          const h = Math.max(1, Math.round(v.videoHeight * scale));
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }
          try {
            ctx.drawImage(v, 0, 0, w, h);
            const frame = ctx.getImageData(0, 0, w, h);
            const code = jsQR(frame.data, w, h, { inversionAttempts: 'attemptBoth' });
            if (code?.data) onDetectedRef.current?.(code.data);
          } catch {
            /* skip frame if it cannot be sampled */
          }
        }, 130);
      } catch (err) {
        if (!mountedRef.current) return;
        const name = err?.name || '';
        let info;
        if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
          info = {
            code: 'denied',
            title: 'Camera permission blocked',
            message:
              'Allow camera access for this site in your browser settings, then tap “Try again”. On iPhone, use Settings → Safari → Camera. You can always enter the item ID manually.',
          };
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
          info = {
            code: 'notfound',
            title: 'No camera found',
            message: 'We could not find a camera on this device. Use manual item ID entry below to continue.',
          };
        } else if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
          info = {
            code: 'busy',
            title: 'Camera is busy',
            message: 'Another app or browser tab may be using the camera. Close it and tap “Try again”.',
          };
        } else {
          info = {
            code: 'unknown',
            title: 'Could not start the camera',
            message: 'Something went wrong while starting the camera. Tap “Try again” or use manual item ID entry.',
          };
        }
        setStatus('error');
        setError(info);
      }
    },
    [stopStream],
  );

  const switchCamera = useCallback(() => {
    start({ cycleDevice: true });
  }, [start]);

  const toggleTorch = useCallback(async () => {
    const track = trackRef.current;
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next }] });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
      setTorchOn(false);
    }
  }, [torchOn]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopStream();
    };
  }, [stopStream]);

  return {
    videoRef,
    status,
    error,
    start,
    stop,
    switchCamera,
    torchSupported,
    torchOn,
    toggleTorch,
    facing,
    deviceCount: devices.length,
  };
}
