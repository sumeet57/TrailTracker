/**
 * Local persistence for the trail being recorded and for finished trails that
 * haven't reached the server yet. Uses localStorage (not sessionStorage) so a
 * trail survives the app being closed, the phone restarting the browser, or a
 * crash halfway up a mountain.
 *
 * Points are stored compactly as [lat, lng, alt, acc, t] to stretch the
 * ~5 MB storage quota (≈100k points).
 */

const ACTIVE_KEY = 'tt.activeTrail';
const PENDING_KEY = 'tt.pendingTrails';

const round = (v, f) => (v == null || Number.isNaN(v) ? null : Math.round(v * f) / f);
const encode = (p) => [round(p.lat, 1e6), round(p.lng, 1e6), round(p.alt, 10), round(p.acc, 10), p.t];
const decode = ([lat, lng, alt, acc, t]) => ({ lat, lng, alt, acc, t });

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

const uuid = () =>
  globalThis.crypto?.randomUUID?.() ||
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 10)}`;

// In-memory mirror of the raw active trail, so appending a point doesn't
// re-parse the whole history every time.
let activeRaw;

function loadActiveRaw() {
  if (activeRaw === undefined) activeRaw = read(ACTIVE_KEY);
  return activeRaw;
}

export function getActiveTrail() {
  const raw = loadActiveRaw();
  if (!raw) return null;
  return { clientId: raw.clientId, startedAt: raw.startedAt, points: raw.p.map(decode) };
}

export function hasActiveTrail() {
  return !!loadActiveRaw();
}

export function startActiveTrail() {
  activeRaw = { clientId: uuid(), startedAt: Date.now(), p: [] };
  write(ACTIVE_KEY, activeRaw);
  return getActiveTrail();
}

/** Appends a point. Returns false if the browser refused to persist it (quota). */
export function appendPoint(point) {
  const raw = loadActiveRaw();
  if (!raw) return false;
  raw.p.push(encode(point));
  return write(ACTIVE_KEY, raw);
}

export function clearActiveTrail() {
  activeRaw = null;
  try { localStorage.removeItem(ACTIVE_KEY); } catch { /* ignore */ }
}

/* ---------------- finished trails waiting to be saved to the account ---------------- */
// Each entry is the upload payload plus { owner: userId, lastError? }.
// `owner` keeps one person's unsaved trails from being uploaded by someone else
// who logs in on the same phone.

const readAll = () => read(PENDING_KEY) || [];

export function getPendingTrails(owner) {
  const all = readAll();
  return owner ? all.filter((t) => !t.owner || t.owner === owner) : all;
}

export function getPendingTrail(clientId) {
  return readAll().find((t) => t.clientId === clientId) || null;
}

export function addPendingTrail(trail) {
  const list = readAll().filter((t) => t.clientId !== trail.clientId);
  list.push(trail);
  return write(PENDING_KEY, list);
}

export function setPendingError(clientId, message) {
  write(PENDING_KEY, readAll().map((t) => (t.clientId === clientId ? { ...t, lastError: message } : t)));
}

export function removePendingTrail(clientId) {
  write(PENDING_KEY, readAll().filter((t) => t.clientId !== clientId));
}
