// Headless verification for 2-1《第二块石头》 (second-stone).
// Directly reads data/drafts/second-stone.json and runs production core + EditorChecks.
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const Optics = require("../js/core/optics.js");
const Nav = require("../js/core/nav-graph.js");
const World = require("../js/core/world-state.js");
const Checks = require("../js/editor/checks.js");

const root = path.join(__dirname, "..");
const lv = JSON.parse(fs.readFileSync(path.join(root, "data/drafts/second-stone.json"), "utf8"));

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
// 1. Metadata, schema, single platform, vertical rail & editor replay
// ============================================================================
{
  assert.equal(lv.key, "second-stone");
  assert.equal(lv.id, "2-1-stone");
  assert.equal(lv.worldWidth, 1280);
  assert.equal(lv.initialLens.mountId, "well");
  assert.equal(lv.initialLens.x, 640);
  assert.equal(lv.initialLens.y, 490);
  assert.equal(lv.initialLens.r, 200);
  assert.equal(lv.initialLens.m, 0.5);
  assert.equal(lv.initialLens.t, 0);
  assert.equal(lv.mounts.length, 1);
  assert.equal(lv.mounts[0].x1, 640);
  assert.equal(lv.mounts[0].x2, 640);
  assert.equal(lv.mounts[0].y1, 490);
  assert.equal(lv.mounts[0].y2, 340);
  assert.equal(lv.mounts[0].socketY, 490);
  assert.equal(lv.mounts[0].defaultT, 0);

  const platforms = lv.solids.filter((s) => Optics.resolveSolidTerrain(s) === "platform").map((s) => s.id);
  assert.deepEqual(platforms, ["stone"], "only stone may be an independent platform");

  Checks.validate(lv);
  const info = Checks.inspect(lv);
  assert.deepEqual(info.errors, []);
  assert.deepEqual(info.warnings, []);
  assert.equal(info.dropLinks.length, 1);
  approx(info.dropLinks[0].dropX, 1042, 0.1, "east dropX=1042");
  const rep = Checks.replay(lv, lv.solution);
  assert.equal(rep.won, true, rep.message);
  assert.equal(rep.message, "原解可用，第 8 步抵达终点。");

  console.log("[PASS] 1 · 草稿元数据、仅 stone 为独立平台、竖轨与编辑器 replay 通过");
}

// ============================================================================
// 2. Four routes × 1/8/32 slices + step-by-step undo & restart
// ============================================================================
const mainRoute = lv.solution;
const eastAltRoute = [
  { op: "clickWalk", x: 640, y: 190 },
  { op: "clickWalk", x: 1056, y: 290 },
  { op: "dragLens", x: 640, y: 390 },
  { op: "clickWalk", x: 640, y: 290 },
  { op: "dragLens", x: 640, y: 490 },
  { op: "clickWalk", x: 348, y: 340 },
  { op: "dragLens", x: 640, y: 340 },
  { op: "clickWalk", x: 542, y: 340 },
  { op: "dragLens", x: 640, y: 490 },
  { op: "clickWalk", x: 152, y: 415 }
];
const centerDropRoute = [
  { op: "clickWalk", x: 640, y: 190 },
  { op: "dragLens", x: 640, y: 340 },
  { op: "dragLens", x: 640, y: 490 },
  { op: "clickWalk", x: 348, y: 340 },
  { op: "dragLens", x: 640, y: 340 },
  { op: "clickWalk", x: 542, y: 340 },
  { op: "dragLens", x: 640, y: 490 },
  { op: "clickWalk", x: 152, y: 415 }
];
const wrongLiftRecoverRoute = [
  ...mainRoute.slice(0, 3),
  { op: "clickWalk", x: 542, y: 340 },
  { op: "dragLens", x: 640, y: 340 }, // rides stone@live UP to (542,265)!
  { op: "dragLens", x: 640, y: 490 }, // rides back DOWN to (542,340)
  { op: "clickWalk", x: 348, y: 340 },
  { op: "dragLens", x: 640, y: 340 },
  { op: "clickWalk", x: 542, y: 340 }, // same (542,340), NOW west@live!
  { op: "dragLens", x: 640, y: 490 }, // descends to (542,415)!
  { op: "clickWalk", x: 152, y: 415 }
];

{
  for (const slices of [1, 8, 32]) {
    runRouteWithUndo(mainRoute, slices, "主解", (st, i) => {
      if (i === 1) {
        approx(st.player.x, 640, 0.5);
        approx(st.player.y, 265, 0.5);
        assert.equal(st.player.support?.sourceId, "stone");
        assert.equal(st.player.support?.layer, "live");
      } else if (i === 2) {
        approx(st.player.x, 640, 0.5);
        approx(st.player.y, 340, 0.5);
        assert.equal(st.player.support?.sourceId, "stone");
        assert.equal(st.player.support?.layer, "live");
      } else if (i === 3) {
        assert.equal(st.player.support?.sourceId, "west");
        assert.equal(st.player.support?.layer, "base");
      } else if (i === 5) {
        approx(st.player.x, 542, 0.5);
        approx(st.player.y, 340, 0.5);
        assert.equal(st.player.support?.sourceId, "west");
        assert.equal(st.player.support?.layer, "live");
      } else if (i === 6) {
        approx(st.player.x, 542, 0.5);
        approx(st.player.y, 415, 0.5);
        assert.equal(st.player.support?.sourceId, "west");
        assert.equal(st.player.support?.layer, "live");
      }
    });

    runRouteWithUndo(eastAltRoute, slices, "东岸另解", (st, i) => {
      if (i === 1) {
        approx(st.player.x, 1056, 0.5);
        approx(st.player.y, 290, 0.5);
        assert.equal(st.player.support?.sourceId, "east");
      } else if (i === 3) {
        approx(st.player.x, 640, 0.5);
        approx(st.player.y, 290, 0.5);
        assert.equal(st.player.support?.sourceId, "stone");
        assert.equal(st.player.support?.layer, "live");
      }
    });

    runRouteWithUndo(centerDropRoute, slices, "中央失托自然走法", (st, i) => {
      if (i === 1) {
        // Support-loss triggers as the upper rim crosses y=190 (around L.y≈390, where stone@live is ~290; varies by slice)
        approx(st.player.x, 640, 2.0, "center support-loss x");
        assert.equal(st.player.falling, false, "must be settled after support-loss fall");
        assert.ok(
          st.player.y >= 264.5 && st.player.y <= 295,
          `expected landed stone@live y in [264.5, 295] (${slices} slices), got ${st.player.y}`
        );
        assert.equal(st.player.support?.sourceId, "stone");
        assert.equal(st.player.support?.layer, "live");
      } else if (i === 2) {
        approx(st.player.x, 640, 2.0);
        approx(st.player.y, 340, 0.5);
        assert.equal(st.player.support?.sourceId, "stone");
      }
    });

    runRouteWithUndo(wrongLiftRecoverRoute, slices, "同脚点误升恢复路线", (st, i) => {
      if (i === 3) {
        approx(st.player.x, 542, 0.5);
        approx(st.player.y, 340, 0.5);
        assert.equal(st.player.support?.sourceId, "stone");
        assert.equal(st.player.support?.layer, "live");
      } else if (i === 4) {
        approx(st.player.x, 542, 0.5);
        approx(st.player.y, 265, 0.5, "on stone@live rides UP to 265");
        assert.equal(st.player.support?.sourceId, "stone");
      } else if (i === 8) {
        approx(st.player.x, 542, 0.5);
        approx(st.player.y, 340, 0.5);
        assert.equal(st.player.support?.sourceId, "west");
        assert.equal(st.player.support?.layer, "live");
      } else if (i === 9) {
        approx(st.player.x, 542, 0.5);
        approx(st.player.y, 415, 0.5, "on west@live descends DOWN to 415");
      }
    });
  }

  console.log("[PASS] 2 · 四条路线（主解/东岸另解/中央失托/同脚点误升恢复）在 1/8/32 分段拖动与撤销/重开下均通过");
}

// ============================================================================
// 3. Exact fall lines (515.71 main, 1042 east, ~640 center), input lock & undo,
//    counterexamples & rack auto-restore
// ============================================================================
{
  // 3A. Main active drop vertical line ≈ 515.71 + lock + single undo
  {
    const st = World.createLevelState(lv);
    execStep(st, mainRoute[0], 8);
    const preSnap = World.makeSnapshot(st);
    const histLen = st.history.length;
    World.clickSurface(st, lv, 640, 265);
    let sawVert = false, lockOk = false, f = 0;
    while ((st.player.walking || st.player.falling) && f++ < 2000) {
      if (st.player.falling) {
        if (!lockOk) {
          lockOk = true;
          assert.equal(World.clickSurface(st, lv, 152, 415).locked, true);
          assert.equal(World.beginLensDrag(st, lv).locked, true);
          assert.equal(World.rackLens(st, lv).locked, true);
        }
        if (st.player.y > 190.01) {
          sawVert = true;
          approx(st.player.x, 515.71, 0.5, "main dropX ≈ 515.71");
        }
      }
      World.step(st, lv, 1 / 60);
    }
    assert.equal(sawVert, true);
    assert.equal(lockOk, true);
    assert.equal(st.history.length, histLen + 1);
    approx(st.player.x, 640, 0.5);
    approx(st.player.y, 265, 0.5);
    World.undo(st, lv);
    assert.deepEqual(World.makeSnapshot(st), preSnap);
  }

  // 3B. East active drop vertical line = 1042 + lock + single undo
  {
    const st = World.createLevelState(lv);
    execStep(st, eastAltRoute[0], 8);
    const preSnap = World.makeSnapshot(st);
    const histLen = st.history.length;
    World.clickSurface(st, lv, 1056, 290);
    let sawVert = false, lockOk = false, f = 0;
    while ((st.player.walking || st.player.falling) && f++ < 2000) {
      if (st.player.falling) {
        if (!lockOk) {
          lockOk = true;
          assert.equal(World.clickSurface(st, lv, 152, 415).locked, true);
          assert.equal(World.beginLensDrag(st, lv).locked, true);
          assert.equal(World.rackLens(st, lv).locked, true);
        }
        if (st.player.y > 190.01) {
          sawVert = true;
          approx(st.player.x, 1042, 0.5, "east dropX = 1042");
        }
      }
      World.step(st, lv, 1 / 60);
    }
    assert.equal(sawVert, true);
    assert.equal(lockOk, true);
    assert.equal(st.history.length, histLen + 1);
    approx(st.player.x, 1056, 0.5);
    approx(st.player.y, 290, 0.5);
    World.undo(st, lv);
    assert.deepEqual(World.makeSnapshot(st), preSnap);
  }

  // 3C. Center support-loss fall lock + single undo
  {
    const st = World.createLevelState(lv);
    execStep(st, { op: "clickWalk", x: 640, y: 190 }, 8);
    const preSnap = World.makeSnapshot(st);
    const histLen = st.history.length;
    const b = World.beginLensDrag(st, lv);
    assert.equal(b.ok, true);
    let triggered = false;
    for (let i = 1; i <= 16; i++) {
      const r = World.updateLensDrag(st, lv, 640, 490 + ((340 - 490) * i) / 16);
      if (r.startedFall) {
        triggered = true;
        break;
      }
    }
    assert.equal(triggered, true, "center support-loss should start fall");
    assert.equal(st.player.falling, true);
    assert.equal(World.clickSurface(st, lv, 152, 415).locked, true);
    assert.equal(World.beginLensDrag(st, lv).locked, true);
    assert.equal(World.rackLens(st, lv).locked, true);
    settle(st);
    assert.equal(st.history.length, histLen + 1, "drag+fall is one undo entry");
    assert.equal(st.player.support?.sourceId, "stone");
    assert.equal(st.player.support?.layer, "live");
    World.undo(st, lv);
    assert.deepEqual(World.makeSnapshot(st), preSnap);
  }

  // 3D. Opening click goal cannot pass; after lift click west stops ~500
  {
    const st = World.createLevelState(lv);
    execStep(st, { op: "clickWalk", x: 152, y: 415 }, 8);
    assert.equal(st.won, false);
    assert.ok(st.player.y < 300);

    const st2 = World.createLevelState(lv);
    execStep(st2, mainRoute[0], 8);
    execStep(st2, { op: "clickWalk", x: 348, y: 340 }, 8);
    assert.equal(st2.won, false);
    approx(st2.player.y, 190, 0.5);
    approx(st2.player.x, 500, 3.0, "stop near stone left cut edge ~500");
    // Still able to click short slab and continue
    execStep(st2, { op: "clickWalk", x: 640, y: 265 }, 8);
    approx(st2.player.y, 265, 0.5);
  }

  // 3E. RackLens after step 2 or step 3 auto-restores with zero history increase
  for (const stepCount of [2, 3]) {
    const st = World.createLevelState(lv);
    for (let i = 0; i < stepCount; i++) execStep(st, mainRoute[i], 8);
    const snap = World.makeSnapshot(st);
    const histLen = st.history.length;
    const r = World.rackLens(st, lv);
    assert.equal(r.autoRestored, true, `step ${stepCount} rack must auto-restore`);
    assert.equal(st.history.length, histLen);
    assert.deepEqual(World.makeSnapshot(st), snap);
  }

  // 3F. Repeat push/pull without switching support stays on west (348) or stone (542)
  {
    const st = World.createLevelState(lv);
    for (let i = 0; i < 4; i++) execStep(st, mainRoute[i], 8);
    for (const ty of [340, 490, 340, 490]) {
      dragTo(st, 640, ty, 8);
      approx(st.player.x, 348, 0.5);
      approx(st.player.y, 340, 0.5);
      assert.equal(st.won, false);
    }
  }
  {
    const st = World.createLevelState(lv);
    for (let i = 0; i < 3; i++) execStep(st, mainRoute[i], 8);
    execStep(st, { op: "clickWalk", x: 542, y: 340 }, 8);
    for (const [ty, ey] of [[340, 265], [490, 340], [340, 265], [490, 340]]) {
      dragTo(st, 640, ty, 8);
      approx(st.player.x, 542, 0.5);
      approx(st.player.y, ey, 0.5);
      assert.equal(st.won, false);
    }
  }

  console.log("[PASS] 3 · 三种下落锁(515.71/1042/640)、反例、收镜自动恢复与重复推拉检查通过");
}

// ============================================================================
// 4. 20 independent tolerance offsets (14 main + 6 east alt)
// ============================================================================
{
  const runCase = (steps, desc) => {
    const st = World.createLevelState(lv);
    for (const s of steps) execStep(st, s, 8);
    assert.equal(st.won, true, `offset case failed: ${desc}`);
  };

  const mainOffsets = [
    [0, "y", -10], [0, "y", 10],
    [1, "x", -70], [1, "x", 70],
    [2, "y", -10], [2, "y", 10],
    [3, "x", -66], [3, "x", 66],
    [4, "y", -10], [4, "y", 10],
    [5, "x", -46], [5, "x", 46],
    [6, "y", -10], [6, "y", 10]
  ];
  const eastOffsets = [
    [1, "x", -54], [1, "x", 54],
    [2, "y", -10], [2, "y", 10],
    [3, "x", -68], [3, "x", 68]
  ];
  assert.equal(mainOffsets.length + eastOffsets.length, 20);

  for (const [idx, axis, delta] of mainOffsets) {
    const steps = mainRoute.map((s, i) => (i === idx ? { ...s, [axis]: s[axis] + delta } : { ...s }));
    runCase(steps, `main s${idx + 1} ${axis}+${delta}`);
  }
  for (const [idx, axis, delta] of eastOffsets) {
    const steps = eastAltRoute.map((s, i) => (i === idx ? { ...s, [axis]: s[axis] + delta } : { ...s }));
    runCase(steps, `east s${idx + 1} ${axis}+${delta}`);
  }

  console.log("[PASS] 4 · 20 组独立偏移（主解 14 组 + 东岸另解 6 组）全部通过");
}

console.log("\nALL 2-1《第二块石头》VERIFICATION CHECKS PASSED.");
