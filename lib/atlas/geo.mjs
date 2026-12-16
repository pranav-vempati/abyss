import { fallbackAddress } from './depth.mjs';

const rad = Math.PI / 180;
const earth = 6371.0088;
export const wrap = (x) => ((((x + 180) % 360) + 360) % 360) - 180;
export const near = (x, center) => center + wrap(x - center);
const clamp = (n) => Math.max(-1, Math.min(1, n));
export function distance(a, b) {
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return earth * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}

function bearing(a, b) {
  const d = (b.lon - a.lon) * rad,
    u = a.lat * rad,
    v = b.lat * rad;
  return Math.atan2(
    Math.sin(d) * Math.cos(v),
    Math.cos(u) * Math.sin(v) - Math.sin(u) * Math.cos(v) * Math.cos(d),
  );
}

function destination(a, angle, km) {
  const d = km / earth,
    u = a.lat * rad;
  const lat = Math.asin(clamp(Math.sin(u) * Math.cos(d) + Math.cos(u) * Math.sin(d) * Math.cos(angle)));
  // This local east/north basis remains well-conditioned at polar endpoints.
  const dl = Math.atan2(
    Math.sin(angle) * Math.sin(d),
    Math.cos(u) * Math.cos(d) - Math.sin(u) * Math.sin(d) * Math.cos(angle),
  );
  return { lat: lat / rad, lon: wrap(a.lon + dl / rad) };
}

// Allocate points by distance, keep each vertex, and bound the total work.
export function transect(vertices) {
  if (!vertices.length) return [];
  const lengths = vertices.slice(1).map((p, i) => distance(vertices[i], p));
  const spacing = Math.max(8, lengths.reduce((a, b) => a + b, 0) / 1200);
  const route = [{ ...vertices[0], km: 0 }];
  let km = 0;
  lengths.forEach((length, i) => {
    if (length < 1e-6) return;
    const a = vertices[i],
      b = vertices[i + 1],
      angle = bearing(a, b);
    const steps = Math.max(1, Math.ceil(length / spacing));
    for (let j = 1; j <= steps; j++) {
      const offset = (length * j) / steps;
      const p = j === steps ? b : destination(a, angle, offset);
      route.push({ ...p, km: km + offset });
    }
    km += length;
  });
  return route;
}

export const descriptions = {
  Trench:
    'A long, narrow depression. Trenches often mark where an oceanic plate descends beneath another plate.',
  Ridge:
    'An elongated rise above the surrounding seafloor. Some ridges form where plates separate and new crust forms.',
  Ridges: 'A group of elongated rises above the surrounding seafloor.',
  'Abyssal Plain':
    'A broad, nearly level expanse of deep ocean floor where accumulated sediment can bury rugged relief.',
  Basin: 'A broad depression bounded by higher terrain. Its floor can contain smaller ridges and plains.',
  Plateau: 'A broad, elevated region with relatively steep margins and a flatter upper surface.',
  Shelf: 'A relatively shallow submerged margin extending toward a steeper continental or island slope.',
  Seamount: 'An isolated submarine mountain, often volcanic. A coarse grid can smooth or miss its summit.',
  'Seamount Chain':
    'A line of submarine mountains, sometimes formed as a plate moves over a volcanic hotspot.',
  Canyon: 'A steep-sided submarine valley, often cut into the continental margin by sediment flows.',
};

export const titleOf = (f) => f.name + ' ' + f.type;
export const featured = [
  'Mariana Trench',
  'Mid-Atlantic Ridge',
  'Axial Seamount',
  'Hatteras Abyssal Plain',
  'Kerguelen Plateau',
  'Monterey Canyon',
  'Tonga Trench',
  'Aleutian Trench',
];
const point = ([lon, lat]) => ({ lon, lat });
function areaCenter(ring) {
  // Intersect a horizontal scan line with the polygon, then bisect its widest interior span.
  const bounds = ring.map((p) => p[1]);
  const lat = (Math.max(...bounds) + Math.min(...bounds)) / 2;
  const xs = [];
  for (let i = 1; i < ring.length; i++) {
    const [x, y] = ring[i - 1],
      [u, v] = ring[i];
    if (y > lat !== v > lat) xs.push(x + ((u - x) * (lat - y)) / (v - y));
  }
  xs.sort((a, b) => a - b);
  let width = 0,
    lon = ring[0][0];
  for (let i = 1; i < xs.length; i += 2)
    if (xs[i] - xs[i - 1] > width) {
      width = xs[i] - xs[i - 1];
      lon = (xs[i] + xs[i - 1]) / 2;
    }
  return { lat, lon };
}

// Approximate a representative cut across the longest part, through a
// reference point, or through the widest span at the middle latitude.
export function section(f) {
  let main = f.parts[0],
    longest = -1;
  for (const part of f.parts) {
    const length = part.slice(1).reduce((sum, p, i) => sum + distance(point(part[i]), point(p)), 0);
    if (length > longest) {
      longest = length;
      main = part;
    }
  }
  let center = point(main[0]),
    angle = Math.PI / 2;
  if (f.kind === 'rings') center = areaCenter(main);
  if (f.kind === 'paths') {
    let remaining = longest / 2;
    for (let i = 1; i < main.length; i++) {
      const a = point(main[i - 1]),
        b = point(main[i]),
        length = distance(a, b);
      if (remaining <= length) {
        const heading = bearing(a, b);
        center = destination(a, heading, remaining);
        angle = bearing(center, b) + Math.PI / 2;
        break;
      }
      remaining -= length;
    }
  }
  const radius =
    { Trench: 380, Seamount: 130, Canyon: 135, 'Abyssal Plain': 450, Basin: 650, Plateau: 600, Shelf: 280 }[
      f.type
    ] || 420;
  const points = [destination(center, angle + Math.PI, radius), center, destination(center, angle, radius)];
  // When possible display A on the left, matching the reading order of the chart.
  if (near(points[0].lon, center.lon) > near(points[2].lon, center.lon)) points.reverse();
  return { center, points, radius };
}

// Coalesce concurrent lookups for the same file. Drop failures so a retry can recover.
export function tileCache(load, max = 24) {
  const cache = new Map();
  return (key) => {
    if (!cache.has(key)) {
      const request = load(key).catch((e) => {
        if (cache.get(key) === request) cache.delete(key);
        throw e;
      });
      cache.set(key, request);
      if (cache.size > max) cache.delete(cache.keys().next().value);
    }
    const value = cache.get(key);
    cache.delete(key);
    cache.set(key, value);
    return value;
  };
}

const binary = tileCache(async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw Error('Grid unavailable');
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength !== 259200) throw Error('Incomplete grid');
  return new DataView(bytes);
});
export async function sample({ lat, lon }) {
  const { url, offset } = fallbackAddress(lat, lon);
  return (await binary(url)).getInt16(offset, false);
}
export function samplePath(route) {
  return Promise.all(route.map(async (p) => ({ ...p, z: await sample(p) })));
}
