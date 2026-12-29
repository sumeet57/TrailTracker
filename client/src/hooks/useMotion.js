import { useEffect, useRef } from 'react';
import { onOrientationGranted } from '../lib/orientation.js';

const WINDOW = 90; // samples (~1.5 s at 60 Hz)
const STILL_STD = 0.35; // m/s² — below this the phone is effectively motionless

/**
 * Accelerometer-based "is the phone physically moving?" detector.
 *
 * Standing still, GPS still wobbles by several metres; the accelerometer does
 * not lie. Walking, running, cycling or driving all produce clear vibration
 * (std-dev of acceleration well above the threshold), a phone resting or held
 * still does not.
 *
 * Returns a ref: `ref.current` is true when the phone is confirmed still, and
 * false when moving OR when no sensor data is available (never blocks recording).
 */
export function useStillness(enabled = true) {
  const stillRef = useRef(false);

  useEffect(() => {
    if (!enabled || typeof window.DeviceMotionEvent === 'undefined') return undefined;
    const buf = new Float32Array(WINDOW);
    let n = 0;
    let i = 0;
    let lastEvent = 0;

    const handler = (e) => {
      const a = e.accelerationIncludingGravity;
      if (!a || a.x == null) return;
      lastEvent = performance.now();
      buf[i] = Math.hypot(a.x, a.y, a.z);
      i = (i + 1) % WINDOW;
      if (n < WINDOW) n += 1;
      if (n < WINDOW || i % 10 !== 0) return;

      let mean = 0;
      for (let k = 0; k < WINDOW; k++) mean += buf[k];
      mean /= WINDOW;
      let varSum = 0;
      for (let k = 0; k < WINDOW; k++) varSum += (buf[k] - mean) ** 2;
      stillRef.current = Math.sqrt(varSum / WINDOW) < STILL_STD;
    };

    // If events stop arriving (sensor paused), don't keep claiming "still".
    const watchdog = setInterval(() => {
      if (performance.now() - lastEvent > 2000) stillRef.current = false;
    }, 2000);

    let attached = false;
    const attach = () => {
      if (attached) return;
      attached = true;
      window.addEventListener('devicemotion', handler);
    };
    attach();
    const off = onOrientationGranted(attach);

    return () => {
      off();
      clearInterval(watchdog);
      window.removeEventListener('devicemotion', handler);
      stillRef.current = false;
    };
  }, [enabled]);

  return stillRef;
}
