import { ArrowUpRight, ArrowLeftRight, Scan, ClipboardList, MapPin } from 'lucide-react';
import { useState } from 'react';
import { descriptions, featured, titleOf } from '../lib/atlas/geo.mjs';
import { examples, parseWaypoints } from '../lib/atlas/profile.mjs';
import type { Point } from './Profile';
export type Feature = {
  id: string;
  name: string;
  type: keyof typeof descriptions;
  kind: 'points' | 'paths' | 'rings';
  parts: number[][][];
};
export type Mode = 'lookup' | 'explore' | 'profile';

export function Finder({
  items,
  select,
  retry,
  error,
}: {
  items: Feature[];
  select: (id: string) => void;
  retry: () => void;
  error: boolean;
}) {
  const [text, setText] = useState('');
  const [type, setType] = useState('');
  const [limit, setLimit] = useState(40);
  if (error)
    return (
      <p role="alert">
        Feature reference unavailable. <button onClick={retry}>Try again</button>
      </p>
    );
  if (!items.length) return <p role="status">Loading gazetteer…</p>;
  const norm = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const found = items.filter(
    (f) => (!type || f.type === type) && norm(titleOf(f)).includes(norm(text.trim())),
  );
  return (
    <div className="finder">
      <div className="search-row">
        <input
          type="search"
          aria-label="Find a feature"
          placeholder="Find a feature"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setLimit(40);
          }}
        />
        <select
          aria-label="Feature type"
          value={type}
          onChange={(e) => {
            setType(e.target.value);
            setLimit(40);
          }}
        >
          <option value="">All types</option>
          {Object.keys(descriptions)
            .sort()
            .map((t) => (
              <option key={t}>{t}</option>
            ))}
        </select>
      </div>
      <div className="places" aria-label="Named features">
        {found.slice(0, limit).map((f) => (
          <button key={f.id} onClick={() => select(f.id)}>
            {titleOf(f)}
            <ArrowUpRight size={14} aria-hidden="true" />
          </button>
        ))}
        {!found.length && <p>No matching features</p>}
        {found.length > limit && (
          <button onClick={() => setLimit((v) => v + 40)}>Show more ({found.length - limit})</button>
        )}
      </div>
    </div>
  );
}

export function sortFeatures(features: Feature[]) {
  const rank = (f: Feature) => {
    const i = featured.indexOf(titleOf(f));
    return i === -1 ? 100 : i;
  };
  return features.sort((a, b) => rank(a) - rank(b) || titleOf(a).localeCompare(titleOf(b)));
}

export function Vertices({
  points,
  onChange,
  pin,
  load,
  fit,
}: {
  points: Point[];
  pin: Point;
  onChange: (next: Point[]) => void;
  load: (next: Point[]) => void;
  fit: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  function edit() {
    setError('');
    if (draft !== null) {
      setDraft(null);
      return;
    }
    setDraft(
      points.length
        ? ['latitude,longitude', ...points.map((p) => [p.lat, p.lon].join(','))].join('\n') + '\n'
        : '',
    );
  }
  const [error, setError] = useState('');
  return (
    <>
      <h2>Measure a profile</h2>
      {points.length < 2 && <p>Tap the map or add coordinates. Each leg follows a great circle.</p>}
      <form
        className="vertex-form"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const values = new FormData(form);
          const lat = Number(values.get('latitude')),
            lon = Number(values.get('longitude'));
          if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
            setError('Use ±90° latitude and ±180° longitude.');
            return;
          }
          setError('');
          onChange([...points, { lat, lon }]);
          form.reset();
        }}
      >
        <input
          type="number"
          name="latitude"
          aria-label="Waypoint latitude"
          placeholder="Latitude"
          step="any"
          min="-90"
          max="90"
          required
        />
        <input
          type="number"
          name="longitude"
          aria-label="Waypoint longitude"
          placeholder="Longitude"
          step="any"
          min="-180"
          max="180"
          required
        />
        <button disabled={points.length >= 16}>Add</button>
      </form>
      <div className="inline-actions">
        <span>{points.length} / 16 points</span>
        {!points.length ? (
          <button onClick={() => onChange([pin])}>
            <MapPin size={14} />
            Use depth pin
          </button>
        ) : (
          <>
            {points.length > 1 && (
              <button onClick={() => onChange([...points].reverse())}>
                <ArrowLeftRight size={14} />
                Reverse
              </button>
            )}
            <button onClick={() => onChange(points.slice(0, -1))}>Undo</button>
            <button onClick={() => onChange([])}>Clear path</button>
          </>
        )}
      </div>
      <div className="inline-actions route-tools">
        <button aria-expanded={draft !== null} onClick={edit}>
          <ClipboardList size={14} />
          {points.length ? 'Edit coordinates' : 'Paste coordinates'}
        </button>
        {points.length > 1 && (
          <button onClick={fit}>
            <Scan size={14} />
            Fit path
          </button>
        )}
      </div>
      {draft !== null && (
        <form
          className="paste"
          onSubmit={(e) => {
            e.preventDefault();
            try {
              const next = parseWaypoints(draft);
              load(next);
              setDraft(null);
              setError('');
            } catch (err) {
              setError((err as Error).message);
            }
          }}
        >
          <label htmlFor="pairs">
            One latitude, longitude pair per line. For longitude first, include a lon,lat header.
          </label>
          <textarea
            id="pairs"
            aria-label="Waypoint list"
            rows={4}
            placeholder={'39,141\n39,148'}
            spellCheck={false}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setError('');
            }}
          />
          <button>{points.length ? 'Replace path' : 'Load path'}</button>
        </form>
      )}
      {!points.length && draft === null && (
        <div className="routes">
          <h3>Try a cross-section</h3>
          {examples.map((r) => (
            <button key={r.name} onClick={() => load(r.points)}>
              <span>
                <strong>{r.name}</strong>
                <small>{r.description}</small>
              </span>
              <ArrowUpRight size={16} />
            </button>
          ))}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {points.length > 0 && (
        <details>
          <summary>Waypoints</summary>
          {points.map((p, i) => (
            <div className="waypoint" key={i}>
              {String.fromCharCode(65 + i)} · {p.lat.toFixed(4)}°, {p.lon.toFixed(4)}°
              <button onClick={() => onChange(points.filter((_, k) => k !== i))}>Remove</button>
            </div>
          ))}
        </details>
      )}
    </>
  );
}
