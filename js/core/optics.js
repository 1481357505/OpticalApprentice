// Pure Optical Coordinate Field & Rail Geometry (Zero DOM/Canvas dependencies)
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.OA = root.OA || {};
    root.OA.Optics = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const LOGIC_W = 1280;
  const LOGIC_H = 720;

  function isLiveActive(lens) {
    return !!(lens && !lens.inRack && lens.r > 0 && lens.m !== 0);
  }

  function isStampActive(stamp) {
    return !!(stamp && stamp.active && stamp.r > 0 && stamp.m !== 0);
  }

  /**
   * Two-step inverse mapping screenToBase(x, y) (see docs/玩法规则与测试.md)
   * Distance == R belongs inside circle.
   */
  function screenToBase(x, y, lens, stamp) {
    let x1 = x;
    let y1 = y;
    let inLive = false;
    let inStamp = false;
    let effM = 1.0;

    if (isLiveActive(lens)) {
      const dx = x - lens.x;
      const dy = y - lens.y;
      if (dx * dx + dy * dy <= lens.r * lens.r + 1e-9) {
        inLive = true;
        x1 = lens.x + dx / lens.m;
        y1 = lens.y + dy / lens.m;
        effM *= lens.m;
      }
    }

    let x0 = x1;
    let y0 = y1;
    if (isStampActive(stamp)) {
      const sx = x1 - stamp.x;
      const sy = y1 - stamp.y;
      if (sx * sx + sy * sy <= stamp.r * stamp.r + 1e-9) {
        inStamp = true;
        x0 = stamp.x + sx / stamp.m;
        y0 = stamp.y + sy / stamp.m;
        effM *= stamp.m;
      }
    }

    let layer = "base";
    if (inLive && inStamp) layer = "live+stamp";
    else if (inLive) layer = "live";
    else if (inStamp) layer = "stamp";

    return { x: x0, y: y0, xAfterStamp: x1, yAfterStamp: y1, layer, effM };
  }

  /**
   * Forward transform for a live-anchored point q (post-stamp coordinate)
   */
  function liveAnchorToScreen(qx, qy, lens) {
    return {
      x: lens.x + lens.m * (qx - lens.x),
      y: lens.y + lens.m * (qy - lens.y)
    };
  }

  /**
   * Base solid query against level.solids (and any closed dynamic gates)
   */
  function hitBaseSolid(x0, y0, solids) {
    for (let i = 0; i < solids.length; i++) {
      const r = solids[i];
      if (r.disabled) continue;
      if (x0 >= r.x && x0 <= r.x + r.w && y0 >= r.y && y0 <= r.y + r.h) {
        return r;
      }
    }
    return null;
  }

  function isSolidScreen(x, y, state, level) {
    if (x < 0 || x > LOGIC_W) return true;
    const mapped = screenToBase(x, y, state.lens, state.stamp);
    return hitBaseSolid(mapped.x, mapped.y, state.activeSolids || level.solids) !== null;
  }

  /**
   * Horizontal chord [x1, x2] of circle (cx, cy, r) at screen height Y.
   * Returns null if |Y - cy| >= r.
   */
  function circleChordAtY(cx, cy, r, Y) {
    const dy = Y - cy;
    const rem = r * r - dy * dy;
    if (rem <= 1e-7) return null;
    const a = Math.sqrt(rem);
    return [cx - a, cx + a];
  }

  /**
   * Transformed stamp circle inside live lens: center = L + M_l*(S - L), radius = |M_l|*R_s
   */
  function getTransformedStampCircle(lens, stamp) {
    if (!isLiveActive(lens) || !isStampActive(stamp)) return null;
    return {
      x: lens.x + lens.m * (stamp.x - lens.x),
      y: lens.y + lens.m * (stamp.y - lens.y),
      r: Math.abs(lens.m) * stamp.r
    };
  }

  /**
   * Compute optical zones metadata for G-key debug overlay
   */
  function getDebugOpticalZones(lens, stamp) {
    const zones = {
      live: isLiveActive(lens) ? { x: lens.x, y: lens.y, r: lens.r, m: lens.m } : null,
      stamp: isStampActive(stamp) ? { x: stamp.x, y: stamp.y, r: stamp.r, m: stamp.m } : null,
      compoundStampInLive: getTransformedStampCircle(lens, stamp),
      blindRing: null,
      ghostRing: null
    };
    if (zones.live) {
      if (lens.m > 1) {
        // Convex blind ring in base space around L: [R/M, R]
        zones.blindRing = { x: lens.x, y: lens.y, rInner: lens.r / lens.m, rOuter: lens.r };
      } else if (lens.m > 0 && lens.m < 1) {
        // Concave ghost sampling ring outside L: [R, R/M]
        zones.ghostRing = { x: lens.x, y: lens.y, rInner: lens.r, rOuter: lens.r / lens.m };
      }
    }
    return zones;
  }

  // ---------------- Rail Parameterization (t in [0, 1]) ----------------
  function getRailPoint(rail, t) {
    const tc = Math.max(0, Math.min(1, t));
    if (rail.kind === "arc") {
      const a0 = (rail.startDeg * Math.PI) / 180;
      const a1 = (rail.endDeg * Math.PI) / 180;
      const ang = a0 + (a1 - a0) * tc;
      return {
        x: rail.cx + Math.cos(ang) * rail.radius,
        y: rail.cy + Math.sin(ang) * rail.radius,
        t: tc
      };
    }
    // Default: straight segment (x1,y1) -> (x2,y2)
    return {
      x: rail.x1 + (rail.x2 - rail.x1) * tc,
      y: rail.y1 + (rail.y2 - rail.y1) * tc,
      t: tc
    };
  }

  function getRailLength(rail) {
    if (rail.kind === "arc") {
      const da = (Math.abs(rail.endDeg - rail.startDeg) * Math.PI) / 180;
      return Math.max(1, da * rail.radius);
    }
    return Math.max(1, Math.hypot(rail.x2 - rail.x1, rail.y2 - rail.y1));
  }

  function projectPointToRail(rail, px, py) {
    if (rail.kind === "arc") {
      // Sample 120 points + local refine for rock-solid monotonic projection
      let bestT = 0;
      let bestD2 = Infinity;
      const N = 120;
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const pt = getRailPoint(rail, t);
        const d2 = (pt.x - px) * (pt.x - px) + (pt.y - py) * (pt.y - py);
        if (d2 < bestD2) {
          bestD2 = d2;
          bestT = t;
        }
      }
      return getRailPoint(rail, bestT);
    }
    const dx = rail.x2 - rail.x1;
    const dy = rail.y2 - rail.y1;
    const len2 = dx * dx + dy * dy || 1;
    const rawT = ((px - rail.x1) * dx + (py - rail.y1) * dy) / len2;
    return getRailPoint(rail, rawT);
  }

  return {
    LOGIC_W,
    LOGIC_H,
    isLiveActive,
    isStampActive,
    screenToBase,
    liveAnchorToScreen,
    hitBaseSolid,
    isSolidScreen,
    circleChordAtY,
    getTransformedStampCircle,
    getDebugOpticalZones,
    getRailPoint,
    getRailLength,
    projectPointToRail
  };
});
