"use strict";

// Headless Verification for 3-1《半程升降台》(worldWidth=2020, lensOptions=[2, 0.5])
// Reads data/drafts/halfway-lift.json directly and uses production core & editor checks unchanged.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Optics = require("../js/core/optics.js");
const World = require("../js/core/world-state.js");
const Checks = require("../js/editor/checks.js");
const builtInData = require("../data/levels.json");

const draftPath = path.join(__dirname, "..", "data", "drafts", "halfway-lift.json");
const lv = JSON.parse(fs.readFileSync(draftPath, "utf8"));
const approx = (a, b, tol = 1.5) => Math.abs(a - b) <= tol;

function settle(state, level, maxFrames = 1200) {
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
  throw new Error("Unknown op: " + s.op);
}

function runPrefix(steps, count, dragSubs = 1, useUiAlign = false) {
  const st = World.createLevelState(lv);
  for (let i = 0; i < count; i++) {
    const r = execStep(st, lv, steps[i], dragSubs, useUiAlign);
    if (steps[i].op === "dragLens") {
      assert.equal(r.drag.blocked, false, `step ${i + 1} drag blocked: ${st.feedback.conflict?.reason}`);
    } else if (steps[i].op === "rackLens" || steps[i].op === "mountLens") {
      assert.equal(r.ok, true, `step ${i + 1} ${steps[i].op} failed: ${r.reason}`);
    }
  }
  return st;
}

// ============================================================================
// 1. Metadata, schema, editor replay, dual-lens isolation & transaction safety
// ============================================================================
{
  assert.equal(Optics.LOGIC_W, 1280);
  assert.equal(Optics.LOGIC_H, 720);
  assert.equal(lv.key, "halfway-lift");
  assert.equal(lv.id, "3-1-lift");
  assert.equal(lv.worldWidth, 2020);
  assert.equal(Optics.getWorldWidth(lv), 2020);
  assert.deepEqual(lv.lensOptions, [2, 0.5]);
  assert.deepEqual(World.getLensOptions(lv), [2, 0.5]);
  assert.equal(lv.initialLens.m, 2);
  assert.equal(lv.initialLens.r, 200);
  assert.equal(lv.solution.length, 16);
  const platforms = lv.solids.filter((s) => s.terrain === "platform").map((s) => s.id);
  assert.deepEqual(platforms, ["lift"]);

  assert.equal(Checks.validate(lv), lv);
  assert.deepEqual(Checks.inspect(lv, 0).errors, []);
  const rep = Checks.replay(lv, lv.solution);
  assert.equal(rep.won, true, `editor replay failed: ${rep.message}`);

  // Confirm old built-in levels preserve single-lens and 1280 width
  for (const old of builtInData.levels) {
    assert.equal(Optics.getWorldWidth(old), 1280);
    assert.equal(World.getLensOptions(old).length, 1);
  }

  // Confirm invalid lensOptions or mountLens.m fail cleanly without mutating state
  assert.throws(() => Checks.validate({ ...lv, lensOptions: [2, 3] }));
  assert.throws(() => Checks.validate({ ...lv, lensOptions: [0.5] })); // missing initialLens.m=2
  const stTx = runPrefix(lv.solution, 3); // racked, m=2
  const beforeTx = World.makeSnapshot(stTx);
  const histLenTx = stTx.history.length;
  assert.equal(World.mountLens(stTx, lv, "free", 680, 200, -1).ok, false);
  assert.deepEqual(World.makeSnapshot(stTx), beforeTx);
  assert.equal(stTx.history.length, histLenTx);
  // resolveFreePlacement must never mutate active lens magnification
  World.resolveFreePlacement(stTx, lv, 680, 200, 10, 0.5);
  assert.equal(stTx.lens.m, 2);
  assert.equal(stTx.history.length, histLenTx);

  console.log("[PASS] 1 · 草稿元数据、Schema、编辑器 replay（含 mountLens.m）、旧关隔离与双镜事务安全通过");
}

// ============================================================================
// 2. Main 16-step solution across 1/8/32 drag slices + step-by-step undo + restart
// ============================================================================
for (const subs of [1, 8, 32]) {
  const st = World.createLevelState(lv);
  const snapStack = [JSON.stringify(World.makeSnapshot(st))];

  for (let i = 0; i < lv.solution.length; i++) {
    const s = lv.solution[i];
    const beforeHist = st.history.length;
    const res = execStep(st, lv, s, subs, false);
    if (s.op === "dragLens") {
      assert.equal(res.drag.blocked, false, `subs=${subs} step ${i + 1} unexpected block`);
    } else if (s.op === "rackLens" || s.op === "mountLens") {
      assert.equal(res.ok, true, `subs=${subs} step ${i + 1} failed: ${res.reason}`);
    }
    assert.equal(st.history.length, beforeHist + 1, `subs=${subs} step ${i + 1} history delta != 1`);
    snapStack.push(JSON.stringify(World.makeSnapshot(st)));

    const stepNo = i + 1;
    if (stepNo === 2) {
      assert.ok(approx(st.player.x, 445) && approx(st.player.y, 350));
      assert.equal(st.player.support?.sourceId, "court");
      assert.equal(st.player.support?.layer, "live");
      assert.equal(st.lens.m, 2);
    }
    if (stepNo === 3) {
      assert.equal(res.startedFall, false);
      assert.ok(approx(st.player.x, 445) && approx(st.player.y, 350));
      assert.equal(st.player.support?.sourceId, "court");
      assert.equal(st.player.support?.layer, "base");
      assert.equal(st.lens.inRack, true);
    }
    if (stepNo === 4) assert.equal(st.lens.m, 0.5);
    if (stepNo === 5) {
      assert.ok(approx(st.player.x, 1160) && approx(st.player.y, 350));
      assert.equal(st.player.support?.sourceId, "east");
      assert.equal(st.player.support?.layer, "base");
    }
    if (stepNo === 8) {
      assert.ok(approx(st.player.x, 1600) && approx(st.player.y, 350));
      assert.equal(st.player.support?.sourceId, "lift");
      assert.equal(st.player.support?.layer, "live");
    }
    if (stepNo === 9) {
      assert.ok(approx(st.player.x, 1600) && approx(st.player.y, 130));
      assert.equal(st.player.support?.sourceId, "lift");
      assert.equal(st.player.support?.layer, "live");
      assert.equal(st.lens.m, 0.5);
    }
    if (stepNo === 10) {
      assert.equal(res.startedFall, true, "step 10 must drop from y=130 to lift@base y=190");
      assert.ok(approx(st.player.x, 1600) && approx(st.player.y, 190));
      assert.equal(st.player.support?.sourceId, "lift");
      assert.equal(st.player.support?.layer, "base");
      assert.equal(st.lens.inRack, true);
    }
    if (stepNo === 11) {
      assert.equal(st.lens.m, 2);
      assert.equal(st.player.support?.sourceId, "lift");
      assert.equal(st.player.support?.layer, "live");
    }
    if (stepNo === 12) {
      assert.ok(approx(st.player.x, 1600) && approx(st.player.y, 130));
      assert.equal(st.player.support?.sourceId, "lift");
      assert.equal(st.player.support?.layer, "live");
    }
    if (stepNo === 13) {
      assert.ok(approx(st.player.x, 1000) && approx(st.player.y, 130));
      assert.equal(st.player.support?.sourceId, "upper");
      assert.equal(st.player.support?.layer, "base");
    }
    if (stepNo === 16) {
      assert.ok(approx(st.player.x, 140) && approx(st.player.y, 130));
      assert.equal(st.player.support?.sourceId, "home");
      assert.equal(st.player.support?.layer, "base");
      assert.equal(st.won, true);
    }
  }

  for (let k = snapStack.length - 2; k >= 0; k--) {
    assert.equal(World.undo(st, lv).ok, true);
    assert.equal(JSON.stringify(World.makeSnapshot(st)), snapStack[k], `subs=${subs} undo mismatch at ${k}`);
  }
  assert.equal(st.history.length, 0);
  World.restart(st, lv);
  assert.equal(JSON.stringify(World.makeSnapshot(st)), snapStack[0]);
}
console.log("[PASS] 2 · 主解 16 步在 1/8/32 次分段拖动下均通关，倍率/支撑/历史/逐步撤销/重开完全一致");

// ============================================================================
// 3. All documented alternate routes (7 variants)
// ============================================================================
{
  const runAlt = (name, steps) => {
    for (const subs of [1, 8, 32]) {
      const st = World.createLevelState(lv);
      const stack = [JSON.stringify(World.makeSnapshot(st))];
      for (const s of steps) {
        const r = execStep(st, lv, s, subs, false);
        if (s.op === "dragLens") assert.equal(r.drag.blocked, false, `${name} subs=${subs} blocked`);
        else if (s.op === "rackLens" || s.op === "mountLens") assert.equal(r.ok, true, `${name} subs=${subs} failed`);
        stack.push(JSON.stringify(World.makeSnapshot(st)));
      }
      assert.equal(st.won, true, `${name} subs=${subs} did not win`);
      for (let k = stack.length - 2; k >= 0; k--) {
        assert.equal(World.undo(st, lv).ok, true);
        assert.equal(JSON.stringify(World.makeSnapshot(st)), stack[k]);
      }
    }
    return name;
  };

  const pre8 = lv.solution.slice(0, 8);
  const pre9 = lv.solution.slice(0, 9);
  const tail10 = lv.solution.slice(10);
  const tail12 = lv.solution.slice(12);
  const tail4 = lv.solution.slice(4);
  const passed = [
    runAlt("等高交接-竖直(1660,190)", [...pre8, { op: "dragLens", x: 1660, y: 190 }, { op: "rackLens" }, ...tail10]),
    runAlt("等高交接-斜拖(1540,190)", [...pre8, { op: "dragLens", x: 1540, y: 190 }, { op: "rackLens" }, ...tail10]),
    runAlt("先试过桥停在1538再换镜", [...pre9, { op: "clickWalk", x: 1110, y: 130 }, { op: "rackLens" }, ...tail10]),
    runAlt("凸镜放脚下(1600,190)再左拖(1540,250)", [
      ...lv.solution.slice(0, 10),
      { op: "mountLens", mountId: "free", m: 2, x: 1600, y: 190 },
      { op: "dragLens", x: 1600, y: 250 },
      { op: "clickWalk", x: 1000, y: 130 },
      { op: "dragLens", x: 1540, y: 250 },
      ...tail12
    ]),
    runAlt("先下到下横梁再升回", [
      ...lv.solution.slice(0, 3),
      { op: "clickWalk", x: 650, y: 500 },
      { op: "mountLens", mountId: "free", m: 0.5, x: 680, y: 500 },
      { op: "dragLens", x: 680, y: 200 },
      ...tail4
    ]),
    runAlt("梁像中央撤镜落梁再升回", [
      ...lv.solution.slice(0, 4),
      { op: "clickWalk", x: 680, y: 350 },
      { op: "rackLens" },
      { op: "mountLens", mountId: "free", m: 0.5, x: 680, y: 500 },
      { op: "dragLens", x: 680, y: 200 },
      ...tail4
    ]),
    runAlt("横移借岸(1200,70)", [
      ...pre8,
      { op: "dragLens", x: 1200, y: 70 },
      { op: "rackLens" },
      { op: "clickWalk", x: 1000, y: 130 },
      ...lv.solution.slice(14)
    ])
  ];
  console.log(`[PASS] 3 · 设计稿全部 ${passed.length} 条另解在 1/8/32 分段与逆序撤销下均通过`);
}

// ============================================================================
// 4. Acceptance counterexamples & mid-fall lens lock
// ============================================================================
{
  // 4A. Short-gap overhang (260,350): rack auto-restores, keeps m=2 and history
  {
    const st = runPrefix(lv.solution, 1);
    execStep(st, lv, { op: "clickWalk", x: 260, y: 350 });
    const snap = World.makeSnapshot(st);
    const histLen = st.history.length;
    const r = World.rackLens(st, lv);
    assert.equal(r.ok, false);
    assert.equal(r.autoRestored, true);
    assert.deepEqual(World.makeSnapshot(st), snap);
    assert.equal(st.lens.m, 2);
    assert.equal(st.history.length, histLen);
  }

  // 4B. After step 3: clicking east (1160,350) stops at court edge ~562; convex (680,200) cannot bridge
  {
    const st = runPrefix(lv.solution, 3);
    execStep(st, lv, { op: "clickWalk", x: 1160, y: 350 });
    assert.ok(approx(st.player.x, 562, 2.0));
    const st2 = runPrefix(lv.solution, 3);
    execStep(st2, lv, { op: "mountLens", mountId: "free", m: 2, x: 680, y: 200 });
    execStep(st2, lv, { op: "clickWalk", x: 1160, y: 350 });
    assert.equal(st2.player.support?.sourceId, "court");
  }

  // 4C. After step 8: drag to (1660,430) -> rack drops (1600,310) to east@base (1600,350); undo returns to lift@live
  {
    const st = runPrefix(lv.solution, 8);
    execStep(st, lv, { op: "dragLens", x: 1660, y: 430 });
    assert.ok(approx(st.player.y, 310, 1.0));
    const beforeDrop = World.makeSnapshot(st);
    const r = execStep(st, lv, { op: "rackLens" });
    assert.equal(r.startedFall, true);
    assert.ok(approx(st.player.x, 1600) && approx(st.player.y, 350));
    assert.equal(st.player.support?.sourceId, "east");
    assert.equal(st.player.support?.layer, "base");
    World.undo(st, lv);
    assert.deepEqual(World.makeSnapshot(st), beforeDrop);
  }

  // 4D. After step 8: drag to (1660,250) -> rack rejected (body overlaps lift@base), keeps concave lens & history
  {
    const st = runPrefix(lv.solution, 8);
    execStep(st, lv, { op: "dragLens", x: 1660, y: 250 });
    assert.ok(approx(st.player.y, 220, 1.0));
    const snap = World.makeSnapshot(st);
    const histLen = st.history.length;
    const r = World.rackLens(st, lv);
    assert.equal(r.ok, false);
    assert.equal(st.feedback.conflict?.kind, "low_ceiling");
    assert.deepEqual(World.makeSnapshot(st), snap);
    assert.equal(st.lens.m, 0.5);
    assert.equal(st.history.length, histLen);
  }

  // 4E. Step 10 mid-fall lock: ignore walk, rack, drag, mountLens(m=2); undo returns to (1600,130) lift@live
  {
    const st = runPrefix(lv.solution, 9);
    const before = World.makeSnapshot(st);
    const r = World.rackLens(st, lv);
    assert.equal(r.ok, true);
    assert.equal(r.startedFall, true);
    assert.equal(st.player.falling, true);
    assert.equal(World.clickSurface(st, lv, 1000, 130).locked, true);
    assert.equal(World.rackLens(st, lv).locked, true);
    assert.equal(World.beginLensDrag(st, lv).locked, true);
    assert.equal(World.mountLens(st, lv, "free", 1500, 190, 2).locked, true);
    settle(st, lv);
    assert.ok(approx(st.player.x, 1600) && approx(st.player.y, 190));
    assert.equal(st.player.support?.sourceId, "lift");
    assert.equal(st.player.support?.layer, "base");
    World.undo(st, lv);
    assert.deepEqual(World.makeSnapshot(st), before);
    World.restart(st, lv);
    assert.ok(approx(st.player.x, 110) && approx(st.player.y, 350));
    assert.equal(st.lens.m, 2);
  }

  // 4F. Step 11 reverse drag to (1500,130) drops to y=250; dragging back to (1500,250) recovers
  {
    const st = runPrefix(lv.solution, 11);
    execStep(st, lv, { op: "dragLens", x: 1500, y: 130 });
    assert.ok(approx(st.player.y, 250, 1.0));
    execStep(st, lv, { op: "dragLens", x: 1500, y: 250 });
    assert.ok(approx(st.player.y, 130, 1.0));
    execStep(st, lv, { op: "clickWalk", x: 1000, y: 130 });
    assert.equal(st.player.support?.sourceId, "upper");
  }

  // 4G. After step 14: no lens stops at gap; convex (960,130) blocked at lintel; convex (680,130) wins
  {
    const sNo = runPrefix(lv.solution, 14);
    execStep(sNo, lv, { op: "clickWalk", x: 140, y: 130 });
    assert.equal(sNo.won, false);
    assert.ok(sNo.player.x > 850);

    const sWall = runPrefix(lv.solution, 14);
    execStep(sWall, lv, { op: "mountLens", mountId: "free", m: 2, x: 960, y: 130 });
    execStep(sWall, lv, { op: "clickWalk", x: 140, y: 130 });
    assert.equal(sWall.won, false);
    assert.ok(sWall.player.x > 540, `expected blocked by lintel, got x=${sWall.player.x}`);

    const sOk = runPrefix(lv.solution, 14);
    execStep(sOk, lv, { op: "mountLens", mountId: "free", m: 2, x: 680, y: 130 });
    execStep(sOk, lv, { op: "clickWalk", x: 140, y: 130 });
    assert.equal(sOk.won, true);
  }

  // 4H. Also confirm Step 9 -> clickWalk(1110,130) stops at x≈1538, and direct convex (1600,190) -> drag (1600,250) stops at ~1448
  {
    const st = runPrefix(lv.solution, 9);
    execStep(st, lv, { op: "clickWalk", x: 1110, y: 130 });
    assert.ok(approx(st.player.x, 1538, 2.0) && approx(st.player.y, 130));
    const st2 = runPrefix(lv.solution, 10);
    execStep(st2, lv, { op: "mountLens", mountId: "free", m: 2, x: 1600, y: 190 });
    execStep(st2, lv, { op: "dragLens", x: 1600, y: 250 });
    execStep(st2, lv, { op: "clickWalk", x: 1000, y: 130 });
    assert.ok(approx(st2.player.x, 1448, 2.5));
  }

  console.log("[PASS] 4 · 验收表全部反例、锁镜、压头拒绝、断口/细墙阻挡与恢复通过");
}

// ============================================================================
// 5. UI resolveFreePlacement alignment replay (reported separately from raw replay)
// ============================================================================
{
  const mountLog = [];
  const st = World.createLevelState(lv);
  for (let i = 0; i < lv.solution.length; i++) {
    const s = lv.solution[i];
    const r = execStep(st, lv, s, 1, true);
    if (s.op === "mountLens") {
      mountLog.push({
        step: i + 1,
        m: s.m,
        raw: [s.x, s.y],
        aligned: [r.mountPt.x, r.mountPt.y],
        didAlign: r.mountPt.aligned
      });
    }
  }
  assert.equal(st.won, true);
  console.log("[PASS] 5 · 界面自由放镜吸附复测通过（与原始脚本回放分开）：");
  for (const m of mountLog) {
    console.log(`       Step ${m.step} (m=${m.m}): (${m.raw[0]},${m.raw[1]}) -> (${m.aligned[0]},${m.aligned[1]}) aligned=${m.didAlign}`);
  }
}

// ============================================================================
// 6. 7-point perturbation grid (Steps 1,4,7,9,11,12,15 x dx in [-16..16] x dy in [-10..10])
// ============================================================================
{
  const dxs = [-16, -8, 0, 8, 16];
  const dys = [-10, -5, 0, 5, 10];
  const checks = [
    { step: 1, prefix: 0, after: (st) => { execStep(st, lv, lv.solution[1], 1, true); assert.equal(st.player.support?.sourceId, "court"); } },
    { step: 4, prefix: 3, after: (st) => { execStep(st, lv, lv.solution[4], 1, true); assert.equal(st.player.support?.sourceId, "east"); } },
    { step: 7, prefix: 6, after: (st) => { execStep(st, lv, lv.solution[7], 1, true); assert.equal(st.player.support?.sourceId, "lift"); assert.equal(st.player.support?.layer, "live"); } },
    { step: 9, prefix: 8, after: (st) => { const r = execStep(st, lv, lv.solution[9], 1, true); assert.equal(r.ok, true); assert.equal(st.player.support?.sourceId, "lift"); assert.equal(st.player.support?.layer, "base"); } },
    { step: 11, prefix: 10, after: (st) => { execStep(st, lv, lv.solution[11], 1, true); assert.equal(st.player.support?.sourceId, "lift"); assert.equal(st.player.support?.layer, "live"); } },
    { step: 12, prefix: 11, after: (st) => { execStep(st, lv, lv.solution[12], 1, true); assert.equal(st.player.support?.sourceId, "upper"); } },
    { step: 15, prefix: 14, after: (st) => { execStep(st, lv, lv.solution[15], 1, true); assert.equal(st.won, true); } }
  ];

  let total = 0;
  for (const ch of checks) {
    for (const dx of dxs) {
      for (const dy of dys) {
        total++;
        const st = runPrefix(lv.solution, ch.prefix, 1, true);
        const s = lv.solution[ch.step - 1];
        const pert = { ...s, x: s.x + dx, y: s.y + dy };
        const res = execStep(st, lv, pert, 8, true);
        if (s.op === "mountLens") {
          assert.equal(res.ok, true, `pert step ${ch.step} (${dx},${dy}) mount failed: ${res.reason}`);
        } else if (s.op === "dragLens") {
          assert.equal(res.drag.blocked, false, `pert step ${ch.step} (${dx},${dy}) drag blocked: ${st.feedback.conflict?.reason}`);
        }
        ch.after(st);
      }
    }
  }
  console.log(`[PASS] 6 · 7 处偏移抽样（第 1/4/7/9/11/12/15 步，共 ${total} 组）全部通过`);
}

console.log("\nALL 3-1《半程升降台》VERIFICATION CHECKS PASSED.");
