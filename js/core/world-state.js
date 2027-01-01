// Pure Deterministic World State v3.0: Explicit Terrain Support, Rim Handoff, Active/Passive Drop, Lens Lock & Undo
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./optics.js"), require("./nav-graph.js"));
  } else {
    root.OA = root.OA || {};
    root.OA.WorldState = factory(root.OA.Optics, root.OA.NavGraph);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Optics, NavGraph) {
  "use strict";

  const WALK_SPEED = 240; // px/s (brisk, crisp feel on wide stages)
  const FALL_SPEED = 420; // px/s deterministic vertical drop speed (no lateral inertia)

  // Tunable screen-calibrated snap tolerance parameters (converted to world px by computeSnapRadius)
  const SNAP_CONFIG = {
    mouseScreenPx: 26,      // Generous desktop auto-snap ("靠得差不多就可以自动吸附对齐")
    touchScreenPx: 38,      // Generous mobile touch alignment
    minWorldPx: 18,
    maxMouseWorldPx: 44,
    maxTouchWorldPx: 56,
    defaultWorldPx: 28,
    concaveBoost: 1.45,     // Compensates for 0.5x concave lens half-speed visual shift (|1 - M| = 0.5)
    liveMagnetMousePx: 15,  // Real-time magnetic detent capture while dragging (mouse)
    liveMagnetTouchPx: 22,  // Real-time magnetic detent capture while dragging (touch)
    breakawayExtraPx: 11,   // Extra drag distance past detent to break free cleanly (zero stickiness)
    hysteresisBonus: 8
  };

  function getOpticalSnapScale(lensM) {
    if (Number.isFinite(lensM) && Math.abs(1 - lensM) > 1e-4 && Math.abs(1 - lensM) < 0.85) {
      return SNAP_CONFIG.concaveBoost;
    }
    return 1;
  }

  function computeSnapRadius(isTouch, canvasCssWidth, lensM) {
    const cssW = Math.max(240, Number(canvasCssWidth) || Optics.LOGIC_W);
    const scale = Optics.LOGIC_W / cssW;
    const screenPx = isTouch ? SNAP_CONFIG.touchScreenPx : SNAP_CONFIG.mouseScreenPx;
    const maxW = isTouch ? SNAP_CONFIG.maxTouchWorldPx : SNAP_CONFIG.maxMouseWorldPx;
    const baseR = Math.max(SNAP_CONFIG.minWorldPx, Math.min(maxW, screenPx * scale));
    return baseR * getOpticalSnapScale(lensM);
  }

  function computeLiveMagnetRadius(isTouch, canvasCssWidth, lensM) {
    const cssW = Math.max(240, Number(canvasCssWidth) || Optics.LOGIC_W);
    const scale = Optics.LOGIC_W / cssW;
    const screenPx = isTouch ? SNAP_CONFIG.liveMagnetTouchPx : SNAP_CONFIG.liveMagnetMousePx;
    const maxW = isTouch ? 34 : 24;
    const optBoost = getOpticalSnapScale(lensM) > 1 ? 1.32 : 1;
    const capture = Math.max(11, Math.min(maxW, screenPx * scale)) * optBoost;
    return {
      capture,
      breakaway: capture + SNAP_CONFIG.breakawayExtraPx * optBoost
    };
  }

  function cloneData(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function cloneSupport(sup) {
    return sup ? { ...sup } : null;
  }

  function cloneCarry(c) {
    return c ? { ...c } : null;
  }

  function getMountById(level, mountId) {
    if (!level.mounts) return null;
    return level.mounts.find((m) => m.id === mountId) || null;
  }

  function getLensOptions(level) {
    if (Array.isArray(level && level.lensOptions) && level.lensOptions.length > 0) {
      return level.lensOptions.filter((m) => m === 2 || m === 0.5);
    }
    const m0 =
      level && level.initialLens && (level.initialLens.m === 2 || level.initialLens.m === 0.5)
        ? level.initialLens.m
        : 2;
    return [m0];
  }

  function createLevelState(level) {
    const initLens = level.initialLens || {
      inRack: false,
      mountId: level.mounts && level.mounts[0] ? level.mounts[0].id : "free",
      x: 300,
      y: 300,
      t: 0,
      r: 140,
      m: 2.0
    };

    const state = {
      levelId: level.id,
      room: 0,
      won: false,
      tick: 0,
      player: {
        x: level.start.x,
        y: level.start.y,
        facing: 1,
        walking: false,
        falling: false, // True from leaving support (stepOut / support-loss) until landing; locks lens!
        landedTimer: 0,
        waypoints: [],
        lastSafeStand: { x: level.start.x, y: level.start.y },
        support: null // { terrain: "fixed"|"platform", layer, sourceId, carriedByLive }
      },
      lens: {
        inRack: !!initLens.inRack,
        mountId: initLens.inRack ? null : initLens.mountId,
        x: initLens.x,
        y: initLens.y,
        t: initLens.t !== undefined ? initLens.t : 0,
        r: initLens.r,
        m: initLens.m,
        dragging: false
      },
      stamp: level.initialStamp
        ? cloneData(level.initialStamp)
        : { active: false, x: 0, y: 0, r: initLens.r, m: 2.0 },
      feedback: {
        blockedMarker: null, // { x, y, kind, reason }
        conflict: null, // { kind, reason, rimPoint, highlightPlayer }
        snapPreview: null, // { x, y, t, dist, stars }
        snapPulse: null, // { x, y, fromX, fromY, r, age, duration, stars, goalLandings, clearPassages }
        clickRipple: null, // { x, y, reachable, age }
        dropCue: null, // { edgeX, upperY, dropX, landY, age }
        dropFailCue: null // Persistent until next click/lens move: { edgeX, upperY, dropX, endY, kind, reason }
      },
      history: [],
      dragPreSnapshot: null,
      dragCarry: null, // Transient carry tracker during active drag micro-steps
      dragTerminated: false, // True when current drag ended early due to fall or auto-restore
      navGraph: null
    };

    if (!state.lens.inRack && state.lens.mountId) {
      const mnt = getMountById(level, state.lens.mountId);
      if (mnt && mnt.kind === "rail") {
        const pt = Optics.getRailPoint(mnt, state.lens.t || 0);
        state.lens.x = pt.x;
        state.lens.y = pt.y;
        state.lens.t = pt.t;
      }
    }

    rebuildDerived(state, level);
    refreshSupportState(state);
    return state;
  }

  function makeSnapshot(state) {
    const p = cloneData(state.player);
    p.walking = false;
    p.falling = false;
    p.landedTimer = 0;
    p.waypoints = [];
    const l = cloneData(state.lens);
    l.dragging = false;
    return {
      won: state.won,
      room: state.room,
      player: p,
      lens: l,
      stamp: cloneData(state.stamp)
    };
  }

  function restoreSnapshot(state, snap, level) {
    state.dragPreSnapshot = null;
    state.dragCarry = null;
    state.dragTerminated = false;
    state.feedback.clickRipple = null;
    state.feedback.dropCue = null;
    state.feedback.dropFailCue = null;
    state.won = snap.won;
    state.room = snap.room ?? 0;
    state.player = cloneData(snap.player);
    state.player.walking = false;
    state.player.falling = false;
    state.player.landedTimer = 0;
    state.player.waypoints = [];
    state.lens = cloneData(snap.lens);
    state.lens.dragging = false;
    state.stamp = cloneData(snap.stamp);
    state.feedback.conflict = null;
    state.feedback.blockedMarker = null;
    state.feedback.snapPreview = null;
    state.feedback.snapPulse = null;
    rebuildDerived(state, level);
    refreshSupportState(state);
  }

  function pushSnapshotToHistory(state, snap) {
    state.history.push(snap);
    if (state.history.length > 80) state.history.shift();
  }

  function pushHistory(state) {
    pushSnapshotToHistory(state, makeSnapshot(state));
  }

  function cancelLensDrag(state, level) {
    if (!state.dragPreSnapshot) return { ok: false };
    restoreSnapshot(state, state.dragPreSnapshot, level);
    return { ok: true };
  }

  function undo(state, level) {
    if (state.dragPreSnapshot) return cancelLensDrag(state, level);
    if (state.history.length === 0) return { ok: false, reason: "已在初始状态" };
    const snap = state.history.pop();
    restoreSnapshot(state, snap, level);
    return { ok: true };
  }

  function restart(state, level) {
    const fresh = createLevelState(level);
    Object.assign(state, fresh);
    return { ok: true };
  }

  function roomLevel(level, room = 0) {
    const back = level.backRoom;
    if (room !== 1 || !back || level.solids === back.solids) return level;
    return { ...level, solids: back.solids, markers: back.markers || [] };
  }

  function rebuildDerived(state, level) {
    state.navGraph = NavGraph.buildNavGraph(state, roomLevel(level, state.room));
  }

  function refreshSupportState(state) {
    if (!state.navGraph || state.player.falling) {
      state.player.support = null;
      return null;
    }
    const node = NavGraph.findStandingNode(state.navGraph, state.player.x, state.player.y, NavGraph.FLAT_TOL);
    state.player.support = node ? NavGraph.resolveFootSupport(node, state.player.x) : null;
    return state.player.support;
  }

  function isLensLocked(state) {
    return !!state.player.falling;
  }

  // ---------------- Two-Room Passage Transfer (Shared Side-Effect-Free Query) ----------------
  function findNearestTargetEdge(graph, x, y, maxDist = 140) {
    let best = null;
    let bestDist = maxDist;
    for (const n of graph.nodes) {
      if (Math.abs(n.y - y) > NavGraph.FLAT_TOL + 4) continue;
      for (const ex of [n.sx1, n.sx2]) {
        const d = Math.abs(ex - x);
        if (d < bestDist) {
          bestDist = d;
          best = { x: ex, y: n.y };
        }
      }
    }
    return best;
  }

  function findNearestTargetLedgeAnyY(graph, x, y, maxDist = 180) {
    const sameY = findNearestTargetEdge(graph, x, y, maxDist);
    if (sameY) return sameY;
    let best = null;
    let bestScore = Infinity;
    for (const n of graph.nodes) {
      const dy = Math.abs(n.y - y);
      if (dy > 115) continue;
      const clampedX = Math.max(n.sx1, Math.min(n.sx2, x));
      const dx = Math.abs(clampedX - x);
      const score = dx + dy * 1.1;
      if (dx <= maxDist && score < bestScore) {
        bestScore = score;
        best = { x: clampedX, y: n.y };
      }
    }
    return best;
  }

  /**
   * Pure read-only doorway status regardless of player distance (even during lens drag).
   * Reports whether current page and other page are standable at the doorway, plus exact obstacle/gap cue.
   */
  function inspectDoorway(state, level, passageId) {
    if (!state || !level || !level.backRoom || !level.passages?.length) return null;
    const door =
      (passageId != null ? level.passages.find((d) => d.id === passageId) : null) || level.passages[0];
    if (!door) return null;

    const curLv = roomLevel(level, state.room);
    const curGraph = state.navGraph || NavGraph.buildNavGraph(state, curLv);
    const curFloor = NavGraph.findStandingNode(curGraph, door.x, door.y, NavGraph.FLAT_TOL);
    const hereOk = !!(curFloor && NavGraph.bodyBoxClearAt(door.x, curFloor.y, state, curLv));

    const targetRoom = 1 - state.room;
    const targetLv = roomLevel(level, targetRoom);
    const targetGraph = NavGraph.buildNavGraph(state, targetLv);
    const targetFloor = NavGraph.findStandingNode(targetGraph, door.x, door.y, NavGraph.FLAT_TOL);
    const otherOk = !!(targetFloor && NavGraph.bodyBoxClearAt(door.x, targetFloor.y, state, targetLv));

    let otherFailureKind = null;
    let otherRimPoint = null;
    let nearestOtherEdge = null;
    if (!otherOk) {
      const rawTread = NavGraph.hasRawFootTreadAt(targetGraph, door.x, door.y, NavGraph.FLAT_TOL);
      const testY = rawTread ? rawTread.y : door.y;
      const bodyBlocked = !NavGraph.bodyBoxClearAt(door.x, testY, state, targetLv);
      const isCrush = !!(rawTread || bodyBlocked);
      otherFailureKind = isCrush ? "low_ceiling" : "lack_support";
      nearestOtherEdge = findNearestTargetLedgeAnyY(targetGraph, door.x, door.y, 180);
      otherRimPoint = isCrush
        ? diagnoseHeadOrBodyBlock(door.x, testY, state, targetLv)
        : nearestOtherEdge || { x: door.x, y: door.y };
    }

    return {
      door,
      hereOk,
      otherOk,
      bothSidesClear: hereOk && otherOk,
      targetRoom,
      otherFailureKind,
      otherRimPoint,
      nearestOtherEdge
    };
  }

  /**
   * Pure read-only query shared by usePassage, renderer door frames, and side-rack UI.
   * Never mutates player, lens, room, feedback, or history.
   * Statuses: "none" (not standing at door), "at_door_blocked", "ready".
   */
  function inspectPassage(state, level, passageId) {
    const empty = {
      door: null,
      status: "none",
      canUse: false,
      targetRoom: 1 - state.room,
      targetFloor: null,
      targetGraph: null,
      failureKind: null,
      rimPoint: null,
      reason: ""
    };
    const p = state.player;
    if (!level.backRoom || !level.passages?.length || state.won || p.walking || p.falling || state.lens.dragging) {
      return empty;
    }
    const floor = NavGraph.findStandingNode(state.navGraph, p.x, p.y, 1e-4);
    if (!floor) return empty;
    let nearest = null;
    for (const door of level.passages) {
      if (passageId != null && passageId !== door.id) continue;
      if (Math.abs(door.x - p.x) > 22 || Math.abs(door.y - p.y) > NavGraph.FLAT_TOL) continue;
      if (NavGraph.findStandingNode(state.navGraph, door.x, door.y, NavGraph.FLAT_TOL) !== floor) continue;
      if (!nearest || Math.abs(door.x - p.x) < Math.abs(nearest.x - p.x)) nearest = door;
    }
    if (!nearest) return empty;

    const targetRoom = 1 - state.room;
    const target = roomLevel(level, targetRoom);
    const targetGraph = NavGraph.buildNavGraph(state, target);
    const targetFloor = NavGraph.findStandingNode(targetGraph, nearest.x, nearest.y, NavGraph.FLAT_TOL);

    if (!targetFloor || !NavGraph.bodyBoxClearAt(nearest.x, targetFloor.y, state, target)) {
      const rawTread = NavGraph.hasRawFootTreadAt(targetGraph, nearest.x, nearest.y, NavGraph.FLAT_TOL);
      const testY = rawTread ? rawTread.y : nearest.y;
      const bodyBlocked = !NavGraph.bodyBoxClearAt(nearest.x, testY, state, target);
      const isCrush = !!(rawTread || bodyBlocked);
      const failureKind = isCrush ? "low_ceiling" : "lack_support";
      const rimPoint = isCrush
        ? diagnoseHeadOrBodyBlock(nearest.x, testY, state, target)
        : findNearestTargetEdge(targetGraph, nearest.x, nearest.y) || { x: nearest.x, y: nearest.y };
      return {
        door: nearest,
        status: "at_door_blocked",
        canUse: false,
        targetRoom,
        targetFloor,
        targetGraph,
        failureKind,
        rimPoint,
        reason: isCrush
          ? "另一层门口身体空间受阻，请移开墙体或柱脚"
          : "另一层门口缺少立足路面，请先接通对面踏面"
      };
    }

    return {
      door: nearest,
      status: "ready",
      canUse: true,
      targetRoom,
      targetFloor,
      targetGraph,
      failureKind: null,
      rimPoint: null,
      reason: ""
    };
  }

  function findPassage(state, level, passageId) {
    const check = inspectPassage(state, level, passageId);
    return check.canUse ? check.door : null;
  }

  function usePassage(state, level, passageId) {
    if (isLensLocked(state)) return { ok: false, locked: true, reason: "下落途中不可换景" };
    const check = inspectPassage(state, level, passageId);
    if (check.status === "none") return { ok: false, reason: "请先在换层门口站稳" };
    if (!check.canUse) {
      state.feedback.conflict = {
        kind: check.failureKind,
        reason: check.reason,
        rimPoint: check.rimPoint,
        highlightPlayer: true,
        blockedPassage: true,
        doorId: check.door.id,
        doorX: check.door.x,
        doorY: check.door.y,
        targetRoom: check.targetRoom
      };
      return {
        ok: false,
        blockedPassage: true,
        failureKind: check.failureKind,
        rimPoint: check.rimPoint,
        reason: check.reason
      };
    }

    const door = check.door;
    pushHistory(state);
    state.room = check.targetRoom;
    state.navGraph = check.targetGraph;
    const p = state.player;
    p.x = door.x;
    p.y = check.targetFloor.y;
    p.falling = false;
    p.walking = false;
    p.waypoints = [];
    p.lastSafeStand = { x: p.x, y: p.y };
    refreshSupportState(state);
    state.feedback.conflict = null;
    state.feedback.blockedMarker = null;
    state.feedback.snapPreview = computeSnapCandidate(state, level);
    state.feedback.dropFailCue = null;
    state.feedback.clickRipple = { x: p.x, y: p.y, reachable: true, age: 0 };
    checkVictory(state, level);
    return { ok: true, room: check.targetRoom, passageId: door.id };
  }

  function isPointInsideLive(x, y, lens) {
    if (!Optics.isLiveActive(lens)) return false;
    const dx = x - lens.x;
    const dy = y - lens.y;
    return dx * dx + dy * dy <= lens.r * lens.r + 1e-6;
  }

  function isPlayerSafeAt(px, py, state, level, graphOverride) {
    const g = graphOverride || NavGraph.buildNavGraph(state, level);
    return NavGraph.findStandingNode(g, px, py, 2.5) !== null;
  }

  // ---------------- Click-to-Walk & Active Lower-Platform Drop ----------------
  function clickSurface(state, level, tx, ty) {
    if (state.won) return { ok: false, reason: "已通关" };
    if (isLensLocked(state)) {
      // DESIGN_SPEC v3.0: 下落途中忽略输入，不排队
      return { ok: false, locked: true, ignored: true, reason: "下落途中锁定操作" };
    }
    if (state.lens.dragging) return { ok: false, reason: "拖动透镜中" };

    const activeLv = roomLevel(level, state.room);
    state.feedback.conflict = null;
    state.feedback.blockedMarker = null;
    state.feedback.dropCue = null;
    state.feedback.dropFailCue = null;

    // If clicked while walking on upper ground (not yet falling), settle safe standing point first
    if (state.player.walking) {
      stopWalkingAtSafeStand(state, activeLv);
    }

    rebuildDerived(state, level);
    const plan = NavGraph.planWalkPath(
      state.navGraph,
      state,
      activeLv,
      state.player.x,
      state.player.y,
      tx,
      ty
    );

    if (!plan.ok) {
      if (plan.ignored) {
        return { ok: false, ignored: true, reason: plan.blockedReason };
      }
      state.feedback.conflict = {
        kind: "lack_support",
        reason: plan.blockedReason,
        rimPoint: { x: state.player.x, y: state.player.y },
        highlightPlayer: true
      };
      return { ok: false, reason: plan.blockedReason };
    }

    // If active drop to a lower platform was blocked before departure, stay put without pushing dummy history
    if (plan.stayedInPlace && plan.waypoints.length === 0) {
      state.feedback.blockedMarker = plan.blockedMarker;
      state.feedback.dropFailCue = plan.dropFailCue || null;
      state.feedback.clickRipple = { x: tx, y: ty, reachable: false, age: 0 };
      refreshSupportState(state);
      return {
        ok: true,
        reachable: false,
        stayedInPlace: true,
        destX: state.player.x,
        destY: state.player.y,
        blockedMarker: plan.blockedMarker,
        dropFailCue: plan.dropFailCue || null
      };
    }

    // Trivial click on current spot
    if (
      !plan.activeDrop &&
      plan.waypoints.length === 1 &&
      Math.hypot(plan.waypoints[0].x - state.player.x, plan.waypoints[0].y - state.player.y) < 0.5
    ) {
      state.player.x = plan.waypoints[0].x;
      state.player.y = plan.waypoints[0].y;
      state.player.waypoints = [];
      state.player.walking = false;
      state.player.lastSafeStand = { x: state.player.x, y: state.player.y };
      state.feedback.blockedMarker = plan.blockedMarker;
      state.feedback.clickRipple = {
        x: tx,
        y: ty,
        destX: plan.destX,
        destY: plan.destY,
        reachable: plan.reachable,
        age: 0
      };
      refreshSupportState(state);
      checkVictory(state, level);
      return {
        ok: true,
        reachable: plan.reachable,
        destX: plan.destX,
        destY: plan.destY,
        blockedMarker: plan.blockedMarker
      };
    }

    pushHistory(state);
    state.player.waypoints = plan.waypoints;
    state.player.walking = plan.waypoints.length > 0;
    state.player.falling =
      plan.waypoints.length > 0 && (plan.waypoints[0].kind === "stepOut" || plan.waypoints[0].kind === "fall");
    state.feedback.blockedMarker = plan.blockedMarker;
    state.feedback.clickRipple = {
      x: tx,
      y: ty,
      destX: plan.destX,
      destY: plan.destY,
      reachable: plan.reachable,
      age: 0
    };
    if (plan.dropCue) {
      state.feedback.dropCue = { ...plan.dropCue, age: 0 };
    }
    state.feedback.dropFailCue = plan.dropFailCue ? { ...plan.dropFailCue } : null;

    return {
      ok: true,
      reachable: plan.reachable,
      activeDrop: !!plan.activeDrop,
      destX: plan.destX,
      destY: plan.destY,
      blockedMarker: plan.blockedMarker,
      dropFailCue: plan.dropFailCue || null
    };
  }

  function stopWalkingAtSafeStand(state, activeLv) {
    state.player.walking = false;
    state.player.falling = false;
    state.player.waypoints = [];
    if (!isPlayerSafeAt(state.player.x, state.player.y, state, activeLv, state.navGraph)) {
      state.player.x = state.player.lastSafeStand.x;
      state.player.y = state.player.lastSafeStand.y;
    } else {
      state.player.lastSafeStand = { x: state.player.x, y: state.player.y };
    }
    refreshSupportState(state);
  }

  // ---------------- Continuous Swept Lens Dragging ----------------
  function beginLensDrag(state, level) {
    if (isLensLocked(state)) return { ok: false, locked: true, reason: "下落途中镜子已锁定" };
    if (!Optics.isLiveActive(state.lens) || state.won) return { ok: false };
    if (state.lens.dragging) return { ok: false };

    const activeLv = roomLevel(level, state.room);
    if (state.player.walking) {
      stopWalkingAtSafeStand(state, activeLv);
    }

    rebuildDerived(state, level);
    refreshSupportState(state);

    state.dragPreSnapshot = makeSnapshot(state);
    state.dragCarry = null;
    state.dragTerminated = false;
    state.lens.dragging = true;
    state.feedback.conflict = null;
    state.feedback.blockedMarker = null;
    state.feedback.dropCue = null;
    state.feedback.dropFailCue = null;
    state.feedback.snapPreview = computeSnapCandidate(state, level);
    return { ok: true };
  }

  function diagnoseHeadOrBodyBlock(px, py, state, activeLv) {
    // Locate exact low beam underside or wall side in (px - 8, px + 8) x (py - 46, py)
    let lowestHitY = -Infinity;
    let hitX = px;
    const xLo = px - NavGraph.HALF_FOOT + 1e-3;
    const xHi = px + NavGraph.HALF_FOOT - 1e-3;
    for (let i = 0; i <= 16; i++) {
      const colX = xLo + ((xHi - xLo) * i) / 16;
      // Search downward from py - 46 to py; find lowest bottom edge of overhead ceiling
      let lo = 0;
      let hi = NavGraph.CLEARANCE_H;
      if (Optics.isVerticalColumnBlocked(colX, py - hi, py, state, activeLv)) {
        for (let it = 0; it < 12; it++) {
          const mid = (lo + hi) * 0.5;
          if (Optics.isVerticalColumnBlocked(colX, py - mid, py, state, activeLv)) hi = mid;
          else lo = mid;
        }
        const yBottom = py - lo;
        if (yBottom > lowestHitY) {
          lowestHitY = yBottom;
          hitX = colX;
        }
      }
    }
    return {
      x: hitX,
      y: Number.isFinite(lowestHitY) ? lowestHitY : py - 36
    };
  }

  /**
   * Single micro-step (<= 0.5px) of live lens to (nx, ny, nt).
   * Returns:
   * - { ok: true }
   * - { ok: false, failureKind: "body_blocked", reason, rimPoint } -> rolled back to L0
   * - { ok: false, failureKind: "support_lost", dropX, dropY, reason, rimPoint } -> state kept at L1 for drop evaluation!
   */
  function tryMicroStepLens(state, activeLv, nx, ny, nt, allowSupportLoss = true, cachedG0 = null) {
    const prevLens = { x: state.lens.x, y: state.lens.y, t: state.lens.t };
    const prevPlayer = {
      x: state.player.x,
      y: state.player.y,
      support: cloneSupport(state.player.support)
    };
    const prevCarry = cloneCarry(state.dragCarry);

    // Determine current ownership at L0 (reuse cachedG0 from previous fixed micro-step when available)
    const g0 = cachedG0 || NavGraph.buildNavGraph(state, activeLv, prevPlayer.x);
    const node0 = NavGraph.findStandingNode(g0, prevPlayer.x, prevPlayer.y, NavGraph.FLAT_TOL);
    const sup0 = node0 ? NavGraph.resolveFootSupport(node0, prevPlayer.x) : prevPlayer.support;
    const isCarried = !!(sup0 && sup0.carriedByLive);

    if (isCarried) {
      if (!state.dragCarry || state.dragCarry.sourceId !== sup0.sourceId || state.dragCarry.layer !== sup0.layer) {
        state.dragCarry = {
          sourceId: sup0.sourceId,
          layer: sup0.layer,
          qx: prevLens.x + (prevPlayer.x - prevLens.x) / state.lens.m,
          qy: prevLens.y + (prevPlayer.y - prevLens.y) / state.lens.m
        };
      }
    } else {
      state.dragCarry = null;
    }

    // Advance lens to L1
    state.lens.x = nx;
    state.lens.y = ny;
    if (nt !== undefined) state.lens.t = nt;

    // Case A: Independent Platform inside live lens -> carried along same point (qx, qy)
    if (isCarried && state.dragCarry) {
      const carried = Optics.liveAnchorToScreen(state.dragCarry.qx, state.dragCarry.qy, state.lens);
      const distCenter = Math.hypot(carried.x - nx, carried.y - ny);
      const g1 = NavGraph.buildNavGraph(state, activeLv, carried.x);

      // Subcase A1: Foot center crossed the circular lens rim during this micro-step
      if (distCenter > state.lens.r + 1e-7) {
        const ax = prevPlayer.x - prevLens.x;
        const ay = prevPlayer.y - prevLens.y;
        const dx = carried.x - nx - ax;
        const dy = carried.y - ny - ay;
        let lo = 0;
        let hi = 1;
        for (let i = 0; i < 28; i++) {
          const t = (lo + hi) * 0.5;
          if (Math.hypot(ax + t * dx, ay + t * dy) <= state.lens.r) lo = t;
          else hi = t;
        }
        const xRim = prevPlayer.x + (carried.x - prevPlayer.x) * lo;
        const yRim = prevPlayer.y + (carried.y - prevPlayer.y) * lo;

        const outerNode = NavGraph.findStandingNode(g1, xRim, yRim, NavGraph.FLAT_TOL);
        if (outerNode) {
          state.player.x = xRim;
          state.player.y = outerNode.y;
          state.player.lastSafeStand = { x: xRim, y: outerNode.y };
          state.player.support = NavGraph.resolveFootSupport(outerNode, xRim);
          if (!state.player.support || !state.player.support.carriedByLive) {
            state.dragCarry = null;
          }
          return { ok: true, handedOff: true };
        }

        // Did outer handoff fail due to overhead/sidewall solid collision or missing floor?
        const rawTread = NavGraph.hasRawFootTreadAt(g1, xRim, yRim, NavGraph.FLAT_TOL);
        const bodyClear = NavGraph.bodyBoxClearAt(xRim, rawTread ? rawTread.y : yRim, state, activeLv);
        if (rawTread || !bodyClear) {
          const hit = diagnoseHeadOrBodyBlock(xRim, rawTread ? rawTread.y : yRim, state, activeLv);
          rollbackMicro(state, prevLens, prevPlayer, prevCarry);
          return {
            ok: false,
            failureKind: "body_blocked",
            reason: "镜缘交接处净空不足或受墙体阻挡",
            rimPoint: hit
          };
        }

        if (!allowSupportLoss) {
          rollbackMicro(state, prevLens, prevPlayer, prevCarry);
          return { ok: false, failureKind: "support_lost", rimPoint: { x: xRim, y: yRim } };
        }
        return {
          ok: false,
          failureKind: "support_lost",
          prevLens,
          prevPlayer,
          prevCarry,
          dropX: xRim,
          dropY: yRim,
          reason: "拖镜限位：再移动会使学徒在镜缘外悬空",
          rimPoint: { x: xRim, y: yRim }
        };
      }

      // Subcase A2: Foot center still inside lens
      const standNode = NavGraph.findStandingNode(g1, carried.x, carried.y, 2.5);
      if (standNode) {
        state.player.x = carried.x;
        state.player.y = standNode.y;
        state.player.lastSafeStand = { x: state.player.x, y: state.player.y };
        state.player.support = NavGraph.resolveFootSupport(standNode, carried.x);
        if (!state.player.support || !state.player.support.carriedByLive) {
          state.dragCarry = null;
        }
        return { ok: true };
      }

      // Failed while carried inside lens: distinguish overhead beam squeeze vs platform edge/rim support loss!
      const rawTread = NavGraph.hasRawFootTreadAt(g1, carried.x, carried.y, 2.5);
      const bodyClear = NavGraph.bodyBoxClearAt(carried.x, rawTread ? rawTread.y : carried.y, state, activeLv);
      if (rawTread || !bodyClear) {
        const hit = diagnoseHeadOrBodyBlock(carried.x, rawTread ? rawTread.y : carried.y, state, activeLv);
        rollbackMicro(state, prevLens, prevPlayer, prevCarry);
        return {
          ok: false,
          failureKind: "body_blocked",
          reason: "拖镜限位：再移动会使学徒触碰低梁或侧墙",
          rimPoint: hit
        };
      }

      if (!allowSupportLoss) {
        rollbackMicro(state, prevLens, prevPlayer, prevCarry);
        return { ok: false, failureKind: "support_lost", rimPoint: { x: carried.x, y: carried.y } };
      }
      return {
        ok: false,
        failureKind: "support_lost",
        prevLens,
        prevPlayer,
        prevCarry,
        dropX: carried.x,
        dropY: carried.y,
        reason: "拖镜限位：再移动会使脚下平台托不住半只脚",
        rimPoint: { x: carried.x, y: carried.y }
      };
    }

    // Case B: Fixed Terrain (or outside live lens) -> keep horizontal X, follow continuous top surface elevation
    const g1 = NavGraph.buildNavGraph(state, activeLv, prevPlayer.x);
    const fixedNode = NavGraph.findStandingNode(g1, prevPlayer.x, prevPlayer.y, NavGraph.FLAT_TOL);
    if (fixedNode) {
      state.player.y = fixedNode.y;
      state.player.lastSafeStand = { x: state.player.x, y: state.player.y };
      state.player.support = NavGraph.resolveFootSupport(fixedNode, state.player.x);
      return { ok: true, nextGraph: !state.player.support?.carriedByLive ? g1 : null };
    }

    // Failed on fixed terrain: check if floor still exists (head/wall collision) vs floor retracted (support lost)
    const rawTread = NavGraph.hasRawFootTreadAt(g1, prevPlayer.x, prevPlayer.y, NavGraph.FLAT_TOL);
    const testY = rawTread ? rawTread.y : prevPlayer.y;
    const bodyClear = NavGraph.bodyBoxClearAt(prevPlayer.x, testY, state, activeLv);
    if (rawTread || !bodyClear) {
      const hit = diagnoseHeadOrBodyBlock(prevPlayer.x, testY, state, activeLv);
      rollbackMicro(state, prevLens, prevPlayer, prevCarry);
      return {
        ok: false,
        failureKind: "body_blocked",
        reason: "拖镜限位：再移动会压低梁底或使墙体撞到学徒",
        rimPoint: hit
      };
    }

    if (!allowSupportLoss) {
      rollbackMicro(state, prevLens, prevPlayer, prevCarry);
      return { ok: false, failureKind: "support_lost", rimPoint: { x: prevPlayer.x, y: prevPlayer.y } };
    }
    return {
      ok: false,
      failureKind: "support_lost",
      prevLens,
      prevPlayer,
      prevCarry,
      dropX: prevPlayer.x,
      dropY: prevPlayer.y,
      reason: "拖镜限位：再移动会抽走学徒脚下路面",
      rimPoint: { x: prevPlayer.x, y: prevPlayer.y }
    };
  }

  function rollbackMicro(state, prevLens, prevPlayer, prevCarry) {
    state.lens.x = prevLens.x;
    state.lens.y = prevLens.y;
    state.lens.t = prevLens.t;
    state.player.x = prevPlayer.x;
    state.player.y = prevPlayer.y;
    state.player.support = prevPlayer.support;
    state.dragCarry = prevCarry;
  }

  /**
   * Handles support loss at current state (first unsupported lens position or discrete stow/mount).
   * - If vertical drop finds a valid landing: commits preSnap to history, locks lens, starts vertical fall!
   * - On failure, the drag caller clamps at its last safe step. Discrete changes restore preSnap.
   */
  function handleSupportLoss(state, level, activeLv, preSnap, dropX, dropY) {
    const fullGraph = NavGraph.buildNavGraph(state, activeLv);
    const dropRes = NavGraph.traceSupportLoss(fullGraph, state, activeLv, dropX, dropY);

    if (dropRes.ok) {
      pushSnapshotToHistory(state, preSnap);
      state.dragPreSnapshot = null;
      state.dragCarry = null;
      state.dragTerminated = true;
      state.lens.dragging = false;
      state.navGraph = fullGraph;
      state.player.x = dropX;
      state.player.y = dropY;
      state.player.waypoints = [];
      if (dropRes.edgeX !== undefined) {
        state.player.waypoints.push({ x: dropRes.dropX, y: dropY, kind: "stepOut", edgeX: dropRes.edgeX });
      }
      state.player.waypoints.push({ x: dropRes.landX, y: dropRes.landY, kind: "fall" });
      state.player.walking = true;
      state.player.falling = true;
      state.player.support = null;
      state.feedback.conflict = null;
      state.feedback.blockedMarker = null;
      state.feedback.snapPreview = null;
      return { ok: true, startedFall: true, landY: dropRes.landY };
    }

    if (state.lens.dragging) return { ok: false };
    // No valid landing -> auto-restore to pre-operation snapshot without leaving a half-step undo entry!
    restoreSnapshot(state, preSnap, level);
    state.dragTerminated = true;
    state.feedback.conflict = {
      kind:
        dropRes.kind === "abyss" || dropRes.kind === "insufficient_edge"
          ? "lack_support"
          : dropRes.kind === "low_ceiling"
          ? "low_ceiling"
          : "obstructed_drop",
      reason: `失去支撑已自动恢复：${dropRes.reason}`,
      rimPoint: dropRes.hazardPoint || { x: dropX, y: dropY },
      breakPoint: { x: dropX, y: dropY },
      highlightPlayer: true
    };
    return {
      ok: false,
      autoRestored: true,
      reason: state.feedback.conflict.reason
    };
  }

  function updateLensDrag(state, level, targetX, targetY, snapOpts) {
    if (!Optics.isLiveActive(state.lens) || state.won || isLensLocked(state)) return { ok: false };
    if (!state.lens.dragging || state.dragTerminated) return { ok: false };

    const activeLv = roomLevel(level, state.room);
    state.feedback.conflict = null;
    const mount = getMountById(activeLv, state.lens.mountId);

    if (mount && mount.kind === "rail") {
      const proj = Optics.projectPointToRail(mount, targetX, targetY);
      const railLen = Optics.getRailLength(mount);
      const dtTotal = proj.t - state.lens.t;
      const pxDist = Math.abs(dtTotal) * railLen;
      const steps = Math.max(1, Math.ceil(pxDist / 0.5));

      const startT = state.lens.t;
      let cachedG0 = null;
      for (let i = 1; i <= steps; i++) {
        const nextT = startT + (dtTotal * i) / steps;
        const pt = Optics.getRailPoint(mount, nextT);
        const res = tryMicroStepLens(state, activeLv, pt.x, pt.y, pt.t, true, cachedG0);
        if (res.ok) {
          cachedG0 = res.nextGraph || null;
          continue;
        }
        cachedG0 = null;
        if (!res.ok) {
          if (res.failureKind === "support_lost") {
            // Only drop if a valid lower landing platform exists directly below;
            // otherwise clamp firm right at the safe limit (do NOT bounce back to drag start!)
            const fall = handleSupportLoss(state, level, activeLv, state.dragPreSnapshot, res.dropX, res.dropY);
            if (fall.ok) return { ...fall, blocked: false, autoRestored: false };
            rollbackMicro(state, res.prevLens, res.prevPlayer, res.prevCarry);
            state.feedback.conflict = {
              kind: "lack_support",
              reason: res.reason,
              rimPoint: res.rimPoint,
              pullTarget: { x: proj.x, y: proj.y },
              highlightPlayer: true
            };
            break;
          }
          state.feedback.conflict = {
            kind: "low_ceiling",
            reason: res.reason,
            rimPoint: res.rimPoint,
            pullTarget: { x: proj.x, y: proj.y },
            highlightPlayer: true
          };
          break;
        }
      }
    } else {
      // Free handheld 2D drag with <= 0.5px swept subdivision
      const worldW = Optics.getWorldWidth(activeLv);
      const clampedX = Math.max(20, Math.min(worldW - 20, targetX));
      const clampedY = Math.max(20, Math.min(Optics.LOGIC_H - 20, targetY));
      const dxTotal = clampedX - state.lens.x;
      const dyTotal = clampedY - state.lens.y;
      const dist = Math.hypot(dxTotal, dyTotal);
      const steps = Math.max(1, Math.ceil(dist / 0.5));
      const stepX = dxTotal / steps;
      const stepY = dyTotal / steps;
      let lastBlock = null;
      const playerOnFixed = !(state.player.support && state.player.support.carriedByLive);
      const baseFloorY = playerOnFixed
        ? Optics.screenToBase(state.player.x, state.player.y, state.lens, state.stamp).y
        : state.player.y;
      const horizIntent = Math.abs(dxTotal) >= Math.abs(dyTotal) * 0.9;
      const targetCloseToFloor =
        playerOnFixed && horizIntent && Math.abs(clampedY - baseFloorY) <= NavGraph.FLAT_TOL + 10;

      let cachedG0 = null;
      for (let i = 0; i < steps; i++) {
        // Gentle horizontal rim tolerance on continuous fixed ground:
        // when dragging nearly horizontally with small vertical jitter (<= FLAT_TOL + 10),
        // smoothly steer lens.y toward the TRUE base floor height (never player.y inside a lens!)
        // so inner and outer surfaces align flush before the circular rim crosses the foot.
        let stepTargetX = state.lens.x + stepX;
        let stepTargetY = state.lens.y + stepY;
        const rimDist = Math.abs(Math.hypot(state.player.x - stepTargetX, baseFloorY - stepTargetY) - state.lens.r);
        if (targetCloseToFloor && rimDist <= NavGraph.FOOT_W + 22) {
          const dyToFloor = baseFloorY - state.lens.y;
          if (Math.abs(dyToFloor) > 0.05) {
            stepTargetY = state.lens.y + Math.sign(dyToFloor) * Math.min(Math.abs(dyToFloor), 0.5);
          } else {
            stepTargetY = baseFloorY;
          }
        }

        const resFull = tryMicroStepLens(state, activeLv, stepTargetX, stepTargetY, state.lens.t, true, cachedG0);
        if (resFull.ok) {
          cachedG0 = resFull.nextGraph || null;
          lastBlock = null;
          continue;
        }
        cachedG0 = null;

        // If the requested micro-step hit a small rim height mismatch on fixed flat ground,
        // smoothly step lens.y onto baseFloorY before treating it as a block.
        if (
          targetCloseToFloor &&
          Math.abs(state.lens.y - baseFloorY) <= NavGraph.FLAT_TOL + 10.5 &&
          Math.abs(state.lens.y - baseFloorY) > 1e-4
        ) {
          const easeSteps = Math.max(1, Math.ceil(Math.abs(baseFloorY - state.lens.y) / 0.5));
          const sy = state.lens.y;
          const easeDy = baseFloorY - sy;
          let eased = true;
          for (let j = 1; j <= easeSteps; j++) {
            const re = tryMicroStepLens(state, activeLv, state.lens.x, sy + (easeDy * j) / easeSteps, state.lens.t, false);
            if (!re.ok) {
              eased = false;
              break;
            }
          }
          if (eased) {
            const retryX = tryMicroStepLens(state, activeLv, state.lens.x + stepX, state.lens.y, state.lens.t, true);
            if (retryX.ok) {
              lastBlock = null;
              continue;
            }
          }
        }

        if (resFull.failureKind === "support_lost") {
          const fall = handleSupportLoss(state, level, activeLv, state.dragPreSnapshot, resFull.dropX, resFull.dropY);
          if (fall.ok) return { ...fall, blocked: false, autoRestored: false };
          // No valid lower platform -> clamp firm at safe micro-step L0 (do NOT bounce back to drag start!)
          rollbackMicro(state, resFull.prevLens, resFull.prevPlayer, resFull.prevCarry);
          lastBlock = {
            kind: "lack_support",
            reason: resFull.reason,
            rimPoint: resFull.rimPoint
          };
        } else {
          lastBlock = {
            kind: "low_ceiling",
            reason: resFull.reason,
            rimPoint: resFull.rimPoint
          };
        }

        // Allow safe tangent sliding along the unblocked axis while preserving block feedback!
        let slid = false;
        if (Math.abs(stepX) > 1e-4) {
          const rx = tryMicroStepLens(state, activeLv, state.lens.x + stepX, state.lens.y, state.lens.t, false);
          if (rx.ok) slid = true;
        }
        if (!slid && Math.abs(stepY) > 1e-4 && !targetCloseToFloor) {
          const ry = tryMicroStepLens(state, activeLv, state.lens.x, state.lens.y + stepY, state.lens.t, false);
          if (ry.ok) slid = true;
        }
        if (!slid) break;
      }

      if (lastBlock && Math.hypot(clampedX - state.lens.x, clampedY - state.lens.y) > 0.6) {
        state.feedback.conflict = {
          kind: lastBlock.kind,
          reason: lastBlock.reason,
          rimPoint: lastBlock.rimPoint,
          pullTarget: { x: clampedX, y: clampedY },
          highlightPlayer: true
        };
      }
    }

    rebuildDerived(state, level);
    refreshSupportState(state);
    state.feedback.snapPreview = computeSnapCandidate(state, level, snapOpts);
    return { ok: true, blocked: !!state.feedback.conflict };
  }

  function endLensDrag(state, level, snapOpts) {
    if (state.dragTerminated) {
      state.dragTerminated = false;
      return { ok: true, snapped: false, terminatedEarly: true };
    }
    if (!state.lens.dragging) return { ok: false };

    const priorConflict = state.feedback.conflict ? cloneData(state.feedback.conflict) : null;
    if (priorConflict) delete priorConflict.pullTarget;

    const maxSnapR =
      snapOpts && Number.isFinite(snapOpts.radius)
        ? snapOpts.radius
        : SNAP_CONFIG.defaultWorldPx * getOpticalSnapScale(state.lens.m);
    const fromX = state.lens.x;
    const fromY = state.lens.y;
    let snapped = false;
    const cand = computeSnapCandidate(state, level, snapOpts);
    if (cand && cand.dist > 1e-6 && cand.dist <= maxSnapR + 0.05) {
      updateLensDrag(state, level, cand.x, cand.y, snapOpts);
      snapped = Math.hypot(state.lens.x - cand.x, state.lens.y - cand.y) < 1e-4;
      if (snapped) {
        state.feedback.snapPulse = {
          x: state.lens.x,
          y: state.lens.y,
          fromX,
          fromY,
          r: state.lens.r,
          age: 0,
          duration: 0.28,
          stars: cand.stars || [],
          goalLandings: cand.goalLandings || [],
          clearPassages: cand.clearPassages || []
        };
      }
    }

    if (state.dragTerminated) {
      state.dragTerminated = false;
      return { ok: true, snapped: false, terminatedEarly: true };
    }

    if (!snapped && priorConflict && !state.feedback.conflict) {
      state.feedback.conflict = priorConflict;
    } else if (state.feedback.conflict && state.feedback.conflict.pullTarget) {
      delete state.feedback.conflict.pullTarget;
    }

    rebuildDerived(state, level);
    refreshSupportState(state);
    state.feedback.snapPreview = computeSnapCandidate(state, level, snapOpts);

    state.lens.dragging = false;
    state.dragCarry = null;

    if (state.dragPreSnapshot) {
      const moved =
        Math.hypot(state.lens.x - state.dragPreSnapshot.lens.x, state.lens.y - state.dragPreSnapshot.lens.y) > 1e-5 ||
        Math.hypot(state.player.x - state.dragPreSnapshot.player.x, state.player.y - state.dragPreSnapshot.player.y) >
          1e-5;
      if (moved) {
        pushSnapshotToHistory(state, state.dragPreSnapshot);
      }
      state.dragPreSnapshot = null;
    }

    checkVictory(state, level);
    return { ok: true, snapped, snapKind: snapped && cand ? cand.kind : null };
  }

  // ---------------- Smart Geometry-Driven Snap Solver ----------------
  function getReachableNodeIds(graph, px, py) {
    const out = new Set();
    if (!graph || !graph.nodes || !graph.nodes.length) return out;
    const start = NavGraph.findStandingNode(graph, px, py, NavGraph.FLAT_TOL);
    if (!start) return out;
    const q = [start.id];
    out.add(start.id);
    while (q.length > 0) {
      const id = q.pop();
      const node = graph.nodes[id];
      if (!node || !node.edges) continue;
      for (const e of node.edges) {
        if (!out.has(e.to)) {
          out.add(e.to);
          q.push(e.to);
        }
      }
    }
    return out;
  }

  /**
   * Evaluates all 5 real geometric alignments at a candidate lens state:
   * 1) bridge/floor rim seam, 2) platform-to-shore flush, 3) lift-to-floor align,
   * 4) live goal door threshold landing on walkable surface, 5) front/back passage clearance.
   */
  function evaluateOpticalAlignments(testState, level, activeLv, graph, playerX, playerY, playerSupportId, playerSupportLayer) {
    const stars = graph ? graph.rimConnections.filter((st) => st.exact) : [];
    const reachableIds = getReachableNodeIds(graph, playerX, playerY);

    let platformSeams = 0;
    let playerConnectedSeams = 0;
    for (const st of stars) {
      let touchesPlatform = false;
      let touchesPlayerComp = false;
      for (const n of graph.nodes) {
        if (Math.abs(n.y - st.y) <= 0.6 && st.x >= n.sx1 - 2 && st.x <= n.sx2 + 2) {
          if (reachableIds.has(n.id)) touchesPlayerComp = true;
          if (n.parts && n.parts.some((p) => p.terrain === "platform")) touchesPlatform = true;
          if (
            playerSupportId &&
            Math.abs(n.y - playerY) <= NavGraph.FLAT_TOL + 2 &&
            n.parts &&
            n.parts.some((p) => p.sourceId === playerSupportId && (!playerSupportLayer || p.layer === playerSupportLayer))
          ) {
            touchesPlayerComp = true;
          }
        }
      }
      if (touchesPlatform) platformSeams += 1;
      if (touchesPlayerComp) playerConnectedSeams += 1;
    }

    // 4) Live-imaged goal threshold cleanly landed on a real walkable surface
    // (must either be reachable from the player or land on a base surface, not merely float on its own disconnected live ledge)
    const goalLandings = [];
    if (level.goal && testState.room === (level.goal.room ?? 0) && Optics.isLiveActive(testState.lens)) {
      const ths = getVisibleGoalThresholds(testState, level, graph);
      for (const th of ths) {
        if (th.layer !== "live") continue;
        const stand = graph.nodes[th.nodeId];
        if (!stand) continue;
        const isReachable = reachableIds.has(stand.id);
        const touchesBase = !!(stand.parts && stand.parts.some((p) => p.layer === "base"));
        if (!isReachable && !touchesBase) continue;
        if (Math.abs(stand.y - (th.rawY !== undefined ? th.rawY : th.y)) <= 0.45) {
          goalLandings.push({
            x: th.x,
            y: stand.y,
            reachable: isReachable
          });
        }
      }
    }

    // 5) Front/back passage doorway clearance (only for passages within lens influence)
    const clearPassages = [];
    if (level.backRoom && Array.isArray(level.passages) && level.passages.length > 0) {
      const L = testState.lens;
      for (const d of level.passages) {
        if (Math.hypot(d.x - L.x, d.y - L.y) > L.r + 120) continue;
        const dw = inspectDoorway({ ...testState, navGraph: graph }, level, d.id);
        if (dw && dw.bothSidesClear) {
          const stand = NavGraph.findStandingNode(graph, d.x, d.y, NavGraph.FLAT_TOL);
          clearPassages.push({
            id: d.id,
            x: d.x,
            y: d.y,
            reachable: !!(stand && reachableIds.has(stand.id))
          });
        }
      }
    }

    const totalCount = stars.length + goalLandings.length + clearPassages.length;
    const playerRelevant =
      playerConnectedSeams > 0 ||
      goalLandings.some((g) => g.reachable) ||
      clearPassages.some((p) => p.reachable);

    let kind = "seam";
    if (goalLandings.length > 0) kind = "goal";
    else if (clearPassages.length > 0) kind = "passage";
    else if (platformSeams > 0) kind = "platform";

    return {
      stars,
      platformSeams,
      playerConnectedSeams,
      goalLandings,
      clearPassages,
      totalCount,
      playerRelevant,
      kind
    };
  }

  function scoreSnapCandidate(cand, currEval, Lx, Ly, snapOpts) {
    const ev = cand.eval;
    let score = 0;
    score += Math.min(3, ev.stars.length) * 14;
    score += Math.min(2, ev.platformSeams) * 18;
    score += ev.playerConnectedSeams > 0 ? 44 : 0;
    if (ev.goalLandings.length > 0) {
      score += 56 + (ev.goalLandings.some((g) => g.reachable) ? 28 : 0);
    }
    if (ev.clearPassages.length > 0) {
      const newlyCleared = ev.clearPassages.length > currEval.clearPassages.length;
      score += (newlyCleared ? 54 : 30) + (ev.clearPassages.some((p) => p.reachable) ? 22 : 0);
    }

    // Distance cost (closer wins smoothly)
    score -= cand.dist * 1.7;

    // Protect already-valid player-relevant position from unrelated pulls
    if (cand.dist <= 1e-6 && ev.playerRelevant) {
      score += 24;
    }

    // Respect player's drag direction (avoid pulling backward against motion -> zero stickiness)
    const dir = snapOpts && snapOpts.dragDir;
    if (dir && cand.dist > 0.5) {
      const dLen = Math.hypot(dir.dx, dir.dy);
      if (dLen > 0.1) {
        const dot = ((cand.x - Lx) * dir.dx + (cand.y - Ly) * dir.dy) / (cand.dist * dLen);
        if (dot > 0.2) score += dot * 12;
        else if (dot < -0.35) score -= 14 * Math.abs(dot);
      }
    }

    // Anti-oscillation hysteresis when previewing consecutive frames
    const prev = snapOpts && snapOpts.prevSnap;
    if (prev && Math.hypot(cand.x - prev.x, cand.y - prev.y) <= 0.6) {
      score += SNAP_CONFIG.hysteresisBonus;
    }
    return score;
  }

  function computeSnapCandidate(state, level, snapOpts) {
    const activeLv = roomLevel(level, state.room);
    if (!Optics.isLiveActive(state.lens) || state.player.falling) return null;

    const maxCap = SNAP_CONFIG.maxTouchWorldPx * SNAP_CONFIG.concaveBoost;
    const defaultR = SNAP_CONFIG.defaultWorldPx * getOpticalSnapScale(state.lens.m);
    const maxR = Math.max(
      SNAP_CONFIG.minWorldPx,
      Math.min(
        maxCap,
        snapOpts && Number.isFinite(snapOpts.radius) ? snapOpts.radius : defaultR
      )
    );
    const Lx = state.lens.x;
    const Ly = state.lens.y;
    const M = state.lens.m;
    const px = state.player.x;
    const py = state.player.y;
    const supId = state.player.support ? state.player.support.sourceId : null;
    const supLayer = state.player.support ? state.player.support.layer : null;

    const currEval = evaluateOpticalAlignments(state, level, activeLv, state.navGraph, px, py, supId, supLayer);
    const mount = getMountById(activeLv, state.lens.mountId);
    const candidates = [];

    if (currEval.totalCount > 0) {
      candidates.push({
        x: Lx,
        y: Ly,
        t: state.lens.t,
        dist: 0,
        stars: currEval.stars,
        goalLandings: currEval.goalLandings,
        clearPassages: currEval.clearPassages,
        kind: currEval.kind,
        eval: currEval
      });
    }

    if (mount && mount.kind === "rail") {
      const railLen = Optics.getRailLength(mount);
      const maxDt = maxR / Math.max(1, railLen);
      const testTs = new Map();
      const addT = (tVal) => {
        const k = Math.round(tVal * 100000);
        if (!testTs.has(k)) testTs.set(k, tVal);
      };

      if (Math.abs(1 - M) > 1e-5) {
        const yVals = collectLevelElevations(activeLv);
        for (const yOut of yVals) {
          for (const yBase of yVals) {
            const yInNow = Ly + M * (yBase - Ly);
            if (Math.abs(yInNow - yOut) <= Math.max(NavGraph.FLAT_TOL, maxR) + 1e-6) {
              const lyExact = (yOut - M * yBase) / (1 - M);
              const p = Optics.projectPointToRail(mount, Lx, lyExact);
              addT(p.t);
            }
          }
        }
        // Goal vertical landing onto nearby walkable surface on vertical/sloped rail
        if (level.goal && state.room === (level.goal.room ?? 0)) {
          for (const yOut of collectWalkableTops(activeLv, M)) {
            const lyExact = (yOut - M * level.goal.y) / (1 - M);
            if (Math.abs(lyExact - Ly) <= maxR + 0.5) {
              addT(Optics.projectPointToRail(mount, Lx, lyExact).t);
            }
          }
        }
      }

      if (mount.y1 === mount.y2) {
        for (const x of contactCentersX(state.lens, activeLv, Ly, maxR)) {
          addT(Optics.projectPointToRail(mount, x, Ly).t);
        }
      }

      for (const tc of testTs.values()) {
        if (Math.abs(tc - state.lens.t) > maxDt + 1e-5) continue;
        const pt = Optics.getRailPoint(mount, tc);
        const dist = Math.hypot(pt.x - Lx, pt.y - Ly);
        if (dist > maxR + 0.05 || dist < 1e-6) continue;
        const check = simulateSnapSafetyAndQuality(state, level, activeLv, pt.x, pt.y, pt.t);
        if (check.ok && check.eval.totalCount > 0) {
          candidates.push({
            x: pt.x,
            y: pt.y,
            t: pt.t,
            dist,
            stars: check.eval.stars,
            goalLandings: check.eval.goalLandings,
            clearPassages: check.eval.clearPassages,
            kind: check.eval.kind,
            eval: check.eval
          });
        }
      }
    } else {
      const dyMap = new Map([[0, 0]]);
      const addDy = (v) => {
        if (Math.abs(v) > maxR + 0.05) return;
        const k = Math.round(v * 10000);
        if (!dyMap.has(k)) dyMap.set(k, v);
      };
      const reach = state.lens.r + maxR + 24;

      if (Math.abs(1 - M) > 1e-5) {
        const nearOutYs = new Set();
        const nearBaseYs = new Set();
        const nearTreadOutYs = new Set();
        const nearTreadBaseYs = new Set();
        for (const r of activeLv.solids) {
          if (r.disabled) continue;
          const baseNearX = r.x <= Lx + reach && r.x + r.w >= Lx - reach;
          const sxA = Lx + M * (r.x - Lx);
          const sxB = Lx + M * (r.x + r.w - Lx);
          const liveNearX = Math.min(sxA, sxB) <= Lx + reach && Math.max(sxA, sxB) >= Lx - reach;
          if (baseNearX) {
            nearOutYs.add(r.y);
            nearOutYs.add(r.y + r.h);
            if (!r.nonWalkable) {
              nearTreadOutYs.add(r.y);
              if (M < 0) nearTreadOutYs.add(r.y + r.h);
            }
          }
          if (liveNearX) {
            nearBaseYs.add(r.y);
            nearBaseYs.add(r.y + r.h);
            if (!r.nonWalkable) {
              nearTreadBaseYs.add(r.y);
              if (M < 0) nearTreadBaseYs.add(r.y + r.h);
            }
          }
        }
        // 1~3) Bridge / platform / lift flush alignment
        for (const yOut of nearTreadOutYs) {
          for (const yBase of nearTreadBaseYs) {
            const lyExact = (yOut - M * yBase) / (1 - M);
            if (Math.abs(lyExact - Ly) <= maxR) addDy(lyExact - Ly);
          }
        }
        for (const yOut of nearOutYs) {
          for (const yBase of nearBaseYs) {
            const yInNow = Ly + M * (yBase - Ly);
            if (Math.abs(yInNow - yOut) <= NavGraph.FLAT_TOL + 1e-6) {
              const lyExact = (yOut - M * yBase) / (1 - M);
              if (Math.abs(lyExact - Ly) <= maxR) addDy(lyExact - Ly);
            }
          }
        }
        // 4) Goal door threshold imaged onto nearby walkable surface (e.g. 2-3 small door, 3-3 lowered big door)
        if (level.goal && state.room === (level.goal.room ?? 0)) {
          const gxIn = Lx + M * (level.goal.x - Lx);
          if (Math.abs(gxIn - Lx) <= state.lens.r + maxR) {
            for (const yOut of nearTreadOutYs) {
              const lyExact = (yOut - M * level.goal.y) / (1 - M);
              if (Math.abs(lyExact - Ly) <= maxR) addDy(lyExact - Ly);
            }
            for (const yBase of nearTreadBaseYs) {
              const yImg = Ly + M * (yBase - Ly);
              const lyExact = (yImg - M * level.goal.y) / (1 - M);
              if (Math.abs(lyExact - Ly) <= maxR) addDy(lyExact - Ly);
            }
          }
        }
        // 5) Front/back passage doorway elevation alignment (e.g. 3-2 甲门/乙门)
        if (level.backRoom && Array.isArray(level.passages)) {
          const otherLv = roomLevel(level, 1 - state.room);
          const otherTreads = collectWalkableTops(otherLv, M);
          for (const d of level.passages) {
            if (Math.hypot(d.x - Lx, d.y - Ly) > reach + 40) continue;
            for (const yBase of nearTreadBaseYs) {
              const lyExact = (d.y - M * yBase) / (1 - M);
              if (Math.abs(lyExact - Ly) <= maxR) addDy(lyExact - Ly);
            }
            for (const yBase of otherTreads) {
              const lyExact = (d.y - M * yBase) / (1 - M);
              if (Math.abs(lyExact - Ly) <= maxR) addDy(lyExact - Ly);
            }
          }
        }
      }

      const xRange = maxR;
      const rawPairs = [];
      const seenPairKeys = new Set();
      const pushPair = (x, dy, isPureY) => {
        const dx = x - Lx;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR + 0.05 || (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6)) return;
        const pairKey = Math.round(dx * 2.5) + ":" + Math.round(dy * 2.5);
        if (seenPairKeys.has(pairKey)) return;
        seenPairKeys.add(pairKey);
        rawPairs.push({ x, lyCand: Ly + dy, dist, isPureY });
      };

      for (const dy of dyMap.values()) {
        const lyCand = Ly + dy;
        const xSet = contactCentersX(state.lens, activeLv, lyCand, xRange);
        // Horizontal goal-threshold landing catch onto nearby walkable treads (2-3 small door, 3-3 big door)
        if (level.goal && state.room === (level.goal.room ?? 0) && Math.abs(1 - M) > 1e-5) {
          const gyIn = lyCand + M * (level.goal.y - lyCand);
          if (Math.abs(gyIn - lyCand) <= state.lens.r - 1) {
            const gxInNow = Lx + M * (level.goal.x - Lx);
            for (const r of activeLv.solids || []) {
              if (r.disabled || r.nonWalkable) continue;
              if (Math.abs(r.y - gyIn) > NavGraph.FLAT_TOL + 2) continue;
              if (gxInNow < r.x + NavGraph.HALF_FOOT + 4) {
                const targetGx = Math.min(r.x + r.w * 0.5, r.x + NavGraph.HALF_FOOT + 6);
                const lxGoal = (targetGx - M * level.goal.x) / (1 - M);
                if (Math.abs(lxGoal - Lx) <= xRange) xSet.add(lxGoal);
              } else if (gxInNow > r.x + r.w - NavGraph.HALF_FOOT - 4) {
                const targetGx = Math.max(r.x + r.w * 0.5, r.x + r.w - NavGraph.HALF_FOOT - 6);
                const lxGoal = (targetGx - M * level.goal.x) / (1 - M);
                if (Math.abs(lxGoal - Lx) <= xRange) xSet.add(lxGoal);
              }
            }
          }
        }
        // Add passage-clearing X candidates from the opposite room when near a passage doorway
        if (level.backRoom && Array.isArray(level.passages)) {
          const otherLv = roomLevel(level, 1 - state.room);
          for (const d of level.passages) {
            if (Math.hypot(d.x - Lx, d.y - lyCand) > state.lens.r + maxR + 24) continue;
            for (const ox of contactCentersX(state.lens, otherLv, lyCand, xRange)) xSet.add(ox);
            // Analytical X alignment so opposite-room solid edges clear body width or bring floor tread under doorway feet,
            // plus exact lens-rim enclosure of the doorway's body box (head & foot height).
            const targetXs = [
              d.x - NavGraph.HALF_FOOT - 0.6,
              d.x + NavGraph.HALF_FOOT + 0.6
            ];
            for (const yCheck of [d.y, d.y - NavGraph.CLEARANCE_H]) {
              const chord = Optics.circleChordAtY(0, lyCand, state.lens.r, yCheck);
              if (!chord) continue;
              for (const tx of targetXs) {
                for (const rim of chord) {
                  const lxRim = tx - rim;
                  if (Math.abs(lxRim - Lx) <= xRange) xSet.add(lxRim);
                }
              }
            }
            if (Math.abs(1 - M) > 1e-5) {
              for (const r of otherLv.solids || []) {
                if (r.disabled) continue;
                if (r.y > d.y + 80 || r.y + r.h < d.y - NavGraph.CLEARANCE_H - 80) continue;
                for (const edgeX of [r.x, r.x + r.w]) {
                  for (const tx of targetXs) {
                    const lxExact = (tx - M * edgeX) / (1 - M);
                    if (Math.abs(lxExact - Lx) <= xRange) xSet.add(lxExact);
                  }
                }
              }
            }
          }
        }
        for (const x of xSet) {
          pushPair(x, dy, Math.abs(x - Lx) < 1e-6);
        }
      }

      // Prioritize pure-Y alignments and closest 2D pairs so even generous snap radii stay <1.5ms/frame on dense maps
      rawPairs.sort((a, b) => {
        if (a.isPureY !== b.isPureY) return a.isPureY ? -1 : 1;
        return a.dist - b.dist;
      });
      const maxTests = Math.min(rawPairs.length, 32);
      for (let i = 0; i < maxTests; i++) {
        const pair = rawPairs[i];
        const check = simulateSnapSafetyAndQuality(state, level, activeLv, pair.x, pair.lyCand, state.lens.t);
        if (check.ok && check.eval.totalCount > 0) {
          candidates.push({
            x: pair.x,
            y: pair.lyCand,
            t: state.lens.t,
            dist: pair.dist,
            stars: check.eval.stars,
            goalLandings: check.eval.goalLandings,
            clearPassages: check.eval.clearPassages,
            kind: check.eval.kind,
            eval: check.eval
          });
        }
      }
    }

    if (candidates.length === 0) return null;

    // Filter out disruptive distant unrelated pulls:
    // 1) While riding a carried platform, only snap to alignments involving the player, a goal door, or a passage.
    // 2) Unrelated non-player seams (distant bridges) only snap within a tighter radius so they never yank far away.
    const playerCarried = !!(state.player.support && state.player.support.carriedByLive);
    const unrelatedCap = Math.min(maxR, 20);
    const intentCandidates = candidates.filter((c) => {
      if (c.dist <= 1e-6) return true;
      const ev = c.eval;
      const highIntent =
        ev.playerRelevant || ev.goalLandings.length > 0 || ev.clearPassages.length > 0;
      if (playerCarried) return highIntent;
      return highIntent || c.dist <= unrelatedCap;
    });
    if (intentCandidates.length === 0) return null;

    // Never yank an already-valid player-relevant position to a distant unrelated seam
    const currentCand = intentCandidates.find((c) => c.dist <= 1e-6);
    const filtered =
      currentCand && currentCand.eval.playerRelevant
        ? intentCandidates.filter(
            (c) =>
              c.dist <= 1e-6 ||
              c.eval.goalLandings.length > currentCand.eval.goalLandings.length ||
              c.eval.clearPassages.length > currentCand.eval.clearPassages.length ||
              (currentCand.eval.playerConnectedSeams === 0 && c.eval.playerConnectedSeams > 0)
          )
        : intentCandidates;

    for (const c of filtered) {
      c.score = scoreSnapCandidate(c, currEval, Lx, Ly, snapOpts);
    }
    filtered.sort((a, b) => {
      if (Math.abs(b.score - a.score) > 1e-4) return b.score - a.score;
      return a.dist - b.dist;
    });

    const best = filtered[0];
    // On small screens a horizontal drag can otherwise jump a whole floor
    // upward and close the very opening that is about to pass underfoot.
    const dir = snapOpts && snapOpts.dragDir;
    if (state.lens.dragging && mount?.kind === "free" && !playerCarried &&
        dir && Math.abs(dir.dx) > 2 * Math.abs(dir.dy) &&
        Math.abs(best.y - Ly) > NavGraph.FLAT_TOL &&
        NavGraph.canDropAtRim(state.navGraph, state, activeLv, -Math.sign(dir.dx))) {
      return null;
    }
    return {
      x: best.x,
      y: best.y,
      t: best.t,
      dist: best.dist,
      kind: best.kind,
      stars: best.stars,
      goalLandings: best.goalLandings,
      clearPassages: best.clearPassages
    };
  }

  function contactCentersX(lens, level, ly, maxDx = NavGraph.FLAT_TOL) {
    const xs = new Set([lens.x]);
    const reach = lens.r + maxDx + 24;
    const baseNearRects = [];
    const liveNearRects = [];
    for (const rect of level.solids) {
      if (rect.disabled || rect.nonWalkable) continue;
      const top = lens.m > 0 ? rect.y : rect.y + rect.h;
      const baseNear = rect.x <= lens.x + reach && rect.x + rect.w >= lens.x - reach;
      const sxA = lens.x + lens.m * (rect.x - lens.x);
      const sxB = lens.x + lens.m * (rect.x + rect.w - lens.x);
      const liveNear = Math.min(sxA, sxB) <= lens.x + reach && Math.max(sxA, sxB) >= lens.x - reach;
      if (!baseNear && !liveNear) continue;
      if (baseNear) baseNearRects.push(rect);
      if (liveNear) liveNearRects.push({ rect, topY: ly + lens.m * (top - ly) });
      for (const [y, scale, active] of [
        [rect.y, 1, baseNear],
        [ly + lens.m * (top - ly), lens.m, liveNear]
      ]) {
        if (!active) continue;
        const chord = Optics.circleChordAtY(0, ly, lens.r, y);
        if (!chord) continue;
        for (const edge of [rect.x, rect.x + rect.w]) {
          for (const rim of chord) {
            const x = edge - rim / scale;
            if (Math.abs(x - lens.x) <= maxDx + 1e-6) xs.add(x);
          }
        }
      }
    }
    // Also align live-imaged solid edges flush against co-elevation base shore edges inside the lens
    if (Math.abs(1 - lens.m) > 1e-5) {
      for (const lvItem of liveNearRects) {
        const a = lvItem.rect;
        for (const b of baseNearRects) {
          if (a.id === b.id) continue;
          if (Math.abs(lvItem.topY - b.y) > NavGraph.FLAT_TOL + 4) continue;
          for (const aEdge of [a.x, a.x + a.w]) {
            for (const bEdge of [b.x, b.x + b.w]) {
              const lxExact = (bEdge - lens.m * aEdge) / (1 - lens.m);
              if (Math.abs(lxExact - lens.x) <= maxDx + 1e-6) xs.add(lxExact);
            }
          }
        }
      }
    }
    return xs;
  }

  const FREE_ALIGN_Y = 26;

  function collectLevelElevations(level) {
    const s = new Set();
    for (const r of level.solids) {
      s.add(r.y);
      s.add(r.y + r.h);
    }
    return Array.from(s);
  }

  function collectWalkableTops(level, m = 2) {
    const s = new Set();
    for (const r of level.solids) {
      if (r.disabled || r.nonWalkable) continue;
      s.add(r.y);
      if (m < 0) s.add(r.y + r.h);
    }
    return Array.from(s);
  }

  /**
   * Computes a safe vertical alignment candidate (within ±maxDy, default ±10px)
   * for free lens placement based on nearby real walkable surfaces, goal thresholds,
   * and front/back passage heights. Only accepts candidates that pass full standing
   * and clearance checks. Never relaxes collision or hardcodes coordinates.
   */
  function resolveFreePlacement(state, level, targetX, targetY, maxDy = FREE_ALIGN_Y, candidateM, extraOpts) {
    const activeLv = roomLevel(level, state.room);
    const worldW = Optics.getWorldWidth(activeLv);
    const cx = Math.max(20, Math.min(worldW - 20, targetX));
    const cy = Math.max(20, Math.min(Optics.LOGIC_H - 20, targetY));
    const M = candidateM !== undefined ? candidateM : state.lens.m;
    const maxDx = extraOpts && Number.isFinite(extraOpts.maxDx) ? extraOpts.maxDx : 0;
    const allowSafeNudge = !!(extraOpts && extraOpts.allowSafeNudge);
    const rawFallback = { x: cx, y: cy, aligned: false, dy: 0, dx: 0, seams: 0, kind: null };
    if (!Number.isFinite(M) || Math.abs(1 - M) <= 1e-5) return rawFallback;

    const treadYs = collectWalkableTops(activeLv, M);
    const candMap = new Map([[Math.round(cy * 10000), cy]]);
    const addLy = (lyExact) => {
      if (lyExact < 20 || lyExact > Optics.LOGIC_H - 20) return;
      if (Math.abs(lyExact - cy) > maxDy + 1e-6) return;
      const k = Math.round(lyExact * 10000);
      if (!candMap.has(k)) candMap.set(k, lyExact);
    };

    for (const yOut of treadYs) {
      for (const yBase of treadYs) {
        const yInNow = cy + M * (yBase - cy);
        if (Math.abs(yInNow - yOut) > maxDy * Math.max(1, Math.abs(1 - M)) + 1e-6) continue;
        addLy((yOut - M * yBase) / (1 - M));
      }
    }
    // Goal threshold vertical alignment (e.g., 2-3 small door onto floating stone, 3-3 lowered big door)
    if (level.goal && state.room === (level.goal.room ?? 0)) {
      const gxIn = cx + M * (level.goal.x - cx);
      if (Math.abs(gxIn - cx) <= (state.lens.r || 200) + maxDx) {
        for (const yOut of treadYs) {
          addLy((yOut - M * level.goal.y) / (1 - M));
        }
      }
    }
    // Front/back passage elevation alignment (e.g., 3-2 甲门/乙门)
    if (level.backRoom && Array.isArray(level.passages)) {
      const otherTreads = collectWalkableTops(roomLevel(level, 1 - state.room), M);
      for (const d of level.passages) {
        if (Math.hypot(d.x - cx, d.y - cy) > (state.lens.r || 200) + 60 + maxDx) continue;
        for (const yBase of treadYs) addLy((d.y - M * yBase) / (1 - M));
        for (const yBase of otherTreads) addLy((d.y - M * yBase) / (1 - M));
      }
    }

    const supId = state.player.support ? state.player.support.sourceId : null;
    const rawPairs = [];
    const seenKeys = new Set();
    for (const ly of candMap.values()) {
      const xs = maxDx > 0
        ? contactCentersX({ ...state.lens, x: cx, y: ly, m: M }, activeLv, ly, maxDx)
        : new Set([cx]);
      for (const lx of xs) {
        if (lx < 20 || lx > worldW - 20) continue;
        const dist = Math.hypot(lx - cx, ly - cy);
        const key = Math.round(lx * 2.5) + ":" + Math.round(ly * 2.5);
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        rawPairs.push({ x: lx, y: ly, dist });
      }
    }
    rawPairs.sort((a, b) => a.dist - b.dist);

    let best = null;
    const limit = Math.min(rawPairs.length, 32);
    for (let i = 0; i < limit; i++) {
      const pair = rawPairs[i];
      const testLens = { ...state.lens, inRack: false, m: M, x: pair.x, y: pair.y, t: 0, dragging: false };
      const testState = { room: state.room, lens: testLens, stamp: state.stamp, player: state.player };
      const testGraph = NavGraph.buildNavGraph(testState, activeLv);
      const stand = NavGraph.findStandingNode(testGraph, state.player.x, state.player.y, NavGraph.FLAT_TOL);
      if (!stand || Math.abs(stand.y - state.player.y) > 0.5) continue;
      if (!NavGraph.bodyBoxClearAt(state.player.x, stand.y, testState, activeLv)) continue;

      const ev = evaluateOpticalAlignments(testState, level, activeLv, testGraph, state.player.x, stand.y, supId);
      if (ev.totalCount === 0) continue;

      const absDist = pair.dist;
      const rank =
        (ev.goalLandings.length > 0 ? 60 : 0) +
        (ev.clearPassages.length > 0 ? 55 : 0) +
        (ev.playerConnectedSeams > 0 ? 35 : 0) +
        Math.min(3, ev.stars.length) * 14 -
        absDist * 1.4;

      if (!best || rank > best.rank + 1e-4 || (Math.abs(rank - best.rank) <= 1e-4 && absDist < best.absDist - 1e-4)) {
        best = {
          x: pair.x,
          y: pair.y,
          aligned: absDist > 1e-4,
          dx: pair.x - cx,
          dy: pair.y - cy,
          absDist,
          seams: ev.stars.length,
          kind: ev.kind,
          rank
        };
      }
    }

    if (best) {
      return {
        x: best.x,
        y: best.y,
        aligned: best.aligned,
        dx: best.dx,
        dy: best.dy,
        seams: best.seams,
        kind: best.kind
      };
    }

    // Forgiving safe-nudge when UI placement barely grazes the player's body/head by a few pixels
    if (allowSafeNudge) {
      const checkSafe = (nx, ny) => {
        if (nx < 20 || nx > worldW - 20 || ny < 20 || ny > Optics.LOGIC_H - 20) return false;
        const tl = { ...state.lens, inRack: false, m: M, x: nx, y: ny, t: 0, dragging: false };
        const ts = { room: state.room, lens: tl, stamp: state.stamp, player: state.player };
        const tg = NavGraph.buildNavGraph(ts, activeLv);
        const st = NavGraph.findStandingNode(tg, state.player.x, state.player.y, NavGraph.FLAT_TOL);
        return !!(st && NavGraph.bodyBoxClearAt(state.player.x, st.y, ts, activeLv));
      };
      if (!checkSafe(cx, cy)) {
        const rings = [14, 24];
        const dirs = [
          [1, 0], [-1, 0], [0, -1], [0, 1],
          [0.707, -0.707], [-0.707, -0.707], [0.707, 0.707], [-0.707, 0.707]
        ];
        for (const r of rings) {
          for (const [ux, uy] of dirs) {
            const nx = Math.max(20, Math.min(worldW - 20, cx + ux * r));
            const ny = Math.max(20, Math.min(Optics.LOGIC_H - 20, cy + uy * r));
            if (checkSafe(nx, ny)) {
              return { x: nx, y: ny, aligned: true, dx: nx - cx, dy: ny - cy, seams: 0, kind: "safe_nudge" };
            }
          }
        }
      }
    }

    return rawFallback;
  }

  // Snapping only helps align geometry; it must never clip walls, trigger falls, or change rooms!
  function simulateSnapSafetyAndQuality(state, level, activeLv, tx, ty, tt) {
    const targetLens = { ...state.lens, x: tx, y: ty, t: tt };
    const targetState = { room: state.room, lens: targetLens, stamp: state.stamp, player: state.player };
    const targetGraph = NavGraph.buildNavGraph(targetState, activeLv);
    const supId = state.player.support ? state.player.support.sourceId : null;
    const supLayer = state.player.support ? state.player.support.layer : null;
    let evalPx = state.player.x;
    let evalPy = state.player.y;
    if (state.player.support && state.player.support.carriedByLive) {
      const qx = state.dragCarry
        ? state.dragCarry.qx
        : state.lens.x + (state.player.x - state.lens.x) / state.lens.m;
      const qy = state.dragCarry
        ? state.dragCarry.qy
        : state.lens.y + (state.player.y - state.lens.y) / state.lens.m;
      const carried = Optics.liveAnchorToScreen(qx, qy, targetLens);
      evalPx = carried.x;
      evalPy = carried.y;
    }
    const ev = evaluateOpticalAlignments(targetState, level, activeLv, targetGraph, evalPx, evalPy, supId, supLayer);
    if (ev.totalCount === 0) return { ok: false, eval: ev };

    const clone = {
      won: state.won,
      room: state.room,
      player: {
        ...state.player,
        lastSafeStand: { ...state.player.lastSafeStand },
        support: cloneSupport(state.player.support)
      },
      lens: { ...state.lens },
      stamp: { ...state.stamp },
      feedback: {},
      dragCarry: cloneCarry(state.dragCarry),
      navGraph: null
    };
    // Preview safety sweep uses 1.5px steps (actual commit in endLensDrag/updateLensDrag always runs full 0.5px sweep)
    const steps = Math.max(1, Math.ceil(Math.hypot(tx - clone.lens.x, ty - clone.lens.y) / 1.5));
    const sx = clone.lens.x;
    const sy = clone.lens.y;
    const st = clone.lens.t;
    let cachedG0 = null;

    for (let i = 1; i <= steps; i++) {
      const r = i / steps;
      const res = tryMicroStepLens(
        clone,
        activeLv,
        sx + (tx - sx) * r,
        sy + (ty - sy) * r,
        st + (tt - st) * r,
        false,
        cachedG0
      );
      if (!res.ok) return { ok: false, eval: ev };
      cachedG0 = res.nextGraph || null;
    }
    return { ok: true, eval: ev };
  }

  // ---------------- Discrete Rack & Socket Operations (With Support-Loss Drop!) ----------------
  function applyDiscreteLensChange(state, level, nextLensProps) {
    const activeLv = roomLevel(level, state.room);
    if (state.player.walking) {
      stopWalkingAtSafeStand(state, activeLv);
    }

    const preSnap = makeSnapshot(state);
    const testLens = { ...state.lens, ...nextLensProps, dragging: false };
    const testState = {
      lens: testLens,
      stamp: state.stamp
    };
    const testGraph = NavGraph.buildNavGraph(testState, activeLv);
    const safeNode = NavGraph.findStandingNode(testGraph, state.player.x, state.player.y, NavGraph.FLAT_TOL);

    if (safeNode) {
      pushSnapshotToHistory(state, preSnap);
      Object.assign(state.lens, testLens);
      state.player.y = safeNode.y;
      state.player.lastSafeStand = { x: state.player.x, y: state.player.y };
      state.navGraph = testGraph;
      refreshSupportState(state);
      state.feedback.conflict = null;
      state.feedback.blockedMarker = null;
      state.feedback.dropFailCue = null;
      state.feedback.snapPreview = computeSnapCandidate(state, level);
      checkVictory(state, level);
      return { ok: true, startedFall: false };
    }

    // Check if floor still exists under feet -> head/body crushed by solid (e.g. dwarf doorway!)
    const rawTread = NavGraph.hasRawFootTreadAt(testGraph, state.player.x, state.player.y, NavGraph.FLAT_TOL);
    const testY = rawTread ? rawTread.y : state.player.y;
    const bodyClear = NavGraph.bodyBoxClearAt(state.player.x, testY, testState, activeLv);
    if (rawTread || !bodyClear) {
      const hit = diagnoseHeadOrBodyBlock(state.player.x, testY, testState, activeLv);
      state.feedback.conflict = {
        kind: "low_ceiling",
        reason: nextLensProps.inRack
          ? "无法收镜：撤去透镜后梁底或墙体会压住学徒"
          : "无法在此处装镜：成像后的实体会压住学徒",
        rimPoint: hit,
        highlightPlayer: true
      };
      return { ok: false, reason: state.feedback.conflict.reason };
    }

    // Support disappeared without body crush -> attempt vertical drop (e.g. 撤桥下落)!
    Object.assign(state.lens, testLens);
    const fallRes = handleSupportLoss(state, level, activeLv, preSnap, state.player.x, state.player.y);
    return fallRes;
  }

  function rackLens(state, level) {
    if (isLensLocked(state)) return { ok: false, locked: true, reason: "下落途中不可收镜" };
    if (state.lens.inRack || state.won) return { ok: false, reason: "透镜已在镜架上" };
    if (state.lens.dragging) return { ok: false, reason: "请先结束拖动" };

    return applyDiscreteLensChange(state, level, { inRack: true, mountId: null });
  }

  function mountLens(state, level, mountId, customX, customY, candidateM) {
    if (isLensLocked(state)) return { ok: false, locked: true, reason: "下落途中不可换架" };
    if (!state.lens.inRack || state.won) {
      return { ok: false, reason: "请先点【回架】收起当前活镜，再装入目标位置" };
    }

    const activeLv = roomLevel(level, state.room);
    let nextM = state.lens.m;
    if (candidateM !== undefined) {
      const allowed = getLensOptions(activeLv);
      if (!allowed.includes(candidateM)) {
        return { ok: false, reason: "该关卡不支持此倍率透镜" };
      }
      nextM = candidateM;
    }
    const mount = getMountById(activeLv, mountId);
    let mx = customX !== undefined ? customX : state.lens.x;
    let my = customY !== undefined ? customY : state.lens.y;
    let mt = 0;

    if (mount && mount.kind === "rail") {
      mt = mount.defaultT !== undefined ? mount.defaultT : 0;
      const pt = Optics.getRailPoint(mount, mt);
      mx = pt.x;
      my = pt.y;
    } else if (mount && mount.kind === "free") {
      if (customX === undefined) mx = mount.defaultX !== undefined ? mount.defaultX : Optics.getWorldWidth(activeLv) * 0.5;
      if (customY === undefined) my = mount.defaultY !== undefined ? mount.defaultY : 200;
    }

    return applyDiscreteLensChange(state, level, {
      inRack: false,
      mountId,
      x: mx,
      y: my,
      t: mt,
      m: nextM
    });
  }

  // ---------------- 60Hz Simulation Step ----------------
  function step(state, level, dt = 1 / 60) {
    state.tick++;

    if (state.feedback.clickRipple) {
      state.feedback.clickRipple.age += dt;
      if (state.feedback.clickRipple.age > 0.75) state.feedback.clickRipple = null;
    }
    if (state.feedback.dropCue) {
      state.feedback.dropCue.age += dt;
      if (state.feedback.dropCue.age > 0.85) state.feedback.dropCue = null;
    }
    if (state.feedback.snapPulse) {
      state.feedback.snapPulse.age += dt;
      if (state.feedback.snapPulse.age > (state.feedback.snapPulse.duration || 0.28)) {
        state.feedback.snapPulse = null;
      }
    }
    if (state.feedback.repeatCue) {
      state.feedback.repeatCue.age += dt;
      if (state.feedback.repeatCue.age > (state.feedback.repeatCue.duration || 1.85)) {
        state.feedback.repeatCue = null;
      }
    }
    if (state.player.landedTimer > 0) {
      state.player.landedTimer = Math.max(0, state.player.landedTimer - dt);
    }

    if (!state.player.walking || state.player.waypoints.length === 0) {
      state.player.walking = false;
      state.player.falling = false;
      return;
    }

    let remTime = dt;
    while (remTime > 1e-6 && state.player.waypoints.length > 0) {
      const wp = state.player.waypoints[0];
      const isFallPhase = wp.kind === "stepOut" || wp.kind === "fall";
      state.player.falling = isFallPhase;

      const speed = wp.kind === "fall" ? FALL_SPEED : WALK_SPEED;
      const dx = wp.x - state.player.x;
      const dy = wp.y - state.player.y;
      const dist = Math.hypot(dx, dy);
      const maxMove = speed * remTime;

      if (wp.kind !== "fall" && Math.abs(dx) > 0.2) {
        state.player.facing = dx > 0 ? 1 : -1;
      }

      if (dist <= maxMove + 1e-6) {
        state.player.x = wp.x;
        state.player.y = wp.y;
        remTime -= dist / speed;
        const finishedKind = wp.kind;
        state.player.waypoints.shift();

        if (finishedKind === "fall") {
          state.player.falling = false;
          state.player.landedTimer = 0.22;
          state.player.lastSafeStand = { x: state.player.x, y: state.player.y };
          refreshSupportState(state);
          state.feedback.snapPreview = computeSnapCandidate(state, level);
        } else if (
          finishedKind !== "stepOut" &&
          NavGraph.findStandingNode(state.navGraph, state.player.x, state.player.y, 3.0)
        ) {
          state.player.lastSafeStand = { x: state.player.x, y: state.player.y };
        }
      } else {
        const r = maxMove / dist;
        state.player.x += dx * r;
        state.player.y += dy * r;
        if (wp.kind === "walk" && NavGraph.findStandingNode(state.navGraph, state.player.x, state.player.y, 3.0)) {
          state.player.lastSafeStand = { x: state.player.x, y: state.player.y };
        }
        remTime = 0;
      }
    }

    // Update falling lock if next queued waypoint immediately begins stepOut/fall
    if (state.player.waypoints.length > 0) {
      const nextKind = state.player.waypoints[0].kind;
      state.player.falling = nextKind === "stepOut" || nextKind === "fall";
    } else {
      state.player.walking = false;
      state.player.falling = false;
      state.player.lastSafeStand = { x: state.player.x, y: state.player.y };
      refreshSupportState(state);
      state.feedback.snapPreview = computeSnapCandidate(state, level);
      checkVictory(state, level);
    }
  }

  // ---------------- Visible Goal Threshold & Victory Check ----------------
  /**
   * Returns all valid, visible, unobstructed goal door thresholds in the specified room:
   * - Original door threshold (when outside active live lens)
   * - Imaged door threshold inside active live lens (when threshold itself lies inside circle!)
   * Rejects doors where only the top arch is visible or where a solid occludes the threshold.
   */
  function getVisibleGoalThresholds(state, level, graphOverride) {
    const goalRoom = level.goal.room ?? 0;
    if (state.room !== goalRoom) return [];

    const activeLv = roomLevel(level, goalRoom);
    const g = graphOverride || state.navGraph || NavGraph.buildNavGraph(state, activeLv);
    const gx = level.goal.x;
    const gy = level.goal.y;
    const candidates = [];

    // 1. Base 1x goal threshold (visible only when threshold is NOT covered by active live lens)
    if (!isPointInsideLive(gx, gy - 0.5, state.lens)) {
      candidates.push({ x: gx, y: gy, scale: 1.0, layer: "base" });
    }

    // 2. Live-lens imaged goal threshold (both convex and concave!)
    if (Optics.isLiveActive(state.lens)) {
      const L = state.lens;
      const sx = L.x + L.m * (gx - L.x);
      const sy = L.y + L.m * (gy - L.y);
      // Threshold center must actually lie inside the lens circle (not clipped off leaving only door top!)
      if (Math.hypot(sx - L.x, sy - L.y) <= L.r - 1.0) {
        candidates.push({ x: sx, y: sy, scale: Math.abs(L.m), layer: "live" });
      }
    }

    const valid = [];
    const worldW = Optics.getWorldWidth(activeLv);
    for (const c of candidates) {
      if (c.x < 0 || c.x > worldW || c.y < 0 || c.y > Optics.LOGIC_H) continue;

      // Threshold must NOT be buried/occluded by solids just above threshold line!
      const halfSpan = Math.min(10, 12 * c.scale);
      const hCheck = Math.max(4, 14 * Math.min(1, c.scale));
      let occluded = false;
      for (const ox of [-halfSpan * 0.5, 0, halfSpan * 0.5]) {
        if (Optics.isVerticalColumnBlocked(c.x + ox, c.y - hCheck, c.y - 0.2, state, activeLv)) {
          occluded = true;
          break;
        }
      }
      if (occluded) continue;

      // There must be a walkable standing node at threshold elevation (within FLAT_TOL) containing threshold
      const floorNode = g.nodes.find(
        (n) => Math.abs(n.y - c.y) <= NavGraph.FLAT_TOL + 0.5 && c.x >= n.sx1 + 1.0 && c.x <= n.sx2 - 1.0
      );
      if (!floorNode) continue;

      valid.push({
        x: c.x,
        y: floorNode.y,
        rawY: c.y,
        scale: c.scale,
        layer: c.layer,
        nodeId: floorNode.id,
        tolX: Math.min(28, Math.max(16, 20 * c.scale))
      });
    }
    return valid;
  }

  /**
   * Side-effect-free hit-test for clicking anywhere on a currently visible, valid goal door
   * (original 1x, 0.5x concave image, or 2x convex image) using the real wireframe silhouette
   * (width 32*s, rect height 36*s, top arch radius 16*s) and circular lens clipping.
   * Returns the matching valid threshold so UI routing still uses normal clickSurface pathfinding.
   */
  function findVisibleGoalHit(state, level, px, py, pad = 2, graphOverride) {
    if (!state || !level) return null;
    const thresholds = getVisibleGoalThresholds(state, level, graphOverride);
    if (!thresholds.length) return null;
    const activeLv = roomLevel(level, state.room);
    const liveOn = Optics.isLiveActive(state.lens);
    let best = null;
    let bestScore = Infinity;

    for (const th of thresholds) {
      if (liveOn) {
        const dLens = Math.hypot(px - state.lens.x, py - state.lens.y);
        if (th.layer === "live" && dLens > state.lens.r) continue;
        if (th.layer === "base" && dLens <= state.lens.r) continue;
      }
      const gx = th.x;
      const gy = th.rawY !== undefined ? th.rawY : th.y;
      const s = th.scale;
      const halfW = 16 * s + pad;
      const rectTop = gy - 36 * s;
      const bottomSlack = Math.min(10, 4 * s + pad);
      const inRect = Math.abs(px - gx) <= halfW && py >= rectTop && py <= gy + bottomSlack;
      const inArch = py <= rectTop && Math.hypot(px - gx, py - rectTop) <= halfW;
      if (!inRect && !inArch) continue;

      // Reject clicks directly on an opaque solid covering the upper door silhouette
      if (py < gy - 1.5 && Optics.isVerticalColumnBlocked(px, py - 0.5, py + 0.5, state, activeLv)) {
        continue;
      }

      const score = Math.hypot(px - gx, py - (gy - 20 * s));
      if (score < bestScore) {
        bestScore = score;
        best = th;
      }
    }
    return best;
  }

  function matchVictoryThreshold(state, level) {
    if (!state || !level || !state.navGraph) return null;
    if (state.room !== (level.goal.room ?? 0) || state.player.falling) return null;
    const activeLv = roomLevel(level, state.room);
    const stand = NavGraph.findStandingNode(state.navGraph, state.player.x, state.player.y, 2.5);
    if (!stand) return null;
    if (!NavGraph.bodyBoxClearAt(state.player.x, state.player.y, state, activeLv)) return null;

    const thresholds = getVisibleGoalThresholds(state, level, state.navGraph);
    for (const th of thresholds) {
      if (th.nodeId === stand.id && Math.abs(state.player.x - th.x) <= th.tolX) {
        return th;
      }
    }
    return null;
  }

  function checkVictory(state, level) {
    if (
      state.won ||
      state.player.walking ||
      state.player.falling ||
      state.lens.dragging ||
      state.room !== (level.goal.room ?? 0)
    ) {
      return false;
    }

    const matched = matchVictoryThreshold(state, level);
    if (matched) {
      state.won = true;
      return true;
    }
    return false;
  }

  return {
    WALK_SPEED,
    FALL_SPEED,
    SNAP_CONFIG,
    computeSnapRadius,
    computeLiveMagnetRadius,
    getMountById,
    getLensOptions,
    roomLevel,
    inspectDoorway,
    inspectPassage,
    findPassage,
    usePassage,
    createLevelState,
    makeSnapshot,
    restoreSnapshot,
    undo,
    restart,
    rebuildDerived,
    refreshSupportState,
    isLensLocked,
    clickSurface,
    beginLensDrag,
    cancelLensDrag,
    updateLensDrag,
    endLensDrag,
    computeSnapCandidate,
    resolveFreePlacement,
    rackLens,
    mountLens,
    step,
    getReachableNodeIds,
    getVisibleGoalThresholds,
    findVisibleGoalHit,
    matchVictoryThreshold,
    checkVictory
  };
});
