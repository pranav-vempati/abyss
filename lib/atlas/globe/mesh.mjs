import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { direction, radius, reliefWindow, fromTile, clamp } from './math.mjs';

// A patch has its own vertices at both edges. Neighboring patches use identical
// samples at those edges, including the ±180° seam. Collapse each pole to one
// radius because the last ETOPO5 row does not sample the exact South Pole.
export function patchGeometry(tile, nodes, southPole) {
  const { left, top, width } = reliefWindow(tile);
  const n = nodes ? 128 : Math.max(16, 128 >> tile.z);
  const stride = n + 1;
  const positions = new Float32Array(stride * stride * 3);
  const uv = new Float32Array(stride * stride * 2);
  const heights = new Int16Array(stride * stride);
  const indices = new Uint16Array(6 * n * n);
  const normal = new Vector3();
  let i = 0;
  for (let row = 0; row <= n; row++) {
    for (let col = 0; col <= n; col++) {
      const k = row * stride + col;
      const u = col / n,
        v = row / n;
      const { lat, lon } = fromTile(tile, u, v);
      direction(lat, lon, normal).toArray(positions, k * 3);
      uv[k * 2] = u;
      uv[k * 2 + 1] = 1 - v;
      if (nodes) {
        const node = (top + v * width) * 513 + left + u * width;
        heights[k] = lat === -90 ? (southPole ?? nodes[node]) : nodes[node];
      }
      if (row < n && col < n) {
        indices[i++] = k;
        indices[i++] = k + stride;
        indices[i++] = k + 1;
        indices[i++] = k + 1;
        indices[i++] = k + stride;
        indices[i++] = k + stride + 1;
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions.slice(), 3));
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  geometry.setIndex(new BufferAttribute(indices, 1));
  let factor;
  function displace(exaggeration) {
    if (exaggeration === factor) return;
    factor = exaggeration;
    const pos = geometry.attributes.position;
    for (let k = 0; k < heights.length; k++) {
      const r = 1 + (heights[k] * factor) / radius;
      pos.setXYZ(k, positions[3 * k] * r, positions[3 * k + 1] * r, positions[3 * k + 2] * r);
    }
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  }
  // Match the two triangles in each cell, including the diagonal split.
  function height(u, v) {
    const x = clamp(u, 0, 1) * n,
      y = clamp(v, 0, 1) * n;
    const col = Math.min(n - 1, Math.floor(x)),
      row = Math.min(n - 1, Math.floor(y));
    const k = row * stride + col,
      a = x - col,
      b = y - row;
    return a + b <= 1
      ? heights[k] * (1 - a - b) + heights[k + 1] * a + heights[k + stride] * b
      : heights[k + stride + 1] * (a + b - 1) + heights[k + 1] * (1 - b) + heights[k + stride] * (1 - a);
  }
  return { geometry, displace, height };
}
