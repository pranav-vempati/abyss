import { transect } from './geo.mjs';
import { validRange } from './profile.mjs';
export const defaults = {
  depth: true,
  satellite: false,
  names: true,
  grid: false,
  palette: 'Ocean',
  shade: 100,
  opacity: 100,
  interval: 0,
  inspect: false,
};
export function mapStyle({ depth, satellite }) {
  if (satellite) return depth ? 'Hybrid' : 'Satellite';
  return depth ? 'Bathymetry' : 'Outline';
}

export function styleLayers(name) {
  return {
    depth: name === 'Bathymetry' || name === 'Hybrid',
    satellite: name === 'Satellite' || name === 'Hybrid',
  };
}

export const globeDefaults = { terrain: false, exaggeration: 10, tilt: 0, bearing: 0 };
export const initialPoint = { lat: 45, lon: -150 };
export const initialView = {
  point: initialPoint,
  projection: 'map',
  globe: globeDefaults,
  mode: 'lookup',
  layers: defaults,
  feature: '',
  vertices: [],
  unit: 'm',
  center: { lat: 0, lon: 180 },
  zoom: 0,
};
const within = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
const validPoint = (p) => p && within(p.lat, -90, 90) && within(p.lon, -180, 180);
export function readView(raw) {
  if (!raw || raw.length > 5000) return null;
  try {
    const {
      point,
      mode,
      layers,
      feature,
      vertices,
      unit,
      center,
      zoom,
      range,
      projection = 'map',
      globe = globeDefaults,
    } = JSON.parse(raw);
    if (
      !validPoint(point) ||
      !validPoint(center) ||
      !['map', 'globe'].includes(projection) ||
      typeof globe.terrain !== 'boolean' ||
      !within(globe.exaggeration, 1, 30) ||
      !within(globe.tilt, 0, 70) ||
      !within(globe.bearing, -180, 180) ||
      !within(zoom, 0, 10) ||
      !['lookup', 'explore', 'profile'].includes(mode) ||
      !['m', 'ft', 'mi'].includes(unit) ||
      typeof feature !== 'string' ||
      !/^([012]-\d+-\d+)?$/.test(feature) ||
      !Array.isArray(vertices) ||
      vertices.length > 16 ||
      !vertices.every(validPoint) ||
      (range !== undefined && (mode !== 'profile' || !validRange(range, transect(vertices).length))) ||
      !['depth', 'names', 'grid', 'inspect'].every((k) => typeof layers[k] === 'boolean') ||
      (layers.satellite !== undefined && typeof layers.satellite !== 'boolean') ||
      !['Ocean', 'Contrast', 'Grayscale'].includes(layers.palette) ||
      ![0, 500, 1000, 2000].includes(layers.interval) ||
      !within(layers.shade, 0, 150) ||
      !within(layers.opacity, 0, 100)
    )
      return null;
    return {
      point,
      mode,
      projection,
      globe: {
        terrain: globe.terrain,
        exaggeration: globe.exaggeration,
        tilt: globe.tilt,
        bearing: globe.bearing,
      },
      layers: { satellite: false, ...layers },
      feature,
      vertices,
      unit,
      center,
      zoom,
      ...(range && { range }),
    };
  } catch {
    return null;
  }
}
