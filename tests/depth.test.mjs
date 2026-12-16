import test from 'node:test';
import assert from 'node:assert/strict';
import {colorForDepth, fallbackAddress, gridCell, positionForDepth, stops} from '../lib/atlas/depth.mjs';

test('the legend and renderer agree at every color stop', () => {
  for (const {depth, color, position} of stops) {
    assert.equal(positionForDepth(depth), position);
    assert.equal('#' + Buffer.from(colorForDepth(depth)).toString('hex'), color);
  }
});

test('legend clamps extreme depths and transitions monotonically', () => {
  assert.equal(positionForDepth(-1), 0);
  assert.equal(positionForDepth(20000), 100);
  assert.equal(positionForDepth(600), 20);
  for (let d=1; d<=11000; d++) assert.ok(positionForDepth(d) > positionForDepth(d-1));
});

test('longitude wraps across Greenwich and the antimeridian', () => {
  assert.deepEqual(gridCell(0,-180), {row:1080,column:2160});
  assert.deepEqual(gridCell(0,180), gridCell(0,-180));
  assert.deepEqual(gridCell(45,-150), {row:540,column:2520});
  assert.deepEqual(gridCell(0,-0.01), gridCell(0,0));
});

test('tile boundaries, both poles and final sample stay in bounds', () => {
  assert.deepEqual(fallbackAddress(90,0), {url:'/atlas/etopo5/0-0.bin',offset:0});
  assert.deepEqual(fallbackAddress(60,30), {url:'/atlas/etopo5/1-1.bin',offset:0});
  assert.deepEqual(fallbackAddress(-90,-1/12), {url:'/atlas/etopo5/5-11.bin',offset:259198});
});
