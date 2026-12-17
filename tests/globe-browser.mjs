import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { fallbackAddress } from '../lib/atlas/depth.mjs';

export async function verifyGlobe(browser, url) {
  const errors = [];
  const open = async (width, blocked = false) => {
    const page = await browser.newPage({
      viewport: { width, height: 1100 },
      hasTouch: width < 600,
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    page.setDefaultTimeout(30000);
    page.on('pageerror', (err) => errors.push(err.message));
    if (blocked)
      await page.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (name, ...args) {
          return name === 'webgl2' ? null : original.call(this, name, ...args);
        };
      });
    const requests = [];
    await page.route('**/api/depth?*', (route) => {
      requests.push(new URL(route.request().url()));
      return route.fulfill({ status: 503, json: { error: 'offline' } });
    });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const surface = page.locator('.globe-surface');
    async function ready() {
      await page.waitForFunction(
        () => document.querySelector('.globe-surface')?.getAttribute('aria-busy') === 'false',
      );
      assert.equal(await page.locator('.globe-surface').count(), 1);
      assert.equal(await page.locator('.leaflet-container').count(), 0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await page.goto(url);
    await page.locator('.point-pin').waitFor();
    await button('Globe').click();
    if (!blocked) await ready();
    return { page, button, surface, ready, requests };
  };

  {
    const { page, button, surface, ready, requests } = await open(1360);
    const style = page.getByLabel('Map style');
    const chart = page.locator('.profile canvas');
    const inspect = page.locator('.camera-position');
    const depth = () => page.locator('.big-value span').first().textContent();
    const clickAt = async (fx, fy) => {
      const box = await surface.boundingBox();
      await surface.click({ position: { x: box.width * fx, y: box.height * fy } });
    };
    assert.equal(await depth(), '5,146');
    assert.equal(await surface.getAttribute('data-level'), '1');
    assert.match(await inspect.innerText(), /45.00° N.*150.00° W/);
    await clickAt(0.02, 0.1);
    assert.equal(requests.length, 0, 'Clicks in space must be ignored');
    await button('Mid-Atlantic').click();
    await button('Center on pin').click();
    await page.waitForFunction(() => document.querySelector('.big-value span').textContent === '3,365');
    await button('North Pacific').click();
    await button('Center on pin').click();
    await page.waitForFunction(() =>
      document.querySelector('.camera-position').innerText.includes('150.00° W'),
    );
    await clickAt(0.6, 0.5);
    await page.locator('.source.coarse').waitFor();
    assert.equal(requests.length, 1);
    const lat = Number(await page.locator('#lat').inputValue()),
      lon = Number(await page.locator('#lon').inputValue());
    assert.ok(lat > 40 && lat < 45 && lon > -150 && lon < -125, 'Picking east of the Pacific center');
    assert.equal(Number(requests[0].searchParams.get('lat')), lat);
    assert.equal(Number(requests[0].searchParams.get('lon')), lon);
    const a = fallbackAddress(lat, lon);
    const expected = (await readFile('public' + a.url)).readInt16BE(a.offset);
    assert.equal(await depth(), Math.abs(expected).toLocaleString('en-US'));
    const value = await depth();
    const box = await surface.boundingBox();
    const before = await inspect.innerText();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 90, box.y + box.height / 2 + 10, { steps: 4 });
    await page.mouse.up();
    await page.waitForFunction(
      (text) => document.querySelector('.camera-position').innerText !== text,
      before,
    );
    assert.equal(requests.length, 1, 'Dragging must not pick');
    await surface.press('ArrowLeft');
    await button('Center on pin').click();
    await ready();
    // Compare the actual rendered ocean with and without isolines while
    // keeping the scale, camera, markers, label positions and palette fixed.
    const pixels = async () =>
      sharp(await surface.screenshot())
        .removeAlpha()
        .raw()
        .toBuffer();
    const bare = await pixels();
    await button('Terrain settings').click();
    await page.getByLabel('Cursor elevation').check();
    await page.getByLabel('Contours').selectOption('1000');
    await button('Terrain settings').click();
    await page.locator('.globe-surface[data-contours="1000"]').waitFor();
    await ready();
    const lined = await pixels();
    assert.equal(bare.length, lined.length);
    let brighter = 0;
    for (let i = 0; i < bare.length; i += 3) {
      if (lined[i] > bare[i] + 18 && lined[i + 1] > bare[i + 1] + 12) brighter++;
    }
    assert.ok(
      brighter > 500,
      'Expected visible light contour strokes over the ocean, got ' + brighter + ' pixels',
    );
    await surface.hover();
    await page.locator('.hover').filter({ hasText: 'ETOPO5' }).waitFor();
    await style.selectOption('Satellite');
    await page.getByText(/Deep ocean shown/).waitFor();
    await ready();
    assert.equal(await depth(), value);
    await style.selectOption('Hybrid');
    await page.getByText(/Land only/).waitFor();
    await ready();
    await button('Feature Explorer').click();
    await button('Mariana Trench').click();
    await chart.waitFor();
    await ready();
    assert.ok(Number(await surface.getAttribute('data-level')) >= 2);
    // The gazetteer section center lies on the mapped trench. Hover then
    // pin the feature without relying on internal feature coordinates.
    await button('Unpin').click();
    await surface.hover();
    await page.getByText('Hover preview').waitFor();
    await page.getByRole('heading', { name: 'Mariana Trench' }).waitFor();
    await clickAt(0.5, 0.5);
    await button('Unpin').waitFor();
    await chart.waitFor();
    await button('Perspective').click();
    await page.locator('.globe-surface[data-terrain="10"]').waitFor();
    await ready();
    assert.equal(await page.getByLabel('Camera tilt').inputValue(), '52');
    await page.getByLabel('Vertical exaggeration').press('ArrowRight');
    await page.getByLabel('Camera heading').press('ArrowLeft');
    await page.locator('.globe-surface[data-terrain="11"]').waitFor();
    await page.getByLabel('Inspect profile').press('ArrowRight');
    await page.locator('.stats').filter({ hasText: '°' }).waitFor();
    await ready();
    await button('Save').click();
    await button('Copy link').click();
    await page.getByText('View link copied').waitFor();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    const saved = JSON.parse(new URLSearchParams(new URL(link).hash.slice(1)).get('view'));
    assert.deepEqual(saved.globe, { terrain: true, exaggeration: 11, tilt: 52, bearing: -1 });
    assert.equal(saved.projection, 'globe');
    const download = page.waitForEvent('download');
    await button('Map PNG').click();
    const file = await download;
    assert.equal(file.suggestedFilename(), 'abyss-globe.png');
    const bitmap = sharp(await file.path());
    const info = await bitmap.metadata();
    assert.equal(info.format, 'png');
    assert.ok(info.width > 900 && info.height > 700);
    const { channels } = await bitmap
      .extract({ left: 40, top: 40, width: info.width - 80, height: info.height - 230 })
      .png()
      .toBuffer()
      .then((b) => sharp(b).stats());
    assert.ok(channels[2].stdev > 12, 'Missing rendered ocean in export');
    await file.delete();
    await button('Map').click();
    await page.locator('.leaflet-container').waitFor();
    await chart.waitFor();
    assert.equal(await style.inputValue(), 'Hybrid');
    await button('Profile').click();
    await page.locator('.saved button').first().click();
    await ready();
    await page.getByRole('heading', { name: 'Mariana Trench' }).waitFor();
    await page.goto('about:blank');
    await page.goto(link);
    await ready();
    await chart.waitFor();
    assert.equal(await page.getByLabel('Camera tilt').inputValue(), '52');
    assert.equal(await page.getByLabel('Vertical exaggeration').inputValue(), '11');
    assert.equal(await style.inputValue(), 'Hybrid');
    await button('Terrain settings').click();
    assert.equal(await page.getByLabel('Contours').inputValue(), '1000');
    await button('Terrain settings').click();
    await button('Depth').click();
    await button('Perspective').click();
    await ready();
    const n = requests.length;
    await clickAt(0.52, 0.44);
    await page.waitForFunction(() => document.querySelector('.source.coarse'));
    assert.equal(requests.length, n + 1);
    // A successful response is authoritative, even with exaggerated geometry.
    // Use a distinctive fixture independent of the local grid and real service.
    let picked;
    await page.route(
      '**/api/depth?*',
      (route) => {
        const params = new URL(route.request().url()).searchParams;
        picked = [params.get('lat'), params.get('lon')];
        return route.fulfill({
          json: {
            lat: Number(picked[0]),
            lon: Number(picked[1]),
            elevation: -4217,
            source: 'NOAA ETOPO 2022',
            grid: '15 arc-seconds',
            method: 'Nearest grid cell',
            sourceUrl: 'https://oceanwatch.pifsc.noaa.gov/',
          },
        });
      },
      { times: 1 },
    );
    await clickAt(0.48, 0.54);
    await page.waitForFunction(() => document.querySelector('.big-value span')?.textContent === '4,217');
    assert.deepEqual(picked, [
      await page.locator('#lat').inputValue(),
      await page.locator('#lon').inputValue(),
    ]);
    assert.equal(await page.locator('.source.coarse').count(), 0);
    await button('Show whole world').click();
    assert.equal(await page.getByLabel('Camera tilt').inputValue(), '0');
    await button('3D terrain').click();
    await style.selectOption('Outline');
    await ready();
    await button('Profile').click();
    await page.getByLabel('Jump to ocean').selectOption('North Pacific');
    await ready();
    await clickAt(0.43, 0.5);
    await clickAt(0.57, 0.5);
    await chart.waitFor();
    await page.getByText(/Total distance ·/).waitFor();
    await button('Map').click();
    await page.locator('.leaflet-container').waitFor();
    await chart.waitFor();
    await button('Undo').click();
    await chart.waitFor({ state: 'detached' });
    await page.close();
    console.log(
      'Globe ray picks, drag, profiles, hover, terrain, contours, export, saved views and links passed.',
    );
  }

  {
    const { page, button, surface, ready, requests } = await open(320);
    await surface.tap({ position: { x: 122, y: 138 } });
    await page.locator('.source.coarse').waitFor();
    assert.equal(requests.length, 1);
    await surface.scrollIntoViewIfNeeded();
    const b = await surface.boundingBox();
    const cdp = await page.context().newCDPSession(page);
    const pinch = (type, span) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: span
          ? [-1, 1].map((sign, id) => ({ id, x: b.x + b.width / 2 + sign * span, y: b.y + b.height / 2 }))
          : [],
      });
    await pinch('touchStart', 28);
    await pinch('touchMove', 80);
    await pinch('touchEnd');
    await cdp.detach();
    await page.locator('.globe-surface[data-level="2"]').waitFor();
    await ready();
    assert.equal(requests.length, 1, 'A two-finger zoom must not pick a point');
    await page.getByLabel('Map style').selectOption('Hybrid');
    await ready();
    await button('Zoom in').tap();
    await ready();
    await button('Grid').tap();
    await button('Labels').tap();
    await button('3D terrain').tap();
    await page.locator('.globe-surface[data-terrain="10"]').waitFor();
    await ready();
    await button('Map').tap();
    await page.locator('.leaflet-container').waitFor();
    await page.route('**/atlas/satellite/**', (r) => r.abort());
    await page.reload();
    await page.locator('.point-pin').waitFor();
    await button('Globe').tap();
    await ready();
    await page.getByLabel('Map style').selectOption('Hybrid');
    await button('Retry imagery').waitFor();
    assert.equal(await page.getByLabel('Map style').inputValue(), 'Bathymetry');
    await page.unroute('**/atlas/satellite/**');
    await button('Retry imagery').tap();
    await ready();
    await page.route('**/*.height.gz', (r) => r.abort());
    await button('3D terrain').tap();
    await button('Retry terrain').waitFor();
    await page.unroute('**/*.height.gz');
    await button('Retry terrain').tap();
    await page.locator('.globe-surface[data-terrain="10"]').waitFor();
    await ready();
    assert.equal(await page.locator('.tile-warning').count(), 0);
    await surface.evaluate((canvas) =>
      canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(),
    );
    await button('Retry globe').waitFor();
    await page.locator('.point-pin').waitFor();
    await button('Retry globe').tap();
    await ready();
    await page.close();
    console.log('Touch globe, imagery and height recovery passed at 320px.');
  }

  {
    const { page, button } = await open(900, true);
    await button('Retry globe').waitFor();
    await page.locator('.point-pin').waitFor();
    assert.equal(await button('Map').getAttribute('aria-pressed'), 'true');
    await button('Indian Ocean').click();
    await page.locator('.big-value').waitFor();
    await page.close();
    console.log('WebGL unavailable falls back to a working 2D map.');
  }
  assert.deepEqual(errors, []);
}
