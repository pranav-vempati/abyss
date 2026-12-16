// NASA Blue Marble Next Generation, August 2004 base map. See DATA.md.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';

const source = 'https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-base/august/world.200408.3x21600x10800.jpg';
const expected = '926be7253be90a1fd57071a33afbfe7a712a2dfe0d5b5b4602bc5dfbcfdc2c89';
const output = fileURLToPath(new URL('../public/atlas/satellite/', import.meta.url));
const automatic = process.argv[2] === '--if-needed';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const signature = sha(await readFile(new URL(import.meta.url)));
const size = 512;
const count = 682;

async function ready() {
  try {
    const saved = JSON.parse(await readFile(path.join(output, 'ready.json'), 'utf8'));
    if (saved.signature !== signature || saved.files.length !== count) return false;
    for (const [file, length] of saved.files)
      if ((await stat(path.join(output, file))).size !== length) return false;
    return true;
  } catch {
    return false;
  }
}

async function download() {
  const response = await fetch(source, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw Error('NASA returned HTTP ' + response.status);
  return Buffer.from(await response.arrayBuffer());
}

export async function prepareSatellite() {
  if (automatic && (process.env.ABYSS_SKIP_DATA === '1' || (await ready()))) return;
  const file = process.env.ABYSS_BLUE_MARBLE;
  let jpeg;
  try {
    jpeg = file ? await readFile(file) : await download();
  } catch (error) {
    if (!automatic || file) throw error;
    console.warn('NASA imagery unavailable. Run npm run data:satellite to retry.', error.message);
    return;
  }
  if (sha(jpeg) !== expected) throw Error('Unexpected NASA Blue Marble SHA-256. Check the original JPEG.');
  const info = await sharp(jpeg).metadata();
  if (info.width !== 21600 || info.height !== 10800) throw Error('Invalid NASA image dimensions.');

  // Resize the entire world before slicing so each tile uses the same filter at its edges.
  const stage = path.join(output, '..', 'satellite-tmp-' + process.pid);
  const files = [];
  try {
    for (let z = 0; z <= 4; z++) {
      const rows = 2 ** z, width = rows * 2 * size;
      await mkdir(path.join(stage, String(z)), { recursive: true });
      const pixels = await sharp(jpeg).resize(width, width / 2).removeAlpha().raw().toBuffer();
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < 2 * rows; x++) {
          const tile = Buffer.allocUnsafe(size * size * 3);
          for (let i = 0; i < size; i++) {
            const offset = ((y * size + i) * width + x * size) * 3;
            pixels.copy(tile, i * size * 3, offset, offset + size * 3);
          }
          const name = z + '/' + x + '-' + y + '.webp';
          const image = await sharp(tile, { raw: { width: size, height: size, channels: 3 } })
            .webp({ quality: 86, effort: 3 }).toBuffer();
          await writeFile(path.join(stage, name), image);
          files.push([name, image.length, sha(image)]);
        }
      }
    }
    await writeFile(path.join(stage, 'ready.json'), JSON.stringify({ signature, source, sha256: expected, files }));
    await rm(output, { recursive: true, force: true });
    await rename(stage, output);
    console.log('Prepared ' + files.length + ' Blue Marble tiles. Original SHA-256: ' + expected);
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await prepareSatellite();
