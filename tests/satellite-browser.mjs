import sharp from 'sharp';
import assert from 'node:assert/strict';

export async function verifySatellite(browser, url) {
  for (const width of [1360, 320]) {
    const page = await browser.newPage({ viewport: { width, height: 960 }, hasTouch: width === 320 });
    page.setDefaultTimeout(12000);
    const requests = [], errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => {
      if (r.url().includes('/atlas/satellite/')) requests.push(r.url());
    });
    await page.route('**/api/depth?*', (route) => route.fulfill({ status: 503, json: { error: 'offline' } }));
    const style = page.getByLabel('Map style');
    const button = (name) => page.getByRole('button', { name, exact: true });
    const ready = (selector) => page.waitForFunction((query) => {
      const tiles = [...document.querySelectorAll(query)];
      return tiles.length > 0 && tiles.every((t) => t.classList.contains('leaflet-tile-loaded'));
    }, selector);
    await page.goto(url);
    await ready('.bathymetry img');
    assert.equal(await style.inputValue(), 'Bathymetry');
    assert.deepEqual(requests, []);
    await style.selectOption('Hybrid');
    await ready('.hybrid canvas');
    assert.ok(requests.length > 0 && requests.every((u) => new URL(u).origin === url));
    assert.match(await page.locator('.imagery-credit').innerText(), /August 2004 composite · Land only/);
    assert.ok(await page.locator('.ramp').count());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    // On the Pacific-centered world view, sample the actual alpha mask in map coordinates.
    const mask = await page.evaluate(() => {
      const box = document.querySelector('.map-host').getBoundingClientRect();
      const sample = (lon, lat) => {
        const x = box.left + box.width * lon / 360;
        const y = box.top + box.height / 2 - box.width * lat / 360;
        for (const tile of document.querySelectorAll('.hybrid canvas')) {
          const r = tile.getBoundingClientRect();
          if (x >= r.left && x < r.right && y >= r.top && y < r.bottom)
            return tile.getContext('2d').getImageData((x - r.left) * 512 / r.width, (y - r.top) * 512 / r.height, 1, 1).data[3];
        }
      };
      return [sample(135, -25), sample(200, 10), sample(255, 40)];
    });
    assert.deepEqual(mask, [255, 0, 255], 'Australia, central Pacific and North America');
    await style.selectOption('Satellite');
    await ready('.satellite img');
    assert.equal(await page.locator('.bathymetry, .ramp, .hybrid').count(), 0);
    assert.equal(await page.locator('.big-value span').first().textContent(), '5,146');
    await button('Terrain settings').click();
    assert.ok(await page.getByLabel('Palette').isDisabled());
    await page.getByLabel('Contours').selectOption('2000');
    await ready('.terrain canvas');
    assert.ok(await page.locator('.terrain canvas').evaluateAll((tiles) => tiles.some((tile) => {
      const pixels = tile.getContext('2d').getImageData(0, 0, 512, 512).data;
      let marks = 0;
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) marks++;
      return marks > 0 && marks < 512 * 512 / 2;
    })), 'Contour-only tiles must leave the image visible');
    const download = page.waitForEvent('download');
    await button('Map PNG').click();
    const file = await download;
    const png = sharp(await file.path());
    const info = await png.metadata();
    const credit = await png.extract({ left: 0, top: info.height - 27, width: info.width, height: 26 }).raw().toBuffer();
    assert.ok(credit.some((v, i) => i % info.channels === 0 && v > 150), 'Missing imagery attribution line');
    await file.delete();
    await page.getByLabel('Contours').selectOption('0');
    await button('Terrain settings').click();
    for (let i = 0; i < 6; i++) await button('Zoom in').click();
    await ready('.satellite img[src*="/satellite/4/"]');
    await page.locator('.map-host').click({ position: { x: 80, y: 85 } });
    await page.locator('.source.coarse').waitFor();
    await style.selectOption('Outline');
    await button('Show whole world').click();
    for (const [target, fallback] of [['Hybrid', 'Bathymetry'], ['Satellite', 'Outline']]) {
      // Use a fresh document so Chromium cannot reuse an already decoded image.
      await page.route('**/atlas/satellite/**', (route) => route.abort());
      await page.reload();
      await ready('.bathymetry img');
      await style.selectOption(target);
      await button('Retry imagery').waitFor();
      assert.equal(await style.inputValue(), fallback);
      await page.unroute('**/atlas/satellite/**');
      await button('Retry imagery').click();
      await ready('.satellite .leaflet-tile');
      assert.equal(await style.inputValue(), target);
    }
    assert.deepEqual(errors, []);
    await page.close();
    console.log('Satellite, land mask, contours, lookup and recovery passed at ' + width + 'px.');
  }
}
