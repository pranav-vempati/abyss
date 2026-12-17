import { Matrix4, Vector3 } from 'three';
import { direction, radius } from './math.mjs';
import { annotate, hitTest } from '../annotations.mjs';
import { labels } from '../geography.mjs';
import { near } from '../geo.mjs';

// Keep each front-facing run separate. In particular a partially visible
// polygon must never acquire a fictitious closing edge across the globe.
export function visibleRuns(part, project, callback) {
  let run = [],
    clipped = false,
    previous,
    last;
  const flush = () => {
    if (run.length) callback(run, clipped);
    run = [];
  };
  function add(lon, lat) {
    const xy = project({ lon, lat });
    if (!xy) clipped = true;
    if (previous && !!last !== !!xy) {
      // Refine the limb crossing in geographic space, including date-line arcs.
      let a = previous,
        b = { lon, lat },
        edge = xy || last;
      for (let i = 0; i < 9; i++) {
        const mid = { lon: (a.lon + b.lon) / 2, lat: (a.lat + b.lat) / 2 };
        const p = project(mid);
        if (p) edge = p;
        if (!!p === !!last) a = mid;
        else b = mid;
      }
      run.push(edge);
      if (!xy) flush();
    }
    if (xy) run.push(xy);
    previous = { lon, lat };
    last = xy;
  }
  for (const [lon, lat] of part) {
    if (!previous) {
      add(lon, lat);
      continue;
    }
    const p = previous,
      dx = near(lon, p.lon) - p.lon,
      dy = lat - p.lat;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 2));
    for (let i = 1; i <= steps; i++) add(p.lon + (dx * i) / steps, p.lat + (dy * i) / steps);
  }
  flush();
}

export function projector(camera, w, h, height, factor) {
  const m = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const v = new Vector3();
  return (point) => {
    direction(point.lat, point.lon, v);
    const r = factor ? 1 + (height(point) * factor) / radius : 1;
    if (v.dot(camera.position) < r) return null;
    v.multiplyScalar(r).applyMatrix4(m);
    if (v.z < -1 || v.z > 1) return null;
    return [((1 + v.x) * w) / 2, ((1 - v.y) * h) / 2];
  };
}

function drawGrid(ctx, copies, center, zoom) {
  const step = [30, 20, 10, 5, 2, 1, 0.5, 0.25][Math.min(7, Math.floor(zoom))];
  // Limit high-zoom grids to the neighborhood in view, except at a pole.
  const span = Math.min(180, 250 / 2 ** zoom);
  const south = Math.max(-90, center.lat - span),
    north = Math.min(90, center.lat + span);
  const range = Math.min(180, span / Math.cos((Math.max(Math.abs(south), Math.abs(north)) * Math.PI) / 180));
  const start = Math.floor((center.lon - range) / step) * step;
  const end = center.lon + range;
  ctx.beginPath();
  const line = (points) =>
    copies(points, (coords) => {
      coords.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    });
  for (let lon = start; lon <= end; lon += step)
    line([
      [lon, south],
      [lon, north],
    ]);
  for (let lat = Math.ceil(south / step) * step; lat <= north; lat += step) {
    const points = [];
    for (let x = start; x < end; x += Math.min(2, step)) points.push([x, lat]);
    points.push([end, lat]);
    line(points);
  }
  ctx.strokeStyle = '#d6f7ff59';
  ctx.lineWidth = 0.85;
  ctx.stroke();
}

function names(ctx, project, pin, w, h, zoom) {
  const taken = [],
    shown = new Set();
  for (const [lat, lon, name, sea, min] of labels) {
    if (shown.has(name) || (min && zoom + 0.6 < min) || (!sea && !min && zoom > 1.5)) continue;
    const p = project({ lat, lon });
    if (!p) continue;
    const [x, y] = p;
    ctx.font = sea ? 'italic 15px Georgia,serif' : '600 12px system-ui';
    const size = ctx.measureText(name).width + 10;
    if (x < size / 2 + 4 || x > w - size / 2 - 4 || y < 14 || y > h - 14) continue;
    if (pin && Math.abs(x - pin[0]) < size / 2 + 15 && Math.abs(y - pin[1]) < 23) continue;
    if (taken.some(([u, v, b]) => Math.abs(x - u) < (size + b) / 2 && Math.abs(y - v) < 23)) continue;
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#03162294';
    ctx.strokeText(name, x, y);
    ctx.fillStyle = sea ? '#e1f9ff' : '#f3f6ea';
    ctx.fillText(name, x, y);
    taken.push([x, y, size]);
    shown.add(name);
  }
}

function marker(ctx, [x, y]) {
  ctx.beginPath();
  ctx.arc(x, y, 13, 0, 2 * Math.PI);
  ctx.fillStyle = '#ffad5940';
  ctx.fill();
  ctx.strokeStyle = '#ffc18b77';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, 6, 0, 2 * Math.PI);
  ctx.fillStyle = '#ffad59';
  ctx.strokeStyle = '#fff1d7';
  ctx.lineWidth = 2;
  ctx.fill();
  ctx.stroke();
}

export function globeOverlay(canvas) {
  const ctx = canvas.getContext('2d');
  const hits = [];
  function paint(w, h, project, view, style, state, point) {
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const copies = (part, cb) => visibleRuns(part, project, cb);
    const pin = state.mode === 'lookup' && project(point);
    if (style.grid) drawGrid(ctx, copies, view.center, view.zoom);
    if (style.names) names(ctx, project, pin, w, h, view.zoom);
    hits.length = 0;
    if (state.mode !== 'lookup')
      annotate(ctx, state, { w, h, zoom: view.zoom + 0.65, copies, project }, hits);
    if (pin) marker(ctx, pin);
    return pin;
  }
  return { paint, hit: (p) => hitTest(ctx, hits, p) };
}
