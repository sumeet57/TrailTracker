import { api } from '../api/client.js';
import { getPendingTrails, removePendingTrail } from './trailStore.js';

let inFlight = null;

/**
 * Uploads every finished trail still waiting on this device.
 * Uploads are idempotent on the server (clientId), so retrying is always safe.
 * Resolves to { uploaded: Trail[], remaining: number }.
 */
export function syncPendingTrails() {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    const uploaded = [];
    for (const t of getPendingTrails()) {
      try {
        const { trail } = await api('/trails', { method: 'POST', body: t });
        removePendingTrail(t.clientId);
        uploaded.push({ ...trail, clientId: t.clientId });
      } catch (err) {
        if (err.status === 0) break; // offline — try again later
        if (err.status === 400) removePendingTrail(t.clientId); // unrecoverable data
        // 401/5xx: keep it and retry later
      }
    }
    return { uploaded, remaining: getPendingTrails().length };
  })().finally(() => { inFlight = null; });
  return inFlight;
}
