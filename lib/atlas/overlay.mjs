import { near, featured, titleOf } from './geo.mjs';

// One hit-testable canvas keeps the gazetteer independent of the Leaflet tiles.
export function overlay(map, container, events) {
  const canvas = document.createElement('canvas');
  canvas.className = 'exploration';
  canvas.setAttribute('aria-hidden', 'true');
  container.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  let state = { mode: 'lookup', items: [], route: [], vertices: [] },
    hits = [],
    frame;
  function render() {
    const { mode, items, route, vertices, active, cursor } = state;
    const w = container.clientWidth,
      h = container.clientHeight,
      dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    hits = [];
    if (mode === 'lookup') return;
    const { lng } = map.getCenter(),
      scale = map.options.crs.scale(map.getZoom()) * 2;
    const origin = map.latLngToContainerPoint([0, lng]);
    const px = (lon, lat) => [origin.x + ((lon - lng) * scale) / 360, origin.y - (lat * scale) / 360];
    const project = ({ lat, lon }) => px(near(lon, lng), lat);
    const copies = (part, callback) => {
      let previous = lng,
        min = Infinity,
        max = -Infinity;
      const coords = part.map(([lon, lat]) => {
        previous = near(lon, previous);
        const xy = px(previous, lat);
        min = Math.min(min, xy[0]);
        max = Math.max(max, xy[0]);
        return xy;
      });
      for (const shift of [-scale, 0, scale]) {
        if (max + shift < -12 || min + shift > w + 12) continue;
        callback(coords.map(([x, y]) => [x + shift, y]));
      }
    };
    const occupied = new Set();
    const zoom = map.getZoom();
    function feature(f, highlight) {
      const point = f.kind === 'points',
        ring = f.kind === 'rings';
      const prominent = featured.includes(titleOf(f)) || f.type === 'Trench';
      for (const part of f.parts)
        copies(part, (coords) => {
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
            if (ring) path.closePath();
          }
          const color = highlight ? '#ffbf73' : prominent ? '#ffe3a0' : '#b0f7f5';
          ctx.strokeStyle = highlight ? '#4d2b1a' : tiny ? '#092336' : '#03172d66';
          ctx.lineWidth = highlight ? 5 : 2.8;
          ctx.stroke(path);
          ctx.lineWidth = highlight ? 2.6 : prominent ? 1.8 : 1;
          ctx.strokeStyle = color;
          if (tiny || ring) {
            ctx.fillStyle = tiny ? color : highlight ? '#ffb14a45' : '#b3f6fa12';
            ctx.fill(path);
          }
          if (!tiny) ctx.stroke(path);
          if (!highlight) hits.push({ path, id: f.id, filled: tiny || ring, tiny });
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
    const markers = mode === 'profile' ? vertices : route.length ? [route[0], route.at(-1)] : [];
    ctx.font = 'bold 11px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    markers.forEach((p, i) => {
      const [x, y] = project(p);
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
      const [x, y] = project(cursor);
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, 2 * Math.PI);
      ctx.fillStyle = 'white';
      ctx.fill();
      ctx.strokeStyle = '#f58337';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  function hit({ x, y }) {
    if (state.mode !== 'explore') return '';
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
  function refresh() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(render);
  }
  map.on('move resize zoom', refresh);
  map.on('mousemove', (e) => {
    if (state.mode === 'explore') events.hover(hit(e.containerPoint));
  });
  map.on('mouseout', () => events.hover(''));
  return {
    hit,
    update(next) {
      state = next;
      render();
    },
    remove() {
      cancelAnimationFrame(frame);
      canvas.remove();
    },
  };
}
