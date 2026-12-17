import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { gunzipSync } from 'node:zlib';
import { patchGeometry } from '../lib/atlas/globe/mesh.mjs';
import { radius, reliefWindow } from '../lib/atlas/globe/math.mjs';
import { renderGrid } from '../scripts/relief.mjs';
import { fallbackAddress, colorForDepth } from '../lib/atlas/depth.mjs';

const grid = Buffer.alloc(4320 * 2160 * 2);
for (let y = 0; y < 6; y++) {
  for (let x = 0; x < 12; x++) {
    const tile = await readFile('public/atlas/etopo5/' + y + '-' + x + '.bin');
    assert.equal(tile.length, 259200);
    for (let row = 0; row < 360; row++) {
      tile.copy(grid, ((360 * y + row) * 4320 + x * 360) * 2, row * 720, row * 720 + 720);
    }
  }
}
assert.equal(
  createHash('sha256').update(grid).digest('hex'),
  '471d3dd534144aa9a6551fe3e76320a06a45dade6fd8d45f7d6ad981d59f93c3',
);
console.log('72 tiles reproduce the exact NOAA source grid.');

for (const [lat, lon, min, max] of [
  [45, -150, -6000, -4000],
  [25, -45, -5000, -2000],
  [30, 90, 3000, 6500],
]) {
  const { url, offset } = fallbackAddress(lat, lon);
  const z = (await readFile('public' + url)).readInt16BE(offset);
  assert.ok(z >= min && z <= max, 'Unexpected value at ' + lat + ', ' + lon + ': ' + z);
}
const rgb = renderGrid(grid);
const raw = { width: 4320, height: 2160, channels: 3 };
for (let z = 0; z <= 2; z++) {
  const n = 2 ** z;
  const ref = await sharp(rgb, { raw })
    .resize(1024 * n, 512 * n)
    .raw()
    .toBuffer();
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < 2 * n; x++) {
      const height = gunzipSync(
        await readFile('public/atlas/relief/' + z + '/' + x + '-' + y + '.height.gz'),
      );
      assert.equal(height.length, 513 * 513 * 2);
      // Every 128th node maps exactly to an original sample at all three levels.
      for (let v = 0; v <= 512; v += 128)
        for (let u = 0; u <= 512; u += 128) {
          const iy = Math.min(2159, ((512 * y + v) * 2160) / (512 * n));
          const ix = (((512 * x + u) * 2160) / (512 * n) + 2160) % 4320;
          assert.equal(height.readInt16LE(2 * (v * 513 + u)), grid.readInt16BE(2 * (iy * 4320 + ix)));
        }
      const filename = 'public/atlas/relief/' + z + '/' + x + '-' + y + '.webp';
      const { info, data } = await sharp(filename).raw().toBuffer({ resolveWithObject: true });
      assert.deepEqual([info.width, info.height, info.channels], [512, 512, 3]);
      let sum = 0;
      for (let row = 0; row < 512; row++) {
        const base = ((y * 512 + row) * 1024 * n + x * 512) * 3;
        for (let i = 0; i < 1536; i++) sum += Math.abs(data[row * 1536 + i] - ref[base + i]);
      }
      assert.ok(sum / data.length < 6, 'Large pixel error in ' + filename);
    }
  }
}
console.log('42 height tiles decode and align with the NOAA nodes.');
console.log('42 WebP tiles decode and match the correct global raster windows.');

// Check actual mesh vertices against the original source, including polar
// tiles and the sub-windows shared by the two finest zoom levels.
const southPole = grid.readInt16BE(2 * (2159 * 4320 + 2160));
for (let z = 0; z <= 4; z++) {
  const n = 2 ** z;
  for (const x of new Set([0, n, 2 * n - 1])) {
    for (const y of new Set([0, n - 1])) {
      const tile = { x, y, z };
      const w = reliefWindow(tile);
      const bytes = gunzipSync(
        await readFile('public/atlas/relief/' + w.z + '/' + w.x + '-' + w.y + '.height.gz'),
      );
      const nodes = new Int16Array(bytes.buffer, bytes.byteOffset, 513 * 513);
      const patch = patchGeometry(tile, nodes, southPole);
      patch.displace(30);
      for (const row of [0, 128]) {
        for (const col of [0, 128]) {
          const iy = ((y + row / 128) * 2160) / n;
          const ix = (((x + col / 128) * 2160) / n + 2160) % 4320;
          const expected = iy === 2160 ? southPole : grid.readInt16BE(2 * (iy * 4320 + ix));
          assert.equal(patch.height(col / 128, row / 128), expected);
          const pos = patch.geometry.attributes.position;
          const k = row * 129 + col;
          const r = Math.hypot(pos.getX(k), pos.getY(k), pos.getZ(k));
          assert.ok(Math.abs(r - (1 + (30 * expected) / radius)) < 1e-7);
        }
      }
      patch.geometry.dispose();
    }
  }
}
console.log('Displaced globe vertices match NOAA across five levels, both poles and the date line.');

// Synthetic flat quadrants independently verify the projected pixel orientation.
for (let row = 0; row < 2160; row++) {
  for (let col = 0; col < 4320; col++) {
    grid.writeInt16BE(-((row < 1080 ? 1000 : 3000) + (col < 2160 ? 0 : 1500)), 2 * (row * 4320 + col));
  }
}
const quadrants = renderGrid(grid);
for (const [x, y, d] of [
  [0, 0, 2500],
  [2160, 0, 1000],
  [0, 1080, 4500],
  [2160, 1080, 3000],
]) {
  const offset = 3 * (y * 4320 + x);
  assert.deepEqual([...quadrants.subarray(offset, offset + 3)], colorForDepth(d));
}
console.log('North, south, east and west are correctly oriented.');

const satellite = 'public/atlas/satellite/';
const manifest = JSON.parse(await readFile(satellite + 'ready.json', 'utf8'));
assert.equal(manifest.sha256, '926be7253be90a1fd57071a33afbfe7a712a2dfe0d5b5b4602bc5dfbcfdc2c89');
assert.equal(manifest.files.length, 682);
const checksums = new Map(manifest.files.map(([name, , digest]) => [name, digest]));
const jpeg = process.env.ABYSS_BLUE_MARBLE;
if (jpeg) assert.equal(createHash('sha256').update(await readFile(jpeg)).digest('hex'), manifest.sha256);
for (let z = 0; z <= 4; z++) {
  const rows = 2 ** z, width = 1024 * rows;
  const reference = jpeg && await sharp(jpeg).resize(width, width / 2).raw().toBuffer();
  const landmarks = [
    [24, 20, (r, g, b) => r > g && g > b && r > 130, 'Sahara'],
    [0, -140, (r, g, b) => b > r && b > g && r < 30, 'central Pacific'],
    [-80, 80, (r, g, b) => Math.min(r, g, b) > 140, 'Antarctica'],
  ];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < rows * 2; x++) {
      const name = z + '/' + x + '-' + y + '.webp';
      const file = await readFile(satellite + name);
      assert.equal(createHash('sha256').update(file).digest('hex'), checksums.get(name), name);
      const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
      assert.deepEqual([info.width, info.height, info.channels], [512, 512, 3]);
      for (const [lat, lon, valid, label] of landmarks) {
        const u = Math.floor((lon + 180) * width / 360) - 512 * x;
        const v = Math.floor((90 - lat) * width / 360) - 512 * y;
        if (u < 0 || v < 0 || u >= 512 || v >= 512) continue;
        const i = (512 * v + u) * 3;
        assert.ok(valid(data[i], data[i + 1], data[i + 2]), label + ' registration at ' + name);
      }
      if (reference) {
        let error = 0;
        for (let v = 0; v < 512; v += 8) {
          const base = ((y * 512 + v) * width + x * 512) * 3;
          for (let u = 0; u < 512 * 3; u += 24)
            for (let k = 0; k < 3; k++)
              error += Math.abs(reference[base + u + k] - data[v * 1536 + u + k]);
        }
        assert.ok(error / (64 * 64 * 3) < 12, 'Satellite raster mismatch at ' + name);
      }
    }
  }
}
console.log('All 682 Blue Marble tiles passed checksums, decoding and geographic registration.');
