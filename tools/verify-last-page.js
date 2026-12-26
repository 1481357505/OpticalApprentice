"use strict";

// Headless Verification for 3-3《最后一页》(worldWidth=2040, backRoom=true, lensOptions=[2, 0.5])
// Reads data/drafts/last-page.json directly and runs production core, editor checks, hints, and bundle checks.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Optics = require("../js/core/optics.js");
const World = require("../js/core/world-state.js");
const Checks = require("../js/editor/checks.js");
const Hints = require("../js/client/hints.js");
const builtInData = require("../data/levels.json");

const root = path.join(__dirname, "..");
const draftPath = path.join(root, "data", "drafts", "last-page.json");
const lv = JSON.parse(fs.readFileSync(draftPath, "utf8"));
const approx = (a, b, tol = 1.5) => Math.abs(a - b) <= tol;

function settle(state, level, maxFrames = 1400) {
  let frames = 0;
  while ((state.player.walking || state.player.falling) && frames < maxFrames) {
    World.step(state, level, 1 / 60);
    frames++;
  }
  assert.equal(state.player.walking, false, "motion did not settle");
  assert.equal(state.player.falling, false, "falling flag stayed true after settle");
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
    settle(state, level);
    return r;
  }
  if (s.op === "rackLens") {
    const r = World.rackLens(state, level);
    settle(state, level);
    return r;
  }
  if (s.op === "mountLens") {
    const targetM = s.m !== undefined ? s.m : state.lens.m;
    const pt = useUiAlign
      ? World.resolveFreePlacement(state, level, s.x, s.y, 10, targetM)
      : { x: s.x, y: s.y, aligned: false };
    const r = World.mountLens(state, level, s.mountId, pt.x, pt.y, s.m);
    settle(state, level);
    return { ...r, mountPt: pt };
  }
  if (s.op === "usePassage") {
    const r = World.usePassage(state, level, s.passageId);
    settle(state, level);
    return r;
  }
  throw new Error("Unknown op: " + s.op);
}

function runRoute(steps, dragSubs = 8, useUiAlign = false, label = "route") {
  const st = World.createLevelState(lv);
  const snaps = [JSON.stringify(World.makeSnapshot(st))];
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    const beforeHist = st.history.length;
    const res = execStep(st, lv, s, dragSubs, useUiAlign);
    if (s.op === "dragLens") {
      assert.equal(res.drag.blocked, false, `${label} subs=${dragSubs} step ${i + 1} drag blocked: ${st.feedback.conflict?.reason}`);
    } else if (s.op === "rackLens" || s.op === "mountLens" || s.op === "usePassage") {
      assert.equal(res.ok, true, `${label} subs=${dragSubs} step ${i + 1} ${s.op} failed: ${res.reason}`);
    }
    assert.equal(st.history.length, beforeHist + 1, `${label} step ${i + 1} history delta != 1`);
    snaps.push(JSON.stringify(World.makeSnapshot(st)));
  }
  assert.equal(st.won, true, `${label} subs=${dragSubs} did not win`);

  // Exact step-by-step undo back to initial snapshot
  for (let i = steps.length - 1; i >= 0; i--) {
    const u = World.undo(st, lv);
    assert.equal(u.ok, true, `${label} undo at ${i + 1} failed`);
    assert.equal(JSON.stringify(World.makeSnapshot(st)), snaps[i], `${label} undo snapshot mismatch at ${i}`);
  }
  assert.equal(st.history.length, 0);

  // Restart verification
  execStep(st, lv, steps[0], dragSubs, useUiAlign);
  World.restart(st, lv);
  assert.equal(JSON.stringify(World.makeSnapshot(st)), snaps[0], `${label} restart mismatch`);
  return st;
}

const primary = lv.solution;
assert.equal(primary.length, 18, "primary solution must have 18 steps");

const alt17StowBoat = [
  ...primary.slice(0, 5),
  { op: "mountLens", mountId: "free", m: 0.5, x: 1560, y: 210 },
  { op: "dragLens", x: 1080, y: 210 },
  { op: "rackLens", expectDrop: true },
  ...primary.slice(9)
];
assert.equal(alt17StowBoat.length, 17);

const alt19LowerFirst = [
  { op: "clickWalk", x: 1700, y: 210, expectDrop: true },
  { op: "dragLens", x: 1580, y: 210 },
  { op: "dragLens", x: 1580, y: 270 },
  ...primary.slice(2)
];
assert.equal(alt19LowerFirst.length, 19);

const alt20OriginalDoor = [
  ...primary.slice(0, 16),
  { op: "clickWalk", x: 380, y: 360 },
  { op: "mountLens", mountId: "free", m: 2, x: 416, y: 360 },
  { op: "dragLens", x: 416, y: 424 },
  { op: "clickWalk", x: 194, y: 296 }
];
assert.equal(alt20OriginalDoor.length, 20);

const alt22ShortEave = [
  ...primary.slice(0, 13),
  { op: "clickWalk", x: 440, y: 360 },
  { op: "rackLens" },
  { op: "mountLens", mountId: "free", m: 0.5, x: 760, y: 360 },
  { op: "clickWalk", x: 640, y: 360 },
  { op: "usePassage", passageId: "B" },
  { op: "clickWalk", x: 540, y: 360 },
  { op: "rackLens" },
  ...primary.slice(16)
];
assert.equal(alt22ShortEave.length, 22);

// ============================================================================
// 1. Metadata, schema, editor checks & initial passage warnings preserved
// ============================================================================
{
  assert.equal(lv.key, "last-page");
  assert.equal(lv.id, "3-3-finale");
  assert.equal(lv.worldWidth, 2040);
  assert.equal(Optics.getWorldWidth(lv), 2040);
  assert.deepEqual(lv.lensOptions, [2, 0.5]);
  assert.deepEqual(World.getLensOptions(lv), [2, 0.5]);
  assert.equal(lv.passages.length, 2);
  const platformsFront = lv.solids.filter((s) => Optics.resolveSolidTerrain(s) === "platform");
  const platformsBack = lv.backRoom.solids.filter((s) => Optics.resolveSolidTerrain(s) === "platform");
  assert.equal(platformsFront.length, 0);
  assert.deepEqual(platformsBack.map((s) => s.id), ["ark"]);

  assert.equal(Checks.validate(lv), lv);
  const inspF = Checks.inspect(lv, 0);
  const inspB = Checks.inspect(lv, 1);
  assert.deepEqual(inspF.errors, []);
  assert.deepEqual(inspB.errors, []);
  assert.equal(inspF.warnings.length, 2, "must preserve 2 initial blocked-passage warnings on front");
  assert.equal(inspB.warnings.length, 2, "must preserve 2 initial blocked-passage warnings on back");

  const rep = Checks.replay(lv, primary);
  assert.equal(rep.won, true, `editor replay failed: ${rep.message}`);
  for (const old of builtInData.levels) assert.equal(Optics.getWorldWidth(old), 1280);
  console.log("[PASS] 1 · 草稿元数据、独立平台归属、初始双门警告与编辑器 replay 通过");
}

// ============================================================================
// 2. Five routes × (1, 8, 32) drag subdivisions + exact undo & restart + key milestones
// ============================================================================
{
  const routes = [
    ["18步主解", primary],
    ["17步撤船入廊", alt17StowBoat],
    ["19步先落低廊", alt19LowerFirst],
    ["20步升庭进原门", alt20OriginalDoor],
    ["22步短檐过乙门", alt22ShortEave]
  ];
  for (const [name, steps] of routes) {
    for (const subs of [1, 8, 32]) {
      runRoute(steps, subs, false, name);
      runRoute(steps, subs, true, name + "(对齐)");
    }
  }

  // Detailed milestone assertions on 18-step primary
  const st = World.createLevelState(lv);
  for (let i = 0; i < primary.length; i++) {
    const stepNo = i + 1;
    const s = primary[i];

    if (stepNo === 8) {
      // Inspect exact active drop departure x=1247 before settling
      const clickRes = World.clickSurface(st, lv, s.x, s.y);
      assert.equal(clickRes.ok, true);
      assert.equal(clickRes.activeDrop, true);
      const stepOutWp = st.player.waypoints.find((w) => w.kind === "stepOut");
      const fallWp = st.player.waypoints.find((w) => w.kind === "fall");
      assert.ok(stepOutWp && approx(stepOutWp.x, 1247, 0.8), `expected step 8 drop from x=1247, got ${stepOutWp?.x}`);
      assert.ok(fallWp && approx(fallWp.x, 1247, 0.8) && approx(fallWp.y, 430, 0.5));
      settle(st, lv);
    } else if (stepNo === 16) {
      // Must hand off plinth@live -> court@base in place WITHOUT falling!
      assert.equal(st.player.support?.sourceId, "plinth");
      assert.equal(st.player.support?.layer, "live");
      const rackRes = World.rackLens(st, lv);
      assert.equal(rackRes.ok, true);
      assert.equal(rackRes.startedFall, false, "step 16 must NOT fall");
      assert.equal(st.player.falling, false);
      assert.ok(approx(st.player.x, 520) && approx(st.player.y, 360));
      assert.equal(st.player.support?.sourceId, "court");
      assert.equal(st.player.support?.layer, "base");
    } else if (stepNo === 18) {
      const ths = World.getVisibleGoalThresholds(st, lv);
      const liveBig = ths.find((t) => t.layer === "live" && t.scale === 2);
      assert.ok(liveBig && approx(liveBig.x, 194, 0.5) && approx(liveBig.y, 360, 0.5), "step 18 must expose live/scale=2 threshold at (194,360)");
      execStep(st, lv, s, 8, false);
      assert.equal(st.won, true);
      assert.ok(approx(st.player.x, 194, 0.5) && approx(st.player.y, 360, 0.5));
      assert.equal(st.player.support?.sourceId, "balcony");
      assert.equal(st.player.support?.layer, "live");
    } else {
      execStep(st, lv, s, 8, false);
    }

    if (stepNo === 3) {
      assert.equal(st.room, 1);
      assert.ok(approx(st.player.x, 1700) && approx(st.player.y, 150));
      assert.equal(st.player.support?.sourceId, "ark");
      assert.equal(st.player.support?.layer, "live");
    }
    if (stepNo === 5) {
      assert.equal(st.room, 1);
      assert.ok(approx(st.player.x, 1500, 0.5) && approx(st.player.y, 210, 0.5), `step 5 expected (1500,210), got (${st.player.x},${st.player.y})`);
      assert.equal(st.player.support?.sourceId, "ark");
      assert.equal(st.player.support?.layer, "base");
    }
  }

  // Detailed threshold check on 20-step original door alt
  const st20 = World.createLevelState(lv);
  for (let i = 0; i < alt20OriginalDoor.length - 1; i++) execStep(st20, lv, alt20OriginalDoor[i], 8, false);
  const th20 = World.getVisibleGoalThresholds(st20, lv);
  const baseDoor = th20.find((t) => t.layer === "base" && t.scale === 1);
  assert.ok(baseDoor && approx(baseDoor.x, 194, 0.5) && approx(baseDoor.y, 296, 0.5), "20-step alt must expose base/scale=1 threshold at (194,296)");
  execStep(st20, lv, alt20OriginalDoor[alt20OriginalDoor.length - 1], 8, false);
  assert.equal(st20.won, true);
  assert.ok(approx(st20.player.x, 194, 0.5) && approx(st20.player.y, 296, 0.5));
  assert.equal(st20.player.support?.sourceId, "balcony");
  assert.equal(st20.player.support?.layer, "base");

  console.log("[PASS] 2 · 五条路线 × (1/8/32段 + 对齐/原坐标) + 逐步撤销/重开 + 关键落点/交接/门槛倍率校验通过");
}

// ============================================================================
// 3. Bidirectional Passage A & B round-trips
// ============================================================================
{
  const stA = World.createLevelState(lv);
  for (let i = 0; i < 3; i++) execStep(stA, lv, primary[i], 8, false);
  const snapBackA = JSON.stringify({ x: stA.player.x, y: stA.player.y, lens: { x: stA.lens.x, y: stA.lens.y, m: stA.lens.m } });
  assert.equal(World.usePassage(stA, lv, "A").ok, true);
  assert.equal(stA.room, 0);
  assert.equal(stA.player.support?.sourceId, "apron");
  assert.equal(World.usePassage(stA, lv, "A").ok, true);
  assert.equal(stA.room, 1);
  assert.equal(stA.player.support?.sourceId, "ark");
  assert.equal(JSON.stringify({ x: stA.player.x, y: stA.player.y, lens: { x: stA.lens.x, y: stA.lens.y, m: stA.lens.m } }), snapBackA);

  const stB = World.createLevelState(lv);
  for (let i = 0; i < 14; i++) execStep(stB, lv, primary[i], 8, false);
  const snapFrontB = JSON.stringify({ x: stB.player.x, y: stB.player.y, lens: { x: stB.lens.x, y: stB.lens.y, m: stB.lens.m } });
  assert.equal(World.usePassage(stB, lv, "B").ok, true);
  assert.equal(stB.room, 1);
  assert.equal(stB.player.support?.sourceId, "gallery");
  assert.equal(World.usePassage(stB, lv, "B").ok, true);
  assert.equal(stB.room, 0);
  assert.equal(stB.player.support?.sourceId, "plinth");
  assert.equal(JSON.stringify({ x: stB.player.x, y: stB.player.y, lens: { x: stB.lens.x, y: stB.lens.y, m: stB.lens.m } }), snapFrontB);

  console.log("[PASS] 3 · 甲门与乙门双向即时往返（镜位/脚点/支撑恢复）验证通过");
}

// ============================================================================
// 4. Failed stow recovery (steps 3, 7, 14) with zero history mutation & arch head-crush diagnosis
// ============================================================================
{
  for (const [stepIdx, expectKind, desc] of [
    [3, "lack_support", "第3步刚过甲门在船外侧撤镜应无落点恢复"],
    [7, "lack_support", "第7步在1285越出下廊右沿撤镜应因支撑不足恢复"],
    [14, "low_ceiling", "第14步在矮拱下直接撤镜应压头拒收"]
  ]) {
    const st = World.createLevelState(lv);
    for (let i = 0; i < stepIdx; i++) execStep(st, lv, primary[i], 8, false);
    const snapBefore = JSON.stringify(World.makeSnapshot(st));
    const histBefore = st.history.length;
    const res = World.rackLens(st, lv);
    assert.equal(res.ok, false, `${desc} must fail/restore`);
    assert.equal(st.history.length, histBefore, `${desc} must not add history`);
    assert.equal(JSON.stringify(World.makeSnapshot(st)), snapBefore, `${desc} must preserve exact state`);
    assert.equal(st.feedback.conflict?.kind, expectKind, `${desc} conflict kind mismatch`);
    if (stepIdx === 14) {
      assert.ok(
        st.feedback.conflict.rimPoint && approx(st.feedback.conflict.rimPoint.y, 330, 1.5),
        `arch crush rimPoint.y expected ~330, got ${st.feedback.conflict.rimPoint?.y}`
      );
    }
  }
  console.log("[PASS] 4 · 第3/7/14步收镜失败保护（无历史记录，拱下精确定位 y≈330 压头）通过");
}

// ============================================================================
// 5. Mid-fall input lock & zero queued inputs on both drops (Step 5 & Step 8)
// ============================================================================
{
  // Step 5 drop: rackLens from (1500,150) -> (1500,210)
  const st5 = World.createLevelState(lv);
  for (let i = 0; i < 4; i++) execStep(st5, lv, primary[i], 8, false);
  const pre5 = JSON.stringify(World.makeSnapshot(st5));
  const r5 = World.rackLens(st5, lv);
  assert.equal(r5.ok, true);
  assert.equal(r5.startedFall, true);
  assert.equal(st5.player.falling, true);
  World.step(st5, lv, 1 / 60);
  assert.equal(st5.player.falling, true);
  assert.equal(World.clickSurface(st5, lv, 1450, 210).locked, true);
  assert.equal(World.beginLensDrag(st5, lv).locked, true);
  assert.equal(World.mountLens(st5, lv, "free", 1540, 210, 0.5).locked, true);
  assert.equal(World.rackLens(st5, lv).locked, true);
  assert.equal(World.usePassage(st5, lv, "A").locked, true);
  settle(st5, lv);
  assert.equal(st5.lens.inRack, true, "no queued mount after step 5 fall");
  assert.ok(approx(st5.player.x, 1500, 0.5) && approx(st5.player.y, 210, 0.5), "no queued walk after step 5 fall");
  assert.equal(World.undo(st5, lv).ok, true);
  assert.equal(JSON.stringify(World.makeSnapshot(st5)), pre5, "single undo after step 5 restores pre-drop state");

  // Step 8 drop: active drop from (1285,210) -> stepOut x=1247 -> fall to (1247,430) -> walk to (1210,430)
  const st8 = World.createLevelState(lv);
  for (let i = 0; i < 7; i++) execStep(st8, lv, primary[i], 8, false);
  const pre8 = JSON.stringify(World.makeSnapshot(st8));
  const r8 = World.clickSurface(st8, lv, 1210, 430);
  assert.equal(r8.ok, true);
  assert.equal(r8.activeDrop, true);
  let sawFalling = false;
  for (let f = 0; f < 400 && st8.player.walking; f++) {
    World.step(st8, lv, 1 / 60);
    if (st8.player.falling && !sawFalling) {
      sawFalling = true;
      assert.equal(World.clickSurface(st8, lv, 900, 430).locked, true);
      assert.equal(World.beginLensDrag(st8, lv).locked, true);
      assert.equal(World.rackLens(st8, lv).locked, true);
      assert.equal(World.usePassage(st8, lv, "B").locked, true);
    }
  }
  assert.equal(sawFalling, true, "step 8 must enter falling lock phase");
  settle(st8, lv);
  assert.ok(approx(st8.player.x, 1210, 0.5) && approx(st8.player.y, 430, 0.5));
  assert.equal(st8.lens.inRack, false);
  assert.equal(World.undo(st8, lv).ok, true);
  assert.equal(JSON.stringify(World.makeSnapshot(st8)), pre8, "single undo after step 8 restores pre-drop state");

  console.log("[PASS] 5 · 第5步与第8步下落期间输入锁、无排队操作与整步撤销验证通过");
}

// ============================================================================
// 6. All 38 independent offsets from docs/3-3-最后一页.md
// ============================================================================
{
  const offsetSpec = [
    [1, "x", [-24, 24]],
    [1, "y", [-10, 10]],
    [2, "x", [-14, 14]],
    [4, "x", [-20, 20]],
    [6, "x", [-20, 20]],
    [6, "y", [-10, 10]],
    [7, "x", [-36, 36]],
    [7, "y", [-45, 45]],
    [8, "x", [-48, 48]],
    [10, "x", [-60, 60]],
    [11, "x", [-14, 14]],
    [12, "x", [-30, 30]],
    [12, "y", [-10, 10]],
    [13, "x", [-25, 25]],
    [13, "y", [-10, 10]],
    [15, "x", [-28, 28]],
    [17, "x", [-24, 24]],
    [17, "y", [-10, 10]],
    [18, "x", [-20, 20]]
  ];
  let totalOffsets = 0;
  for (const [stepNo, axis, deltas] of offsetSpec) {
    for (const d of deltas) {
      totalOffsets++;
      const modSteps = primary.map((s, idx) =>
        idx === stepNo - 1 ? { ...s, [axis]: s[axis] + d } : s
      );
      const st = World.createLevelState(lv);
      for (let i = 0; i < modSteps.length; i++) {
        const res = execStep(st, lv, modSteps[i], 8, true);
        if (modSteps[i].op === "rackLens" || modSteps[i].op === "mountLens" || modSteps[i].op === "usePassage") {
          assert.equal(res.ok, true, `offset step ${stepNo} ${axis}${d > 0 ? "+" : ""}${d} failed at step ${i + 1}: ${res.reason}`);
        }
      }
      assert.equal(st.won, true, `offset step ${stepNo} ${axis}${d > 0 ? "+" : ""}${d} did not win`);
    }
  }
  assert.equal(totalOffsets, 38, "must test all 38 documented offsets");
  console.log(`[PASS] 6 · 单关设计稿全部 ${totalOffsets} 组独立偏移（8段拖动 + 放镜对齐）全部通关`);
}

// ============================================================================
// 7. Visible Goal Door Silhouette Click Routing (3-3 Giant 2x, 3-3 Base 1x, 2-3 Small 0.5x, 1-1 Base 1x & anti-false-hits)
// ============================================================================
{
  // 3-3 Step 17: 2x Giant Star Door at (194, 360), star center (194, 312), star tip (194, 292), arch top (194, 260)
  const st17 = World.createLevelState(lv);
  for (let i = 0; i < 17; i++) execStep(st17, lv, primary[i], 8, false);
  for (const [px, py, label] of [
    [194, 292, "2x 星尖"],
    [194, 312, "2x 星心"],
    [194, 262, "2x 拱顶"],
    [194, 360, "2x 门槛"]
  ]) {
    const hit = World.findVisibleGoalHit(st17, lv, px, py, 2);
    assert.ok(hit && hit.layer === "live" && hit.scale === 2 && approx(hit.x, 194, 0.5) && approx(hit.y, 360, 0.5), `${label} (${px},${py}) must hit live/scale=2 threshold`);
  }
  // Clicking above arch or outside silhouette must NOT hit
  assert.equal(World.findVisibleGoalHit(st17, lv, 194, 236, 2), null, "sky above 2x arch must not hit");
  assert.equal(World.findVisibleGoalHit(st17, lv, 260, 312, 2), null, "side air outside 2x door must not hit");

  // Routing star tip (194, 292) via normal clickSurface walks and wins!
  const tipHit = World.findVisibleGoalHit(st17, lv, 194, 292, 2);
  const tipWalk = World.clickSurface(st17, lv, tipHit.x, tipHit.y);
  assert.equal(tipWalk.ok, true);
  assert.equal(tipWalk.reachable, true);
  assert.equal(st17.won, false, "must NOT instantly win before walking to threshold");
  settle(st17, lv);
  assert.equal(st17.won, true, "clicking star tip (194,292) must walk to threshold and win");

  // Opposite room (room=1) must NEVER hit front room's goal door
  const stBack = World.createLevelState(lv);
  for (let i = 0; i < 11; i++) execStep(stBack, lv, primary[i], 8, false);
  assert.equal(stBack.room, 1);
  assert.equal(World.findVisibleGoalHit(stBack, lv, 194, 272, 6), null, "opposite room must not hit front goal");

  // Lens covering threshold while leaving only arch top outside (or threshold pushed out of lens) must NOT hit!
  const stClip = World.createLevelState(lv);
  for (let i = 0; i < 16; i++) execStep(stClip, lv, primary[i], 8, false);
  assert.equal(World.mountLens(stClip, lv, "free", 194, 150, 2).ok, true);
  // Base threshold (194,296) is inside L=(194,150,r=200) (dist 146), live threshold is at y'=442 (dist 292 > 200)!
  assert.deepEqual(World.getVisibleGoalThresholds(stClip, lv), []);
  assert.equal(World.findVisibleGoalHit(stClip, lv, 194, 272, 6), null, "clipped-out threshold must not hit");

  // Sweeping door across player during lens drag must NOT win while dragging
  const stDrag = World.createLevelState(lv);
  for (let i = 0; i < 16; i++) execStep(stDrag, lv, primary[i], 8, false);
  assert.equal(World.mountLens(stDrag, lv, "free", 194, 232, 2).ok, true);
  World.clickSurface(stDrag, lv, 194, 360);
  World.step(stDrag, lv, 1 / 60);
  assert.equal(stDrag.player.walking, true);
  assert.equal(World.checkVictory(stDrag, lv), false, "walking apprentice must not win mid-step");

  // 3-3 20-step original door (194, 296, base/scale=1)
  const stBase33 = World.createLevelState(lv);
  for (let i = 0; i < alt20OriginalDoor.length - 1; i++) execStep(stBase33, lv, alt20OriginalDoor[i], 8, false);
  const baseHit33 = World.findVisibleGoalHit(stBase33, lv, 194, 272, 2);
  assert.ok(baseHit33 && baseHit33.layer === "base" && baseHit33.scale === 1);

  // 2-3 small concave door g (675, 490, live/scale=0.5)
  const lv23 = JSON.parse(fs.readFileSync(path.join(root, "data/drafts/door-once-passed.json"), "utf8"));
  const st23 = World.createLevelState(lv23);
  for (let i = 0; i < lv23.solution.length - 1; i++) execStep(st23, lv23, lv23.solution[i], 8, false);
  const hit23 = World.findVisibleGoalHit(st23, lv23, 675, 478, 2);
  assert.ok(hit23 && hit23.layer === "live" && hit23.scale === 0.5 && approx(hit23.x, 675, 0.5) && approx(hit23.y, 490, 0.5));
  World.clickSurface(st23, lv23, hit23.x, hit23.y);
  settle(st23, lv23);
  assert.equal(st23.won, true, "2-3 small concave door click routing wins");

  // 1-1 normal base door (1180, 360, base/scale=1)
  const lv11 = JSON.parse(fs.readFileSync(path.join(root, "data/drafts/first-sight.json"), "utf8"));
  const st11 = World.createLevelState(lv11);
  const hit11 = World.findVisibleGoalHit(st11, lv11, 1180, 336, 2);
  assert.ok(hit11 && hit11.layer === "base" && hit11.scale === 1 && approx(hit11.x, 1180, 0.5) && approx(hit11.y, 360, 0.5));

  console.log("[PASS] 7 · 大星门星尖(194,292)/星心/拱顶、3-3原门、2-3小门、1-1原门及越界/对侧/裁切反例全部通过");
}

// ============================================================================
// 8. Built bundles verification (dist/3-3-最后一页.html, 九关合集, 八关合集, editor.html)
// ============================================================================
{
  const singleHtml = fs.readFileSync(path.join(root, "dist/3-3-最后一页.html"), "utf8");
  const singleMatch = singleHtml.match(/window\.OA_INLINE_LEVELS\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
  assert.ok(singleMatch, "failed to extract OA_INLINE_LEVELS from 3-3 standalone");
  const singlePack = JSON.parse(singleMatch[1]);
  assert.equal(singlePack.levels.length, 1);
  assert.deepEqual(singlePack.levels[0], lv, "dist/3-3-最后一页.html must match data/drafts/last-page.json");

  const nineHtml = fs.readFileSync(path.join(root, "dist/光学学徒手札-九关合集.html"), "utf8");
  assert.ok(nineHtml.includes("<title>光学学徒手札 · 九关合集</title>"));
  assert.ok(nineHtml.includes("findVisibleGoalHit"));
  const nineMatch = nineHtml.match(/window\.OA_INLINE_LEVELS\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
  assert.ok(nineMatch, "failed to extract OA_INLINE_LEVELS from nine-pack");
  const ninePack = JSON.parse(nineMatch[1]);
  const expectedNine = [
    ["first-sight", "1-1-first", "data/drafts/first-sight.json"],
    ["against-the-lens", "1-2-reverse", "data/drafts/against-the-lens.json"],
    ["tower-vanishing-floor", "1-3-tower", "data/drafts/tower-vanishing-floor.json"],
    ["second-stone", "2-1-stone", "data/drafts/second-stone.json"],
    ["long-bridge-underpass", "2-2-bridge", "data/drafts/long-bridge-underpass.json"],
    ["door-once-passed", "2-3-door", "data/drafts/door-once-passed.json"],
    ["halfway-lift", "3-1-lift", "data/drafts/halfway-lift.json"],
    ["paper-reverse", "3-2-paper", "data/drafts/paper-reverse.json"],
    ["last-page", "3-3-finale", "data/drafts/last-page.json"]
  ];
  assert.equal(ninePack.levels.length, 9, "nine-pack must contain 9 levels");
  for (const [i, [key, id, file]] of expectedNine.entries()) {
    const src = JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
    assert.equal(ninePack.levels[i].key, key);
    assert.equal(ninePack.levels[i].id, id);
    assert.deepEqual(ninePack.levels[i], src);
    const rep = Checks.replay(ninePack.levels[i], ninePack.levels[i].solution);
    assert.equal(rep.won, true, `nine-pack ${id} replay failed`);
    const stInit = World.createLevelState(ninePack.levels[i]);
    const h0 = Hints.getNextHint(stInit, ninePack.levels[i]);
    assert.ok(h0.text && h0.text.length >= 10, `nine-pack ${id} missing hint`);
  }

  const editorHtml = fs.readFileSync(path.join(root, "dist/editor.html"), "utf8");
  assert.ok(editorHtml.includes('"3-3-finale"'), "editor.html must include 3-3-finale template");
  assert.ok(editorHtml.includes("findVisibleGoalHit"), "editor.html embedded game must include findVisibleGoalHit");

  console.log("[PASS] 8 · 独立包 dist/3-3-最后一页.html、九关合集（9/9 关）与 editor.html 校验通过");
}

console.log("\nALL 3-3 LAST-PAGE CHECKS PASSED.");
