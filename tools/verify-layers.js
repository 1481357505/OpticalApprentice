"use strict";

// Deterministic regressions for the two-room format (updated for v3.0 terrain support).
const assert = require("node:assert/strict");
const World = require("../js/core/world-state.js");

function fixture() {
  return {
    id: "passage",
    start: { x: 160, y: 440 },
    goal: { x: 900, y: 440, room: 1 },
    initialLens: { mountId: "free", x: 350, y: 180, r: 100, m: 2 },
    mounts: [{ id: "free", kind: "free", defaultX: 350, defaultY: 180 }],
    solids: [{ id: "front", terrain: "fixed", x: 0, y: 440, w: 1280, h: 300 }],
    backRoom: { solids: [{ id: "back", terrain: "fixed", x: 270, y: 440, w: 750, h: 300 }], markers: [] },
    passages: [{ id: "A", x: 320, y: 440 }, { id: "B", x: 820, y: 440 }]
  };
}

function walk(state, level, x) {
  World.clickSurface(state, level, x, 440);
  for (let i = 0; state.player.walking && i < 600; i++) World.step(state, level);
  assert.equal(state.player.walking, false);
  assert.equal(state.player.x, x);
}

{
  const level = fixture();
  const state = World.createLevelState(level);
  assert.equal(state.room, 0);
  assert.equal(World.usePassage(state, level).ok, false);
  walk(state, level, level.goal.x);
  assert.equal(state.won, false, "wrong room must not trigger victory");
  World.clickSurface(state, level, 320, 440);
  assert.equal(state.player.walking, true);
  assert.equal(World.findPassage(state, level), null);
  for (let i = 0; state.player.walking && i < 300; i++) World.step(state, level);
  assert.equal(World.findPassage(state, level)?.id, "A");
  assert.equal(World.usePassage(state, level, "B").ok, false);
  const before = World.makeSnapshot(state);
  assert.equal(World.usePassage(state, level, "A").room, 1);
  assert.equal(state.player.support?.sourceId, "back");
  assert.deepEqual(state.lens, before.lens);
  assert.equal(World.undo(state, level).ok, true);
  assert.deepEqual(World.makeSnapshot(state), before);
  assert.equal(World.usePassage(state, level).room, 1);
  walk(state, level, 820);
  assert.equal(World.usePassage(state, level).room, 0);
  assert.equal(World.usePassage(state, level).room, 1);
  walk(state, level, level.goal.x);
  assert.equal(state.won, true);
  World.undo(state, level);
  assert.equal(state.room, 1);
  assert.equal(state.won, false);
  World.restart(state, level);
  assert.equal(state.room, 0);
  assert.equal(state.player.x, level.start.x);
  assert.equal(state.history.length, 0);
}

// Half-foot support and the inclusive 10px vertical seam tolerance apply
// at a doorway too. The player must settle on the actual other-side tread.
for (const [x, y, w] of [[320, 440, 8], [313, 440, 14], [240, 447, 160], [240, 450, 160]]) {
  const level = fixture();
  level.backRoom.solids = [{ id: "ledge", x, y, w, h: 100 }];
  const state = World.createLevelState(level);
  walk(state, level, 320);
  const before = World.makeSnapshot(state);
  assert.equal(World.usePassage(state, level).room, 1);
  assert.equal(state.player.support?.sourceId, "ledge");
  assert.equal(state.player.y, y);
  World.undo(state, level);
  assert.deepEqual(World.makeSnapshot(state), before);
}

for (const solids of [
  [],
  [{ id: "too-thin", x: 317, y: 440, w: 7, h: 100 }],
  [{ id: "too-low", x: 240, y: 451, w: 160, h: 100 }],
  [
    { id: "ground", x: 240, y: 440, w: 160, h: 100 },
    { id: "ceiling", x: 310, y: 380, w: 20, h: 20 }
  ]
]) {
  const level = fixture();
  level.backRoom.solids = solids;
  const state = World.createLevelState(level);
  walk(state, level, 320);
  const before = World.makeSnapshot(state);
  const count = state.history.length;
  assert.equal(World.usePassage(state, level).ok, false);
  assert.equal(state.history.length, count);
  assert.deepEqual(World.makeSnapshot(state), before);
  assert.ok(state.feedback.conflict);
}

{
  // Front room uses an independent platform at the doorway while back room uses fixed ground:
  // verify room switch recomputes terrain support from the destination room and undo restores it.
  const level = fixture();
  level.start.x = 320;
  level.initialLens = { ...level.initialLens, x: 320, y: 440 };
  level.solids[0].w = 480;
  level.solids[0].terrain = "platform";
  const state = World.createLevelState(level);
  assert.equal(state.player.support?.terrain, "platform");
  assert.equal(state.player.support?.carriedByLive, true);
  assert.equal(World.beginLensDrag(state, level).ok, true);
  assert.equal(World.usePassage(state, level).ok, false);
  World.cancelLensDrag(state, level);
  assert.equal(World.usePassage(state, level).room, 1);
  assert.equal(state.player.support?.terrain, "fixed");
  assert.equal(state.player.support?.carriedByLive, false);
  World.undo(state, level);
  assert.equal(state.player.support?.terrain, "platform");
  assert.equal(state.player.support?.carriedByLive, true);
  World.usePassage(state, level);
  walk(state, level, 700); // Only the back room supports this position.
  assert.equal(World.rackLens(state, level).ok, true);
  assert.equal(World.mountLens(state, level, "free").ok, true);
  assert.equal(World.beginLensDrag(state, level).ok, true);
  World.updateLensDrag(state, level, 400, 180);
  World.endLensDrag(state, level);
  assert.equal(state.lens.x, 400);
  walk(state, level, 820);
  assert.equal(World.usePassage(state, level).ok, false, "front floor absent");
  assert.equal(state.room, 1);
  walk(state, level, 320);
  assert.equal(World.usePassage(state, level).room, 0);
  assert.equal(state.lens.x, 400);
}

{
  const level = fixture();
  level.goal.x = 320;
  level.backRoom.solids[0].y += 6;
  const state = World.createLevelState(level);
  walk(state, level, 308);
  assert.equal(World.usePassage(state, level).ok, true);
  assert.equal(state.player.y, 446);
  assert.equal(state.won, true, "landing on a matching goal should win");
  World.undo(state, level);
  assert.equal(state.won, false);
  assert.equal(state.room, 0);
  assert.equal(state.player.x, 308);
}

{
  const level = fixture();
  delete level.backRoom;
  delete level.goal.room;
  const state = World.createLevelState(level);
  walk(state, level, 320);
  assert.equal(World.findPassage(state, level), null);
  walk(state, level, level.goal.x);
  assert.equal(state.won, true);
}

console.log("PASS: passage safety, two-way walking, room goals, lens, terrain support transfer, undo, reset and single-room compatibility.");
