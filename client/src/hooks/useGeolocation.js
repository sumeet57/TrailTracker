import { useEffect, useRef, useState } from 'react';

const OPTIONS = { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 };

function describe(err) {
  switch (err.code) {
    case 1: return { code: 'denied', message: 'Location permission is blocked. Allow location access for this app in your browser or phone settings.' };
    case 2: return { code: 'unavailable', message: 'Location unavailable. Turn on GPS / location services.' };
    case 3: return { code: 'timeout', message: 'Still searching for GPS signal…' };
    default: return { code: 'unknown', message: 'Could not get your location.' };
  }
}

/**
 * Continuous high-accuracy location (GPS). Every fix is passed to `onFix`
 * (kept in a ref, so the watch never restarts because of a new callback).
 * The watch is restarted when the app returns to the foreground, because some
 * mobile browsers silently stall `watchPosition` after being backgrounded.
 */
export function useGeolocation({ enabled = true, onFix } = {}) {
  const [position, setPosition] = useState(null);
  const [error, setError] = useState(null);
  const [restartKey, setRestartKey] = useState(0);
  const onFixRef = useRef(onFix);
  onFixRef.current = onFix;

  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'visible') setRestartKey((k) => k + 1); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    if (!('geolocation' in navigator)) {
      setError({ code: 'unsupported', message: 'This device does not support location.' });
      return undefined;
    }
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const c = pos.coords;
        // Some Android devices report GPS timestamps far from the system clock;
        // fall back to receipt time so time maths stays consistent.
        const now = Date.now();
        const ts = pos.timestamp && Math.abs(now - pos.timestamp) < 60000 ? pos.timestamp : now;
        const fix = {
          lat: c.latitude,
          lng: c.longitude,
          acc: c.accuracy,
          alt: c.altitude,
          heading: Number.isFinite(c.heading) ? c.heading : null,
          speed: Number.isFinite(c.speed) ? c.speed : null,
          t: ts,
        };
        setPosition(fix);
        setError(null);
        onFixRef.current?.(fix);
      },
      (err) => setError(describe(err)),
      OPTIONS
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [enabled, restartKey]);

  return { position, error };
}
