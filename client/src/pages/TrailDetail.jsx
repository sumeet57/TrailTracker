import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { getPendingTrail, removePendingTrail } from '../lib/trailStore.js';
import { describeLocalTrail } from '../lib/localTrail.js';
import { syncPendingTrails } from '../lib/sync.js';
import { api } from '../api/client.js';
import TrailMap from '../components/TrailMap.jsx';
import Sheet from '../components/Sheet.jsx';
import Modal from '../components/Modal.jsx';
import Spinner from '../components/Spinner.jsx';
import { IconBack, IconPencil, IconTrash } from '../components/Icons.jsx';
import { useGeolocation } from '../hooks/useGeolocation.js';
import { useElementHeight } from '../hooks/useElementHeight.js';
import { formatDateTime, formatDistance, formatDuration, formatSpeed } from '../lib/geo.js';

export default function TrailDetail() {
  const { id, clientId } = useParams();
  const isLocal = !!clientId; // a finished trail that only exists on this phone so far
  const { user } = useAuth();
  const navigate = useNavigate();
  const [trail, setTrail] = useState(null);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const [sheetRef, sheetH] = useElementHeight();
  const { position } = useGeolocation();

  useEffect(() => {
    if (isLocal) {
      const t = getPendingTrail(clientId);
      if (t) setTrail(describeLocalTrail(t));
      else setError('This trail is no longer on this phone. It may already have been saved to your account.');
      return undefined;
    }
    const ctrl = new AbortController();
    api(`/trails/${id}`, { signal: ctrl.signal })
      .then(({ trail: t }) => setTrail(t))
      .catch((err) => err.name !== 'AbortError' && setError(err.message));
    return () => ctrl.abort();
  }, [id, clientId, isLocal]);

  const rename = async () => {
    const name = draftName.trim();
    if (!name) return;
    setBusy(true);
    setActionError('');
    try {
      const { trail: t } = await api(`/trails/${id}`, { method: 'PATCH', body: { name } });
      setTrail((cur) => ({ ...cur, name: t.name }));
      setRenameOpen(false);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const saveLocal = async () => {
    setActionError('');
    if (!navigator.onLine) {
      setActionError("You're offline. Connect to the internet, then try again. The trail is safe on this phone.");
      return;
    }
    setBusy(true);
    const res = await syncPendingTrails(user?.id);
    const saved = res.uploaded.find((t) => t.clientId === clientId);
    if (saved) {
      navigate(`/trails/${saved.id}`, { replace: true });
      return;
    }
    setBusy(false);
    setActionError(res.offline ? "Couldn't reach the server. The trail is still safe on this phone." : `Couldn't save: ${res.error || 'server error'}`);
  };

  const remove = async () => {
    setBusy(true);
    setActionError('');
    if (isLocal) {
      removePendingTrail(clientId);
      navigate('/', { replace: true });
      return;
    }
    try {
      await api(`/trails/${id}`, { method: 'DELETE' });
      navigate('/', { replace: true });
    } catch (err) {
      setActionError(err.message);
      setBusy(false);
    }
  };

  if (error) {
    return (
      <div className="center-screen center-screen--col">
        <p>{error}</p>
        <button className="btn btn--ghost" onClick={() => navigate('/')}>Back to trails</button>
      </div>
    );
  }

  const avgSpeed = trail
    ? trail.movingTime > 0 ? trail.distance / trail.movingTime : trail.duration > 0 ? trail.distance / trail.duration : null
    : null;

  return (
    <div className="map-page">
      {trail ? (
        <TrailMap
          route={trail.points}
          position={position}
          initialMode="free"
          fitRoute
          showEndpoints
          topInset={72}
          bottomInset={sheetH}
        />
      ) : (
        <div className="center-screen"><Spinner /></div>
      )}

      <div className="map-topbar">
        <button className="map-fab" onClick={() => navigate('/')} aria-label="Back to trails">
          <IconBack />
        </button>
      </div>

      {trail && (
        <Sheet ref={sheetRef} onHandleClick={() => setExpanded((e) => !e)} className={expanded ? 'is-expanded' : ''}>
          <div className="detail-head" onClick={() => setExpanded((e) => !e)}>
            <div>
              <h1 className="detail-head__name">{trail.name}</h1>
              <p className="muted detail-head__date">{formatDateTime(trail.startedAt)}</p>
            </div>
          </div>

          <div className="stats">
            <div className="stat">
              <span className="stat__value">{formatDistance(trail.distance)}</span>
              <span className="stat__label">Distance</span>
            </div>
            <div className="stat">
              <span className="stat__value">{formatDuration(trail.duration)}</span>
              <span className="stat__label">Duration</span>
            </div>
            <div className="stat">
              <span className="stat__value">{formatSpeed(avgSpeed)}</span>
              <span className="stat__label">Avg speed</span>
            </div>
          </div>

          {isLocal && (
            <div className="banner banner--warn banner--col">
              <span>Only on this phone — not saved to your account yet.</span>
              {actionError && <span className="form-error">{actionError}</span>}
              <button className="btn btn--primary btn--block" onClick={saveLocal} disabled={busy}>
                {busy ? <Spinner size={18} /> : 'Save to account'}
              </button>
              <button className="btn btn--danger-ghost btn--block" onClick={() => { setActionError(''); setDeleteOpen(true); }} disabled={busy}>
                Delete from this phone
              </button>
            </div>
          )}

          {!isLocal && expanded && (
            <>
              <div className="stats">
                <div className="stat">
                  <span className="stat__value">{formatDuration(trail.movingTime)}</span>
                  <span className="stat__label">Moving time</span>
                </div>
                <div className="stat">
                  <span className="stat__value">{trail.elevationGain != null ? `${trail.elevationGain} m` : '—'}</span>
                  <span className="stat__label">Elev. gain</span>
                </div>
                <div className="stat">
                  <span className="stat__value">{trail.pointCount}</span>
                  <span className="stat__label">Points</span>
                </div>
              </div>
              <p className="muted detail-range">
                {formatDateTime(trail.startedAt)} → {formatDateTime(trail.endedAt)}
              </p>
              <div className="detail-actions">
                <button
                  className="btn btn--ghost"
                  onClick={() => { setDraftName(trail.name); setActionError(''); setRenameOpen(true); }}
                >
                  <IconPencil /> Rename
                </button>
                <button className="btn btn--danger-ghost" onClick={() => { setActionError(''); setDeleteOpen(true); }}>
                  <IconTrash /> Delete
                </button>
              </div>
            </>
          )}
          {!isLocal && !expanded && (
            <button className="link-btn" onClick={() => setExpanded(true)}>More details</button>
          )}
        </Sheet>
      )}

      <Modal open={renameOpen} onClose={() => !busy && setRenameOpen(false)} title="Rename trail">
        <label className="field">
          <span>Name</span>
          <input value={draftName} onChange={(e) => setDraftName(e.target.value)} maxLength={120} autoFocus />
        </label>
        {actionError && <p className="form-error">{actionError}</p>}
        <button className="btn btn--primary btn--block" onClick={rename} disabled={busy || !draftName.trim()}>
          {busy ? <Spinner size={18} /> : 'Save'}
        </button>
        <button className="btn btn--ghost btn--block" onClick={() => setRenameOpen(false)} disabled={busy}>Cancel</button>
      </Modal>

      <Modal open={deleteOpen} onClose={() => !busy && setDeleteOpen(false)} title="Delete this trail?">
        <p className="muted modal__text">
          {isLocal
            ? 'This trail is only on this phone and has not been saved to your account. Deleting it cannot be undone.'
            : 'This permanently removes the trail and its recorded path.'}
        </p>
        {actionError && <p className="form-error">{actionError}</p>}
        <button className="btn btn--danger btn--block" onClick={remove} disabled={busy}>
          {busy ? <Spinner size={18} /> : 'Delete'}
        </button>
        <button className="btn btn--ghost btn--block" onClick={() => setDeleteOpen(false)} disabled={busy}>Cancel</button>
      </Modal>
    </div>
  );
}
