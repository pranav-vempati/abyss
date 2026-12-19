// One world unit is the mean Earth radius. +Y is north, +Z is Greenwich,
// and +X is 90° east. Image rows run southward from the North Pole.
import { Vector3 } from 'three';
import { wrap } from '../geo.mjs';

export const radius = 6371008.8;
export const radians = Math.PI / 180;
export const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
export function direction(lat, lon, out = new Vector3()) {
  const a = lat * radians,
    b = lon * radians;
  const c = Math.abs(lat) === 90 ? 0 : Math.cos(a);
  return out.set(c * Math.sin(b), Math.sin(a), c * Math.cos(b));
}

export function coordinate(v) {
  return {
    lat: Math.atan2(v.y, Math.hypot(v.x, v.z)) / radians,
    lon: wrap(Math.atan2(v.x, v.z) / radians),
  };
}

export function tileAt({ lat, lon }, z) {
  const rows = 2 ** z;
  const column = ((wrap(lon) + 180) * rows) / 180;
  const row = ((90 - lat) * rows) / 180;
  const x = Math.min(2 * rows - 1, Math.floor(column));
  const y = Math.min(rows - 1, Math.floor(row));
  return { x, y, z, u: column - x, v: row - y };
}

export function fromTile({ x, y, z }, u, v) {
  const span = 180 / 2 ** z;
  return { lat: 90 - (y + v) * span, lon: wrap((x + u) * span - 180) };
}

// Blue Marble has two more levels than the elevation pyramid. Both textures
// and mesh vertices address exactly the same sub-window of the parent.
export function reliefWindow({ x, y, z }) {
  const level = Math.min(2, z);
  const ratio = 2 ** (z - level),
    width = 512 / ratio;
  return {
    x: Math.floor(x / ratio),
    y: Math.floor(y / ratio),
    z: level,
    left: (x % ratio) * width,
    top: (y % ratio) * width,
    width,
  };
}

// Keep the eye outside all plausible relief. At very high zoom, narrow the
// field of view instead of letting the eye travel through a nearby summit.
export function setCamera(
  camera,
  center,
  zoom,
  { tilt, bearing, terrain, exaggeration },
  aspect,
  height = 0,
) {
  const up = direction(center.lat, center.lon);
  const east = direction(0, center.lon + 90);
  const north = new Vector3().crossVectors(up, east).applyAxisAngle(up, -bearing * radians);
  const offset = up
    .clone()
    .multiplyScalar(Math.cos(tilt * radians))
    .addScaledVector(north, -Math.sin(tilt * radians));
  const tangent = Math.tan(18 * radians);
  const fit = Math.hypot(1, 1 / (0.89 * Math.min(1, aspect) * tangent)) - 1;
  const distance = fit / 2 ** zoom;
  const scale = terrain ? exaggeration / radius : 0;
  const eye = Math.max(distance, (0.002 + (9500 - height) * scale) / Math.cos(tilt * radians));
  const target = up.clone().multiplyScalar(1 + height * scale);
  camera.aspect = aspect;
  camera.fov = (2 * Math.atan((tangent * distance) / eye)) / radians;
  camera.near = Math.max(0.0001, eye / 2000);
  camera.far = eye + 3;
  camera.position.copy(target).addScaledVector(offset, eye);
  camera.up
    .copy(north)
    .multiplyScalar(Math.cos(tilt * radians))
    .addScaledVector(up, Math.sin(tilt * radians));
  camera.lookAt(target);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

// Move in the local tangent plane. Longitude stays well-defined at the poles.
export function pan(center, dx, dy, bearing) {
  const a = bearing * radians;
  const east = dx * Math.cos(a) + dy * Math.sin(a);
  const north = dy * Math.cos(a) - dx * Math.sin(a);
  return {
    lat: clamp(center.lat + north, -90, 90),
    lon: wrap(center.lon + east / Math.max(0.12, Math.cos(center.lat * radians))),
  };
}
