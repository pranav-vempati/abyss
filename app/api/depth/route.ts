export const dynamic = 'force-dynamic';

const GRID = 1 / 240;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

type Reading = {
  elevation: number;
  source: string;
  grid: string;
  method: string;
  sourceUrl: string;
};

async function noaa(lat: number, lon: number, pacific = true): Promise<Reading> {
  const latitude = clamp(lat, -90 + GRID / 2, 90 - GRID / 2);
  const longitude = pacific
    ? clamp((lon + 360) % 360, GRID / 2, 360 - GRID / 2)
    : clamp(lon, -180 + GRID / 2, 180 - GRID / 2);
  const base = (pacific ? 'https://oceanwatch.pifsc.noaa.gov' : 'https://coastwatch.pfeg.noaa.gov') + '/erddap/griddap/ETOPO_2022_v1_15s';
  const query = 'z[(' + latitude + ')][(' + longitude + ')]';
  const response = await fetch(base + '.json?' + encodeURIComponent(query), {
    signal: AbortSignal.timeout(8500),
    headers: { Accept: 'application/json' }
  });
  if (!response.ok) throw new Error('NOAA returned ' + response.status);
  const json = await response.json() as { table?: { columnNames?: string[], rows?: unknown[][] } };
  const table = json.table;
  const i = table?.columnNames?.indexOf('z') ?? -1;
  const elevation = i >= 0 ? table?.rows?.[0]?.[i] : undefined;
  if (typeof elevation !== 'number' || !Number.isFinite(elevation) || elevation < -12000 || elevation > 10000) {
    throw new Error('No valid NOAA grid value');
  }
  return { elevation, source: 'NOAA ETOPO 2022', grid: '15 arc-seconds · ~463 m at equator', method: 'Nearest grid cell', sourceUrl: base + '.html' };
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const rawLat = params.get('lat');
  const rawLon = params.get('lon');
  const lat = Number(rawLat), lon = Number(rawLon);
  if (!rawLat?.trim() || !rawLon?.trim() || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return Response.json({ error: 'Enter a latitude from −90 to 90 and longitude from −180 to 180.' }, { status: 400 });
  }
  try {
    let reading: Reading;
    try { reading = await noaa(lat, lon); } catch { reading = await noaa(lat, lon, false); }
    return Response.json({ ...reading, lat, lon }, { headers: { 'Cache-Control': 'public, max-age=86400' } });
  } catch {
    return Response.json({ error: 'The bathymetry services are temporarily unavailable. Try again in a moment.' }, { status: 503 });
  }
}
