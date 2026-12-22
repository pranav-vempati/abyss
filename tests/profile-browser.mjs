import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { fallbackAddress } from '../lib/atlas/depth.mjs';

// Check the actual overlay pixels, not just the React controls.
async function highlighted(page, selector) {
  await page.waitForFunction((sel) => {
    const el = document.querySelector(sel);
    if (!el?.width) return false;
    const pixels = el.getContext('2d').getImageData(0, 0, el.width, el.height).data;
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] === 104 && pixels[i + 1] === 255 && pixels[i + 2] === 237 && ++count > 20) return true;
    }
    return false;
  }, selector);
}

export async function verifyProfiles(browser, url) {
  for (const width of [1440, 390, 320]) {
    const page = await browser.newPage({
      viewport: { width, height: 844 },
      hasTouch: width < 500,
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    page.setDefaultTimeout(12000);
    const errors = [],
      requests = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.route('**/api/depth?*', (r) => {
      requests.push(new URL(r.request().url()).searchParams);
      return r.fulfill({ status: 503, json: { error: 'offline' } });
    });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const chart = page.locator('.profile canvas');
    const start = page.getByLabel('Interval start'),
      end = page.getByLabel('Interval end');
    const fit = async () =>
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'Horizontal overflow at ' + width,
      );
    const download = async (name, filename) => {
      const pending = page.waitForEvent('download');
      await button(name).click();
      const file = await pending;
      assert.equal(file.suggestedFilename(), filename);
      const text = await readFile(await file.path(), 'utf8');
      await file.delete();
      return text;
    };
    await page.goto(url);
    await page.locator('.point-pin').waitFor();
    const result = await page.locator('.big-value').boundingBox();
    assert.ok(result.y + result.height <= 844, 'Initial depth must fit on screen');
    await page.locator('#lat').evaluate((el) => {
      const data = new DataTransfer();
      data.setData('text/plain', '25, -45');
      el.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
      );
    });
    assert.equal(await page.locator('#lon').inputValue(), '-45');
    await button('Look up depth').click();
    await page.locator('.big-value').filter({ hasText: '3,365' }).waitFor();
    await button('Profile').click();
    await button('Use depth pin').click();
    await page.locator('summary').filter({ hasText: 'Waypoints' }).click();
    await page.locator('.waypoint').filter({ hasText: '25.0000°, -45.0000°' }).waitFor();
    await button('Clear path').click();
    const grid = '**/atlas/etopo5/*.bin';
    if (width === 390) await page.route(grid, (r) => r.abort());
    const example = page.locator('.routes button').first();
    if (width < 500) await example.tap();
    else await example.click();
    if (width === 390) {
      await button('Retry profile').waitFor();
      assert.equal(await page.locator('.measure').count(), 0);
      await page.unroute(grid);
      await button('Retry profile').tap();
    }
    await chart.waitFor();
    await page.getByText('Mean elevation', { exact: true }).waitFor();
    await fit();
    if (width > 500) {
      const box = await chart.boundingBox(),
        y = box.y + box.height / 2;
      await page.mouse.move(box.x + box.width * 0.75, y);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.28, y, { steps: 6 });
      await page.mouse.up();
      assert.ok(+(await start.inputValue()) > 0 && +(await end.inputValue()) < 76);
      await button('Reset interval').click();
    } else {
      await button('View profile ↓').tap();
      await chart.scrollIntoViewIfNeeded();
      const box = await chart.boundingBox();
      const session = await page.context().newCDPSession(page);
      const touch = (type, x) =>
        session.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: x ? [{ x: box.x + box.width * x, y: box.y + box.height / 2 }] : [],
        });
      await touch('touchStart', 0.26);
      await touch('touchMove', 0.49);
      await touch('touchMove', 0.69);
      await touch('touchEnd');
      await session.detach();
      await button('Reset interval').waitFor();
      assert.ok(+(await start.inputValue()) > 0 && +(await end.inputValue()) < 76);
      await button('Reset interval').tap();
    }
    await start.fill('15');
    await end.fill('54');
    await start.press('ArrowRight');
    assert.equal(await start.inputValue(), '16');
    await start.press('ArrowLeft');
    await page.getByText('Export 40 samples').waitFor();
    await page.getByText('Mean depth', { exact: true }).waitFor();
    await page.getByText('4,317 m', { exact: true }).waitFor();
    await highlighted(page, '.exploration');
    await page.locator('.extremes button').first().click();
    await page.locator('.stats').filter({ hasText: '-6,969 m' }).waitFor();
    await fit();
    const csv = (await download('CSV', 'abyss-interval.csv')).trim().split(/\r?\n/);
    assert.equal(csv.length, 41);
    const features = JSON.parse(await download('GeoJSON', 'abyss-interval.geojson')).features;
    assert.equal(features.length, 40);
    const tiles = new Map();
    for (const [i, row] of csv.slice(1).entries()) {
      const [km, lat, lon, z] = row.split(',').map(Number);
      const { url: tile, offset } = fallbackAddress(lat, lon);
      if (!tiles.has(tile)) tiles.set(tile, await readFile('public' + tile));
      assert.equal(z, tiles.get(tile).readInt16BE(offset));
      assert.ok(km > 119 && km < 430);
      assert.deepEqual(features[i].geometry.coordinates, [lon, lat]);
      assert.deepEqual(features[i].properties, { distance_km: km, elevation_m: z, source: 'NOAA ETOPO5' });
    }
    if (width === 1440) {
      await button('Globe').click();
      await page.locator('.globe-surface').waitFor();
      await button('Fit path').click();
      await highlighted(page, '.globe-marks');
      await button('Map').click();
      await highlighted(page, '.exploration');
    }
    await button('Save').click();
    await button('Copy link').click();
    await page.getByText('View link copied').waitFor();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    await button('Reverse').click();
    await page.getByText('Export 77 samples').waitFor();
    assert.equal(await start.inputValue(), '0');
    await page.locator('.saved button').first().click();
    await page.getByText('Export 40 samples').waitFor();
    await page.goto('about:blank');
    await page.goto(link);
    await chart.waitFor();
    assert.equal(await start.inputValue(), '15');
    assert.equal(await end.inputValue(), '54');
    await button('Edit coordinates').click();
    const list = page.getByLabel('Waypoint list');
    await list.fill('lat,lon\n1,2\n3,bad');
    await button('Replace path').click();
    await page.getByRole('alert').filter({ hasText: 'Line 3' }).waitFor();
    assert.equal(await start.inputValue(), '15');
    await list.fill('lon,lat\n179,0\n-179,0');
    await button('Replace path').click();
    await page.locator('.stats').filter({ hasText: '222.4 km' }).waitFor();
    assert.equal(await start.inputValue(), '0');
    await fit();
    await button('Clear path').click();
    await button('Feature Explorer').click();
    await button('Mariana Trench').click();
    await button('Open in Profile').click();
    await page.getByText('Export 97 samples').waitFor();
    await page.locator('.extremes button').first().click();
    assert.equal(requests.length, 0, 'Profile work should stay local');
    await button('Look up depth at this sample').click();
    await page.locator('.source.coarse').waitFor();
    assert.equal(requests.length, 1);
    assert.ok(Math.abs(+requests[0].get('lat') - 17) < 1);
    await button('Profile').click();
    await page.getByText('Export 97 samples').waitFor();
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      'Profile measurements, map highlights, station exports, links and point handoff passed at ' +
        width +
        'px.',
    );
  }
}
