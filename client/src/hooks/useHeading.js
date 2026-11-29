import { useEffect, useRef, useState } from 'react';
import { onOrientationGranted, orientationGranted } from '../lib/orientation.js';

const norm = (d) => ((d % 360) + 360) % 360;

function screenAngle() {
  if (screen.orientation && typeof screen.orientation.angle === 'number') return screen.orientation.angle;
  return typeof window.orientation === 'number' ? window.orientation : 0;
}

/**
 * Device compass heading in degrees (0 = north, clockwise), or null if the
 * device has no usable compass. Smoothed with a circular low-pass filter so
 * the arrow/map doesn't shake, and throttled to ~12 updates per second.
 */
export function useHeading(enabled = true) {
  const [heading, setHeading] = useState(null);
  const [granted, setGranted] = useState(orientationGranted());
  const smooth = useRef(null);
  const lastEmit = useRef({ t: 0, v: null });

  useEffect(() => onOrientationGranted(() => setGranted(true)), []);

  useEffect(() => {
    if (!enabled || !granted || typeof window.DeviceOrientationEvent === 'undefined') return undefined;

    const handler = (e) => {
      let raw = null;
      if (typeof e.webkitCompassHeading === 'number' && !Number.isNaN(e.webkitCompassHeading)) {
        raw = e.webkitCompassHeading; // iOS: already compass heading
      } else if (e.absolute && typeof e.alpha === 'number') {
        raw = 360 - e.alpha; // Android: alpha is counter-clockwise from north
      } else {
        return; // relative orientation only — not a compass
      }
      const h = norm(raw + screenAngle());

      const prev = smooth.current;
      if (prev == null) smooth.current = h;
      else {
        const diff = ((h - prev + 540) % 360) - 180; // shortest way round
        smooth.current = norm(prev + diff * 0.25);
      }

      const now = performance.now();
      const v = smooth.current;
      const last = lastEmit.current;
      const delta = last.v == null ? 999 : Math.abs(((v - last.v + 540) % 360) - 180);
      if (now - last.t > 80 && delta > 0.8) {
        lastEmit.current = { t: now, v };
        setHeading(Math.round(v));
      }
    };

    const evt = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
    window.addEventListener(evt, handler, true);
    return () => window.removeEventListener(evt, handler, true);
  }, [enabled, granted]);

  return heading;
}
