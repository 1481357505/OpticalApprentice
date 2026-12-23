// Headless Solution, Anti-Bypass & Snapshot Undo Verifier (Zero browser needed)
"use strict";

const fs = require("fs");
const path = require("path");
const WorldState = require("../js/core/world-state.js");

const levelsPath = path.join(__dirname, "..", "data", "levels.json");
const data = JSON.parse(fs.readFileSync(levelsPath, "utf8"));

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (!cond) {
    failed++;
    console.error("  [FAIL]", msg);
    throw new Error(msg);
  }
}

function settleMotion(state, level, maxFrames = 600) {
  let frames = 0;
  while ((state.player.walking || state.player.falling) && frames < maxFrames) {
    WorldState.step(state, level, 1 / 60);
    frames++;
  }
  assert(!state.player.walking && !state.player.falling, `Motion did not settle within ${maxFrames} frames`);
}

function runSteps(state, level, steps) {
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    if (s.op === "dragLens") {
      const b = WorldState.beginLensDrag(state, level);
      assert(b.ok, `Step ${i} beginLensDrag failed`);
      const u = WorldState.updateLensDrag(state, level, s.x, s.y);
      if (s.expectBlocked) {
        assert(u.blocked, `Step ${i} expected dragLens to be blocked, but it moved freely to (${state.lens.x}, ${state.lens.y})`);
      } else {
        assert(!u.blocked, `Step ${i} unexpected dragLens block: ${state.feedback.conflict && state.feedback.conflict.reason}`);
      }
      WorldState.endLensDrag(state, level);
    } else if (s.op === "clickWalk") {
      const c = WorldState.clickSurface(state, level, s.x, s.y);
      assert(c.ok, `Step ${i} clickWalk(${s.x}, ${s.y}) failed: ${c.reason}`);
      if (s.expectDrop) assert(c.activeDrop, `Step ${i} must step off the edge`);
    } else if (s.op === "rackLens") {
      const r = WorldState.rackLens(state, level);
      if (s.expectReject) {
        assert(!r.ok, `Step ${i} expected rackLens to be rejected, but it succeeded`);
      } else {
        assert(r.ok, `Step ${i} rackLens failed: ${r.reason}`);
        if (s.expectFall) assert(r.startedFall, `Step ${i} must fall when the bridge is removed`);
      }
    } else if (s.op === "mountLens") {
      const m = WorldState.mountLens(state, level, s.mountId, s.x, s.y);
      if (s.expectReject) {
        assert(!m.ok, `Step ${i} expected mountLens to be rejected, but it succeeded`);
      } else {
        assert(m.ok, `Step ${i} mountLens(${s.mountId}) failed: ${m.reason}`);
      }
    } else {
      throw new Error("Unknown step op: " + s.op);
    }
    // A lens action can start a fall just as a click can start a walk.
    settleMotion(state, level);
  }
}

for (const lv of data.levels) {
  console.log(`\n=== Verifying Level ${lv.id}: ${lv.title} ===`);

  // 1. Primary solution + Full Undo Chain check
  {
    const state = WorldState.createLevelState(lv);
    const initialSnap = JSON.stringify(WorldState.makeSnapshot(state));
    runSteps(state, lv, lv.solution);
    assert(state.won === true, `Level ${lv.id} primary solution did NOT win! Final player=(${state.player.x.toFixed(1)}, ${state.player.y.toFixed(1)})`);
    console.log(`  [PASS] Primary solution -> WON at (${state.player.x.toFixed(1)}, ${state.player.y.toFixed(1)})`);
    passed++;

    // Undo all the way back to start and verify exact snapshot restoration!
    let undoCount = 0;
    while (state.history.length > 0) {
      const u = WorldState.undo(state, lv);
      assert(u.ok, "Undo failed");
      undoCount++;
    }
    const restoredSnap = JSON.stringify(WorldState.makeSnapshot(state));
    assert(restoredSnap === initialSnap, `Level ${lv.id} full undo chain mismatch!\nExpected: ${initialSnap}\nActual:   ${restoredSnap}`);
    console.log(`  [PASS] Full undo chain (${undoCount} steps) restored exact initial snapshot`);
    passed++;
  }

  // 2. Alternative valid solutions
  if (lv.altSolutions) {
    for (const alt of lv.altSolutions) {
      const state = WorldState.createLevelState(lv);
      runSteps(state, lv, alt.steps);
      assert(state.won === true, `Level ${lv.id} altSolution '${alt.name}' did NOT win`);
      console.log(`  [PASS] Alt solution: ${alt.name}`);
      passed++;
    }
  }

  // 3. Anti-bypass negative tests
  if (lv.antiBypassTests) {
    for (const ab of lv.antiBypassTests) {
      const state = WorldState.createLevelState(lv);
      runSteps(state, lv, ab.steps);
      assert(state.won === ab.expectWon, `AntiBypass '${ab.name}' won=${state.won}, expected ${ab.expectWon}`);
      if (ab.expectMaxPlayerX !== undefined) {
        assert(
          state.player.x <= ab.expectMaxPlayerX + 0.5,
          `AntiBypass '${ab.name}' player.x=${state.player.x} exceeded max ${ab.expectMaxPlayerX}`
        );
      }
      if (ab.expectMaxLensY !== undefined) {
        assert(
          state.lens.y <= ab.expectMaxLensY + 0.5,
          `AntiBypass '${ab.name}' lens.y=${state.lens.y} exceeded max ${ab.expectMaxLensY}`
        );
      }
      if (ab.expectBlockedKind) {
        assert(
          state.feedback.blockedMarker && state.feedback.blockedMarker.kind === ab.expectBlockedKind,
          `AntiBypass '${ab.name}' blockedMarker=${JSON.stringify(state.feedback.blockedMarker)}`
        );
      }
      console.log(`  [PASS] Anti-bypass: ${ab.name}`);
      passed++;
    }
  }

  // 4. Recovery / Restore sequence tests
  if (lv.restoreTests) {
    for (const rt of lv.restoreTests) {
      const state = WorldState.createLevelState(lv);
      runSteps(state, lv, rt.steps);
      assert(state.won === rt.expectWon, `RestoreTest '${rt.name}' won=${state.won}, expected ${rt.expectWon}`);
      console.log(`  [PASS] Restore/Recovery: ${rt.name}`);
      passed++;
    }
  }
}

console.log(`\nALL ${passed} CHECKS PASSED (${failed} failed).`);
