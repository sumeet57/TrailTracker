import { useCallback, useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import { useHeading } from '../hooks/useHeading.js';
import { orientationGranted, requestOrientationPermission } from '../lib/orientation.js';
import { boundsOf, circlePolygon } from '../lib/geo.js';
import { IconCompassNeedle, IconLocate, IconLocateFollow, IconMinus, IconNavigate, IconPlus } from './Icons.jsx';

const STYLE_URL = import.meta.env.VITE_MAP_STYLE || 'https://tiles.openfreemap.org/styles/liberty';
const EMPTY = { type: 'FeatureCollection', features: [] };
const ACCENT = '#1a73e8';
const FALLBACK_STYLE = {
  version: 8,
  sources: {},
  layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#f1efe9' } }],
};

function makeDot(className) {
  const el = document.createElement('div');
  el.className = className;
  return el;
}

/**
 * Camera modes (same cycle as Google Maps' location button):
 *   free    → user is panning around; camera doesn't move by itself
 *   follow  → camera stays centred on you, north stays where it is
 *   heading → camera centred on you AND rotates with the phone's compass
 */
export default function TrailMap({
  route = [],
  position = null,
  initialMode = 'follow',
  fitRoute = false,
  showEndpoints = false,
  liveEnd = false,
  topInset = 0,
  bottomInset = 0,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const userMarkerRef = useRef(null);
  const startMarkerRef = useRef(null);
  const endMarkerRef = useRef(null);
  const needleRef = useRef(null);
  const firstFixRef = useRef(false);
  const glideRef = useRef({ raf: 0, cur: null });
  const fittedRef = useRef(false);
  const prevModeRef = useRef(initialMode);

  const [loaded, setLoaded] = useState(false);
  const [mode, setModeState] = useState(initialMode);
  const modeRef = useRef(initialMode);
  const setMode = useCallback((m) => {
    modeRef.current = m;
    setModeState(m);
  }, []);
  const [rotated, setRotated] = useState(false);

  // Direction you face: while actually travelling, the GPS course (true north, and
  // right even if the phone is in a pocket); when slow or still, the phone's compass.
  const compass = useHeading(true);
  const [course, setCourse] = useState(null);
  useEffect(() => {
    if (position && position.speed != null && position.speed > 1.2 && position.heading != null) {
      setCourse((prev) => {
        if (prev == null) return position.heading;
        const diff = ((position.heading - prev + 540) % 360) - 180;
        return (prev + diff * 0.5 + 360) % 360;
      });
    } else {
      setCourse(null);
    }
  }, [position]);
  const heading = course ?? compass;

  const posRef = useRef(position);
  posRef.current = position;
  const headingRef = useRef(heading);
  headingRef.current = heading;
  const routeRef = useRef(route);
  routeRef.current = route;

  /* ---------------- camera ---------------- */

  const followCamera = useCallback((opts = {}) => {
    const map = mapRef.current;
    const p = posRef.current;
    const m = modeRef.current;
    if (!map || !p || m === 'free') return;
    const cam = {
      center: [p.lng, p.lat],
      duration: opts.duration ?? 900, // ≈ GPS interval, same as the dot's glide, so they move together
      easing: opts.easing ?? ((t) => t),
      essential: true,
    };
    if (opts.zoom != null) cam.zoom = opts.zoom;
    if (opts.bearing != null) cam.bearing = opts.bearing;
    else if (m === 'heading' && headingRef.current != null) cam.bearing = headingRef.current;
    map.easeTo(cam);
  }, []);

  // Slide the blue dot smoothly between fixes instead of teleporting (like Google Maps).
  const glideTo = useCallback((lng, lat) => {
    const marker = userMarkerRef.current;
    const g = glideRef.current;
    if (!marker) return;
    cancelAnimationFrame(g.raf);
    if (!g.cur) {
      g.cur = [lng, lat];
      marker.setLngLat(g.cur);
      return;
    }
    const from = g.cur;
    const to = [lng, lat];
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 900);
      g.cur = [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k];
      marker.setLngLat(g.cur);
      if (k < 1) g.raf = requestAnimationFrame(step);
    };
    g.raf = requestAnimationFrame(step);
  }, []);

  /* ---------------- map lifecycle ---------------- */

  useEffect(() => {
    glideRef.current.cur = null;
    const p = posRef.current;
    const r0 = routeRef.current[0];
    const start = p || r0;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: STYLE_URL,
      center: start ? [start.lng, start.lat] : [78.9629, 22.5937],
      zoom: start ? 16 : 3.5,
      attributionControl: false,
      maxPitch: 0,
      pitchWithRotate: false,
      touchPitch: false,
      dragRotate: true,
      fadeDuration: 0,
    });
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');

    let usedFallback = false;
    map.on('error', (e) => {
      // Style couldn't be fetched (offline and not cached) → plain background so
      // the trail and your position still render.
      if (!usedFallback && !map.isStyleLoaded()) {
        usedFallback = true;
        console.warn('[map] style failed to load, using fallback', e?.error?.message);
        map.setStyle(FALLBACK_STYLE);
      }
    });

    map.on('load', () => {
      map.addSource('route', { type: 'geojson', data: EMPTY });
      map.addLayer({
        id: 'route-casing',
        type: 'line',
        source: 'route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': '#ffffff',
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 4, 14, 8, 19, 13],
        },
      });
      map.addLayer({
        id: 'route-line',
        type: 'line',
        source: 'route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ACCENT,
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 2.5, 14, 5, 19, 9],
        },
      });
      map.addSource('accuracy', { type: 'geojson', data: EMPTY });
      map.addLayer({
        id: 'accuracy-fill',
        type: 'fill',
        source: 'accuracy',
        paint: { 'fill-color': ACCENT, 'fill-opacity': 0.12 },
      });
      map.addLayer({
        id: 'accuracy-line',
        type: 'line',
        source: 'accuracy',
        paint: { 'line-color': ACCENT, 'line-opacity': 0.3, 'line-width': 1 },
      });
      setLoaded(true);
    });

    // Any manual pan drops out of follow mode; manual rotate drops out of compass mode.
    map.on('dragstart', (e) => {
      if (e.originalEvent && modeRef.current !== 'free') setMode('free');
    });
    map.on('rotatestart', (e) => {
      if (e.originalEvent && modeRef.current === 'heading') setMode('follow');
    });
    map.on('rotate', () => {
      const b = map.getBearing();
      if (needleRef.current) needleRef.current.style.transform = `rotate(${-b}deg)`;
      setRotated(Math.abs(b) > 0.5);
    });

    // User location marker: blue dot + direction cone, rotates with the map.
    const el = makeDot('user-loc');
    el.innerHTML = '<div class="user-loc__cone"></div><div class="user-loc__pulse"></div><div class="user-loc__dot"></div>';
    userMarkerRef.current = new maplibregl.Marker({ element: el, rotationAlignment: 'map', pitchAlignment: 'map' });
    startMarkerRef.current = new maplibregl.Marker({ element: makeDot('endpoint endpoint--start') });
    endMarkerRef.current = new maplibregl.Marker({ element: makeDot('endpoint endpoint--end') });

    mapRef.current = map;
    return () => {
      cancelAnimationFrame(glideRef.current.raf);
      map.remove();
      mapRef.current = null;
      setLoaded(false);
    };
  }, [setMode]);

  /* ---------------- insets (bottom sheet / top bar) ---------------- */

  useEffect(() => {
    mapRef.current?.setPadding({ top: topInset, bottom: bottomInset, left: 0, right: 0 });
  }, [topInset, bottomInset]);

  /* ---------------- live position ---------------- */

  useEffect(() => {
    const map = mapRef.current;
    const marker = userMarkerRef.current;
    if (!map || !marker || !position) return;

    if (!marker.getElement().isConnected) {
      marker.setLngLat([position.lng, position.lat]).addTo(map);
      glideRef.current.cur = [position.lng, position.lat];
    } else {
      glideTo(position.lng, position.lat);
    }
    if (loaded) {
      map.getSource('accuracy')?.setData(
        position.acc ? circlePolygon(position.lng, position.lat, position.acc) : EMPTY
      );
    }

    if (!firstFixRef.current) {
      firstFixRef.current = true;
      if (modeRef.current !== 'free') {
        map.jumpTo({ center: [position.lng, position.lat], zoom: Math.max(map.getZoom(), 16.5) });
      }
      return;
    }
    followCamera();
  }, [position, loaded, followCamera, glideTo]);

  /* ---------------- heading ---------------- */

  useEffect(() => {
    const marker = userMarkerRef.current;
    if (!marker) return;
    const el = marker.getElement();
    if (heading == null) {
      el.classList.remove('has-heading');
    } else {
      el.classList.add('has-heading');
      marker.setRotation(heading);
      if (modeRef.current === 'heading') followCamera({ duration: 250 });
    }
  }, [heading, followCamera]);

  /* ---------------- mode changes ---------------- */

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    // While following, pinch/scroll zoom around the centre so you stay in view.
    const opts = mode === 'free' ? undefined : { around: 'center' };
    map.touchZoomRotate.disable();
    map.touchZoomRotate.enable(opts);
    map.scrollZoom.disable();
    map.scrollZoom.enable(opts);

    const leavingHeading = prevModeRef.current === 'heading' && mode === 'follow';
    prevModeRef.current = mode;
    if (mode !== 'free') {
      followCamera({
        duration: 500,
        easing: (t) => 1 - (1 - t) ** 3,
        zoom: map.getZoom() < 14 ? 16.5 : undefined,
        bearing: leavingHeading ? 0 : undefined,
      });
    }
  }, [mode, followCamera]);

  /* ---------------- route ---------------- */

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    const coords = route.map((p) => [p.lng, p.lat]);
    map.getSource('route')?.setData(
      coords.length > 1
        ? { type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: {} }
        : EMPTY
    );

    if (showEndpoints && route.length) {
      startMarkerRef.current.setLngLat(coords[0]).addTo(map);
      if (!liveEnd && route.length > 1) endMarkerRef.current.setLngLat(coords[coords.length - 1]).addTo(map);
    }

    if (fitRoute && !fittedRef.current && route.length > 1) {
      fittedRef.current = true;
      map.fitBounds(boundsOf(route), { padding: 56, duration: 0, maxZoom: 17 });
    }
  }, [route, loaded, showEndpoints, liveEnd, fitRoute]);

  /* ---------------- controls ---------------- */

  const onLocate = () => {
    const m = modeRef.current;
    if (!posRef.current || m === 'free') {
      setMode('follow'); // snaps to you as soon as there's a fix
    } else if (m === 'follow') {
      requestOrientationPermission(); // iOS needs a user gesture
      // Desktop / devices without a compass: nothing to rotate with.
      if (headingRef.current == null && orientationGranted()) {
        followCamera({ duration: 400 });
        return;
      }
      setMode('heading');
    } else {
      setMode('follow');
    }
  };

  const onCompass = () => {
    if (modeRef.current === 'heading') setMode('follow');
    else mapRef.current?.easeTo({ bearing: 0, duration: 400 });
  };

  const locateLabel =
    mode === 'free' ? 'Show my location' : mode === 'follow' ? 'Rotate map with compass' : 'Stop compass mode';

  return (
    <div className="map-wrap">
      <div ref={containerRef} className="map" />

      <button
        type="button"
        className={`map-fab map-compass ${rotated || mode === 'heading' ? 'is-visible' : ''}`}
        style={{ top: topInset + 12 }}
        onClick={onCompass}
        aria-label="Reset map to north"
      >
        <span ref={needleRef} className="map-compass__needle">
          <IconCompassNeedle />
        </span>
      </button>

      <div className="map-controls" style={{ bottom: bottomInset + 16 }}>
        <div className="map-zoom">
          <button type="button" onClick={() => mapRef.current?.zoomIn()} aria-label="Zoom in"><IconPlus /></button>
          <button type="button" onClick={() => mapRef.current?.zoomOut()} aria-label="Zoom out"><IconMinus /></button>
        </div>
        <button
          type="button"
          className={`map-fab map-locate is-${mode}`}
          onClick={onLocate}
          aria-label={locateLabel}
          title={locateLabel}
        >
          {mode === 'free' ? <IconLocate /> : mode === 'follow' ? <IconLocateFollow /> : <IconNavigate />}
        </button>
      </div>
    </div>
  );
}
