// Reproduce the optional local fallback from NOAA's original ETOPO5.DAT.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const SOURCE = 'https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO5/TOPO/ETOPO5/ETOPO5.DAT';
const EXPECTED_SHA256 = '471d3dd534144aa9a6551fe3e76320a06a45dade6fd8d45f7d6ad981d59f93c3';
const ROWS = 2160, COLS = 4320, BLOCK = 360;
const output = fileURLToPath(new URL('../public/atlas/etopo5/', import.meta.url));

async function loadGrid() {
  if (process.argv[2]) return readFile(process.argv[2]);
  console.log('Downloading ETOPO5 from NOAA (~18.7 MB)…');
  const response = await fetch(SOURCE, { signal: AbortSignal.timeout(180000) });
  if (!response.ok) throw new Error('NOAA download failed (HTTP ' + response.status + ')');
  return Buffer.from(await response.arrayBuffer());
}
const data = await loadGrid();
const digest = createHash('sha256').update(data).digest('hex');
if (data.length !== 2 * ROWS * COLS || digest !== EXPECTED_SHA256) {
  throw new Error('Unexpected ETOPO5 file size or checksum. Verify the original NOAA data before generating tiles.');
}
await mkdir(output, { recursive: true });
for (let blockY = 0; blockY < ROWS / BLOCK; blockY++) {
  for (let blockX = 0; blockX < COLS / BLOCK; blockX++) {
    const tile = Buffer.alloc(2 * BLOCK * BLOCK);
    for (let row = 0; row < BLOCK; row++) {
      const start = 2 * ((blockY * BLOCK + row) * COLS + blockX * BLOCK);
      data.copy(tile, row * BLOCK * 2, start, start + BLOCK * 2);
    }
    await writeFile(path.join(output, blockY + '-' + blockX + '.bin'), tile);
  }
}
console.log('Prepared 72 ETOPO5 backup tiles. Original SHA-256: ' + digest);
