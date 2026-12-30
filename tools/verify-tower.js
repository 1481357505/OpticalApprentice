"use strict";

// Headless Verification for 1-3《消失的楼层》(worldWidth=2560)
// Reads data/drafts/tower-vanishing-floor.json directly and uses production core unchanged.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Optics = require("../js/core/optics.js");
const NavGraph = require("../js/core/nav-graph.js");
const World = require("../js/core/world-state.js");
const Checks = require("../js/editor/checks.js");
const builtInData = require("../data/levels.json");

const draftPath = path.join(__dirname, "..", "data", "drafts", "tower-vanishing-floor.json");
const tower = JSON.parse(fs.readFileSync(draftPath, "utf8"));
const clone = (o) => JSON.parse(JSON.stringify(o));
const approx = (a, b, tol = 0.6) => Math.abs(a - b) <= tol;

function settle(state, level, maxFrames = 1200) {
  const trace = [];
  let frames = 0;
  while ((state.player.walking || state.player.falling) && frames < maxFrames) {
    World.step(state, level, 1 / 60);
    trace.push({ x: state.player.x, y: state.player.y, falling: state.player.falling });
    frames++;
  }
  assert.equal(state.player.walking, false, "motion did not settle within frame budget");
  assert.equal(state.player.falling, false, "falling flag stayed true after settle");
  return trace;
}

function dragTo(state, level, x, y, subCalls = 1, snapOpts) {
  const b = World.beginLensDrag(state, level);
  assert.ok(b.ok, `beginLensDrag failed: ${b.reason}`);
  const sx = state.lens.x;
  const sy = state.lens.y;
  let lastRes = null;
  for (let i = 1; i <= subCalls; i++) {
    const r = i / subCalls;
    lastRes = World.updateLensDrag(state, level, sx + (x - sx) * r, sy + (y - sy) * r);
    if (lastRes.startedFall || lastRes.autoRestored) break;
  }
  const endRes = World.endLensDrag(state, level, snapOpts);
  return { drag: lastRes, end: endRes };
}

function execStep(state, level, s, dragSubs = 1) {
  if (s.op === "dragLens") {
    const r = dragTo(state, level, s.x, s.y, dragSubs);
    settle(state, level);
    return r;
  }
  if (s.op === "clickWalk") {
    const r = World.clickSurface(state, level, s.x, s.y);
    assert.ok(r.ok, `clickWalk(${s.x},${s.y}) failed: ${r.reason}`);
    const trace = settle(state, level);
    return { ...r, trace };
  }
  if (s.op === "rackLens") {
    const r = World.rackLens(state, level);
    settle(state, level);
    return r;
  }
  if (s.op === "mountLens") {
    const r = World.mountLens(state, level, s.mountId, s.x, s.y);
    settle(state, level);
    return r;
  }
  throw new Error("Unknown op: " + s.op);
}

function runPrefix(steps, count, dragSubs = 1) {
  const st = World.createLevelState(tower);
  for (let i = 0; i < count; i++) {
    const r = execStep(st, tower, steps[i], dragSubs);
    if (steps[i].op === "dragLens") {
      assert.equal(r.drag.blocked, false, `step ${i + 1} drag blocked: ${st.feedback.conflict?.reason}`);
    } else if (steps[i].op === "rackLens" || steps[i].op === "mountLens") {
      assert.equal(r.ok, true, `step ${i + 1} ${steps[i].op} failed: ${r.reason}`);
    }
  }
  return st;
}

// ============================================================================
// 1. Metadata, schema, and single-source checks
// ============================================================================
{
  assert.equal(Optics.LOGIC_W, 1280, "LOGIC_W must stay 1280");
  assert.equal(Optics.LOGIC_H, 720, "LOGIC_H must stay 720");
  assert.equal(tower.key, "tower-vanishing-floor");
  assert.equal(tower.id, "1-3-tower");
  assert.equal(tower.worldWidth, 2560);
  assert.equal(Optics.getWorldWidth(tower), 2560);
  assert.equal(tower.mounts.length, 1);
  assert.equal(tower.mounts[0].kind, "free");
  assert.equal(tower.initialLens.m, 2);
  assert.equal(tower.initialLens.r, 200);
  assert.equal(tower.backRoom, undefined);
  assert.equal(tower.solution.length, 21);

  const platforms = tower.solids.filter((s) => s.terrain === "platform").map((s) => s.id).sort();
  assert.deepEqual(platforms, ["blindLift", "openLift"]);

  assert.equal(Checks.validate(tower), tower);
  const info = Checks.inspect(tower, 0);
  assert.deepEqual(info.errors, []);

  // Old built-in levels remain default 1280 width and preserve prototype 1-3
  for (const lv of builtInData.levels) {
    assert.equal(Optics.getWorldWidth(lv), 1280);
  }
  assert.ok(builtInData.levels.some((l) => l.id === "1-3" && l.key === "boarding-lift"));
  console.log("[PASS] 1 · 草稿元数据、Schema、宽世界默认隔离与平台分类检查通过");
}

// ============================================================================
// 2. Main solution (21 steps) & Alt solution (23 steps) across 1/8/32 drag slices
//    with per-step support assertions & exact step-by-step undo chain!
// ============================================================================
const altSteps = [
  ...tower.solution.slice(0, 17),
  { op: "dragLens", x: 1625, y: 360 },
  { op: "clickWalk", x: 1390, y: 200 },
  ...tower.solution.slice(17)
];
assert.equal(altSteps.length, 23);

for (const [label, steps, isAlt] of [
  ["主解 21 步", tower.solution, false],
  ["另解 23 步", altSteps, true]
]) {
  for (const subs of [1, 8, 32]) {
    const st = World.createLevelState(tower);
    const snapStack = [JSON.stringify(World.makeSnapshot(st))];
    let step5Dropped = false;
    let step18Fell = null;

    for (let i = 0; i < steps.length; i++) {
      const s = steps[i];
      const beforeHist = st.history.length;
      const res = execStep(st, tower, s, subs);

      if (s.op === "dragLens") {
        assert.equal(res.drag.blocked, false, `${label} subs=${subs} step ${i + 1} unexpected drag block`);
      } else if (s.op === "rackLens" || s.op === "mountLens") {
        assert.equal(res.ok, true, `${label} subs=${subs} step ${i + 1} failed: ${res.reason}`);
      }

      // Every action records exactly 1 history entry
      assert.equal(st.history.length, beforeHist + 1, `${label} subs=${subs} step ${i + 1} history delta != 1`);
      snapStack.push(JSON.stringify(World.makeSnapshot(st)));

      // Specific milestone checks
      const stepNo = i + 1;
      if (stepNo === 5) {
        assert.equal(res.activeDrop, true, "step 5 must actively drop");
        assert.ok(res.trace.some((p) => p.falling && approx(p.x, 708, 0.5)), "step 5 must step out near x=708 and fall");
        assert.ok(approx(st.player.x, 1060) && approx(st.player.y, 520));
        step5Dropped = true;
      }
      if (stepNo === 11) {
        assert.equal(st.player.support?.terrain, "platform");
        assert.equal(st.player.support?.sourceId, "openLift");
        assert.equal(st.player.support?.layer, "live");
      }
      if (stepNo === 12) {
        assert.ok(approx(st.player.x, 2300) && approx(st.player.y, 360));
        assert.equal(st.player.support?.sourceId, "openLift");
      }
      if (stepNo === 16) {
        assert.ok(approx(st.player.x, 1590) && approx(st.player.y, 360));
        assert.equal(st.player.support?.terrain, "platform");
        assert.equal(st.player.support?.sourceId, "blindLift");
        assert.equal(st.player.support?.layer, "live");
      }
      if (stepNo === 17) {
        assert.ok(approx(st.player.x, 1590) && approx(st.player.y, 200));
        assert.equal(st.player.support?.terrain, "platform");
        assert.equal(st.player.support?.sourceId, "blindLift");
        assert.equal(st.player.support?.layer, "live");
      }
      if (!isAlt && stepNo === 18) {
        step18Fell = !!res.startedFall;
        assert.equal(res.startedFall, false, "main step 18 rackLens must NOT fall");
        assert.ok(approx(st.player.x, 1590) && approx(st.player.y, 200), "main step 18 foot must not jump");
        assert.equal(st.player.support?.terrain, "fixed");
        assert.equal(st.player.support?.sourceId, "roof");
        assert.equal(st.player.support?.layer, "base");
      }
      if (isAlt && stepNo === 18) {
        assert.ok(approx(st.player.x, 1555, 1.0) && approx(st.player.y, 200), `alt step 18 expected ~1555, got ${st.player.x}`);
        assert.equal(st.player.support?.sourceId, "blindLift");
      }
      if (isAlt && stepNo === 19) {
        assert.ok(approx(st.player.x, 1390) && approx(st.player.y, 200));
        assert.equal(st.player.support?.terrain, "fixed");
        assert.equal(st.player.support?.sourceId, "roof");
      }
      if (isAlt && stepNo === 20) {
        assert.equal(res.startedFall, false);
        assert.equal(st.player.support?.sourceId, "roof");
      }
    }

    assert.equal(step5Dropped, true);
    if (!isAlt) assert.equal(step18Fell, false);
    assert.equal(st.won, true, `${label} subs=${subs} did not win`);
    assert.ok(approx(st.player.x, 225) && approx(st.player.y, 200));

    // Step-by-step exact undo back to start!
    for (let k = snapStack.length - 2; k >= 0; k--) {
      const u = World.undo(st, tower);
      assert.equal(u.ok, true);
      assert.equal(JSON.stringify(World.makeSnapshot(st)), snapStack[k], `${label} subs=${subs} undo mismatch at index ${k}`);
    }
    assert.equal(st.history.length, 0);
    assert.equal(st.won, false);

    // Restart after replay produces exact initial state
    World.restart(st, tower);
    assert.equal(JSON.stringify(World.makeSnapshot(st)), snapStack[0]);
  }
  console.log(`[PASS] 2 · ${label} 在 1/8/32 次分段拖动下均通关，且每步支撑与逐步撤销完全一致`);
}

// ============================================================================
// 3. Acceptance table counterexamples & lock/recovery branches
// ============================================================================
{
  // 3A. Initial: clicking goal (225,200) or (580,360) cannot ascend/pass thin wall (stops ~372)
  {
    const st = World.createLevelState(tower);
    World.clickSurface(st, tower, 225, 200); settle(st, tower);
    assert.equal(st.won, false);
    assert.ok(approx(st.player.y, 360));
    World.clickSurface(st, tower, 580, 360); settle(st, tower);
    assert.equal(st.won, false);
    assert.ok(st.player.x >= 365 && st.player.x <= 380, `expected stop near 372, got ${st.player.x}`);
    assert.ok(st.feedback.blockedMarker);
  }

  // 3B. After step 3: mount centered gap (970,520), click (1060,520) -> walks to edge facing target, does NOT drop, persistent cue shown, undo restores cleanly
  {
    const st = runPrefix(tower.solution, 3);
    const snapBefore = World.makeSnapshot(st);
    const m = World.mountLens(st, tower, "free", 970, 520);
    assert.equal(m.ok, true);
    const snapMounted = World.makeSnapshot(st);
    const c = World.clickSurface(st, tower, 1060, 520);
    settle(st, tower);
    assert.equal(!!c.activeDrop, false);
    assert.ok(approx(st.player.y, 360), "must NOT drop onto disconnected lower ground");
    assert.ok(approx(st.player.x, 842, 1.5), `expected walk to opening edge ~842, got ${st.player.x}`);
    assert.ok(st.feedback.dropFailCue, "must emit persistent dropFailCue");
    assert.equal(st.won, false);
    World.undo(st, tower);
    assert.deepEqual(World.makeSnapshot(st), snapMounted);
    World.undo(st, tower);
    assert.deepEqual(World.makeSnapshot(st), snapBefore);
  }

  // 3C. During step 5 fall: lock walk/rack/drag/mount, land at (1060,520), single undo restores step 4
  {
    const st = runPrefix(tower.solution, 4);
    const snapStep4 = World.makeSnapshot(st);
    const c = World.clickSurface(st, tower, 1060, 520);
    assert.equal(c.activeDrop, true);
    while (!st.player.falling) World.step(st, tower, 1 / 60);
    World.step(st, tower, 1 / 60);
    assert.equal(st.player.falling, true);
    assert.equal(World.clickSurface(st, tower, 580, 360).locked, true);
    assert.equal(World.rackLens(st, tower).locked, true);
    assert.equal(World.beginLensDrag(st, tower).locked, true);
    assert.equal(World.mountLens(st, tower, "free", 1266, 520).locked, true);
    const lockedLensX = st.lens.x;
    settle(st, tower);
    assert.equal(st.lens.x, lockedLensX);
    assert.ok(approx(st.player.x, 1060) && approx(st.player.y, 520));
    World.undo(st, tower);
    assert.deepEqual(World.makeSnapshot(st), snapStep4);
  }

  // 3D. After step 6: mount only on westPier (1126,520), click (1690,520) -> stops near x=1086
  {
    const st = runPrefix(tower.solution, 6);
    World.mountLens(st, tower, "free", 1126, 520);
    World.clickSurface(st, tower, 1690, 520);
    settle(st, tower);
    assert.ok(st.player.x >= 1075 && st.player.x <= 1098, `expected stop near 1086, got ${st.player.x}`);
    assert.equal(st.won, false);
  }

  // 3E. After step 7: stand under lintel (1250,520), rackLens rejected, walking past lintel succeeds
  {
    const st = runPrefix(tower.solution, 7);
    World.clickSurface(st, tower, 1250, 520); settle(st, tower);
    const snap = World.makeSnapshot(st);
    const rej = World.rackLens(st, tower);
    assert.equal(rej.ok, false);
    assert.ok(st.feedback.conflict);
    assert.deepEqual(World.makeSnapshot(st), snap);
    World.clickSurface(st, tower, 1690, 520); settle(st, tower);
    assert.ok(approx(st.player.x, 1690) && approx(st.player.y, 520));
  }

  // 3F. After step 16: early rackLens falls to (1590,520), undo restores blindLift
  {
    const st = runPrefix(tower.solution, 16);
    const snap16 = World.makeSnapshot(st);
    const r = World.rackLens(st, tower);
    assert.equal(r.ok, true);
    assert.equal(r.startedFall, true);
    settle(st, tower);
    assert.ok(approx(st.player.x, 1590) && approx(st.player.y, 520));
    assert.equal(st.won, false);
    World.undo(st, tower);
    assert.deepEqual(World.makeSnapshot(st), snap16);
  }

  // 3G. After step 16: drag only to (1590,340) (foot y=220), rackLens rejected, continuing to 360 works
  {
    const st = runPrefix(tower.solution, 16);
    // Keep the raw 20px mismatch for this negative test. A normal release
    // would snap the lens to y=360 and correctly allow stowing it.
    dragTo(st, tower, 1590, 340, 1, { radius: 0 });
    assert.ok(approx(st.lens.y, 340));
    assert.ok(approx(st.player.y, 220));
    const rej = World.rackLens(st, tower);
    assert.equal(rej.ok, false);
    assert.equal(st.lens.inRack, false);
    assert.ok(approx(st.player.y, 220));
    dragTo(st, tower, 1590, 360);
    assert.ok(approx(st.player.y, 200));
    const okRack = World.rackLens(st, tower);
    assert.equal(okRack.ok, true);
    assert.equal(okRack.startedFall, false);
    assert.equal(st.player.support?.sourceId, "roof");
  }

  // With release snapping enabled the same pointer target should line up.
  {
    const st = runPrefix(tower.solution, 16);
    const result = dragTo(st, tower, 1590, 340);
    assert.ok(result.end.snapped);
    assert.ok(approx(st.lens.y, 360) && approx(st.player.y, 200));
    assert.ok(World.rackLens(st, tower).ok);
    assert.equal(st.player.support?.sourceId, "roof");
  }

  // 3H. After step 17: click (1390,200) stops at board edge ~1534 still on blindLift; undo returns to 1590
  {
    const st = runPrefix(tower.solution, 17);
    const snap17 = World.makeSnapshot(st);
    World.clickSurface(st, tower, 1390, 200); settle(st, tower);
    assert.ok(approx(st.player.x, 1534, 1.5), `expected stop near 1534, got ${st.player.x}`);
    assert.equal(st.player.support?.sourceId, "blindLift");
    World.undo(st, tower);
    assert.deepEqual(World.makeSnapshot(st), snap17);
  }

  // 3I. After step 18: without mounting lens, click (700,200) stops right of crown ~1150
  {
    const st = runPrefix(tower.solution, 18);
    World.clickSurface(st, tower, 700, 200); settle(st, tower);
    assert.ok(st.player.x >= 1142 && st.player.x <= 1158, `expected stop near 1150, got ${st.player.x}`);
    assert.equal(st.won, false);
  }

  console.log("[PASS] 3 · 设计稿验收表全部反例、锁镜、失托下落、拒绝收镜与板端止步通过");
}

// ============================================================================
// 4. Boarding tolerance: distinguish raw geometry vs client ±10px alignment!
// ============================================================================
{
  // Raw placement keeps its real elevation. Test both sides of the flat-seam
  // tolerance before the client's placement magnet gets involved.
  for (const dy of [-11, -10, -3, 3, 10, 11]) {
    const st = runPrefix(tower.solution, 14);
    assert.ok(World.mountLens(st, tower, "free", 1590, 200 + dy).ok);
    assert.equal(st.lens.y, 200 + dy);
    const result = World.clickSurface(st, tower, 1590, 360);
    settle(st, tower);
    const canBoard = Math.abs(dy) <= 10;
    assert.equal(result.reachable, canBoard, "raw lift offset " + dy);
    assert.equal(st.player.support?.sourceId, canBoard ? "blindLift" : "east");
    assert.ok(approx(st.player.y, canBoard ? 360 - dy : 360));
  }

  // Client alignment via WorldState.resolveFreePlacement handles ±10px vertical offsets cleanly!
  for (const dy of [-10, -8, -6, -3, -1, 0, 1, 3, 6, 8, 10]) {
    const st = runPrefix(tower.solution, 14);
    const aligned = World.resolveFreePlacement(st, tower, 1590, 200 + dy, 10);
    assert.ok(approx(aligned.y, 200, 0.01), `dy=${dy} expected align to 200, got ${aligned.y}`);
    const m = World.mountLens(st, tower, "free", aligned.x, aligned.y);
    assert.equal(m.ok, true);
    World.clickSurface(st, tower, 1590, 360);
    settle(st, tower);
    assert.ok(approx(st.player.x, 1590) && approx(st.player.y, 360), `dy=${dy} failed to board blindLift`);
    assert.equal(st.player.support?.sourceId, "blindLift");
  }

  // Far offset (±20px) must NOT snap silently
  {
    const st = runPrefix(tower.solution, 14);
    assert.equal(World.resolveFreePlacement(st, tower, 1590, 180, 10).aligned, false);
    assert.equal(World.resolveFreePlacement(st, tower, 1590, 220, 10).aligned, false);
  }

  console.log("[PASS] 4 · 登板高差 ±10px 可通行、±11px 阻挡，客户端对齐通过");
}

// ============================================================================
// 5. Horizontal ±10 / ±20 spot-check on key steps (1, 4, 7, 10, 15, 19)
// ============================================================================
{
  const expected = {
    1: { dxStep: [0], checkAt: 1, check: (s) => approx(s.player.x, 580) && approx(s.player.y, 360) },
    4: { dxStep: [3], checkAt: 4, check: (s) => approx(s.player.x, 1060) && approx(s.player.y, 520) },
    7: { dxStep: [6], checkAt: 7, check: (s) => approx(s.player.x, 1690) && approx(s.player.y, 520) },
    10: { dxStep: [9, 11], checkAt: 12, check: (s) => approx(s.player.x, 1860) && approx(s.player.y, 360) },
    15: { dxStep: [14, 16], checkAt: 17, check: (s) => s.player.support?.sourceId === "roof" && approx(s.player.y, 200) },
    19: { dxStep: [18], checkAt: 20, check: (s) => s.won === true }
  };

  for (const dx of [-20, -10, 10, 20]) {
    for (const [stepStr, cfg] of Object.entries(expected)) {
      const steps = clone(tower.solution);
      for (const idx of cfg.dxStep) {
        steps[idx].x += dx;
      }
      const st = World.createLevelState(tower);
      for (let i = 0; i < steps.length; i++) {
        execStep(st, tower, steps[i], 1);
        if (i === cfg.checkAt) {
          assert.equal(cfg.check(st), true, `horizontal offset dx=${dx} on step ${stepStr} failed at idx ${i}`);
        }
      }
      assert.equal(st.won, true, `horizontal offset dx=${dx} on step ${stepStr} did not win`);
    }
  }
  console.log("[PASS] 5 · 关键步骤 (1/4/7/10/15/19) 横向 ±10 / ±20 抽样全部通关");
}

// ============================================================================
// 6. Rim step-out, first contact and persistent failure feedback
// ============================================================================
{
  function atRim(level, cx, cy, px) {
    const st = World.createLevelState(level);
    st.lens.x = cx;
    st.lens.y = cy;
    st.player.x = px;
    st.player.y = 360;
    World.rebuildDerived(st, level);
    World.refreshSupportState(st);
    assert.equal(st.player.support?.sourceId, "walk");
    return st;
  }

  // The original right-to-left example lands exactly on the x=945 edge.
  // The other two positions isolate the curved lip in each direction.
  for (const [cx, px] of [[800, 1015], [740, 1015], [800, 580]]) {
    const st = atRim(tower, cx, 260, px);
    const before = World.makeSnapshot(st);
    const result = World.clickSurface(st, tower, 750, 520);
    assert.ok(result.activeDrop && result.reachable);
    const { edgeX, dropX, landY } = st.feedback.dropCue;
    const step = (dropX - edgeX) * Math.sign(cx - px);
    assert.ok(step > 16 && step <= 32);
    assert.equal(landY, 520);
    if (cx === 800 && px === 1015) assert.ok(approx(dropX, 945, 0.01));
    assert.equal(st.feedback.dropFailCue, null);
    settle(st, tower);
    assert.ok(approx(st.player.x, 750) && approx(st.player.y, 520));
    assert.equal(st.player.support?.sourceId, "landing");
    World.undo(st, tower);
    assert.deepEqual(World.makeSnapshot(st), before);
  }

  // Move the rim another 20px out. The real landing is now out of reach,
  // so the failed attempt must stop with a persistent, geometrically exact cue.
  {
    const st = atRim(tower, 820, 260, 1015);
    const before = World.makeSnapshot(st);
    const result = World.clickSurface(st, tower, 750, 520);
    assert.equal(result.activeDrop, false);
    const cue = result.dropFailCue;
    assert.equal(cue.kind, "obstructed_drop");
    assert.ok(approx(cue.dropX, cue.edgeX - 8, 0.05));
    const hitX = cue.dropX + NavGraph.DROP_HALF_FOOT;
    assert.ok(approx(cue.endY, 260 + Math.sqrt(200 ** 2 - (hitX - 820) ** 2), 0.05));
    settle(st, tower);
    assert.ok(approx(st.player.x, cue.edgeX + 8) && approx(st.player.y, 360));
    for (let f = 0; f < 120; f++) World.step(st, tower, 1 / 60);
    assert.ok(st.feedback.dropFailCue);
    World.undo(st, tower);
    assert.deepEqual(World.makeSnapshot(st), before);
    assert.equal(st.feedback.dropFailCue, null);
  }

  // A solid lower floor catches either inward lip. Ordinary drops retain
  // their original 8px step when there is no protrusion.
  {
    const solidTower = clone(tower);
    solidTower.solids.push({ id: "fill", terrain: "fixed", x: 0, y: 520, w: 2560, h: 22 });
    for (const ly of [260, 290]) {
      const st = atRim(solidTower, 800, ly, 1015);
      const r = World.clickSurface(st, solidTower, 750, 520);
      assert.equal(r.activeDrop, true);
      settle(st, solidTower);
      assert.ok(approx(st.player.x, 750) && approx(st.player.y, 520));
    }
    const stOk = World.createLevelState(tower);
    stOk.lens.x = 820; stOk.lens.y = 520;
    stOk.player.x = 580; stOk.player.y = 360;
    World.rebuildDerived(stOk, tower);
    const rOk = World.clickSurface(stOk, tower, 1060, 520);
    assert.equal(rOk.activeDrop, true);
    assert.ok(approx(stOk.feedback.dropCue.dropX, 708, 0.05));
    settle(stOk, tower);
    assert.ok(approx(stOk.player.x, 1060) && approx(stOk.player.y, 520));
  }

  // Starting a fresh drag should also clear a stale blocked-drop cue.
  {
    const st = atRim(tower, 820, 260, 1015);
    World.clickSurface(st, tower, 750, 520);
    settle(st, tower);
    assert.ok(st.feedback.dropFailCue);
    World.beginLensDrag(st, tower);
    assert.equal(st.feedback.dropFailCue, null);
    World.endLensDrag(st, tower);
  }

  console.log("[PASS] 6 · 双向镜缘下落、半脚着地、超出范围时的阻挡与虚线反馈通过");
}

console.log("\nALL 1-3《消失的楼层》VERIFICATION CHECKS PASSED.");
