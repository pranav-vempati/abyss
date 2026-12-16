import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { colorForDepth } from '../lib/atlas/depth.mjs';

const width = 4320,
  height = 2160;
const raw = { width, height, channels: 3 };
const palette = Array.from({ length: 12001 }, (_, d) => colorForDepth(d));

// Rotate from NOAA's 0° origin to Leaflet's western edge at 180° W.
// Average the surrounding nodes for pixel centers. Wrap across Greenwich
// and repeat the last row at the missing South Pole.
export function renderGrid(data) {
  const pixels = Buffer.alloc(width * height * 3);
  let index = 0;
  for (let y = 0; y < height; y++) {
    const row = y * width,
      next = Math.min(height - 1, y + 1) * width;
    for (let x = 0; x < width; x++) {
      const west = (x + width / 2) % width,
        east = (west + 1) % width;
      const a = data.readInt16BE(2 * (row + west));
      const b = data.readInt16BE(2 * (row + east));
      const c = data.readInt16BE(2 * (next + west));
      const d = data.readInt16BE(2 * (next + east));
      const depth = Math.max(0, Math.min(12000, Math.round(-(a + b + c + d) / 4)));
      // Bounded, illustrative northwest lighting, subdued on shallow shelves.
      const light = Math.tanh((d - a) / 380) * Math.min(1, depth / 600);
      const color = palette[depth];
      for (let channel = 0; channel < 3; channel++) {
        pixels[index++] = Math.max(
          0,
          Math.min(255, Math.round(color[channel] * (1 + light * 0.46) + light * 19)),
        );
      }
    }
  }
  return pixels;
}

// Each 512px image covers a 256 CSS-pixel EPSG:4326 Leaflet tile.
// Resize the full world before cutting tiles to avoid seams at their edges.
export async function writeRelief(data, directory) {
  const pixels = renderGrid(data);
  for (let z = 0; z <= 2; z++) {
    const rows = 2 ** z,
      columns = 2 * rows;
    const { data: level, info } = await sharp(pixels, { raw })
      .resize(columns * 512, rows * 512)
      .raw()
      .toBuffer({ resolveWithObject: true });
    const folder = path.join(directory, String(z));
    await mkdir(folder, { recursive: true });
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        await sharp(level, { raw: info })
          .extract({ left: x * 512, top: y * 512, width: 512, height: 512 })
          .webp({ quality: 92, effort: 4 })
          .toFile(path.join(folder, x + '-' + y + '.webp'));
      }
    }
  }
}

// Sample signed elevation at tile corners in geographic coordinates.
// A shared grid index makes the eastern/southern borders identical across tiles.
export function heightTile(grid, z, x, y) {
  const result = Buffer.alloc(513 * 513 * 2);
  const step = height / (512 * 2 ** z);
  for (let j = 0; j <= 512; j++) {
    const row = Math.min(height - 1, (512 * y + j) * step);
    const r0 = Math.floor(row),
      r1 = Math.min(height - 1, r0 + 1),
      fy = row - r0;
    for (let i = 0; i <= 512; i++) {
      const column = ((512 * x + i) * step + width / 2) % width;
      const c0 = Math.floor(column),
        c1 = (c0 + 1) % width,
        fx = column - c0;
      const top =
        grid.readInt16BE(2 * (r0 * width + c0)) * (1 - fx) + grid.readInt16BE(2 * (r0 * width + c1)) * fx;
      const bottom =
        grid.readInt16BE(2 * (r1 * width + c0)) * (1 - fx) + grid.readInt16BE(2 * (r1 * width + c1)) * fx;
      result.writeInt16LE(Math.round(top * (1 - fy) + bottom * fy), 2 * (j * 513 + i));
    }
  }
  return result;
}
