// Run with node tools/verify-footing.js. No browser or asset build required.
"use strict";
const assert = require("node:assert/strict");
const Nav = require("../js/core/nav-graph.js");
const World = require("../js/core/world-state.js");
const tower = require("../data/drafts/tower-vanishing-floor.json");
const lift = require("../data/drafts/halfway-lift.json");

function stepUntilStill(state, level) {
  for (let i = 0; i < 600 && state.player.walking; i++) World.step(state, level, 1 / 60);
  assert.ok(!state.player.walking && !state.player.falling && state.player.support);
}

function slab(id, x, y, w, h = 22) {
  return { id, x, y, w, h, terrain: "fixed" };
}

// Open ends can carry half a sole. Corners, the page edge and ceilings
// must still clear the entire body, including outside the drawn tread.
{
  const floor = slab("floor", 100, 240, 100);
  const level = { solids: [floor, slab("next", 229, 240, 100)] };
  const graph = Nav.buildNavGraph({}, level);
  const at = x => Nav.findStandingNode(graph, x, 240);
  assert.ok(at(100) && at(200));
  assert.ok(!at(99.75) && !at(200.25));
  assert.ok(Nav.hasRawFootTreadAt(graph, 200, 240));
  assert.equal(Nav.planWalkPath(graph, {}, level, 150, 240, 200, 240).destX, 200);
  const blocked = Nav.planWalkPath(graph, {}, level, 150, 240, 270, 240);
  assert.equal(blocked.reachable, false);
  assert.equal(blocked.destX, 192);
  assert.equal(Nav.planWalkPath(graph, {}, level, 200, 240, 270, 240).destX, 200);
  const edges = (...solids) => Nav.buildNavGraph({}, { solids }).nodes.filter(n => n.y === 240);
  assert.equal(edges(slab("point", 120, 240, 7.9)).length, 0);
  assert.equal(edges(slab("half", 120, 240, 8)).length, 1);
  assert.equal(edges(slab("page", 0, 240, 100))[0].fx1, 8);
  assert.ok(Math.abs(edges(floor, slab("wall", 203, 140, 30, 100))[0].fx2 - 195) < 0.001);
  assert.equal(edges(floor, slab("low", 90, 177, 120, 20)).length, 0);
  assert.equal(edges(floor, slab("clear", 90, 176, 120, 20)).length, 1);
}

// Keep the visible end of the upper walkway at x=700 while moving the
// lens above or below it. Both halves must reach the actual landing image.
for (const sign of [-1, 1]) {
  for (let d = 90; d <= 140; d++) {
    const lens = { r: 200, m: 2, x: 700 + Math.sqrt(200 ** 2 - d ** 2), y: 360 + sign * d };
    const state = { lens };
    const graph = Nav.buildNavGraph(state, tower);
    const y = sign < 0 ? 520 : 680 - d;
    const plan = Nav.planWalkPath(graph, state, tower, 580, 360, 802, y);
    assert.ok(plan.reachable && plan.activeDrop, "tower offset " + sign * d);
    assert.equal(plan.destY, y);
    assert.ok(Math.abs(plan.dropCue.edgeX - 700) < 0.001);
    assert.ok(plan.dropCue.dropX <= 732);
  }
}

// An imaged plank can also have a curved underside. Both directions use
// the same first-hit rule, even when an intermediate surface is present.
for (const m of [2, 0.5]) {
  for (const dy of [-120, 120]) {
    const lens = { x: 640, y: 360 + dy, r: 200, m };
    const plank = slab("plank", 140, lens.y - dy / m, 1000, 22 / m);
    const state = { lens };
    const level = { solids: [plank, slab("lower", 0, 630, 1280)] };
    const graph = Nav.buildNavGraph(state, level);
    const start = Nav.findStandingNode(graph, 640, 360);
    const preview = Nav.computeSingleDropPreview(graph, state, level, start, 640);
    for (const dir of [-1, 1]) {
      const drop = preview.options.find(o => (o.dropX - 640) * dir > 0);
      assert.ok(drop && Math.abs(drop.dropX - drop.edgeX) <= 32);
      assert.equal(drop.landY, m === 2 ? 630 : dy > 0 ? 555 : 480);
    }
  }
}

// A rim correction must not step through a wall, skip a second tread,
// ignore the first solid in the shaft or commit an unlandable fall.
for (const barrier of [
  null,
  { ...slab("stop", 650, 465, 200, 12), nonWalkable: true },
  { ...slab("wall", 788, 280, 15, 16), nonWalkable: true },
  slab("islet", 785, 300, 4, 4)
]) {
  const solids = [slab("walk", 0, 360, 1432)];
  if (barrier) solids.push(slab("landing", 590, 520, 355), barrier);
  const level = {
    ...tower, solids, start: { x: 700, y: 360 },
    initialLens: { ...tower.initialLens, x: 861, y: 240 }
  };
  const state = World.createLevelState(level);
  assert.ok(World.beginLensDrag(state, level).ok);
  assert.ok(World.updateLensDrag(state, level, 852, 240).blocked);
  World.endLensDrag(state, level, { radius: 0 });
  assert.ok(!state.player.falling && state.player.support.sourceId === "walk");
  assert.equal(state.lens.x, 860);
}

// The first three actions in each level reach a safe spot with a free lens
// on its rack. Pulling the rim past the foot must commit one undoable fall.
for (const [level, m, x] of [[tower, 2, 700], [lift, 0.5, 520]]) {
  for (const dy of [-120, -110, 110, 120]) {
    const state = World.createLevelState(level);
    const [move, walk] = level.solution;
    assert.ok(World.beginLensDrag(state, level).ok);
    World.updateLensDrag(state, level, move.x, move.y);
    World.endLensDrag(state, level);
    assert.ok(World.clickSurface(state, level, walk.x, walk.y).reachable);
    stepUntilStill(state, level);
    assert.ok(World.rackLens(state, level).ok);
    const y = state.player.y;
    assert.ok(World.clickSurface(state, level, x, y).reachable);
    stepUntilStill(state, level);
    const cx = x + Math.sqrt(state.lens.r ** 2 - dy ** 2);
    assert.ok(World.mountLens(state, level, "free", cx + 25, y + dy, m).ok);
    const before = World.makeSnapshot(state);
    const count = state.history.length;
    assert.ok(World.beginLensDrag(state, level).ok);
    const touch = { radius: World.computeSnapRadius(true, 617, m), dragDir: { dx: -10, dy: 0 } };
    World.updateLensDrag(state, level, cx + 15, y + dy, touch);
    if (level === lift && dy === -120) assert.equal(state.feedback.snapPreview, null);
    assert.ok(World.updateLensDrag(state, level, cx - 8, y + dy, touch).startedFall);
    assert.ok(World.endLensDrag(state, level).terminatedEarly);
    assert.ok(World.isLensLocked(state) && World.rackLens(state, level).locked);
    assert.deepEqual(state.player.waypoints.map(p => p.kind), ["stepOut", "fall"]);
    stepUntilStill(state, level);
    const expected = level === tower ? (dy < 0 ? 520 : 680 - dy) : (dy < 0 ? 425 : 350) + dy / 2;
    assert.equal(state.player.y, expected);
    assert.ok(!World.isLensLocked(state));
    assert.equal(state.history.length, count + 1);
    assert.ok(World.undo(state, level).ok);
    assert.deepEqual(World.makeSnapshot(state), before);

    // Deliberately moving up still catches the intended bridge alignment.
    if (level === lift && dy === -120) {
      const up = { ...touch, dragDir: { dx: -2, dy: -10 } };
      World.beginLensDrag(state, level);
      World.updateLensDrag(state, level, cx + 15, y + dy, up);
      assert.ok(World.endLensDrag(state, level, up).snapped);
      assert.equal(state.lens.y, 200);
    }
  }
}

console.log("PASS  Half-foot support, body clearance, lens-rim drops and undo");
