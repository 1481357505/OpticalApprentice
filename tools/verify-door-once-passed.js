"use strict";

// Headless Verification for 2-3《门曾经来过》(worldWidth=2560, concave 0.5x)
// Reads data/drafts/door-once-passed.json directly and uses production core unchanged.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Optics = require("../js/core/optics.js");
const World = require("../js/core/world-state.js");
const Checks = require("../js/editor/checks.js");
const builtInData = require("../data/levels.json");

const draftPath = path.join(__dirname, "..", "data", "drafts", "door-once-passed.json");
const lv = JSON.parse(fs.readFileSync(draftPath, "utf8"));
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
// 1. Metadata, schema & platform classification
// ============================================================================
{
  assert.equal(Optics.LOGIC_W, 1280);
  assert.equal(Optics.LOGIC_H, 720);
  assert.equal(lv.key, "door-once-passed");
  assert.equal(lv.id, "2-3-door");
  assert.equal(lv.worldWidth, 2560);
  assert.equal(Optics.getWorldWidth(lv), 2560);
  assert.equal(lv.mounts.length, 1);
  assert.equal(lv.mounts[0].kind, "free");
  assert.equal(lv.initialLens.m, 0.5);
  assert.equal(lv.initialLens.r, 200);
  assert.equal(lv.solution.length, 20);

  const platforms = lv.solids.filter((s) => s.terrain === "platform").map((s) => s.id).sort();
  assert.deepEqual(platforms, ["isle", "plate"]);
  assert.equal(Checks.validate(lv), lv);
  assert.deepEqual(Checks.inspect(lv, 0).errors, []);
  for (const old of builtInData.levels) assert.equal(Optics.getWorldWidth(old), 1280);
  console.log("[PASS] 1 · 草稿元数据、Schema、仅 plate/isle 为独立平台与宽世界隔离通过");
}

// ============================================================================
// 2. Main 20-step solution across 1/8/32 drag slices + exact step-by-step undo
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
    } else if (s.op === "rackLens" || s.op === "mountLens") {
      assert.equal(res.ok, true, `subs=${subs} step ${i + 1} failed: ${res.reason}`);
    }
    assert.equal(st.history.length, beforeHist + 1, `subs=${subs} step ${i + 1} history delta != 1`);
    snapStack.push(JSON.stringify(World.makeSnapshot(st)));

    const stepNo = i + 1;
    if (stepNo === 1) {
      const ths = World.getVisibleGoalThresholds(st, lv);
      const imgDoor = ths.find((t) => t.layer === "live");
      assert.ok(imgDoor && approx(imgDoor.x, 675, 0.5) && approx(imgDoor.y, 395, 0.5), `step 1 door image expected (675,395), got ${JSON.stringify(imgDoor)}`);
    }
    if (stepNo === 9) {
      assert.equal(res.activeDrop, true, "step 9 must actively drop onto shelf");
      assert.equal(st.player.support?.terrain, "fixed");
      assert.equal(st.player.support?.sourceId, "shelf");
      assert.equal(st.player.support?.layer, "base");
    }
    if (stepNo === 11) {
      assert.ok(approx(st.player.x, 1500) && approx(st.player.y, 320));
      assert.equal(st.player.support?.sourceId, "return");
      assert.equal(st.player.support?.layer, "base");
    }
    if (stepNo === 13) {
      assert.equal(res.activeDrop, true, "step 13 must actively drop onto tunnel");
      assert.equal(st.player.support?.terrain, "fixed");
      assert.equal(st.player.support?.sourceId, "tunnel");
      assert.equal(st.player.support?.layer, "base");
      assert.equal(st.won, false, "dropping past door must not win");
    }
    if (stepNo === 15) {
      assert.equal(st.player.support?.terrain, "platform");
      assert.equal(st.player.support?.sourceId, "isle");
      assert.equal(st.player.support?.layer, "live");
    }
    if (stepNo === 16) {
      assert.ok(approx(st.player.x, 655, 1.0) && approx(st.player.y, 490, 0.5));
      assert.equal(st.player.support?.terrain, "platform");
      assert.equal(st.player.support?.sourceId, "isle");
      assert.equal(st.player.support?.layer, "live");
      const imgDoor = World.getVisibleGoalThresholds(st, lv).find((t) => t.layer === "live");
      assert.ok(imgDoor && approx(imgDoor.x, 735, 0.5) && approx(imgDoor.y, 465, 0.5));
      assert.ok(approx(imgDoor.x - st.player.x, 80, 1.0));
    }
    if (stepNo === 17) {
      assert.equal(res.startedFall, false, "step 17 rackLens must not drop");
      assert.ok(approx(st.player.x, 655, 1.0) && approx(st.player.y, 490, 0.5));
      assert.equal(st.player.support?.terrain, "platform");
      assert.equal(st.player.support?.sourceId, "isle");
      assert.equal(st.player.support?.layer, "base");
    }
    if (stepNo === 18) {
      assert.ok(approx(st.player.x, 715) && approx(st.player.y, 490));
      assert.equal(st.player.support?.sourceId, "isle");
      assert.equal(st.player.support?.layer, "base");
    }
    if (stepNo === 19) {
      assert.ok(approx(st.player.x, 715) && approx(st.player.y, 490));
      assert.equal(st.player.support?.sourceId, "isle");
      assert.equal(st.player.support?.layer, "base");
      const imgDoor = World.getVisibleGoalThresholds(st, lv).find((t) => t.layer === "live");
      assert.ok(imgDoor && approx(imgDoor.x, 675, 0.5) && approx(imgDoor.y, 490, 0.5), `step 19 expected door image (675,490), got ${JSON.stringify(imgDoor)}`);
      assert.equal(st.won, false);
    }
    if (stepNo === 20) {
      assert.ok(approx(st.player.x, 675, 0.5) && approx(st.player.y, 490, 0.5));
      assert.equal(st.won, true, "step 20 must win at imaged door threshold (675,490)");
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
console.log("[PASS] 2 · 主解 20 步在 1/8/32 次分段拖动下均通关，支撑切换、80px 间距与逐步撤销全部一致");

// ============================================================================
// 3. Alt wiggle route (horizontal sweep on isle@live observing 80px chase, then return & win)
// ============================================================================
{
  const st = runPrefix(lv.solution, 16);
  const gaps = [];
  for (const tx of [540, 560, 580, 600, 620, 640]) {
    dragTo(st, lv, tx, 490, 8);
    assert.equal(st.player.support?.sourceId, "isle");
    assert.equal(st.player.support?.layer, "live");
    const imgDoor = World.getVisibleGoalThresholds(st, lv).find((t) => t.layer === "live");
    assert.ok(imgDoor, `door image missing at L=(${tx},490)`);
    const gap = imgDoor.x - st.player.x;
    gaps.push(Math.round(gap * 10) / 10);
    assert.ok(approx(gap, 80, 1.5), `at L=(${tx},490) expected ~80px distance to door image, got ${gap}`);
    assert.ok(approx(imgDoor.y - st.player.y, -25, 1.0), `at L=(${tx},490) door image must stay 25px higher than isle@live`);
  }
  // Clicking right toward door image stops at isle board edge, does not win
  World.clickSurface(st, lv, 850, 440);
  settle(st, lv);
  assert.equal(st.won, false);
  assert.equal(st.player.support?.sourceId, "isle");
  assert.equal(st.player.support?.layer, "live");
  // Return to (620,490) and walk back to center before racking onto isle@base
  dragTo(st, lv, 620, 490, 8);
  // Step onto center of isle@live (655, 490) and finish steps 17..20
  World.clickSurface(st, lv, 655, 490);
  settle(st, lv);
  for (const s of lv.solution.slice(16)) {
    execStep(st, lv, s, 8, false);
  }
  assert.equal(st.won, true);
  console.log(`[PASS] 3 · 终幕横拖试探（540..640 水平间距=${gaps.join("/")}px、高差=-25px）、板端止步与返回原石通关通过`);
}

// ============================================================================
// 4. Acceptance table counterexamples & mid-fall locks
// ============================================================================
{
  // 4A. At step 1 (before crossing) and step 2 (after crossing), clicking (675, 395) cannot reach door image
  {
    const st1 = runPrefix(lv.solution, 1);
    const c1 = World.clickSurface(st1, lv, 675, 395);
    settle(st1, lv);
    assert.equal(!!c1.activeDrop, false);
    assert.equal(st1.won, false);
    assert.ok(approx(st1.player.y, 220));

    const st2 = runPrefix(lv.solution, 2);
    const c2 = World.clickSurface(st2, lv, 675, 395);
    settle(st2, lv);
    assert.equal(!!c2.activeDrop, false);
    assert.equal(st2.won, false);
    assert.ok(approx(st2.player.y, 220));
  }

  // 4B. Step 9 & Step 13 mid-fall lens lock + single-step undo
  for (const [prefixIdx, target] of [
    [8, [2230, 320, "shelf"]],
    [12, [780, 590, "tunnel"]]
  ]) {
    const st = runPrefix(lv.solution, prefixIdx);
    const before = World.makeSnapshot(st);
    const c = World.clickSurface(st, lv, target[0], target[1]);
    assert.equal(c.activeDrop, true);
    while (!st.player.falling) World.step(st, lv, 1 / 60);
    World.step(st, lv, 1 / 60);
    assert.equal(st.player.falling, true);
    assert.equal(World.clickSurface(st, lv, 122, 220).locked, true);
    assert.equal(World.rackLens(st, lv).locked, true);
    assert.equal(World.beginLensDrag(st, lv).locked, true);
    assert.equal(World.mountLens(st, lv, "free", 500, 440).locked, true);
    settle(st, lv);
    assert.equal(st.won, false);
    assert.equal(st.player.support?.sourceId, target[2]);
    assert.equal(st.player.support?.layer, "base");
    World.undo(st, lv);
    assert.deepEqual(World.makeSnapshot(st), before);
  }

  // 4C. After step 18 (on isle@base at 715,440), clicking true goal (850,440) is blocked
  {
    const st = runPrefix(lv.solution, 18);
    World.clickSurface(st, lv, 850, 440);
    settle(st, lv);
    assert.equal(st.won, false);
    assert.ok(st.player.x <= 731, `player must stop at isle right edge (<=730), got ${st.player.x}`);
    assert.equal(st.player.support?.sourceId, "isle");
  }

  console.log("[PASS] 4 · 验收表全部反例（前期门影不可达、两处下落锁与撤销、直点真门受阻）通过");
}

// ============================================================================
// 5. UI resolveFreePlacement alignment check (reported separately from raw replay)
// ============================================================================
{
  const mountLog = [];
  const st = World.createLevelState(lv);
  for (let i = 0; i < lv.solution.length; i++) {
    const s = lv.solution[i];
    const r = execStep(st, lv, s, 1, true);
    if (s.op === "mountLens") {
      mountLog.push({ step: i + 1, raw: [s.x, s.y], aligned: [r.mountPt.x, r.mountPt.y], didAlign: r.mountPt.aligned });
    }
  }
  assert.equal(st.won, true);
  console.log("[PASS] 5 · 界面自由放镜吸附复测通过（与原始脚本回放分开）：");
  for (const m of mountLog) {
    console.log(`       Step ${m.step}: (${m.raw[0]},${m.raw[1]}) -> (${m.aligned[0]},${m.aligned[1]}) aligned=${m.didAlign}`);
  }
}

// ============================================================================
// 6. Early shortcut / cheese regression assertions (must be ZERO from west/east/tunnel)
// ============================================================================
{
  // 6A. Opening frame must not showcase a live door image
  const st0 = World.createLevelState(lv);
  assert.equal(st0.lens.x, 360);
  assert.equal(st0.lens.y, 440);
  assert.equal(
    World.getVisibleGoalThresholds(st0, lv).some((t) => t.layer === "live"),
    false,
    "initialLens must not expose a live door image on Frame 1"
  );

  // 6B. Zero-lens and lens-assisted drops from west/east must NOT reach tunnel/isle/return/door
  const dropSkips = [];
  for (const [label, px, targets] of [
    ["west", 122, [[390, 590], [1090, 220]]],
    ["east", 1090, [[400, 590], [535, 590], [1350, 590], [850, 440]]]
  ]) {
    for (const [tx, ty] of targets) {
      const st = World.createLevelState(lv);
      st.lens.inRack = true; st.lens.mountId = null;
      st.player.x = px; st.player.y = 220;
      World.rebuildDerived(st, lv);
      World.clickSurface(st, lv, tx, ty);
      settle(st, lv);
      const sid = st.player.support?.sourceId;
      if (["tunnel", "isle", "return", "door"].includes(sid) || (label === "west" && sid === "east")) {
        dropSkips.push(`zero-lens ${label} -> (${tx},${ty}) landed on ${sid}`);
      }
    }
  }
  for (const [label, px, xLo, xHi, yLo, yHi, targets] of [
    ["west", 122, 180, 440, 220, 700, [[390, 590], [535, 590], [535, 490]]],
    ["eastL", 470, 240, 620, 220, 700, [[442, 590], [535, 590], [535, 490]]],
    ["eastR", 1090, 1180, 1460, 200, 420, [[1308, 590], [1350, 590], [1460, 320]]]
  ]) {
    for (let lx = xLo; lx <= xHi; lx += 40) {
      for (let ly = yLo; ly <= yHi; ly += 40) {
        const c = World.createLevelState(lv);
        c.lens.inRack = true; c.lens.mountId = null;
        c.player.x = px; c.player.y = 220;
        World.rebuildDerived(c, lv);
        if (!World.mountLens(c, lv, "free", lx, ly).ok) continue;
        settle(c, lv);
        for (const [tx, ty] of targets) {
          const c2 = World.createLevelState(lv);
          World.restoreSnapshot(c2, World.makeSnapshot(c), lv);
          World.clickSurface(c2, lv, tx, ty);
          settle(c2, lv);
          const sid = c2.player.support?.sourceId;
          if (["tunnel", "isle", "return", "door"].includes(sid)) {
            dropSkips.push(`${label} L=(${lx},${ly}) -> (${tx},${ty}) landed on ${sid}@${c2.player.support?.layer}`);
          }
        }
      }
    }
  }
  assert.deepEqual(dropSkips, [], `unexpected Act 2-3 drop skips found: ${dropSkips.join("; ")}`);

  const shortcuts = [];
  // 6C. Unmounted drop straight toward goal
  for (const px of [122, 340, 470, 620, 850, 1090]) {
    const st = World.createLevelState(lv);
    st.lens.inRack = true; st.lens.mountId = null;
    st.player.x = px; st.player.y = 220;
    World.rebuildDerived(st, lv);
    World.clickSurface(st, lv, 850, 440);
    settle(st, lv);
    if (st.won) shortcuts.push(`unmounted walk/drop from (${px},220) straight to goal`);
  }
  // 6D. Standing on east (1090,220) or tunnel (545/780/1050/1412, 590), assert old/free lens mounts cannot win
  const origins = [
    ["east", 1090, 220],
    ["tunnel545", 545, 590],
    ["tunnel780", 780, 590],
    ["tunnel1050", 1050, 590],
    ["tunnel1412", 1412, 590]
  ];
  const probeLys = [440, 540, 600, 660, 680, 690, 700];
  for (const [label, px, py] of origins) {
    for (let lx = 500; lx <= 1200; lx += 50) {
      for (const ly of probeLys) {
        const st = World.createLevelState(lv);
        st.lens.inRack = true; st.lens.mountId = null;
        st.player.x = px; st.player.y = py;
        World.rebuildDerived(st, lv);
        const m = World.mountLens(st, lv, "free", lx, ly);
        if (!m.ok) continue;
        settle(st, lv);
        if (st.won) { shortcuts.push(`${label} mount(${lx},${ly}) auto-won`); continue; }
        for (const th of World.getVisibleGoalThresholds(st, lv)) {
          if (th.layer === "base" && py > 440) continue;
          const stTry = World.createLevelState(lv);
          World.restoreSnapshot(stTry, World.makeSnapshot(st), lv);
          const c = World.clickSurface(stTry, lv, th.x, th.y);
          if (c.ok) {
            settle(stTry, lv);
            if (stTry.won) shortcuts.push(`${label} mount(${lx},${ly}) clicked (${th.x.toFixed(0)},${th.y.toFixed(0)}) [${th.layer}] -> WON`);
          }
        }
      }
    }
  }
  // Explicit regression for formerly winning coordinates (620,660), (550/600/650/1150, 660)
  for (const [lx, ly] of [[550, 660], [600, 660], [620, 660], [650, 660], [1150, 660], [620, 700], [1150, 700]]) {
    for (const [label, px, py] of [["east", 1090, 220], ["tunnel", 780, 590]]) {
      const st = World.createLevelState(lv);
      st.lens.inRack = true; st.lens.mountId = null;
      st.player.x = px; st.player.y = py;
      World.rebuildDerived(st, lv);
      World.mountLens(st, lv, "free", lx, ly);
      settle(st, lv);
      for (const th of World.getVisibleGoalThresholds(st, lv)) {
        const stTry = World.createLevelState(lv);
        World.restoreSnapshot(stTry, World.makeSnapshot(st), lv);
        const c = World.clickSurface(stTry, lv, th.x, th.y);
        if (c.ok) { settle(stTry, lv); if (stTry.won) shortcuts.push(`REGRESSED ${label} (${lx},${ly})`); }
      }
    }
  }
  assert.deepEqual(shortcuts, [], `unexpected door@live shortcuts found: ${shortcuts.join("; ")}`);

  // 6E. On plate@live in Act 2 (Step 5 & mid-lift), stowing early MUST be blocked by eastTruss (cannot skip East Gallery!)
  for (const wx of [1320, 1400, 1460]) {
    const stP = runPrefix(lv.solution, 4);
    World.clickSurface(stP, lv, wx, 220);
    settle(stP, lv);
    assert.equal(stP.player.support?.sourceId, "plate");
    const rStow = World.rackLens(stP, lv);
    settle(stP, lv);
    assert.equal(rStow.ok, false, `early stow on plate@live at x=${wx} must be rejected`);
    assert.equal(stP.player.y, 220);
  }
  {
    const stMid = runPrefix(lv.solution, 5);
    dragTo(stMid, lv, 1500, 320, 8);
    settle(stMid, lv);
    const rMid = World.rackLens(stMid, lv);
    settle(stMid, lv);
    assert.equal(rMid.ok, false, "mid-lift stow on plate@live must be rejected");
  }

  // 6F. On isle@live in Act 4 (Step 15), lifting tunnel@live to y=440 (L=(700,290)) CANNOT enter the walled real door chamber!
  for (const [tx, ty] of [[680, 290], [700, 290], [700, 300], [720, 290]]) {
    const stI = runPrefix(lv.solution, 15);
    dragTo(stI, lv, tx, ty, 8);
    settle(stI, lv);
    World.clickSurface(stI, lv, 850, 440);
    settle(stI, lv);
    assert.equal(stI.won, false, `tunnel@live lift at (${tx},${ty}) must not enter walled real door`);
  }

  console.log("[PASS] 6 · 首屏无门影剧透，west/east 无直落、第二幕板像禁提前收镜跳东廊、终幕封闭石室防直进真门均通过");
}

console.log("\nALL 2-3《门曾经来过》VERIFICATION CHECKS PASSED.");
