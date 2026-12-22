// Pure Deterministic World State, Swept Safety, Two-Step Rack/Socket & Undo History (Zero DOM/Canvas)
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./optics.js"), require("./nav-graph.js"));
  } else {
    root.OA = root.OA || {};
    root.OA.WorldState = factory(root.OA.Optics, root.OA.NavGraph);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Optics, NavGraph) {
  "use strict";

  const WALK_SPEED = 210; // px/s

  function cloneData(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function getMountById(level, mountId) {
    if (!level.mounts) return null;
    return level.mounts.find((m) => m.id === mountId) || null;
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
        waypoints: [],
        lastSafeStand: { x: level.start.x, y: level.start.y },
        anchor: null, // { qx, qy, layer } when actively boarded inside live lens
        passiveInsideLive: false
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
        blockedMarker: null, // { x, y, kind, reason } from unreachable walk target
        conflict: null, // { reason, rimPoint, highlightPlayer } from blocked drag/discrete op
        snapPreview: null, // { x, y, t, dist, stars }
        clickRipple: null // { x, y, reachable, age }
      },
      history: [],
      dragPreSnapshot: null,
      passiveStandY: null,
      navGraph: null
    };

    // Sync initial rail coordinates if mounted on rail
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
    refreshPassiveFlag(state);
    return state;
  }

  function makeSnapshot(state) {
    return {
      won: state.won,
      room: state.room,
      player: cloneData(state.player),
      lens: cloneData(state.lens),
      stamp: cloneData(state.stamp)
    };
  }

  function restoreSnapshot(state, snap, level, resume = false) {
    state.dragPreSnapshot = null;
    state.passiveStandY = null;
    state.feedback.clickRipple = null;
    state.won = snap.won;
    state.room = snap.room ?? 0;
    state.player = cloneData(snap.player);
    if (!resume) {
      state.player.walking = false;
      state.player.waypoints = [];
    }
    state.lens = cloneData(snap.lens);
    state.lens.dragging = false;
    state.stamp = cloneData(snap.stamp);
    state.feedback.conflict = null;
    state.feedback.blockedMarker = null;
    state.feedback.snapPreview = null;
    rebuildDerived(state, level);
    refreshPassiveFlag(state);
  }

  function pushHistory(state) {
    state.history.push(makeSnapshot(state));
    if (state.history.length > 80) state.history.shift();
  }

  function cancelLensDrag(state, level) {
    if (!state.dragPreSnapshot) return { ok: false };
    restoreSnapshot(state, state.dragPreSnapshot, level, true);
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

  // Both planes share the same lens, mounts and passage positions. Only
  // the active plane contributes solids to optics, walking and drag safety.
  function roomLevel(level, room = 0) {
    const back = level.backRoom;
    if (room !== 1 || !back || level.solids === back.solids) return level;
    return { ...level, solids: back.solids, markers: back.markers || [] };
  }

  function rebuildDerived(state, level) {
    state.navGraph = NavGraph.buildNavGraph(state, roomLevel(level, state.room));
  }

  function findPassage(state, level, passageId) {
    const p = state.player;
    if (!level.backRoom || !level.passages?.length || state.won || p.walking || state.lens.dragging) return null;
    const floor = NavGraph.findStandingNode(state.navGraph, p.x, p.y, 1e-5);
    if (!floor) return null;
    let nearest = null;
    for (const door of level.passages) {
      if (passageId != null && passageId !== door.id) continue;
      if (Math.abs(door.x - p.x) > 16 || Math.abs(door.y - p.y) > NavGraph.FLAT_TOL) continue;
      // Never pull a nearby player across a hole to reach the doorway.
      if (NavGraph.findStandingNode(state.navGraph, door.x, door.y, NavGraph.FLAT_TOL) !== floor) continue;
      if (!nearest || Math.abs(door.x - p.x) < Math.abs(nearest.x - p.x)) nearest = door;
    }
    return nearest;
  }

  function usePassage(state, level, passageId) {
    const door = findPassage(state, level, passageId);
    if (!door) return { ok: false, reason: "请先在换层门口站稳" };
    const room = 1 - state.room;
    const target = roomLevel(level, room);
    const graph = NavGraph.buildNavGraph(state, target);
    const floor = NavGraph.findStandingNode(graph, door.x, door.y, NavGraph.FLAT_TOL);
    if (!floor || !NavGraph.bodyBoxClearAt(door.x, floor.y, state, target)) {
      const reason = "另一层门口无法站稳，请检查落脚处和头顶空间";
      state.feedback.conflict = { reason, highlightPlayer: true };
      return { ok: false, reason };
    }

    pushHistory(state);
    state.room = room;
    state.navGraph = graph;
    const p = state.player;
    p.x = door.x;
    p.y = floor.y;
    p.anchor = null;
    p.lastSafeStand = { x: p.x, y: p.y };
    refreshPassiveFlag(state);
    state.feedback.conflict = null;
    state.feedback.blockedMarker = null;
    state.feedback.snapPreview = null;
    state.feedback.clickRipple = { x: p.x, y: p.y, reachable: true, age: 0 };
    checkVictory(state, level);
    return { ok: true, room, passageId: door.id };
  }

  function isPointInsideLive(x, y, lens) {
    if (!Optics.isLiveActive(lens)) return false;
    const dx = x - lens.x;
    const dy = y - lens.y;
    return dx * dx + dy * dy <= lens.r * lens.r + 1e-6;
  }

  function refreshPassiveFlag(state) {
    const inside = isPointInsideLive(state.player.x, state.player.y - 0.5, state.lens);
    state.player.passiveInsideLive = inside && !state.player.anchor;
  }

  /**
   * Bind active anchor when player intentionally finishes walking inside live lens
   * or clicks on the apprentice's feet while standing inside live lens.
   */
  function bindActiveAnchorIfInsideLive(state) {
    if (!Optics.isLiveActive(state.lens)) {
      state.player.anchor = null;
      state.player.passiveInsideLive = false;
      return false;
    }
    if (isPointInsideLive(state.player.x, state.player.y - 0.5, state.lens)) {
      const mapped = Optics.screenToBase(state.player.x, state.player.y - 0.2, state.lens, state.stamp);
      // Anchor q is post-stamp coordinate, using exact foot elevation
      const qx = state.lens.x + (state.player.x - state.lens.x) / state.lens.m;
      const qy = state.lens.y + (state.player.y - state.lens.y) / state.lens.m;
      state.player.anchor = { qx, qy, layer: mapped.layer };
      state.player.passiveInsideLive = false;
      return true;
    }
    state.player.anchor = null;
    state.player.passiveInsideLive = false;
    return false;
  }

  function isPlayerSafeAt(px, py, state, level, graphOverride) {
    const g = graphOverride || NavGraph.buildNavGraph(state, level);
    const node = NavGraph.findStandingNode(g, px, py, 2.5);
    return node !== null;
  }

  // ---------------- Click-to-Walk & Active Foot-Click Boarding ----------------
  function clickSurface(state, level, tx, ty) {
    level = roomLevel(level, state.room);
    if (state.won) return { ok: false, reason: "已通关" };
    state.feedback.conflict = null;
    state.feedback.blockedMarker = null;

    // Clicking directly on stationary apprentice inside live lens -> Active Boarding in place!
    if (
      !state.player.walking &&
      !state.player.anchor &&
      isPointInsideLive(state.player.x, state.player.y - 0.5, state.lens) &&
      Math.abs(tx - state.player.x) <= 18 &&
      ty >= state.player.y - 48 &&
      ty <= state.player.y + 12
    ) {
      pushHistory(state);
      bindActiveAnchorIfInsideLive(state);
      state.feedback.clickRipple = { x: state.player.x, y: state.player.y, reachable: true, age: 0 };
      return { ok: true, boardedInPlace: true };
    }

    rebuildDerived(state, level);
    const plan = NavGraph.planWalkPath(
      state.navGraph,
      state,
      level,
      state.player.x,
      state.player.y,
      tx,
      ty
    );

    if (!plan.ok) {
      state.feedback.conflict = { reason: plan.blockedReason, highlightPlayer: true };
      return { ok: false, reason: plan.blockedReason };
    }

    pushHistory(state);
    // Active walking releases old anchor until stopping again
    state.player.anchor = null;
    state.player.passiveInsideLive = false;
    state.player.waypoints = plan.waypoints;
    state.player.walking = plan.waypoints.length > 0;
    state.feedback.blockedMarker = plan.blockedMarker;
    state.feedback.clickRipple = { x: tx, y: ty, reachable: plan.reachable, age: 0 };

    // If destination is practically current spot, finalize stop immediately
    if (
      plan.waypoints.length === 1 &&
      Math.hypot(plan.waypoints[0].x - state.player.x, plan.waypoints[0].y - state.player.y) < 0.8
    ) {
      state.player.x = plan.waypoints[0].x;
      state.player.y = plan.waypoints[0].y;
      state.player.waypoints = [];
      state.player.walking = false;
      state.player.lastSafeStand = { x: state.player.x, y: state.player.y };
      if (plan.reachable) {
        bindActiveAnchorIfInsideLive(state);
      } else {
        refreshPassiveFlag(state);
      }
      checkVictory(state, level);
    }

    return {
      ok: true,
      reachable: plan.reachable,
      destX: plan.destX,
      destY: plan.destY,
      blockedMarker: plan.blockedMarker
    };
  }

  // ---------------- Continuous Swept Lens Dragging ----------------
  function beginLensDrag(state, level) {
    if (!Optics.isLiveActive(state.lens) || state.won) return { ok: false };
    if (state.lens.dragging) return { ok: false };
    state.dragPreSnapshot = makeSnapshot(state);
    state.lens.dragging = true;
    state.feedback.conflict = null;
    state.feedback.blockedMarker = null;

    // Starting to drag while walking cancels path at last safe standing point!
    if (state.player.walking) {
      state.player.walking = false;
      state.player.waypoints = [];
      if (!isPlayerSafeAt(state.player.x, state.player.y, state, level, state.navGraph)) {
        state.player.x = state.player.lastSafeStand.x;
        state.player.y = state.player.lastSafeStand.y;
      } else {
        state.player.lastSafeStand = { x: state.player.x, y: state.player.y };
      }
      refreshPassiveFlag(state);
    }

    state.passiveStandY = state.player.y;
    state.feedback.snapPreview = computeSnapCandidate(state, level);
    return { ok: true };
  }

  /**
   * Attempt a single micro-step (~0.8px) of the live lens to (nx, ny, nt).
   * Enforces Active Carry, Out-of-Rim Handoff, and Passive Sweep safety.
   */
  function tryMicroStepLens(state, level, nx, ny, nt) {
    const prevLens = { x: state.lens.x, y: state.lens.y, t: state.lens.t };
    const prevPlayer = {
      x: state.player.x,
      y: state.player.y,
      anchor: state.player.anchor ? cloneData(state.player.anchor) : null
    };

    state.lens.x = nx;
    state.lens.y = ny;
    if (nt !== undefined) state.lens.t = nt;

    // Case A: Player is actively anchored to live lens!
    if (prevPlayer.anchor) {
      const carried = Optics.liveAnchorToScreen(prevPlayer.anchor.qx, prevPlayer.anchor.qy, state.lens);
      const distCenter = Math.hypot(carried.x - nx, carried.y - ny);
      const footMaxDist = Math.max(
        Math.hypot(carried.x - NavGraph.HALF_FOOT - nx, carried.y - ny),
        Math.hypot(carried.x + NavGraph.HALF_FOOT - nx, carried.y - ny)
      );

      const g = NavGraph.buildNavGraph(state, level, carried.x);

      // Solve the actual crossing along this linear microstep. The finger's
      // event rate must not decide whether a safe bank is reachable.
      if (distCenter > state.lens.r + 1e-7) {
        const ax = prevPlayer.x - prevLens.x, ay = prevPlayer.y - prevLens.y;
        const dx = carried.x - nx - ax, dy = carried.y - ny - ay;
        let lo = 0, hi = 1;
        for (let i = 0; i < 24; i++) {
          const t = (lo + hi) / 2;
          if (Math.hypot(ax + t * dx, ay + t * dy) <= state.lens.r) lo = t;
          else hi = t;
        }
        const x = prevPlayer.x + (carried.x - prevPlayer.x) * lo;
        const y = prevPlayer.y + (carried.y - prevPlayer.y) * lo;
        const outer = NavGraph.findStandingNode(g, x, y, NavGraph.FLAT_TOL);
        if (outer && !isPointInsideLive(x, outer.y, state.lens)) {
          state.player.x = x;
          state.player.y = outer.y;
          state.passiveStandY = outer.y;
          state.player.anchor = null;
          state.player.lastSafeStand = { x, y: outer.y };
          refreshPassiveFlag(state);
          return { ok: true, handedOff: true };
        }
        rollbackMicro(state, prevLens, prevPlayer);
        return {
          ok: false,
          reason: "镜缘限位：外侧无接岸平路（可退回重选登台站位）",
          rimPoint: { x, y }
        };
      }

      // If foot edge approaches rim (footMaxDist > R - 0.5), only allow if merged node in g still supports carried!
      const standNode = NavGraph.findStandingNode(g, carried.x, carried.y, 2.0);
      if (!standNode) {
        rollbackMicro(state, prevLens, prevPlayer);
        const reason =
          footMaxDist > state.lens.r - 2
            ? "镜缘限位：脚点抵达圆框边缘且外侧悬空（建议换到石台中心登台）"
            : "空间受阻：移动镜子会导致头顶撞墙或失去踏面";
        return {
          ok: false,
          reason,
          rimPoint: { x: carried.x, y: carried.y }
        };
      }

      // Valid carried step!
      state.player.x = carried.x;
      state.player.y = standNode.y;
      state.player.lastSafeStand = { x: state.player.x, y: state.player.y };
      return { ok: true };
    }

    // Case B: Passive Sweep (unanchored stationary player keeps fixed screen X!)
    const g = NavGraph.buildNavGraph(state, level, prevPlayer.x);
    const passiveNode = NavGraph.findStandingNode(g, prevPlayer.x, state.passiveStandY ?? prevPlayer.y, 1e-5);
    if (!passiveNode) {
      rollbackMicro(state, prevLens, prevPlayer);
      return {
        ok: false,
        reason: "被动限位：不能抽走学徒脚下支撑或压低门洞撞头",
        rimPoint: { x: prevPlayer.x, y: prevPlayer.y }
      };
    }

    state.player.y = passiveNode.y;
    state.player.lastSafeStand = { x: state.player.x, y: state.player.y };
    refreshPassiveFlag(state);
    return { ok: true };
  }

  function rollbackMicro(state, prevLens, prevPlayer) {
    state.lens.x = prevLens.x;
    state.lens.y = prevLens.y;
    state.lens.t = prevLens.t;
    state.player.x = prevPlayer.x;
    state.player.y = prevPlayer.y;
    state.player.anchor = prevPlayer.anchor;
  }

  function updateLensDrag(state, level, targetX, targetY) {
    level = roomLevel(level, state.room);
    if (!Optics.isLiveActive(state.lens) || state.won) return { ok: false };
    if (!state.lens.dragging) return { ok: false };
    state.feedback.conflict = null;

    const mount = getMountById(level, state.lens.mountId);

    if (mount && mount.kind === "rail") {
      const proj = Optics.projectPointToRail(mount, targetX, targetY);
      const railLen = Optics.getRailLength(mount);
      const dtTotal = proj.t - state.lens.t;
      const pxDist = Math.abs(dtTotal) * railLen;
      const steps = Math.max(1, Math.ceil(pxDist / 0.8));

      const startT = state.lens.t;
      for (let i = 1; i <= steps; i++) {
        const nextT = startT + (dtTotal * i) / steps;
        const pt = Optics.getRailPoint(mount, nextT);
        const res = tryMicroStepLens(state, level, pt.x, pt.y, pt.t);
        if (!res.ok) {
          state.feedback.conflict = {
            reason: res.reason,
            rimPoint: res.rimPoint,
            highlightPlayer: true
          };
          break;
        }
      }
    } else {
      // Free handheld 2D drag with swept subdivision & per-axis tangent sliding
      const clampedX = Math.max(20, Math.min(Optics.LOGIC_W - 20, targetX));
      const clampedY = Math.max(20, Math.min(Optics.LOGIC_H - 20, targetY));
      const dxTotal = clampedX - state.lens.x;
      const dyTotal = clampedY - state.lens.y;
      const dist = Math.hypot(dxTotal, dyTotal);
      const steps = Math.max(1, Math.ceil(dist / 1.0));
      const stepX = dxTotal / steps;
      const stepY = dyTotal / steps;

      for (let i = 0; i < steps; i++) {
        const resFull = tryMicroStepLens(state, level, state.lens.x + stepX, state.lens.y + stepY, state.lens.t);
        if (resFull.ok) continue;

        // A nearly horizontal sweep can meet the foot at a slight angle.
        // Ease the lens onto the standing line, checking every pixel before
        // sliding across. Never move the passive player to make it fit.
        const offset = state.player.y - state.lens.y;
        const rimDistance = Math.abs(state.player.x - state.lens.x) - state.lens.r;
        if (!state.player.anchor && Math.abs(rimDistance) <= NavGraph.HALF_FOOT + 2 &&
            Math.abs(stepX) > Math.abs(stepY) && Math.abs(offset) > 1e-5 &&
            Math.abs(offset) <= NavGraph.FLAT_TOL) {
          const stepsY = Math.ceil(Math.abs(offset));
          const startY = state.lens.y;
          for (let j = 1; j <= stepsY; j++) {
            if (!tryMicroStepLens(state, level, state.lens.x, startY + offset * j / stepsY, state.lens.t).ok) break;
          }
        }

        // Try per-axis tangent sliding (自由镜受阻时可沿安全切向滑动)
        let slid = false;
        if (Math.abs(stepX) > 1e-4) {
          const rx = tryMicroStepLens(state, level, state.lens.x + stepX, state.lens.y, state.lens.t);
          if (rx.ok) slid = true;
        }
        if (!slid && Math.abs(stepY) > 1e-4) {
          const ry = tryMicroStepLens(state, level, state.lens.x, state.lens.y + stepY, state.lens.t);
          if (ry.ok) slid = true;
        }
        if (!slid) {
          state.feedback.conflict = {
            reason: resFull.reason,
            rimPoint: resFull.rimPoint,
            highlightPlayer: true
          };
          break;
        }
      }
    }

    rebuildDerived(state, level);
    state.feedback.snapPreview = computeSnapCandidate(state, level);
    return { ok: true, blocked: !!state.feedback.conflict };
  }

  function endLensDrag(state, level) {
    if (!state.lens.dragging) return { ok: false };
    // Apply +-6px release snap if a valid snap candidate exists (max 12px lens correction)
    let snapped = false;
    const cand = computeSnapCandidate(state, level);
    if (cand && cand.dist > 1e-6 && cand.dist <= 12.01) {
      updateLensDrag(state, level, cand.x, cand.y);
      snapped = Math.hypot(state.lens.x - cand.x, state.lens.y - cand.y) < 1e-5;
    }

    rebuildDerived(state, level);
    state.feedback.snapPreview = computeSnapCandidate(state, level);

    state.lens.dragging = false;
    state.passiveStandY = null;
    // Only commit history entry if lens or player actually changed vs dragPreSnapshot
    if (state.dragPreSnapshot) {
      const moved =
        Math.hypot(state.lens.x - state.dragPreSnapshot.lens.x, state.lens.y - state.dragPreSnapshot.lens.y) > 1e-6 ||
        Math.hypot(state.player.x - state.dragPreSnapshot.player.x, state.player.y - state.dragPreSnapshot.player.y) >
          1e-6;
      if (moved) {
        state.history.push(state.dragPreSnapshot);
        if (state.history.length > 80) state.history.shift();
      }
      state.dragPreSnapshot = null;
    }

    checkVictory(state, level);
    return { ok: true, snapped };
  }

  // ---------------- +-6px True-Connectivity Snap Solver ----------------
  function computeSnapCandidate(state, level) {
    level = roomLevel(level, state.room);
    if (!Optics.isLiveActive(state.lens)) return null;

    // Check if current lens position ALREADY has live rim connections at zero error
    const currStars = state.navGraph ? state.navGraph.rimConnections.filter(st => st.exact) : [];
    const mount = getMountById(level, state.lens.mountId);
    const candidates = [];

    if (currStars.length > 0) {
      candidates.push({
        x: state.lens.x,
        y: state.lens.y,
        t: state.lens.t,
        dist: 0,
        stars: currStars
      });
    }

    const Lx = state.lens.x;
    const Ly = state.lens.y;
    const M = state.lens.m;

    if (mount && mount.kind === "rail") {
      const railLen = Optics.getRailLength(mount);
      const maxDt = 12 / railLen;
      const testTs = new Set();

      // Analytical Y alignment points along rail: Ly_exact = (yOut - M * yBase) / (1 - M)
      if (Math.abs(1 - M) > 1e-5) {
        const yVals = collectLevelElevations(level);
        for (const yOut of yVals) {
          for (const yBase of yVals) {
            const yInNow = Ly + M * (yBase - Ly);
            if (Math.abs(yInNow - yOut) <= NavGraph.FLAT_TOL + 1e-6) {
              const lyExact = (yOut - M * yBase) / (1 - M);
              // Project (Lx, lyExact) onto rail
              const p = Optics.projectPointToRail(mount, Lx, lyExact);
              testTs.add(p.t);
            }
          }
        }
      }

      // Only horizontal tracks need to search laterally for a contact.
      // Never promote a merely close vertical join to an exact one.
      if (mount.y1 === mount.y2) {
        for (const x of contactCentersX(state.lens, level, Ly)) {
          testTs.add(Optics.projectPointToRail(mount, x, Ly).t);
        }
      }

      for (const tc of testTs) {
        if (Math.abs(tc - state.lens.t) > maxDt + 1e-5) continue;
        const pt = Optics.getRailPoint(mount, tc);
        const dist = Math.hypot(pt.x - Lx, pt.y - Ly);
        if (dist > 12.01) continue;
        const check = simulateSnapSafetyAndStars(state, level, pt.x, pt.y, pt.t);
        if (check.ok && check.stars.length > 0) {
          candidates.push({ x: pt.x, y: pt.y, t: pt.t, dist, stars: check.stars });
        }
      }
    } else {
      // Free handheld 2D snap candidates within <= 12px correction radius
      const dySet = new Set();
      if (Math.abs(1 - M) > 1e-5) {
        const yVals = collectLevelElevations(level);
        for (const yOut of yVals) {
          for (const yBase of yVals) {
            const yInNow = Ly + M * (yBase - Ly);
            if (Math.abs(yInNow - yOut) <= NavGraph.FLAT_TOL + 1e-6) {
              const lyExact = (yOut - M * yBase) / (1 - M);
              if (Math.abs(lyExact - Ly) <= 12.0) {
                dySet.add(lyExact - Ly);
              }
            }
          }
        }
      }

      for (const dy of dySet) {
        for (const x of contactCentersX(state.lens, level, Ly + dy)) {
          const dx = x - Lx;
          const dist = Math.hypot(dx, dy);
          if (dist > 12.01 || (dx === 0 && dy === 0)) continue;
          const check = simulateSnapSafetyAndStars(state, level, Lx + dx, Ly + dy, state.lens.t);
          if (check.ok && check.stars.length > 0) {
            candidates.push({ x: Lx + dx, y: Ly + dy, t: state.lens.t, dist, stars: check.stars });
          }
        }
      }
    }

    if (candidates.length === 0) return null;

    // Prefer more connected stars (e.g. bridging both rims in 3-1) or minimum correction distance
    candidates.sort((a, b) => {
      if (b.stars.length !== a.stars.length) return b.stars.length - a.stars.length;
      return a.dist - b.dist;
    });

    return candidates[0];
  }

  // Exact lateral contacts, including fractional mouse/touch coordinates.
  // At a rim the base edge is one half-chord from the lens center.
  // A magnified edge needs only halfChord / m in source coordinates.
  function contactCentersX(lens, level, ly) {
    const xs = new Set([lens.x]);
    for (const rect of level.solids) {
      if (rect.disabled || rect.nonWalkable) continue;
      const top = lens.m > 0 ? rect.y : rect.y + rect.h;
      for (const [y, scale] of [[rect.y, 1], [ly + lens.m * (top - ly), lens.m]]) {
        const chord = Optics.circleChordAtY(0, ly, lens.r, y);
        if (!chord) continue;
        for (const edge of [rect.x, rect.x + rect.w]) {
          for (const rim of chord) {
            const x = edge - rim / scale;
            if (Math.abs(x - lens.x) <= NavGraph.FLAT_TOL + 1e-6) xs.add(x);
          }
        }
      }
    }
    return xs;
  }

  function collectLevelElevations(level) {
    const s = new Set();
    for (const r of level.solids) {
      s.add(r.y);
      s.add(r.y + r.h);
    }
    return Array.from(s);
  }

  function simulateSnapSafetyAndStars(state, level, tx, ty, tt) {
    const clone = {
      won: state.won,
      player: cloneData(state.player),
      lens: cloneData(state.lens),
      stamp: cloneData(state.stamp),
      feedback: {},
      passiveStandY: state.passiveStandY ?? state.player.y,
      navGraph: null
    };
    const mount = getMountById(level, clone.lens.mountId);
    const stride = mount && mount.kind === "rail" ? 0.8 : 1;
    const steps = Math.max(1, Math.ceil(Math.hypot(tx - clone.lens.x, ty - clone.lens.y) / stride));
    const sx = clone.lens.x;
    const sy = clone.lens.y;
    const st = clone.lens.t;

    for (let i = 1; i <= steps; i++) {
      const r = i / steps;
      const res = tryMicroStepLens(clone, level, sx + (tx - sx) * r, sy + (ty - sy) * r, st + (tt - st) * r);
      if (!res.ok) return { ok: false, stars: [] };
    }
    const g = NavGraph.buildNavGraph(clone, level);
    return { ok: true, stars: g.rimConnections.filter(st => st.exact) };
  }

  // ---------------- Discrete Two-Step Rack & Socket Operations ----------------
  function rackLens(state, level) {
    level = roomLevel(level, state.room);
    if (state.lens.inRack || state.won) return { ok: false, reason: "透镜已在镜架上" };

    if (state.lens.dragging) return { ok: false, reason: "请先结束拖动" };

    // Pre-simulate removing live lens without moving across the scene
    const testState = {
      lens: { ...state.lens, inRack: true, mountId: null },
      stamp: state.stamp
    };
    const testGraph = NavGraph.buildNavGraph(testState, level);
    const safeNode = NavGraph.findStandingNode(testGraph, state.player.x, state.player.y, NavGraph.FLAT_TOL);

    if (!safeNode) {
      state.feedback.conflict = {
        reason: "无法收镜回架：学徒正站在镜中支撑或矮门内，请先走到镜外安全地面",
        rimPoint: { x: state.player.x, y: state.player.y },
        highlightPlayer: true
      };
      return { ok: false, reason: state.feedback.conflict.reason };
    }

    pushHistory(state);
    state.player.walking = false;
    state.player.waypoints = [];
    state.lens.inRack = true;
    state.lens.mountId = null;
    state.lens.dragging = false;
    state.player.y = safeNode.y;
    state.player.anchor = null;
    state.player.passiveInsideLive = false;
    state.feedback.conflict = null;
    state.feedback.snapPreview = null;
    rebuildDerived(state, level);
    return { ok: true };
  }

  function mountLens(state, level, mountId, customX, customY) {
    level = roomLevel(level, state.room);
    if (!state.lens.inRack || state.won) {
      return { ok: false, reason: "请先点【回架】收起当前活镜，再装入目标位置" };
    }

    const mount = getMountById(level, mountId);
    let mx = customX !== undefined ? customX : state.lens.x;
    let my = customY !== undefined ? customY : state.lens.y;
    let mt = 0;

    if (mount && mount.kind === "rail") {
      mt = mount.defaultT !== undefined ? mount.defaultT : 0;
      const pt = Optics.getRailPoint(mount, mt);
      mx = pt.x;
      my = pt.y;
    } else if (mount && mount.kind === "free") {
      if (customX === undefined) mx = mount.defaultX !== undefined ? mount.defaultX : Optics.LOGIC_W * 0.5;
      if (customY === undefined) my = mount.defaultY !== undefined ? mount.defaultY : 200;
    }

    // Pre-simulate discrete appearance (passive sweep rule: does not drag player, must stay safe!)
    const testState = {
      lens: { ...state.lens, inRack: false, mountId, x: mx, y: my, t: mt },
      stamp: state.stamp
    };
    const testGraph = NavGraph.buildNavGraph(testState, level);
    const safeNode = NavGraph.findStandingNode(testGraph, state.player.x, state.player.y, NavGraph.FLAT_TOL);

    if (!safeNode) {
      state.feedback.conflict = {
        reason: "无法在此处落镜：会切断学徒脚下支撑或压低净空",
        rimPoint: { x: state.player.x, y: state.player.y },
        highlightPlayer: true
      };
      return { ok: false, reason: state.feedback.conflict.reason };
    }

    pushHistory(state);
    state.player.walking = false;
    state.player.waypoints = [];
    state.lens.inRack = false;
    state.lens.mountId = mountId;
    state.lens.x = mx;
    state.lens.y = my;
    state.lens.t = mt;
    state.player.y = safeNode.y;
    state.player.anchor = null; // Passive sweep on mount: unanchored until active walk/click!
    state.feedback.conflict = null;
    rebuildDerived(state, level);
    refreshPassiveFlag(state);
    state.feedback.snapPreview = computeSnapCandidate(state, level);
    return { ok: true };
  }

  // ---------------- 60Hz Simulation Step ----------------
  function step(state, level, dt = 1 / 60) {
    state.tick++;

    if (state.feedback.clickRipple) {
      state.feedback.clickRipple.age += dt;
      if (state.feedback.clickRipple.age > 0.75) state.feedback.clickRipple = null;
    }

    if (!state.player.walking || state.player.waypoints.length === 0) {
      state.player.walking = false;
      return;
    }

    let rem = WALK_SPEED * dt;
    while (rem > 1e-4 && state.player.waypoints.length > 0) {
      const wp = state.player.waypoints[0];
      const dx = wp.x - state.player.x;
      const dy = wp.y - state.player.y;
      const dist = Math.hypot(dx, dy);

      if (Math.abs(dx) > 0.2) state.player.facing = dx > 0 ? 1 : -1;

      if (dist <= rem) {
        state.player.x = wp.x;
        state.player.y = wp.y;
        rem -= dist;
        state.player.waypoints.shift();

        // Update lastSafeStand whenever resting on a valid node
        if (NavGraph.findStandingNode(state.navGraph, state.player.x, state.player.y, 3.0)) {
          state.player.lastSafeStand = { x: state.player.x, y: state.player.y };
        }
      } else {
        // Interpolate: horizontal walk, or smooth step climb near riser
        const r = rem / dist;
        state.player.x += dx * r;
        state.player.y += dy * r;
        if (wp.kind === "walk" && NavGraph.findStandingNode(state.navGraph, state.player.x, state.player.y, 3.0)) {
          state.player.lastSafeStand = { x: state.player.x, y: state.player.y };
        }
        rem = 0;
      }
    }

    if (state.player.waypoints.length === 0) {
      state.player.walking = false;
      state.player.lastSafeStand = { x: state.player.x, y: state.player.y };
      // Active arrival inside live lens binds anchor!
      bindActiveAnchorIfInsideLive(state);
      checkVictory(state, level);
    }
  }

  function checkVictory(state, level) {
    if (state.won || state.player.walking || state.room !== (level.goal.room ?? 0)) return false;
    level = roomLevel(level, state.room);
    const stand = NavGraph.findStandingNode(state.navGraph, state.player.x, state.player.y, 3.0);
    if (!stand) return false;

    const mapped = Optics.screenToBase(state.player.x, state.player.y - 1.0, state.lens, state.stamp);
    if (Math.abs(mapped.x - level.goal.x) <= 16 && Math.abs(mapped.y - level.goal.y) <= 12) {
      // Also verify full 46px doorway clearance at player's actual screen position
      if (NavGraph.bodyBoxClearAt(state.player.x, state.player.y, state, level)) {
        state.won = true;
        return true;
      }
    }
    return false;
  }

  return {
    WALK_SPEED,
    getMountById,
    roomLevel,
    findPassage,
    usePassage,
    createLevelState,
    makeSnapshot,
    restoreSnapshot,
    undo,
    restart,
    rebuildDerived,
    clickSurface,
    beginLensDrag,
    cancelLensDrag,
    updateLensDrag,
    endLensDrag,
    computeSnapCandidate,
    rackLens,
    mountLens,
    step,
    checkVictory
  };
});
