import { PerspectiveCamera, Raycaster, Scene, WebGLRenderer, Vector2, Vector3, Sphere } from 'three';
import { sample, wrap } from '../geo.mjs';
import { defaults, globeDefaults } from '../state.mjs';
import { clamp, coordinate, fromTile, pan, setCamera } from './math.mjs';
import { globeTiles } from './tiles.mjs';
import { globeOverlay, projector } from './overlay.mjs';
import { navigation } from './navigation.mjs';

const smooth = new Sphere(new Vector3(), 1);
const maxZoom = 7.5;

// The camera moves, the mesh stays in geographic coordinates. Hit testing
// always uses the objects and camera from the last displayed frame.
export function rayPick(ray, meshes, terrain) {
  if (!meshes.length) return null;
  if (!terrain) {
    const p = ray.ray.intersectSphere(smooth, new Vector3());
    return p && coordinate(p);
  }
  const hit = ray.intersectObjects(meshes, false)[0];
  if (!hit) return null;
  return fromTile(hit.object.userData.tile, hit.uv.x, 1 - hit.uv.y);
}

function sky(canvas, camera, view, style) {
  const ctx = canvas.getContext('2d'),
    w = canvas.width,
    h = canvas.height;
  const background = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.hypot(w, h) / 2);
  background.addColorStop(0, '#0e2b40');
  background.addColorStop(1, '#030e1a');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, w, h);
  if (view.zoom > 2 || style.tilt) return;
  const r = h / 2 / Math.tan((camera.fov * Math.PI) / 360) / Math.sqrt(camera.position.lengthSq() - 1);
  if (!Number.isFinite(r)) return;
  const halo = ctx.createRadialGradient(w / 2, h / 2, r * 0.98, w / 2, h / 2, 1.21 * r);
  halo.addColorStop(0, '#7cdfff91');
  halo.addColorStop(0.15, '#52b7f439');
  halo.addColorStop(0.42, '#3077c117');
  halo.addColorStop(1, '#3077c100');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);
}

export function mount(container, initial, onPick, hover, onTileError, events) {
  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  const canvas = renderer.domElement;
  canvas.className = 'globe-surface';
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-busy', 'true');
  canvas.setAttribute('aria-label', 'Interactive globe');
  canvas.setAttribute('aria-describedby', 'globe-help');
  const background = document.createElement('canvas'),
    marks = document.createElement('canvas');
  background.className = 'globe-sky';
  marks.className = 'globe-marks';
  for (const c of [background, marks]) c.setAttribute('aria-hidden', 'true');
  container.append(background, canvas, marks);
  const scene = new Scene(),
    camera = new PerspectiveCamera(),
    ray = new Raycaster();
  const overlay = globeOverlay(marks);
  const view = { center: initial, zoom: 0 };
  let point = initial,
    style = { ...defaults, ...globeDefaults };
  let state = { mode: 'lookup', items: [], vertices: [], route: [] };
  let width = 0,
    height = 0,
    frame = 0,
    stopped = false,
    inspectId = 0,
    timer,
    hoverFrame;
  let ready = false,
    project = () => null,
    lastSky = '';
  function refresh() {
    if (!stopped && !frame) frame = requestAnimationFrame(render);
  }
  const tiles = globeTiles(scene, refresh, (source) => {
    if (source === 'imagery') events.imageryError();
    else if (source === 'relief') {
      if (style.terrain) events.terrainError();
      else onTileError();
    } else fallback();
  });
  function fallback() {
    if (!stopped) {
      stopped = true;
      events.unavailable();
    }
  }
  canvas.addEventListener('webglcontextlost', fallback);
  function positionCamera(elevation) {
    setCamera(camera, view.center, view.zoom, style, width / height, elevation);
  }
  function render() {
    frame = 0;
    if (stopped || !width || !height) return;
    try {
      const before = tiles.height(view.center);
      positionCamera(before);
      const next = tiles.update(camera, view.zoom);
      // Keep the last composited image until both new root tiles are available.
      // There are no pickable meshes or exportable frames during the swap.
      if (!next.count) {
        ready = false;
        canvas.setAttribute('aria-busy', 'true');
        container.classList.add('refining');
        if (!lastSky) sky(background, camera, view, style);
        return;
      }
      // A more detailed grid can move the target vertically. Recheck the
      // frustum with the updated eye position before declaring the view ready.
      const after = tiles.height(view.center);
      if (after !== before) {
        positionCamera(after);
        refresh();
      }
      const key = [width, height, view.zoom, style.tilt, camera.position.length().toFixed(4)].join('/');
      if (lastSky !== key) {
        sky(background, camera, view, style);
        lastSky = key;
      }
      renderer.render(scene, camera);
      project = projector(camera, width, height, tiles.height, style.terrain ? style.exaggeration : 0);
      const pin = overlay.paint(width, height, project, view, style, state, point);
      ready = next.ready && before === after;
      canvas.dataset.level = String(next.level);
      canvas.dataset.contours = String(style.interval);
      canvas.dataset.terrain = style.terrain ? String(style.exaggeration) : '0';
      canvas.setAttribute('aria-busy', String(!ready));
      container.classList.toggle('refining', !ready);
      events.frame(view.center, view.zoom, pin);
    } catch (err) {
      console.error('Globe render failed', err);
      fallback();
    }
  }
  function resize() {
    width = container.clientWidth;
    height = container.clientHeight;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    for (const c of [background, marks]) {
      c.width = canvas.width;
      c.height = canvas.height;
    }
    lastSky = '';
    refresh();
  }
  function locate({ x, y }) {
    if (x < 0 || y < 0 || x > width || y > height) return null;
    ray.setFromCamera(new Vector2((2 * x) / width - 1, 1 - (2 * y) / height), camera);
    return rayPick(ray, scene.children, style.terrain);
  }
  function pick(p) {
    const result = locate(p);
    if (!result) return;
    onPick(+result.lat.toFixed(5), +result.lon.toFixed(5), overlay.hit(p));
  }
  function leave() {
    clearTimeout(timer);
    cancelAnimationFrame(hoverFrame);
    inspectId++;
    if (hover) hover.textContent = '';
    if (state.mode === 'explore') events.hover('');
  }
  function inspect(p) {
    cancelAnimationFrame(hoverFrame);
    hoverFrame = requestAnimationFrame(() => {
      const q = locate(p);
      if (!q) {
        leave();
        return;
      }
      if (state.mode === 'explore') events.hover(overlay.hit(p));
      const id = ++inspectId;
      const text = q.lat.toFixed(3) + '°, ' + q.lon.toFixed(3) + '°';
      hover.textContent = text;
      clearTimeout(timer);
      if (style.inspect)
        timer = setTimeout(async () => {
          try {
            const z = await sample(q);
            if (id === inspectId)
              hover.textContent = text + ' · ' + z.toLocaleString('en-US') + ' m · ETOPO5';
          } catch {
            if (id === inspectId) hover.textContent = text + ' · grid unavailable';
          }
        }, 75);
    });
  }
  function move(center, zoom = view.zoom) {
    view.center = { lat: clamp(center.lat, -90, 90), lon: wrap(center.lon) };
    view.zoom = clamp(zoom, 0, maxZoom);
    canvas.setAttribute('aria-busy', 'true');
    refresh();
  }
  function visible(p) {
    const xy = project(p);
    return xy && xy[0] >= 10 && xy[0] <= width - 10 && xy[1] >= 10 && xy[1] <= height - 10;
  }
  function focus() {
    move(point);
  }
  function fit() {
    events.resetAngles();
    move({ lat: 0, lon: view.center.lon }, 0);
  }
  function rotate(x, y) {
    const unit = 125 / Math.min(width, height) / 2 ** view.zoom;
    move(
      pan(
        view.center,
        x * unit,
        (y * unit) / Math.max(0.4, Math.cos((style.tilt * Math.PI) / 180)),
        style.bearing,
      ),
    );
  }
  function zoom(delta, anchor) {
    const target = clamp(view.zoom + delta, 0, maxZoom);
    let center = view.center;
    if (anchor && delta > 0) {
      const q = locate(anchor);
      if (q) {
        const t = 1 - 2 ** (view.zoom - target);
        center = {
          lat: center.lat + (q.lat - center.lat) * t,
          lon: center.lon + wrap(q.lon - center.lon) * t,
        };
      }
    }
    leave();
    move(center, target);
  }
  const detach = navigation(canvas, { rotate, zoom, pick, inspect, leave, fit, focus });
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();
  return {
    layers(next) {
      if (next.inspect !== style.inspect) leave();
      canvas.setAttribute('aria-busy', 'true');
      style = next;
      tiles.configure(next);
      refresh();
    },
    overlay(next) {
      // Long profiles can cross the horizon. Follow a chart inspection onto
      // the other side only when the newly inspected point is off screen.
      if (next.cursor && next.cursor !== state.cursor && !visible(next.cursor)) move(next.cursor);
      state = next;
      refresh();
    },
    view() {
      return { center: { ...view.center }, zoom: view.zoom };
    },
    restore({ center, zoom }) {
      move(center, zoom);
    },
    region(p, z) {
      move(p, z);
    },
    reveal(p) {
      if (!visible(p)) move(p);
    },
    select(p) {
      point = p;
      if (!visible(p)) focus();
      refresh();
    },
    zoom(delta) {
      if (delta > 0 && state.mode === 'lookup' && visible(point)) focus();
      zoom(delta);
    },
    fit,
    focus,
    capture() {
      if (frame) {
        cancelAnimationFrame(frame);
        render();
      }
      if (!ready || stopped) throw Error('Wait for the globe to load and try again.');
      // Read immediately after drawing, without a permanently preserved buffer.
      renderer.render(scene, camera);
      return [background, canvas, marks];
    },
    remove() {
      stopped = true;
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      cancelAnimationFrame(hoverFrame);
      inspectId++;
      if (hover) hover.textContent = '';
      observer.disconnect();
      detach();
      canvas.removeEventListener('webglcontextlost', fallback);
      tiles.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      container.classList.remove('refining');
      for (const c of [background, canvas, marks]) c.remove();
    },
  };
}
