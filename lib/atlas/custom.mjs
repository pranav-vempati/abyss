import * as L from 'leaflet';
import { drawTerrain } from './terrain.mjs';
import { tileCache } from './geo.mjs';

const load = tileCache(async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw Error('Terrain missing');
  let bytes = await res.arrayBuffer();
  if (
    new Uint8Array(bytes)[0] === 31 &&
    new Uint8Array(bytes)[1] === 139 &&
    bytes.byteLength !== 513 * 513 * 2
  ) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    bytes = await new Response(stream).arrayBuffer();
  }
  if (bytes.byteLength !== 513 * 513 * 2) throw Error('Truncated tile');
  return new Int16Array(bytes);
}, 36);

export function terrainLayer(options, style) {
  const layer = L.gridLayer({ ...options, className: 'terrain' });
  layer.createTile = ({ x, y, z }, done) => {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 512;
    load('/atlas/relief/' + z + '/' + x + '-' + y + '.height.gz')
      .then((nodes) => {
        if (!tile.isConnected) return;
        drawTerrain(tile, nodes, z, style);
        done(null, tile);
      })
      .catch((error) => {
        if (tile.isConnected) done(error, tile);
      });
    return tile;
  };
  return layer;
}
