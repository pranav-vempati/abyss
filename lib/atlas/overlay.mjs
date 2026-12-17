import { near } from './geo.mjs';
import { annotate, hitTest } from './annotations.mjs';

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
    const { mode } = state;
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
    annotate(ctx, state, { w, h, zoom: map.getZoom(), copies, project }, hits);
  }
  function hit(point) {
    return state.mode === 'explore' ? hitTest(ctx, hits, point) : '';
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
