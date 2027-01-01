// Run with --level 1-1 for a single formal page, or omit it for the full suite.
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const World = require("../js/core/world-state.js");
const Hints = require("../js/client/hints.js");
const Coach = require("../js/client/coach.js");
const Feedback = require("../js/client/optical-feedback.js");

const root = path.join(__dirname, "..");
const builtIn = JSON.parse(fs.readFileSync(path.join(root, "data/levels.json"), "utf8")).levels;
const draftFiles = [
  "data/drafts/first-sight.json",
  "data/drafts/against-the-lens.json",
  "data/drafts/tower-vanishing-floor.json",
  "data/drafts/second-stone.json",
  "data/drafts/long-bridge-underpass.json",
  "data/drafts/door-once-passed.json",
  "data/drafts/halfway-lift.json",
  "data/drafts/paper-reverse.json",
  "data/drafts/last-page.json"
];
const drafts = draftFiles.map((f) => JSON.parse(fs.readFileSync(path.join(root, f), "utf8")));
const allLevels = [...builtIn, ...drafts];
const filterAt = process.argv.indexOf("--level");
const focus = process.argv[filterAt + 1];
const selected = filterAt < 0 ? allLevels : drafts.filter(lv =>
  lv.id === focus || lv.id.startsWith(focus + "-") || lv.key === focus);
if (!selected.length || (filterAt >= 0 && selected.length !== 1)) {
  throw new Error("Choose one formal page, e.g. --level 1-1");
}
const includes = key => selected.some(lv => lv.key === key);

function settle(state, lv, maxFrames = 4000) {
  let f = 0;
  while ((state.player.walking || state.player.falling) && f++ < maxFrames) {
    World.step(state, lv, 1 / 60);
  }
  assert.ok(f < maxFrames, `${lv.id} settle timeout`);
}

function execStep(state, lv, step) {
  if (step.op === "dragLens") {
    const b = World.beginLensDrag(state, lv);
    assert.equal(b.ok, true);
    const sx = state.lens.x;
    const sy = state.lens.y;
    for (let i = 1; i <= 8; i++) {
      const r = World.updateLensDrag(state, lv, sx + ((step.x - sx) * i) / 8, sy + ((step.y - sy) * i) / 8);
      if (r.startedFall || r.autoRestored || !state.lens.dragging) break;
    }
    if (state.lens.dragging) World.endLensDrag(state, lv);
    settle(state, lv);
  } else if (step.op === "clickWalk") {
    World.clickSurface(state, lv, step.x, step.y);
    settle(state, lv);
  } else if (step.op === "rackLens") {
    World.rackLens(state, lv);
    settle(state, lv);
  } else if (step.op === "mountLens") {
    World.mountLens(state, lv, step.mountId, step.x, step.y, step.m);
    settle(state, lv);
  } else if (step.op === "usePassage") {
    World.usePassage(state, lv, step.passageId);
    settle(state, lv);
  } else {
    throw new Error("Unknown op: " + step.op);
  }
}

for (const lv of selected) {
  const st = World.createLevelState(lv);
  const seenTexts = new Set();
  let spotCount = 0;
  const worldW = lv.worldWidth || 1280;
  for (let i = 0; i < lv.solution.length; i++) {
    const before = World.makeSnapshot(st);
    const nextStep = lv.solution[i];
    const ui =
      st.lens.inRack && nextStep.op === "mountLens"
        ? { armedMountId: nextStep.mountId, armedLensM: nextStep.m ?? st.lens.m }
        : { armedMountId: null, armedLensM: null };
    const h = Hints.getNextHint(st, lv, ui);
    assert.deepEqual(World.makeSnapshot(st), before, `${lv.id} step ${i} hint mutated state!`);
    assert.ok(h && typeof h.stage === "string" && h.stage.length > 0, `${lv.id} empty stage`);
    assert.ok(typeof h.text === "string" && h.text.length >= 10, `${lv.id} step ${i} short hint: ${h.text}`);
    assert.ok(Array.isArray(h.layers) && h.layers.length === 3, `${lv.id} step ${i} missing 3 progressive layers`);
    assert.equal(h.layers[2], h.text, `${lv.id} step ${i} layer 3 must match action text`);
    for (let li = 0; li < 3; li++) {
      const lt = h.layers[li];
      assert.ok(typeof lt === "string" && lt.length >= 8, `${lv.id} step ${i} layer ${li + 1} too short: ${lt}`);
      assert.ok(!lt.includes("undefined") && !lt.includes("NaN"), `${lv.id} layer ${li + 1} bad token: ${lt}`);
      // Player-facing text across ALL 3 progressive layers must NEVER contain raw coordinates or pixel counts!
      assert.ok(!/[xy]\s*[=≈]\s*\d/i.test(lt), `${lv.id} step ${i} layer ${li + 1} contains raw x/y coordinate: ${lt}`);
      assert.ok(!/\(\s*\d+\s*,\s*\d+\s*\)/.test(lt), `${lv.id} step ${i} layer ${li + 1} contains coordinate tuple: ${lt}`);
      assert.ok(!lt.includes("像素"), `${lv.id} step ${i} layer ${li + 1} contains pixel jargon: ${lt}`);
    }
    if (h.spot) {
      spotCount++;
      assert.ok(Number.isFinite(h.spot.x) && h.spot.x >= 0 && h.spot.x <= worldW, `${lv.id} bad spot.x`);
      assert.ok(Number.isFinite(h.spot.y) && h.spot.y >= 0 && h.spot.y <= 720, `${lv.id} bad spot.y`);
      assert.ok(h.spot.m === 2 || h.spot.m === 0.5, `${lv.id} bad spot.m`);
    }
    assert.ok(
      h.guide && (h.guide.spot || h.guide.walkSpot || h.guide.uiTarget),
      `${lv.id} step ${i} missing visual/UI action guide`
    );
    if (h.guide.walkSpot) {
      assert.ok(
        Number.isFinite(h.guide.walkSpot.x) && h.guide.walkSpot.x >= 0 && h.guide.walkSpot.x <= worldW,
        `${lv.id} step ${i} bad walkSpot.x`
      );
      assert.ok(
        Number.isFinite(h.guide.walkSpot.y) && h.guide.walkSpot.y >= 0 && h.guide.walkSpot.y <= 720,
        `${lv.id} step ${i} bad walkSpot.y`
      );
      if (h.guide.walkSpot.label) {
        assert.ok(!/\(\s*\d+\s*,\s*\d+\s*\)/.test(h.guide.walkSpot.label), `${lv.id} walkSpot label has coords`);
      }
    }
    seenTexts.add(h.text);
    const prev = Feedback.measure(st, lv);
    const rack = nextStep.op === "rackLens" ? Feedback.previewRack(st, lv) : null;
    assert.deepEqual(World.makeSnapshot(st), before, "Observing connections must not change the puzzle");
    assert.equal(Feedback.change(prev, prev), null, "Stationary lens should never reward an existing connection");
    execStep(st, lv, nextStep);
    if (rack?.ok) {
      const p = rack.sheet.player;
      assert.deepEqual([p.x, p.y, p.support?.sourceId], [st.player.x, st.player.y, st.player.support?.sourceId],
        "A held rack preview must match the actual settled feet");
    }
    const cue = Feedback.change(prev, Feedback.measure(st, lv));
    if (lv.key === "first-sight" && i === 0) assert.ok(cue?.joins.some(j => j.clearance), "Lintel opens");
    if (lv.key === "first-sight" && (i === 2 || i === 4)) assert.ok(cue?.joins.some(j => j.left !== j.right), "Bridge end connects");
    if (lv.key === "against-the-lens" && i === 1) assert.ok(cue?.joins.length, "Carried plank docks");
    if (lv.key === "against-the-lens" && i === 3) assert.equal(cue, null, "Extending one tread is not docking");
    if (lv.key === "tower-vanishing-floor" && i === 17) assert.equal(cue?.joins[0]?.x, st.player.x, "Roof catches the rider");
    if (lv.key === "paper-reverse" && (i === 4 || i === 13)) {
      assert.deepEqual(cue?.doors.map(d => d.id), [i === 4 ? "A" : "B"], "Only the newly aligned frame should respond");
    }
    if (lv.key === "door-once-passed" && (i === 0 || i === 18)) {
      assert.deepEqual(cue?.pair?.map(p => p.scale), [1, .5], "Both suspended and grounded images echo the original");
    }
  }
  assert.equal(st.won, true, `${lv.id} did not win`);
  assert.ok(seenTexts.size >= Math.min(3, lv.solution.length), `${lv.id} hints did not progress (${seenTexts.size})`);
  assert.ok(spotCount >= 1, `${lv.id} should offer at least one optional lens spot`);
  const winHint = Hints.getNextHint(st, lv);
  assert.equal(winHint.stage, "已过关");
  assert.equal(winHint.spot, null);
  console.log(`[PASS] ${lv.id} (${lv.title}) · ${lv.solution.length} 步全程匹配 ${seenTexts.size} 条地标人话提示（含 ${spotCount} 处可选标位，零坐标）`);
}

if (includes("first-sight")) {
  const lv = drafts.find(l => l.key === "first-sight");
  const st = World.createLevelState(lv);
  Coach.resetAll();
  assert.equal(Coach.pickActiveStep(st, lv), "walk");
  assert.match(Hints.getNextHint(st, lv).layers[0], /身高/);
  World.clickSurface(st, lv, 546, 360);
  assert.ok(st.player.walking);
  assert.equal(Coach.pickActiveStep(st, lv), null);
  settle(st, lv);
  Coach.markDone("walk");
  assert.equal(Coach.pickActiveStep(st, lv), "drag");
  execStep(st, lv, lv.solution[0]);
  Coach.markDone("drag");
  execStep(st, lv, {op:"clickWalk", x:390, y:360});
  assert.ok(st.player.x > 360 && st.player.x < 440);
  assert.equal(Hints.getNextHint(st, lv).guide.walkSpot?.x, 546, "Clear the gate before moving the lens");
  execStep(st, lv, lv.solution[1]);
  assert.equal(Coach.pickActiveStep(st, lv), null, "Do not imply stowing is required on a single rail");
  assert.match(Hints.getNextHint(st, lv).layers[0], /桥上的缝/);
}

if (includes("second-stone")) {
  // 2-1: exact same (542, 340) coordinate on stone@live vs west@live gives opposite next-step guidance!
  const lv21 = drafts.find((d) => d.key === "second-stone");
  const stA = World.createLevelState(lv21);
  for (const s of lv21.solution.slice(0, 3)) execStep(stA, lv21, s);
  execStep(stA, lv21, { op: "clickWalk", x: 542, y: 340 });
  const hintOnStone = Hints.getNextHint(stA, lv21);
  assert.ok(hintOnStone.text.includes("走出去") || hintOnStone.stage.includes("走出镜面"), hintOnStone.text);
  assert.equal(hintOnStone.spot, null);

  const stB = World.createLevelState(lv21);
  for (const s of lv21.solution.slice(0, 6)) execStep(stB, lv21, s);
  const hintOnWest = Hints.getNextHint(stB, lv21);
  assert.ok(hintOnWest.text.includes("下拉") || hintOnWest.text.includes("向下拉"), hintOnWest.text);
  assert.ok(hintOnWest.spot && hintOnWest.spot.y === 490);
  assert.notEqual(hintOnStone.text, hintOnWest.text);
}

if (includes("paper-reverse")) {
  // 3-2: Step 3 (door A blocked) vs Step 5 (door A ready) and Step 13 (door B blocked) vs Step 14 (door B ready)
  const lv32 = drafts.find((d) => d.key === "paper-reverse");
  const st32 = World.createLevelState(lv32);
  for (const s of lv32.solution.slice(0, 3)) execStep(st32, lv32, s);
  const hA3 = Hints.getNextHint(st32, lv32);
  assert.ok(hA3.text.includes("立柱") && hA3.spot, hA3.text);
  for (const s of lv32.solution.slice(3, 5)) execStep(st32, lv32, s);
  const hA5 = Hints.getNextHint(st32, lv32);
  assert.ok(hA5.text.includes("E") && hA5.spot === null, hA5.text);
  for (const s of lv32.solution.slice(5, 13)) execStep(st32, lv32, s);
  const hB13 = Hints.getNextHint(st32, lv32);
  assert.ok(hB13.text.includes("短梁") && hB13.spot && hB13.spot.x === 590, hB13.text);
  execStep(st32, lv32, lv32.solution[13]);
  const hB14 = Hints.getNextHint(st32, lv32);
  assert.ok(hB14.text.includes("回到正面") && hB14.spot === null, hB14.text);
}

if (includes("last-page")) {
  // 3-3: primary + alternate routes (19-step lower apron, 20-step original door, 22-step short eave)
  const lv33 = drafts.find((d) => d.key === "last-page");
  // 19-step lower apron branch
  const st33Apron = World.createLevelState(lv33);
  execStep(st33Apron, lv33, { op: "clickWalk", x: 1700, y: 210 });
  const h33Apron = Hints.getNextHint(st33Apron, lv33);
  assert.ok(h33Apron.text.includes("低廊") && h33Apron.spot && h33Apron.spot.m === 2, h33Apron.text);
  // 22-step short eave branch
  const st33Eave = World.createLevelState(lv33);
  for (const s of lv33.solution.slice(0, 13)) execStep(st33Eave, lv33, s);
  execStep(st33Eave, lv33, { op: "clickWalk", x: 440, y: 360 });
  const h33Eave = Hints.getNextHint(st33Eave, lv33);
  assert.ok(h33Eave.text.includes("短檐") && h33Eave.spot && h33Eave.spot.m === 0.5, h33Eave.text);
  // 20-step original door branch (after step 16 -> walk 380 -> mount 416,360 -> drag 416,424)
  const st33Orig = World.createLevelState(lv33);
  for (const s of lv33.solution.slice(0, 16)) execStep(st33Orig, lv33, s);
  execStep(st33Orig, lv33, { op: "clickWalk", x: 380, y: 360 });
  execStep(st33Orig, lv33, { op: "mountLens", mountId: "free", m: 2, x: 416, y: 360 });
  const h33Lift = Hints.getNextHint(st33Orig, lv33);
  assert.ok(h33Lift.text.includes("高台") && h33Lift.spot && h33Lift.spot.y === 424, h33Lift.text);
  execStep(st33Orig, lv33, { op: "dragLens", x: 416, y: 424 });
  const h33OrigWin = Hints.getNextHint(st33Orig, lv33);
  assert.ok(h33OrigWin.text.includes("高台上的星门") && h33OrigWin.spot === null, h33OrigWin.text);
  // Step 17 giant 2x door ready
  const st33Big = World.createLevelState(lv33);
  for (const s of lv33.solution.slice(0, 17)) execStep(st33Big, lv33, s);
  const h33BigWin = Hints.getNextHint(st33Big, lv33);
  assert.ok(h33BigWin.text.includes("大星门") && h33BigWin.spot === null, h33BigWin.text);
}

if (filterAt < 0) {
  // Custom editor level fallback
  const custom = { ...builtIn[0], key: "custom-draft-1", id: "draft-1", editorSourceKey: undefined };
  const stCustom = World.createLevelState(custom);
  const hCustom = Hints.getNextHint(stCustom, custom);
  assert.ok(hCustom.text.length > 10);

  console.log("[PASS] 关键同位异支撑（2-1 542,340）、双面门阻与就绪（3-2 甲乙门）、3-3 多分支/双结尾及自定义关卡兜底验证通过");
}

console.log(`\nHINT CHECKS PASSED (${selected.length} ${selected.length === 1 ? "level" : "levels"}).`);
