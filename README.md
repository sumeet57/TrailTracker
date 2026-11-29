# Trail Tracker

Record the path of a trek or trip on your phone, watch it draw live on a map, and revisit every completed trail later.

- **client/** — React + Vite PWA (MapLibre GL map, installable, offline-capable)
- **server/** — Node.js + Express + MongoDB API (email/password auth with JWT)
- **twa/** — Bubblewrap config to package the PWA as an Android app (Trusted Web Activity)

---

## 1. Run it locally

**Requirements:** Node 18+, MongoDB (local `mongod` or a free MongoDB Atlas cluster).

```bash
# API
cd server
cp .env.example .env          # set MONGODB_URI and JWT_SECRET
npm install
npm run dev                   # http://localhost:5000

# Web app (new terminal)
cd client
cp .env.example .env
npm install
npm run dev                   # http://localhost:5173  (proxies /api → :5000)
```

> **Testing on a phone:** browsers only allow GPS and compass on **HTTPS** (or `localhost`).
> To test on a real device during development, open the dev server through an HTTPS tunnel,
> e.g. `npx cloudflared tunnel --url http://localhost:5173` or `ngrok http 5173`.
> On a desktop, Chrome DevTools → *More tools → Sensors* lets you fake location and orientation.

---

## 2. How it works

### Workflow
1. **Sign up / log in** with email + password.
2. **Home → Start trail.** The app asks for location (and, on iPhone, compass) permission.
3. **Tracking screen:** full-screen live map, blue dot with accuracy halo and direction cone, the trail drawn as you move, live distance / time / speed.
   Every accepted coordinate is appended to `localStorage` immediately.
4. **End trail →** name it → the whole history is uploaded to MongoDB in one request.
5. **Home** lists completed trails (with a mini route thumbnail). Opening one shows the full track,
   start/end markers, stats, and your **current location + compass** on top of it.

### Map (Google-Maps-style)
Built on **MapLibre GL** with free **OpenFreeMap** vector tiles (no API key).

| Control | Behaviour |
|---|---|
| Location button (bottom-right) | Tap 1: centre on you and follow. Tap 2: **compass mode** — map rotates with the phone. Tap 3: back to north-up follow. |
| Compass (top-right) | Appears when the map is rotated; needle shows north. Tap to reset north. |
| Gestures | Drag to pan (exits follow), pinch to zoom (zooms around you while following), two-finger twist to rotate, double-tap to zoom. |
| Zoom +/− | Shown automatically on desktop (mouse) only. |

Recently viewed map tiles are cached by the service worker, so areas you've opened still render when you lose signal on a trek.

### Location accuracy & filtering (`client/src/lib/geo.js → shouldRecord`)
GPS is read with `enableHighAccuracy: true, maximumAge: 0`. Each fix is first **smoothed** (accuracy-weighted average of the last 3 good fixes, after impossible jumps are thrown out) and then must pass all checks before it's stored:

| Check | Rule | Why |
|---|---|---|
| Accuracy | reject if worse than **±25 m** | drops Wi-Fi/cell guesses and cold-start GPS |
| Freshness | `maximumAge: 0`; bad device timestamps fall back to receipt time | no cached positions |
| Minimum movement | must be ≥ **max(5 m, 60% of accuracy)** from the **last stored point** | ignores standing still, small adjustments, GPS jitter |
| Stationary hint | if the device reports speed < 0.3 m/s and the move is within the error radius → reject | extra jitter guard |
| Jump guard | reject if implied speed > 250 km/h | removes GPS spikes |

In a simulated test (2 min standing still, 390 m walk, 2 min standing, with ±3–4 m GPS noise and one 500 m spike), recording every raw fix gave 58 km; the filtered track gave **399 m from 65 points**.

Comparing against the last *stored* point (not the last fix) is the key: jitter never accumulates into fake distance, but slow real movement still adds up until it crosses the threshold. Tune the numbers in `RECORDING` if you need denser or sparser tracks.

### Reliability
- **Crash/close-safe:** the in-progress trail lives in `localStorage` (not `sessionStorage`), so it survives closing the app. Home shows *Resume tracking*.
- **Offline-safe saving:** finished trails are queued locally first, then uploaded. If there's no signal, they upload automatically when you're back online. Uploads are idempotent (`clientId`), so retries never create duplicates.
- **Screen wake lock** keeps the screen on while tracking.
- **Works offline after login** — the cached session lets you record a trail with no connection.

> **Limitation:** like every web app (PWA or TWA), the browser pauses GPS when the app is in the background or the screen is off. Keep the tracking screen open — the wake lock handles the screen. True background tracking requires a native Android service.

### API

| Method | Path | Body / notes |
|---|---|---|
| POST | `/api/auth/signup` | `{ email, password }` → `{ token, user }` |
| POST | `/api/auth/login` | `{ email, password }` → `{ token, user }` |
| GET | `/api/auth/me` | current user |
| GET | `/api/trails` | list (no points), newest first; `?limit=&before=` |
| GET | `/api/trails/:id` | full trail incl. points |
| POST | `/api/trails` | `{ clientId, name, startedAt, endedAt, points:[{lat,lng,alt,acc,t}] }` |
| PATCH | `/api/trails/:id` | `{ name }` |
| DELETE | `/api/trails/:id` | — |

All `/api/trails` routes need `Authorization: Bearer <token>`. The server validates points and computes distance, duration, moving time, elevation gain, bounding box and a simplified preview line.

---

## 3. Deploy (one domain for PWA + API)

The simplest setup for the TWA is serving the built client from the Express server:

```bash
cd client && npm run build          # → client/dist
cd ../server
# in .env:  SERVE_CLIENT=true   NODE_ENV=production   CLIENT_ORIGIN=https://your-domain.com
npm start
```

Put it behind HTTPS (Render, Railway, Fly.io, a VPS with Caddy/Nginx, etc.).
Alternatively host `client/dist` on Netlify/Vercel and set `VITE_API_URL=https://api.your-domain.com` before building (add the client origin to the server's `CLIENT_ORIGIN`).

Verify the PWA in Chrome DevTools → *Lighthouse* / *Application → Manifest*.

---

## 4. Android app with Bubblewrap (TWA)

**Requirements:** a deployed HTTPS URL, Node 18+, JDK 17. Bubblewrap can download the JDK and Android SDK for you on first run.

```bash
npm i -g @bubblewrap/cli
cd twa

# Option A — generate from your live manifest (recommended)
bubblewrap init --manifest https://your-domain.com/manifest.webmanifest

# Option B — use the provided twa-manifest.json
#   edit host / packageId / URLs, then:
bubblewrap update

bubblewrap build          # → app-release-signed.apk + app-release-bundle.aab
```

When `init` asks, enable **location delegation** (already on in the provided `twa-manifest.json`) so Android's location permission is used inside the app.

**Link the app to your site (removes the browser URL bar):**

```bash
bubblewrap fingerprint list            # or: keytool -list -v -keystore android.keystore
```

Copy the SHA-256 fingerprint into `client/public/.well-known/assetlinks.json` (and set the same `package_name`), rebuild and redeploy the client, then check `https://your-domain.com/.well-known/assetlinks.json` loads.
If you publish via Google Play with Play App Signing, also add the **Play signing key** fingerprint (Play Console → *Setup → App signing*).

Install on a device: `bubblewrap install` (USB debugging on), or upload the `.aab` to the Play Console.

---

## Project structure

```
server/src
  index.js               Express app, CORS, static client hosting
  config/db.js           Mongo connection
  models/User.js, Trail.js
  middleware/auth.js     JWT sign/verify
  routes/auth.js         signup / login / me
  routes/trails.js       trails CRUD
  utils/geo.js           validation, distance, elevation, simplification

client/src
  pages/                 AuthPage, Home, Tracking, TrailDetail
  components/TrailMap.jsx  MapLibre map: follow/compass modes, user dot, accuracy, route
  hooks/                 useGeolocation, useHeading (compass), useWakeLock, useElementHeight
  lib/geo.js             filtering rules, distance, formatting
  lib/trailStore.js      localStorage for active + pending trails
  lib/sync.js            upload queue
  lib/orientation.js     iOS compass permission
```
