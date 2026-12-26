// Verification for integrated 8-level offline bundle: dist/光学学徒手札-八关合集.html
// Directly extracts window.OA_INLINE_LEVELS from the built HTML and verifies order, isolation,
// single-source fidelity, full 8-level sequential replay, EditorChecks, and Hints.
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const World = require("../js/core/world-state.js");
const Checks = require("../js/editor/checks.js");
const Hints = require("../js/client/hints.js");

const root = path.join(__dirname, "..");
const bundlePath = path.join(root, "dist/光学学徒手札-八关合集.html");
const html = fs.readFileSync(bundlePath, "utf8");

assert.ok(html.includes("<title>光学学徒手札 · 八关合集</title>"), "bundle title mismatch");
assert.ok(html.includes('id="levelMenu"'), "missing chapter menu element");
assert.ok(html.includes('id="winBar"'), "missing win bar element");
assert.ok(html.includes('id="btnHint"'), "missing hint button element");
assert.ok(!html.includes("__OA_LEVEL_DATA__"), "unreplaced level data slot");

const match = html.match(/window\.OA_INLINE_LEVELS\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
assert.ok(match, "failed to extract OA_INLINE_LEVELS from bundle");
const pack = JSON.parse(match[1]);

const expectedOrder = [
  ["first-sight", "1-1-first", "data/drafts/first-sight.json"],
  ["against-the-lens", "1-2-reverse", "data/drafts/against-the-lens.json"],
  ["tower-vanishing-floor", "1-3-tower", "data/drafts/tower-vanishing-floor.json"],
  ["second-stone", "2-1-stone", "data/drafts/second-stone.json"],
  ["long-bridge-underpass", "2-2-bridge", "data/drafts/long-bridge-underpass.json"],
  ["door-once-passed", "2-3-door", "data/drafts/door-once-passed.json"],
  ["halfway-lift", "3-1-lift", "data/drafts/halfway-lift.json"],
  ["paper-reverse", "3-2-paper", "data/drafts/paper-reverse.json"]
];

assert.equal(pack.levels.length, 8, "bundle must contain exactly 8 levels");
for (const [i, [key, id, file]] of expectedOrder.entries()) {
  const lv = pack.levels[i];
  const src = JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
  assert.equal(lv.key, key, `index ${i} key mismatch`);
  assert.equal(lv.id, id, `index ${i} id mismatch`);
  assert.deepEqual(lv, src, `${id} in bundle differs from ${file}`);

  Checks.validate(lv);
  const info = Checks.inspect(lv);
  assert.deepEqual(info.errors, [], `${id} has layout errors`);
  const rep = Checks.replay(lv, lv.solution);
  assert.equal(rep.won, true, `${id} replay failed: ${rep.message}`);

  const st = World.createLevelState(lv);
  const h0 = Hints.getNextHint(st, lv);
  assert.ok(h0.text && h0.text.length >= 10, `${id} missing initial hint`);
  console.log(`[PASS] ${i + 1}/8 ${lv.id} · ${lv.title} · ${rep.message}`);
}

console.log("\nEIGHT-PACK INTEGRATED BUNDLE VERIFIED:", bundlePath, Buffer.byteLength(html, "utf8"), "bytes");
