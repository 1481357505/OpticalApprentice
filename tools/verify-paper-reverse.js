"use strict";

// Headless Verification for 3-2《纸的背面》(worldWidth=2030, backRoom=true, lensOptions=[2, 0.5])
// Reads data/drafts/paper-reverse.json directly and uses production core & editor checks unchanged.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Optics = require("../js/core/optics.js");
const World = require("../js/core/world-state.js");
const Checks = require("../js/editor/checks.js");
const builtInData = require("../data/levels.json");

const draftPath = path.join(__dirname, "..", "data", "drafts", "paper-reverse.json");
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
  if (s.op === "usePassage") {
    const r = World.usePassage(state, level, s.passageId);
    settle(state, level);
    return r;
  }
  throw new Error("Unknown op: " + s.op);
}

function runPrefix(steps, count, dragSubs = 1, useUiAlign = false) {
  const st = World.createLevelState(lv);
  for (let i = 0; i < count; i++) {
    const r = execStep(st, lv, steps[i], dragSubs, useUiAlign);
    if (steps[i].op === "dragLens") {
      assert.equal(r.drag.blocked, false, `step ${i + 1} drag blocked: ${st.feedback.conflict?.reason}`);
    } else if (steps[i].op === "rackLens" || steps[i].op === "mountLens" || steps[i].op === "usePassage") {
      assert.equal(r.ok, true, `step ${i + 1} ${steps[i].op} failed: ${r.reason}`);
    }
  }
  return st;
}

// ============================================================================
// 1. Metadata, schema, editor warnings preserved, replay & side-effect-free query
// ============================================================================
{
  assert.equal(lv.key, "paper-reverse");
  assert.equal(lv.id, "3-2-paper");
  assert.equal(lv.worldWidth, 2030);
  assert.equal(Optics.getWorldWidth(lv), 2030);
  assert.deepEqual(lv.lensOptions, [2, 0.5]);
  assert.deepEqual(World.getLensOptions(lv), [2, 0.5]);
  assert.equal(lv.passages.length, 2);
  assert.equal(lv.solids.every((s) => s.terrain === "fixed"), true);
  assert.equal(lv.backRoom.solids.every((s) => s.terrain === "fixed"), true);
  assert.equal(Checks.validate(lv), lv);

  const inspF = Checks.inspect(lv, 0);
  const inspB = Checks.inspect(lv, 1);
  assert.deepEqual(inspF.errors, []);
  assert.deepEqual(inspB.errors, []);
  assert.equal(inspF.warnings.length, 2, "must preserve 2 initial blocked-passage warnings on front");
  assert.equal(inspB.warnings.length, 2, "must preserve 2 initial blocked-passage warnings on back");

  const rep = Checks.replay(lv, lv.solution);
  assert.equal(rep.won, true, `editor replay failed: ${rep.message}`);

  for (const old of builtInData.levels) assert.equal(Optics.getWorldWidth(old), 1280);
  console.log("[PASS] 1 · 草稿元数据、Schema、前后景固定地形、保留 2 条初始门提示与编辑器 replay 通过");
}

// ============================================================================
// 2. Main 19-step solution across 1/8/32 drag slices + exact step-by-step undo + restart
// ============================================================================
for (const subs of [1, 8, 32]) {
  const st = World.createLevelState(lv);
  const snapStack = [JSON.stringify(World.makeSnapshot(st))];

  for (let i = 0; i < lv.solution.length; i++) {
    const s = lv.solution[i];
    const beforeHist = st.history.length;
    const res = execStep(st, lv, s, subs, false);
    if (s.op === "dragLens") {
      assert.equal(res.drag.blocked, false, `subs=${subs} step ${i + 1} unexpected drag block`);
    } else if (s.op === "rackLens" || s.op === "mountLens" || s.op === "usePassage") {
      assert.equal(res.ok, true, `subs=${subs} step ${i + 1} failed: ${res.reason}`);
    }
    assert.equal(st.history.length, beforeHist + 1, `subs=${subs} step ${i + 1} history delta != 1`);
    snapStack.push(JSON.stringify(World.makeSnapshot(st)));

    const stepNo = i + 1;
    if (stepNo === 3) {
      assert.equal(st.room, 0);
      assert.ok(approx(st.player.x, 1740) && approx(st.player.y, 190));
      assert.equal(st.player.support?.sourceId, "gateA");
      const beforeCheck = JSON.stringify(World.makeSnapshot(st));
      const pCheck = World.inspectPassage(st, lv, "A");
      assert.equal(pCheck.status, "at_door_blocked");
      assert.equal(pCheck.canUse, false);
      assert.equal(pCheck.failureKind, "low_ceiling");
      assert.ok(pCheck.rimPoint && pCheck.rimPoint.x >= 1718 && pCheck.rimPoint.x <= 1762);
      assert.equal(JSON.stringify(World.makeSnapshot(st)), beforeCheck, "inspectPassage must have no side effects");
      assert.equal(st.history.length, beforeHist + 1);
      assert.equal(World.findPassage(st, lv, "A"), null);
    }
    if (stepNo === 5) {
      const pCheck = World.inspectPassage(st, lv, "A");
      assert.equal(pCheck.status, "ready");
      assert.equal(pCheck.canUse, true);
      assert.equal(World.findPassage(st, lv, "A")?.id, "A");
      assert.equal(st.player.support?.sourceId, "gateA");
      assert.equal(st.player.support?.layer, "live");
    }
    if (stepNo === 6) {
      assert.equal(st.room, 1);
      assert.ok(approx(st.player.x, 1740) && approx(st.player.y, 190));
      assert.equal(st.player.support?.sourceId, "gallery");
      assert.equal(st.player.support?.layer, "live");
    }
    if (stepNo === 10) {
      assert.equal(res.activeDrop, true);
      assert.equal(st.room, 1);
      assert.ok(approx(st.player.x, 1020) && approx(st.player.y, 315));
      assert.equal(st.player.support?.sourceId, "ledge");
      assert.equal(st.player.support?.layer, "live");
    }
    if (stepNo === 13) {
      assert.equal(st.room, 1);
      assert.ok(approx(st.player.x, 500) && approx(st.player.y, 315));
      assert.equal(st.player.support?.sourceId, "gallery");
      assert.equal(st.player.support?.layer, "live");
      const beforeCheck = JSON.stringify(World.makeSnapshot(st));
      const pCheck = World.inspectPassage(st, lv, "B");
      assert.equal(pCheck.status, "at_door_blocked");
      assert.equal(pCheck.failureKind, "lack_support");
      assert.ok(approx(pCheck.rimPoint.x, 473, 2.0) && approx(pCheck.rimPoint.y, 315, 2.0), `expected rimPoint near (473,315), got ${JSON.stringify(pCheck.rimPoint)}`);
      assert.equal(JSON.stringify(World.makeSnapshot(st)), beforeCheck);
      assert.equal(World.findPassage(st, lv, "B"), null);
    }
    if (stepNo === 14) {
      const pCheck = World.inspectPassage(st, lv, "B");
      assert.equal(pCheck.status, "ready");
      assert.equal(pCheck.canUse, true);
      assert.equal(World.findPassage(st, lv, "B")?.id, "B");
      assert.equal(st.player.support?.sourceId, "gallery");
      assert.equal(st.player.support?.layer, "live");
    }
    if (stepNo === 15) {
      assert.equal(st.room, 0);
      assert.ok(approx(st.player.x, 500) && approx(st.player.y, 315));
      assert.equal(st.player.support?.sourceId, "short");
      assert.equal(st.player.support?.layer, "live");
      assert.equal(st.lens.m, 0.5);
    }
    if (stepNo === 16) {
      assert.equal(res.startedFall, true);
      assert.equal(st.room, 0);
      assert.ok(approx(st.player.x, 500) && approx(st.player.y, 435));
      assert.equal(st.player.support?.sourceId, "porch");
      assert.equal(st.player.support?.layer, "base");
      assert.equal(st.lens.inRack, true);
    }
    if (stepNo === 18) {
      assert.ok(approx(st.player.x, 500) && approx(st.player.y, 395));
      assert.equal(st.player.support?.sourceId, "porch");
      assert.equal(st.player.support?.layer, "live");
    }
    if (stepNo === 19) {
      assert.ok(approx(st.player.x, 120) && approx(st.player.y, 395));
      assert.equal(st.player.support?.sourceId, "stoop");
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
console.log("[PASS] 2 · 主解 19 步在 1/8/32 分段下均通关，甲乙门三态无副作用查询、支撑交接与逐步撤销一致");

// ============================================================================
// 3. Alternate routes (7 variants including 16-step corridor catch & roundtrips)
// ============================================================================
{
  const runAlt = (name, steps) => {
    for (const subs of [1, 8, 32]) {
      const st = World.createLevelState(lv);
      const stack = [JSON.stringify(World.makeSnapshot(st))];
      for (const s of steps) {
        const r = execStep(st, lv, s, subs, false);
        if (s.op === "dragLens") assert.equal(r.drag.blocked, false, `${name} subs=${subs} blocked`);
        else if (s.op === "rackLens" || s.op === "mountLens" || s.op === "usePassage") {
          assert.equal(r.ok, true, `${name} subs=${subs} ${s.op} failed: ${r.reason}`);
        }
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

  const tail14 = lv.solution.slice(14);
  const tail15 = lv.solution.slice(15);
  const passed = [
    // 1. 16-step corridor catch (skipping physical ledge!)
    runAlt("16步走廊缩像接人(590,315->440)", [
      ...lv.solution.slice(0, 6),
      { op: "clickWalk", x: 1000, y: 190 },
      { op: "rackLens" },
      { op: "mountLens", mountId: "free", m: 0.5, x: 590, y: 315 },
      { op: "clickWalk", x: 500, y: 252.5 },
      { op: "dragLens", x: 590, y: 440 },
      ...tail14
    ]),
    // 2. Step onto gallery@live at (500,315), lower to (500,440), then slide right to (590,440)
    runAlt("先登长廊像(500,315)再下降横推", [
      ...lv.solution.slice(0, 6),
      { op: "clickWalk", x: 1000, y: 190 },
      { op: "rackLens" },
      { op: "mountLens", mountId: "free", m: 0.5, x: 500, y: 315 },
      { op: "clickWalk", x: 500, y: 252.5 },
      { op: "dragLens", x: 500, y: 440 },
      { op: "dragLens", x: 590, y: 440 },
      ...tail14
    ]),
    // 3. Direct align door B at step 12 (590,440)
    runAlt("第12步直接对齐乙门(590,440)", [
      ...lv.solution.slice(0, 11),
      { op: "mountLens", mountId: "free", m: 0.5, x: 590, y: 440 },
      { op: "clickWalk", x: 500, y: 315 },
      ...tail14
    ]),
    // 4. First lens dragged horizontally along ground to (1590,190) (no rack at step 4)
    runAlt("首镜沿路面直拖到甲门(1590,190)", [
      { op: "dragLens", x: 1080, y: 190 },
      { op: "clickWalk", x: 1190, y: 190 },
      { op: "clickWalk", x: 1740, y: 190 },
      { op: "dragLens", x: 1590, y: 190 },
      ...lv.solution.slice(5)
    ]),
    // 5. Prepare gate A early before walking to A
    runAlt("提前在甲门备镜(1590,190)", [
      ...lv.solution.slice(0, 2),
      { op: "rackLens" },
      { op: "mountLens", mountId: "free", m: 2, x: 1590, y: 190 },
      { op: "clickWalk", x: 1740, y: 190 },
      ...lv.solution.slice(5)
    ]),
    // 6. Bidirectional roundtrips at both A and B
    runAlt("甲乙两门各往返一趟", [
      ...lv.solution.slice(0, 6),
      { op: "usePassage", passageId: "A" },
      { op: "usePassage", passageId: "A" },
      ...lv.solution.slice(6, 15),
      { op: "usePassage", passageId: "B" },
      { op: "usePassage", passageId: "B" },
      ...tail15
    ]),
    // 7. Alternate landing point on ledge (1120,315)
    runAlt("第10步落到下廊另一处(1120,315)", [
      ...lv.solution.slice(0, 9),
      { op: "clickWalk", x: 1120, y: 315 },
      ...lv.solution.slice(10)
    ])
  ];
  console.log(`[PASS] 3 · 全部 ${passed.length} 条另解（含 16 步走廊接人、双向往返与提前对齐）通过`);
}

// ============================================================================
// 4. Acceptance counterexamples & mid-fall locks
// ============================================================================
{
  // 4A. Step 3 click A + convex centered (1740,190) click A: both stay room=0, no history added
  {
    const st3 = runPrefix(lv.solution, 3);
    const snap3 = World.makeSnapshot(st3);
    const hist3 = st3.history.length;
    const r3 = World.usePassage(st3, lv, "A");
    assert.equal(r3.ok, false);
    assert.equal(r3.blockedPassage, true);
    assert.equal(r3.failureKind, "low_ceiling");
    assert.equal(st3.feedback.conflict?.highlightPlayer, true);
    assert.deepEqual(World.makeSnapshot(st3), snap3);
    assert.equal(st3.history.length, hist3);

    execStep(st3, lv, { op: "rackLens" });
    execStep(st3, lv, { op: "mountLens", mountId: "free", m: 2, x: 1740, y: 190 });
    const snapC = World.makeSnapshot(st3);
    const histC = st3.history.length;
    const rC = World.usePassage(st3, lv, "A");
    assert.equal(rC.ok, false);
    assert.equal(rC.blockedPassage, true);
    assert.deepEqual(World.makeSnapshot(st3), snapC);
    assert.equal(st3.history.length, histC);
  }

  // 4B. Step 6 direct rack rejected (stop pillar crushes); return through A to front -> rack succeeds
  {
    const st6 = runPrefix(lv.solution, 6);
    const snap6 = World.makeSnapshot(st6);
    const hist6 = st6.history.length;
    const rRack = World.rackLens(st6, lv);
    assert.equal(rRack.ok, false);
    assert.equal(st6.feedback.conflict?.kind, "low_ceiling");
    assert.deepEqual(World.makeSnapshot(st6), snap6);
    assert.equal(st6.history.length, hist6);

    execStep(st6, lv, { op: "usePassage", passageId: "A" });
    assert.equal(st6.room, 0);
    const rFront = execStep(st6, lv, { op: "rackLens" });
    assert.equal(rFront.ok, true);
    assert.equal(rFront.startedFall, false);
    assert.equal(st6.player.support?.sourceId, "gateA");
  }

  // 4C. Step 8 direct click ledge (1020,315) blocked (gallery solid)
  {
    const st8 = runPrefix(lv.solution, 8);
    const c = World.clickSurface(st8, lv, 1020, 315);
    settle(st8, lv);
    assert.equal(!!c.activeDrop, false);
    assert.equal(st8.room, 1);
    assert.ok(approx(st8.player.y, 190));
  }

  // 4D. Step 13 click B fails (no history, room=1, rimPoint at short@live right edge ~473)
  {
    const st13 = runPrefix(lv.solution, 13);
    const snap13 = World.makeSnapshot(st13);
    const hist13 = st13.history.length;
    const rB = World.usePassage(st13, lv, "B");
    assert.equal(rB.ok, false);
    assert.equal(rB.blockedPassage, true);
    assert.equal(rB.failureKind, "lack_support");
    assert.ok(approx(rB.rimPoint.x, 473, 2.0));
    assert.deepEqual(World.makeSnapshot(st13), snap13);
    assert.equal(st13.history.length, hist13);
  }

  // 4E. Step 14 direct rack on backroom B auto-restores (abyss below)
  {
    const st14 = runPrefix(lv.solution, 14);
    const snap14 = World.makeSnapshot(st14);
    const hist14 = st14.history.length;
    const r = World.rackLens(st14, lv);
    assert.equal(r.ok, false);
    assert.equal(r.autoRestored, true);
    assert.deepEqual(World.makeSnapshot(st14), snap14);
    assert.equal(st14.room, 1);
    assert.equal(st14.lens.m, 0.5);
    assert.equal(st14.history.length, hist14);
  }

  // 4F. Both falls (Step 10 & Step 16): lock walk/rack/drag/mount/usePassage, undo restores pre-fall room & support
  {
    // Step 10 (backRoom active drop)
    const st9 = runPrefix(lv.solution, 9);
    const pre9 = World.makeSnapshot(st9);
    const c10 = World.clickSurface(st9, lv, 1020, 315);
    assert.equal(c10.activeDrop, true);
    while (!st9.player.falling) World.step(st9, lv, 1 / 60);
    assert.equal(World.usePassage(st9, lv).locked, true);
    assert.equal(World.clickSurface(st9, lv, 500, 315).locked, true);
    assert.equal(World.rackLens(st9, lv).locked, true);
    assert.equal(World.beginLensDrag(st9, lv).locked, true);
    assert.equal(World.mountLens(st9, lv, "free", 500, 440, 0.5).locked, true);
    settle(st9, lv);
    assert.equal(st9.room, 1);
    World.undo(st9, lv);
    assert.deepEqual(World.makeSnapshot(st9), pre9);

    // Step 16 (frontRoom rack drop from B onto porch@base)
    const st15 = runPrefix(lv.solution, 15);
    const pre15 = World.makeSnapshot(st15);
    const r16 = World.rackLens(st15, lv);
    assert.equal(r16.startedFall, true);
    assert.equal(World.usePassage(st15, lv).locked, true);
    assert.equal(World.clickSurface(st15, lv, 120, 395).locked, true);
    assert.equal(World.rackLens(st15, lv).locked, true);
    assert.equal(World.beginLensDrag(st15, lv).locked, true);
    assert.equal(World.mountLens(st15, lv, "free", 390, 435, 2).locked, true);
    settle(st15, lv);
    assert.equal(st15.room, 0);
    assert.equal(st15.player.support?.sourceId, "porch");
    assert.equal(st15.player.support?.layer, "base");
    World.undo(st15, lv);
    assert.deepEqual(World.makeSnapshot(st15), pre15);
  }

  // 4G. Step 17 direct click true goal (120,395) does not win (still 40px below stoop)
  {
    const st17 = runPrefix(lv.solution, 17);
    execStep(st17, lv, { op: "clickWalk", x: 120, y: 395 });
    assert.equal(st17.won, false);
    assert.ok(Math.abs(st17.player.y - 435) < 1e-6, `expected player.y=435, got ${st17.player.y}`);
    assert.equal(st17.player.support?.sourceId, "porch");
    assert.ok(st17.player.x >= 190, `expected player blocked below stoop, got x=${st17.player.x}`);
  }

  // 4H. Also confirm Step 14 door B horizontal lens window covers [570..648] at y=440
  {
    const st13 = runPrefix(lv.solution, 13);
    for (const lx of [560, 570, 590, 648, 660]) {
      const c = World.createLevelState(lv);
      World.restoreSnapshot(c, World.makeSnapshot(st13), lv);
      dragTo(c, lv, lx, 440, 4);
      const ok = World.inspectPassage(c, lv, "B").canUse;
      if (lx >= 570 && lx <= 648) assert.equal(ok, true, `expected B ready at L.x=${lx}`);
    }
  }

  console.log("[PASS] 4 · 验收表全部反例、两处下落锁、受阻门零副作用及乙门 570..648 窗口核对通过");
}

// ============================================================================
// 5. UI resolveFreePlacement replay (reported separately from raw replay)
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
// 6. 7-point perturbation grid (Steps 1,5,9,12,14,17,18 x dx in [-16..16] x dy in [-10..10])
// ============================================================================
{
  const dxs = [-16, -8, 0, 8, 16];
  const dys = [-10, -5, 0, 5, 10];
  const checks = [
    { step: 1, prefix: 0, after: (st) => { execStep(st, lv, lv.solution[1], 1, true); assert.equal(st.player.support?.sourceId, "gateA"); } },
    { step: 5, prefix: 4, after: (st) => { const r = execStep(st, lv, lv.solution[5], 1, true); assert.equal(r.ok, true); assert.equal(st.room, 1); } },
    { step: 9, prefix: 8, after: (st) => { const r = execStep(st, lv, lv.solution[9], 1, true); assert.equal(r.activeDrop, true); assert.equal(st.player.support?.sourceId, "ledge"); } },
    { step: 12, prefix: 11, after: (st) => { execStep(st, lv, lv.solution[12], 1, true); assert.equal(st.player.support?.sourceId, "gallery"); } },
    { step: 14, prefix: 13, after: (st) => { const r = execStep(st, lv, lv.solution[14], 1, true); assert.equal(r.ok, true); assert.equal(st.room, 0); assert.equal(st.player.support?.sourceId, "short"); } },
    { step: 17, prefix: 16, after: (st) => { execStep(st, lv, lv.solution[17], 1, true); assert.equal(st.player.support?.sourceId, "porch"); } },
    { step: 18, prefix: 17, after: (st) => { execStep(st, lv, lv.solution[18], 1, true); assert.equal(st.won, true); } }
  ];

  let total = 0;
  for (const ch of checks) {
    for (const dx of dxs) {
      for (const dy of dys) {
        total++;
        const st = runPrefix(lv.solution, ch.prefix, 1, true);
        const s = lv.solution[ch.step - 1];
        const pert = { ...s, x: s.x + dx, y: s.y + dy };
        const res = execStep(st, lv, pert, 4, true);
        if (s.op === "mountLens") {
          assert.equal(res.ok, true, `pert step ${ch.step} (${dx},${dy}) mount failed: ${res.reason}`);
        } else if (s.op === "dragLens") {
          assert.equal(res.drag.blocked, false, `pert step ${ch.step} (${dx},${dy}) drag blocked: ${st.feedback.conflict?.reason}`);
        }
        ch.after(st);
      }
    }
  }
  console.log(`[PASS] 6 · 7 处偏移抽样（第 1/5/9/12/14/17/18 步，共 ${total} 组）全部通过`);
}

console.log("\nALL 3-2《纸的背面》VERIFICATION CHECKS PASSED.");
