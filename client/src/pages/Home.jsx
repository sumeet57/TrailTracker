import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../api/client.js';
import { getActiveTrail, getPendingTrails, hasActiveTrail, startActiveTrail } from '../lib/trailStore.js';
import { syncPendingTrails } from '../lib/sync.js';
import { requestOrientationPermission } from '../lib/orientation.js';
import { formatDate, formatDistance, formatDuration, pathDistance } from '../lib/geo.js';
import RoutePreview from '../components/RoutePreview.jsx';
import Spinner from '../components/Spinner.jsx';
import Modal from '../components/Modal.jsx';
import { IconPlay, IconRoute } from '../components/Icons.jsx';

export default function Home() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [trails, setTrails] = useState(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(() => getPendingTrails());
  const [syncing, setSyncing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notice, setNotice] = useState(location.state?.notice || '');
  const [active] = useState(() => getActiveTrail());

  const load = useCallback(async () => {
    setError('');
    try {
      const { trails: list } = await api('/trails');
      setTrails(list);
    } catch (err) {
      setError(err.message);
      setTrails((t) => t || []);
    }
  }, []);

  const sync = useCallback(async () => {
    setSyncing(true);
    await syncPendingTrails();
    setPending(getPendingTrails());
    setSyncing(false);
    await load();
  }, [load]);

  useEffect(() => {
    sync();
    window.addEventListener('online', sync);
    return () => window.removeEventListener('online', sync);
  }, [sync]);

  useEffect(() => {
    if (location.state?.notice) navigate('.', { replace: true, state: null }); // don't re-show on refresh
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(''), 6000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startTrail = () => {
    requestOrientationPermission(); // iOS: must be inside the tap handler
    // Ask for location permission now and warm up the GPS.
    navigator.geolocation?.getCurrentPosition(() => {}, () => {}, { enableHighAccuracy: true, timeout: 15000 });
    if (!hasActiveTrail()) startActiveTrail();
    navigate('/track');
  };

  const resumeTrail = () => {
    requestOrientationPermission();
    navigate('/track');
  };

  return (
    <div className="page">
      <header className="topbar">
        <div className="topbar__title">
          <span className="topbar__logo"><IconRoute /></span>
          Trails
        </div>
        <button className="avatar" onClick={() => setMenuOpen(true)} aria-label="Account">
          {user?.email?.[0]?.toUpperCase() || '?'}
        </button>
      </header>

      <main className="page__body">
        {notice && <div className="banner">{notice}</div>}

        {active ? (
          <section className="hero hero--active">
            <div className="hero__live"><span className="rec-dot" /> Trail in progress</div>
            <p className="muted">
              Started {formatDuration((Date.now() - active.startedAt) / 1000)} ago ·{' '}
              {formatDistance(pathDistance(active.points))} recorded
            </p>
            <button className="btn btn--primary btn--block btn--lg" onClick={resumeTrail}>
              Resume tracking
            </button>
          </section>
        ) : (
          <section className="hero">
            <h1 className="hero__title">Ready for a trail?</h1>
            <p className="muted">Your path is recorded as you move and saved when you finish.</p>
            <button className="btn btn--primary btn--block btn--lg" onClick={startTrail}>
              <IconPlay /> Start trail
            </button>
          </section>
        )}

        {pending.length > 0 && (
          <div className="banner banner--warn">
            <span>
              {pending.length} trail{pending.length > 1 ? 's' : ''} saved on this device, waiting to upload.
            </span>
            <button className="btn btn--ghost btn--sm" onClick={sync} disabled={syncing}>
              {syncing ? <Spinner size={14} /> : 'Retry'}
            </button>
          </div>
        )}

        <div className="section-head">
          <h2>Your trails</h2>
          {trails && trails.length > 0 && <span className="muted">{trails.length}</span>}
        </div>

        {error && trails?.length === 0 && <p className="form-error">{error}</p>}

        {trails === null ? (
          <div className="list-loading"><Spinner /></div>
        ) : trails.length === 0 && !error ? (
          <div className="empty">
            <IconRoute />
            <p>No trails yet</p>
            <span className="muted">Completed trails will appear here.</span>
          </div>
        ) : (
          <ul className="trail-list">
            {trails.map((t) => (
              <li key={t.id}>
                <Link to={`/trails/${t.id}`} className="trail-item">
                  <RoutePreview preview={t.preview} />
                  <div className="trail-item__body">
                    <div className="trail-item__name">{t.name}</div>
                    <div className="trail-item__meta">{formatDate(t.startedAt)}</div>
                    <div className="trail-item__stats">
                      <span>{formatDistance(t.distance)}</span>
                      <span>{formatDuration(t.duration)}</span>
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>

      <Modal open={menuOpen} onClose={() => setMenuOpen(false)} title="Account">
        <p className="muted modal__text">{user?.email}</p>
        <button className="btn btn--danger-ghost btn--block" onClick={logout}>Log out</button>
        <button className="btn btn--ghost btn--block" onClick={() => setMenuOpen(false)}>Close</button>
      </Modal>
    </div>
  );
}
