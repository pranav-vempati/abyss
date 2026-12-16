import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { gunzipSync } from 'node:zlib';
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
