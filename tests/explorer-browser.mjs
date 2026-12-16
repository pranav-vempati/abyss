import assert from 'node:assert/strict';
import sharp from 'sharp';

export async function verifyExplorer(browser, url) {
  for (const width of [1360, 390]) {
    const page = await browser.newPage({
      viewport: { width, height: 1000 },
      hasTouch: width === 390,
      permissions: ['clipboard-read', 'clipboard-write'],
    });
    page.setDefaultTimeout(12000);
    const errors = [],
      requests = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (req) => requests.push(new URL(req.url()).pathname));
    await page.route('**/api/depth?*', (route) => route.fulfill({ status: 503, json: { error: 'offline' } }));
    const button = (name) => page.getByRole('button', { name, exact: true });
    const host = page.locator('.map-host');
    const terrainReady = () =>
      page.waitForFunction(() => {
        const tiles = [...document.querySelectorAll('.terrain canvas')];
        return tiles.length > 0 && tiles.every((c) => c.classList.contains('leaflet-tile-loaded'));
      });
    const chart = page.locator('.profile canvas');
    const png = async (name) => {
      const download = page.waitForEvent('download');
      await button(name).click();
      const file = await download;
      const bitmap = sharp(await file.path());
      const info = await bitmap.metadata();
      assert.ok(info.format === 'png' && info.width >= 880 && info.height > 100);
      assert.ok((await bitmap.stats()).channels[0].stdev > 10);
      await file.delete();
    };
    await page.goto(url);
    await page.locator('.point-pin').waitFor();
    assert.ok(!requests.includes('/atlas/catalog.json'));
    await button('Feature Explorer').click();
    const pick = page.locator('.places button').first();
    await pick.waitFor();
    assert.equal(requests.filter((r) => r === '/atlas/catalog.json').length, 1);
    if (width > 800) {
      // The Pacific-centered view places the Mariana Trench near 147.8 E, 17 N.
      const box = await host.boundingBox();
      const position = { x: (box.width * 147.8) / 360, y: box.height / 2 - (box.width * 17) / 360 };
      await host.hover({ position });
      await page.getByText('Hover preview').waitFor();
      await chart.waitFor();
      await host.click({ position });
      await button('Unpin').waitFor();
      await page.mouse.move(10, 10);
      await chart.waitFor();
      await button('Unpin').click();
    }
    if (width === 390) await pick.tap();
    else await pick.click();
    await page.getByRole('heading', { name: 'Mariana Trench' }).waitFor();
    await chart.waitFor();
    await page.getByLabel('Vertical scale', { exact: true }).selectOption('230');
    await page.waitForFunction(() => document.querySelector('.profile canvas')?.height === 972);
    await page.getByLabel('Inspect profile').press('ArrowRight');
    await page.locator('.stats').filter({ hasText: '°' }).waitFor();
    await png('Profile PNG');
    await page.getByLabel('Feature type').selectOption('Abyssal Plain');
    await page.getByLabel('Find a feature').fill('hatteras');
    await pick.click();
    await page.getByRole('heading', { name: 'Hatteras Abyssal Plain' }).waitFor();
    await page.getByLabel('Feature type').selectOption('Seamount');
    await page.getByLabel('Find a feature').fill('Axial');
    await pick.click();
    await page.getByRole('heading', { name: 'Axial Seamount' }).waitFor();
    await chart.waitFor();
    const style = page.getByLabel('Map style');
    await style.selectOption('Hybrid');
    await page.locator('.hybrid .leaflet-tile-loaded').first().waitFor();
    await button('Save').click();
    await page.locator('.saved').waitFor();
    await button('Terrain settings').click();
    await page.getByLabel('Contours').selectOption('2000');
    await page.getByLabel('Palette').selectOption('Grayscale');
    await page.getByLabel('Hillshading').press('Home');
    await page.getByLabel('Opacity').press('ArrowLeft');
    await terrainReady();
    await page.getByLabel('Cursor elevation').check();
    if (width > 800) {
      await host.hover({ position: { x: 50, y: 50 } });
      await page.locator('.hover').filter({ hasText: 'ETOPO5' }).waitFor();
    }
    await png('Map PNG');
    await button('Copy link').click();
    await page.getByText('View link copied').waitFor();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    assert.ok(link.startsWith(url + '/#view='));
    await page.goto('about:blank');
    await page.goto(link);
    await page.getByRole('heading', { name: 'Axial Seamount' }).waitFor();
    await terrainReady();
    assert.equal(await style.inputValue(), 'Hybrid');
    await button('Terrain settings').click();
    assert.equal(await page.getByLabel('Palette').inputValue(), 'Grayscale');
    assert.equal(await page.getByLabel('Contours').inputValue(), '2000');
    assert.equal(await page.getByLabel('Opacity').inputValue(), '95');
    await button('Reset layers').click();
    await button('Terrain settings').click();
    await button('Profile').click();
    await page.getByLabel('Jump to ocean').selectOption('North Pacific');
    for (const [lat, lon] of [
      [0, 179],
      [0, -179],
      [1, -179],
    ]) {
      await page.getByLabel('Waypoint latitude').fill(String(lat));
      await page.getByLabel('Waypoint longitude').fill(String(lon));
      await button('Add').click();
    }
    await page.locator('.stats').filter({ hasText: '333.6 km' }).waitFor();
    await button('Undo').click();
    await page.locator('.stats').filter({ hasText: '222.4 km' }).waitFor();
    await button('Clear path').click();
    await chart.waitFor({ state: 'detached' });
    const box = await host.boundingBox();
    for (const f of [0.25, 0.75]) await host.click({ position: { x: box.width * f, y: box.height / 2 } });
    await chart.waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.locator('.saved button').first().click();
    await page.getByRole('heading', { name: 'Axial Seamount' }).waitFor();
    assert.equal(await style.inputValue(), 'Hybrid');
    await button('Remove Axial Seamount').click();
    await page.locator('.saved').waitFor({ state: 'detached' });
    await button('Depth').click();
    await page.locator('.big-value').waitFor();
    assert.ok(!requests.includes('/api/depth'), 'Profiles and feature exploration should use local data.');
    assert.deepEqual(errors, []);
    console.log(
      'Feature selection, terrain, measurement, sharing, bookmarks and PNG exports passed at ' +
        width +
        'px.',
    );
    await page.close();
  }
}
