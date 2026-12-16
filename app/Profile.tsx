import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { samplePath } from '../lib/atlas/geo.mjs';
import { saveBlob } from '../lib/atlas/export.mjs';

export type Point = { lat: number; lon: number };
export type Station = Point & { km: number };
type Reading = Station & { z: number };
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
) {
  const bottom = T + height;
  canvas.width = 3 * W;
  canvas.height = 3 * (bottom + 55);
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
  ctx.fillRect(0, 0, W, bottom + 55);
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
  ctx.fillStyle = '#407376';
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
}: {
  end: string;
  route: Station[];
  title: string;
  mark: (point: Point | null) => void;
}) {
  const [data, setData] = useState<Reading[]>([]);
  const [failure, setFailure] = useState(false);
  const [retry, setRetry] = useState(0);
  const [index, setIndex] = useState(-1);
  const [height, setHeight] = useState(148);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancelled = false;
    setData([]);
    setFailure(false);
    setIndex(-1);
    mark(null);
    if (route.length > 1) {
      const t = setTimeout(
        () =>
          samplePath(route)
            .then((v) => {
              if (!cancelled) setData(v);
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
  useEffect(() => {
    if (canvas.current && data.length) plot(canvas.current, data, index, height, title, end);
  }, [data, index, height, title, end]);
  if (route.length < 2) return null;
  if (failure)
    return (
      <p role="alert">
        ETOPO5 samples unavailable. <button onClick={() => setRetry((v) => v + 1)}>Retry profile</button>
      </p>
    );
  if (!data.length) return <p role="status">Sampling ETOPO5…</p>;
  const total = data.at(-1)!.km;
  function inspect(i: number) {
    setIndex(i);
    mark(data[i] ?? null);
  }
  function inspectAt(e: React.PointerEvent<HTMLCanvasElement>) {
    const bounds = e.currentTarget.getBoundingClientRect();
    const target = (total * (((e.clientX - bounds.left) * W) / bounds.width - L)) / (R - L);
    let best = 0;
    for (let i = 1; i < data.length; i++)
      if (Math.abs(data[i].km - target) < Math.abs(data[best].km - target)) best = i;
    inspect(best);
  }
  const p = data[index];
  return (
    <div className="profile">
      <canvas
        ref={canvas}
        aria-label={title + ' elevation profile'}
        role="img"
        onPointerMove={inspectAt}
        onPointerDown={inspectAt}
        onPointerLeave={() => inspect(-1)}
      />
      <input
        aria-label="Inspect profile"
        type="range"
        aria-valuetext={p ? fmt(p.km) + ' km, elevation ' + fmt(p.z) + ' meters' : 'Select a sample'}
        min={0}
        max={data.length - 1}
        value={Math.max(0, index)}
        onChange={(e) => inspect(+e.target.value)}
        onBlur={() => inspect(-1)}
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
    </div>
  );
}
