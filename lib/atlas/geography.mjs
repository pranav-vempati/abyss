import { near } from './geo.mjs';
import countries from 'world-atlas/countries-50m.json' with { type: 'json' };

// Natural Earth 1:50m data, distributed as TopoJSON by world-atlas 2.0.2.
// Decode shared arcs once, keeping each polygon's bounds for tile culling.
function decode({ arcs, transform, objects }) {
  const { translate, scale } = transform;
  const points = arcs.map((arc) => {
    let x = 0,
      y = 0;
    return arc.map(([dx, dy]) => [(x += dx) * scale[0] + translate[0], -(y += dy) * scale[1] - translate[1]]);
  });
  const polygons = [];
  for (const g of objects.countries.geometries) {
    for (const rings of g.type === 'Polygon' ? [g.arcs] : g.arcs) {
      let left = 180,
        right = -180,
        top = 90,
        bottom = -90;
      const path = new Path2D();
      for (const ring of rings) {
        let start = true,
          prevX,
          firstX;
        for (const id of ring) {
          const arc = points[id < 0 ? ~id : id];
          for (let i = 0; i < arc.length; i++) {
            let [x, y] = arc[id < 0 ? arc.length - 1 - i : i];
            if (start) firstX = x;
            else x = near(x, prevX);
            prevX = x;
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
            if (start) path.moveTo(x, y);
            else path.lineTo(x, y);
            start = false;
          }
        }
        // Rings encircling the South Pole close along the bottom of the projection.
        if (Math.abs(prevX - firstX) > 350) {
          path.lineTo(prevX, 90);
          path.lineTo(firstX, 90);
          bottom = 90;
        }
        path.closePath();
      }
      polygons.push({ left, right, top, bottom, path });
      if (left < -180 || right > 180) {
        const shift = left < -180 ? 360 : -360;
        const shifted = new Path2D();
        shifted.addPath(path, new DOMMatrix().translate(shift, 0));
        polygons.push({ left: left + shift, right: right + shift, top, bottom, path: shifted });
      }
    }
  }
  return polygons;
}
let atlas;

export const labels = [
  [47, -102, 'North America'],
  [-14, -56, 'South America'],
  [7, 20, 'Africa'],
  [50, 92, 'Asia'],
  [53, 22, 'Europe'],
  [-25, 134, 'Australia'],
  [-78, 54, 'Antarctica'],
  [23, -163, 'North Pacific', true],
  [-29, -128, 'South Pacific', true],
  [31, -42, 'North Atlantic', true],
  [-24, -15, 'South Atlantic', true],
  [-20, 79, 'Indian Ocean', true],
  [79, -160, 'Arctic Ocean', true],
  [-57, 115, 'Southern Ocean', true],
  [-57, -87, 'Southern Ocean', true],
  [40, -99, 'United States', false, 2],
  [58, -110, 'Canada', false, 2],
  [61, 101, 'Russia', false, 2],
  [36, 104, 'China', false, 2],
  [-10, -54, 'Brazil', false, 2],
  [23, 79, 'India', false, 2],
  [36, 138, 'Japan', false, 2],
  [63, -151, 'Alaska', false, 2],
  [21, -157, 'Hawaii', false, 2],
  [72, -42, 'Greenland', false, 2],
  [64, -19, 'Iceland', false, 2],
  [-41, 173, 'New Zealand', false, 2],
  [57, -168, 'Bering Sea', true, 2],
  [53, -145, 'Gulf of Alaska', true, 2],
  [48, 151, 'Sea of Okhotsk', true, 2],
  [17, -75, 'Caribbean Sea', true, 2],
  [21, 130, 'Philippine Sea', true, 2],
  [11, 65, 'Arabian Sea', true, 2],
  [8, 112, 'South China Sea', true, 2],
  [-37, 160, 'Tasman Sea', true, 2],
  [68, 6, 'Norwegian Sea', true, 2],
];

export function landPolygons() {
  return (atlas ??= decode(countries));
}
