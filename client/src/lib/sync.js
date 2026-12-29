import { api } from '../api/client.js';
import { getPendingTrails, removePendingTrail, setPendingError } from './trailStore.js';

let inFlight = null;

/**
 * Uploads this user's finished trails that are still only on the device.
 * Uploads are idempotent on the server (clientId), so retrying is always safe.
 * A trail is removed from the device ONLY after the server confirms it saved it;
 * on any failure it stays put with the reason recorded.
 *
 * Resolves to { uploaded: Trail[], remaining: number, offline: boolean, error?: string }.
 */
export function syncPendingTrails(owner) {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    const uploaded = [];
    let offline = false;
    let error;
    for (const t of getPendingTrails(owner)) {
      // eslint-disable-next-line no-unused-vars
      const { owner: _o, lastError: _e, ...body } = t;
      try {
        const { trail } = await api('/trails', { method: 'POST', body });
        removePendingTrail(t.clientId);
        uploaded.push({ ...trail, clientId: t.clientId });
      } catch (err) {
        error = err.message;
        if (err.status === 0) { offline = true; break; } // no connection — stop, keep everything
        setPendingError(t.clientId, err.message); // keep the trail; show why
      }
    }
    return { uploaded, remaining: getPendingTrails(owner).length, offline, error };
  })().finally(() => { inFlight = null; });
  return inFlight;
}
