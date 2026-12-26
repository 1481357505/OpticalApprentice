"use strict";
// Stop after every decision in the campaign. A new session must be able to
// undo that decision and finish the whole route from the saved state.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const World = require("../js/core/world-state.js");
const Bookmarks = require("../js/client/bookmarks.js");

const dir = path.resolve(__dirname, "../data/drafts");
const levels = fs.readdirSync(dir).filter(f => f.endsWith(".json")).map(f => require(path.join(dir, f)));
const db = new Map();
const store = { getItem: k => db.get(k) ?? null, setItem: (k, v) => db.set(k, v), removeItem: k => db.delete(k) };
const open = () => Bookmarks.create(() => store);

function act(state, lv, step) {
  const { x, y } = step;
  switch (step.op) {
    case "dragLens":
      assert.ok(World.beginLensDrag(state, lv).ok);
      World.updateLensDrag(state, lv, x, y);
      if (state.lens.dragging) World.endLensDrag(state, lv);
      break;
    case "clickWalk": World.clickSurface(state, lv, x, y); break;
    case "rackLens": World.rackLens(state, lv); break;
    case "mountLens": World.mountLens(state, lv, step.mountId, x, y, step.m); break;
    case "usePassage": World.usePassage(state, lv, step.passageId); break;
    default: throw Error(step.op);
  }
  for (let i = 0; state.player.walking || state.player.falling; i++) {
    assert.ok(i < 4000);
    World.step(state, lv);
  }
}

let count = 0;
for (const lv of levels) {
  let state = World.createLevelState(lv);
  for (const [i, step] of lv.solution.entries()) {
    const before = World.makeSnapshot(state);
    act(state, lv, step);
    const label = lv.id + " #" + (i + 1);
    open().save(lv, state, null, i + 1);
    const restored = open().restore(lv);
    if (state.won) {
      assert.equal(restored, null, label);
      break;
    }
    assert.ok(restored, label);
    const loaded = restored.state;
    assert.equal(restored.elapsed, i + 1, label);
    assert.deepEqual(World.makeSnapshot(loaded), World.makeSnapshot(state), label);
    assert.equal(loaded.history.length, state.history.length, label);
    const undoCopy = open().restore(lv).state;
    assert.ok(World.undo(undoCopy, lv).ok);
    assert.deepEqual(World.makeSnapshot(undoCopy), before, label + " undo");
    state = loaded;
    count++;
  }
  assert.ok(state.won, lv.id);
}

const lv = levels.find(l => l.key === "first-sight");
const state = World.createLevelState(lv);
act(state, lv, lv.solution[0]);
open().save(lv, state);
const stable = World.makeSnapshot(state);
assert.ok(World.beginLensDrag(state, lv).ok);
World.updateLensDrag(state, lv, 600, 360);
open().save(lv, state);
assert.deepEqual(World.makeSnapshot(open().restore(lv).state), stable);
World.cancelLensDrag(state, lv);
World.clickSurface(state, lv, lv.solution[1].x, lv.solution[1].y);
assert.ok(state.player.walking);
World.step(state, lv);
open().save(lv, state);
assert.deepEqual(World.makeSnapshot(open().restore(lv).state), stable);
assert.equal(open().restore({ ...lv, goal: { ...lv.goal, x: 12 } }), null);
assert.ok(open().restore({ ...lv, title: "renamed" }));
const key = [...db.keys()][0];
const broken = JSON.parse(db.get(key));
broken.steps.at(-1)[1] = -500;
db.set(key, JSON.stringify(broken));
assert.equal(open().restore(lv), null);
db.set(key, "{broken");
assert.equal(open().restore(lv), null);

const dual = levels.find(l => l.key === "halfway-lift");
const hand = World.createLevelState(dual);
World.rackLens(hand, dual);
const session = Bookmarks.create(() => { throw Error("No disk storage"); });
session.save(dual, hand, 0.5);
assert.equal(session.restore(dual).pending, 0.5);
World.restart(hand, dual);
session.save(dual, hand);
assert.equal(session.restore(dual), null);
console.log("PASS", levels.length, "levels,", count, "reopen + undo checks, corrupted/blocked storage, reset and interrupted moves");
