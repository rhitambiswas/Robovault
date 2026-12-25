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
  // Each start() gets a token. stop(), unmount or a newer start() invalidates
  // earlier pending attempts so a late-resolving getUserMedia cannot leak a
  // camera stream or overwrite the current one.
  const attemptRef = useRef(0);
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
  // Browser camera permission as reported by the Permissions API:
  // granted | prompt | denied | unknown (API unavailable).
  const [permission, setPermission] = useState('unknown');
  const permissionRef = useRef('unknown');

  useEffect(() => {
    let alive = true;
    let statusObj = null;
    const apply = (value) => {
      if (!alive) return;
      permissionRef.current = value;
      setPermission(value);
    };
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'camera' })
        .then((result) => {
          if (!alive) return;
          statusObj = result;
          apply(result.state);
          result.onchange = () => apply(result.state);
        })
        .catch(() => {
          /* Permissions API does not know about 'camera' in this browser */
        });
    }
    return () => {
      alive = false;
      if (statusObj) statusObj.onchange = null;
    };
  }, []);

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
    attemptRef.current += 1;
    stopStream();
    setStatus('idle');
    setTorchOn(false);
    setTorchSupported(false);
  }, [stopStream]);

  const start = useCallback(
    async ({ cycleDevice = false } = {}) => {
      const attempt = ++attemptRef.current;
      const cancelled = () => !mountedRef.current || attemptRef.current !== attempt;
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
        if (cancelled()) {
          stream.getTracks().forEach((t) => {
            try {
              t.stop();
            } catch {
              /* ignore */
            }
          });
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

        if (cancelled()) {
          stream.getTracks().forEach((t) => {
            try {
              t.stop();
            } catch {
              /* ignore */
            }
          });
          return;
        }
        setStatus('running');

        // Prefer the browser's native barcode detector (hardware accelerated).
        // Fall back to the JS decoder on a small frame, which scans much faster.
        let detector = null;
        try {
          if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
            const formats = window.BarcodeDetector.getSupportedFormats
              ? await window.BarcodeDetector.getSupportedFormats()
              : null;
            if (!formats || formats.includes('qr_code')) {
              detector = new window.BarcodeDetector({ formats: ['qr_code'] });
            }
          }
        } catch {
          detector = null;
        }
        if (cancelled()) return;

        const canvas = canvasRef.current || document.createElement('canvas');
        canvasRef.current = canvas;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        let lastScan = 0;
        let busy = false;

        timerRef.current = setInterval(() => {
          if (attemptRef.current !== attempt || busy) return;
          const v = videoRef.current;
          if (!v || v.readyState < 2 || !v.videoWidth || !v.videoHeight) return;
          const now = performance.now();
          if (now - lastScan < 45) return;
          lastScan = now;

          if (detector) {
            busy = true;
            detector
              .detect(v)
              .then((codes) => {
                const value = codes && codes[0] && codes[0].rawValue;
                if (value && attemptRef.current === attempt) onDetectedRef.current?.(value);
              })
              .catch(() => {})
              .finally(() => {
                busy = false;
              });
            return;
          }

          const scale = Math.min(1, 480 / v.videoWidth);
          const w = Math.max(1, Math.round(v.videoWidth * scale));
          const h = Math.max(1, Math.round(v.videoHeight * scale));
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }
          try {
            ctx.drawImage(v, 0, 0, w, h);
            const frame = ctx.getImageData(0, 0, w, h);
            const code = jsQR(frame.data, w, h, { inversionAttempts: 'dontInvert' });
            if (code?.data) onDetectedRef.current?.(code.data);
          } catch {
            /* skip frame if it cannot be sampled */
          }
        }, 48);
      } catch (err) {
        if (cancelled()) return;
        const name = err?.name || '';
        let info;
        if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
          // Ask the Permissions API why it failed: a dismissed prompt ('prompt')
          // can pop up again on the next click, while a remembered block
          // ('denied') needs the user to re-enable the camera for the site.
          let state = permissionRef.current;
          try {
            if (navigator.permissions?.query) {
              const result = await navigator.permissions.query({ name: 'camera' });
              state = result.state;
              permissionRef.current = result.state;
              if (!cancelled()) setPermission(result.state);
            }
          } catch {
            /* keep the last known permission state */
          }
          if (cancelled()) return;
          info = {
            code: 'denied',
            permission: state,
            title: 'Camera permission blocked',
            message:
              state === 'prompt' || state === 'granted' || state === 'unknown'
                ? 'RoboVault needs your camera to scan QR labels. Tap “Allow camera access” — your browser will pop up asking for permission, choose Allow and scanning starts.'
                : 'Chrome is blocking the camera for this site. Tap “Allow camera access”; if no popup appears, enable Camera from the site controls next to the address bar.',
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
      attemptRef.current += 1;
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
    permission,
  };
}
