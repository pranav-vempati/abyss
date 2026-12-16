import { prepareSatellite } from './satellite.mjs';
// Reproduce the map pyramid and local fallback from NOAA's original ETOPO5.DAT.
import { mkdir, readFile, writeFile, rm, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { writeRelief, heightTile } from './relief.mjs';

const SOURCE = 'https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO5/TOPO/ETOPO5/ETOPO5.DAT';
const EXPECTED_SHA256 = '471d3dd534144aa9a6551fe3e76320a06a45dade6fd8d45f7d6ad981d59f93c3';
const ROWS = 2160,
  COLS = 4320,
  BLOCK = 360;
const output = fileURLToPath(new URL('../public/atlas/etopo5/', import.meta.url));

await mkdir(path.join(output, '..'), { recursive: true });
const catalog = gunzipSync(await readFile(new URL('../lib/atlas/catalog.json.gz', import.meta.url)));
await writeFile(path.join(output, '../catalog.json'), catalog);

const relief = path.join(output, '../relief');
const automatic = process.argv[2] === '--if-needed';
const manifest = path.join(relief, 'ready.json');
const hash = createHash('sha256').update(EXPECTED_SHA256);
for (const source of [import.meta.url, './relief.mjs', '../lib/atlas/depth.mjs']) {
  hash.update(await readFile(new URL(source, import.meta.url)));
}
const signature = hash.digest('hex');

async function isReady() {
  try {
    const saved = JSON.parse(await readFile(manifest, 'utf8'));
    if (saved.signature !== signature || saved.files.length !== 156) return false;
    const checks = await Promise.all(
      saved.files.map(async ([file, size]) => (await stat(path.join(relief, file))).size === size),
    );
    return checks.every(Boolean);
  } catch {
    return false;
  }
}

await prepareSatellite();
if (automatic && (process.env.ABYSS_SKIP_DATA === '1' || (await isReady()))) process.exit(0);

async function loadGrid() {
  if (!automatic && process.argv[2]) return readFile(process.argv[2]);
  console.log('Downloading ETOPO5 from NOAA (~18.7 MB)…');
  const response = await fetch(SOURCE, { signal: AbortSignal.timeout(180000) });
  if (!response.ok) throw new Error('NOAA download failed (HTTP ' + response.status + ')');
  return Buffer.from(await response.arrayBuffer());
}
let data;
try {
  data = await loadGrid();
} catch (error) {
  if (!automatic) throw error;
  console.warn(
    'NOAA download unavailable. Run npm run data:prepare to enable bathymetry and local fallback.',
    error.message,
  );
  process.exit(0);
}
const digest = createHash('sha256').update(data).digest('hex');
if (data.length !== 2 * ROWS * COLS || digest !== EXPECTED_SHA256) {
  throw new Error(
    'Unexpected ETOPO5 file size or checksum. Verify the original NOAA data before generating tiles.',
  );
}
await rm(manifest, { force: true });
const files = [];
await mkdir(output, { recursive: true });
for (let blockY = 0; blockY < ROWS / BLOCK; blockY++) {
  for (let blockX = 0; blockX < COLS / BLOCK; blockX++) {
    const tile = Buffer.alloc(2 * BLOCK * BLOCK);
    for (let row = 0; row < BLOCK; row++) {
      const start = 2 * ((blockY * BLOCK + row) * COLS + blockX * BLOCK);
      data.copy(tile, row * BLOCK * 2, start, start + BLOCK * 2);
    }
    const dest = path.join(output, blockY + '-' + blockX + '.bin');
    await writeFile(dest, tile);
    files.push([path.relative(relief, dest), tile.length]);
  }
}
await writeRelief(data, relief);
for (let z = 0; z <= 2; z++) {
  for (let x = 0; x < 2 ** (z + 1); x++) {
    for (let y = 0; y < 2 ** z; y++) {
      const file = z + '/' + x + '-' + y + '.webp';
      const terrain = file.replace('.webp', '.height.gz');
      const packed = gzipSync(heightTile(data, z, x, y));
      await writeFile(path.join(relief, terrain), packed);
      files.push([terrain, packed.length]);
      files.push([file, (await stat(path.join(relief, file))).size]);
    }
  }
}
await writeFile(manifest, JSON.stringify({ signature, files }));
console.log(
  'Prepared 42 relief images, 42 height grids and 72 ETOPO5 backup tiles. Original SHA-256: ' + digest,
);
