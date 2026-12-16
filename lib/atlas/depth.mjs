// The same stops drive both the rendered map and the accessible legend.
// Positions are deliberately non-linear to give shelves more room.
export const stops = [
  { depth: 0, position: 0, color: '#a5f4db' },
  { depth: 200, position: 13, color: '#48d7cd' },
  { depth: 1000, position: 27, color: '#12aaca' },
  { depth: 3000, position: 44, color: '#1979bb' },
  { depth: 4500, position: 58, color: '#194888' },
  { depth: 6000, position: 72, color: '#172557' },
  { depth: 8000, position: 86, color: '#281649' },
  { depth: 11000, position: 100, color: '#100a25' },
];

export const gradient = 'linear-gradient(to right, ' +
  stops.map(s => s.color + ' ' + s.position + '%').join(', ') + ')';

function interpolate(depth, value) {
  const i = stops.findIndex(s => depth <= s.depth);
  if (i === 0) return value(stops[0]);
  if (i < 0) return value(stops.at(-1));
  const a = stops[i - 1], b = stops[i];
  return value(a) + (value(b) - value(a)) * (depth - a.depth) / (b.depth - a.depth);
}

export const positionForDepth = depth => interpolate(depth, s => s.position);
export const colorForDepth = depth => [1, 3, 5].map(offset =>
  Math.round(interpolate(depth, s => parseInt(s.color.slice(offset, offset + 2), 16)))
);

// NOAA stores nodes from 0° eastward, starting at the North Pole.
export function gridCell(lat, lon) {
  return {
    row: Math.min(2159, Math.max(0, Math.round((90 - lat) * 12))),
    column: Math.round((((lon % 360) + 360) % 360) * 12) % 4320,
  };
}

export function fallbackAddress(lat, lon) {
  const { row, column } = gridCell(lat, lon);
  return {
    url: '/atlas/etopo5/' + Math.floor(row / 360) + '-' + Math.floor(column / 360) + '.bin',
    offset: 2 * ((row % 360) * 360 + column % 360),
  };
}
