import { useEffect, useRef, useState } from 'react';
import ProfileAnalysis, { RangeControls } from './ProfileAnalysis';
import { Download, Route } from 'lucide-react';
import { samplePath } from '../lib/atlas/geo.mjs';
import { saveBlob } from '../lib/atlas/export.mjs';

export type Point = { lat: number; lon: number };
export type Station = Point & { km: number };
export type Interval = [number, number];
export type Reading = Station & { z: number };
const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 });
const W = 400,
  L = 64,
  R = 382,
  T = 39;

function plot(
  canvas: HTMLCanvasElement,
  data: Reading[],
  index: number,
  height: number,
  title: string,
  end: string,
  range?: Interval,
  editable = false,
) {
  const bottom = T + height;
  canvas.width = 3 * W;
  const extra = editable ? 22 : 0;
  canvas.height = 3 * (bottom + 55 + extra);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(3, 3);
  const distances = data.at(-1)!.km;
  const values = data.map((p) => p.z);
  const max = Math.max(...values),
    min = Math.min(...values);
  const step = Math.max(10, 10 ** Math.floor(Math.log10(Math.max(1, max - min) / 2)));
  const low = Math.floor(min / step) * step - step * 0.25,
    high = Math.ceil(max / step) * step + step * 0.25;
  const x = (p: Reading) => L + ((R - L) * p.km) / distances;
  const y = (n: number) => T + ((high - n) / (high - low)) * height;
  const exaggeration = (height * distances * 1000) / ((R - L) * (high - low));
  ctx.fillStyle = '#091d2c';
  ctx.fillRect(0, 0, W, bottom + 55 + extra);
  ctx.fillStyle = '#d5f0f4';
  ctx.font = '600 14px system-ui';
  ctx.fillText(title, 13, 21, 258);
  ctx.textAlign = 'right';
  ctx.font = '12px system-ui';
  ctx.fillStyle = '#b4d5dc';
  ctx.fillText('Vertical ×' + fmt(exaggeration), R, 21, 107);
  const water = ctx.createLinearGradient(0, T, 0, bottom);
  water.addColorStop(0, '#145077');
  water.addColorStop(1, '#102945');
  ctx.fillStyle = water;
  ctx.fillRect(L, T, R - L, height);
  if (high > 0) {
    ctx.fillStyle = '#163545';
    ctx.fillRect(L, T, R - L, Math.min(bottom, y(0)) - T);
  }
  const line = new Path2D();
  data.forEach((p, i) => (i ? line.lineTo(x(p), y(p.z)) : line.moveTo(x(p), y(p.z))));
  const fill = new Path2D(line);
  fill.lineTo(R, bottom);
  fill.lineTo(L, bottom);
  fill.closePath();
  const rock = ctx.createLinearGradient(0, T, 0, bottom);
  rock.addColorStop(0, '#408485');
  rock.addColorStop(1, '#153c48');
  ctx.fillStyle = rock;
  ctx.fill(fill);
  ctx.font = '13px system-ui';
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const v = Math.round(high - ((high - low) * i) / 4);
    ctx.fillStyle = '#aecdd4';
    ctx.fillText(fmt(v), L - 8, y(v) + 4);
    ctx.strokeStyle = '#b4e1f333';
    ctx.beginPath();
    ctx.moveTo(L, y(v));
    ctx.lineTo(R, y(v));
    ctx.stroke();
  }
  if (high > 0 && low < 0) {
    ctx.strokeStyle = '#9febf7';
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(L, y(0));
    ctx.lineTo(R, y(0));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.strokeStyle = '#89f1db';
  ctx.lineWidth = 2;
  ctx.stroke(line);
  ctx.fillStyle = '#c1dce2';
  ctx.textAlign = 'left';
  ctx.fillText('A · 0 km', L, bottom + 19);
  ctx.textAlign = 'right';
  ctx.fillText(end + ' · ' + fmt(distances) + ' km', R, bottom + 19);
  ctx.textAlign = 'center';
  ctx.fillText(fmt(distances / 2), (L + R) / 2, bottom + 19);
  ctx.beginPath();
  ctx.moveTo((L + R) / 2, bottom);
  ctx.lineTo((L + R) / 2, bottom + 5);
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#abcbd7';
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#a0c4cf';
  ctx.font = '12px system-ui';
  ctx.fillText('Elevation (m)  ·  Distance (km)  ·  NOAA ETOPO5', W / 2, bottom + 43);
  if (editable && !range)
    ctx.fillText(data.length + ' samples · ' + fmt(distances) + ' km', W / 2, bottom + 63);
  if (range) {
    ctx.fillStyle = '#95f4e4';
    ctx.fillText(
      'Interval · ' + fmt(data[range[0]].km) + ' to ' + fmt(data[range[1]].km) + ' km from A',
      W / 2,
      bottom + 63,
    );
    const left = x(data[range[0]]),
      right = x(data[range[1]]);
    ctx.fillStyle = '#02142399';
    ctx.fillRect(L, T, left - L, height);
    ctx.fillRect(right, T, R - right, height);
    ctx.fillStyle = '#68ffed';
    for (const edge of [left, right]) ctx.fillRect(edge - 1, T, 2, height);
  }
  const p = data[index];
  if (p) {
    ctx.beginPath();
    ctx.moveTo(x(p), T);
    ctx.lineTo(x(p), bottom);
    ctx.strokeStyle = '#ffcd85';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#ffbc74';
    ctx.beginPath();
    ctx.arc(x(p), y(p.z), 4, 0, 2 * Math.PI);
    ctx.fill();
  }
}

export default function Profile({
  route,
  title,
  mark,
  end,
  range,
  onRange,
  openCut,
  replace,
  children,
  finder,
  lookup,
}: {
  children: React.ReactNode;
  finder: React.ReactNode;
  lookup: (p: Point) => void;
  range?: Interval;
  onRange?: (r?: Interval) => void;
  openCut?: () => void;
  replace: boolean;
  end: string;
  route: Station[];
  title: string;
  mark: (point: Point | null) => void;
}) {
  const [result, setResult] = useState<{ route: Station[]; samples: Reading[] }>();
  // A restored link can select stations beyond the previous path's end.
  const data = result?.route === route ? result.samples : undefined;
  const [failure, setFailure] = useState(false);
  const [retry, setRetry] = useState(0);
  const [index, setIndex] = useState(-1);
  const [height, setHeight] = useState(148);
  useEffect(() => {
    let cancelled = false;
    setResult(undefined);
    setFailure(false);
    setIndex(-1);
    mark(null);
    if (route.length > 1) {
      const t = setTimeout(
        () =>
          samplePath(route)
            .then((v) => {
              if (!cancelled) setResult({ route, samples: v });
            })
            .catch(() => {
              if (!cancelled) setFailure(true);
            }),
        75,
      );
      return () => {
        cancelled = true;
        clearTimeout(t);
        mark(null);
      };
    }
  }, [route, retry, mark]);
  function inspect(i: number) {
    setIndex(i);
    mark(data?.[i] ?? null);
  }
  return (
    <>
      <aside className="panel analysis" aria-label={onRange ? 'Elevation profile' : 'Feature information'}>
        {children}
        {route.length > 1 &&
          (failure ? (
            <p role="alert">
              ETOPO5 samples unavailable.{' '}
              <button onClick={() => setRetry((v) => v + 1)}>Retry profile</button>
            </p>
          ) : !data ? (
            <p role="status">Sampling ETOPO5…</p>
          ) : (
            <div className="profile">
              <Chart {...{ data, index, inspect, height, setHeight, end, title, range, onRange, lookup }} />
              {openCut && (
                <button className="open-cut" onClick={openCut}>
                  <Route size={15} />
                  {replace ? 'Replace profile with this cut' : 'Open in Profile'}
                </button>
              )}
              {onRange && <RangeControls data={data} range={range} onRange={onRange} />}
            </div>
          ))}
        {finder}
      </aside>
      {data && onRange && <ProfileAnalysis data={data} range={range} inspect={inspect} />}
    </>
  );
}

function Chart({
  data,
  index,
  inspect,
  height,
  setHeight,
  end,
  title,
  range,
  onRange,
  lookup,
}: {
  data: Reading[];
  index: number;
  inspect: (index: number) => void;
  height: number;
  setHeight: (n: number) => void;
  end: string;
  title: string;
  range?: Interval;
  onRange?: (r?: Interval) => void;
  lookup: (p: Point) => void;
}) {
  const drag = useRef<{ from: number; id: number } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current) plot(canvas.current, data, index, height, title, end, range, !!onRange);
  }, [data, index, height, title, end, range, onRange]);
  const total = data.at(-1)!.km;
  function sampleAt(e: React.PointerEvent<HTMLCanvasElement>) {
    const bounds = e.currentTarget.getBoundingClientRect();
    const target = (total * (((e.clientX - bounds.left) * W) / bounds.width - L)) / (R - L);
    let best = 0;
    for (let i = 1; i < data.length; i++)
      if (Math.abs(data[i].km - target) < Math.abs(data[best].km - target)) best = i;
    return best;
  }
  function track(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!e.isPrimary) return;
    const i = sampleAt(e);
    inspect(i);
    if (drag.current?.id === e.pointerId && drag.current.from !== i) {
      const from = drag.current.from;
      const a = Math.min(i, from),
        b = Math.max(i, from);
      onRange?.(a === 0 && b === data.length - 1 ? undefined : [a, b]);
    }
  }
  const p = data[index];
  return (
    <>
      <canvas
        ref={canvas}
        aria-label={title + ' elevation profile'}
        role="img"
        onPointerMove={track}
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          if (onRange) {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { from: sampleAt(e), id: e.pointerId };
          }
          inspect(sampleAt(e));
        }}
        onPointerUp={(e) => {
          track(e);
          drag.current = null;
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
        onPointerLeave={(e) => {
          if (!onRange && e.pointerType === 'mouse') inspect(-1);
        }}
      />
      <input
        id="profile-chart"
        aria-label="Inspect profile"
        onFocus={() => {
          if (!p) inspect(0);
        }}
        type="range"
        aria-valuetext={p ? fmt(p.km) + ' km, elevation ' + fmt(p.z) + ' meters' : 'Select a sample'}
        min={0}
        max={data.length - 1}
        value={Math.max(0, index)}
        onChange={(e) => inspect(+e.target.value)}
        onBlur={() => {
          if (!onRange) inspect(-1);
        }}
      />
      <div className="stats" aria-live="off">
        {p
          ? fmt(p.km) + ' km · ' + fmt(p.z) + ' m · ' + p.lat.toFixed(2) + '°, ' + p.lon.toFixed(2) + '°'
          : fmt(total) +
            ' km · ' +
            fmt(Math.min(...data.map((p) => p.z))) +
            ' to ' +
            fmt(Math.max(...data.map((p) => p.z))) +
            ' m'}
      </div>
      <div className="inline-actions">
        <label>
          Vertical scale{' '}
          <select aria-label="Vertical scale" value={height} onChange={(e) => setHeight(+e.target.value)}>
            <option value={105}>Low</option>
            <option value={148}>Auto</option>
            <option value={230}>High</option>
          </select>
        </label>
        <button onClick={() => canvas.current?.toBlob((blob) => saveBlob(blob, 'abyss-profile.png'))}>
          <Download size={14} /> Profile PNG
        </button>
      </div>
      {onRange && (
        <button className="lookup-station" disabled={!p} onClick={() => p && lookup(p)}>
          {p ? 'Look up depth at this sample' : 'Select a sample for point lookup'}
        </button>
      )}
    </>
  );
}
