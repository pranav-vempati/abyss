'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

import { fallbackAddress } from '../lib/atlas/depth.mjs';
import type { Mode } from './Explorer';
import WorldMap from './WorldMap';

type Reading = {
  elevation: number;
  lat: number;
  lon: number;
  source: string;
  grid: string;
  method: string;
  sourceUrl: string;
};
type Unit = 'm' | 'ft' | 'mi';
const examples = [
  { label: 'North Pacific', lat: 45, lon: -150, elevation: -5146 },
  { label: 'Mid-Atlantic', lat: 25, lon: -45, elevation: -3365 },
  { label: 'Indian Ocean', lat: -15, lon: 80, elevation: -5104 },
];
function preset(lat: number, lon: number): Reading | null {
  const match = examples.find((p) => p.lat === lat && p.lon === lon);
  return match
    ? {
        lat,
        lon,
        elevation: match.elevation,
        source: 'NOAA ETOPO 2022',
        grid: '15 arc-seconds · ~463 m at equator',
        method: 'Nearest grid cell',
        sourceUrl: 'https://oceanwatch.pifsc.noaa.gov/erddap/griddap/ETOPO_2022_v1_15s.html',
      }
    : null;
}
// ETOPO5.DAT, big-endian signed meters. Each 30° block has 360 × 360 samples.
async function coarseGrid(lat: number, lon: number, signal: AbortSignal): Promise<Reading> {
  const { url, offset } = fallbackAddress(lat, lon);
  const res = await fetch(url, { signal });
  if (!res.ok)
    throw new Error(
      'Live depth service unavailable. The optional NOAA ETOPO5 backup may be missing; see the project README.',
    );
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength !== 259200) throw new Error('Incomplete grid.');
  const elevation = new DataView(bytes).getInt16(offset, false);
  return {
    lat,
    lon,
    elevation,
    source: 'NOAA ETOPO5 · coarse backup',
    grid: '5 arc-minutes · ~9.3 km at equator',
    method: 'Nearest grid point',
    sourceUrl: 'https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO5/TOPO/ETOPO5/ETOPO5.txt',
  };
}
const fmt = (n: number, decimals = 0) =>
  n.toLocaleString('en-US', { maximumFractionDigits: decimals, minimumFractionDigits: decimals });
function parseCoordinate(raw: string, axis: 'lat' | 'lon') {
  const m = raw.trim().match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*°?\s*([NSEW])?$/i);
  if (!m) return NaN;
  let value = Number(m[1]);
  const dir = m[2]?.toUpperCase();
  if (dir) {
    if (axis === 'lat' ? !/[NS]/.test(dir) : !/[EW]/.test(dir)) return NaN;
    value = Math.abs(value) * (/[SW]/.test(dir) ? -1 : 1);
  }
  return value;
}
function coordText(lat: number, lon: number) {
  return (
    Math.abs(lat).toFixed(4) +
    '° ' +
    (lat < 0 ? 'S' : 'N') +
    '  ·  ' +
    Math.abs(lon).toFixed(4) +
    '° ' +
    (lon < 0 ? 'W' : 'E')
  );
}
function valueFor(meters: number, unit: Unit) {
  return unit === 'ft' ? meters / 0.3048 : unit === 'mi' ? meters / 1609.344 : meters;
}

export default function Page() {
  const [mode, setMode] = useState<Mode>('lookup');
  const [lat, setLat] = useState('45');
  const [lon, setLon] = useState('-150');
  const [reading, setReading] = useState<Reading | null>(() => preset(45, -150));
  const [point, setPoint] = useState({ lat: 45, lon: -150 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [unit, setUnit] = useState<Unit>('m');
  const [recent, setRecent] = useState<Reading[]>([]);
  const [copied, setCopied] = useState(false);
  const active = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem('abyss.recent') || '[]');
      if (Array.isArray(stored))
        setRecent(
          stored
            .slice(0, 5)
            .filter(
              (r: Reading) =>
                typeof r.elevation === 'number' && typeof r.lat === 'number' && typeof r.lon === 'number',
            ),
        );
    } catch {}
    return () => active.current?.abort();
  }, []);

  const lookup = useCallback(async (a: string, b: string) => {
    active.current?.abort();
    const latitude = parseCoordinate(a, 'lat'),
      longitude = parseCoordinate(b, 'lon');
    if (
      !Number.isFinite(latitude) ||
      Math.abs(latitude) > 90 ||
      !Number.isFinite(longitude) ||
      Math.abs(longitude) > 180
    ) {
      setError('Use latitude −90 to 90 and longitude −180 to 180. The pin shows the previous point.');
      setReading(null);
      setLoading(false);
      return;
    }
    setPoint({ lat: latitude, lon: longitude });
    const controller = new AbortController();
    active.current = controller;
    setLoading(true);
    setError('');
    setCopied(false);
    setReading(null);
    try {
      let data = preset(latitude, longitude);
      if (!data) {
        try {
          const query = new URLSearchParams({ lat: String(latitude), lon: String(longitude) });
          const res = await fetch('/api/depth?' + query, { signal: controller.signal });
          if (!res.ok) throw new Error('Depth service offline');
          const fine = (await res.json()) as Reading;
          if (!Number.isFinite(fine.elevation)) throw new Error('Missing elevation');
          data = fine;
        } catch {
          if (controller.signal.aborted) return;
          data = await coarseGrid(latitude, longitude, controller.signal);
        }
      }
      if (controller.signal.aborted) return;
      const result = data;
      setReading(result);
      setRecent((prev) => {
        const next = [result, ...prev.filter((v) => v.lat !== result.lat || v.lon !== result.lon)].slice(
          0,
          5,
        );
        try {
          localStorage.setItem('abyss.recent', JSON.stringify(next));
        } catch {}
        return next;
      });
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Depth lookup failed.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  const choose = (a: number, b: number) => {
    // A calculated station on the equator can be a tiny nonzero number.
    // Keep it in the same decimal syntax as the manual coordinate fields.
    const coordinate = (v: number) => (v !== 0 && Math.abs(v) < 1e-6 ? v.toFixed(8) : String(v));
    const lat = coordinate(a),
      lon = coordinate(b);
    setLat(lat);
    setLon(lon);
    void lookup(lat, lon);
  };
  const meters = reading ? Math.abs(reading.elevation) : 0;
  const units: Unit[] = ['m', 'ft', 'mi'];
  const readable = reading
    ? reading.elevation < 0
      ? 'Below mean sea level'
      : reading.elevation > 0
        ? 'Above mean sea level · not ocean depth'
        : 'At mean sea level'
    : 'Estimated vertical distance';
  const copy = async () => {
    if (!reading) return;
    const value =
      coordText(reading.lat, reading.lon) +
      '\n' +
      readable +
      ': ' +
      fmt(meters) +
      ' m / ' +
      fmt(valueFor(meters, 'ft')) +
      ' ft / ' +
      fmt(valueFor(meters, 'mi'), 2) +
      ' mi\nSource: ' +
      reading.source;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="shell">
      <main className="workspace">
        <WorldMap
          mode={mode}
          setMode={setMode}
          unit={unit}
          setUnit={setUnit}
          elevation={reading?.elevation}
          point={point}
          choose={choose}
          label={coordText(point.lat, point.lon)}
        />
        <div hidden={mode !== 'lookup'} className="panel lookup-panel">
          <section className="result" aria-label="Depth result">
            <div className="result-top">
              <span className="eyebrow">
                {reading?.elevation !== undefined && reading.elevation >= 0
                  ? 'Elevation'
                  : 'Estimated depth'}
              </span>
              <div className="switch" aria-label="Primary unit">
                {units.map((u) => (
                  <button key={u} type="button" aria-pressed={u === unit} onClick={() => setUnit(u)}>
                    {u}
                  </button>
                ))}
              </div>
            </div>
            <div className="where">
              <i />
              {coordText(point.lat, point.lon)}
            </div>
            <div className="result-main" aria-live="polite" aria-atomic="true">
              {loading ? (
                <div className="empty-state">
                  <div className="spinner" />
                  <span>Retrieving seafloor data…</span>
                </div>
              ) : error ? (
                <div className="empty-state error-state">
                  <span className="error-symbol">!</span>
                  <p>{error}</p>
                  <button className="retry" onClick={() => void lookup(lat, lon)}>
                    Try again
                  </button>
                </div>
              ) : reading ? (
                <>
                  <div className="big-value">
                    <span>{fmt(valueFor(meters, unit), unit === 'mi' ? 2 : 0)}</span>
                    <span className="unit">{unit}</span>
                  </div>
                  <p className="result-status">
                    {readable}
                    {reading.source.includes('coarse') ? ' · coarse estimate' : ''}
                  </p>
                </>
              ) : (
                <div className="empty-state">
                  <div className="placeholder-number">
                    — <span>{unit}</span>
                  </div>
                  <span>Look up a point to reveal its depth.</span>
                </div>
              )}
            </div>
            <div className="conversions">
              {units
                .filter((u) => u !== unit)
                .map((u) => (
                  <div className="conversion" key={u}>
                    <span>{u === 'm' ? 'Meters' : u === 'ft' ? 'Feet' : 'Miles'}</span>
                    <strong>
                      {reading ? fmt(valueFor(meters, u), u === 'mi' ? 2 : 0) : '—'} <small>{u}</small>
                    </strong>
                  </div>
                ))}
            </div>
            <div className="result-footer">
              <div>
                <span className={reading?.source.includes('coarse') ? 'source coarse' : 'source'}>
                  {reading ? reading.source : 'NOAA global relief data'}
                </span>
                <span className="resolution">
                  {reading ? reading.grid : 'ETOPO 2022 · 15 arc-second grid'}
                </span>
              </div>
              {reading && (
                <button className="copy" onClick={copy}>
                  {copied ? 'Copied' : 'Copy result'}
                </button>
              )}
            </div>
          </section>
          <section className="inputs" aria-label="Coordinate lookup">
            <h2>Find a point</h2>
            <p>Tap the map or paste a pair like 45, -150.</p>
            <form
              onPaste={(e) => {
                const pair = e.clipboardData
                  .getData('text')
                  .trim()
                  .split(/[,\t]/)
                  .map((x) => x.trim());
                if (pair.length === 2 && pair.every(Boolean)) {
                  e.preventDefault();
                  setLat(pair[0]);
                  setLon(pair[1]);
                }
              }}
              onSubmit={(e) => {
                e.preventDefault();
                void lookup(lat, lon);
              }}
            >
              <div className="entry">
                <label htmlFor="lat">Latitude</label>
                <div className="field">
                  <input
                    id="lat"
                    inputMode="decimal"
                    value={lat}
                    onChange={(e) => setLat(e.target.value)}
                    placeholder="45.0"
                    required
                  />
                  <span>°</span>
                </div>
                <div className="hint">−90 to 90 · south −</div>
              </div>
              <div className="entry">
                <label htmlFor="lon">Longitude</label>
                <div className="field">
                  <input
                    id="lon"
                    inputMode="decimal"
                    value={lon}
                    onChange={(e) => setLon(e.target.value)}
                    placeholder="-150.0"
                    required
                  />
                  <span>°</span>
                </div>
                <div className="hint">−180 to 180 · west −</div>
              </div>
              <button className="primary" type="submit" disabled={loading}>
                {loading ? 'Retrieving depth…' : 'Look up depth'}
              </button>
            </form>
            <div className="examples">
              <div className="chips">
                {examples.map((ex) => (
                  <button key={ex.label} type="button" onClick={() => choose(ex.lat, ex.lon)}>
                    {ex.label}
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>
      </main>
      {mode === 'lookup' && recent.length > 0 && (
        <section className="recent">
          <div className="recent-heading">
            <h2>Recent lookups</h2>
            <button
              onClick={() => {
                setRecent([]);
                try {
                  localStorage.removeItem('abyss.recent');
                } catch {}
              }}
            >
              Clear
            </button>
          </div>
          <div className="history">
            {recent.map((r) => (
              <button
                key={r.lat + ',' + r.lon}
                className="history-row"
                onClick={() => choose(r.lat, r.lon)}
              >
                <span>{coordText(r.lat, r.lon)}</span>
                <strong>
                  {fmt(Math.abs(r.elevation))} m{' '}
                  <small>{r.elevation < 0 ? 'below' : r.elevation > 0 ? 'above' : 'at'} sea level</small>
                </strong>
              </button>
            ))}
          </div>
        </section>
      )}
      <footer>
        <p>
          Approximate grid values, not a sounding at the exact point. Negative elevations may also occur on
          land below sea level. Not for navigation.
        </p>
        <a
          href={reading?.sourceUrl || 'https://www.ncei.noaa.gov/products/etopo-global-relief-model'}
          target="_blank"
          rel="noreferrer"
        >
          About the dataset
        </a>
      </footer>
    </div>
  );
}
