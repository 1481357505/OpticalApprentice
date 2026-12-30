// Run with node tools/verify-editor.js. Reads only bundled examples and fixtures below.
"use strict";
const assert = require("node:assert/strict");
const Checks = require("../js/editor/checks.js");
const { levels } = require("../data/levels.json");

for (const lv of levels) {
  const before = JSON.stringify(lv);
  assert.equal(Checks.validate(lv), lv);
  assert.deepEqual(Checks.inspect(lv).errors, []);
  if (lv.solution?.length) {
    const result = Checks.replay(lv, lv.solution);
    assert.ok(result.won, result.message);
  }
  assert.equal(JSON.stringify(lv), before);
}

const floor = { id: "floor", x: -40, y: 440, w: 640, h: 500 };
const base = {
  id: "test", start: { x: 40, y: 440 }, goal: { x: 520, y: 440 },
  initialLens: { mountId: "free", x: 120, y: 100, r: 72, m: 0.5 },
  mounts: [{ id: "free", kind: "free" }],
  solids: [floor]
};

// The editor accepts unfinished layouts and never executes user-provided routes.
const draft = { ...base, solids: [], get solution() { throw new Error("不应读取外部解法"); } };
const empty = Checks.inspect(Checks.validate(draft));
assert.ok(empty.errors.length && empty.warnings.length);
assert.deepEqual(empty.reachable, []);
assert.equal(Checks.replay(draft).won, false);
for (const bad of [
  { start: { x: NaN, y: 440 } }, { goal: { x: 520, y: 440, room: 2 } },
  { solids: [floor, floor] }, { solids: [{ ...floor, x: -4097 }] },
  { solids: [{ ...floor, w: 0 }] }, { solids: [{ ...floor, h: 4097 }] },
  { mounts: [{ id: "free", kind: "arc" }] }, { initialStamp: {} },
  { initialLens: { ...base.initialLens, m: 1 } },
  { initialLens: { ...base.initialLens, r: 361 } },
  { initialLens: { ...base.initialLens, mountId: "missing" } }
]) assert.throws(() => Checks.validate({ ...base, ...bad }), /[一-龥]/);

// The body must clear the page edge, but half a foot can overhang a free edge.
assert.deepEqual(Checks.inspect(base).reachable, [{ x1: 8, x2: 600, y: 440 }]);
const splitAt = x => ({ ...base, solids: [{ ...floor, w: 140 }, { ...floor, id: "other", x, w: 600 - x }] });
const seam = splitAt(101), broken = splitAt(140);
assert.deepEqual(Checks.inspect(seam).reachable, [{ x1: 8, x2: 100, y: 440 }, { x1: 101, x2: 600, y: 440 }]);
assert.deepEqual(Checks.inspect(broken).reachable, [{ x1: 8, x2: 100, y: 440 }]);
const move = { op: "clickWalk", x: 520, y: 440 };
assert.equal(Checks.replay(base, [move]).won, true);
assert.equal(Checks.replay(seam, [move]).won, true);
assert.equal(Checks.replay(broken, [move]).won, false);
assert.equal(Checks.replay({ ...base, start: { x: 40, y: 439 } }, [move]).won, false);

// The original goal may fall inside a convex blind ring or project above the base floor.
const magnified = { ...base, initialLens: { ...base.initialLens, m: 2, x: 500, y: 450, r: 96 } };
assert.deepEqual(Checks.inspect(magnified).warnings, []);
assert.ok(Checks.inspect({ ...magnified, goal: { x: 560, y: 440 } }).warnings.length);

// Rail t puts the lens away from the stored x/y and changes the floor height.
const rail = {
  ...base,
  mounts: [{ id: "track", kind: "rail", x1: 120, y1: 100, x2: 40, y2: 400 }],
  initialLens: { ...base.initialLens, mountId: "track", t: 1 }
};
assert.equal(Checks.inspect(rail).errors.length, 1);
assert.deepEqual(Checks.inspect({ ...rail, start: { x: 40, y: 420 } }).errors, []);

// A door is fixed in screen space. Both rooms must permit the transfer.
const dual = {
  ...base,
  backRoom: { solids: [floor], markers: [] },
  goal: { ...base.goal, room: 1 },
  passages: [{ id: "door", x: 40, y: 440 }]
};
assert.deepEqual(Checks.inspect(Checks.validate(dual), 1).reachable, Checks.inspect(base).reachable);
assert.equal(Checks.replay(dual, [move]).won, false);
assert.equal(Checks.replay(dual, [{ op: "usePassage", passageId: "door" }, move]).won, true);
// Preview and replay must agree on both sides of the 10 px door tolerance.
const offsetDoor = delta => ({ passages: [{ id: "door", x: 40, y: 440 - delta }] });
const pass = [{ op: "usePassage", passageId: "door" }, move];
assert.deepEqual(Checks.inspect({ ...dual, ...offsetDoor(10) }, 1).warnings, []);
assert.equal(Checks.replay({ ...dual, ...offsetDoor(10) }, pass).won, true);
assert.equal(Checks.replay({ ...dual, ...offsetDoor(11) }, pass).won, false);
for (const edit of [{ passages: [] }, { backRoom: { solids: [] } }, offsetDoor(11)]) {
  const info = Checks.inspect({ ...dual, ...edit }, 1);
  assert.ok(info.warnings.length);
  assert.deepEqual(info.errors, []);
  assert.deepEqual(info.reachable, []);
}
console.log("编辑器检查通过：内置原解、导入边界、开局连通、轨道镜位、跨层与回放。");
