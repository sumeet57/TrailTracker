import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import TrailMap from '../components/TrailMap.jsx';
import Sheet from '../components/Sheet.jsx';
import Modal from '../components/Modal.jsx';
import Spinner from '../components/Spinner.jsx';
import { IconBack, IconStop } from '../components/Icons.jsx';
import { useGeolocation } from '../hooks/useGeolocation.js';
import { useWakeLock } from '../hooks/useWakeLock.js';
import { useElementHeight } from '../hooks/useElementHeight.js';
import {
  RECORDING, defaultTrailName, formatClock, formatDistance, formatSpeed, haversine, pathDistance, shouldRecord, smoothFix,
} from '../lib/geo.js';
import {
  addPendingTrail, appendPoint, clearActiveTrail, getActiveTrail, startActiveTrail,
} from '../lib/trailStore.js';
import { syncPendingTrails } from '../lib/sync.js';

export default function Tracking() {
  const navigate = useNavigate();
  const [trail] = useState(() => getActiveTrail() || startActiveTrail());
  const [points, setPoints] = useState(trail.points);
  const [distance, setDistance] = useState(() => pathDistance(trail.points));
  const [now, setNow] = useState(Date.now());
  const [storageFull, setStorageFull] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const [name, setName] = useState(() => defaultTrailName(trail.startedAt));
  const [saving, setSaving] = useState(false);
  const [endError, setEndError] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const lastRef = useRef(trail.points[trail.points.length - 1] || null);
  const finishedRef = useRef(false);
  const smoothBufRef = useRef([]);
  const [sheetRef, sheetH] = useElementHeight();

  /* Every GPS fix comes through here; only meaningful movement is stored. */
  const onFix = useCallback((raw) => {
    if (finishedRef.current) return;
    const fix = smoothFix(smoothBufRef.current, raw);
    if (!fix || !shouldRecord(lastRef.current, fix).ok) return;
    const p = { lat: fix.lat, lng: fix.lng, alt: fix.alt ?? null, acc: fix.acc, t: fix.t };
    const prev = lastRef.current;
    lastRef.current = p;
    if (!appendPoint(p)) setStorageFull(true);
    if (prev) setDistance((d) => d + haversine(prev, p));
    setPoints((list) => [...list, p]);
  }, []);

  const { position, error } = useGeolocation({ onFix });
  useWakeLock(true);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Draw the line all the way to the blue dot, like Google Maps does.
  const displayRoute = useMemo(() => {
    if (position && position.acc <= RECORDING.MAX_ACCURACY && points.length) {
      return [...points, { lat: position.lat, lng: position.lng }];
    }
    return points;
  }, [points, position]);

  const elapsed = (now - trail.startedAt) / 1000;
  const speed = position?.speed != null ? position.speed : null;
  const gpsGood = position && position.acc <= RECORDING.MAX_ACCURACY;

  let status;
  if (error?.code === 'denied') status = { tone: 'bad', text: 'Location blocked' };
  else if (!position) status = { tone: 'wait', text: 'Finding GPS…' };
  else if (!gpsGood) status = { tone: 'wait', text: `Weak GPS ±${Math.round(position.acc)} m` };
  else status = { tone: 'ok', text: `Recording · ±${Math.round(position.acc)} m` };

  /* ---------------- finishing ---------------- */

  const save = async () => {
    setEndError('');
    const current = getActiveTrail();
    const pts = current?.points || points;
    if (pts.length < 2) {
      setEndError('Not enough movement was recorded to save this trail yet.');
      return;
    }
    setSaving(true);
    finishedRef.current = true;
    const payload = {
      clientId: trail.clientId,
      name: name.trim() || defaultTrailName(trail.startedAt),
      startedAt: new Date(trail.startedAt).toISOString(),
      endedAt: new Date().toISOString(),
      points: pts,
    };

    // Queue locally first so nothing is lost if the upload fails.
    let queued = addPendingTrail(payload);
    if (!queued) {
      clearActiveTrail(); // free up storage, then retry
      queued = addPendingTrail(payload);
    }
    if (queued) clearActiveTrail();

    const { uploaded } = await syncPendingTrails();
    const saved = uploaded.find((t) => t.clientId === trail.clientId);
    if (saved) {
      navigate(`/trails/${saved.id}`, { replace: true });
    } else if (queued) {
      navigate('/', { replace: true, state: { notice: 'No connection — trail saved on this device and will upload automatically.' } });
    } else {
      finishedRef.current = false;
      setSaving(false);
      setEndError('Could not save the trail. Check your connection and try again.');
    }
  };

  const discard = () => {
    finishedRef.current = true;
    clearActiveTrail();
    navigate('/', { replace: true });
  };

  return (
    <div className="map-page">
      <TrailMap
        route={displayRoute}
        position={position}
        initialMode="follow"
        showEndpoints
        liveEnd
        topInset={72}
        bottomInset={sheetH}
      />

      <div className="map-topbar">
        <button className="map-fab" onClick={() => navigate('/')} aria-label="Back to home">
          <IconBack />
        </button>
        <div className={`status-pill status-pill--${status.tone}`}>
          <span className="status-pill__dot" />
          {status.text}
        </div>
        <span className="map-topbar__spacer" />
      </div>

      <Sheet ref={sheetRef}>
        {error?.code === 'denied' && <p className="form-error sheet__msg">{error.message}</p>}
        {storageFull && (
          <p className="form-error sheet__msg">Device storage is full — finish this trail to keep it safe.</p>
        )}

        <div className="stats stats--live">
          <div className="stat">
            <span className="stat__value">{formatDistance(distance)}</span>
            <span className="stat__label">Distance</span>
          </div>
          <div className="stat">
            <span className="stat__value">{formatClock(elapsed)}</span>
            <span className="stat__label">Time</span>
          </div>
          <div className="stat">
            <span className="stat__value">{formatSpeed(speed)}</span>
            <span className="stat__label">Speed</span>
          </div>
        </div>

        <button className="btn btn--dark btn--block btn--lg" onClick={() => { setEndError(''); setEndOpen(true); }}>
          <IconStop /> End trail
        </button>
        <p className="sheet__hint muted">Keep this screen open while tracking — the screen stays on automatically.</p>
      </Sheet>

      <Modal open={endOpen} onClose={() => !saving && setEndOpen(false)} title="Finish trail?">
        <div className="end-summary muted">
          {formatDistance(distance)} · {formatClock(elapsed)} · {points.length} points
        </div>
        <label className="field">
          <span>Trail name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
        </label>
        {endError && <p className="form-error">{endError}</p>}

        <button className="btn btn--primary btn--block" onClick={save} disabled={saving}>
          {saving ? <Spinner size={18} /> : 'Save trail'}
        </button>
        <button className="btn btn--ghost btn--block" onClick={() => setEndOpen(false)} disabled={saving}>
          Keep recording
        </button>
        {confirmDiscard ? (
          <button className="btn btn--danger btn--block" onClick={discard} disabled={saving}>
            Tap again to discard permanently
          </button>
        ) : (
          <button className="btn btn--danger-ghost btn--block" onClick={() => setConfirmDiscard(true)} disabled={saving}>
            Discard trail
          </button>
        )}
      </Modal>
    </div>
  );
}
