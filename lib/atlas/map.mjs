import * as L from 'leaflet';
import { overlay } from './overlay.mjs';
import { imageryLayer } from './imagery.mjs';
import { terrainLayer } from './custom.mjs';
import { sample, wrap, near } from './geo.mjs';
import countries from 'world-atlas/countries-50m.json';

// Natural Earth 1:50m data, distributed as TopoJSON by world-atlas 2.0.2.
// Decode shared arcs once, keeping each polygon's bounds for tile culling.
function decode({ arcs, transform, objects }) {
  const { translate, scale } = transform;
  const points = arcs.map((arc) => {
    let x = 0,
      y = 0;
    return arc.map(([dx, dy]) => [(x += dx) * scale[0] + translate[0], -(y += dy) * scale[1] - translate[1]]);
  });
  const polygons = [];
  for (const g of objects.countries.geometries) {
    for (const rings of g.type === 'Polygon' ? [g.arcs] : g.arcs) {
      let left = 180,
        right = -180,
        top = 90,
        bottom = -90;
      const path = new Path2D();
      for (const ring of rings) {
        let start = true,
          prevX,
          firstX;
        for (const id of ring) {
          const arc = points[id < 0 ? ~id : id];
          for (let i = 0; i < arc.length; i++) {
            let [x, y] = arc[id < 0 ? arc.length - 1 - i : i];
            if (start) firstX = x;
            else x = near(x, prevX);
            prevX = x;
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
            if (start) path.moveTo(x, y);
            else path.lineTo(x, y);
            start = false;
          }
        }
        // Rings encircling the South Pole close along the bottom of the projection.
        if (Math.abs(prevX - firstX) > 350) {
          path.lineTo(prevX, 90);
          path.lineTo(firstX, 90);
          bottom = 90;
        }
        path.closePath();
      }
      polygons.push({ left, right, top, bottom, path });
      if (left < -180 || right > 180) {
        const shift = left < -180 ? 360 : -360;
        const shifted = new Path2D();
        shifted.addPath(path, new DOMMatrix().translate(shift, 0));
        polygons.push({ left: left + shift, right: right + shift, top, bottom, path: shifted });
      }
    }
  }
  return polygons;
}
let atlas;

const labels = [
  [47, -102, 'North America'],
  [-14, -56, 'South America'],
  [7, 20, 'Africa'],
  [50, 92, 'Asia'],
  [53, 22, 'Europe'],
  [-25, 134, 'Australia'],
  [-78, 54, 'Antarctica'],
  [23, -163, 'North Pacific', true],
  [-29, -128, 'South Pacific', true],
  [31, -42, 'North Atlantic', true],
  [-24, -15, 'South Atlantic', true],
  [-20, 79, 'Indian Ocean', true],
  [79, -160, 'Arctic Ocean', true],
  [-57, 115, 'Southern Ocean', true],
  [-57, -87, 'Southern Ocean', true],
  [40, -99, 'United States', false, 2],
  [58, -110, 'Canada', false, 2],
  [61, 101, 'Russia', false, 2],
  [36, 104, 'China', false, 2],
  [-10, -54, 'Brazil', false, 2],
  [23, 79, 'India', false, 2],
  [36, 138, 'Japan', false, 2],
  [63, -151, 'Alaska', false, 2],
  [21, -157, 'Hawaii', false, 2],
  [72, -42, 'Greenland', false, 2],
  [64, -19, 'Iceland', false, 2],
  [-41, 173, 'New Zealand', false, 2],
  [57, -168, 'Bering Sea', true, 2],
  [53, -145, 'Gulf of Alaska', true, 2],
  [48, 151, 'Sea of Okhotsk', true, 2],
  [17, -75, 'Caribbean Sea', true, 2],
  [21, 130, 'Philippine Sea', true, 2],
  [11, 65, 'Arabian Sea', true, 2],
  [8, 112, 'South China Sea', true, 2],
  [-37, 160, 'Tasman Sea', true, 2],
  [68, 6, 'Norwegian Sea', true, 2],
];
export function mount(container, initial, onPick, hover, onTileError, events) {
  if (!atlas) atlas = decode(countries);
  const polygons = atlas;
  const worldZoom = () => Math.max(-1, Math.log2(container.clientWidth / 512));
  const map = L.map(container, {
    crs: L.CRS.EPSG4326,
    attributionControl: false,
    zoomControl: false,
    minZoom: worldZoom(),
    maxZoom: 8,
    zoomSnap: 0,
    zoomDelta: 1,
    worldCopyJump: true,
    maxBounds: [
      [-90, -10000],
      [90, 10000],
    ],
    maxBoundsViscosity: 1,
    doubleClickZoom: false,
    scrollWheelZoom: false,
    fadeAnimation: false,
    zoomAnimation: false,
    markerZoomAnimation: false,
  });
  let point = initial;
  const fit = () => map.setView([0, Math.abs(point.lon) > 100 ? 180 : 0], worldZoom(), { animate: false });
  fit();
  let showLabels = true,
    showGrid = false;
  const settings = {
    tileSize: 256,
    zIndex: 1,
    minZoom: -1,
    minNativeZoom: 0,
    maxNativeZoom: 2,
    maxZoom: 8,
    keepBuffer: 1,
  };
  const standard = L.tileLayer('/atlas/relief/{z}/{x}-{y}.webp', { ...settings, className: 'bathymetry' });
  let imagery,
    imageryKey = '',
    relief = standard,
    styleKey = '',
    timer,
    inspection = 0,
    inspect = false,
    mode = 'lookup';
  const overlayApi = overlay(map, container, events);
  function handleFailure(e) {
    if (e.target === imagery && map.hasLayer(imagery)) {
      map.removeLayer(imagery);
      events.imageryError();
    } else if (e.target === relief && map.hasLayer(relief)) {
      map.removeLayer(relief);
      onTileError();
    }
  }
  standard.on('tileerror', handleFailure);
  const tiles = L.gridLayer({
    tileSize: 256,
    zIndex: 3,
    keepBuffer: 1,
    minZoom: -1,
    minNativeZoom: 0,
    maxZoom: 8,
  });
  tiles.createTile = ({ x, y, z }) => {
    const tile = document.createElement('canvas'),
      dpr = Math.min(2, window.devicePixelRatio || 1);
    tile.width = tile.height = 256 * dpr;
    const c = tile.getContext('2d'),
      s = (256 * 2 ** z) / 180;
    const x0 = (x * 256) / s - 180,
      y0 = (y * 256) / s - 90;
    const x1 = x0 + 256 / s,
      y1 = Math.min(90, y0 + 256 / s);
    c.scale(dpr, dpr);
    c.scale(s, s);
    c.translate(-x0, -y0);
    c.beginPath();
    c.rect(x0, y0, x1 - x0, y1 - y0);
    c.clip();
    if (showGrid) {
      const step = [90, 45, 30, 15, 10, 5, 2, 1, 0.5, 0.25].findLast((n) => n * s >= 42) || 0.25;
      c.lineWidth = 0.7 / s;
      for (let n = Math.ceil(x0 / step) * step; n <= x1; n += step) {
        c.strokeStyle = '#d7f9ff42';
        c.beginPath();
        c.moveTo(n, y0);
        c.lineTo(n, y1);
        c.stroke();
      }
      for (let n = Math.ceil(y0 / step) * step; n <= y1; n += step) {
        c.strokeStyle = n === 0 ? '#e6ffff77' : '#d7f9ff42';
        c.beginPath();
        c.moveTo(x0, n);
        c.lineTo(x1, n);
        c.stroke();
      }
    }
    c.lineJoin = 'round';
    c.fillStyle = '#344d55';
    c.strokeStyle = imageryKey ? '#effcfa66' : '#879f9e';
    c.lineWidth = 0.62 / s;
    for (const p of polygons) {
      if (p.left > x1 || p.right < x0 || p.top > y1 || p.bottom < y0) continue;
      if (!imageryKey) c.fill(p.path, 'evenodd');
      c.stroke(p.path);
    }
    return tile;
  };
  tiles.addTo(map);
  const labelGroup = L.layerGroup().addTo(map);
  const marker = L.marker([point.lat, point.lon], {
    interactive: false,
    keyboard: false,
    zIndexOffset: 1000,
    icon: L.divIcon({ className: 'point-pin', iconSize: [22, 22], html: '<i></i>' }),
  }).addTo(map);
  function paint() {
    const center = map.getCenter().lng,
      z = map.getZoom(),
      w = container.clientWidth;
    // Keep overlap below one image pixel when magnifying the last level.
    container.style.setProperty('--tile-overlap', Math.min(1, 2 ** (2 - z)) + 'px');
    marker.setLatLng([point.lat, near(point.lon, center)]);
    const pixel = map.latLngToContainerPoint(marker.getLatLng());
    labelGroup.clearLayers();
    if (!showLabels) return;
    const taken = [],
      displayed = new Set();
    for (const [lat, lon, name, sea, min] of labels) {
      if (displayed.has(name)) continue;
      if ((min && z < min) || (!sea && !min && z >= 2 && name !== 'Australia')) continue;
      const ll = [lat, near(lon, center)],
        pos = map.latLngToContainerPoint(ll);
      const width = name.length * 6.9 + 12;
      if (
        pos.x < width / 2 + 4 ||
        pos.x > w - width / 2 - 4 ||
        pos.y < 13 ||
        pos.y > container.clientHeight - 15
      )
        continue;
      if (Math.abs(pos.x - pixel.x) < width / 2 + 20 && Math.abs(pos.y - pixel.y) < 25) continue;
      if (taken.some(([x, y, b]) => Math.abs(pos.x - x) < (width + b) / 2 && Math.abs(pos.y - y) < 24))
        continue;
      displayed.add(name);
      taken.push([pos.x, pos.y, width]);
      L.marker(ll, {
        interactive: false,
        keyboard: false,
        icon: L.divIcon({
          className: 'atlas-label ' + (sea ? 'ocean' : 'land'),
          iconSize: [width, 18],
          html: name,
        }),
      }).addTo(labelGroup);
    }
  }
  function focus() {
    const ll = [point.lat, near(point.lon, map.getCenter().lng)];
    map.panTo(ll, { animate: false });
    paint();
  }
  map.on('moveend', paint);
  map.on('click', (e) => {
    if (Math.abs(e.latlng.lat) > 90) return;
    onPick(+e.latlng.lat.toFixed(5), +wrap(e.latlng.lng).toFixed(5), overlayApi.hit(e.containerPoint));
  });
  map.on('mousemove', (e) => {
    const id = ++inspection;
    clearTimeout(timer);
    if (!hover) return;
    const lat = e.latlng.lat,
      lon = wrap(e.latlng.lng);
    const value = Math.abs(lat) <= 90 ? lat.toFixed(3) + '°, ' + lon.toFixed(3) + '°' : '';
    hover.textContent = value;
    if (value && inspect)
      timer = setTimeout(async () => {
        try {
          const z = await sample({ lat, lon });
          if (id === inspection)
            hover.textContent = value + ' · ' + z.toLocaleString('en-US') + ' m · ETOPO5';
        } catch {
          if (id === inspection) hover.textContent = value + ' · grid unavailable';
        }
      }, 75);
  });
  map.on('mouseout', () => {
    inspection++;
    clearTimeout(timer);
    if (hover) hover.textContent = '';
  });
  const observer = new ResizeObserver(() => {
    const wasWorld = Math.abs(map.getZoom() - map.getMinZoom()) < 0.01;
    map.invalidateSize({ animate: false });
    map.setMinZoom(worldZoom());
    if (wasWorld) fit();
    paint();
  });
  observer.observe(container);
  paint();
  return {
    layers(style) {
      const { depth, grid, names, palette, shade, opacity, interval } = style;
      if (inspect !== style.inspect) {
        inspect = style.inspect;
        inspection++;
        if (hover) hover.textContent = '';
      }
      const nextImagery = style.satellite ? (depth ? 'land' : 'global') : '';
      const redraw = nextImagery !== imageryKey || showGrid !== grid;
      if (nextImagery !== imageryKey) {
        if (imagery) map.removeLayer(imagery);
        imageryKey = nextImagery;
        imagery = nextImagery
          ? imageryLayer(settings, polygons, depth).on('tileerror', handleFailure).addTo(map)
          : null;
      }
      // Satellite can display depth contours independently of ocean colors.
      const contoursOnly = Boolean(style.satellite && !depth && interval);
      const key = [palette, shade, interval, contoursOnly].join('/');
      if (key !== styleKey) {
        styleKey = key;
        if (map.hasLayer(relief)) map.removeLayer(relief);
        relief =
          palette === 'Ocean' && shade === 100 && !interval
            ? standard
            : terrainLayer(settings, { ...style, contoursOnly }).on('tileerror', handleFailure);
      }
      relief.setOpacity(contoursOnly ? 1 : opacity / 100);
      if ((depth || contoursOnly) && !map.hasLayer(relief)) relief.addTo(map);
      if (!depth && !contoursOnly && map.hasLayer(relief)) map.removeLayer(relief);
      if (redraw) {
        showGrid = grid;
        tiles.redraw();
      }
      if (showLabels !== names) {
        showLabels = names;
        paint();
      }
    },
    overlay(state) {
      mode = state.mode;
      container.classList.toggle('analysis-mode', mode !== 'lookup');
      overlayApi.update(state);
    },
    view() {
      const { lat, lng } = map.getCenter();
      return { center: { lat, lon: wrap(lng) }, zoom: Math.max(0, map.getZoom() - worldZoom()) };
    },
    restore({ center, zoom }) {
      map.setView([center.lat, center.lon], Math.min(8, worldZoom() + zoom), { animate: false });
    },
    region(p, z) {
      map.setView([p.lat, p.lon], worldZoom() + z, { animate: false });
    },
    reveal(p) {
      const ll = [p.lat, near(p.lon, map.getCenter().lng)];
      if (!map.getBounds().pad(-0.05).contains(ll)) map.panTo(ll, { animate: false });
    },
    select(p) {
      point = p;
      const ll = [point.lat, near(point.lon, map.getCenter().lng)];
      if (!map.getBounds().pad(-0.07).contains(ll)) focus();
      else paint();
    },
    zoom(delta) {
      if (delta < 0 && map.getZoom() + delta <= worldZoom() + 0.001) fit();
      else if (mode === 'lookup' && map.getBounds().contains(marker.getLatLng()))
        map.setZoomAround(marker.getLatLng(), map.getZoom() + delta, { animate: false });
      else map.setZoom(map.getZoom() + delta, { animate: false });
    },
    fit,
    focus,
    remove() {
      inspection++;
      clearTimeout(timer);
      observer.disconnect();
      overlayApi.remove();
      map.remove();
    },
  };
}
