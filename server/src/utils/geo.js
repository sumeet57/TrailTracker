const R = 6371008.8; // mean Earth radius (m)
const toRad = (d) => (d * Math.PI) / 180;

export function haversine(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** Validates and normalises raw points from the client. Returns null if unusable. */
export function sanitizePoints(raw, max = 100000) {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > max) return null;
  const pts = [];
  for (const p of raw) {
    if (!p || !isNum(p.lat) || !isNum(p.lng) || !isNum(p.t)) continue;
    if (p.lat < -90 || p.lat > 90 || p.lng < -180 || p.lng > 180) continue;
    pts.push({
      lat: Math.round(p.lat * 1e6) / 1e6,
      lng: Math.round(p.lng * 1e6) / 1e6,
      alt: isNum(p.alt) ? Math.round(p.alt * 10) / 10 : null,
      acc: isNum(p.acc) && p.acc >= 0 ? Math.round(p.acc * 10) / 10 : null,
      t: Math.round(p.t),
    });
  }
  pts.sort((a, b) => a.t - b.t);
  return pts.length >= 2 ? pts : null;
}

/** Elevation gain with a hysteresis threshold so GPS altitude noise isn't counted. */
function elevationGain(points, threshold = 4) {
  const alts = points.map((p) => p.alt).filter(isNum);
  if (alts.length < 2) return null;
  let gain = 0;
  let ref = alts[0];
  for (const a of alts) {
    if (a - ref >= threshold) {
      gain += a - ref;
      ref = a;
    } else if (ref - a >= threshold) {
      ref = a;
    }
  }
  return Math.round(gain);
}

/** Perpendicular distance (in degree space, good enough for thumbnails). */
function perpDist(p, a, b) {
  const dx = b.lng - a.lng;
  const dy = b.lat - a.lat;
  if (dx === 0 && dy === 0) return Math.hypot(p.lng - a.lng, p.lat - a.lat);
  const t = Math.max(0, Math.min(1, ((p.lng - a.lng) * dx + (p.lat - a.lat) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p.lng - (a.lng + t * dx), p.lat - (a.lat + t * dy));
}

function douglasPeucker(points, epsilon) {
  if (points.length <= 2) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    let maxD = 0;
    let idx = -1;
    for (let i = s + 1; i < e; i++) {
      const d = perpDist(points[i], points[s], points[e]);
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (maxD > epsilon && idx !== -1) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Simplified polyline (~max points) used for list thumbnails. */
function buildPreview(points, bbox, max = 60) {
  const span = Math.max(bbox[2] - bbox[0], bbox[3] - bbox[1]) || 1e-6;
  let eps = span / 200;
  let out = douglasPeucker(points, eps);
  while (out.length > max) {
    eps *= 1.6;
    out = douglasPeucker(points, eps);
  }
  return out.map((p) => [p.lat, p.lng]);
}

export function computeStats(points) {
  let distance = 0;
  let movingTime = 0;
  let minLat = 90, minLng = 180, maxLat = -90, maxLng = -180;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
    if (i > 0) {
      const d = haversine(points[i - 1], p);
      const dt = (p.t - points[i - 1].t) / 1000;
      distance += d;
      // Count as "moving" if the segment speed is above ~1.8 km/h and the gap isn't huge.
      if (dt > 0 && dt < 300 && d / dt > 0.5) movingTime += dt;
    }
  }

  const bbox = [minLng, minLat, maxLng, maxLat];
  return {
    distance: Math.round(distance),
    movingTime: Math.round(movingTime),
    elevationGain: elevationGain(points),
    pointCount: points.length,
    bbox,
    preview: buildPreview(points, bbox),
  };
}
