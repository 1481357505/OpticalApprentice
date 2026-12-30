// Headless verification for 1-2《逆行》 (against-the-lens).
// Directly reads data/drafts/against-the-lens.json and runs production core + EditorChecks.
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const Optics = require("../js/core/optics.js");
const Nav = require("../js/core/nav-graph.js");
const World = require("../js/core/world-state.js");
const Checks = require("../js/editor/checks.js");

const root = path.join(__dirname, "..");
const lv = JSON.parse(fs.readFileSync(path.join(root, "data/drafts/against-the-lens.json"), "utf8"));
const protoData = JSON.parse(fs.readFileSync(path.join(root, "data/levels.json"), "utf8"));

function approx(a, b, tol = 1.5, msg = "") {
  assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b} ± ${tol}, got ${a}`);
}

function settle(state, maxFrames = 4000) {
  let frames = 0;
  while ((state.player.walking || state.player.falling) && frames < maxFrames) {
    World.step(state, lv, 1 / 60);
    frames++;
  }
  assert.ok(frames < maxFrames, "motion settle timeout");
  return frames;
}

function dragTo(state, tx, ty, slices = 8) {
  const b = World.beginLensDrag(state, lv);
  assert.equal(b.ok, true, "beginLensDrag failed");
  const sx = state.lens.x;
  const sy = state.lens.y;
  let last = b;
  for (let i = 1; i <= slices; i++) {
    last = World.updateLensDrag(state, lv, sx + ((tx - sx) * i) / slices, sy + ((ty - sy) * i) / slices);
    if (last.startedFall || last.autoRestored || !state.lens.dragging) break;
  }
  if (state.lens.dragging) {
    const end = World.endLensDrag(state, lv);
    last = { ...last, endOk: end.ok };
  }
  settle(state);
  return last;
}

function execStep(state, step, slices = 8) {
  if (step.op === "dragLens") return dragTo(state, step.x, step.y, slices);
  if (step.op === "clickWalk") {
    const res = World.clickSurface(state, lv, step.x, step.y);
    settle(state);
    return res;
  }
  if (step.op === "rackLens") {
    const res = World.rackLens(state, lv);
    settle(state);
    return res;
  }
  if (step.op === "mountLens") {
    const res = World.mountLens(state, lv, step.mountId);
    settle(state);
    return res;
  }
  throw new Error("Unknown op: " + step.op);
}

function runRouteWithUndo(steps, slices, label, afterStep) {
  const st = World.createLevelState(lv);
  const snaps = [World.makeSnapshot(st)];
  for (let i = 0; i < steps.length; i++) {
    const res = execStep(st, steps[i], slices);
    if (afterStep) afterStep(st, i, res, steps[i]);
    snaps.push(World.makeSnapshot(st));
  }
  assert.equal(st.won, true, `${label} (${slices} slices) did not win`);

  for (let i = steps.length - 1; i >= 0; i--) {
    const u = World.undo(st, lv);
    assert.equal(u.ok, true, `${label} undo step ${i + 1} failed`);
    assert.deepEqual(World.makeSnapshot(st), snaps[i], `${label} undo mismatch at step ${i}`);
  }
  assert.equal(st.won, false);

  for (const s of steps) execStep(st, s, slices);
  assert.equal(st.won, true);
  World.restart(st, lv);
  assert.deepEqual(World.makeSnapshot(st), snaps[0], `${label} restart mismatch`);
}

// ============================================================================
// 1. Metadata, schema, platform classification, isolation & editor replay
// ============================================================================
{
  assert.equal(lv.key, "against-the-lens");
  assert.equal(lv.id, "1-2-reverse");
  assert.equal(lv.worldWidth, 1280);
  assert.equal(lv.initialLens.mountId, "upper");
  assert.equal(lv.initialLens.x, 374);
  assert.equal(lv.initialLens.y, 280);
  assert.equal(lv.initialLens.r, 200);
  assert.equal(lv.initialLens.m, 2);
  assert.equal(lv.initialLens.t, 0.25625);
  assert.equal(lv.mounts.length, 2);
  assert.equal(lv.mounts[0].defaultT, 0.25625);
  assert.equal(lv.mounts[1].defaultT, 0.6875);
  approx(Optics.getRailPoint(lv.mounts[1], lv.mounts[1].defaultT).x, 968, 1e-4, "lower defaultX");

  const platforms = lv.solids.filter((s) => Optics.resolveSolidTerrain(s) === "platform").map((s) => s.id).sort();
  assert.deepEqual(platforms, ["boat", "return"], "only boat and return may be independent platforms");

  const proto12 = protoData.levels.find((x) => x.id === "1-2");
  assert.ok(proto12);
  assert.equal(proto12.key, "under-bridge");
  assert.equal(proto12.title, "1-2 桥下的门");
  assert.notEqual(proto12.key, lv.key);
  assert.notEqual(proto12.id, lv.id);

  Checks.validate(lv);
  const info = Checks.inspect(lv);
  assert.deepEqual(info.errors, []);
  assert.deepEqual(info.warnings, []);
  const rep = Checks.replay(lv, lv.solution);
  assert.equal(rep.won, true, rep.message);
  assert.equal(rep.message, "原解可用，第 11 步抵达终点。");

  console.log("[PASS] 1 · 草稿元数据、仅 boat/return 为独立平台、新旧 1-2 隔离与编辑器 replay 通过");
}

// ============================================================================
// 2. Three routes (11-step main, active drop alt, step 9 click goal) × 1/8/32 slices + undo/restart
// ============================================================================
const mainRoute = lv.solution;
const activeDropRoute = [
  { op: "clickWalk", x: 596, y: 520 },
  { op: "dragLens", x: 266, y: 280 },
  { op: "clickWalk", x: 700, y: 280 },
  { op: "dragLens", x: 780, y: 280 },
  { op: "clickWalk", x: 952, y: 520 },
  { op: "rackLens" },
  { op: "mountLens", mountId: "lower" },
  { op: "dragLens", x: 1048, y: 520 },
  { op: "clickWalk", x: 596, y: 520 },
  { op: "dragLens", x: 836, y: 520 },
  { op: "clickWalk", x: 596, y: 520 }
];
const step9GoalRoute = mainRoute.map((s, i) => (i === 8 ? { op: "clickWalk", x: 596, y: 520 } : { ...s }));

{
  for (const slices of [1, 8, 32]) {
    runRouteWithUndo(mainRoute, slices, "主解", (st, i) => {
      if (i === 0) {
        approx(st.player.x, 266, 0.5);
        assert.equal(st.player.support?.sourceId, "boat");
        assert.equal(st.player.support?.layer, "live");
      } else if (i === 1) {
        approx(st.player.x, 374, 0.5, "boat carries player right by 108");
        assert.equal(st.player.support?.sourceId, "boat");
      } else if (i === 2) {
        approx(st.player.x, 620, 0.5);
        assert.equal(st.player.support?.sourceId, "bridge");
      } else if (i === 3) {
        approx(st.player.x, 620, 0.5, "fixed bridge keeps player stationary");
      } else if (i === 4) {
        approx(st.player.x, 952, 0.5);
        assert.equal(st.player.support?.sourceId, "bridge");
        assert.equal(st.player.support?.layer, "live");
      } else if (i === 5) {
        approx(st.player.x, 952, 0.5, "rack drop x=952");
        approx(st.player.y, 520, 0.5);
        assert.equal(st.lens.inRack, true);
        assert.equal(st.player.support?.sourceId, "return");
        assert.equal(st.player.support?.layer, "base");
      } else if (i === 6) {
        approx(st.lens.x, 968, 0.5);
        assert.equal(st.player.support?.sourceId, "return");
        assert.equal(st.player.support?.layer, "live");
      } else if (i === 7) {
        approx(st.player.x, 872, 0.5, "return carries player left by 80");
        assert.equal(st.player.support?.sourceId, "return");
        assert.equal(st.player.support?.layer, "live");
      } else if (i === 8) {
        approx(st.player.x, 744, 0.5);
        assert.equal(st.player.support?.sourceId, "doorstep");
      } else if (i === 9) {
        approx(st.player.x, 744, 0.5, "fixed doorstep keeps player stationary");
        approx(st.lens.x, 836, 0.5);
      } else if (i === 10) {
        approx(st.player.x, 596, 0.5);
        assert.equal(st.player.support?.sourceId, "doorstep");
        assert.equal(st.player.support?.layer, "base");
      }
    });

    runRouteWithUndo(activeDropRoute, slices, "主动下井另解", (st, i) => {
      if (i === 0) approx(st.player.x, 402, 1.5, "alt s1 stop on boat right edge");
      else if (i === 1) {
        approx(st.player.x, 488, 1.5, "alt s2 rim handoff to bridge");
        assert.equal(st.player.support?.sourceId, "bridge");
      } else if (i === 4) {
        approx(st.player.x, 952, 0.5);
        approx(st.player.y, 520, 0.5);
        assert.equal(st.lens.inRack, false, "upper lens remains mounted after active drop!");
        assert.equal(st.lens.mountId, "upper");
        assert.equal(st.player.support?.sourceId, "return");
        assert.equal(st.player.support?.layer, "base");
      } else if (i === 8) {
        approx(st.player.x, 724, 1.5, "alt s9 stops beside pier");
        assert.equal(st.player.support?.sourceId, "doorstep");
      }
    });

    runRouteWithUndo(step9GoalRoute, slices, "第9步改点门", (st, i) => {
      if (i === 8) approx(st.player.x, 724, 1.5);
    });
  }

  console.log("[PASS] 2 · 三条路线（11 步主解 / 主动下井另解 / 第 9 步改点门）在 1/8/32 分段拖动与撤销/重开下均通过");
}

// ============================================================================
// 3. Both fall locks (x=952 rack drop & x=988 active drop), auto-restore at 905,
//    counterexamples & on-board drag-back recovery
// ============================================================================
{
  // 3A. Rack drop vertical line x=952 + lock + no queued input + single undo
  {
    const st = World.createLevelState(lv);
    for (let i = 0; i < 5; i++) execStep(st, mainRoute[i], 8);
    const preSnap = World.makeSnapshot(st);
    const histLen = st.history.length;
    const r = World.rackLens(st, lv);
    assert.equal(r.startedFall, true);
    assert.equal(st.player.falling, true);
    assert.equal(World.clickSurface(st, lv, 596, 520).locked, true);
    assert.equal(World.beginLensDrag(st, lv).locked, true);
    assert.equal(World.mountLens(st, lv, "lower").locked, true);
    assert.equal(World.rackLens(st, lv).locked, true);

    let frames = 0;
    while (st.player.falling && frames++ < 2000) {
      approx(st.player.x, 952, 0.05, "rack drop vertical x=952");
      World.step(st, lv, 1 / 60);
    }
    settle(st);
    approx(st.player.x, 952, 0.5);
    approx(st.player.y, 520, 0.5);
    assert.equal(st.player.walking, false, "no queued walk after landing");
    assert.equal(st.lens.inRack, true, "no auto remount after landing");
    assert.equal(st.history.length, histLen + 1, "rack+drop is one undo entry");
    World.undo(st, lv);
    assert.deepEqual(World.makeSnapshot(st), preSnap);
  }

  // 3B. Active drop vertical line x=988 + lock + no queued input + single undo
  {
    const st = World.createLevelState(lv);
    for (let i = 0; i < 4; i++) execStep(st, activeDropRoute[i], 8);
    const preSnap = World.makeSnapshot(st);
    const histLen = st.history.length;
    const r = World.clickSurface(st, lv, 952, 520);
    assert.equal(r.ok, true);

    let sawFall = false;
    let sawVertical = false;
    let lockedChecked = false;
    let frames = 0;
    while ((st.player.walking || st.player.falling) && frames++ < 2000) {
      if (st.player.falling) {
        sawFall = true;
        if (st.player.y > 280.01) {
          sawVertical = true;
          approx(st.player.x, 988, 0.05, "active drop vertical x=988");
        } else {
          assert.ok(st.player.x >= 972 && st.player.x <= 988.01, `unexpected step-out x=${st.player.x}`);
        }
        if (!lockedChecked) {
          lockedChecked = true;
          assert.equal(World.clickSurface(st, lv, 596, 520).locked, true);
          assert.equal(World.beginLensDrag(st, lv).locked, true);
          assert.equal(World.rackLens(st, lv).locked, true);
          assert.equal(World.mountLens(st, lv, "lower").locked, true);
        }
      }
      World.step(st, lv, 1 / 60);
    }
    assert.equal(sawFall, true, "expected active drop fall");
    assert.equal(sawVertical, true, "expected vertical drop at x=988");
    assert.equal(lockedChecked, true);
    approx(st.player.x, 952, 0.5);
    approx(st.player.y, 520, 0.5);
    assert.equal(st.lens.inRack, false);
    assert.equal(st.lens.mountId, "upper");
    assert.equal(st.history.length, histLen + 1, "walk+drop+walk is one undo entry");
    World.undo(st, lv);
    assert.deepEqual(World.makeSnapshot(st), preSnap);
  }

  // 3C. Standing at 905 (L=780) rackLens auto-restores with zero history increase
  {
    const st = World.createLevelState(lv);
    for (let i = 0; i < 4; i++) execStep(st, mainRoute[i], 8);
    execStep(st, { op: "clickWalk", x: 905, y: 280 }, 8);
    approx(st.player.x, 905, 0.5);
    const snap = World.makeSnapshot(st);
    const histLen = st.history.length;
    const r = World.rackLens(st, lv);
    assert.equal(r.autoRestored, true, "rack at 905 must auto-restore");
    assert.equal(st.history.length, histLen, "auto-restore must NOT push history");
    assert.deepEqual(World.makeSnapshot(st), snap);
    // Moving to 952 then racking succeeds
    execStep(st, { op: "clickWalk", x: 952, y: 280 }, 8);
    assert.equal(World.rackLens(st, lv).startedFall, true);
  }

  // 3D. Opening click goal stops ~402; just on bridge click lower board stops ~872
  {
    const st = World.createLevelState(lv);
    execStep(st, { op: "clickWalk", x: 596, y: 520 }, 8);
    approx(st.player.x, 402, 1.5);
    approx(st.player.y, 280, 0.5);
    assert.equal(st.won, false);

    execStep(st, { op: "dragLens", x: 266, y: 280 }, 8);
    execStep(st, { op: "clickWalk", x: 620, y: 280 }, 8);
    execStep(st, { op: "clickWalk", x: 952, y: 520 }, 8);
    approx(st.player.x, 872, 1.5, "cannot drop from unextended bridge 872");
    approx(st.player.y, 280, 0.5);
  }

  // 3E. Half a sole is enough to hand off from the moving image to the base return plank.
  {
    const st = World.createLevelState(lv);
    for (let i = 0; i < 8; i++) execStep(st, mainRoute[i], 8);
    approx(st.player.x, 872, 0.5);
    assert.equal(st.player.support?.sourceId, "return");
    const blk = dragTo(st, 836, 520, 32);
    assert.equal(blk.blocked, false);
    approx(st.lens.x, 836, 0.5);
    approx(st.player.x, 1060, 0.6);
    assert.equal(st.player.support?.sourceId, "return");
    assert.equal(st.player.support?.layer, "base");
    assert.equal(st.player.support?.carriedByLive, false);
    assert.equal(st.won, false);
    dragTo(st, 1048, 520, 16);
    execStep(st, { op: "clickWalk", x: 596, y: 520 }, 8);
    approx(st.player.x, 724, 1.5);
    dragTo(st, 836, 520, 8);
    execStep(st, { op: "clickWalk", x: 596, y: 520 }, 8);
    assert.equal(st.won, true);
  }

  // 3F. Reaching 744 without dragging lens and clicking goal stops beside pier at ~724
  {
    const st = World.createLevelState(lv);
    for (let i = 0; i < 9; i++) execStep(st, mainRoute[i], 8);
    execStep(st, { op: "clickWalk", x: 596, y: 520 }, 8);
    assert.equal(st.won, false);
    approx(st.player.x, 724, 1.5);
    assert.ok(st.feedback.blockedMarker, "should point at pier block");
  }

  console.log("[PASS] 3 · 两种下落锁(952/988)、905 自动恢复、反例与船上回拖恢复全部通过");
}

// ============================================================================
// 4. Static integer-lens walking intervals (separate from continuous board-carry!)
// ============================================================================
{
  function canWalkStatic(mountId, lx, fromX, fromY, toX, toY) {
    const m = lv.mounts.find((a) => a.id === mountId);
    const st = World.createLevelState(lv);
    st.lens.inRack = false;
    st.lens.mountId = mountId;
    st.lens.x = lx;
    st.lens.y = m.y1;
    st.lens.t = (lx - m.x1) / (m.x2 - m.x1);
    const g = Nav.buildNavGraph(st, lv);
    const sNode = Nav.findStandingNode(g, fromX, fromY, Nav.FLAT_TOL);
    const eNode = Nav.findStandingNode(g, toX, toY, Nav.FLAT_TOL);
    if (!sNode || !eNode) return false;
    const plan = Nav.planWalkPath(g, st, lv, fromX, fromY, toX, toY);
    if (!plan.ok || plan.blockedMarker || !plan.waypoints || !plan.waypoints.length) return false;
    const last = plan.waypoints[plan.waypoints.length - 1];
    return Math.abs(last.x - toX) <= 0.5 && Math.abs(last.y - toY) <= 0.5;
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

  const u1 = [], u2 = [], u3 = [], uDirect = [];
  for (let lx = 210; lx <= 850; lx++) {
    if (canWalkStatic("upper", lx, 104, 280, 266, 280)) u1.push(lx);
    if (canWalkStatic("upper", lx, 374, 280, 620, 280)) u2.push(lx);
    if (canWalkStatic("upper", lx, 620, 280, 952, 280)) u3.push(lx);
    if (canWalkStatic("upper", lx, 104, 280, 620, 280)) uDirect.push(lx);
  }
  const l1 = [], l2 = [], lDirect = [];
  for (let lx = 748; lx <= 1068; lx++) {
    if (canWalkStatic("lower", lx, 952, 520, 744, 520)) l1.push(lx);
    if (canWalkStatic("lower", lx, 744, 520, 596, 520)) l2.push(lx);
    if (canWalkStatic("lower", lx, 952, 520, 596, 520)) lDirect.push(lx);
  }

  assert.deepEqual(toRanges(u1), [[345, 407]], "upper 104->266 mismatch");
  assert.deepEqual(toRanges(u2), [[233, 295], [506, 599]], "upper 374->620 mismatch");
  assert.deepEqual(toRanges(u3), [[752, 808]], "upper 620->952 mismatch");
  assert.equal(uDirect.length, 0, "no single upper lens position links 104->620");
  assert.deepEqual(toRanges(l1), [[748, 800], [1017, 1068]], "lower 952->744 mismatch");
  assert.deepEqual(toRanges(l2), [[816, 855]], "lower 744->596 mismatch");
  assert.equal(lDirect.length, 0, "no single lower lens position links 952->596");

  console.log("[PASS] 4 · 静态整数镜位区间（641 上轨 + 321 下轨，无直达捷径）通过");
}

// ============================================================================
// 5. 18-case tolerance matrix (16 single-step offsets on main + 2 on alt s4)
// ============================================================================
{
  const runCase = (steps, desc) => {
    const st = World.createLevelState(lv);
    for (const s of steps) execStep(st, s, 8);
    assert.equal(st.won, true, `tolerance case failed: ${desc}`);
  };

  const mainOffsets = [
    [0, -50], [0, 50],
    [1, -24], [1, 24],
    [2, -48], [2, 48],
    [3, -18], [3, 18],
    [4, -20], [4, 20],
    [7, -20], [7, 20],
    [8, -18], [8, 18],
    [9, -16], [9, 16]
  ];
  assert.equal(mainOffsets.length, 16);
  for (const [idx, dx] of mainOffsets) {
    const steps = mainRoute.map((s, i) => (i === idx ? { ...s, x: s.x + dx } : { ...s }));
    runCase(steps, `main step ${idx + 1} x+${dx}`);
  }
  for (const altX of [730, 830]) {
    const steps = activeDropRoute.map((s, i) => (i === 3 ? { ...s, x: altX } : { ...s }));
    runCase(steps, `alt step 4 L=${altX}`);
  }

  console.log("[PASS] 5 · 18 组操作余量偏移（主解 16 组 + 另解第 4 步 730/830）全部通过");
}

console.log("\nALL 1-2《逆行》VERIFICATION CHECKS PASSED.");
