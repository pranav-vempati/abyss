import * as L from 'leaflet';

const url = '/atlas/satellite/{z}/{x}-{y}.webp';

// The mask uses the same projected paths as the coastline overlay. Draw each
// polygon independently to preserve holes and avoid cancelling adjacent land.
export function imageryLayer(settings, polygons, hybrid) {
  const options = {
    ...settings,
    className: 'satellite' + (hybrid ? ' hybrid' : ''),
    zIndex: hybrid ? 2 : 0,
    maxNativeZoom: 4,
  };
  if (!hybrid) return L.tileLayer(url, options);

  const layer = L.gridLayer(options);
  layer.createTile = ({ x, y, z }, done) => {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 512;
    const ctx = tile.getContext('2d');
    const span = 180 / 2 ** z;
    const west = x * span - 180, top = y * span - 90;
    ctx.save();
    ctx.scale(512 / span, 512 / span);
    ctx.translate(-west, -top);
    let hasLand = false;
    for (const p of polygons) {
      if (p.left > west + span || p.right < west || p.top > top + span || p.bottom < top) continue;
      ctx.fill(p.path, 'evenodd');
      hasLand = true;
    }
    ctx.restore();
    if (!hasLand) {
      queueMicrotask(() => done(null, tile));
      return tile;
    }
    const image = new Image();
    image.onload = () => {
      if (!tile.isConnected) return;
      ctx.globalCompositeOperation = 'source-in';
      ctx.drawImage(image, 0, 0);
      done(null, tile);
    };
    image.onerror = () => {
      if (tile.isConnected) done(Error('NASA tile unavailable'), tile);
    };
    image.src = L.Util.template(url, { z, x, y });
    return tile;
  };
  return layer;
}
