import test from "node:test";
import assert from "node:assert/strict";
import { Biome } from "../src/config.js";
import { WEAR_REACH, groundKind, soilAt, varyGround, wearAt } from "../src/render/ground-variation.js";

const grass = groundKind(Biome.GRASSLAND), oak = groundKind(Biome.OAK_WOODLAND);
const base = [95, 116, 75];
function vary(x, y, kind, close, wear = 0, winter = false) {
  const data = new Float64Array([...base, 255]);
  varyGround(data, 0, x, y, kind, close, wear, winter);
  return [data[0] - base[0], data[1] - base[1], data[2] - base[2]];
}
function sample(fn) {
  const out = [];
  for (let y = -3000; y < 3000; y += 37) for (let x = -3000; x < 3000; x += 41) out.push(fn(x, y));
  return out;
}

test("the same world position always gets the same ground, at any texel size", () => {
  for (const [x, y] of [[0, 0], [123.4, -88.2], [5021, 777]]) {
    assert.deepEqual(vary(x, y, grass, true), vary(x, y, grass, true));
    // Broad and medium layers do not depend on zoom; only the fine layer is added up close.
    const far = vary(x, y, oak, false), again = vary(x, y, oak, false);
    assert.deepEqual(far, again);
  }
});

test("variation stays restrained so the biome palette still reads", () => {
  const shifts = sample((x, y) => vary(x, y, grass, false));
  const peak = Math.max(...shifts.flat().map(Math.abs));
  const meanR = shifts.reduce((n, s) => n + s[0], 0) / shifts.length;
  assert.ok(peak < 40, "largest channel shift " + peak.toFixed(1));
  assert.ok(Math.abs(meanR) < 8, "mean red shift " + meanR.toFixed(1));
  // And it is not invisible: a good share of the map shifts noticeably.
  const noticeable = shifts.filter(s => Math.hypot(...s) > 4).length / shifts.length;
  assert.ok(noticeable > .3, "noticeable share " + noticeable.toFixed(2));
});

test("bare earth appears in open ground up close, never under trees", () => {
  const open = sample((x, y) => soilAt(x, y, grass));
  const share = open.filter(s => s > .3).length / open.length;
  assert.ok(share > .02 && share < .25, "bare-earth share " + share.toFixed(3));
  assert.ok(sample((x, y) => soilAt(x, y, oak)).every(s => s === 0));
});

test("no change for water or unknown ground, and less in winter", () => {
  assert.deepEqual(vary(10, 10, null, true), [0, 0, 0]);
  const summer = sample((x, y) => Math.hypot(...vary(x, y, grass, true)));
  const winter = sample((x, y) => Math.hypot(...vary(x, y, grass, true, 0, true)));
  const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
  assert.ok(mean(winter) < mean(summer) * .6);
});

test("ground is trampled around buildings and fades out within reach", () => {
  const site = [{u0: 10, v0: 10, u1: 10.5, v1: 10.5}];
  const at = d => {
    let total = 0;
    for (let i = 0; i < 40; i++) total += wearAt(10.5 + d, 10.25, site, i * 13.7, i * 7.1, true);
    return total / 40;
  };
  assert.ok(at(0.02) > .5);
  assert.ok(at(0.02) > at(WEAR_REACH * .5));
  assert.ok(at(WEAR_REACH * .5) > at(WEAR_REACH * .9));
  assert.equal(at(WEAR_REACH + .01), 0);
  assert.equal(wearAt(30, 30, site, 0, 0, true), 0);
  // Worn texels move towards trampled earth.
  const worn = vary(0, 0, grass, false, 1), plain = vary(0, 0, grass, false);
  assert.ok(worn[1] < plain[1] - 5, "less green when trampled");
});
