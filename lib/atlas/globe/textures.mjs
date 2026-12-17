import { tileCache } from '../geo.mjs';
import { landPolygons } from '../geography.mjs';
import { loadHeights } from '../heights.mjs';
import { drawTerrain } from '../terrain.mjs';
import { reliefWindow } from './math.mjs';

function canvas() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  return c;
}
async function image(url) {
  const img = new Image();
  img.src = url;
  await img.decode();
  if (img.naturalWidth !== 512 || img.naturalHeight !== 512) throw Error('Unexpected atlas image');
  return img;
}

function land(tile) {
  const span = 180 / 2 ** tile.z,
    west = tile.x * span - 180,
    top = tile.y * span - 90;
  const polygons = landPolygons().filter(
    (p) => p.left <= west + span && p.right >= west && p.top <= top + span && p.bottom >= top,
  );
  return { polygons, span, west, top };
}

function drawLand(ctx, { polygons, span, west, top }, imagery, satelliteOnly) {
  if (!polygons.length) return;
  ctx.save();
  const scale = 512 / span;
  ctx.scale(scale, scale);
  ctx.translate(-west, -top);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 0.85 / scale;
  ctx.fillStyle = '#365862';
  ctx.strokeStyle = imagery ? '#effcfa66' : '#8bacaf';
  if (!satelliteOnly) for (const p of polygons) ctx.fill(p.path, 'evenodd');
  if (imagery && !satelliteOnly) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-in';
    ctx.resetTransform();
    ctx.drawImage(imagery, 0, 0);
    ctx.restore();
  }
  for (const p of polygons) ctx.stroke(p.path);
  ctx.restore();
}

// One composer per style. Sibling imagery tiles reuse their decoded NOAA
// parent, including the exact same marching-squares strokes as Leaflet.
export function composer(style) {
  const { satellite, depth, interval, terrain } = style;
  const contoursOnly = satellite && !depth && interval > 0;
  const relief = tileCache(async (path) => {
    let nodes, color;
    const custom = depth && (style.palette !== 'Ocean' || style.shade !== 100);
    if (terrain || custom || (interval && (depth || satellite)))
      nodes = await loadHeights(path + '.height.gz');
    if (custom) {
      color = canvas();
      drawTerrain(color, nodes, Number(path.split('/').at(-2)), { ...style, interval: 0 });
    } else if (depth) color = await image(path + '.webp');
    return { nodes, color };
  }, 12);

  return async (tile, current) => {
    const w = reliefWindow(tile);
    const area = land(tile);
    const file = '/atlas/relief/' + w.z + '/' + w.x + '-' + w.y;
    // Every meridian meets at one vertex. The source lacks a South Pole row.
    // Use the antimeridian sample from the already cached root for every level.
    const [{ color, nodes }, picture, southPole] = await Promise.all([
      relief(file).catch((cause) => {
        throw Error('relief', { cause });
      }),
      satellite && (!depth || area.polygons.length)
        ? image('/atlas/satellite/' + tile.z + '/' + tile.x + '-' + tile.y + '.webp').catch((cause) => {
            throw Error('imagery', { cause });
          })
        : null,
      terrain && tile.y === 2 ** tile.z - 1
        ? loadHeights('/atlas/relief/0/0-0.height.gz')
            .then((root) => root[512 * 513])
            .catch((cause) => {
              throw Error('relief', { cause });
            })
        : null,
    ]);
    if (!current()) return null;
    const surface = canvas(),
      ctx = surface.getContext('2d');
    ctx.fillStyle = '#0c2c3d';
    ctx.fillRect(0, 0, 512, 512);
    if (picture && !depth) ctx.drawImage(picture, 0, 0);
    if (color) {
      ctx.globalAlpha = contoursOnly ? 1 : style.opacity / 100;
      ctx.drawImage(color, w.left, w.top, w.width, w.width, 0, 0, 512, 512);
      ctx.globalAlpha = 1;
    }
    if (interval && (depth || satellite)) {
      const contours = canvas();
      drawTerrain(contours, nodes, w.z, { ...style, contoursOnly: true }, w);
      ctx.globalAlpha = contoursOnly ? 1 : style.opacity / 100;
      ctx.drawImage(contours, 0, 0);
      ctx.globalAlpha = 1;
    }
    if (picture && depth) {
      const mask = canvas();
      drawLand(mask.getContext('2d'), area, picture, false);
      ctx.drawImage(mask, 0, 0);
    } else drawLand(ctx, area, picture, satellite && !depth);
    return { surface, nodes: terrain ? nodes : null, southPole };
  };
}
