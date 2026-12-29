import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../api/client.js';
import { getActiveTrail, getPendingTrails, hasActiveTrail, startActiveTrail } from '../lib/trailStore.js';
import { describeLocalTrail } from '../lib/localTrail.js';
import { syncPendingTrails } from '../lib/sync.js';
import { requestOrientationPermission } from '../lib/orientation.js';
import { useOnline } from '../hooks/useOnline.js';
import { formatDate, formatDistance, formatDuration, pathDistance } from '../lib/geo.js';
import RoutePreview from '../components/RoutePreview.jsx';
import Spinner from '../components/Spinner.jsx';
import Modal from '../components/Modal.jsx';
import { IconPlay, IconRoute } from '../components/Icons.jsx';

export default function Home() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const online = useOnline();

  const [trails, setTrails] = useState(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(() => getPendingTrails(user?.id));
  const [saving, setSaving] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notice, setNotice] = useState(location.state?.notice || '');
  const [active] = useState(() => getActiveTrail());

  const localTrails = useMemo(() => pending.map(describeLocalTrail).reverse(), [pending]);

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

  useEffect(() => { load(); }, [load]);

  // Auto-hide notices after a while, and don't re-show one after a refresh.
  useEffect(() => {
    if (location.state?.notice) navigate('.', { replace: true, state: null });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(''), 9000);
    return () => clearTimeout(t);
  }, [notice]);

  /** Saves every trail that is only on this phone to the account. Needs internet. */
  const saveToAccount = async () => {
    if (!navigator.onLine) {
      setNotice("You're offline. Connect to the internet, then tap Save.");
      return;
    }
    setSaving(true);
    const res = await syncPendingTrails(user?.id);
    setPending(getPendingTrails(user?.id));
    setSaving(false);
    if (res.uploaded.length) {
      setNotice(res.uploaded.length === 1 ? 'Trail saved to your account.' : `${res.uploaded.length} trails saved to your account.`);
      load();
    } else if (res.offline) {
      setNotice("Couldn't reach the server. Check your connection and try again.");
    } else if (res.error) {
      setNotice(`Couldn't save: ${res.error}`);
    }
  };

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
        {!online && !notice && <div className="banner banner--warn">You're offline. You can still record trails; saving to your account needs internet.</div>}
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

        {localTrails.length > 0 && (
          <>
            <div className="section-head">
              <h2>Not saved yet</h2>
              <span className="muted">{localTrails.length} on this phone</span>
            </div>
            <div className="banner banner--warn banner--col">
              <span>
                {online
                  ? 'These trails are only on this phone. Save them to your account so they are backed up.'
                  : "These trails are safe on this phone. Connect to the internet to save them to your account."}
              </span>
              <button className="btn btn--primary btn--block" onClick={saveToAccount} disabled={saving || !online}>
                {saving ? <Spinner size={18} /> : localTrails.length > 1 ? 'Save all to account' : 'Save to account'}
              </button>
            </div>
            <ul className="trail-list">
              {localTrails.map((t) => (
                <li key={t.clientId}>
                  <Link to={`/trails/local/${t.clientId}`} className="trail-item">
                    <RoutePreview preview={t.preview} />
                    <div className="trail-item__body">
                      <div className="trail-item__name">{t.name}</div>
                      <div className="trail-item__meta">
                        {formatDate(t.startedAt)} · <span className="badge">On this phone</span>
                      </div>
                      <div className="trail-item__stats">
                        <span>{formatDistance(t.distance)}</span>
                        <span>{formatDuration(t.duration)}</span>
                      </div>
                      {t.lastError && <div className="trail-item__error">Last try failed: {t.lastError}</div>}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}

        <div className="section-head">
          <h2>Your trails</h2>
          {trails && trails.length > 0 && <span className="muted">{trails.length}</span>}
        </div>

        {error && trails?.length === 0 && (
          <p className="form-error">
            {error} <button className="link-btn link-btn--inline" onClick={load}>Retry</button>
          </p>
        )}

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
        {localTrails.length > 0 && (
          <p className="form-error">
            {localTrails.length} unsaved trail{localTrails.length > 1 ? 's are' : ' is'} on this phone. They stay here after logging out; save them first to back them up.
          </p>
        )}
        <button className="btn btn--danger-ghost btn--block" onClick={logout}>Log out</button>
        <button className="btn btn--ghost btn--block" onClick={() => setMenuOpen(false)}>Close</button>
      </Modal>
    </div>
  );
}
