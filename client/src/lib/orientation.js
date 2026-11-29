/**
 * iOS Safari only delivers compass events after DeviceOrientationEvent.requestPermission()
 * is called from a user gesture. Android/Chrome needs nothing.
 */
const listeners = new Set();

const needsPermissionApi =
  typeof window !== 'undefined' &&
  typeof window.DeviceOrientationEvent !== 'undefined' &&
  typeof window.DeviceOrientationEvent.requestPermission === 'function';

let granted = !needsPermissionApi;

export const orientationGranted = () => granted;

export function onOrientationGranted(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Call from a click/tap handler. Safe to call repeatedly. */
export async function requestOrientationPermission() {
  if (granted) return true;
  try {
    const res = await window.DeviceOrientationEvent.requestPermission();
    granted = res === 'granted';
  } catch {
    granted = false;
  }
  if (granted) listeners.forEach((fn) => fn());
  return granted;
}
