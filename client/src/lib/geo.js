const R = 6371008.8;
const toRad = (d) => (d * Math.PI) / 180;
const toDeg = (r) => (r * 180) / Math.PI;

/** Great-circle distance in metres between {lat,lng} points. */
export function haversine(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function pathDistance(points) {
  let d = 0;
  for (let i = 1; i < points.length; i++) d += haversine(points[i - 1], points[i]);
  return d;
}

/* ------------------------------------------------------------------ */
/*  Position filter + recording rules                                  */
/* ------------------------------------------------------------------ */

export const RECORDING = {
  MAX_ACCURACY: 20, // m — ignore raw fixes worse than this (cell/wifi guesses, cold GPS)
  START_ACCURACY: 15, // m — the very first point needs a tighter fix
  WARMUP_FIXES: 3, // filter must have seen this many good fixes before the first point
  MIN_DISTANCE: 6, // m — never store points closer than this
  ACCURACY_FACTOR: 0.7, // a move must also exceed 70% of the filtered accuracy radius
  STILL_FACTOR: 2.5, // threshold multiplier while the accelerometer says the phone is not moving
  MAX_SPEED: 70, // m/s (~250 km/h) — anything faster is a GPS jump
};

/**
 * 1-D-per-axis Kalman filter for GPS fixes.
 *
 * Each fix is weighted by its own reported accuracy, and the estimate is allowed
 * to "drift" only as fast as the person can plausibly move (derived from the
 * device-reported speed). Standing still → heavy smoothing, so the dot stops
 * wandering; walking → light smoothing, so there's almost no lag.
 *
 * The SAME filtered position drives the blue dot, the camera, the drawn trail
 * and what gets stored, so they can never disagree.
 */
export class PositionFilter {
  constructor() { this.reset(); }

  reset() {
    this.s = null;
    this.bad = 0;
  }

  /** Returns the filtered fix, or null if the raw fix was rejected as an outlier. */
  update(fix) {
    const acc = Math.max(fix.acc ?? 50, 3); // never trust a claimed accuracy below 3 m
    const s = this.s;

    const init = () => {
      this.s = { lat: fix.lat, lng: fix.lng, v: acc * acc, t: fix.t, n: 1 };
      this.bad = 0;
      return this.out(fix);
    };

    if (!s) return init();
    const dt = (fix.t - s.t) / 1000;
    if (dt <= 0) return null;
    if (dt > 15) return init(); // long gap: the old estimate describes somewhere else

    // Impossible jump → drop it. If it keeps "jumping" it is real, so start over there.
    if (haversine(s, fix) / dt > RECORDING.MAX_SPEED) {
      if (++this.bad > 3) return init();
      return null;
    }
    this.bad = 0;

    const q = fix.speed != null ? Math.max(1, fix.speed * 1.5) : 3; // process noise, m/s
    s.v += dt * q * q;
    const k = s.v / (s.v + acc * acc);
    s.lat += k * (fix.lat - s.lat);
    s.lng += k * (fix.lng - s.lng);
    s.v = (1 - k) * s.v;
    s.t = fix.t;
    s.n += 1;
    return this.out(fix);
  }

  out(fix) {
    const s = this.s;
    return {
      ...fix,
      lat: s.lat,
      lng: s.lng,
      acc: Math.max(Math.sqrt(s.v), 3), // filtered accuracy (what the halo shows)
      rawAcc: fix.acc, // what the phone claimed for this single fix
      n: s.n,
    };
  }
}

/**
 * Decides whether a (filtered) fix should be stored.
 * `prev` is the last *stored* point (not the last fix), so small jitter never
 * accumulates into fake distance, while slow genuine movement still adds up
 * until it crosses the threshold.
 *
 * opts.still → the accelerometer says the phone is not moving at all.
 * Returns { ok: boolean, reason?: string }
 */
export function shouldRecord(prev, fix, opts = {}, cfg = RECORDING) {
  const raw = fix.rawAcc ?? fix.acc;
  if (raw == null || raw > cfg.MAX_ACCURACY) return { ok: false, reason: 'accuracy' };

  if (!prev) {
    // Wait for a settled, accurate start so the trail doesn't begin with an offset.
    return raw <= cfg.START_ACCURACY && (fix.n ?? 99) >= cfg.WARMUP_FIXES
      ? { ok: true }
      : { ok: false, reason: 'warmup' };
  }

  const d = haversine(prev, fix);
  let threshold = Math.max(cfg.MIN_DISTANCE, fix.acc * cfg.ACCURACY_FACTOR);
  if (opts.still) threshold *= cfg.STILL_FACTOR;
  if (d < threshold) return { ok: false, reason: 'stationary' };

  // Device says it's standing still and the "move" is within its error radius → jitter.
  if (fix.speed != null && fix.speed < 0.3 && d < raw) return { ok: false, reason: 'stationary' };

  const dt = (fix.t - prev.t) / 1000;
  if (dt <= 0) return { ok: false, reason: 'time' };
  if (d / dt > cfg.MAX_SPEED) return { ok: false, reason: 'jump' };

  return { ok: true };
}

/* ------------------------------------------------------------------ */
/*  Geometry helpers for the map                                       */
/* ------------------------------------------------------------------ */

/** GeoJSON polygon approximating a circle (for the accuracy halo). */
export function circlePolygon(lng, lat, radius, steps = 48) {
  const coords = [];
  const latR = toRad(lat);
  const lngR = toRad(lng);
  const ang = radius / R;
  for (let i = 0; i <= steps; i++) {
    const b = (i / steps) * 2 * Math.PI;
    const pLat = Math.asin(Math.sin(latR) * Math.cos(ang) + Math.cos(latR) * Math.sin(ang) * Math.cos(b));
    const pLng =
      lngR + Math.atan2(Math.sin(b) * Math.sin(ang) * Math.cos(latR), Math.cos(ang) - Math.sin(latR) * Math.sin(pLat));
    coords.push([toDeg(pLng), toDeg(pLat)]);
  }
  return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [coords] }, properties: {} };
}

export function boundsOf(points) {
  let minLat = 90, minLng = 180, maxLat = -90, maxLng = -180;
  for (const p of points) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }
  return [[minLng, minLat], [maxLng, maxLat]];
}

/* ------------------------------------------------------------------ */
/*  Formatting                                                         */
/* ------------------------------------------------------------------ */

export function formatDistance(m) {
  if (m == null || Number.isNaN(m)) return '—';
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(m < 10000 ? 2 : 1)} km`;
}

/** Long form: "2h 05m", "12m 30s", "45s" */
export function formatDuration(seconds) {
  if (seconds == null || Number.isNaN(seconds)) return '—';
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m) return `${m}m ${String(sec).padStart(2, '0')}s`;
  return `${sec}s`;
}

/** Stopwatch form: "1:05:22" / "05:22" */
export function formatClock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${m}:${sec}` : `${m}:${sec}`;
}

export function formatSpeed(mps) {
  if (mps == null || Number.isNaN(mps) || mps < 0) return '—';
  return `${(mps * 3.6).toFixed(1)} km/h`;
}

export function formatDate(d) {
  return new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDateTime(d) {
  return new Date(d).toLocaleString(undefined, {
    day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

export function defaultTrailName(startedAt) {
  const d = new Date(startedAt);
  const h = d.getHours();
  const part = h < 5 ? 'Night' : h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : h < 21 ? 'Evening' : 'Night';
  return `${part} trail · ${formatDate(d)}`;
}
