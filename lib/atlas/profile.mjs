import { distance, near, wrap } from './geo.mjs';

// Example great-circle cuts, deliberately independent of the optional gazetteer.
export const examples = [
  {
    name: 'Japan Trench',
    description: 'From Honshu into the Pacific',
    points: [
      { lat: 39, lon: 141 },
      { lat: 39, lon: 148 },
    ],
  },
  {
    name: 'Hawaiian Ridge',
    description: 'Across the island of Hawaiʻi',
    points: [
      { lat: 16, lon: -155.5 },
      { lat: 23, lon: -155.5 },
    ],
  },
  {
    name: 'Mid-Atlantic Ridge',
    description: 'Across the spreading center',
    points: [
      { lat: 25, lon: -56 },
      { lat: 25, lon: -36 },
    ],
  },
];

const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
export function parseWaypoints(text) {
  if (text.length > 8192) throw Error('Use up to 16 coordinate pairs (8 KB of text).');
  const points = [];
  let reversed = false,
    header = false;
  for (const [i, raw] of text.split(/\r\n?|\n/).entries()) {
    const row = raw.trim();
    if (!row) continue;
    const cells = row.includes(',') ? row.split(',').map((x) => x.trim()) : row.split(/\s+/);
    const fields = cells.join(',').toLowerCase();
    if (!points.length && !header && /^(lat(itude)?,lon(gitude)?|lon(gitude)?,lat(itude)?)$/.test(fields)) {
      reversed = fields.startsWith('lon');
      header = true;
      continue;
    }
    const line = 'Line ' + (i + 1) + ' · ';
    if (cells.length !== 2 || !cells.every((c) => decimal.test(c)))
      throw Error(line + 'Enter two decimal coordinates.');
    const [lat, lon] = (reversed ? cells.reverse() : cells).map(Number);
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180)
      throw Error(line + 'Use ±90° latitude and ±180° longitude.');
    if (points.length === 16) throw Error(line + 'The limit is 16 waypoints.');
    if (points.length && distance(points.at(-1), { lat, lon }) < 1e-6)
      throw Error(line + 'Repeats the previous waypoint.');
    points.push({ lat, lon });
  }
  if (points.length < 2) throw Error('Enter at least two waypoints.');
  return points;
}

// Include the curved legs, unwrap across the date line and account for
// the 2:1 map. A long path can extend beyond the globe's visible hemisphere.
export function routeView(route, globe) {
  let west = Infinity,
    east = -Infinity,
    south = 90,
    north = -90;
  let previous = route[0].lon;
  for (const p of route) {
    previous = near(p.lon, previous);
    west = Math.min(west, previous);
    east = Math.max(east, previous);
    south = Math.min(south, p.lat);
    north = Math.max(north, p.lat);
  }
  const center = { lat: (south + north) / 2, lon: wrap((west + east) / 2) };
  const extent = globe
    ? Math.max(1, ...route.map((p) => distance(p, center)))
    : Math.max(0.01, east - west, 2 * (north - south));
  const zoom = Math.max(0, Math.min(7, Math.log2((globe ? 3400 : 260) / extent)));
  return { center, zoom };
}

export function validRange(range, size) {
  return (
    Array.isArray(range) &&
    range.length === 2 &&
    range.every(Number.isInteger) &&
    range[0] >= 0 &&
    range[0] < range[1] &&
    range[1] < size
  );
}

// Integrate the piecewise-linear signed elevation along the track. Adjacent
// legs may have different station spacing, especially close to a waypoint.
export function summarize(data, start = 0, end = data.length - 1) {
  if (!validRange([start, end], data.length)) throw Error('Invalid sample interval');
  let low = start,
    high = start,
    integral = 0;
  for (let i = start + 1; i <= end; i++) {
    const a = data[i - 1],
      b = data[i];
    if (b.z < data[low].z) low = i;
    if (b.z > data[high].z) high = i;
    integral += (a.z + b.z) * 0.5 * (b.km - a.km);
  }
  const km = data[end].km - data[start].km;
  const delta = data[end].z - data[start].z;
  return {
    low,
    high,
    km,
    delta,
    mean: integral / km,
    relief: data[high].z - data[low].z,
    grade: delta / (km * 10),
  };
}

// Split each segment at every band boundary it crosses. The lengths are
// horizontal distances along the route, independent of chart exaggeration.
const bands = [
  [0, 'At or above 0 m', '#dec397'],
  [-200, '0–200 m', '#a5f4db'],
  [-1000, '200–1,000 m', '#48d7cd'],
  [-4000, '1,000–4,000 m', '#30b1e6'],
  [-6000, '4,000–6,000 m', '#5784ed'],
  [-Infinity, 'Over 6,000 m', '#b094ed'],
];
export function depthBands(data) {
  const result = bands.map(([, label, color]) => ({ label, color, km: 0 }));
  for (let i = 1; i < data.length; i++) {
    const a = data[i - 1],
      b = data[i];
    const high = Math.max(a.z, b.z),
      low = Math.min(a.z, b.z);
    let remaining = 1;
    for (const [j, [edge]] of bands.entries()) {
      if (high < edge) continue;
      const next = low >= edge ? 0 : (edge - low) / (high - low);
      result[j].km += (remaining - next) * (b.km - a.km);
      remaining = next;
      if (!next) break;
    }
  }
  return result.filter((b) => b.km > 0);
}

export function stationFile(data, format) {
  const source = 'NOAA ETOPO5';
  if (format === 'geojson') {
    // Points preserve each observation and avoid a false segment across
    // the world at ±180°. Elevation isn't an ellipsoidal GeoJSON altitude.
    return JSON.stringify({
      type: 'FeatureCollection',
      features: data.map((p) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
        properties: { distance_km: p.km, elevation_m: p.z, source },
      })),
    });
  }
  return [
    'distance_km,latitude,longitude,elevation_m,source',
    ...data.map((p) => [p.km, p.lat, p.lon, p.z, source].join(',')),
    '',
  ].join('\r\n');
}
