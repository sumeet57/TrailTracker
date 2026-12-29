import { useEffect, useRef, useState } from 'react';
import { onOrientationGranted, orientationGranted } from '../lib/orientation.js';

const rad = Math.PI / 180;
const norm = (d) => ((d % 360) + 360) % 360;
const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function screenAngle() {
  if (screen.orientation && typeof screen.orientation.angle === 'number') return screen.orientation.angle;
  return typeof window.orientation === 'number' ? window.orientation : 0;
}

/** Device axes (as unit vectors in the world frame: x = east, y = north, z = up) from alpha/beta/gamma. */
export function axesFromEuler(alpha, beta, gamma) {
  const ca = Math.cos(alpha * rad), sa = Math.sin(alpha * rad);
  const cb = Math.cos(beta * rad), sb = Math.sin(beta * rad);
  const cg = Math.cos(gamma * rad), sg = Math.sin(gamma * rad);
  return {
    y: [-sa * cb, ca * cb, sb], // top of the phone
    z: [ca * sg + sa * sb * cg, sa * sg - ca * sb * cg, cb * cg], // out of the screen
  };
}

const unit = (x, y) => {
  const l = Math.hypot(x, y);
  return l > 1e-3 ? [x / l, y / l] : [0, 0];
};

/**
 * Which way is the user facing? (0 = north, clockwise)
 *
 * Phone flat (reading the screen like a compass)  → direction the TOP of the phone points.
 * Phone upright (held up in front, how you walk)   → direction the BACK of the phone faces.
 * In between the two are blended, so there's no jump as you tilt. This is what
 * Google Maps does, and it's why `360 - alpha` is wrong for anything but a flat phone.
 *
 * `topOffset` is added to the "top of phone" direction only (screen rotation).
 */
export function headingFromAxes(y, z, topOffset) {
  const flat = smoothstep(0.55, 0.85, Math.abs(z[2]));
  let [tx, ty] = unit(y[0], y[1]);
  if (topOffset) {
    const c = Math.cos(topOffset * rad), s = Math.sin(topOffset * rad);
    // rotate the heading vector clockwise by topOffset
    [tx, ty] = [tx * c + ty * s, -tx * s + ty * c];
  }
  const [bx, by] = unit(-z[0], -z[1]);
  const vx = flat * tx + (1 - flat) * bx;
  const vy = flat * ty + (1 - flat) * by;
  if (Math.hypot(vx, vy) < 1e-3) return null;
  return norm(Math.atan2(vx, vy) / rad);
}

/**
 * Device compass heading in degrees (0 = north, clockwise), or null if the
 * device has no usable compass.
 *
 * Sources, best first:
 *  1. Generic Sensor API `AbsoluteOrientationSensor` (Chrome / Android TWA): fused
 *     accelerometer + gyroscope + magnetometer, already screen-aligned.
 *  2. `deviceorientationabsolute` events (older Android browsers).
 *  3. `webkitCompassHeading` (iPhone), which is tilt-compensated by iOS.
 *
 * The result is low-pass filtered on the circle (handles the 359°→0° wrap) and
 * throttled to ~15 updates per second.
 */
export function useHeading(enabled = true) {
  const [heading, setHeading] = useState(null);
  const [granted, setGranted] = useState(orientationGranted());
  const smooth = useRef(null);
  const lastEmit = useRef({ t: 0, v: null });

  useEffect(() => onOrientationGranted(() => setGranted(true)), []);

  useEffect(() => {
    if (!enabled || !granted) return undefined;

    smooth.current = null;
    const push = (h) => {
      if (h == null || Number.isNaN(h)) return;
      const prev = smooth.current;
      if (prev == null) smooth.current = h;
      else {
        const diff = ((h - prev + 540) % 360) - 180; // shortest way round
        // Big turns follow quickly, tiny movements are damped (kills sensor shimmer).
        const k = Math.abs(diff) > 25 ? 0.6 : Math.abs(diff) > 6 ? 0.3 : 0.15;
        smooth.current = norm(prev + diff * k);
      }
      const now = performance.now();
      const v = smooth.current;
      const last = lastEmit.current;
      const delta = last.v == null ? 999 : Math.abs(((v - last.v + 540) % 360) - 180);
      if (now - last.t > 66 && delta > 0.7) {
        lastEmit.current = { t: now, v };
        setHeading(Math.round(v));
      }
    };

    let cleanup = () => {};

    const useEvents = () => {
      const handler = (e) => {
        if (typeof e.webkitCompassHeading === 'number' && !Number.isNaN(e.webkitCompassHeading)) {
          push(norm(e.webkitCompassHeading + screenAngle())); // iOS: already tilt-compensated
          return;
        }
        if (!e.absolute || e.alpha == null || e.beta == null || e.gamma == null) return; // relative only
        const { y, z } = axesFromEuler(e.alpha, e.beta, e.gamma);
        push(headingFromAxes(y, z, screenAngle()));
      };
      const evt = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
      window.addEventListener(evt, handler, true);
      cleanup = () => window.removeEventListener(evt, handler, true);
    };

    if (typeof window.AbsoluteOrientationSensor === 'function') {
      try {
        const sensor = new window.AbsoluteOrientationSensor({ frequency: 30, referenceFrame: 'screen' });
        const m = new Float32Array(16);
        sensor.addEventListener('reading', () => {
          sensor.populateMatrix(m); // column-major; columns = device x, y, z axes in world coords
          push(headingFromAxes([m[4], m[5], m[6]], [m[8], m[9], m[10]], 0));
        });
        sensor.addEventListener('error', () => {
          // No magnetometer / blocked by policy → fall back to events
          try { sensor.stop(); } catch { /* ignore */ }
          if (typeof window.DeviceOrientationEvent !== 'undefined') useEvents();
        });
        sensor.start();
        cleanup = () => { try { sensor.stop(); } catch { /* ignore */ } };
        return () => cleanup();
      } catch {
        /* constructor can throw (permissions policy) → fall through */
      }
    }

    if (typeof window.DeviceOrientationEvent !== 'undefined') useEvents();
    return () => cleanup();
  }, [enabled, granted]);

  return heading;
}
