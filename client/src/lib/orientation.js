/**
 * iOS only delivers compass / motion events after the matching
 * `requestPermission()` is called from a user gesture. Android/Chrome (and the
 * TWA) needs nothing. Both prompts are fired in the same tap.
 */
const listeners = new Set();

const needsPermissionApi =
  typeof window !== 'undefined' &&
  ((typeof window.DeviceOrientationEvent !== 'undefined' &&
    typeof window.DeviceOrientationEvent.requestPermission === 'function') ||
    (typeof window.DeviceMotionEvent !== 'undefined' &&
      typeof window.DeviceMotionEvent.requestPermission === 'function'));

let granted = !needsPermissionApi;

export const orientationGranted = () => granted;

export function onOrientationGranted(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Call from a click/tap handler. Safe to call repeatedly. */
export async function requestOrientationPermission() {
  if (granted) return true;
  const asks = [window.DeviceOrientationEvent, window.DeviceMotionEvent]
    .filter((E) => E && typeof E.requestPermission === 'function')
    .map((E) => E.requestPermission().catch(() => 'denied')); // fired together, inside the tap
  const results = await Promise.all(asks);
  granted = results.some((r) => r === 'granted');
  if (granted) listeners.forEach((fn) => fn());
  return granted;
}
