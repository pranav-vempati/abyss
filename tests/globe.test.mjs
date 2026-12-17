import test from 'node:test';
import assert from 'node:assert/strict';
import { Mesh, MeshBasicMaterial, PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three';
import { globeDefaults, initialView, readView } from '../lib/atlas/state.mjs';
import {
  direction,
  coordinate,
  fromTile,
  tileAt,
  reliefWindow,
  setCamera,
  pan,
  radius,
} from '../lib/atlas/globe/math.mjs';
import { patchGeometry } from '../lib/atlas/globe/mesh.mjs';
import { visible } from '../lib/atlas/globe/tiles.mjs';
import { projector, visibleRuns } from '../lib/atlas/globe/overlay.mjs';
import { rayPick } from '../lib/atlas/globe/index.mjs';
import { wrap, distance } from '../lib/atlas/geo.mjs';

function close(a, b, tol = 1e-8) {
  assert.ok(Math.abs(a - b) < tol, a + ' vs ' + b);
}
const camera = (center, zoom, options = {}, height = 0) => {
  const cam = new PerspectiveCamera();
  setCamera(cam, center, zoom, { ...globeDefaults, ...options }, 1.48, height);
  return cam;
};
const points = [
  { lat: 0, lon: 0 },
  { lat: 0, lon: 180 },
  { lat: -12.34, lon: -179.999999 },
  { lat: 69.55, lon: 99.1 },
  { lat: 89.99, lon: 172 },
  { lat: -89.99, lon: 45 },
  { lat: 16.7, lon: 147.8 },
];

test('geographic axes, pole conventions and all five levels of XYZ registration', () => {
  const vector = direction(0, 90);
  close(vector.x, 1);
  close(direction(0, 0).z, 1);
  close(direction(90, -80).y, 1);
  close(direction(-90, 50).y, -1);
  for (const p of points) {
    const q = coordinate(direction(p.lat, p.lon));
    close(q.lat, p.lat);
    close(wrap(q.lon - p.lon), 0);
  }
  for (const p of [...points, { lat: -90, lon: 179 }, { lat: 90, lon: -180 }])
    for (let z = 0; z <= 4; z++) {
      const t = tileAt(p, z);
      const q = fromTile(t, t.u, t.v);
      close(q.lat, p.lat);
      close(wrap(q.lon - p.lon), 0);
      const w = reliefWindow(t);
      const parent = tileAt(p, Math.min(z, 2));
      assert.deepEqual([w.x, w.y], [parent.x, parent.y]);
      close(w.left + w.width * t.u, parent.u * 512);
      close(w.top + w.width * t.v, parent.v * 512);
    }
  assert.deepEqual(pan({ lat: 0, lon: 179 }, 4, 0, 0), { lat: 0, lon: -177 });
  close(pan({ lat: 0, lon: 0 }, 0, 4, 90).lon, 4);
});

test('smooth sphere rays recover off-axis coordinates, miss space and hide the far side', () => {
  const ray = new Raycaster();
  for (const p of points) {
    const cam = camera(p, 0);
    const project = projector(cam, 1000, 700, () => 0, 0);
    for (const [x, y] of [
      [0, 0],
      [0.23, 0.24],
      [-0.19, -0.4],
    ]) {
      ray.setFromCamera(new Vector2(x, y), cam);
      const q = rayPick(ray, [{}], false);
      const xy = project(q);
      close(xy[0], (1 + x) * 500);
      close(xy[1], (1 - y) * 350);
      if (x === 0) close(distance(p, q), 0, 1e-6);
    }
    ray.setFromCamera(new Vector2(0.98, 0.98), cam);
    assert.equal(rayPick(ray, [{}], false), null);
    assert.equal(project({ lat: -p.lat, lon: wrap(p.lon + 180) }), null);
  }
});

test('exaggeration moves vertices radially and agrees across the dateline', () => {
  const grid = new Int16Array(513 * 513).fill(-5300);
  const meshes = [0, 7].map((x) => patchGeometry({ z: 2, x, y: 2 }, grid));
  for (const factor of [1, 30, 10, 0]) {
    const [left, right] = meshes.map((m) => {
      m.displace(factor);
      return m.geometry.attributes.position;
    });
    for (let row = 0; row <= 128; row++) {
      const a = new Vector3().fromBufferAttribute(left, row * 129);
      const b = new Vector3().fromBufferAttribute(right, row * 129 + 128);
      close(a.distanceTo(b), 0);
      close(a.length(), 1 - (5300 * factor) / radius, 1e-7);
    }
  }
});

test('tilted rays intersect displaced triangles and recover texture coordinates', () => {
  const tile = { x: 29, y: 6, z: 4 };
  const grid = new Int16Array(513 * 513);
  for (let j = 0; j < 513; j++) for (let i = 0; i < 513; i++) grid[j * 513 + i] = -2000 - 12 * i + 3 * j;
  const patch = patchGeometry(tile, grid);
  patch.displace(20);
  const mesh = new Mesh(patch.geometry, new MeshBasicMaterial());
  mesh.userData.tile = tile;
  const point = (u, v) => fromTile(tile, u, v);
  const target = point(0.5, 0.5);
  const cam = camera(
    target,
    5,
    { tilt: 58, bearing: 42, exaggeration: 20, terrain: true },
    patch.height(0.5, 0.5),
  );
  for (const [u, v] of [
    [0.5, 0.5],
    [0.625, 0.625],
    [0.375, 0.4375],
  ]) {
    const q = point(u, v);
    const position = direction(q.lat, q.lon).multiplyScalar(1 + (20 * patch.height(u, v)) / radius);
    const screen = position.project(cam);
    const ray = new Raycaster();
    ray.setFromCamera(screen, cam);
    const picked = rayPick(ray, [mesh], true);
    assert.ok(picked);
    assert.ok(distance(picked, q) < 0.002, 'within 2 m of the known vertex');
  }
  const center = new Raycaster();
  center.setFromCamera(new Vector2(0, 0), cam);
  assert.ok(distance(rayPick(center, [mesh], false), target) > 20, 'a sea-level ray would miss the slope');
});

test('visible tiles include the focal point at the poles, seams and extreme tilt', () => {
  for (const q of [...points, { lat: 90, lon: 0 }, { lat: -90, lon: 0 }]) {
    for (const tilt of [0, 52, 70])
      for (const zoom of [0, 3, 7.5]) {
        const cam = camera(q, zoom, { tilt, bearing: -137, terrain: true, exaggeration: 30 }, -8500);
        assert.ok(cam.position.length() > 1 + (9000 * 30) / radius);
        for (let z = 2; z <= 4; z++) {
          const t = tileAt(q, z);
          assert.ok(visible(cam, z, 30).some((p) => p.x === t.x && p.y === t.y));
        }
      }
  }
});

test('profile and feature strokes split at the horizon without bridging hidden arcs', () => {
  const project = projector(camera({ lat: 0, lon: 180 }, 0), 800, 500, () => 0, 0);
  const runs = [];
  visibleRuns(
    [
      [170, 0],
      [-170, 0],
      [-60, 0],
      [0, 0],
      [60, 0],
      [175, 0],
    ],
    project,
    (points, clipped) => runs.push({ points, clipped }),
  );
  assert.equal(runs.length, 2);
  assert.ok(runs.every((run) => run.clipped));
  assert.ok(runs[0].points.length >= 11 && runs[0].points[0][0] < 400 && runs[0].points[10][0] > 400);
  const hidden = [];
  visibleRuns(
    [
      [10, 0],
      [-10, 0],
    ],
    project,
    (p) => hidden.push(p),
  );
  assert.deepEqual(hidden, []);
});

test('v0.4 links stay flat and globe links preserve the camera and reject malformed controls', () => {
  const { projection, globe, ...legacy } = initialView;
  const restore = (v) => readView(JSON.stringify(v));
  assert.deepEqual(restore(legacy), initialView);
  const view = {
    ...initialView,
    projection: 'globe',
    zoom: 5.5,
    globe: { terrain: true, tilt: 52, bearing: 101, exaggeration: 23 },
  };
  assert.deepEqual(restore(view), view);
  assert.equal(restore({ ...view, projection: 'mercator' }), null);
  for (const item of [
    { terrain: 'yes' },
    { exaggeration: 31 },
    { exaggeration: -1 },
    { tilt: 71 },
    { bearing: 181 },
    { tilt: '0' },
  ])
    assert.equal(restore({ ...view, globe: { ...view.globe, ...item } }), null);
});
