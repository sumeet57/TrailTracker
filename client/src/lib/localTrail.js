import { pathDistance } from './geo.js';

/** Turns a trail that exists only on the device into the same shape the server returns. */
export function describeLocalTrail(t) {
  const pts = t.points || [];
  const step = Math.max(1, Math.ceil(pts.length / 60));
  const preview = pts.filter((_, i) => i % step === 0 || i === pts.length - 1).map((p) => [p.lat, p.lng]);
  return {
    id: null,
    clientId: t.clientId,
    local: true,
    name: t.name,
    startedAt: t.startedAt,
    endedAt: t.endedAt,
    distance: Math.round(pathDistance(pts)),
    duration: Math.round((new Date(t.endedAt) - new Date(t.startedAt)) / 1000),
    movingTime: null,
    elevationGain: null,
    pointCount: pts.length,
    preview,
    points: pts,
    lastError: t.lastError || null,
  };
}
