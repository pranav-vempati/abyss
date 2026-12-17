import { tileCache } from './geo.mjs';

export const loadHeights = tileCache(async (url) => {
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
