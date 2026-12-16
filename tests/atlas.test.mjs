import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import {
  distance,
  transect,
  section,
  tileCache,
  featured,
  titleOf,
  descriptions,
} from '../lib/atlas/geo.mjs';
import { initialView, readView, mapStyle, styleLayers } from '../lib/atlas/state.mjs';
import { palettes, lookupTable, isolines } from '../lib/atlas/terrain.mjs';
import { stops } from '../lib/atlas/depth.mjs';

const { catalog } = JSON.parse(gunzipSync(readFileSync('lib/atlas/catalog.json.gz')));
const p = (lat, lon) => ({ lat, lon });
const close = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, a + ' differs from ' + b);
test('great-circle distance and endpoints use the short path across the dateline', () => {
  close(distance(p(0, 0), p(0, 90)), 10007.55722, 0.001);
  const path = transect([p(0, 179), p(0, -179)]);
  close(path.at(-1).km, 222.39016, 0.001);
  assert.ok(path.every((r) => Math.abs(r.lon) >= 179));
  assert.equal(path[0].km, 0);
  assert.equal(path.at(-1).lon, -179);
});
test('multi-leg profiles include every waypoint and increase in cumulative distance', () => {
  const path = transect([p(45, 0), p(45, 0), p(45, 90), p(-30, 95)]);
  assert.ok(path.some((q) => q.lat > 50));
  assert.equal(path.filter((q) => q.lat === 45 && q.lon === 90).length, 1);
  assert.ok(path.every((q, i) => !i || q.km > path[i - 1].km));
  close(path.at(-1).km, distance(p(45, 0), p(45, 90)) + distance(p(45, 90), p(-30, 95)));
  assert.equal(transect([]).length, 0);
  assert.equal(transect([p(90, 0), p(90, 50)]).length, 1);
});
test('long and polar routes stay finite and bounded', () => {
  const path = transect(Array.from({ length: 16 }, (_, i) => (i % 2 ? p(85, 179) : p(-85, -1))));
  assert.ok(path.length <= 1216);
  assert.ok(path.every((q) => Math.abs(q.lat) <= 90 && Math.abs(q.lon) <= 180 && Number.isFinite(q.km)));
});
test('each gazetteer record yields a valid, centered and measurable section', () => {
  assert.ok(catalog.length > 2800);
  assert.equal(new Set(catalog.map((f) => f.id)).size, catalog.length);
  for (const name of featured)
    assert.ok(
      catalog.some((f) => titleOf(f) === name),
      name,
    );
  for (const f of catalog) {
    assert.ok(Object.hasOwn(descriptions, f.type));
    assert.match(f.id, /^[012]-\d+-\d+$/);
    for (const part of f.parts)
      for (const [lon, lat] of part) assert.ok(Math.abs(lon) <= 180 && Math.abs(lat) <= 90);
    const { points, center, radius } = section(f);
    assert.ok(Math.abs(center.lat) <= 90 && Math.abs(center.lon) <= 180);
    close(distance(points[0], center), radius, 0.001);
    close(distance(points[2], center), radius, 0.001);
  }
});
test('a north-south axis produces a transverse section', () => {
  const { points, center } = section({
    kind: 'paths',
    type: 'Trench',
    parts: [
      [
        [1, -10],
        [1, 10],
      ],
    ],
  });
  close(center.lat, 0);
  close(center.lon, 1);
  close(points[0].lat, 0);
  close(points[2].lat, 0);
  assert.ok(points[0].lon < 1 && points[2].lon > 1);
});
test('contours interpolate crossings, including ambiguous saddles', () => {
  assert.deepEqual(isolines(0, 1000, 1000, 0, 500), [
    [0.5, 0],
    [0.5, 1],
  ]);
  assert.deepEqual(isolines(500, 500, 500, 500, 500), []);
  assert.equal(isolines(10, 1100, 10, 1100, 500).length, 4);
  assert.deepEqual(isolines(-500, -20, 20, 0, 500), []);
});
test('every palette matches each rendered legend anchor', () => {
  for (const [name, colors] of Object.entries(palettes)) {
    const lut = lookupTable(name);
    stops.forEach(({ depth }, i) =>
      assert.equal('#' + Buffer.from(lut.slice(3 * depth, 3 * depth + 3)).toString('hex'), colors[i]),
    );
  }
});
test('map links validate coordinates, layers, route length, feature IDs and zoom', () => {
  const read = (updates) => readView(JSON.stringify({ ...initialView, ...updates }));
  assert.deepEqual(read({}), initialView);
  assert.ok(read({ mode: 'explore', feature: catalog[0].id }));
  for (const invalid of [
    { mode: 'other' },
    { zoom: -1 },
    { point: p(0, 181) },
    { center: p(-91, 10) },
    { vertices: new Array(17).fill(p(0, 0)) },
    { layers: { ...initialView.layers, palette: 'constructor' } },
    { feature: 'javascript:example' },
    { unit: 'x' },
  ])
    assert.equal(read(invalid), null);
  assert.equal(readView('{'), null);
  assert.equal(readView('a'.repeat(5001)), null);
});
test('in-flight reads coalesce, failed tiles retry and cache size is bounded', async () => {
  let count = 0;
  const get = tileCache(async (key) => {
    count++;
    if (count === 1) throw Error('missing');
    return key;
  }, 2);
  await assert.rejects(get('a'));
  assert.deepEqual(await Promise.all([get('a'), get('a')]), ['a', 'a']);
  assert.equal(count, 2);
  await get('b');
  await get('c');
  await get('a');
  assert.equal(count, 5);
});
test('a meridian through a pole keeps its chosen longitude', () => {
  const points = transect([p(90, 0), p(70, 65)]);
  for (const pt of points.slice(1)) close(pt.lon, 65, 0.00001);
});

test('styles round-trip independently of the measurement and terrain settings', () => {
  for (const name of ['Bathymetry', 'Satellite', 'Hybrid', 'Outline']) {
    const layers = { ...initialView.layers, ...styleLayers(name), interval: 1000, opacity: 65 };
    const saved = { ...initialView, layers, mode: 'profile', vertices: [p(10, 179), p(10, -179)] };
    const restored = readView(JSON.stringify(saved));
    assert.equal(mapStyle(restored.layers), name);
    assert.deepEqual(restored, saved);
  }
});
test('v0.3 snapshots retain their style and malformed satellite flags are rejected', () => {
  for (const depth of [true, false]) {
    const layers = { ...initialView.layers, depth };
    delete layers.satellite;
    const view = readView(JSON.stringify({ ...initialView, layers }));
    assert.equal(mapStyle(view.layers), depth ? 'Bathymetry' : 'Outline');
    assert.equal(view.layers.satellite, false);
    for (const satellite of [0, 'false', null, {}])
      assert.equal(readView(JSON.stringify({ ...initialView, layers: { ...layers, satellite } })), null);
  }
});
