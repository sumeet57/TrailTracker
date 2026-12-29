import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import TrailMap from '../components/TrailMap.jsx';
import Sheet from '../components/Sheet.jsx';
import Modal from '../components/Modal.jsx';
import Spinner from '../components/Spinner.jsx';
import { IconBack, IconStop } from '../components/Icons.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useGeolocation } from '../hooks/useGeolocation.js';
import { useStillness } from '../hooks/useMotion.js';
import { useWakeLock } from '../hooks/useWakeLock.js';
import { useOnline } from '../hooks/useOnline.js';
import { useElementHeight } from '../hooks/useElementHeight.js';
import {
  RECORDING, defaultTrailName, formatClock, formatDistance, formatSpeed, haversine, pathDistance, shouldRecord,
} from '../lib/geo.js';
import {
  addPendingTrail, appendPoint, clearActiveTrail, getActiveTrail, startActiveTrail,
} from '../lib/trailStore.js';
import { syncPendingTrails } from '../lib/sync.js';

const buzz = (pattern) => { try { navigator.vibrate?.(pattern); } catch { /* unsupported */ } };

export default function Tracking() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const online = useOnline();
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
  const stillRef = useStillness(true); // accelerometer: is the phone physically moving?
  const [sheetRef, sheetH] = useElementHeight();

  /*
   * Every GPS fix arrives here ALREADY filtered (Kalman) by useGeolocation, so the
   * stored points are exactly what the blue dot and drawn line show.
   * Recording never touches the network, so it works the same online or offline.
   */
  const onFix = useCallback((fix) => {
    if (finishedRef.current) return;
    if (!shouldRecord(lastRef.current, fix, { still: stillRef.current }).ok) return;
    const p = { lat: fix.lat, lng: fix.lng, alt: fix.alt ?? null, acc: Math.round(fix.acc * 10) / 10, t: fix.t };
    const prev = lastRef.current;
    lastRef.current = p;
    if (!appendPoint(p)) setStorageFull(true);
    if (prev) setDistance((d) => d + haversine(prev, p));
    setPoints((list) => [...list, p]);
  }, [stillRef]);

  const { position, error } = useGeolocation({ onFix });
  useWakeLock(true);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const rawAcc = position ? position.rawAcc ?? position.acc : null;
  const gpsGood = rawAcc != null && rawAcc <= RECORDING.MAX_ACCURACY;

  // Draw the line all the way to the blue dot, like Google Maps does.
  const displayRoute = useMemo(() => {
    if (position && gpsGood && points.length) return [...points, { lat: position.lat, lng: position.lng }];
    return points;
  }, [points, position, gpsGood]);

  const elapsed = (now - trail.startedAt) / 1000;
  const speed = position?.speed != null ? position.speed : null;

  let status;
  if (error?.code === 'denied') status = { tone: 'bad', text: 'Location blocked' };
  else if (!position) status = { tone: 'wait', text: 'Finding GPS…' };
  else if (!gpsGood) status = { tone: 'wait', text: `Weak GPS ±${Math.round(rawAcc)} m` };
  else if (points.length === 0) status = { tone: 'wait', text: `Locking precise start · ±${Math.round(position.acc)} m` };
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
    finishedRef.current = true; // stop recording while we save
    buzz(60);

    const payload = {
      clientId: trail.clientId,
      owner: user?.id,
      name: name.trim() || defaultTrailName(trail.startedAt),
      startedAt: new Date(trail.startedAt).toISOString(),
      endedAt: new Date().toISOString(),
      points: pts,
    };

    // 1) Always keep a copy on the device first, so nothing can be lost.
    let queued = addPendingTrail(payload);
    if (!queued) {
      clearActiveTrail(); // free up storage, then retry
      queued = addPendingTrail(payload);
    }
    if (!queued) {
      finishedRef.current = false;
      setSaving(false);
      setEndError('This phone has no free storage left, so the trail could not be kept. Free up space and try again.');
      return;
    }
    clearActiveTrail();

    // 2) Saving to the account needs internet. No internet → keep it on the device and say so.
    if (!navigator.onLine) {
      navigate('/', {
        replace: true,
        state: { notice: "You're offline, so this trail is kept on your phone. Open the app when you have internet and tap Save." },
      });
      return;
    }

    const result = await syncPendingTrails(user?.id);
    const saved = result.uploaded.find((t) => t.clientId === trail.clientId);
    if (saved) {
      navigate(`/trails/${saved.id}`, { replace: true });
    } else {
      navigate('/', {
        replace: true,
        state: {
          notice: result.offline
            ? "Couldn't reach the server, so this trail is kept on your phone. Tap Save when your connection is back."
            : `Couldn't save to your account (${result.error || 'server error'}). It's kept on your phone — tap Save to try again.`,
        },
      });
    }
  };

  const discard = () => {
    finishedRef.current = true;
    clearActiveTrail();
    buzz([40, 40, 40]);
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
          {!online && <span className="status-pill__tag">Offline</span>}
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
        <p className="sheet__hint muted">
          {online
            ? 'Keep this screen open while tracking — the screen stays on automatically.'
            : 'No internet — GPS keeps recording. You can save the trail to your account later.'}
        </p>
      </Sheet>

      <Modal open={endOpen} onClose={() => !saving && setEndOpen(false)} title="Finish trail?">
        <div className="end-summary muted">
          {formatDistance(distance)} · {formatClock(elapsed)} · {points.length} points
        </div>
        <label className="field">
          <span>Trail name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
        </label>
        {!online && (
          <p className="banner banner--warn">
            You're offline. The trail will be kept on this phone — open the app with internet and tap Save to add it to your account.
          </p>
        )}
        {endError && <p className="form-error">{endError}</p>}

        <button className="btn btn--primary btn--block" onClick={save} disabled={saving}>
          {saving ? <Spinner size={18} /> : online ? 'Save trail' : 'Keep on this phone'}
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
