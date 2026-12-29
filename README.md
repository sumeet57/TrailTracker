# Trail Tracker

**Trail Tracker** is a mobile-first app that records the path you travel on a trek, hike, walk or trip and draws it live on a map, much like Google Maps. When you finish, the whole trail is saved to your account so you can open it later and see where you went, how far, and how long it took.

It ships as:

- a **Progressive Web App (PWA)** that installs from the browser on Android, iPhone and desktop, and
- an **Android app** (a Trusted Web Activity, or TWA) built with Google's **Bubblewrap** tool, which can be published on the Google Play Store.

---

## Table of contents

1. [What the app does](#1-what-the-app-does)
2. [Technology used](#2-technology-used)
3. [System architecture](#3-system-architecture)
4. [User workflow (screen by screen)](#4-user-workflow-screen-by-screen)
5. [How it works inside](#5-how-it-works-inside)
   - 5.1 Getting the location
   - 5.2 Filtering out bad and unnecessary points
   - 5.3 Saving on the phone while tracking
   - 5.4 Saving to the server (and offline handling)
   - 5.5 The map, compass and recenter button
   - 5.6 Login and security
   - 5.7 Offline support and installability (PWA)
   - 5.8 The Android app (TWA)
6. [Database design](#6-database-design)
7. [API reference](#7-api-reference)
8. [Project structure: every file explained](#8-project-structure-every-file-explained)
9. [Running the project locally](#9-running-the-project-locally)
10. [Deploying to production](#10-deploying-to-production)
11. [Building the Android app with Bubblewrap](#11-building-the-android-app-with-bubblewrap)
12. [Known limitations](#12-known-limitations)
13. [Possible future enhancements](#13-possible-future-enhancements)
14. [Glossary](#14-glossary)

---

## 1. What the app does

| Feature | Description |
|---|---|
| **Account** | Sign up and log in with just an email and password. |
| **Start a trail** | One big button on the home screen starts recording. |
| **Live tracking map** | Full-screen map with your position (blue dot), the accuracy circle, a direction cone, and the trail drawn behind you as you move. |
| **Live stats** | Distance travelled, time elapsed and current speed, updated continuously. |
| **Smart recording** | Only accurate, meaningful movement is recorded. Standing still, small adjustments and GPS "jumps" are ignored. |
| **Crash-safe** | Every recorded point is saved on the phone straight away. If the app is closed or the phone restarts the browser, the trail can be resumed. |
| **End and save** | Name the trail and save it. The full path is stored in the database. |
| **Works without signal** | If there is no internet when you finish, the trail is kept on the phone and uploads automatically when you're back online. |
| **Trail history** | The home screen lists every completed trail with a small route thumbnail, date, distance and duration. |
| **Trail detail** | Opens the trail on a map with start (green) and end (red) markers, full stats, and your current location and compass on top, so you can retrace a route. |
| **Google-Maps-style controls** | Drag, pinch to zoom, two-finger rotate, a compass that resets north, and a location button that cycles between *show me*, *follow me* and *rotate with my compass*. |
| **Rename / delete** | Trails can be renamed or deleted from the detail screen. |

Design: simple and minimal. White background, one accent blue, a red for "recording" and destructive actions, system fonts, large touch targets, and support for notched phones (safe areas).

---

## 2. Technology used

| Layer | Technology | Why it was chosen |
|---|---|---|
| Front end | **React 18** + **Vite 5** | Fast, modern, widely supported; Vite gives instant dev reloads and an optimised production build. |
| Routing | **React Router 6** | Page navigation inside the app (login, home, tracking, trail detail). |
| Map | **MapLibre GL JS 4** | Open-source vector map engine (the same technology family as Mapbox). Supports smooth pinch-zoom, rotation and bearing, which is needed for Google-Maps-style compass tracking. |
| Map data | **OpenFreeMap** vector tiles | Free OpenStreetMap-based tiles with **no API key and no usage bill**. The style can be swapped through a setting. |
| PWA | **vite-plugin-pwa** (Workbox) | Generates the web app manifest and service worker: installable app, offline app shell, cached map tiles. |
| Back end | **Node.js** + **Express 4** | Lightweight REST API. |
| Database | **MongoDB** via **Mongoose 8** | Stores users and trails. A trail with all its coordinates fits naturally in one document. |
| Auth | **bcryptjs** + **JSON Web Tokens** | Passwords are hashed; the app proves who the user is with a signed token. |
| Security | **helmet**, **cors**, **express-rate-limit** | Safe HTTP headers, allowed-origins control, brute-force protection on login. |
| Android | **Bubblewrap** (Trusted Web Activity) | Wraps the PWA into a real Android app for the Play Store with no separate native codebase. |

---

## 3. System architecture

```mermaid
flowchart LR
    subgraph Phone["User's phone"]
        GPS["GPS / location sensor"]
        Compass["Compass sensor"]
        subgraph App["Trail Tracker (PWA or Android TWA)"]
            UI["React screens"]
            Filter["Smoothing + filtering"]
            LS[("localStorage<br/>active trail +<br/>upload queue")]
            SW["Service worker<br/>(offline cache)"]
        end
    end

    Tiles["OpenFreeMap<br/>map tiles"]
    API["Node.js + Express API"]
    DB[("MongoDB")]

    GPS --> Filter --> LS
    Filter --> UI
    Compass --> UI
    UI <--> SW
    SW <--> Tiles
    LS -- "on 'End trail'" --> API
    UI <-- "login, list, detail" --> API
    API <--> DB
```

**In plain words:**

1. The phone's GPS sends a new position roughly every second.
2. The app smooths and filters it. Only good, meaningful points are kept.
3. Each kept point is saved **immediately on the phone** (localStorage) and drawn on the map.
4. When the user taps **End trail**, all points are sent to the **server** in one request and stored in **MongoDB**.
5. The map pictures come from **OpenFreeMap** and are cached on the phone by the **service worker**, so areas already viewed still show without signal.

---

## 4. User workflow (screen by screen)

```mermaid
flowchart TD
    A([Open app]) --> B{Logged in?}
    B -- No --> C[Login / Sign up screen]
    C --> D
    B -- Yes --> D[Home screen]
    D -- "Start trail" --> E[Tracking screen]
    D -- "Tap a saved trail" --> H[Trail detail screen]
    D -- "Resume tracking" --> E
    E -- "End trail" --> F[Finish dialog:<br/>name, save, keep recording, discard]
    F -- "Save (online)" --> H
    F -- "Save (offline)" --> G[Home with 'will upload' notice]
    F -- "Discard (tap twice)" --> D
    E -- "Back arrow" --> D
    H -- "Back" --> D
```

### 4.1 Login / Sign up
- The user enters an **email** and **password** (minimum 6 characters). A show/hide eye toggle is included.
- Clear error messages are shown, for example "Incorrect email or password" or "An account with this email already exists".
- After a successful login the user stays logged in for 30 days, including when offline.

### 4.2 Home screen
- **Top bar:** app name and a round avatar showing the user's initial. Tapping it opens the account menu with **Log out**.
- **Main card:**
  - **"Start trail"** if nothing is being recorded, or
  - **"Trail in progress · Resume tracking"** (with a blinking red dot, time since start and distance so far) if a trail was interrupted.
- **Upload notice:** if any finished trails are still waiting to upload, a yellow banner shows how many, with a **Retry** button.
- **Your trails:** list of completed trails, newest first. Each row shows a mini drawing of the route shape, the name, the date, the distance and the duration. Tap to open.
- An empty state ("No trails yet") is shown for new users.

When **Start trail** is tapped, the app:
1. asks for **location permission** (and on iPhone, **compass permission**),
2. starts warming up the GPS,
3. creates a new trail on the phone and opens the tracking screen.

### 4.3 Tracking screen
- **Full-screen map** that follows the user.
- **Top:** back arrow, plus a **status pill** that tells the user what the GPS is doing:
  - "Finding GPS…" (no position yet)
  - "Weak GPS ±40 m" (position too inaccurate to record, so the app waits)
  - "Recording · ±6 m" (recording, with current accuracy)
  - "Location blocked" (permission denied, with instructions)
- **On the map:** blue dot with pulse, light-blue accuracy circle, direction cone (which way the phone is facing), green start marker, and the blue trail line that extends right up to the dot.
- **Bottom panel:** **Distance**, **Time** (stopwatch) and **Speed** (km/h), plus a large **End trail** button.
- The **screen is kept awake** automatically while this screen is open.

**End trail** opens a dialog showing a summary (distance · time · number of points), a **name field** pre-filled with something like "Morning trail · 29 Nov 2026", and buttons:
- **Save trail**: uploads and opens the saved trail.
- **Keep recording**: closes the dialog; recording never stopped.
- **Discard trail**: needs a second tap to confirm, then deletes it permanently.

If fewer than 2 points were recorded, saving is blocked with a friendly message.

### 4.4 Trail detail screen
- The map **zooms to fit the whole trail**, with green (start) and red (end) markers.
- The user's **live position and compass** are shown too, so they can see where they are relative to the old route.
- **Bottom panel:** name, date and time, **Distance**, **Duration**, **Average speed**.
- **More details** expands to show **Moving time**, **Elevation gain**, **Points recorded**, the exact start → end time, and the **Rename** and **Delete** buttons (delete asks for confirmation).

---

## 5. How it works inside

### 5.1 Getting the location
**File:** `client/src/hooks/useGeolocation.js`

- Uses the browser's `navigator.geolocation.watchPosition` with:
  - `enableHighAccuracy: true`: forces real GPS instead of Wi-Fi or cell-tower guesses.
  - `maximumAge: 0`: never accept an old, cached position.
  - `timeout: 20000`: report "still searching" if no fix within 20 s (the watch keeps going).
- Each reading becomes a "fix": latitude, longitude, accuracy (metres), altitude, heading, speed and time.
- **Restart when the app returns to the foreground:** some phones silently freeze location updates after the app has been in the background, so the watch is restarted whenever the app becomes visible again.
- **Clock safety:** some Android phones report GPS timestamps that differ from the phone's clock. If the difference is over 60 seconds, the app uses the time it received the reading instead, so the time maths stays correct.

### 5.2 Filtering out bad and unnecessary points
**Files:** `client/src/lib/geo.js` (`PositionFilter`, `shouldRecord`), `client/src/hooks/useGeolocation.js`, `client/src/hooks/useMotion.js`

Raw GPS "wobbles" by several metres even when you stand still, and one glitch can jump hundreds of metres. Every reading goes through three stages. **The blue dot, the camera, the drawn line and the saved points all use the same filtered position**, so they can never disagree (earlier versions drew the dot from the raw reading and the line from a smoothed one, which made the dot look "away" from the trail).

**Stage 1: Kalman filter (`PositionFilter`)**
- Each reading is weighted by its own reported accuracy (a ±5 m reading counts for much more than a ±20 m one).
- The estimate may only move as fast as a person plausibly can, derived from the phone's reported speed. Standing still means heavy smoothing, so the dot stops wandering; walking means light smoothing, so there is almost no lag.
- A reading that implies more than 250 km/h is discarded as a glitch (if the "jump" repeats 4 times it is treated as real and the filter restarts there). A gap of more than 15 s also restarts the filter.
- The accuracy circle shows the *filtered* accuracy, which is tighter than any single reading.

**Stage 2: Is this point worth saving? (`shouldRecord`)**

| Check | Rule | Purpose |
|---|---|---|
| Accuracy | Reject if the raw reading is worse than **±20 m** | Drops cell/Wi-Fi guesses and cold-start GPS. |
| Precise start | The **first** point needs ±15 m or better **and** 3 settled readings | Prevents a trail that begins with an offset. The status shows "Locking precise start". |
| Minimum movement | Must be at least **6 m**, or 70% of the filtered accuracy if larger, from the **last saved point** | Ignores standing still, small steps, adjusting position, jitter. |
| Phone-is-still | If the accelerometer says the phone is not moving, the threshold becomes **2.5x larger** | Standing still never creates fake movement, even when GPS drifts. |
| Stationary hint | Phone reports speed below 0.3 m/s and the "move" is inside the error circle: reject | Extra jitter guard. |
| Time order / jump guard | Reject if time goes backwards or implied speed is over 250 km/h | Data sanity. |

**Stage 3: Accelerometer (`useMotion.js`)**
The phone's motion sensor measures vibration over the last 1.5 s. Walking, running, cycling or driving all produce clear vibration; a phone held or resting still does not. This is a hardware signal GPS cannot fake. If the sensor is missing or silent it never blocks recording.

The new point is compared with the **last saved point**, not the last reading. Jitter never adds up into fake distance, but slow real movement (a steep climb) still accumulates until it passes the threshold and is saved.

**Test result** (simulated: 2 min standing, 312 m north, 72 m east, 2 min standing, GPS error of 9-12 m, plus a 400 m spike):

| Method | Points | Distance (true 384 m) | Average distance from real path |
|---|---|---|---|
| Raw readings + threshold only | 245 | 2,801 m | 5.0 m (max 17.8 m) |
| **Kalman + threshold** | 55 | 376 m | 1.1 m (max 4.8 m) |
| **Kalman + threshold + accelerometer** | 55 | 363 m | 1.2 m (max 3.0 m) |

All thresholds live in the `RECORDING` object in `geo.js` and can be tuned (denser points for cycling, sparser for car travel).

### 5.3 Saving on the phone while tracking
**File:** `client/src/lib/trailStore.js`

- The trail being recorded is kept in the phone's **localStorage** under the key `tt.activeTrail`. **localStorage** was chosen over sessionStorage because it survives closing the app, the browser being killed, or the phone restarting the app.
- Each accepted point is appended and saved **immediately**, so at most one point is ever at risk.
- Points are stored compactly as `[lat, lng, altitude, accuracy, time]` with coordinates rounded to 6 decimals (about 11 cm). This fits roughly 100,000 points in the browser's ~5 MB storage, which is hundreds of kilometres of trail.
- If the phone's storage is full, the tracking screen shows a warning asking the user to finish the trail.
- Each trail gets a unique ID generated on the phone (`clientId`), used later to prevent duplicate uploads.

### 5.4 Saving to the server (and offline handling)
**Files:** `client/src/pages/Tracking.jsx`, `client/src/pages/Home.jsx`, `client/src/pages/TrailDetail.jsx`, `client/src/lib/sync.js`, `client/src/lib/trailStore.js`, `server/src/routes/trails.js`

**Recording never needs internet.** GPS works offline, so a trail is captured the same whether the phone is online or not. **Saving to the account does need internet.**

```mermaid
flowchart TD
    A[User taps End trail] --> B[Trail copied into the phone's storage first]
    B --> C{Internet?}
    C -- Yes --> D[Upload to server]
    D -- Saved --> E[Removed from phone, trail opens]
    D -- Failed --> F
    C -- No --> F[Kept on the phone]
    F --> G["Home shows 'Not saved yet' with a Save to account button"]
    G -- "User taps Save when online" --> D
```

- **Keep first, upload second:** the trail is written to the phone before any network call, and removed **only after the server confirms** it saved. A failed or rejected upload never deletes it; the reason is shown next to the trail.
- **Clear messages:** when offline, the End dialog says *"You're offline. The trail will be kept on this phone"* and the button reads **Keep on this phone**. Home then lists it under **Not saved yet**.
- **View it before it is saved:** tapping an unsaved trail opens it on the map from the phone's storage, with no internet needed.
- **You decide when to save:** **Save to account** (Home, or on the trail itself) uploads it once there is internet.
- **No duplicates:** the server treats `clientId` as unique per user, so a retry after a flaky connection returns the existing trail.
- **Per account:** each unsaved trail is tagged with the account that recorded it, so someone else logging in on the same phone can never upload it.
- **Server-side calculation:** the server validates every coordinate and calculates the stats itself, so numbers are consistent.

### 5.5 The map, compass and recenter button
**Files:** `client/src/components/TrailMap.jsx`, `client/src/hooks/useHeading.js`, `client/src/lib/orientation.js`

**The map**
- MapLibre renders vector map tiles from OpenFreeMap (style "liberty", which looks similar to Google Maps).
- The trail is drawn as a blue line with a white outline, getting thicker as you zoom in.
- The accuracy circle is a light-blue shape whose radius is the GPS accuracy in metres.
- The map knows how tall the bottom panel is and shifts its centre so your dot is centred in the **visible** part of the screen, not hidden behind the panel.
- If the map style can't load (offline and never cached), the app switches to a plain background so the trail and your position still appear.

**Three camera modes (same as Google Maps)**

| Mode | What happens | Location button looks like |
|---|---|---|
| **Free** | You are exploring; the map doesn't move on its own. | Grey target |
| **Follow** | Map stays centred on you; north stays up. | Blue target with filled centre |
| **Compass** | Map stays centred on you **and rotates** so the direction you're facing is always up. | Blue arrow |

- Tapping the **location button** cycles Free → Follow → Compass → Follow.
- **Dragging** the map switches to Free, as in Google Maps.
- **Twisting** the map with two fingers while in Compass mode switches back to Follow.
- **Pinch-zoom while following** zooms around your position so you never slide off-screen.
- The **compass button** (top right) appears when the map is rotated. Its red needle always points north. Tap it to turn the map back to north-up.
- On a desktop with a mouse, **+ / −** zoom buttons appear automatically. They're hidden on phones, where pinching is natural.

**Reading the direction you face (`useHeading.js`, `TrailMap.jsx`)**
- **Why the old compass was wrong:** it used `360 - alpha`, which is only correct with the phone lying flat. Held upright (how you hold a phone while walking) the phone's tilt angles tangle with it and the heading drifts or flips.
- **Now: full 3D orientation.** The code works out the real direction in 3D. Phone flat: it uses where the **top** of the phone points. Phone upright: where the **back** of the phone faces. In between it blends the two smoothly, like Google Maps. Verified: zero drift while tilting a phone from flat to upright.
- **Sources, best first:** (1) the phone's fused orientation sensor (accelerometer + gyroscope + magnetometer, via `AbsoluteOrientationSensor`, available in the Android app), (2) `deviceorientationabsolute` events, (3) `webkitCompassHeading` on iPhone.
- **While you are travelling, GPS direction wins.** Above about 4 km/h, the direction of travel from GPS is used instead of the compass. It points to *true* north, and stays right even if the phone is in a pocket or bag. Slower or standing still, the compass is used.
- **Smoothing:** a circular filter damps shimmer, follows quick turns, and handles the 359 to 0 degree wrap-around.
- **iPhone permission:** iOS needs a tap to allow compass and motion sensors, requested when you tap **Start trail**, **Resume** or the location button (`orientation.js`).
- **No compass at all?** The GPS direction is used when moving.
- **Calibration:** like Google Maps, compass accuracy depends on the magnetometer. If the cone looks wrong, move the phone in a figure-8 a few times and keep it away from magnets, metal cases and car dashboards.

**Smooth movement:** the blue dot glides between GPS readings (about 0.9 s) instead of jumping, and the camera follows at the same pace.

**The location marker**
- Blue dot with a white border and a soft pulse.
- A blue gradient cone shows the direction you're facing. It rotates with the map, so it stays correct in every mode.

### 5.6 Login and security
**Files:** `server/src/routes/auth.js`, `server/src/middleware/auth.js`, `client/src/context/AuthContext.jsx`, `client/src/api/client.js`

- **Passwords are never stored.** Only a **bcrypt hash** (10 rounds) is saved; even the database owner can't read passwords.
- **Validation:** valid email format; password between 6 and 128 characters; emails are stored in lowercase so "John@X.com" and "john@x.com" are the same account.
- After login or sign-up the server returns a **JWT token** valid for **30 days**. The app stores it and sends it with every request (`Authorization: Bearer …`).
- **Every trail request is scoped to the logged-in user.** A user can never see, change or delete another user's trails, even by guessing an ID.
- **Brute-force protection:** at most 50 login/sign-up attempts per 15 minutes per IP address.
- **Helmet** adds secure HTTP headers; **CORS** only allows the configured front-end domain(s).
- **Offline login:** the user's profile is cached on the phone, so the app opens and can record trails with no internet. It's verified with the server again when back online. If the token has expired, the user is logged out automatically.

### 5.7 Offline support and installability (PWA)
**File:** `client/vite.config.js`

- A **web app manifest** gives the app its name, icons, white theme and portrait orientation, so it can be **installed to the home screen** and opens full-screen like a native app.
- A **service worker** (generated by Workbox):
  - pre-caches the app itself (HTML, JavaScript, CSS, icons), so the app opens **without internet**;
  - caches **map tiles** as they are viewed (up to 3,000 tiles, kept 30 days, refreshed in the background). Areas viewed before a trek still render in the mountains with no signal;
  - updates itself automatically when a new version is deployed.
- Icons are provided in all required sizes, including a **maskable** icon for Android's adaptive icon shapes and an Apple touch icon for iPhone.

### 5.8 The Android app (TWA)
**Files:** `twa/twa-manifest.json`, `client/public/.well-known/assetlinks.json`

- A **Trusted Web Activity** is an Android app that runs the PWA full-screen inside Chrome's engine, with **no browser address bar**. It's a real APK/AAB that can go on the Play Store.
- **Bubblewrap** (Google's official tool) generates and builds the Android project from `twa-manifest.json`.
- **Location delegation** is enabled, so the Android app uses Android's own location permission dialog.
- **Digital Asset Links** (`assetlinks.json`) prove to Android that the website and the app belong to the same owner. Without it the address bar appears at the top.
- **Benefit:** one codebase. Every update deployed to the website updates the Android app instantly, with no Play Store re-submission needed for normal changes.

---

## 6. Database design

### 6.1 `users` collection
**File:** `server/src/models/User.js`

| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | Auto |
| `email` | String | Unique, lowercase, trimmed |
| `passwordHash` | String | bcrypt hash; never sent to the app |
| `createdAt`, `updatedAt` | Date | Auto |

### 6.2 `trails` collection
**File:** `server/src/models/Trail.js`

| Field | Type | Notes |
|---|---|---|
| `_id` | ObjectId | Auto |
| `user` | ObjectId → users | Owner (indexed) |
| `clientId` | String | Unique per user; prevents duplicate uploads |
| `name` | String | Up to 120 characters |
| `startedAt`, `endedAt` | Date | Trail start and end time |
| `distance` | Number | Total metres (sum of distances between consecutive points) |
| `duration` | Number | Seconds from start to end |
| `movingTime` | Number | Seconds actually moving (segments faster than 1.8 km/h, ignoring gaps over 5 min) |
| `elevationGain` | Number / null | Metres climbed, counting only rises of 4 m or more to ignore altitude noise. Null if the device gave no altitude. |
| `pointCount` | Number | Number of coordinates |
| `bbox` | [Number] | Bounding box `[minLng, minLat, maxLng, maxLat]` |
| `preview` | [[lat, lng]] | Simplified route (60 points or fewer, Douglas-Peucker algorithm) for the home-screen thumbnail |
| `points` | Array | Every coordinate: `{ lat, lng, alt, acc, t }` |
| `createdAt`, `updatedAt` | Date | Auto |

**Indexes:** `{ user, clientId }` unique (duplicate protection) and `{ user, startedAt }` (fast "my trails, newest first" list).

**Why `preview` exists:** the home list doesn't download every point of every trail, which could be megabytes. It downloads only the small preview to draw the thumbnail, keeping the home screen fast.

**Size:** one MongoDB document can hold 16 MB, which is about 150,000+ points. The server accepts up to 100,000 points per trail.

---

## 7. API reference

Base URL: `/api`. All trail routes require the header `Authorization: Bearer <token>`.

| Method | Endpoint | Request body | Response |
|---|---|---|---|
| GET | `/health` | — | `{ ok: true, time }` (server check) |
| POST | `/auth/signup` | `{ email, password }` | `201 { token, user }` · `409` email taken · `400` invalid |
| POST | `/auth/login` | `{ email, password }` | `200 { token, user }` · `401` wrong credentials |
| GET | `/auth/me` | — | `{ user }` · `401` if token invalid |
| GET | `/trails` | query: `limit` (1–200, default 50), `before` (date, for paging) | `{ trails: [...] }` without points, newest first |
| GET | `/trails/:id` | — | `{ trail }` including all points · `404` |
| POST | `/trails` | `{ clientId, name, startedAt, endedAt, points: [{lat, lng, alt, acc, t}] }` | `201 { trail }` · `200 { trail, duplicate: true }` if already saved · `400` invalid |
| PATCH | `/trails/:id` | `{ name }` | `{ trail }` |
| DELETE | `/trails/:id` | — | `204` |

Errors always return JSON: `{ "message": "Human-readable explanation" }`.

---

## 8. Project structure: every file explained

```
trail-tracker/
├── README.md
├── .gitignore
├── server/                     ← Node.js + Express + MongoDB API
├── client/                     ← React + Vite PWA
└── twa/                        ← Bubblewrap / Android configuration
```

### 8.1 Root

| File | Purpose |
|---|---|
| `README.md` | This document. |
| `.gitignore` | Keeps `node_modules`, build output, `.env` secrets and the Android signing key out of version control. |

### 8.2 Server (`server/`)

| File | Purpose |
|---|---|
| `package.json` | Server dependencies and scripts: `npm run dev` (auto-restart with nodemon) and `npm start` (production). |
| `.env.example` | Template for settings: port, MongoDB URL, JWT secret and expiry, allowed front-end origins, and whether to serve the built client. Copy to `.env`. |
| `src/index.js` | **Entry point.** Loads settings, sets up security headers (helmet), CORS, JSON body parsing (up to 10 MB for large trails), request logging, the `/api` routes, optional hosting of the built PWA (with correct caching and the `.well-known` folder for the Android app), and a central error handler. Connects to MongoDB, then starts listening. |
| `src/config/db.js` | Connects to MongoDB with Mongoose and logs connection errors and disconnects. |
| `src/models/User.js` | User schema (email, password hash). Strips the password hash from every response. |
| `src/models/Trail.js` | Trail schema (see section 6.2), including the point sub-schema and indexes. |
| `src/middleware/auth.js` | `signToken()` creates a JWT at login; `requireAuth()` checks the token on protected routes and attaches the user ID to the request. |
| `src/routes/auth.js` | Sign-up, login and "who am I" endpoints, with validation, bcrypt hashing and rate limiting. |
| `src/routes/trails.js` | List, get, create, rename and delete trails. Always filters by the logged-in user. Create is idempotent on `clientId` and handles two uploads racing each other. |
| `src/utils/geo.js` | Server-side geography: `haversine` (distance between two coordinates on Earth), `sanitizePoints` (validates, rounds and sorts incoming points), `computeStats` (distance, moving time, elevation gain, bounding box, preview), and the Douglas-Peucker route simplifier. |
| `src/utils/asyncHandler.js` | Small helper that forwards errors from async route handlers to Express's error handler. |

### 8.3 Client (`client/`)

**Configuration and entry**

| File | Purpose |
|---|---|
| `package.json` | Front-end dependencies and scripts: `npm run dev`, `npm run build`, `npm run preview`. |
| `.env.example` | `VITE_API_URL` (API address, empty when same domain) and `VITE_MAP_STYLE` (map style URL). |
| `vite.config.js` | Vite build config: React plugin; **PWA plugin** (manifest, icons, service worker, offline fallback, map tile caching); dev server on port 5173 that forwards `/api` to the local server on port 5000. |
| `index.html` | The single HTML page. Mobile viewport (including notch support), theme colour, icons, and installable-app meta tags. |
| `src/main.jsx` | Starts React. Wraps the app in the router and the login (auth) provider, and loads the map CSS and app CSS. |
| `src/App.jsx` | Defines the screens and routes: `/login`, `/signup`, `/` (home), `/track`, `/trails/:id`. Logged-out users are sent to login; logged-in users can't see the login page. |
| `src/index.css` | All styling: colour palette, buttons, forms, home list, map controls, location marker and pulse, bottom panels, dialogs, desktop adjustments, and reduced-motion support. |

**Screens (`src/pages/`)**

| File | Purpose |
|---|---|
| `AuthPage.jsx` | Login and sign-up screen (one component, two modes). Email and password fields, show/hide password, errors, and a link to switch mode. |
| `Home.jsx` | Home screen: Start / Resume card, upload-waiting banner with Retry, trail list with thumbnails, account menu with logout. Uploads queued trails on open and when back online. |
| `Tracking.jsx` | Live tracking screen. Receives every GPS fix, runs it through smoothing and filtering, saves accepted points to the phone, updates distance, and draws the map. Shows the GPS status pill, live stats, keeps the screen on, and handles the End / Save / Keep recording / Discard dialog, including offline saving. |
| `TrailDetail.jsx` | Saved-trail screen. Loads the full trail, shows it on the map fitted to the route with start/end markers, live position and compass, stats (expandable), and Rename / Delete dialogs. |

**Reusable components (`src/components/`)**

| File | Purpose |
|---|---|
| `TrailMap.jsx` | **The map engine** used by both map screens. Creates the MapLibre map; draws the trail line, accuracy circle, user marker with direction cone, and start/end markers; implements the Free / Follow / Compass camera modes, the location button, the compass button, desktop zoom buttons, gesture handling, bottom-panel-aware centring, and the offline fallback style. |
| `RoutePreview.jsx` | Draws the small route thumbnail on the home list from the server's simplified preview (an SVG with start and end dots), correcting for map projection so shapes aren't stretched. |
| `Sheet.jsx` | The white bottom panel that floats over the map, with a drag-handle bar. It becomes a floating card on wide screens. |
| `Modal.jsx` | Pop-up dialog that slides up from the bottom on phones and appears centred on desktop. Closes on backdrop tap or the Escape key. |
| `Spinner.jsx` | Loading indicator. |
| `Icons.jsx` | All icons as lightweight inline SVGs (locate, follow, navigate arrow, compass needle, plus/minus, back, play, stop, eye, pencil, trash, route logo). No icon library needed. |

**Hooks: reusable behaviour (`src/hooks/`)**

| File | Purpose |
|---|---|
| `useGeolocation.js` | Continuous high-accuracy GPS (see 5.1) passed through the Kalman filter, so the dot, line and saved points share one position. |
| `useHeading.js` | Direction you face in degrees: full 3D orientation maths, sensor API / events / iPhone compass, smoothed (see 5.5). |
| `useMotion.js` | Accelerometer "is the phone really moving?" detector used to reject GPS jitter while standing still (see 5.2). |
| `useOnline.js` | Tells screens whether the phone currently has a network connection. |
| `useWakeLock.js` | Keeps the screen on during tracking and re-acquires it when the app comes back to the foreground. |
| `useElementHeight.js` | Measures the bottom panel's height so the map can keep the user's dot centred in the visible area. |

**Logic and utilities (`src/lib/`)**

| File | Purpose |
|---|---|
| `geo.js` | Distance (haversine), **smoothing and recording filter** (see 5.2), accuracy circle geometry, bounding box, and formatting for distance ("850 m" / "2.35 km"), duration, stopwatch, speed (km/h), dates and default trail names. |
| `trailStore.js` | Phone storage for the trail in progress and for finished-but-unsaved trails, tagged per account (see 5.3 and 5.4). |
| `sync.js` | Uploads this account's unsaved trails. Removes a trail from the phone only after the server confirms; otherwise keeps it and records why. |
| `localTrail.js` | Turns a trail stored only on the phone into the same shape the server returns, so it can be listed and viewed. |
| `orientation.js` | Handles the iPhone-only compass permission request and tells the compass hook when permission is granted. |

**API and login state**

| File | Purpose |
|---|---|
| `src/api/client.js` | Single place for talking to the server: adds the login token, sends and reads JSON, turns network failures into a clear "No connection" message, and signals the app to log out if the token has expired. |
| `src/context/AuthContext.jsx` | Holds the logged-in user for the whole app. Provides `login`, `signup` and `logout`; caches the user for instant and offline start; re-checks the session with the server in the background. |

**Static files (`client/public/`)**

| File | Purpose |
|---|---|
| `favicon.svg` | Browser tab icon. |
| `icons/icon-192.png`, `icons/icon-512.png` | App icons for the manifest and home screen. |
| `icons/maskable-512.png` | Full-bleed icon for Android adaptive icon shapes (circle, squircle, etc.). |
| `icons/apple-touch-icon.png` | iPhone home-screen icon. |
| `.well-known/assetlinks.json` | Digital Asset Links file that connects the website to the Android app (fill in the package name and signing fingerprint before release). |

### 8.4 Android (`twa/`)

| File | Purpose |
|---|---|
| `twa-manifest.json` | Bubblewrap configuration: package ID, app name, domain, colours, icons, start URL, signing key location, version numbers, and location delegation enabled. Replace `your-domain.com` and `com.example.trailtracker` with the real values. |

---

## 9. Running the project locally

**Requirements:** Node.js 18 or newer, and MongoDB (installed locally, or a free MongoDB Atlas cluster).

```bash
# 1. Start the API
cd server
cp .env.example .env        # then edit MONGODB_URI and JWT_SECRET
npm install
npm run dev                 # → http://localhost:5000

# 2. Start the web app (in a second terminal)
cd client
cp .env.example .env
npm install
npm run dev                 # → http://localhost:5173
```

Generate a strong JWT secret:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

**Testing on a real phone:** browsers only allow GPS and compass on **HTTPS** (or `localhost`). To test on a phone during development, expose the dev server through an HTTPS tunnel:

```bash
npx cloudflared tunnel --url http://localhost:5173
# or
ngrok http 5173
```

**Testing on a computer:** Chrome DevTools → ⋮ → *More tools* → *Sensors* lets you fake a GPS location and compass orientation.

### Environment variables

**Server (`server/.env`)**

| Variable | Example | Meaning |
|---|---|---|
| `PORT` | `5000` | Port the API listens on |
| `NODE_ENV` | `production` | `development` or `production` |
| `MONGODB_URI` | `mongodb+srv://…` | Database connection string |
| `JWT_SECRET` | long random string | Secret used to sign login tokens (keep private) |
| `JWT_EXPIRES_IN` | `30d` | How long a login lasts |
| `CLIENT_ORIGIN` | `https://trails.example.com` | Allowed front-end address(es), comma-separated |
| `SERVE_CLIENT` | `true` | Also serve the built web app from this server |
| `CLIENT_DIST` | `../client/dist` | Where the built web app is |

**Client (`client/.env`)**

| Variable | Example | Meaning |
|---|---|---|
| `VITE_API_URL` | *(empty)* or `https://api.example.com` | API address; leave empty if same domain |
| `VITE_MAP_STYLE` | `https://tiles.openfreemap.org/styles/liberty` | Map look (`bright` and `positron` are alternatives) |

---

## 10. Deploying to production

**Recommended: one domain for both app and API** (simplest, and ideal for the Android app):

```bash
cd client
npm install && npm run build          # creates client/dist

cd ../server
npm install
# .env:  NODE_ENV=production  SERVE_CLIENT=true  CLIENT_ORIGIN=https://your-domain.com
npm start
```

Host on any Node.js platform with **HTTPS** (Render, Railway, Fly.io, DigitalOcean, AWS, or a VPS with Nginx/Caddy). Use **MongoDB Atlas** for the database.

**Alternative: separate hosting.** Put `client/dist` on Netlify/Vercel and the server elsewhere. Set `VITE_API_URL` to the API address before building, and add the front-end address to `CLIENT_ORIGIN` on the server.

**Check the PWA:** open the site in Chrome → DevTools → *Lighthouse* (PWA audit) and *Application → Manifest / Service workers*.

---

## 11. Building the Android app with Bubblewrap

**Requirements:** the app deployed on an HTTPS domain, Node.js 18+, and JDK 17. Bubblewrap can download the JDK and Android SDK automatically on first run.

```bash
npm install -g @bubblewrap/cli
cd twa

# Option A (recommended): generate from the live site
bubblewrap init --manifest https://your-domain.com/manifest.webmanifest

# Option B: use the included twa-manifest.json (edit domain + package ID first)
bubblewrap update

# Build
bubblewrap build        # → app-release-signed.apk (install) + app-release-bundle.aab (Play Store)
```

During `init`, answer **yes** to location delegation.

**Remove the address bar (Digital Asset Links):**
1. Get the signing key fingerprint: `bubblewrap fingerprint list` (or `keytool -list -v -keystore android.keystore`).
2. Put it, and the same package name, into `client/public/.well-known/assetlinks.json`.
3. Rebuild and redeploy the web app, then check that `https://your-domain.com/.well-known/assetlinks.json` opens.
4. If publishing with **Play App Signing**, also add the Play signing key's fingerprint (Play Console → *Setup → App signing*).

**Install and test:** connect a phone with USB debugging on and run `bubblewrap install`, or upload the `.aab` to the Google Play Console.

> **Keep `android.keystore` and its passwords safe and backed up.** It's required to publish every future update on the Play Store.

---

## 12. Known limitations

| Limitation | Explanation | Mitigation in this app |
|---|---|---|
| **No background tracking** | All web apps, including PWAs and TWAs, stop receiving GPS when the app is in the background or the screen is off. This is a browser and operating-system rule. | The screen is kept awake automatically while tracking; leaving the screen pauses recording, and **Resume** continues the same trail. True background tracking would need a native Android/iOS location service. |
| **GPS quality depends on the phone and surroundings** | Deep valleys, dense forest, tall buildings and indoors reduce accuracy. | Inaccurate readings are rejected, and the status pill tells the user when GPS is weak. |
| **Elevation can be missing or rough** | Many phones/browsers don't report altitude, and GPS altitude is less accurate than position. | Shown as "—" if unavailable; a 4 m threshold filters noise. |
| **Compass uses magnetic north** | Phone compasses point to magnetic north, which differs from true north by a few degrees depending on where you are (small in most of India, larger elsewhere). | While moving, the GPS direction (true north) is used instead. |
| **Compass on iPhone needs permission** | Apple requires a user tap to grant compass access. | Requested automatically from the Start/Resume/location button taps. |
| **Offline maps only for viewed areas** | Tiles are cached as you view them; there's no "download region" button yet. | View the trek area once before leaving signal. |
| **No satellite view** | Agreed scope: standard map view only. | Map style can be changed via `VITE_MAP_STYLE`. |

---

## 13. Possible future enhancements

- Native background tracking (Capacitor or a native Android service)
- Download an area for offline maps before a trek
- Pause / resume within one trail
- Export trails as **GPX/KML** (for Strava, Garmin, Google Earth)
- Elevation profile chart and per-kilometre splits
- Share a trail via public link
- Photos and notes pinned to points along the trail
- "Follow a saved trail" navigation with off-route alerts
- Password reset by email, and Google sign-in
- Dark mode

---

## 14. Glossary

| Term | Meaning |
|---|---|
| **PWA** (Progressive Web App) | A website that can be installed like an app, works offline and opens full-screen. |
| **TWA** (Trusted Web Activity) | Google's way to publish a PWA as a real Android app on the Play Store. |
| **Bubblewrap** | Google's command-line tool that builds a TWA Android app from a PWA. |
| **Service worker** | A background script in the browser that caches files so the app works offline. |
| **localStorage** | Storage space inside the browser on the phone that keeps data even after the app is closed. |
| **JWT** (JSON Web Token) | A signed "pass" the server gives after login, so the app can prove who the user is. |
| **bcrypt** | A one-way scrambling method for passwords; the original password can't be recovered from it. |
| **Haversine** | The formula for the distance between two GPS coordinates on the curved Earth. |
| **Accuracy (±m)** | The phone's estimate of how far off the GPS position may be; smaller is better. |
| **Bearing / heading** | Direction in degrees: 0° = north, 90° = east, 180° = south, 270° = west. |
| **Douglas-Peucker** | An algorithm that simplifies a line by removing points that barely change its shape (used for thumbnails). |
| **Vector tiles** | Map data sent as shapes rather than images, enabling smooth zoom and rotation. |
| **MapLibre GL** | Open-source library that draws interactive vector maps in the browser. |
| **OpenFreeMap / OpenStreetMap** | Free, community-made world map data and tile hosting. |
| **Digital Asset Links** | A file on the website that proves the Android app and the site share an owner. |
