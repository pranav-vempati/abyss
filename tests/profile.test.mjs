import assert from 'node:assert/strict';
import test from 'node:test';
import { transect } from '../lib/atlas/geo.mjs';
import {
  depthBands,
  examples,
  parseWaypoints,
  routeView,
  stationFile,
  summarize,
} from '../lib/atlas/profile.mjs';
import { initialView, readView } from '../lib/atlas/state.mjs';

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + ' versus ' + b);
const path = [
  { lat: 0, lon: 179 },
  { lat: 0, lon: -179 },
];
const rows = [
  { km: 0, z: -100 },
  { km: 1, z: -500 },
  { km: 10, z: -1000 },
];

test('Waypoint import respects explicit column order, tabs, blank rows and the date line', () => {
  assert.deepEqual(parseWaypoints(' \r\nLongitude,Latitude\r\n179,0\n-179,0'), path);
  assert.deepEqual(parseWaypoints('lat\tlon\n0\t179\n\n0\t-179'), path);
  assert.deepEqual(parseWaypoints('0 179\n0,-179'), path);
  assert.deepEqual(parseWaypoints('1e-7,-2\n+3.4,.5'), [
    { lat: 1e-7, lon: -2 },
    { lat: 3.4, lon: 0.5 },
  ]);
  for (const { points } of examples) assert.ok(transect(points).length > 2);
});
test('Bad waypoint rows are rejected as a whole, with original row numbers', () => {
  for (const bad of [
    '1,',
    '2,3,4',
    '+x,1',
    '1,NaN',
    '-91,30',
    '12,181',
    '0xff,90',
    '-,10',
    '1e999,2',
    '0,180',
  ]) {
    assert.throws(() => parseWaypoints('lat,lon\n0,-180\n\n' + bad), /Line 4/);
  }
  assert.throws(() => parseWaypoints('0,0'), /two waypoints/);
  assert.throws(() => parseWaypoints(' '.repeat(8193)), /16 coordinate/);
  assert.throws(() => parseWaypoints(Array.from({ length: 17 }, (_, i) => i + ',0').join('\n')), /Line 17/);
});
test('Route framing includes great-circle curvature and takes the short way across ±180°', () => {
  for (const globe of [true, false]) {
    const { center, zoom } = routeView(transect(path), globe);
    close(Math.abs(center.lon), 180);
    assert.ok(zoom > 4 && zoom <= 7);
    assert.ok(
      routeView(
        transect([
          { lat: 70, lon: 0 },
          { lat: 70, lon: 100 },
        ]),
        globe,
      ).center.lat > 70,
    );
  }
});
test('Mean is an integral over unequal lengths. Reversing changes the sign of net grade', () => {
  const forward = summarize(rows);
  assert.deepEqual(forward, { low: 2, high: 0, km: 10, delta: -900, mean: -705, relief: 900, grade: -9 });
  const reversed = summarize(rows.map((p) => ({ ...p, km: 10 - p.km })).reverse());
  assert.equal(reversed.grade, 9);
  assert.equal(reversed.mean, forward.mean);
  assert.equal(reversed.relief, forward.relief);
  const slice = summarize(rows, 1, 2);
  assert.equal(slice.high, 1);
  assert.equal(slice.low, 2);
  assert.equal(slice.mean, -750);
  assert.throws(() => summarize(rows, 2, 2));
});
test('A single slope can cross every depth band. Distances are conserved in either direction', () => {
  const expected = [1, 0.2, 0.8, 3, 2, 1];
  for (const [a, b] of [
    [1000, -7000],
    [-7000, 1000],
  ]) {
    const parts = depthBands([
      { km: 20, z: a },
      { km: 28, z: b },
    ]);
    assert.equal(parts.length, expected.length);
    parts.forEach(({ km }, i) => close(km, expected[i]));
    close(
      parts.reduce((sum, band) => sum + band.km, 0),
      8,
    );
  }
});
test('Flat intervals on a threshold are counted once, without NaN or a false submerged length', () => {
  const limits = [0, -200, -1000, -4000, -6000, -6001];
  const bands = limits.map((z) =>
    depthBands([
      { z, km: 0 },
      { z, km: 2 },
    ]),
  );
  assert.ok(bands.every((b) => b.length === 1 && b[0].km === 2));
  assert.equal(new Set(bands.map((b) => b[0].label)).size, 6);
  assert.equal(
    depthBands([
      { km: 0, z: 423 },
      { km: 1, z: 0 },
    ])[0].label,
    'At or above 0 m',
  );
});
test('Both station formats keep original chainage, signed elevations and source across the antimeridian', () => {
  const data = [
    { km: 8, lat: 10, lon: 179, z: -4321 },
    { km: 12, lat: 11, lon: -179, z: 876 },
  ];
  const features = JSON.parse(stationFile(data, 'geojson')).features;
  assert.deepEqual(features[1].geometry, { type: 'Point', coordinates: [-179, 11] });
  assert.deepEqual(features[0].properties, { distance_km: 8, elevation_m: -4321, source: 'NOAA ETOPO5' });
  assert.deepEqual(stationFile(data, 'csv').trim().split('\r\n'), [
    'distance_km,latitude,longitude,elevation_m,source',
    '8,10,179,-4321,NOAA ETOPO5',
    '12,11,-179,876,NOAA ETOPO5',
  ]);
});
test('View intervals must name two distinct, ordered stations on this profile', () => {
  const view = { ...initialView, mode: 'profile', vertices: path };
  const read = (values) => readView(JSON.stringify({ ...view, ...values }));
  assert.deepEqual(read({}), view);
  assert.deepEqual(read({ range: [1, 4] }).range, [1, 4]);
  for (const range of [
    [-1, 2],
    [0, 0],
    [0, transect(path).length],
    [2, 1],
    [0, 0.5],
    [1],
    [1, 2, 3],
    null,
    '1,3',
  ])
    assert.equal(read({ range }), null);
  assert.equal(read({ range: [0, 2], mode: 'explore' }), null);
  assert.equal(read({ range: [0, 2], vertices: [] }), null);
});
