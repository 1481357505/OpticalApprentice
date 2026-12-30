// Headless verification for 1-1《初见》 (first-sight).
// Directly reads data/drafts/first-sight.json and runs production core + EditorChecks.
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const Optics = require("../js/core/optics.js");
const Nav = require("../js/core/nav-graph.js");
const World = require("../js/core/world-state.js");
const Checks = require("../js/editor/checks.js");

const root = path.join(__dirname, "..");
const draftPath = path.join(root, "data/drafts/first-sight.json");
const levelsPath = path.join(root, "data/levels.json");

const lv = JSON.parse(fs.readFileSync(draftPath, "utf8"));
const protoData = JSON.parse(fs.readFileSync(levelsPath, "utf8"));

function approx(a, b, tol = 1.5, msg = "") {
  assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b} ± ${tol}, got ${a}`);
}

function settle(state, level = lv, maxFrames = 3600) {
  let frames = 0;
  while ((state.player.walking || state.player.falling) && frames < maxFrames) {
    World.step(state, level, 1 / 60);
    frames++;
  }
  assert.ok(frames < maxFrames, "motion settle timeout");
  return frames;
}

function dragTo(state, tx, ty, slices = 8, level = lv, snapOpts) {
  const b = World.beginLensDrag(state, level);
  assert.equal(b.ok, true, "beginLensDrag failed");
  const sx = state.lens.x;
  const sy = state.lens.y;
  let last = b;
  for (let i = 1; i <= slices; i++) {
    last = World.updateLensDrag(state, level, sx + ((tx - sx) * i) / slices, sy + ((ty - sy) * i) / slices);
    if (last.startedFall || last.autoRestored || !state.lens.dragging) break;
  }
  if (state.lens.dragging) {
    const end = World.endLensDrag(state, level, snapOpts);
    last = { ...last, endOk: end.ok };
  }
  settle(state, level);
  return last;
}

function execStep(state, step, slices = 8, level = lv) {
  if (step.op === "dragLens") {
    return dragTo(state, step.x, step.y ?? 360, slices, level);
  }
  if (step.op === "clickWalk") {
    const res = World.clickSurface(state, level, step.x, step.y ?? 360);
    settle(state, level);
    return res;
  }
  if (step.op === "rackLens") {
    const res = World.rackLens(state, level);
    settle(state, level);
    return res;
  }
  if (step.op === "mountLens") {
    const res = World.mountLens(state, level, step.mountId);
    settle(state, level);
    return res;
  }
  throw new Error("Unknown op: " + step.op);
}

function runRouteWithUndo(steps, slices, label, afterStep) {
  const st = World.createLevelState(lv);
  const snaps = [World.makeSnapshot(st)];
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const res = execStep(st, step, slices);
    if (afterStep) afterStep(st, i, res, step);
    snaps.push(World.makeSnapshot(st));
  }
  assert.equal(st.won, true, `${label} (${slices} slices) did not win`);

  for (let i = steps.length - 1; i >= 0; i--) {
    const u = World.undo(st, lv);
    assert.equal(u.ok, true, `${label} undo step ${i + 1} failed`);
    assert.deepEqual(World.makeSnapshot(st), snaps[i], `${label} undo mismatch at step ${i}`);
  }
  assert.equal(st.won, false);

  // Run again then restart cleanly
  for (let i = 0; i < steps.length; i++) execStep(st, steps[i], slices);
  assert.equal(st.won, true);
  World.restart(st, lv);
  assert.deepEqual(World.makeSnapshot(st), snaps[0], `${label} restart mismatch`);
}

// ============================================================================
// 1. Metadata, schema, prototype isolation & editor checks
// ============================================================================
{
  assert.equal(lv.key, "first-sight");
  assert.equal(lv.id, "1-1-first");
  assert.equal(lv.worldWidth, 1280);
  assert.equal(lv.start.x, 130);
  assert.equal(lv.start.y, 360);
  assert.equal(lv.goal.x, 1180);
  assert.equal(lv.goal.y, 360);
  assert.equal(lv.initialLens.mountId, "bridge");
  assert.equal(lv.initialLens.inRack, false);
  assert.equal(lv.initialLens.x, 744);
  assert.equal(lv.initialLens.y, 360);
  assert.equal(lv.initialLens.r, 200);
  assert.equal(lv.initialLens.m, 2);
  assert.equal(lv.initialLens.t, 0.6625);
  assert.equal(lv.mounts.length, 1);
  assert.equal(lv.mounts[0].kind, "rail");
  assert.equal(lv.mounts[0].x1, 320);
  assert.equal(lv.mounts[0].x2, 960);
  assert.equal(lv.mounts[0].y1, 360);
  assert.equal(lv.mounts[0].y2, 360);
  assert.equal(lv.mounts[0].defaultT, 0.6625);
  assert.ok(lv.solids.every((s) => s.terrain === "fixed"), "all solids must be fixed");

  const proto11 = protoData.levels.find((x) => x.id === "1-1");
  assert.ok(proto11, "prototype 1-1 missing in data/levels.json");
  assert.equal(proto11.key, "gate-bridge");
  assert.notEqual(proto11.key, lv.key);
  assert.notEqual(proto11.id, lv.id);
  assert.equal(proto11.title, "1-1 矮门与断桥");

  Checks.validate(lv);
  const info = Checks.inspect(lv);
  assert.deepEqual(info.errors, []);
  assert.deepEqual(info.warnings, []);
  const rep = Checks.replay(lv, lv.solution);
  assert.equal(rep.won, true, rep.message);
  assert.equal(rep.message, "原解可用，第 6 步抵达终点。");

  console.log("[PASS] 1 · 草稿元数据、Schema、原型隔离（1-1 vs 1-1-first）与编辑器 replay 通过");
}

// ============================================================================
// 2. Four required routes across 1, 8, 32 drag slices + full undo & restart
// ============================================================================
{
  const mainRoute = lv.solution;
  const noviceRoute = [
    { op: "clickWalk", x: 1180, y: 360 },
    { op: "dragLens", x: 360, y: 360 },
    { op: "clickWalk", x: 1180, y: 360 },
    { op: "dragLens", x: 570, y: 360 },
    { op: "clickWalk", x: 1180, y: 360 },
    { op: "dragLens", x: 744, y: 360 },
    { op: "clickWalk", x: 1180, y: 360 }
  ];
  const halfWayRoute = [
    { op: "dragLens", x: 360, y: 360 },
    { op: "clickWalk", x: 546, y: 360 },
    { op: "dragLens", x: 872, y: 360 },
    { op: "clickWalk", x: 1180, y: 360 },
    { op: "dragLens", x: 744, y: 360 },
    { op: "clickWalk", x: 1180, y: 360 }
  ];
  const stowRoute = [
    { op: "dragLens", x: 360, y: 360 },
    { op: "clickWalk", x: 546, y: 360 },
    { op: "dragLens", x: 872, y: 360 },
    { op: "clickWalk", x: 808, y: 360 },
    { op: "rackLens" },
    { op: "mountLens", mountId: "bridge" },
    { op: "clickWalk", x: 1180, y: 360 }
  ];

  for (const slices of [1, 8, 32]) {
    runRouteWithUndo(mainRoute, slices, "主解", (st, i) => {
      if (i === 3) {
        approx(st.player.x, 808, 0.5, "main s4 x");
        assert.equal(st.player.support?.sourceId, "center");
        assert.equal(st.player.support?.layer, "live");
      } else if (i === 4) {
        approx(st.player.x, 808, 0.5, "main s5 x stays fixed");
        approx(st.lens.x, 744, 0.5, "main s5 lens");
        assert.equal(st.player.support?.sourceId, "center");
      } else if (i === 5) {
        approx(st.player.x, 1180, 0.5, "main s6 goal");
        assert.equal(st.player.support?.sourceId, "far");
        assert.equal(st.player.support?.layer, "base");
      }
    });

    runRouteWithUndo(noviceRoute, slices, "新手路线", (st, i) => {
      if (i === 0) {
        approx(st.player.x, 292, 1.5, "novice s1 block");
        assert.equal(st.feedback.blockedMarker?.kind, "low_ceiling");
      } else if (i === 2) {
        approx(st.player.x, 696, 1.5, "novice s3 block");
      } else if (i === 4) {
        approx(st.player.x, 872, 1.5, "novice s5 block");
      }
    });

    runRouteWithUndo(halfWayRoute, slices, "第4步改点门", (st, i) => {
      if (i === 3) approx(st.player.x, 880, 1.5, "halfway s4 stop");
    });

    runRouteWithUndo(stowRoute, slices, "中墩收镜重装", (st, i) => {
      if (i === 4) {
        assert.equal(st.lens.inRack, true);
        approx(st.player.x, 808, 0.5, "stow s5 x");
        assert.equal(st.player.support?.sourceId, "center");
        assert.equal(st.player.support?.layer, "base");
        assert.equal(st.won, false);
      } else if (i === 5) {
        assert.equal(st.lens.inRack, false);
        approx(st.lens.x, 744, 0.5, "remount defaultT=0.6625 -> 744");
        assert.equal(st.lens.t, 0.6625);
        assert.equal(st.player.support?.sourceId, "center");
      }
    });
  }

  console.log("[PASS] 2 · 四条路线（主解/新手/改点门/中墩收镜重装）在 1/8/32 分段拖动下均通关且撤销/重开一致");
}

// ============================================================================
// 3. Counterexamples, stubborn drag recovery, gaps & vertical rail clamping
// ============================================================================
{
  const gapWalkable = (state, x) => Nav.findStandingNode(state.navGraph, x, 360, Nav.FLAT_TOL) !== null;

  // Opening gap check (L.x=744): left gap 664..728 empty; center@live connects to far
  {
    const st = World.createLevelState(lv);
    assert.equal(gapWalkable(st, 696), false, "opening gap x=696 should be empty");
    assert.equal(gapWalkable(st, 720), false, "opening gap x=720 should be empty");
    assert.equal(gapWalkable(st, 896), true, "opening bridge x=896 should be connected");
  }

  // L.x=872 gap check: left bridge connected, right gap 888..952 empty
  {
    const st = World.createLevelState(lv);
    execStep(st, { op: "dragLens", x: 360, y: 360 });
    execStep(st, { op: "clickWalk", x: 546, y: 360 });
    execStep(st, { op: "dragLens", x: 872, y: 360 });
    assert.equal(gapWalkable(st, 720), true, "L=872 near bridge connected");
    assert.equal(gapWalkable(st, 920), false, "L=872 far gap x=920 should be empty");
  }

  // Left rail limit 320 allows passing gate; right limit 960 from 546 stops at 696
  {
    const st = World.createLevelState(lv);
    dragTo(st, 320, 360, 8);
    approx(st.lens.x, 320, 0.5);
    execStep(st, { op: "clickWalk", x: 546, y: 360 });
    approx(st.player.x, 546, 0.5);
    dragTo(st, 960, 360, 8);
    approx(st.lens.x, 960, 0.5);
    execStep(st, { op: "clickWalk", x: 1180, y: 360 });
    assert.equal(st.won, false);
    approx(st.player.x, 696, 1.5, "at L=960 from 546 stops at 696");
  }

  // Symmetric-looking trap L.x=808 from 546 stops at 600 (56px gaps on both sides)
  {
    const st = World.createLevelState(lv);
    execStep(st, { op: "dragLens", x: 360, y: 360 });
    execStep(st, { op: "clickWalk", x: 546, y: 360 });
    // Measure the raw gaps, before the release magnet aligns the bridge.
    dragTo(st, 808, 360, 8, lv, { radius: 0 });
    approx(st.lens.x, 808, 0.01);
    execStep(st, { op: "clickWalk", x: 1180, y: 360 });
    assert.equal(st.won, false);
    approx(st.player.x, 600, 1.5, "L=808 stops at 600");
    assert.equal(gapWalkable(st, 640), false, "L=808 left gap 608..664 empty");
    assert.equal(gapWalkable(st, 980), false, "L=808 right gap 952..1008 empty");
  }

  // Releasing normally at the same pointer coordinate engages the nearby
  // seam magnet. It still cannot span both gaps in one position.
  {
    const st = World.createLevelState(lv);
    dragTo(st, 360, 360, 8);
    execStep(st, { op: "clickWalk", x: 546, y: 360 });
    dragTo(st, 808, 360, 8);
    approx(st.lens.x, 836, 0.01);
    execStep(st, { op: "clickWalk", x: 1180, y: 360 });
    assert.equal(st.won, false);
    approx(st.player.x, 916, 1.5, "snapped L=836 stops before the second gap");
  }

  // Stow at center 808 then click goal stops at 872
  {
    const st = World.createLevelState(lv);
    execStep(st, { op: "dragLens", x: 360, y: 360 });
    execStep(st, { op: "clickWalk", x: 546, y: 360 });
    execStep(st, { op: "dragLens", x: 872, y: 360 });
    execStep(st, { op: "clickWalk", x: 808, y: 360 });
    execStep(st, { op: "rackLens" });
    execStep(st, { op: "clickWalk", x: 1180, y: 360 });
    assert.equal(st.won, false);
    approx(st.player.x, 872, 1.5, "stowed on center stops at 872");
  }

  // Player at 696: hard right drag blocks near ~704, then left drag to 570 continues cleanly
  {
    const st = World.createLevelState(lv);
    execStep(st, { op: "dragLens", x: 360, y: 360 });
    execStep(st, { op: "clickWalk", x: 1180, y: 360 });
    approx(st.player.x, 696, 1.5);
    const blk = dragTo(st, 872, 360, 32);
    assert.equal(blk.blocked, true, "hard right drag from 696 must block");
    assert.ok(st.lens.x >= 700 && st.lens.x <= 712, `expected block near 704, got ${st.lens.x}`);
    assert.equal(st.feedback.conflict?.kind, "lack_support");
    dragTo(st, 570, 360, 16);
    execStep(st, { op: "clickWalk", x: 1180, y: 360 });
    approx(st.player.x, 872, 1.5);
    dragTo(st, 744, 360, 8);
    execStep(st, { op: "clickWalk", x: 1180, y: 360 });
    assert.equal(st.won, true);
  }

  // On 570 route standing at 808: dragging right blocks near ~604, walking to right edge 872 then dragging 744 wins
  {
    const st = World.createLevelState(lv);
    execStep(st, { op: "dragLens", x: 360, y: 360 });
    execStep(st, { op: "clickWalk", x: 546, y: 360 });
    dragTo(st, 570, 360, 8);
    execStep(st, { op: "clickWalk", x: 808, y: 360 });
    approx(st.player.x, 808, 0.5);
    const blk = dragTo(st, 744, 360, 32);
    assert.equal(blk.blocked, true, "right drag from 808 at L=570 must block near 604");
    assert.ok(st.lens.x >= 596 && st.lens.x <= 612, `expected block near 604, got ${st.lens.x}`);
    execStep(st, { op: "clickWalk", x: 1180, y: 360 });
    approx(st.player.x, 872, 1.5);
    dragTo(st, 744, 360, 8);
    execStep(st, { op: "clickWalk", x: 1180, y: 360 });
    assert.equal(st.won, true);
  }

  // Vertical pointer deviation never changes horizontal rail y=360
  {
    const st = World.createLevelState(lv);
    dragTo(st, 360, 120, 8);
    assert.equal(st.lens.y, 360);
    approx(st.lens.x, 360, 0.5);
    dragTo(st, 744, 640, 8);
    assert.equal(st.lens.y, 360);
    approx(st.lens.x, 744, 0.5);
  }

  console.log("[PASS] 3 · 全部反例、断口留白、硬拉阻挡与原地恢复、竖向偏离锁轨检查通过");
}

// ============================================================================
// 4. Static integer-lens reachability intervals (separate from drag tests!)
// ============================================================================
{
  function canWalkStatic(lx, fromX, toX) {
    const st = World.createLevelState(lv);
    st.lens.x = lx;
    st.lens.y = 360;
    st.lens.t = (lx - 320) / 640;
    const g = Nav.buildNavGraph(st, lv);
    const startNode = Nav.findStandingNode(g, fromX, 360, Nav.FLAT_TOL);
    const endNode = Nav.findStandingNode(g, toX, 360, Nav.FLAT_TOL);
    if (!startNode || !endNode) return false;
    const plan = Nav.planWalkPath(g, st, lv, fromX, 360, toX, 360);
    if (!plan.ok || plan.blockedMarker || !plan.waypoints || !plan.waypoints.length) return false;
    const last = plan.waypoints[plan.waypoints.length - 1];
    return Math.abs(last.x - toX) <= 0.5 && Math.abs(last.y - 360) <= 0.5;
  }

  function toRanges(arr) {
    const out = [];
    for (const x of arr) {
      const last = out[out.length - 1];
      if (!last || x > last[1] + 1) out.push([x, x]);
      else last[1] = x;
    }
    return out;
  }

  const r1 = [], r2 = [], r3 = [], rDirect = [];
  for (let lx = 320; lx <= 960; lx++) {
    if (canWalkStatic(lx, 130, 546)) r1.push(lx);
    if (canWalkStatic(lx, 546, 808)) r2.push(lx);
    if (canWalkStatic(lx, 808, 1180)) r3.push(lx);
    if (canWalkStatic(lx, 546, 1180)) rDirect.push(lx);
  }

  assert.deepEqual(toRanges(r1), [[320, 495]], "130->546 static range mismatch");
  assert.deepEqual(toRanges(r2), [[529, 607], [833, 911]], "546->808 static ranges mismatch");
  assert.deepEqual(toRanges(r3), [[705, 783]], "808->1180 static range mismatch");
  assert.equal(rDirect.length, 0, "NO integer lens position may allow 546->1180 directly");

  console.log("[PASS] 4 · 静态整数镜位连通区间（641 个镜位无直达 546→1180）通过");
}

// ============================================================================
// 5. Input tolerance matrix (individual ± offsets, combined s3×s5, novice alt)
// ============================================================================
{
  const runCase = (steps, desc) => {
    const st = World.createLevelState(lv);
    for (const s of steps) execStep(st, s, 8);
    assert.equal(st.won, true, `tolerance case failed: ${desc}`);
  };

  const base = lv.solution.map((s) => ({ ...s }));
  const deltas = [
    [0, -40], [0, 40],
    [1, -40], [1, 40],
    [2, -30], [2, 30],
    [3, -60], [3, 60],
    [4, -30], [4, 30]
  ];
  for (const [idx, dx] of deltas) {
    const steps = base.map((s, i) => (i === idx ? { ...s, x: s.x + dx } : { ...s }));
    runCase(steps, `step ${idx + 1} x+${dx}`);
  }
  for (const d3 of [-30, 30]) {
    for (const d5 of [-30, 30]) {
      const steps = base.map((s, i) =>
        i === 2 ? { ...s, x: s.x + d3 } : i === 4 ? { ...s, x: s.x + d5 } : { ...s }
      );
      runCase(steps, `s3=${d3}, s5=${d5}`);
    }
  }
  for (const altX of [540, 600]) {
    runCase([
      { op: "clickWalk", x: 1180, y: 360 },
      { op: "dragLens", x: 360, y: 360 },
      { op: "clickWalk", x: 1180, y: 360 },
      { op: "dragLens", x: altX, y: 360 },
      { op: "clickWalk", x: 1180, y: 360 },
      { op: "dragLens", x: 744, y: 360 },
      { op: "clickWalk", x: 1180, y: 360 }
    ], `novice alt L=${altX}`);
  }

  console.log("[PASS] 5 · 容差矩阵（单步偏移、s3×s5 组合偏移、另解 540/600）共 16 组全部通过");
}

console.log("\nALL 1-1《初见》VERIFICATION CHECKS PASSED.");
