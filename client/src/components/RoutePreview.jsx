/** Tiny SVG thumbnail of a trail's shape, drawn from the server's simplified preview. */
export default function RoutePreview({ preview, size = 56 }) {
  if (!preview || preview.length < 2) {
    return <div className="route-preview route-preview--empty" style={{ width: size, height: size }} />;
  }
  const lat0 = preview.reduce((s, p) => s + p[0], 0) / preview.length;
  const k = Math.cos((lat0 * Math.PI) / 180);
  const pts = preview.map(([lat, lng]) => [lng * k, -lat]);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const span = Math.max(maxX - minX, maxY - minY) || 1;
  const pad = 8;
  const inner = size - pad * 2;
  const ox = pad + (inner - ((maxX - minX) / span) * inner) / 2;
  const oy = pad + (inner - ((maxY - minY) / span) * inner) / 2;
  const proj = ([x, y]) => [ox + ((x - minX) / span) * inner, oy + ((y - minY) / span) * inner];
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${proj(p).map((v) => v.toFixed(1)).join(' ')}`).join('');
  const [sx, sy] = proj(pts[0]);
  const [ex, ey] = proj(pts[pts.length - 1]);

  return (
    <svg className="route-preview" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <path d={d} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={sx} cy={sy} r="2.6" fill="#fff" stroke="var(--text)" strokeWidth="1.4" />
      <circle cx={ex} cy={ey} r="2.6" fill="var(--text)" />
    </svg>
  );
}
