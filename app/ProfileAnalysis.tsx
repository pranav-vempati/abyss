import { Download } from 'lucide-react';
import { depthBands, summarize, stationFile } from '../lib/atlas/profile.mjs';
import { saveBlob } from '../lib/atlas/export.mjs';
import type { Reading, Interval } from './Profile';

const fmt = (n: number, places = 1) => n.toLocaleString('en-US', { maximumFractionDigits: places });
const signed = (n: number, places = 1) => (n > 0 ? '+' : '') + fmt(n, places);
const distance = (n: number) => (n < 0.1 && n > 0 ? '<0.1 km' : fmt(n) + ' km');

export function RangeControls({
  data,
  range,
  onRange,
}: {
  data: Reading[];
  range?: Interval;
  onRange: (r?: Interval) => void;
}) {
  const last = data.length - 1;
  const [start, end] = range ?? [0, last];
  const km = data[end].km - data[start].km;
  return (
    <div className="interval">
      {' '}
      <div className="inline-actions">
        <strong>
          {range ? 'Interval' : 'Full path'} · {distance(km)}
        </strong>
        {range && <button onClick={() => onRange()}>Reset interval</button>}
      </div>
      <p className="muted">Drag across the chart or adjust the endpoints.</p>
      {(['Start', 'End'] as const).map((label, i) => {
        const v = i ? end : start;
        return (
          <label className="bound" key={label}>
            {label}
            <input
              type="range"
              aria-label={'Interval ' + label.toLowerCase()}
              min={0}
              max={last}
              value={v}
              aria-valuetext={distance(data[v].km)}
              onChange={(e) => {
                const value = +e.target.value;
                const next: Interval = i
                  ? [start, Math.max(start + 1, value)]
                  : [Math.min(end - 1, value), end];
                onRange(next[0] === 0 && next[1] === last ? undefined : next);
              }}
            />
            <span>{distance(data[v].km)}</span>
          </label>
        );
      })}
    </div>
  );
}

export default function ProfileAnalysis({
  data,
  range,
  inspect,
}: {
  data: Reading[];
  range?: Interval;
  inspect: (i: number) => void;
}) {
  const last = data.length - 1;
  const [start, end] = range ?? [0, last];
  const samples = data.slice(start, end + 1);
  const { low, high, delta, grade, relief, km, mean } = summarize(data, start, end);
  const bands = depthBands(samples);
  const submerged = data[high].z < 0;
  function download(format: 'csv' | 'geojson') {
    const type = format === 'csv' ? 'text/csv;charset=utf-8' : 'application/geo+json';
    saveBlob(
      new Blob([stationFile(samples, format)], { type }),
      'abyss-' + (range ? 'interval' : 'profile') + '.' + format,
    );
  }
  return (
    <section className="panel analysis measure" aria-label="Profile analysis">
      <div>
        <h3>
          {range ? 'Interval' : 'Full path'} · {distance(km)}
        </h3>
        <dl className="metrics">
          <div>
            <dt>{submerged ? 'Mean depth' : 'Mean elevation'}</dt>
            <dd>{fmt(submerged ? -mean : mean, 0)} m</dd>
          </div>
          <div>
            <dt>Relief</dt>
            <dd>{fmt(relief)} m</dd>
          </div>
          <div>
            <dt>Net change</dt>
            <dd>{signed(delta)} m</dd>
          </div>
          <div>
            <dt>Net grade</dt>
            <dd>{signed(grade, 2)}%</dd>
          </div>
        </dl>
        <div className="extremes">
          <button onClick={() => inspect(low)}>Low · {fmt(data[low].z)} m</button>
          <button onClick={() => inspect(high)}>High · {fmt(data[high].z)} m</button>
        </div>
      </div>
      <div className="bands">
        <h3>Distance by depth</h3>
        <div className="distribution" aria-hidden="true">
          {bands.map((b) => (
            <span key={b.label} style={{ background: b.color, width: (b.km / km) * 100 + '%' }} />
          ))}
        </div>
        {bands.map((b) => (
          <div className="band" key={b.label}>
            <i style={{ background: b.color }} />
            {b.label}
            <span>
              {distance(b.km)} · {fmt((b.km / km) * 100)}%
            </span>
          </div>
        ))}
      </div>
      <div>
        <h3>Export {samples.length} samples</h3>
        <p className="muted">
          NOAA ETOPO5 · 5′ grid. Signed elevation in meters and distance from A in kilometers.
        </p>
        <div className="inline-actions export-samples">
          <button onClick={() => download('csv')}>
            <Download size={14} />
            CSV
          </button>
          <button onClick={() => download('geojson')}>
            <Download size={14} />
            GeoJSON
          </button>
        </div>
        <details>
          <summary>How to read the numbers</summary>
          <p className="muted">
            The mean is weighted by distance. Grade uses the change between endpoints. The depth bands
            estimate where the line between samples crosses each boundary. Negative elevations can also
            occur on land.
          </p>
        </details>
      </div>
    </section>
  );
}
