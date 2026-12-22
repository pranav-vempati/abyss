import {verifyProfiles} from './profile-browser.mjs';
import {verifyGlobe} from './globe-browser.mjs';
import {verifySatellite} from './satellite-browser.mjs';
import {verifyExplorer} from './explorer-browser.mjs';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';
import {fallbackAddress} from '../lib/atlas/depth.mjs';
import {readFile} from 'node:fs/promises';

const port=process.env.TEST_PORT || '3480';
const url='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',port],{stdio:'inherit'});
let browser;
try {
  for(let i=0;i<100;i++){
    assert.equal(server.exitCode,null,'Server stopped before tests');
    if(await fetch(url).then(r=>r.ok).catch(()=>false))break;
    await delay(100);
  }
  assert.equal((await fetch(url+'/api/depth?lat=91&lon=0')).status,400);
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--enable-unsafe-swiftshader']});
  for(const width of [1440, 900, 390, 320]){
    const page=await browser.newPage({viewport:{width,height:960}});
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    const button=name=>page.getByRole('button',{name,exact:true});
    const reliefReady=()=>page.waitForFunction(()=>{
      const tiles=[...document.querySelectorAll('.bathymetry img')];
      return tiles.length>0 && tiles.every(img=>img.complete && img.naturalWidth===512);
    });
    await page.route('**/api/depth?*',route=>route.fulfill({status:503,json:{error:'Offline'}}));
    await page.goto(url);
    await reliefReady();
    await page.locator('.point-pin').waitFor();
    assert.equal(await page.locator('.big-value span').first().textContent(),'5,146');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const ticks=await page.locator('.tick:visible').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().toJSON()));
    assert.ok(ticks.length>=4);
    for(let i=1;i<ticks.length;i++) assert.ok(ticks[i].left>ticks[i-1].right,'Overlapping legend at '+width);
    const initial=await page.locator('.depth-indicator').getAttribute('style');
    await button('Mid-Atlantic').click();
    await page.waitForFunction(()=>document.querySelector('.big-value span')?.textContent==='3,365');
    assert.notEqual(await page.locator('.depth-indicator').getAttribute('style'),initial);
    await page.getByLabel('Map style').selectOption('Outline');
    await page.locator('.bathymetry').waitFor({state:'detached'});
    assert.equal(await page.locator('.ramp').count(),0);
    await button('Labels').click();
    await page.locator('.atlas-label').first().waitFor({state:'detached'});
    await button('Grid').click();
    assert.equal(await button('Grid').getAttribute('aria-pressed'),'true');
    await page.getByLabel('Map style').selectOption('Bathymetry');
    await reliefReady();
    for(let i=0;i<4;i++)await button('Zoom in').click();
    await reliefReady();
    assert.ok(await page.locator('.bathymetry img[src*="/relief/2/"]').count());
    await button('Show whole world').click();
    await reliefReady();
    await page.locator('.map-host').click({position:{x:108,y:80}});
    await page.locator('.source.coarse').waitFor();
    const lat=Number(await page.locator('#lat').inputValue());
    const lon=Number(await page.locator('#lon').inputValue());
    const address=fallbackAddress(lat,lon);
    const data=await readFile('public'+address.url);
    const z=data.readInt16BE(address.offset);
    assert.equal(await page.locator('.big-value span').first().textContent(),Math.abs(z).toLocaleString('en-US'));
    await page.locator('#lat').fill('30 N');
    await page.locator('#lon').fill('90 E');
    await button('Look up depth').click();
    await page.getByText('Above mean sea level',{exact:false}).first().waitFor();
    assert.equal(await page.locator('.depth-indicator').count(),0);
    await button('ft').click();
    assert.equal(await page.locator('.big-value .unit').textContent(),'ft');
    await page.locator('#lat').fill('91');
    await button('Look up depth').click();
    await page.locator('.error-state').waitFor();
    if(width===1440){
      await page.route('**/atlas/relief/**',route=>route.abort());
      await page.reload();
      await button('Retry layer').waitFor();
      assert.equal(await page.getByLabel('Map style').inputValue(),'Outline');
      await page.unroute('**/atlas/relief/**');
      await button('Retry layer').click();
      await reliefReady();
    }
    assert.deepEqual(errors,[]);
    console.log('Map, legend, layers and lookups passed at '+width+'px.');
    await page.close();
  }
  await verifyExplorer(browser,url);
  await verifyProfiles(browser,url);
  await verifySatellite(browser,url);
  await verifyGlobe(browser,url);
} finally {
  if(browser) await browser.close();
  if(server.exitCode===null){const exit=once(server,'exit');server.kill();await exit;}
}
