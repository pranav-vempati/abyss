// Refresh the shipped snapshot. The regular build uses the local copy.
import { gzipSync } from 'node:zlib';
import { writeFile } from 'node:fs/promises';

const service =
  'https://services2.arcgis.com/C8EMgrsFcRFL6LrL/arcgis/rest/services/Undersea_Features/FeatureServer';
const where =
  "TYPE IN ('Trench','Abyssal Plain','Ridge','Ridges','Seamount','Seamount Chain','Basin','Plateau','Shelf','Canyon')";
const catalog = [];
for (const [layer, kind] of ['points', 'paths', 'rings'].entries()) {
  const params = new URLSearchParams({
    where,
    outFields: 'NAME,TYPE,FEATURE_ID,OBJECTID',
    orderByFields: 'OBJECTID',
    geometryPrecision: '4',
    maxAllowableOffset: '0.035',
    outSR: '4326',
    f: 'json',
  });
  let offset = 0;
  while (true) {
    params.set('resultOffset', String(offset));
    const response = await fetch(service + '/' + layer + '/query?' + params, {
      signal: AbortSignal.timeout(120000),
    });
    if (!response.ok) throw Error('Gazetteer HTTP ' + response.status);
    const { features, exceededTransferLimit, error } = await response.json();
    if (!features?.length || error) throw Error(JSON.stringify(error || 'Empty layer'));
    for (const { attributes: a, geometry } of features) {
      const parts = geometry?.[kind];
      if (!parts?.length || !a.NAME) continue;
      catalog.push({
        id: layer + '-' + a.FEATURE_ID + '-' + a.OBJECTID,
        name: a.NAME,
        type: a.TYPE,
        kind,
        parts: kind === 'points' ? parts.map((p) => [p]) : parts,
      });
    }
    offset += features.length;
    console.log(kind, offset);
    if (!exceededTransferLimit) break;
  }
}
const snapshot = {
  source: 'IHO-IOC GEBCO Gazetteer of Undersea Feature Names, www.gebco.net',
  date: new Date().toISOString().slice(0, 10),
  catalog,
};
const bytes = gzipSync(JSON.stringify(snapshot), { level: 9 });
console.log(catalog.length, 'records, compressed bytes', bytes.length);
await writeFile(new URL('../lib/atlas/catalog.json.gz', import.meta.url), bytes);
