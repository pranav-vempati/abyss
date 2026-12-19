import { Frustum, Matrix4, Sphere, CanvasTexture, ShaderMaterial, Mesh } from 'three';
import { direction, fromTile, radius, tileAt } from './math.mjs';
import { patchGeometry } from './mesh.mjs';
import { composer } from './textures.mjs';

// Input raster values are already display RGB. Light only the slopes and
// limb so the center retains the map palette, including the grayscale option.
const vertexShader = `
  varying vec2 tex;
  varying vec3 radial, slope, eye;
  void main(){
    tex = uv;
    vec4 p = modelViewMatrix * vec4(position, 1.0);
    radial = normalMatrix * normalize(position);
    slope = normalMatrix * normal;
    eye = -p.xyz;
    gl_Position = projectionMatrix * p;
  }
`;
const fragmentShader = `
  uniform sampler2D atlas;
  uniform float shade;
  varying vec2 tex;
  varying vec3 radial, slope, eye;
  void main(){
    vec3 albedo = texture2D(atlas, tex).rgb;
    vec3 up = normalize(radial);
    float limb = 1.0 - clamp(dot(up,normalize(eye)),0.0,1.0);
    vec3 sun = normalize(vec3(-0.55,0.68,0.45));
    float relief = dot(normalize(slope)-up,sun);
    float light = 1.0 + clamp(relief * shade,-0.55,0.35) - 0.26*limb*limb;
    gl_FragColor = vec4(albedo*light + vec3(0.08,0.30,0.42)*pow(limb,5.0),1.0);
  }
`;

const index = ({ z, x, y }) => z + '/' + x + '-' + y;
function cap(tile, u, v, width) {
  const { lat, lon } = fromTile(tile, u + width / 2, v + width / 2);
  const normal = direction(lat, lon);
  const angle = Math.max(
    ...[v, v + width].map((row) => {
      const corner = fromTile(tile, u, row);
      return normal.angleTo(direction(corner.lat, corner.lon));
    }),
  );
  return { normal, angle };
}
const levels = Array.from({ length: 5 }, (_, z) => {
  const n = 2 ** z,
    list = [];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < 2 * n; x++) {
      const tile = { z, x, y };
      list.push({ ...tile, ...cap(tile, 0, 0, 1), id: index(tile) });
    }
  return list;
});

// A conservative spherical cap around each tile encloses its entire relief.
// Test both the camera frustum and horizon. Keep the two root tiles resident.
export function visible(camera, level, exaggeration) {
  if (level < 2) return levels[level];
  const clip = new Frustum().setFromProjectionMatrix(
    new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  );
  const padding = (12000 * exaggeration) / radius;
  const horizon =
    Math.acos(Math.min(1, (1 - padding) / camera.position.length())) +
    Math.acos((1 - padding) / (1 + padding));
  const sphere = new Sphere();
  function intersects({ normal, angle }) {
    if (normal.angleTo(camera.position) > horizon + angle + 1e-6) return false;
    sphere.center.copy(normal).multiplyScalar(Math.cos(angle));
    sphere.radius = Math.sin(angle) + padding + 1e-5;
    return clip.intersectsSphere(sphere);
  }
  return levels[level].filter((tile) => {
    if (!intersects(tile)) return false;
    // Four-by-four subcaps tighten the bound for grazing views and polar tiles.
    tile.bounds ??= Array.from({ length: 16 }, (_, i) => cap(tile, (i % 4) / 4, Math.floor(i / 4) / 4, 0.25));
    return tile.bounds.some(intersects);
  });
}

function makeTile(tile, { surface, nodes, southPole }, style) {
  const texture = new CanvasTexture(surface);
  texture.anisotropy = 2;
  const patch = patchGeometry(tile, nodes, southPole);
  const material = new ShaderMaterial({
    uniforms: { atlas: { value: texture }, shade: { value: style.terrain ? style.shade / 150 : 0 } },
    vertexShader,
    fragmentShader,
  });
  const mesh = new Mesh(patch.geometry, material);
  mesh.userData.tile = tile;
  mesh.frustumCulled = false;
  return {
    ...patch,
    mesh,
    dispose() {
      texture.dispose();
      patch.geometry.dispose();
      material.dispose();
    },
  };
}

export function globeTiles(scene, refresh, onError) {
  const cache = new Map(),
    pending = new Set();
  let draw = [],
    wanted = new Set();
  let style,
    signature,
    compose,
    generation = 0,
    failed = false,
    running = 0;
  function reset() {
    generation++;
    for (const item of cache.values()) item.dispose();
    cache.clear();
    scene.clear();
    draw = [];
    pending.clear();
    wanted.clear();
  }
  function configure(next) {
    const key = [
      next.depth,
      next.satellite,
      next.interval,
      next.palette,
      next.shade,
      next.opacity,
      next.terrain,
    ].join('/');
    style = next;
    if (key === signature) return;
    signature = key;
    failed = false;
    reset();
    compose = composer(next);
  }
  async function load(tile) {
    const id = tile.id,
      epoch = generation;
    running++;
    pending.add(id);
    const current = () => epoch === generation && wanted.has(id) && !failed;
    try {
      const data = await compose(tile, current);
      if (data && current()) cache.set(id, makeTile(tile, data, style));
    } catch (err) {
      if (current()) {
        failed = true;
        onError(err.message);
      }
    } finally {
      running--;
      if (epoch === generation) pending.delete(id);
      refresh();
    }
  }
  // Install a whole visible level together. Mixing resolutions on a displaced
  // surface produces cracks and ambiguous intersections at shared edges.
  function update(camera, zoom) {
    const factor = style.terrain ? style.exaggeration : 0;
    const target = zoom < 1.15 ? 1 : zoom < 2.7 ? 2 : zoom < 4 ? 3 : 4;
    let active = [],
      level = -1,
      desired = 0;
    wanted = new Set();
    let queue = [];
    const limit = 36;
    for (let z = 0; z <= target; z++) {
      const group = visible(camera, z, factor);
      if (!group.length || group.length > limit) break;
      desired = z;
      const missing = [];
      for (const tile of group) {
        if (!cache.has(tile.id)) missing.push(tile);
        else {
          const item = cache.get(tile.id);
          cache.delete(tile.id);
          cache.set(tile.id, item);
        }
      }
      if (!missing.length) {
        active = group;
        level = z;
        queue = [];
      } else if (!queue.length) queue = group;
    }
    // Only request one refinement at a time and bound work after fast camera moves.
    for (const t of [...levels[0], ...levels[1], ...active, ...queue]) wanted.add(t.id);
    if (!failed)
      for (const tile of queue) {
        if (running >= 4) break;
        if (!cache.has(tile.id) && !pending.has(tile.id)) void load(tile);
      }
    const next = active.map((t) => cache.get(t.id));
    for (const item of draw) if (!next.includes(item)) scene.remove(item.mesh);
    for (const item of next) {
      item.displace(factor);
      if (item.mesh.parent !== scene) scene.add(item.mesh);
    }
    draw = next;
    for (const [id, item] of cache) {
      if (cache.size <= 48) break;
      if (wanted.has(id)) continue;
      item.dispose();
      cache.delete(id);
    }
    return { level, ready: level === desired && !failed, count: draw.length };
  }
  function height(p) {
    if (!style.terrain || !draw.length) return 0;
    const q = tileAt(p, draw[0].mesh.userData.tile.z);
    return cache.get(index(q))?.height(q.u, q.v) ?? 0;
  }
  return { configure, update, height, dispose: reset };
}
