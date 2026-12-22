"use strict";

// Comprehensive Verification for DESIGN_SPEC.md v3.0 Acceptance Scenarios & Editor Integration
const assert = require("node:assert/strict");
const Optics = require("../js/core/optics.js");
const NavGraph = require("../js/core/nav-graph.js");
const World = require("../js/core/world-state.js");
const Checks = require("../js/editor/checks.js");
const levelsData = require("../data/levels.json");

const clone = (o) => JSON.parse(JSON.stringify(o));
const approx = (a, b, tol = 1e-2) => Math.abs(a - b) <= tol;

function settle(state, level, maxFrames = 600) {
  const trace = [];
  for (let i = 0; state.player.walking && i < maxFrames; i++) {
    World.step(state, level, 1 / 60);
    trace.push({
      x: state.player.x,
      y: state.player.y,
      falling: state.player.falling
    });
  }
  assert.equal(state.player.walking, false, "player motion did not settle");
  assert.equal(state.player.falling, false, "player falling flag remained set after settle");
  return trace;
}

function dragTo(state, level, x, y, subCalls = 1) {
  const b = World.beginLensDrag(state, level);
  assert.ok(b.ok, "beginLensDrag failed");
  const sx = state.lens.x;
  const sy = state.lens.y;
  let lastRes = null;
  for (let i = 1; i <= subCalls; i++) {
    const r = i / subCalls;
    lastRes = World.updateLensDrag(state, level, sx + (x - sx) * r, sy + (y - sy) * r);
    if (lastRes.startedFall || lastRes.autoRestored) break;
  }
  World.endLensDrag(state, level);
  return lastRes;
}

const lv11 = levelsData.levels.find((l) => l.key === "gate-bridge");
const lv13 = levelsData.levels.find((l) => l.key === "boarding-lift");

// ============================================================================
// 1. 验收场景：重复点击 (Eliminating click-history / tap-foot dependency)
// ============================================================================
{
  const runTrial = (repeatClick) => {
    const lv = clone(lv13);
    const st = World.createLevelState(lv);
    World.clickSurface(st, lv, 460, 440);
    settle(st, lv);
    assert.ok(approx(st.player.x, 312), `expected brink x=312, got ${st.player.x}`);
    assert.equal(st.player.support?.terrain, "platform");
    assert.equal(st.player.support?.sourceId, "ferry_stone");

    if (repeatClick) {
      World.clickSurface(st, lv, 460, 440);
      settle(st, lv);
      assert.equal(st.player.support?.terrain, "platform");
    }

    dragTo(st, lv, 212, 440);
    return { x: st.player.x, y: st.player.y, support: clone(st.player.support) };
  };

  const once = runTrial(false);
  const twice = runTrial(true);
  assert.ok(approx(once.x, 366) && approx(twice.x, 366), `expected x=366, got ${once.x} vs ${twice.x}`);
  assert.deepEqual(once, twice);
  assert.equal(once.support.terrain, "fixed");
  assert.equal(once.support.sourceId, "balcony");
  console.log("[PASS] 1 · 重复点击：点一次与重复点中转台后拉横轨结果完全一致 (x=312 -> 366，平台交接归岸)");
}

// ============================================================================
// 2. 验收场景：岸与平台 (Fixed terrain vs Independent platform + 1/4/10/88 inputs)
// ============================================================================
{
  const makeTestLv = (terrain, m) => ({
    id: "shore-vs-plat",
    start: { x: 400, y: 440 },
    goal: { x: 1100, y: 440 },
    initialLens: { mountId: "free", x: 400, y: 440, r: 160, m },
    mounts: [{ id: "free", kind: "free", defaultX: 400, defaultY: 440 }],
    solids: [
      { id: "main_slab", terrain, x: 100, y: 440, w: 600, h: 40 },
      { id: "far_goal", terrain: "fixed", x: 1000, y: 440, w: 240, h: 200 }
    ]
  });

  // Fixed ground: lens moves +20 -> player delta X = 0
  for (const m of [2, 0.5]) {
    const lv = makeTestLv("fixed", m);
    const st = World.createLevelState(lv);
    dragTo(st, lv, 420, 440);
    assert.ok(approx(st.player.x, 400), `fixed ground m=${m} should stay at 400, got ${st.player.x}`);
  }

  // Independent platform: lens moves +20 -> convex 2x moves player -20; concave 0.5x moves player +10
  {
    const lvConvex = makeTestLv("platform", 2);
    const stConvex = World.createLevelState(lvConvex);
    dragTo(stConvex, lvConvex, 420, 440);
    assert.ok(approx(stConvex.player.x, 380), `convex platform expected 380 (-20), got ${stConvex.player.x}`);

    const lvConcave = makeTestLv("platform", 0.5);
    const stConcave = World.createLevelState(lvConcave);
    dragTo(stConcave, lvConcave, 420, 440);
    assert.ok(approx(stConcave.player.x, 410), `concave platform expected 410 (+10), got ${stConcave.player.x}`);
  }

  // Platform touching shore: staying on slab vs walking onto shore (and shared edge 归岸)
  {
    const lv = {
      id: "dock-handoff",
      start: { x: 360, y: 440 },
      goal: { x: 900, y: 440 },
      initialLens: { mountId: "free", x: 400, y: 440, r: 160, m: 2 },
      mounts: [{ id: "free", kind: "free", defaultX: 400, defaultY: 440 }],
      solids: [
        { id: "slab", terrain: "platform", x: 300, y: 440, w: 100, h: 20 }, // inside 2x lens at L=400: [200, 400]
        { id: "shore", terrain: "fixed", x: 400, y: 440, w: 600, h: 200 } // inside 2x lens at L=400: [400, 560], outside [560, 1000]
      ]
    };
    // Stay on slab at x=360 -> moves with slab when lens moves +10
    const stOnSlab = World.createLevelState(lv);
    dragTo(stOnSlab, lv, 410, 440);
    assert.ok(approx(stOnSlab.player.x, 350), `staying on slab should move to 350, got ${stOnSlab.player.x}`);

    // Walk onto shore (x=430) -> stays at 430 when lens moves +10
    const stOnShore = World.createLevelState(lv);
    World.clickSurface(stOnShore, lv, 430, 440);
    settle(stOnShore, lv);
    dragTo(stOnShore, lv, 410, 440);
    assert.ok(approx(stOnShore.player.x, 430), `on shore should stay at 430, got ${stOnShore.player.x}`);

    // Foot center right on shared seam x=400 -> 归岸 (fixed)
    const stOnSeam = World.createLevelState(lv);
    World.clickSurface(stOnSeam, lv, 400, 440);
    settle(stOnSeam, lv);
    assert.equal(stOnSeam.player.support?.terrain, "fixed");
    dragTo(stOnSeam, lv, 410, 440);
    assert.ok(approx(stOnSeam.player.x, 400), `shared seam should belong to shore (400), got ${stOnSeam.player.x}`);
  }

  // Splitting 1-3 horizontal ferry drag from x=255 into 1, 4, 10, 88 calls -> all land at 337.5
  for (const parts of [1, 4, 10, 88]) {
    const lv = clone(lv13);
    const st = World.createLevelState(lv);
    World.clickSurface(st, lv, 255, 440);
    settle(st, lv);
    dragTo(st, lv, 212, 440, parts);
    assert.ok(approx(st.player.x, 337.5, 0.05), `parts=${parts} expected x=337.5, got ${st.player.x}`);
  }
  console.log("[PASS] 2 · 岸与平台：固定地不横移、凸镜反向20、凹镜同向10、接岸走留与 1/4/10/88 分段一致");
}

// ============================================================================
// 3. 验收场景：镜框与实体 (Head outside rim, low beam stop, 16/46 vs 15/45, step count invariance)
// ============================================================================
{
  // Head sticking out of top of lens rim in 1-3 (player.y=364, head=320 < lensTop=348) succeeds,
  // while adding a low beam wholly above the lens (y=290..322 < 348) stops right at y = 322 + 46 = 368
  // regardless of 1/5/60 drag samples!
  const stopYs = [];
  for (const samples of [1, 5, 60]) {
    const lv = clone(lv13);
    lv.solids.push({ id: "low_beam", terrain: "fixed", x: 660, y: 290, w: 80, h: 32 }); // bottom = 322
    const st = World.createLevelState(lv);
    World.clickSurface(st, lv, 230, 440); settle(st, lv);
    dragTo(st, lv, 212, 440);
    World.clickSurface(st, lv, 464, 440); settle(st, lv);
    World.rackLens(st, lv);
    World.mountLens(st, lv, "rail_v");
    World.clickSurface(st, lv, 700, 440); settle(st, lv);

    const res = dragTo(st, lv, 700, 468, samples);
    assert.equal(res.blocked, true, `samples=${samples} should hit low beam`);
    assert.ok(st.player.y >= 368 - 0.1 && st.player.y <= 368.8, `expected stop right before y=368, got ${st.player.y}`);
    stopYs.push(st.player.y);
  }
  assert.ok(approx(stopYs[0], stopYs[1], 0.5) && approx(stopYs[1], stopYs[2], 0.5));

  // Exact 16px width & 46px clearance vs 15px width or 45px clearance + two touching 8px blocks
  const testStand = (solids, px = 208, py = 400) => {
    const lv = {
      id: "dim-check",
      start: { x: px, y: py },
      goal: { x: 600, y: 400 },
      initialLens: { inRack: true, mountId: null, x: 100, y: 100, r: 80, m: 2 },
      mounts: [{ id: "free", kind: "free" }],
      solids
    };
    const st = World.createLevelState(lv);
    const n = NavGraph.findStandingNode(st.navGraph, px, py, 1e-3);
    return !!(n && NavGraph.bodyBoxClearAt(px, py, st, lv));
  };

  assert.equal(testStand([{ id: "w16", x: 200, y: 400, w: 16, h: 40 }], 208, 400), true, "16px width must stand");
  assert.equal(testStand([{ id: "w15", x: 200, y: 400, w: 15, h: 40 }], 207.5, 400), false, "15px width must NOT stand");
  assert.equal(
    testStand(
      [
        { id: "a8", x: 200, y: 400, w: 8, h: 40 },
        { id: "b8", x: 208, y: 400, w: 8, h: 40 }
      ],
      208,
      400
    ),
    true,
    "two touching 8px blocks at same height must merge to 16px and stand"
  );
  assert.equal(
    testStand(
      [
        { id: "fl", x: 150, y: 400, w: 120, h: 40 },
        { id: "ceil46", x: 150, y: 334, w: 120, h: 20 } // bottom = 354 -> 400 - 354 = 46px clearance
      ],
      208,
      400
    ),
    true,
    "46px clearance must stand"
  );
  assert.equal(
    testStand(
      [
        { id: "fl", x: 150, y: 400, w: 120, h: 40 },
        { id: "ceil45", x: 150, y: 335, w: 120, h: 20 } // bottom = 355 -> 400 - 355 = 45px clearance
      ],
      208,
      400
    ),
    false,
    "45px clearance must NOT stand"
  );
  // Thin 3px beam inside clearance band (which sparse 8-point probes could miss)
  assert.equal(
    testStand(
      [
        { id: "fl", x: 150, y: 400, w: 120, h: 40 },
        { id: "thinBeam", x: 150, y: 357, w: 120, h: 3 }
      ],
      208,
      400
    ),
    false,
    "thin beam at y-43..y-40 must block standing"
  );
  console.log("[PASS] 3 · 镜框与实体：伸头出镜框、低梁限位、16宽/46净空与15宽/45净空边界、采样无关性全部成立");
}

// ============================================================================
// 4. 验收场景：主动下落 (250,260 -> 292 -> 308 -> (308,400) -> 420 & negative guards)
// ============================================================================
{
  const makeDropLevel = () => ({
    id: "active-drop",
    start: { x: 250, y: 260 },
    goal: { x: 500, y: 400 },
    initialLens: { inRack: true, mountId: null, x: 150, y: 150, r: 100, m: 2 },
    mounts: [{ id: "free", kind: "free" }],
    solids: [
      { id: "upper", terrain: "fixed", x: 100, y: 260, w: 200, h: 200 }, // right edge (300, 260)
      { id: "lower", terrain: "fixed", x: 300, y: 400, w: 240, h: 120 }, // x=300..540, y=400
      { id: "same_cliff", terrain: "fixed", x: 360, y: 260, w: 180, h: 40 }
    ]
  });

  // Positive trajectory test
  {
    const lv = makeDropLevel();
    const st = World.createLevelState(lv);
    const res = World.clickSurface(st, lv, 420, 400);
    assert.equal(res.ok, true);
    assert.equal(res.activeDrop, true);
    assert.deepEqual(
      st.player.waypoints.map((w) => [Math.round(w.x), Math.round(w.y), w.kind]),
      [
        [292, 260, "walk"],
        [308, 260, "stepOut"],
        [308, 400, "fall"],
        [420, 400, "walk"]
      ]
    );
    const trace = settle(st, lv);
    assert.ok(trace.some((p) => p.falling && approx(p.x, 308)), "must fall vertically along x=308");
    assert.ok(approx(st.player.x, 420) && approx(st.player.y, 400));
  }

  // Clicking same-height cliff across gap -> walks to safe edge (292, 260), does NOT drop
  {
    const lv = makeDropLevel();
    const st = World.createLevelState(lv);
    World.clickSurface(st, lv, 420, 260);
    settle(st, lv);
    assert.ok(approx(st.player.x, 292) && approx(st.player.y, 260));
  }

  // Clicking blank space or backRoom ghost outline -> ignored, no walk, no history entry
  {
    const lv = makeDropLevel();
    lv.backRoom = { solids: [{ id: "back_plat", x: 300, y: 480, w: 240, h: 60 }], markers: [] };
    lv.passages = [{ id: "p1", x: 150, y: 260 }];
    const st = World.createLevelState(lv);
    const blankRes = World.clickSurface(st, lv, 640, 80);
    assert.equal(blankRes.ignored, true);
    assert.equal(st.history.length, 0);
    const ghostRes = World.clickSurface(st, lv, 420, 480); // exists only in backRoom!
    assert.equal(ghostRes.ignored, true);
    assert.equal(st.history.length, 0);
    assert.equal(st.player.x, 250);
  }

  // Adding middle baffle, narrowing landing to 15px, or moving lower platform to backRoom -> must NOT drop through
  {
    // Middle narrow baffle blocking vertical shaft
    const lvBaffle = makeDropLevel();
    lvBaffle.solids.push({ id: "baffle", terrain: "fixed", x: 300, y: 330, w: 12, h: 12 });
    const stB = World.createLevelState(lvBaffle);
    World.clickSurface(stB, lvBaffle, 420, 400);
    settle(stB, lvBaffle);
    assert.equal(stB.player.y, 260, "middle baffle must block active drop");
    assert.ok(stB.feedback.blockedMarker);

    // Narrow lower platform (15px wide)
    const lvNarrow = makeDropLevel();
    lvNarrow.solids[1] = { id: "lower", terrain: "fixed", x: 300, y: 400, w: 15, h: 120 };
    const stN = World.createLevelState(lvNarrow);
    World.clickSurface(stN, lvNarrow, 307, 400);
    settle(stN, lvNarrow);
    assert.equal(stN.player.y, 260, "15px lower platform must block active drop");

    // Lower platform moved to backRoom
    const lvBack = makeDropLevel();
    const movedLower = lvBack.solids.splice(1, 1)[0];
    lvBack.backRoom = { solids: [movedLower], markers: [] };
    lvBack.passages = [{ id: "p1", x: 150, y: 260 }];
    const stK = World.createLevelState(lvBack);
    World.clickSurface(stK, lvBack, 420, 400);
    assert.equal(stK.player.y, 260, "lower platform in backRoom must never receive front-room drop");
  }
  console.log("[PASS] 4 · 主动下落：292->308->(308,400)->420 轨迹、同高不下落、空白/跨景忽略与挡板拦截全部通过");
}

// ============================================================================
// 5 & 6. 验收场景：撤桥下落 & 锁镜与恢复 (Bridge withdraw drop, mid-fall lock, 1-step undo, auto-restore)
// ============================================================================
{
  const makeBridgeDropLevel = (withLanding = true) => {
    const lv = clone(lv11);
    if (withLanding) {
      lv.solids.push({ id: "pit_landing", terrain: "fixed", x: 870, y: 580, w: 70, h: 24 });
    }
    return lv;
  };

  // Verify left shore (edge 860 -> dropX 868 < 878) and right shore (edge 950 -> dropX 942 > 932) cannot active-drop to [870, 940]
  {
    const lv = makeBridgeDropLevel(true);
    lv.initialLens.inRack = true;
    lv.initialLens.mountId = null;
    lv.start = { x: 820, y: 440 };
    const stL = World.createLevelState(lv);
    World.clickSurface(stL, lv, 905, 580);
    settle(stL, lv);
    assert.equal(stL.player.y, 440, "left shore step-out 868 must miss [878..932] landing");

    lv.start = { x: 990, y: 440 };
    const stR = World.createLevelState(lv);
    World.clickSurface(stR, lv, 905, 580);
    settle(stR, lv);
    assert.equal(stR.player.y, 440, "right shore step-out 942 must miss [878..932] landing");
  }

  // Full 撤桥下落 + mid-fall lens lock + single-step undo!
  {
    const lv = makeBridgeDropLevel(true);
    lv.backRoom = { solids: [{ id: "bfloor", x: 0, y: 580, w: 1280, h: 140 }], markers: [] };
    lv.passages = [{ id: "p_mid", x: 905, y: 510 }];
    const st = World.createLevelState(lv);

    dragTo(st, lv, 276, 440);
    World.clickSurface(st, lv, 520, 440); settle(st, lv);
    // Spec exact lens center (755, 440) bridges left_floor across to right_floor
    dragTo(st, lv, 755, 440);
    World.clickSurface(st, lv, 905, 440); settle(st, lv);
    assert.ok(approx(st.player.x, 905) && approx(st.player.y, 440));

    const snapBeforeRack = World.makeSnapshot(st);
    const histLenBefore = st.history.length;
    const rackRes = World.rackLens(st, lv);
    assert.equal(rackRes.ok, true);
    assert.equal(rackRes.startedFall, true);
    assert.equal(st.player.falling, true);
    assert.equal(st.history.length, histLenBefore + 1);

    // Advance 4 frames into mid-fall and attempt prohibited inputs (mount, drag, click, passage)
    for (let f = 0; f < 4; f++) World.step(st, lv, 1 / 60);
    assert.equal(st.player.falling, true);
    assert.ok(st.player.y > 440 && st.player.y < 580);
    assert.equal(World.mountLens(st, lv, "free", 600, 440).locked, true);
    assert.equal(World.beginLensDrag(st, lv).locked, true);
    assert.equal(World.clickSurface(st, lv, 520, 440).locked, true);
    assert.equal(World.usePassage(st, lv).locked, true);
    assert.equal(st.lens.inRack, true, "lens state must not drift during locked fall");

    settle(st, lv);
    assert.ok(approx(st.player.x, 905) && approx(st.player.y, 580), `expected (905,580), got (${st.player.x},${st.player.y})`);

    // Single undo restores pre-rackLens state (player on bridge at 905,440 with active lens!)
    const u = World.undo(st, lv);
    assert.equal(u.ok, true);
    assert.deepEqual(World.makeSnapshot(st), snapBeforeRack);
    assert.equal(st.player.falling, false);
  }

  // Mid-fall undo & restart during active drop leave zero dangling lock/floating state,
  // and drag/passage attempts during active drop are also ignored without lens drift!
  {
    const lv = {
      id: "lock-active",
      start: { x: 250, y: 260 },
      goal: { x: 500, y: 400 },
      initialLens: { mountId: "free", x: 140, y: 180, r: 80, m: 2 },
      mounts: [{ id: "free", kind: "free", defaultX: 140, defaultY: 180 }],
      solids: [
        { id: "upper", terrain: "fixed", x: 100, y: 260, w: 200, h: 200 },
        { id: "lower", terrain: "fixed", x: 300, y: 400, w: 240, h: 120 }
      ],
      backRoom: { solids: [{ id: "b", x: 100, y: 260, w: 400, h: 200 }], markers: [] },
      passages: [{ id: "p", x: 308, y: 330 }]
    };
    const st = World.createLevelState(lv);
    const initSnap = World.makeSnapshot(st);
    World.clickSurface(st, lv, 420, 400);
    while (!st.player.falling) World.step(st, lv, 1 / 60);
    World.step(st, lv, 1 / 60);
    assert.equal(st.player.falling, true);
    assert.equal(World.beginLensDrag(st, lv).locked, true);
    assert.equal(World.usePassage(st, lv).locked, true);
    assert.equal(st.lens.x, 140);

    // Undo mid-fall!
    World.undo(st, lv);
    assert.equal(st.player.falling, false);
    assert.equal(st.player.walking, false);
    assert.deepEqual(World.makeSnapshot(st), initSnap);

    // Restart mid-fall!
    World.clickSurface(st, lv, 420, 400);
    while (!st.player.falling) World.step(st, lv, 1 / 60);
    World.restart(st, lv);
    assert.equal(st.player.falling, false);
    assert.equal(st.player.walking, false);
    assert.equal(st.player.x, 250);
  }

  // Removing landing platform from 撤桥下落 -> support loss auto-restores with ZERO history entry!
  {
    const lv = makeBridgeDropLevel(false);
    const st = World.createLevelState(lv);
    dragTo(st, lv, 276, 440);
    World.clickSurface(st, lv, 520, 440); settle(st, lv);
    dragTo(st, lv, 755, 440);
    World.clickSurface(st, lv, 905, 440); settle(st, lv);

    const beforeSnap = World.makeSnapshot(st);
    const histBefore = st.history.length;
    const rackRes = World.rackLens(st, lv);
    assert.equal(rackRes.ok, false);
    assert.equal(rackRes.autoRestored, true);
    assert.equal(st.history.length, histBefore, "auto-restore must not add half-step history");
    assert.deepEqual(World.makeSnapshot(st), beforeSnap);
    assert.ok(st.feedback.conflict);
  }

  // Dragging lens so a small stone disappears into convex blind ring -> passive drop onto lower platform & 1-step undo!
  {
    const lv = {
      id: "drag-blindring-drop",
      start: { x: 510, y: 360 },
      goal: { x: 660, y: 520 },
      initialLens: { mountId: "free", x: 510, y: 520, r: 120, m: 2 }, // top of lens is 400 > 360
      mounts: [{ id: "free", kind: "free", defaultX: 510, defaultY: 520 }],
      solids: [
        { id: "small_plank", terrain: "fixed", x: 498, y: 360, w: 24, h: 16 },
        { id: "lower_floor", terrain: "fixed", x: 420, y: 520, w: 300, h: 120 }
      ]
    };
    const st = World.createLevelState(lv);
    const beforeDrag = World.makeSnapshot(st);
    const res = dragTo(st, lv, 510, 450); // as Ly passes 480, y=360 enters blind ring and vanishes!
    assert.equal(res.startedFall, true);
    assert.equal(st.player.falling, true);
    assert.ok(st.lens.y > 475 && st.lens.y <= 480.5, `lens must stop at first unsupported pos (~480), got ${st.lens.y}`);
    settle(st, lv);
    const expectedImagedY = st.lens.y + 2 * (520 - st.lens.y);
    assert.ok(approx(st.player.x, 510) && approx(st.player.y, expectedImagedY), `expected imaged lower floor y=${expectedImagedY}, got ${st.player.y}`);
    assert.equal(st.history.length, 1);
    World.undo(st, lv);
    assert.deepEqual(World.makeSnapshot(st), beforeDrag);
  }
  console.log("[PASS] 5 & 6 · 撤桥下落与锁镜恢复：收镜/移镜失托下落、下落锁镜、无落台自动无损恢复、单步撤销全部通过");
}

// ============================================================================
// 7. 验收场景：门与换景 + 原型可复现的两个发现 (Wall foot clip & Concave goal image)
// ============================================================================
{
  // Discovery #1: Extend 1-1 door_lintel to ground (y=-500..440). L=(276,440) still blocks; L=(420,440) allows walking to x=675!
  {
    const lv = clone(lv11);
    lv.solids[1].h = 940; // y=-500..440 reaches ground!
    const st = World.createLevelState(lv);
    dragTo(st, lv, 276, 440);
    World.clickSurface(st, lv, 675, 440);
    settle(st, lv);
    assert.ok(st.player.x < 276, `at L=(276,440) wall to ground must still block, got x=${st.player.x}`);

    World.restart(st, lv);
    dragTo(st, lv, 420, 440);
    World.clickSurface(st, lv, 675, 440);
    settle(st, lv);
    assert.ok(approx(st.player.x, 675), `at L=(420,440) wall foot clipped out, expected x=675, got ${st.player.x}`);
  }

  // Discovery #2: Delete door_lintel, goal=(1000,440), concave 0.5x R=200.
  // L=(420,440) -> walk x=840 -> L=(620,440) -> walk back to concave door image (810,440) -> WIN!
  {
    const lv = clone(lv11);
    lv.solids = lv.solids.filter((s) => s.id !== "door_lintel");
    lv.goal = { x: 1000, y: 440 };
    lv.initialLens = { ...lv.initialLens, x: 420, y: 440, r: 200, m: 0.5 };
    lv.mounts[0].defaultX = 420;

    const st = World.createLevelState(lv);
    World.clickSurface(st, lv, 840, 440);
    settle(st, lv);
    assert.ok(approx(st.player.x, 840));
    assert.equal(st.won, false);

    // Dragging lens from 420 to 620 sweeps door image to 810 (does not pass 840), then click (810,440) -> WIN!
    dragTo(st, lv, 620, 440);
    assert.equal(st.won, false);
    World.clickSurface(st, lv, 810, 440);
    settle(st, lv);
    assert.equal(st.won, true, "walking into valid 0.5x concave door image at (810,440) must win");

    // Negative check A: Occluding the threshold (遮住门槛后不可用) -> must NOT win!
    const lvOccluded = clone(lv);
    lvOccluded.solids.push({ id: "plug", terrain: "fixed", x: 990, y: 426, w: 20, h: 14 });
    const stOcc = World.createLevelState(lvOccluded);
    World.clickSurface(stOcc, lvOccluded, 840, 440); settle(stOcc, lvOccluded);
    dragTo(stOcc, lvOccluded, 620, 440);
    World.clickSurface(stOcc, lvOccluded, 810, 440); settle(stOcc, lvOccluded);
    assert.equal(stOcc.won, false, "occluded threshold must not win");

    // Negative check B: Only door top visible inside lens (只露出门顶) -> must NOT win!
    const stTopOnly = World.createLevelState(lv);
    World.clickSurface(stTopOnly, lv, 810, 440); settle(stTopOnly, lv);
    dragTo(stTopOnly, lv, 620, 290); // threshold image (810, 365) has dist 204.3 > 200, only arch top inside
    assert.equal(stTopOnly.won, false, "only door top inside lens must not win");

    // Negative check C: Sweeping door image across player mid-drag must NOT win!
    const stSweep = World.createLevelState(lv);
    World.clickSurface(stSweep, lv, 810, 440); settle(stSweep, lv);
    World.beginLensDrag(stSweep, lv);
    World.updateLensDrag(stSweep, lv, 620, 440); // door image is right on (810,440) WHILE still dragging!
    assert.equal(stSweep.won, false, "mid-drag sweep over threshold must not win");
    World.updateLensDrag(stSweep, lv, 700, 440); // door image moves on to (850,440) before release
    World.endLensDrag(stSweep, lv);
    assert.equal(stSweep.won, false, "sweeping door image past stationary player must not win");
  }
  console.log("[PASS] 7 · 门与换景及两项原型发现：凸镜裁墙脚过墙、凹镜门影通关、遮门槛/仅露门顶/掠过防误判全部通过");
}

// ============================================================================
// 8. 编辑器 v3.0 校验与多层回放集成检查
// ============================================================================
{
  const multiLv = {
    id: "editor-v3-drop",
    title: "多层撤桥回放测试",
    start: { x: 80, y: 260 },
    goal: { x: 480, y: 580 },
    initialLens: { mountId: "free", x: 300, y: 140, r: 120, m: 2 },
    mounts: [{ id: "free", kind: "free", defaultX: 300, defaultY: 140 }],
    solids: [
      { id: "top_bank", terrain: "fixed", x: 0, y: 260, w: 220, h: 120 },
      { id: "mid_plat", terrain: "platform", x: 220, y: 400, w: 120, h: 20 },
      { id: "bot_floor", terrain: "fixed", x: 220, y: 580, w: 320, h: 120 }
    ]
  };
  assert.equal(Checks.validate(multiLv), multiLv);
  assert.throws(
    () => Checks.validate({ ...multiLv, solids: [{ ...multiLv.solids[0], terrain: "invalid" }] }),
    /地形分类/
  );
  const info = Checks.inspect(multiLv, 0);
  assert.deepEqual(info.errors, []);
  assert.equal(info.dropReachable.length, 1, "editor inspect should detect active-drop reachable mid_plat");
  assert.equal(info.dropLinks.length, 1);

  const replayRes = Checks.replay(multiLv, [
    { op: "clickWalk", x: 280, y: 400 }, // active drop from top_bank (220,260) -> (228,400) -> walk 280
    { op: "clickWalk", x: 480, y: 580 } // active drop from mid_plat (340,400) -> (348,580) -> walk 480 (goal)
  ]);
  assert.equal(replayRes.won, true, replayRes.message);
  console.log("[PASS] 8 · 编辑器 v3.0 校验：terrain 字段校验、单次下落可达预览与多层下落自动回放通过");
}

// ============================================================================
// 9. 拖镜碰人临界限位不回弹：原地拖不动 + 持续受阻提示 + 同手势可顺滑拖回
// ============================================================================
{
  // 9A. 1-1 自由手持凸镜：学徒站在近崖处 (x=780)，向右拖镜从 520 拉向 1000（斜带微小 Y 偏移）
  // 放大断崖触及学徒右脚时应直接停在临界点 (~932)，绝不弹回 520，且保持 dragging=true 与 conflict 提示；
  // 不松手往回拉到 700 时立即顺滑跟随并清除受阻提示。
  const lv = clone(lv11);
  const st = World.createLevelState(lv);
  dragTo(st, lv, 276, 440);
  World.clickSurface(st, lv, 780, 440);
  settle(st, lv);
  dragTo(st, lv, 520, 440);

  World.beginLensDrag(st, lv);
  const uBlocked = World.updateLensDrag(st, lv, 1000, 446); // diagonal pull tests tangent-slide feedback retention!
  assert.equal(uBlocked.blocked, true, "diagonal pull past player foot support must report blocked");
  assert.equal(uBlocked.autoRestored, undefined);
  assert.equal(st.lens.dragging, true, "drag gesture must remain active while held against stop");
  assert.ok(st.lens.x > 925 && st.lens.x < 940, `lens should stop right at critical limit (~932), got ${st.lens.x}`);
  assert.ok(st.feedback.conflict && st.feedback.conflict.pullTarget, "conflict with pullTarget must stay visible");

  // Still holding mouse: pull back to safe position (700, 440) -> glides back and clears conflict!
  const uBack = World.updateLensDrag(st, lv, 700, 440);
  assert.equal(uBack.blocked, false);
  assert.ok(approx(st.lens.x, 700));
  assert.equal(st.feedback.conflict, null);

  // Pull into limit again and release -> stays at limit (~932) and keeps conflict feedback visible!
  World.updateLensDrag(st, lv, 1000, 440);
  const stopX = st.lens.x;
  World.endLensDrag(st, lv);
  assert.ok(approx(st.lens.x, stopX), "releasing at limit must keep lens at limit, not snap back");
  assert.ok(st.feedback.conflict, "conflict explanation stays visible on release at limit");

  // 9B. 1-3 导轨升降台偏左缘 (x=610) 下拉：停在圆框临界点 (~450.5) 拖不动，不弹回 392
  const lv3 = clone(lv13);
  const st3 = World.createLevelState(lv3);
  World.clickSurface(st3, lv3, 230, 440); settle(st3, lv3);
  dragTo(st3, lv3, 212, 440);
  World.clickSurface(st3, lv3, 464, 440); settle(st3, lv3);
  World.rackLens(st3, lv3);
  World.mountLens(st3, lv3, "rail_v");
  World.clickSurface(st3, lv3, 610, 440); settle(st3, lv3);

  World.beginLensDrag(st3, lv3);
  const rBlock = World.updateLensDrag(st3, lv3, 700, 468);
  assert.equal(rBlock.blocked, true);
  assert.equal(st3.lens.dragging, true);
  assert.ok(st3.lens.y > 448 && st3.lens.y < 453, `rail lens must clamp at ~450.5, not bounce to 392, got ${st3.lens.y}`);
  assert.ok(st3.feedback.conflict);
  World.endLensDrag(st3, lv3);
  assert.ok(st3.lens.y > 448 && st3.lens.y < 453);
  // 9C. 自由镜高度偏离地面较大 (Ly=380，镜内地面下沉至500，镜缘形成60px落差) 横扫向学徒 (x=780) 时：
  // 镜缘接触学徒左脚 (~572) 即原地止挡拖不动，不回弹到起点 (520)，且保留 conflict 提示！
  {
    const lvHigh = clone(lv11);
    const stH = World.createLevelState(lvHigh);
    dragTo(stH, lvHigh, 276, 440);
    World.clickSurface(stH, lvHigh, 780, 440); settle(stH, lvHigh);
    dragTo(stH, lvHigh, 520, 380);

    World.beginLensDrag(stH, lvHigh);
    const uHigh = World.updateLensDrag(stH, lvHigh, 850, 380);
    assert.equal(uHigh.blocked, true);
    assert.equal(stH.lens.dragging, true);
    assert.ok(stH.lens.x > 570 && stH.lens.x < 595, `high-offset lens rim must clamp against player foot (~581), got ${stH.lens.x}`);
    assert.ok(stH.feedback.conflict);
    World.endLensDrag(stH, lvHigh);
  }
  console.log("[PASS] 9 · 拖镜碰人限位不回弹：平扫微偏顺滑过人、临界原地止挡拖不动、斜拖保留提示、同手势回拉全部通过");
}

// ============================================================================
// 10. 复核三项问题回归测试：镜缘微偏容错 / 编辑器与游戏下落一致 / 固定纹理静止参照
// ============================================================================
{
  // 10A. 镜缘微偏容错：1-1 在不同站位与 ±5px 纵向偏移下横扫过人并接桥均应一次成功，
  // 而主动纵向偏移 ±10px 仍保留止挡限位能力。
  for (const px of [520, 600, 700, 780]) {
    for (const dy of [-5, -3, -2, -1, 0, 1, 2, 3, 5]) {
      for (const midX of [px - 200, px - 190, px, px + 190, px + 200]) {
        const st = World.createLevelState(clone(lv11));
        dragTo(st, lv11, 276, 440);
        World.clickSurface(st, lv11, px, 440);
        settle(st, lv11);
        World.beginLensDrag(st, lv11);
        World.updateLensDrag(st, lv11, midX, 440 + dy);
        World.updateLensDrag(st, lv11, 755, 440);
        World.endLensDrag(st, lv11);
        assert.ok(
          Math.abs(st.lens.x - 755) <= 12.1 && !st.player.falling,
          `px=${px} dy=${dy} midX=${midX} failed: lens=(${st.lens.x.toFixed(1)},${st.lens.y.toFixed(1)})`
        );
      }
    }
  }
  // Intentional ±10px vertical shift still triggers hard-stop limit (does not auto-flatten user's deliberate move)
  {
    const st = World.createLevelState(clone(lv11));
    dragTo(st, lv11, 276, 440);
    World.clickSurface(st, lv11, 700, 440);
    settle(st, lv11);
    World.beginLensDrag(st, lv11);
    const u = World.updateLensDrag(st, lv11, 500, 450);
    assert.equal(u.blocked, true, "deliberate +10px vertical shift into player must still be blocked");
    assert.ok(st.lens.x < 500);
    World.endLensDrag(st, lv11);
  }

  // 10B. 左侧存在同高三级向下台阶时，右侧下层平台仍可主动下落，且编辑器预览与游戏完全一致
  {
    const stairLv = {
      id: "left-stairs-right-drop",
      start: { x: 400, y: 260 },
      goal: { x: 640, y: 400 },
      initialLens: { inRack: true, mountId: null, x: 120, y: 120, r: 80, m: 2 },
      mounts: [{ id: "free", kind: "free" }],
      solids: [
        { id: "upper", terrain: "fixed", x: 300, y: 260, w: 200, h: 120 }, // right edge (500,260)
        { id: "stair1", terrain: "fixed", x: 260, y: 278, w: 40, h: 120 }, // step down 18
        { id: "stair2", terrain: "fixed", x: 220, y: 296, w: 40, h: 120 }, // step down 18
        { id: "stair3", terrain: "fixed", x: 180, y: 314, w: 40, h: 120 }, // step down 18
        { id: "left_low", terrain: "fixed", x: 60, y: 400, w: 120, h: 120 }, // same y=400 as right_drop, disconnected!
        { id: "right_drop", terrain: "fixed", x: 500, y: 400, w: 200, h: 120 } // reachable via single active drop!
      ]
    };
    const info = Checks.inspect(stairLv, 0);
    assert.ok(
      info.dropReachable.some((f) => Math.abs(f.y - 400) <= 0.5 && f.x1 >= 500),
      "editor preview must show right_drop reachable"
    );
    const st = World.createLevelState(stairLv);
    const res = World.clickSurface(st, stairLv, 640, 400);
    assert.equal(res.activeDrop, true, "game must allow dropping onto right_drop even with unrelated left y=400 ground");
    settle(st, stairLv);
    assert.ok(approx(st.player.x, 640) && approx(st.player.y, 400));
    assert.equal(st.won, true);

    // Same-height rule preserved: if player starts at left_low (y=400) and clicks disconnected right_drop (y=400),
    // neither editor preview nor game allows dropping from a same-height cliff across a gap.
    const sameHLv = clone(stairLv);
    sameHLv.start = { x: 100, y: 400 };
    sameHLv.solids = [
      { id: "left_low", terrain: "fixed", x: 60, y: 400, w: 120, h: 120 },
      { id: "right_drop", terrain: "fixed", x: 500, y: 400, w: 200, h: 120 }
    ];
    assert.equal(Checks.inspect(sameHLv, 0).dropReachable.length, 0);
    const stSame = World.createLevelState(sameHLv);
    const resSame = World.clickSurface(stSame, sameHLv, 640, 400);
    assert.equal(resSame.activeDrop, false);
  }

  // 10C. 固定地形斜纹在屏幕空间保持 0px 静止，独立平台刻痕严格随平台移动
  {
    const vm = require("node:vm");
    const fs = require("node:fs");
    const path = require("node:path");
    const sandbox = {
      OA: { Optics, NavGraph, WorldState: World },
      globalThis: null
    };
    sandbox.globalThis = sandbox;
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js/client/renderer.js"), "utf8"), sandbox);

    function captureMarks(lensX) {
      let matrix = [1, 0, 0, 1, 0, 0];
      const stack = [];
      let clipRect = null;
      const fixedHatches = new Set();
      const platTicks = new Set();
      let curStyle = "";
      let lastMove = null;
      const ctx = {
        save() { stack.push([matrix.slice(), clipRect, curStyle]); },
        restore() { [matrix, clipRect, curStyle] = stack.pop(); },
        translate(tx, ty) { matrix = [matrix[0], 0, 0, matrix[3], matrix[4] + matrix[0] * tx, matrix[5] + matrix[3] * ty]; },
        scale(sx, sy) { matrix = [matrix[0] * sx, 0, 0, matrix[3] * sy, matrix[4], matrix[5]]; },
        clearRect() {}, fillRect() {}, strokeRect() {}, fill() {}, stroke() {}, setLineDash() {}, fillText() {},
        beginPath() { lastMove = null; }, closePath() {}, arc() {},
        rect(x, y, w, h) { clipRect = [x, y, w, h]; },
        clip() {},
        moveTo(x, y) { lastMove = [matrix[0] * x + matrix[4], matrix[3] * y + matrix[5]]; },
        lineTo(x, y) {
          const sx = matrix[0] * x + matrix[4];
          const sy = matrix[3] * y + matrix[5];
          if (curStyle === "rgba(27, 27, 27, 0.14)" && lastMove) {
            // Line invariant c = x_screen + y_screen
            fixedHatches.add(Math.round((sx + sy) * 100) / 100);
          }
          if (curStyle === "#6e4918" && lastMove && Math.abs(sx - lastMove[0]) < 0.01) {
            platTicks.add(Math.round(sx * 100) / 100);
          }
        },
        set strokeStyle(v) { curStyle = v; },
        get strokeStyle() { return curStyle; },
        set fillStyle(v) {}, set lineWidth(v) {}, set lineCap(v) {}, set font(v) {}, set textAlign(v) {}, set globalAlpha(v) {}
      };
      const testLv = {
        id: "hatch-check",
        start: { x: 200, y: 440 },
        goal: { x: 900, y: 440 },
        initialLens: { mountId: "free", x: lensX, y: 440, r: 160, m: 2 },
        mounts: [{ id: "free", kind: "free" }],
        solids: [
          { id: "shore", terrain: "fixed", x: 100, y: 440, w: 300, h: 120 },
          { id: "slab", terrain: "platform", x: 420, y: 440, w: 120, h: 20 }
        ]
      };
      const st = World.createLevelState(testLv);
      sandbox.OA.Renderer.render(ctx, st, testLv, { debug: false, blind: true });
      return { fixedHatches: Array.from(fixedHatches).sort((a, b) => a - b), platTicks: Array.from(platTicks).sort((a, b) => a - b) };
    }

    const m0 = captureMarks(360);
    const m5 = captureMarks(365);
    assert.deepEqual(m0.fixedHatches, m5.fixedHatches, "fixed-terrain hatch invariants (x+y) must stay 0px stationary");
    const shifted = m0.platTicks.some((t0) => m5.platTicks.some((t5) => approx(t5 - t0, -5, 0.05)));
    assert.equal(shifted, true, "independent platform ticks must shift -5px when 2x lens moves +5px");
  }
  console.log("[PASS] 10 · 复核三项修复：±5px 镜缘微偏容错、左楼梯下右侧主动下落一致性、固定纹理静止与平台刻痕随动通过");
}

console.log("\nALL DESIGN_SPEC v3.0 ACCEPTANCE SCENARIOS PASSED.");
