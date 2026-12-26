"use strict";

// Headless Verification for 2-2《长桥的下半生》(worldWidth=2560, concave 0.5x)
// Reads data/drafts/long-bridge-underpass.json directly and uses production core unchanged.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Optics = require("../js/core/optics.js");
const World = require("../js/core/world-state.js");
const Checks = require("../js/editor/checks.js");
const builtInData = require("../data/levels.json");

const draftPath = path.join(__dirname, "..", "data", "drafts", "long-bridge-underpass.json");
const bridge = JSON.parse(fs.readFileSync(draftPath, "utf8"));
const approx = (a, b, tol = 1.0) => Math.abs(a - b) <= tol;

function settle(state, level, maxFrames = 1200) {
  const trace = [];
  let frames = 0;
  while ((state.player.walking || state.player.falling) && frames < maxFrames) {
    World.step(state, level, 1 / 60);
    trace.push({ x: state.player.x, y: state.player.y, falling: state.player.falling });
    frames++;
  }
  assert.equal(state.player.walking, false, "motion did not settle");
  assert.equal(state.player.falling, false, "falling flag stayed true after settle");
  return trace;
}

function dragTo(state, level, x, y, subCalls = 1) {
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
  const endRes = World.endLensDrag(state, level);
  return { drag: lastRes, end: endRes };
}

function execStep(state, level, s, dragSubs = 1, useUiAlign = false) {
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
    const pt = useUiAlign
      ? World.resolveFreePlacement(state, level, s.x, s.y, 10)
      : { x: s.x, y: s.y, aligned: false };
    const r = World.mountLens(state, level, s.mountId, pt.x, pt.y);
    settle(state, level);
    return { ...r, mountPt: pt };
  }
  throw new Error("Unknown op: " + s.op);
}

function runPrefix(steps, count, dragSubs = 1, useUiAlign = false) {
  const st = World.createLevelState(bridge);
  for (let i = 0; i < count; i++) {
    const r = execStep(st, bridge, steps[i], dragSubs, useUiAlign);
    if (steps[i].op === "dragLens") {
      assert.equal(r.drag.blocked, false, `step ${i + 1} drag blocked: ${st.feedback.conflict?.reason}`);
    } else if (steps[i].op === "rackLens" || steps[i].op === "mountLens") {
      assert.equal(r.ok, true, `step ${i + 1} ${steps[i].op} failed: ${r.reason}`);
    }
  }
  return st;
}

// ============================================================================
// 1. Metadata, schema, and single-platform integrity
// ============================================================================
{
  assert.equal(Optics.LOGIC_W, 1280);
  assert.equal(Optics.LOGIC_H, 720);
  assert.equal(bridge.key, "long-bridge-underpass");
  assert.equal(bridge.id, "2-2-bridge");
  assert.equal(bridge.worldWidth, 2560);
  assert.equal(Optics.getWorldWidth(bridge), 2560);
  assert.equal(bridge.mounts.length, 1);
  assert.equal(bridge.mounts[0].kind, "free");
  assert.equal(bridge.initialLens.m, 0.5);
  assert.equal(bridge.initialLens.r, 200);
  assert.equal(bridge.solution.length, 21);

  const platforms = bridge.solids.filter((s) => s.terrain === "platform").map((s) => s.id);
  assert.deepEqual(platforms, ["board"], "only board may be an independent platform");

  assert.equal(Checks.validate(bridge), bridge);
  assert.deepEqual(Checks.inspect(bridge, 0).errors, []);
  for (const lv of builtInData.levels) {
    assert.equal(Optics.getWorldWidth(lv), 1280);
  }
  console.log("[PASS] 1 · 草稿元数据、Schema、仅 board 为独立平台与宽世界隔离通过");
}

// ============================================================================
// 2. Main 21-step solution & Alt 22-step split-axis solution across 1/8/32 drag slices
//    (raw scripted coordinates, zero UI alignment) + step-by-step exact undo
// ============================================================================
const altSteps = [
  ...bridge.solution.slice(0, 14),
  { op: "dragLens", x: 1190, y: 480 },
  { op: "dragLens", x: 1190, y: 560 },
  ...bridge.solution.slice(15)
];
assert.equal(altSteps.length, 22);

for (const [label, steps, offset] of [
  ["主解 21 步（斜拖）", bridge.solution, 0],
  ["另解 22 步（先横后竖）", altSteps, 1]
]) {
  for (const subs of [1, 8, 32]) {
    const st = World.createLevelState(bridge);
    const snapStack = [JSON.stringify(World.makeSnapshot(st))];

    for (let i = 0; i < steps.length; i++) {
      const s = steps[i];
      const beforeHist = st.history.length;
      const res = execStep(st, bridge, s, subs, false);
      if (s.op === "dragLens") {
        assert.equal(res.drag.blocked, false, `${label} subs=${subs} step ${i + 1} unexpected block`);
      } else if (s.op === "rackLens" || s.op === "mountLens") {
        assert.equal(res.ok, true, `${label} subs=${subs} step ${i + 1} failed: ${res.reason}`);
      }
      assert.equal(st.history.length, beforeHist + 1, `${label} subs=${subs} step ${i + 1} history delta != 1`);
      snapStack.push(JSON.stringify(World.makeSnapshot(st)));

      const stepNo = i + 1;
      if (stepNo === 8) {
        assert.ok(approx(st.player.x, 1410) && approx(st.player.y, 220));
        assert.equal(st.player.support?.sourceId, "board");
      }
      if (stepNo === 11) {
        assert.equal(res.activeDrop, true, "step 11 must actively drop at east well");
        assert.ok(res.trace.some((p) => p.falling && approx(p.x, 1628, 2.5)), "step 11 fall x should be ~1628");
        assert.ok(approx(st.player.x, 1680) && approx(st.player.y, 350));
        assert.equal(st.player.support?.terrain, "fixed");
        assert.equal(st.player.support?.sourceId, "east");
        assert.equal(st.player.support?.layer, "base");
      }
      if (stepNo === 14) {
        assert.equal(st.player.support?.terrain, "platform");
        assert.equal(st.player.support?.sourceId, "board");
        assert.equal(st.player.support?.layer, "live");
      }
      if (stepNo === 15 + offset) {
        assert.ok(approx(st.player.x, 1260, 2.0) && approx(st.player.y, 390, 1.0));
        assert.equal(st.player.support?.sourceId, "board");
        assert.equal(st.player.support?.layer, "live");
      }
      if (stepNo === 16 + offset) {
        assert.ok(approx(st.player.x, 940) && approx(st.player.y, 390));
        assert.equal(st.player.support?.terrain, "fixed");
        assert.equal(st.player.support?.sourceId, "west");
        assert.equal(st.player.support?.layer, "base");
      }
      if (stepNo === 17 + offset) {
        assert.equal(res.startedFall, false);
        assert.ok(approx(st.player.x, 940) && approx(st.player.y, 390));
        assert.equal(st.player.support?.sourceId, "west");
      }
      if (stepNo === 20 + offset) {
        assert.equal(res.activeDrop, true, "step 20 must actively drop onto door");
        assert.ok(res.trace.some((p) => p.falling && approx(p.x, 902, 1.5)), "step 20 fall x should be ~902");
        assert.ok(approx(st.player.x, 885) && approx(st.player.y, 675));
        assert.equal(st.player.support?.terrain, "fixed");
        assert.equal(st.player.support?.sourceId, "door");
        assert.equal(st.player.support?.layer, "base");
        assert.equal(st.won, false, "must NOT win before stepping onto original goal threshold");
      }
      if (stepNo === 21 + offset) {
        assert.equal(st.won, true, "must win on original goal threshold (862, 675)");
        assert.ok(approx(st.player.x, 862) && approx(st.player.y, 675));
      }
    }

    // Step-by-step exact undo back to start!
    for (let k = snapStack.length - 2; k >= 0; k--) {
      assert.equal(World.undo(st, bridge).ok, true);
      assert.equal(JSON.stringify(World.makeSnapshot(st)), snapStack[k], `${label} subs=${subs} undo mismatch at ${k}`);
    }
    assert.equal(st.history.length, 0);
    World.restart(st, bridge);
    assert.equal(JSON.stringify(World.makeSnapshot(st)), snapStack[0]);
  }
  console.log(`[PASS] 2 · ${label} 在 1/8/32 次分段拖动下通关，支撑切换与逐步撤销完全一致`);
}

// ============================================================================
// 3. Acceptance table counterexamples, drop lock & clear-shaft check
// ============================================================================
{
  // 3A. Opening: clicking goal (862, 675) stays on upper layer, no drop or win
  {
    const st = World.createLevelState(bridge);
    const c = World.clickSurface(st, bridge, 862, 675);
    settle(st, bridge);
    assert.equal(!!c.activeDrop, false);
    assert.equal(st.won, false);
    assert.ok(approx(st.player.y, 267));
  }

  // 3B. After step 9 (on board at 1410, 220 with lens racked): clicking (1680, 350) cannot reach east well
  {
    const st = runPrefix(bridge.solution, 9);
    const snap9 = World.makeSnapshot(st);
    const c = World.clickSurface(st, bridge, 1680, 350);
    settle(st, bridge);
    assert.equal(!!c.activeDrop, false);
    assert.ok(approx(st.player.y, 220));
    assert.equal(st.won, false);
    if (st.history.length > 0 && JSON.stringify(World.makeSnapshot(st)) !== JSON.stringify(snap9)) {
      World.undo(st, bridge);
    }
    assert.deepEqual(World.makeSnapshot(st), snap9);
  }

  // 3C. During step 11 fall: all inputs locked & ignored, single undo restores step 10
  {
    const st = runPrefix(bridge.solution, 10);
    const snap10 = World.makeSnapshot(st);
    const c = World.clickSurface(st, bridge, 1680, 350);
    assert.equal(c.activeDrop, true);
    while (!st.player.falling) World.step(st, bridge, 1 / 60);
    World.step(st, bridge, 1 / 60);
    assert.equal(st.player.falling, true);
    assert.equal(World.clickSurface(st, bridge, 1410, 220).locked, true);
    assert.equal(World.rackLens(st, bridge).locked, true);
    assert.equal(World.beginLensDrag(st, bridge).locked, true);
    assert.equal(World.mountLens(st, bridge, "free", 1450, 480).locked, true);
    settle(st, bridge);
    assert.ok(approx(st.player.x, 1680) && approx(st.player.y, 350));
    assert.equal(st.player.support?.sourceId, "east");
    World.undo(st, bridge);
    assert.deepEqual(World.makeSnapshot(st), snap10);
  }

  // 3D. After step 18 (stone NOT shifted away): clicking door (885, 675) cannot drop directly onto door
  {
    const st = runPrefix(bridge.solution, 18);
    const c = World.clickSurface(st, bridge, 885, 675);
    settle(st, bridge);
    assert.equal(!!c.activeDrop, false);
    assert.equal(st.won, false);
    assert.ok(st.player.y < 675, `must not reach door y=675 while stone blocks shaft, got y=${st.player.y}`);
    assert.ok(st.feedback.blockedMarker || st.feedback.dropFailCue);
  }

  // 3E. After step 19 (stone shifted aside): entire vertical shaft [902-8, 902+8] x (390, 675) is clear!
  {
    const st = runPrefix(bridge.solution, 19);
    for (let dx = -7.9; dx <= 7.91; dx += 1.0) {
      assert.equal(
        Optics.isVerticalColumnBlocked(902 + dx, 390.1, 674.9, st, bridge),
        false,
        `shaft column x=${(902 + dx).toFixed(1)} unexpectedly blocked`
      );
    }
    // During step 20 fall: lens lock check + single undo back to step 19
    const snap19 = World.makeSnapshot(st);
    const c = World.clickSurface(st, bridge, 885, 675);
    assert.equal(c.activeDrop, true);
    while (!st.player.falling) World.step(st, bridge, 1 / 60);
    World.step(st, bridge, 1 / 60);
    assert.equal(World.rackLens(st, bridge).locked, true);
    assert.equal(World.beginLensDrag(st, bridge).locked, true);
    assert.equal(World.clickSurface(st, bridge, 940, 390).locked, true);
    settle(st, bridge);
    assert.equal(st.won, false);
    assert.equal(st.player.support?.sourceId, "door");
    assert.equal(st.player.support?.layer, "base");
    World.undo(st, bridge);
    assert.deepEqual(World.makeSnapshot(st), snap19);
  }

  console.log("[PASS] 3 · 验收表全部反例（开场点门、原桥端太长、石舌未移开）、下落锁与净空核对通过");
}

// ============================================================================
// 4. Separate UI alignment check (WorldState.resolveFreePlacement on all mounts)
// ============================================================================
{
  const mountLog = [];
  const st = World.createLevelState(bridge);
  for (let i = 0; i < bridge.solution.length; i++) {
    const s = bridge.solution[i];
    const r = execStep(st, bridge, s, 1, true);
    if (s.op === "mountLens") {
      mountLog.push({ step: i + 1, raw: [s.x, s.y], aligned: [r.mountPt.x, r.mountPt.y], didAlign: r.mountPt.aligned });
    }
  }
  assert.equal(st.won, true, "UI-aligned main solution must still win");
  console.log("[PASS] 4 · 界面自由放镜吸附复测通过（与原始脚本回放分开验证）：");
  for (const m of mountLog) {
    console.log(`       Step ${m.step}: (${m.raw[0]},${m.raw[1]}) -> (${m.aligned[0]},${m.aligned[1]}) aligned=${m.didAlign}`);
  }
}

// ============================================================================
// 5. Act-1 Anti-Cheese Regression (no shrinking approach or floor-phasing to west/stone/door)
// ============================================================================
{
  const earlyLeaks = [];
  for (const [label, px, py] of [
    ["start", 250, 267],
    ["step", 490, 220],
    ["approachL", 780, 220],
    ["approachR", 900, 220],
    ["boardW", 1050, 220]
  ]) {
    for (let lx = 540; lx <= 1260; lx += 60) {
      for (const ly of [220, 280, 340, 360, 420]) {
        const st = World.createLevelState(bridge);
        st.lens.inRack = true;
        st.lens.mountId = null;
        st.player.x = px;
        st.player.y = py;
        World.rebuildDerived(st, bridge);
        if (!World.mountLens(st, bridge, "free", lx, ly).ok) continue;
        settle(st, bridge);
        for (const [tx, ty] of [[960, 390], [860, 550], [862, 675], [960, 290]]) {
          const s2 = World.createLevelState(bridge);
          World.restoreSnapshot(s2, World.makeSnapshot(st), bridge);
          const c = World.clickSurface(s2, bridge, tx, ty);
          if (c.ok) {
            settle(s2, bridge);
            World.rackLens(s2, bridge);
            settle(s2, bridge);
            const sid = s2.player.support?.sourceId;
            if (sid === "west" || sid === "stone" || sid === "door" || s2.won || s2.player.y > 320) {
              earlyLeaks.push(`${label} L=(${lx},${ly})->(${tx},${ty}) landed ${sid}`);
            }
          }
        }
      }
    }
  }
  assert.deepEqual(earlyLeaks, [], `unexpected Act-1 drop/phase cheeses found: ${earlyLeaks.join("; ")}`);
  console.log("[PASS] 5 · 第一幕防偷跑回归（缩引桥直落石舌、压低板像穿层落西岸均为 0 漏解）通过");
}

console.log("\nALL 2-2《长桥的下半生》VERIFICATION CHECKS PASSED.");
