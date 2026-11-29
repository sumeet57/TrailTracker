import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { connectDB } from './config/db.js';
import authRoutes from './routes/auth.js';
import trailRoutes from './routes/trails.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 5000;

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is not set. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(
  helmet({
    // The SPA loads map tiles/styles from a third-party CDN; keep CSP off by default.
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);

const allowed = (process.env.CLIENT_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, cb) {
      if (!origin || allowed.includes('*') || allowed.includes(origin)) return cb(null, true);
      return cb(null, false);
    },
  })
);

app.use(express.json({ limit: '10mb' }));
if (process.env.NODE_ENV !== 'test') app.use(morgan(process.env.NODE_ENV === 'production' ? 'tiny' : 'dev'));

app.get('/api/health', (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));
app.use('/api/auth', authRoutes);
app.use('/api/trails', trailRoutes);
app.use('/api', (_req, res) => res.status(404).json({ message: 'Not found' }));

// Optionally serve the built PWA from the same origin (simplest setup for the TWA).
if (process.env.SERVE_CLIENT === 'true') {
  const dist = path.resolve(__dirname, '..', process.env.CLIENT_DIST || '../client/dist');
  if (fs.existsSync(dist)) {
    // Digital Asset Links for the Android TWA
    app.use('/.well-known', express.static(path.join(dist, '.well-known')));
    app.use(
      express.static(dist, {
        index: false,
        setHeaders(res, filePath) {
          // Never cache the service worker or the HTML shell; hashed assets can be cached forever.
          if (/(sw\.js|workbox-.*\.js|index\.html|manifest\.webmanifest)$/.test(filePath)) {
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(dist, 'index.html'));
    });
    console.log(`[web] serving client from ${dist}`);
  } else {
    console.warn(`[web] SERVE_CLIENT=true but ${dist} does not exist. Run "npm run build" in /client.`);
  }
}

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ message: 'Trail is too large to upload' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Invalid JSON body' });
  console.error(err);
  res.status(err.status || 500).json({ message: 'Something went wrong' });
});

connectDB(process.env.MONGODB_URI)
  .then(() => {
    app.listen(PORT, () => console.log(`[api] listening on http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error('[db] connection failed:', err.message);
    process.exit(1);
  });
