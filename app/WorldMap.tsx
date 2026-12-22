'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Globe2,
  Map as MapIcon,
  Earth,
  Grid3X3,
  Minus,
  Plus,
  Type,
  Layers as LayersIcon,
  MapPin,
  Mountain,
  Route,
  Bookmark,
  Link2,
  Download,
  SlidersHorizontal,
} from 'lucide-react';
import { positionForDepth, stops } from '../lib/atlas/depth.mjs';

import { defaults, globeDefaults, mapStyle, readView, styleLayers } from '../lib/atlas/state.mjs';
import { descriptions, section, titleOf, transect } from '../lib/atlas/geo.mjs';
import { examples, routeView } from '../lib/atlas/profile.mjs';
import { palettes, ramp } from '../lib/atlas/terrain.mjs';
import { mapPng } from '../lib/atlas/export.mjs';
import { Finder, sortFeatures, Vertices, type Feature, type Mode } from './Explorer';
import { GlobeControls } from './GlobeControls';
import Profile, { type Point } from './Profile';

type Unit = 'm' | 'ft' | 'mi';
type Layers = typeof defaults;
type MapControls = ReturnType<typeof import('../lib/atlas/map.mjs').mount> & {
  capture?: () => HTMLCanvasElement[];
};
type Projection = 'map' | 'globe';
type Globe = typeof globeDefaults;
type View = {
  mode: Mode;
  point: Point;
  unit: Unit;
  layers: Layers;
  projection: Projection;
  globe: Globe;
  center: Point;
  zoom: number;
  feature: string;
  vertices: Point[];
  range?: [number, number];
};
type Saved = { title: string; view: View };

function DepthLegend({ elevation, palette }: { elevation?: number; palette: string }) {
  const depth = elevation !== undefined && elevation < 0 ? -elevation : null;
  return (
    <div className="depth-legend" role="group" aria-label="Depth in meters">
      <div className="legend-caption">
        <strong>Depth (m)</strong>
        <a
          href="https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO5/TOPO/ETOPO5/"
          target="_blank"
          rel="noreferrer"
        >
          NOAA ETOPO5 · 5′ grid
        </a>
      </div>
      <div className="ramp" style={{ backgroundImage: ramp(palette) }}>
        {stops.map((s) => (
          <span key={s.depth} className="tick" style={{ left: s.position + '%' }}>
            {s.depth.toLocaleString('en-US')}
          </span>
        ))}
        {depth !== null && (
          <span
            className="depth-indicator"
            style={{ left: positionForDepth(depth) + '%' }}
            title={'Selected depth · ' + depth.toLocaleString('en-US') + ' m'}
          />
        )}
      </div>
    </div>
  );
}

type Props = {
  point: Point;
  label: string;
  elevation?: number;
  choose: (a: number, b: number) => void;
  mode: Mode;
  setMode: (mode: Mode) => void;
  unit: Unit;
  setUnit: (u: Unit) => void;
};
const regions = [
  ['North Pacific', 38, 180, 1.55],
  ['South Pacific', -32, -135, 1.45],
  ['Atlantic', 10, -32, 1.3],
  ['Indian', -23, 80, 1.4],
  ['Arctic', 75, 10, 2.5],
  ['Southern', -65, 40, 1.95],
] as const;
const modes = [
  ['lookup', 'Depth', MapPin],
  ['explore', 'Feature Explorer', Mountain],
  ['profile', 'Profile', Route],
] as const;
const storageKey = 'abyss.saved.v3';

export default function WorldMap({ point, label, elevation, choose, mode, setMode, unit, setUnit }: Props) {
  const host = useRef<HTMLDivElement>(null),
    hover = useRef<HTMLSpanElement>(null);
  const controls = useRef<MapControls | null>(null);
  // Cached renderer imports can resolve before React paints a loading state.
  // Depend on the actual instance so a pending camera always gets restored.
  const [renderer, setRenderer] = useState<MapControls | string>('Loading map…');
  const state = typeof renderer === 'string' ? renderer : '';
  const [failed, setFailed] = useState<Layers | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [layers, setLayers] = useState<Layers>(defaults);
  const [projection, setProjection] = useState<Projection>('map');
  const [globe, setGlobe] = useState<Globe>(globeDefaults);
  const [globeError, setGlobeError] = useState(false);
  const [terrainError, setTerrainError] = useState(false);
  const position = useRef<HTMLSpanElement>(null);
  const isGlobe = projection === 'globe';
  const [settings, setSettings] = useState(false);
  const [catalog, setCatalog] = useState<Feature[]>([]);
  const [catalogError, setCatalogError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pinned, pin] = useState('');
  const [preview, show] = useState('');
  const [vertices, updateVertices] = useState<Point[]>([]);
  const [range, setRange] = useState<View['range']>();
  function setVertices(next: Point[] | ((previous: Point[]) => Point[])) {
    setRange(undefined);
    updateVertices(next);
  }
  const [cursor, mark] = useState<Point | null>(null);
  const [saved, setSaved] = useState<Saved[]>([]);
  const [message, notify] = useState('');
  const [restore, setRestore] = useState<Pick<View, 'center' | 'zoom'> | null>(null);
  const [link, setLink] = useState('');
  const active = mode === 'explore' ? catalog.find((f) => f.id === (pinned || preview)) : undefined;
  const cut = useMemo(() => (active ? section(active) : null), [active]);
  const route = useMemo(
    () => transect(mode === 'profile' ? vertices : cut?.points || []),
    [vertices, cut, mode],
  );
  const selection = mode === 'profile' ? range : undefined;
  const overlay = useMemo(
    () => ({ active, items: catalog, mode, route, vertices, cursor, selection }),
    [active, catalog, mode, route, vertices, cursor, selection],
  );
  const display = useMemo(() => ({ ...layers, ...globe }), [layers, globe]);
  const latest = useRef({ point, choose, layers, display, overlay });
  useEffect(() => {
    latest.current = { point, choose, layers, display, overlay };
  }, [point, choose, layers, display, overlay]);

  function openView(view: View) {
    choose(view.point.lat, view.point.lon);
    setProjection(view.projection ?? 'map');
    setGlobe(view.globe ?? globeDefaults);
    setGlobeError(false);
    setTerrainError(false);
    setUnit(view.unit);
    setLayers({ ...defaults, ...view.layers });
    setFailed(null);
    setImageFailed(false);
    setMode(view.mode);
    show('');
    pin(view.feature);
    updateVertices(view.vertices);
    setRange(view.range);
    setRestore(view);
  }

  useEffect(() => {
    try {
      const bookmarks = JSON.parse(localStorage.getItem(storageKey) || '[]');
      if (Array.isArray(bookmarks))
        setSaved(
          bookmarks
            .flatMap((b) => {
              const view = typeof b?.title === 'string' && readView(JSON.stringify(b.view));
              return view ? [{ title: b.title, view }] : [];
            })
            .slice(0, 40),
        );
    } catch {}
    function readHash() {
      const query = new URLSearchParams(location.hash.slice(1)).get('view');
      if (query) {
        const view = readView(query);
        if (view) openView(view);
        else notify('The shared view is invalid.');
      }
    }
    readHash();
    window.addEventListener('hashchange', readHash);
    return () => window.removeEventListener('hashchange', readHash);
  }, []);

  // Only mount one renderer at a time. A detached renderer cannot deliver
  // late tile errors or mutate the new renderer's view.
  useEffect(() => {
    let stopped = false;
    setRenderer(isGlobe ? 'Loading globe…' : 'Loading map…');
    const fallback = () => {
      if (stopped) return;
      const previous = controls.current?.view();
      if (previous) setRestore(previous);
      setGlobeError(true);
      setProjection('map');
    };
    const module = isGlobe ? import('../lib/atlas/globe/index.mjs') : import('../lib/atlas/map.mjs');
    module
      .then((mod) => {
        if (stopped) return;
        const api = mod.mount(
          host.current,
          latest.current.point,
          (lat: number, lon: number, id: string) => {
            const { overlay, choose } = latest.current;
            if (overlay.mode === 'lookup') choose(lat, lon);
            if (overlay.mode === 'explore') {
              show('');
              pin(id);
            }
            if (overlay.mode === 'profile' && overlay.vertices.length < 16)
              setVertices((points) => (points.length < 16 ? [...points, { lat, lon }] : points));
          },
          hover.current,
          () => {
            if (stopped) return;
            setFailed(latest.current.layers);
            setLayers((prev) => ({ ...prev, depth: false, interval: 0 }));
          },
          {
            hover: show,
            unavailable: fallback,
            terrainError: () => {
              if (stopped) return;
              setTerrainError(true);
              setGlobe((prev) => ({ ...prev, terrain: false }));
            },
            resetAngles: () => setGlobe((prev) => ({ ...prev, tilt: 0, bearing: 0 })),
            frame: (center: Point) => {
              if (position.current)
                position.current.textContent =
                  Math.abs(center.lat).toFixed(2) +
                  '° ' +
                  (center.lat < 0 ? 'S' : 'N') +
                  '  ·  ' +
                  Math.abs(center.lon).toFixed(2) +
                  '° ' +
                  (center.lon < 0 ? 'W' : 'E');
            },
            imageryError: () => {
              if (stopped) return;
              setImageFailed(true);
              setLayers((prev) => ({ ...prev, satellite: false }));
            },
          },
        );
        controls.current = api;
        api.layers(latest.current.display);
        api.select(latest.current.point);
        api.overlay(latest.current.overlay);
        setRenderer(api);
      })
      .catch((e) => {
        if (isGlobe) {
          fallback();
          return;
        }
        console.error(e);
        if (!stopped) setRenderer('Map unavailable. Refresh to try again.');
      });
    return () => {
      stopped = true;
      controls.current?.remove();
      controls.current = null;
    };
  }, [isGlobe]);
  useEffect(() => {
    controls.current?.select(point);
  }, [point]);
  useEffect(() => {
    controls.current?.layers(display);
  }, [display]);
  useEffect(() => {
    controls.current?.overlay(overlay);
  }, [overlay]);
  useEffect(() => {
    if (restore && renderer === controls.current) {
      renderer.restore(restore);
      setRestore(null);
    }
  }, [restore, renderer]);
  useEffect(() => {
    if (mode !== 'explore' || catalog.length) return;
    const controller = new AbortController();
    setCatalogError(false);
    fetch('/atlas/catalog.json', { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw Error('No catalog');
        return response.json();
      })
      .then(({ catalog }) => {
        if (!controller.signal.aborted) setCatalog(sortFeatures(catalog));
      })
      .catch(() => {
        if (!controller.signal.aborted) setCatalogError(true);
      });
    return () => controller.abort();
  }, [mode, attempt, catalog.length]);
  useEffect(() => {
    if (message) {
      const t = setTimeout(() => notify(''), 3800);
      return () => clearTimeout(t);
    }
  }, [message]);
  const example =
    mode === 'profile'
      ? examples.find(
          ({ points }) =>
            points.length === vertices.length &&
            points.every((p, i) => p.lon === vertices[i].lon && p.lat === vertices[i].lat),
        )
      : undefined;
  const name =
    mode === 'lookup'
      ? label
      : mode === 'explore'
        ? active
          ? titleOf(active)
          : 'Feature Explorer'
        : (example?.name ?? 'Profile') +
          ' · ' +
          vertices.length +
          ' points' +
          (route.length > 1 ? ' · ' + Math.round(route.at(-1)!.km).toLocaleString('en-US') + ' km' : '');
  function snapshot(): View {
    return {
      mode,
      point,
      unit,
      layers,
      globe,
      projection,
      feature: mode === 'explore' ? pinned : '',
      vertices: mode === 'profile' ? vertices : [],
      range: selection,
      ...(controls.current?.view() ?? { center: point, zoom: 0 }),
    };
  }
  function store(next: Saved[]) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setSaved(next);
      return true;
    } catch {
      notify('Browser storage is unavailable.');
      return false;
    }
  }
  function save() {
    const view = snapshot();
    const list = [
      { title: name, view },
      ...saved.filter((b) => JSON.stringify(b.view) !== JSON.stringify(view)),
    ];
    if (list.length > 40) {
      notify('Remove a saved view first (40 maximum).');
      return;
    }
    if (store(list)) notify('View saved in this browser');
  }
  async function share() {
    const url = new URL(location.pathname, location.origin);
    url.hash = 'view=' + encodeURIComponent(JSON.stringify(snapshot()));
    try {
      await navigator.clipboard.writeText(url.href);
      notify('View link copied');
      setLink('');
    } catch {
      setLink(url.href);
    }
  }
  function changeMode(next: Mode) {
    setMode(next);
    show('');
    if (next !== mode) mark(null);
    if (next === 'lookup') controls.current?.select(point);
  }
  function focusFeature(id: string) {
    const feature = catalog.find((f) => f.id === id);
    if (!feature) return;
    pin(id);
    show('');
    const { center, radius } = section(feature);
    if (isGlobe) {
      controls.current?.region(center, Math.log2(3200 / radius));
      return;
    }
    const latitudeFactor = Math.max(0.12, Math.cos((center.lat * Math.PI) / 180));
    controls.current?.region(center, Math.max(0, Math.log2((6000 * latitudeFactor) / radius)));
  }
  function fitPath(points: Point[]) {
    if (!points.length) return;
    const { center, zoom } = routeView(transect(points), isGlobe);
    if (isGlobe) setGlobe((prev) => ({ ...prev, tilt: 0, bearing: 0 }));
    setRestore({ center, zoom });
  }
  function openProfile(points: Point[]) {
    setVertices(points);
    changeMode('profile');
    fitPath(points);
  }
  function switchProjection(next: Projection) {
    if (next === projection) return;
    const camera = controls.current?.view();
    if (camera) {
      const pinAtWorld = next === 'globe' && camera.zoom < 0.01 && mode === 'lookup';
      setRestore(pinAtWorld ? { center: point, zoom: 0 } : camera);
    }
    setGlobeError(false);
    setProjection(next);
    show('');
  }
  function perspective() {
    const camera = controls.current?.view();
    if (!camera) return;
    // A pinned section or last waypoint takes priority over the camera center.
    const center =
      cut?.center ??
      (mode === 'profile' ? vertices.at(-1) : undefined) ??
      (mode === 'lookup' && camera.zoom < 1 ? point : camera.center);
    setTerrainError(false);
    setGlobe({ ...globe, terrain: true, tilt: 52 });
    controls.current?.region(center, Math.max(camera.zoom, cut ? Math.log2(3400 / cut.radius) : 4.5));
  }
  function patch(values: Partial<Layers>) {
    if (values.satellite !== undefined) setImageFailed(false);
    if (values.depth !== undefined || values.interval !== undefined) setFailed(null);
    setLayers((prev) => ({ ...prev, ...values }));
  }
  return (
    <>
      <header className="toolbar">
        <h1 className="brand">
          <a className="wordmark" href="/" aria-label="Abyss home">
            <span className="mark">
              <span />
              <span />
              <span />
            </span>
            abyss<span className="logo-dot">.</span>
          </a>
          <span className="top-label">Seafloor atlas</span>
        </h1>
        <div className="mode-switch" role="group" aria-label="Map tool">
          {modes.map(([key, text, Icon]) => (
            <button key={key} aria-pressed={mode === key} onClick={() => changeMode(key)}>
              <Icon size={16} />
              {text}
            </button>
          ))}
        </div>
        <div className="actions">
          <select
            aria-label="Jump to ocean"
            value=""
            onChange={(e) => {
              const r = regions.find((v) => v[0] === e.target.value);
              if (r) controls.current?.region({ lat: r[1], lon: r[2] }, r[3]);
            }}
          >
            <option value="" disabled>
              Oceans
            </option>
            {regions.map(([n]) => (
              <option key={n}>{n}</option>
            ))}
          </select>
          <button aria-label="Save" title="Save" disabled={!!state} onClick={save}>
            <Bookmark size={15} />
            <span>Save</span>
          </button>
          <button aria-label="Copy link" title="Copy link" disabled={!!state} onClick={share}>
            <Link2 size={15} />
            <span>Copy link</span>
          </button>
          <button
            aria-label="Map PNG"
            title="Map PNG"
            disabled={!!state}
            onClick={() =>
              mapPng(
                host.current,
                name,
                mapStyle(layers),
                isGlobe ? { ...globe, capture: controls.current?.capture } : null,
              ).catch((e) => notify(e.message))
            }
          >
            <Download size={15} />
            <span>Map PNG</span>
          </button>
        </div>
      </header>
      {message && (
        <div role="status" className="toast">
          {message}
        </div>
      )}
      {link && (
        <div className="link-copy">
          <input aria-label="View link" readOnly onFocus={(e) => e.target.select()} value={link} />
          <button onClick={() => setLink('')}>Close</button>
        </div>
      )}
      <section className={'panel atlas' + (isGlobe ? ' globe' : '')} aria-label="World map">
        <div className="atlas-top">
          <div className="layer-actions" role="group" aria-label="Map layers">
            <div className="projection" role="group" aria-label="Projection">
              <button aria-pressed={!isGlobe} onClick={() => switchProjection('map')}>
                <MapIcon size={15} />
                Map
              </button>
              <button aria-pressed={isGlobe} onClick={() => switchProjection('globe')}>
                <Earth size={15} />
                Globe
              </button>
            </div>
            <label className="map-style">
              <LayersIcon size={16} aria-hidden="true" />
              <select
                aria-label="Map style"
                value={mapStyle(layers)}
                onChange={(e) => patch(styleLayers(e.target.value))}
              >
                {['Bathymetry', 'Hybrid', 'Satellite', 'Outline'].map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
            <button aria-pressed={layers.names} onClick={() => patch({ names: !layers.names })}>
              <Type size={15} />
              Labels
            </button>
            <button aria-pressed={layers.grid} onClick={() => patch({ grid: !layers.grid })}>
              <Grid3X3 size={15} />
              Grid
            </button>
            <button
              aria-expanded={settings}
              aria-label="Terrain settings"
              title="Terrain settings"
              onClick={() => setSettings(!settings)}
            >
              <SlidersHorizontal size={16} />
            </button>
          </div>
          <div className="map-actions">
            <button
              title="Center on pin"
              aria-label="Center on pin"
              onClick={() => {
                changeMode('lookup');
                controls.current?.focus();
              }}
            >
              <Crosshair size={18} />
            </button>
            <button
              title="Show whole world"
              aria-label="Show whole world"
              onClick={() => controls.current?.fit()}
            >
              <Globe2 size={18} />
            </button>
            <button title="Zoom out" aria-label="Zoom out" onClick={() => controls.current?.zoom(-1)}>
              <Minus size={18} />
            </button>
            <button title="Zoom in" aria-label="Zoom in" onClick={() => controls.current?.zoom(1)}>
              <Plus size={18} />
            </button>
          </div>
        </div>
        {globeError && (
          <div className="tile-warning" role="status">
            The 3D globe needs WebGL 2. You can keep exploring in Map.
            <button onClick={() => switchProjection('globe')}>Retry globe</button>
          </div>
        )}
        {settings && (
          <div className="terrain-settings">
            {!layers.depth && <small>Choose Bathymetry or Hybrid for depth colors and shading.</small>}
            <label>
              Palette
              <select
                aria-label="Palette"
                disabled={!layers.depth}
                value={layers.palette}
                onChange={(e) => patch({ depth: true, palette: e.target.value })}
              >
                {Object.keys(palettes).map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
            <label>
              Contours
              <select
                aria-label="Contours"
                disabled={!layers.depth && !layers.satellite}
                value={layers.interval}
                onChange={(e) => patch({ interval: +e.target.value })}
              >
                {[0, 500, 1000, 2000].map((interval) => (
                  <option key={interval} value={interval}>
                    {interval ? interval + ' m' : 'Off'}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Hillshading · {layers.shade}%
              <input
                aria-label="Hillshading"
                disabled={!layers.depth}
                type="range"
                step={10}
                max={150}
                value={layers.shade}
                onChange={(e) => patch({ depth: true, shade: +e.target.value })}
              />
            </label>
            <label>
              Opacity · {layers.opacity}%
              <input
                aria-label="Opacity"
                disabled={!layers.depth}
                type="range"
                step={5}
                value={layers.opacity}
                onChange={(e) => patch({ depth: true, opacity: +e.target.value })}
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={layers.inspect}
                onChange={(e) => patch({ inspect: e.target.checked })}
              />
              Cursor elevation
            </label>
            <button onClick={() => patch(defaults)}>Reset layers</button>
          </div>
        )}
        <div className="map-area">
          {mode === 'profile' && route.length > 1 && (
            <button
              className="jump-profile"
              onClick={() => {
                const target = document.getElementById('profile-chart');
                target?.scrollIntoView({ block: 'center' });
                target?.focus({ preventScroll: true });
              }}
            >
              View profile ↓
            </button>
          )}
          {mode === 'profile' && vertices.length < 2 && (
            <span className="feature-label">
              {vertices.length ? 'Select the next waypoint' : 'Tap to start a profile'}
            </span>
          )}
          <div
            key={projection}
            className="map-host"
            ref={host}
            aria-label={'Interactive world map, selected point ' + label}
          />
          {isGlobe && <span className="camera-position" aria-label="Globe center" ref={position} />}
          {active && <span className="feature-label">{titleOf(active)}</span>}
          {state && <span className="map-loading">{state}</span>}
        </div>
        {isGlobe && (
          <>
            <GlobeControls
              value={globe}
              change={(options) => {
                setTerrainError(false);
                setGlobe(options);
              }}
              perspective={perspective}
            />
            {terrainError && (
              <div className="tile-warning" role="status">
                Height grid unavailable. Showing a smooth globe.
                <button
                  onClick={() => {
                    setTerrainError(false);
                    setGlobe({ ...globe, terrain: true });
                  }}
                >
                  Retry terrain
                </button>
              </div>
            )}
          </>
        )}
        {imageFailed && (
          <div className="tile-warning" role="status">
            Satellite imagery unavailable.{' '}
            <button onClick={() => patch({ satellite: true })}>Retry imagery</button>
          </div>
        )}
        {failed && (
          <div className="tile-warning" role="status">
            Depth layer unavailable.{' '}
            <button onClick={() => patch({ depth: failed.depth, interval: failed.interval })}>
              Retry layer
            </button>
          </div>
        )}
        {layers.depth && !state && (
          <DepthLegend elevation={mode === 'lookup' ? elevation : undefined} palette={layers.palette} />
        )}
        {layers.satellite && (
          <div className="imagery-credit">
            <a
              href="https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/"
              target="_blank"
              rel="noreferrer"
            >
              NASA Earth Observatory
            </a>
            <span>
              Blue Marble · August 2004 composite
              {layers.depth ? ' · Land only' : ' · Deep ocean shown in uniform blue'}
            </span>
          </div>
        )}
        <div className={'atlas-bottom' + (layers.inspect ? ' inspect' : '')}>
          <span className="hover" ref={hover} />
          <span>
            <a
              href={isGlobe ? 'https://threejs.org/' : 'https://leafletjs.com/'}
              target="_blank"
              rel="noreferrer"
            >
              {isGlobe ? 'Three.js' : 'Leaflet'}
            </a>{' '}
            ·{' '}
            <a href="https://www.naturalearthdata.com/" target="_blank" rel="noreferrer">
              Natural Earth
            </a>
          </span>
        </div>
        {isGlobe && (
          <details className="globe-help">
            <summary>Globe navigation and terrain</summary>
            <p id="globe-help">
              Drag to rotate. Pinch or use the zoom buttons. With the globe focused, use the wheel, arrow
              keys, + and −, Home to fit, F to center the pin, or Enter to pick the center. Perspective
              tilts into the region you’re exploring. Relief uses the coarse NOAA ETOPO5 grid. Exaggeration
              changes the shape only. Measurements always use the original elevations.
            </p>
          </details>
        )}
      </section>
      {mode !== 'lookup' && (
        <Profile
          end={mode === 'profile' ? String.fromCharCode(64 + vertices.length) : 'B'}
          route={route}
          title={active ? titleOf(active) : (example?.name ?? 'Seafloor profile')}
          mark={mark}
          range={selection}
          onRange={mode === 'profile' ? setRange : undefined}
          openCut={pinned && cut ? () => openProfile(cut.points) : undefined}
          replace={!!vertices.length}
          lookup={(p) => {
            choose(p.lat, p.lon);
            setMode('lookup');
            host.current?.scrollIntoView({ block: 'nearest' });
          }}
          finder={
            mode === 'explore' && (
              <>
                <Finder
                  items={catalog}
                  select={focusFeature}
                  retry={() => setAttempt((n) => n + 1)}
                  error={catalogError}
                />
                <a
                  className="credit"
                  href="https://www.gebco.net/data-products/undersea-feature-names"
                  target="_blank"
                  rel="noreferrer"
                >
                  IHO-IOC GEBCO Gazetteer of Undersea Feature Names, www.gebco.net
                </a>
              </>
            )
          }
        >
          {mode === 'explore' && (
            <>
              <div className="inline-actions">
                <span className="eyebrow">
                  {active ? (pinned ? 'Pinned feature' : 'Hover preview') : 'Feature Explorer'}
                </span>
                {pinned && (
                  <button
                    onClick={() => {
                      pin('');
                      show('');
                    }}
                  >
                    Unpin
                  </button>
                )}
              </div>
              {active ? (
                <>
                  <h2>{titleOf(active)}</h2>
                  <p>{descriptions[active.type]}</p>
                  <p className="muted">
                    {{ points: 'Reference point', paths: 'Mapped line', rings: 'Mapped area' }[active.kind]}{' '}
                    · Approximate A–B cut
                  </p>
                </>
              ) : (
                <p>Search by name or hover over a feature. Select it to pin a cross-section.</p>
              )}
            </>
          )}
          {mode === 'profile' && (
            <Vertices
              key={JSON.stringify(vertices)}
              points={vertices}
              pin={point}
              load={openProfile}
              fit={() => fitPath(vertices)}
              onChange={(next) => {
                setVertices(next);
                if (next.length > vertices.length) {
                  const p = next.at(-1)!;
                  controls.current?.reveal(p);
                }
              }}
            />
          )}
          {mode === 'profile' && vertices.length > 1 && route.length < 2 && (
            <p>Choose distinct points to measure distance.</p>
          )}
          {mode === 'profile' && route.length > 1 && (
            <p className="distance">
              Total distance · {route.at(-1)?.km.toLocaleString('en-US', { maximumFractionDigits: 2 })} km
            </p>
          )}
        </Profile>
      )}
      {saved.length > 0 && (
        <section className="saved">
          <h2>Saved views</h2>
          {saved.map(({ title, view }, i) => (
            <div key={i}>
              <button onClick={() => openView(view)}>
                {title} · {view.projection === 'globe' ? 'Globe · ' : ''}
                {mapStyle(view.layers)}
              </button>
              <button aria-label={'Remove ' + title} onClick={() => store(saved.filter((_, j) => i !== j))}>
                ×
              </button>
            </div>
          ))}
        </section>
      )}
    </>
  );
}
