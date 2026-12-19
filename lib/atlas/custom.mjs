import * as L from 'leaflet';
import { drawTerrain } from './terrain.mjs';
import { loadHeights } from './heights.mjs';

export function terrainLayer(options, style) {
  const layer = L.gridLayer({ ...options, className: 'terrain' });
  layer.createTile = ({ x, y, z }, done) => {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 512;
    loadHeights('/atlas/relief/' + z + '/' + x + '-' + y + '.height.gz')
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
