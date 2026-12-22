import { featured, titleOf } from './geo.mjs';

// Each projection supplies visible path runs and point coordinates in CSS
// pixels. Rendering and picking share the same paths in both projections.
export function annotate(ctx, state, { w, h, zoom, copies, project }, hits) {
  const { mode, items, route, vertices, active, cursor } = state;
  const occupied = new Set();
  function feature(f, highlight) {
    const point = f.kind === 'points',
      ring = f.kind === 'rings';
    const prominent = featured.includes(titleOf(f)) || f.type === 'Trench';
    for (const part of f.parts)
      copies(part, (coords, clipped = false) => {
        const closed = ring && !clipped;
        let [x, y] = coords[0];
        const xs = coords.map((p) => p[0]),
          ys = coords.map((p) => p[1]);
        if (Math.max(...ys) < -10 || Math.min(...ys) > h + 10) return;
        const tiny =
          point || Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) < 6;
        if (tiny && !highlight && zoom < 4) {
          const cell = Math.floor(x / 24) + ',' + Math.floor(y / 24);
          if (!prominent && (occupied.has(cell) || zoom < 1.5)) return;
          occupied.add(cell);
        }
        const path = new Path2D();
        if (tiny) path.arc(x, y, highlight ? 6 : prominent ? 4 : 2.8, 0, Math.PI * 2);
        else {
          coords.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
          if (closed) path.closePath();
        }
        const color = highlight ? '#ffbf73' : prominent ? '#ffe3a0' : '#b0f7f5';
        ctx.strokeStyle = highlight ? '#4d2b1a' : tiny ? '#092336' : '#03172d66';
        ctx.lineWidth = highlight ? 5 : 2.8;
        ctx.stroke(path);
        ctx.lineWidth = highlight ? 2.6 : prominent ? 1.8 : 1;
        ctx.strokeStyle = color;
        if (tiny || closed) {
          ctx.fillStyle = tiny ? color : highlight ? '#ffb14a45' : '#b3f6fa12';
          ctx.fill(path);
        }
        if (!tiny) ctx.stroke(path);
        if (!highlight) hits.push({ path, id: f.id, filled: tiny || closed, tiny });
      });
  }
  if (mode === 'explore') {
    for (const f of items) feature(f, false);
    if (active) feature(active, true);
  }
  if (route.length > 1)
    copies(
      route.map((p) => [p.lon, p.lat]),
      (coords) => {
        const path = new Path2D();
        coords.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#061b36c9';
        ctx.stroke(path);
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#ffce87';
        ctx.setLineDash(mode === 'explore' ? [5, 4] : []);
        ctx.stroke(path);
        ctx.setLineDash([]);
      },
    );
  if (state.selection) {
    const [from, to] = state.selection;
    copies(
      route.slice(from, to + 1).map((p) => [p.lon, p.lat]),
      (coords) => {
        const path = new Path2D();
        coords.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
        ctx.strokeStyle = '#062030';
        ctx.lineWidth = 7;
        ctx.stroke(path);
        ctx.strokeStyle = '#68ffed';
        ctx.lineWidth = 4;
        ctx.stroke(path);
      },
    );
    for (const i of state.selection) {
      const xy = project(route[i]);
      if (!xy) continue;
      ctx.beginPath();
      ctx.arc(...xy, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#68ffed';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#062030';
      ctx.stroke();
    }
  }
  const markers = mode === 'profile' ? vertices : route.length ? [route[0], route.at(-1)] : [];
  ctx.font = 'bold 11px system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  markers.forEach((p, i) => {
    const xy = project(p);
    if (!xy) return;
    const [x, y] = xy;
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, 2 * Math.PI);
    ctx.fillStyle = '#ffd098';
    ctx.fill();
    ctx.strokeStyle = '#3f322a';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#09202e';
    ctx.fillText(String.fromCharCode(65 + i), x, y);
  });
  if (cursor) {
    const xy = project(cursor);
    if (!xy) return;
    const [x, y] = xy;
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, 2 * Math.PI);
    ctx.fillStyle = 'white';
    ctx.fill();
    ctx.strokeStyle = '#f58337';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}
export function hitTest(ctx, hits, { x, y }) {
  ctx.save();
  ctx.resetTransform();
  let inside = '';
  for (let i = hits.length - 1; i >= 0; i--) {
    const { path, id, filled, tiny } = hits[i];
    ctx.lineWidth = tiny ? 13 : 10;
    if (ctx.isPointInStroke(path, x, y)) {
      inside = id;
      break;
    }
    if (!inside && filled && ctx.isPointInPath(path, x, y)) inside = id;
  }
  ctx.restore();
  return inside;
}
