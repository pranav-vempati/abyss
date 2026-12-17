import { stops, positionForDepth } from './depth.mjs';

export const palettes = {
  Ocean: stops.map((s) => s.color),
  Contrast: ['#fffbc1', '#ffdd63', '#94e58e', '#23c8b6', '#248bbf', '#524095', '#341455', '#080916'],
  Grayscale: ['#fafafa', '#dedede', '#c1c1c1', '#999999', '#777777', '#565656', '#343434', '#111111'],
};

export function ramp(palette) {
  return (
    'linear-gradient(to right, ' +
    stops.map((s, i) => palettes[palette][i] + ' ' + s.position + '%').join(', ') +
    ')'
  );
}

const tables = new Map();
export function lookupTable(name) {
  if (tables.has(name)) return tables.get(name);
  const colors = palettes[name].map((hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16)));
  const table = new Uint8ClampedArray(12001 * 3);
  for (let d = 0; d <= 12000; d++) {
    const p = positionForDepth(d);
    const i = stops.findIndex((s) => s.position >= p);
    const t = i ? (p - stops[i - 1].position) / (stops[i].position - stops[i - 1].position) : 1;
    for (let k = 0; k < 3; k++) table[d * 3 + k] = colors[Math.max(0, i - 1)][k] * (1 - t) + colors[i][k] * t;
  }
  tables.set(name, table);
  return table;
}

// Input nodes are clockwise from top left. Resolve saddle cells using the center.
export function isolines(a, b, c, d, level) {
  const edges = [];
  if (a < level !== b < level) edges.push([(level - a) / (b - a), 0]);
  if (b < level !== c < level) edges.push([1, (level - b) / (c - b)]);
  if (c < level !== d < level) edges.push([(level - d) / (c - d), 1]);
  if (d < level !== a < level) edges.push([0, (level - a) / (d - a)]);
  if (edges.length === 4 && (a + b + c + d) / 4 < level !== a < level) edges.unshift(edges.pop());
  return edges;
}

// Adjacent 512px tiles share the last row and column of 513 elevation nodes.
export function drawTerrain(canvas, nodes, z, { palette, shade, interval, contoursOnly = false }, crop) {
  const ctx = canvas.getContext('2d');
  const image = contoursOnly ? null : ctx.createImageData(512, 512);
  const colors = contoursOnly ? null : lookupTable(palette);
  const data = image?.data;
  const { left, top, width } = crop ?? { left: 0, top: 0, width: 512 };
  const scale = 512 / width;
  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(-left, -top);
  ctx.beginPath();
  let i = 0;
  // The globe redraws contours at the imagery tile scale. Include a margin
  // so both sides of a line meet when its center sits on a tile boundary.
  for (let y = Math.max(0, top - 1); y < Math.min(512, top + width + 1); y++)
    for (let x = Math.max(0, left - 1); x < Math.min(512, left + width + 1); x++) {
      const n = y * 513 + x;
      const a = -nodes[n],
        b = -nodes[n + 1],
        c = -nodes[n + 514],
        d = -nodes[n + 513];
      if (data) {
        const depth = Math.min(12000, Math.max(0, Math.round((a + b + c + d) / 4)));
        const light = (Math.tanh((a - c) / (380 * 2 ** (2 - z))) * Math.min(1, depth / 600) * shade) / 100;
        for (let k = 0; k < 3; k++) data[i++] = colors[3 * depth + k] * (1 + light * 0.46) + light * 19;
        data[i++] = 255;
      }
      if (interval) {
        const low = Math.max(interval, Math.ceil(Math.min(a, b, c, d) / interval) * interval);
        const high = Math.max(a, b, c, d);
        for (let level = low; level <= high; level += interval) {
          const edges = isolines(a, b, c, d, level);
          for (let j = 0; j < edges.length; j += 2) {
            ctx.moveTo(x + edges[j][0], y + edges[j][1]);
            ctx.lineTo(x + edges[j + 1][0], y + edges[j + 1][1]);
          }
        }
      }
    }
  if (!contoursOnly) ctx.putImageData(image, 0, 0);
  if (interval) {
    ctx.strokeStyle = 'rgba(5,20,35,.45)';
    ctx.lineWidth = 1.95 / scale;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(245,255,255,.8)';
    ctx.lineWidth = 0.95 / scale;
    ctx.stroke();
  }
  ctx.restore();
}
