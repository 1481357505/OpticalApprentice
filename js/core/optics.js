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

  function getWorldWidth(level) {
    const w = level && level.worldWidth;
    return Number.isFinite(w) && w > 0 ? w : LOGIC_W;
  }

  function isLiveActive(lens) {
    return !!(lens && !lens.inRack && lens.r > 0 && lens.m !== 0);
  }

  function isStampActive(stamp) {
    return !!(stamp && stamp.active && stamp.r > 0 && stamp.m !== 0);
  }

  /**
   * Explicit terrain classification per DESIGN_SPEC v3.0:
   * - "platform": independent slab/lift that carries apprentice along same point
   * - "fixed": shore/corridor/wall where apprentice holds horizontal position
   */
  function resolveSolidTerrain(solid) {
    return solid && solid.terrain === "platform" ? "platform" : "fixed";
  }

  /**
   * Two-step inverse mapping screenToBase(x, y) (see DESIGN_SPEC.md)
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
   * Forward transform for a live-imaged point q (post-stamp coordinate)
   */
  function liveAnchorToScreen(qx, qy, lens) {
    return {
      x: lens.x + lens.m * (qx - lens.x),
      y: lens.y + lens.m * (qy - lens.y)
    };
  }

  /**
   * Base solid query against level.solids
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
    if (x < 0 || x > getWorldWidth(level)) return true;
    const mapped = screenToBase(x, y, state.lens, state.stamp);
    return hitBaseSolid(mapped.x, mapped.y, state.activeSolids || level.solids) !== null;
  }

  function hitBaseVerticalOpenY(x0, yA, yB, solids) {
    const lo = Math.min(yA, yB) + 1e-5;
    const hi = Math.max(yA, yB) - 1e-5;
    if (hi <= lo) return null;
    let first = null;
    let bestY = Infinity;
    for (let i = 0; i < solids.length; i++) {
      const r = solids[i];
      if (r.disabled) continue;
      if (x0 >= r.x - 1e-9 && x0 <= r.x + r.w + 1e-9 && r.y < hi && r.y + r.h > lo) {
        const hitY = Math.max(lo, r.y);
        if (hitY < bestY) {
          bestY = hitY;
          first = { solid: r, baseY: hitY };
        }
      }
    }
    return first;
  }

  /**
   * Exact analytical check for whether ANY solid intersects the open vertical
   * screen segment {x} x (yTop, yBottom). Lens frame itself never collides.
   * Ensures exact 46px clearance passes while 45px (or thin mid-air beams) block.
   */
  function isVerticalColumnBlocked(x, yTop, yBottom, state, level) {
    return firstVerticalColumnHit(x, yTop, yBottom, state, level) !== null;
  }

  /**
   * Returns earliest screen Y inside open (yTop, yBottom) at column x where a
   * visible solid appears, or null if clear.
   */
  function firstVerticalColumnHit(x, yTop, yBottom, state, level) {
    if (x < 0 || x > getWorldWidth(level)) return yTop;
    if (yBottom - yTop <= 2e-5) return null;

    const solids = state.activeSolids || level.solids;
    const lens = state.lens;
    const stamp = state.stamp;

    if (isStampActive(stamp)) {
      const span = yBottom - yTop;
      const steps = Math.max(2, Math.ceil(span / 0.4));
      for (let i = 1; i < steps; i++) {
        const py = yTop + (span * i) / steps;
        if (isSolidScreen(x, py, state, level)) return py;
      }
      if (isSolidScreen(x, yTop + 1e-4, state, level)) return yTop + 1e-4;
      if (isSolidScreen(x, yBottom - 1e-4, state, level)) return yBottom - 1e-4;
      return null;
    }

    if (!isLiveActive(lens)) {
      const h = hitBaseVerticalOpenY(x, yTop, yBottom, solids);
      return h ? h.baseY : null;
    }

    const dx = x - lens.x;
    const rem = lens.r * lens.r - dx * dx;
    if (rem <= 0) {
      const h = hitBaseVerticalOpenY(x, yTop, yBottom, solids);
      return h ? h.baseY : null;
    }

    const halfChordY = Math.sqrt(rem);
    const cTop = lens.y - halfChordY;
    const cBot = lens.y + halfChordY;

    // 1. Upper outside-lens segment
    const outTopEnd = Math.min(yBottom, cTop);
    if (outTopEnd > yTop + 2e-5) {
      const h = hitBaseVerticalOpenY(x, yTop, outTopEnd, solids);
      if (h) return h.baseY;
    }

    // 2. Inside-lens segment (clipped to circle chord)
    const inStart = Math.max(yTop, cTop);
    const inEnd = Math.min(yBottom, cBot);
    if (inEnd > inStart + 2e-5) {
      const x0 = lens.x + dx / lens.m;
      const by1 = lens.y + (inStart - lens.y) / lens.m;
      const by2 = lens.y + (inEnd - lens.y) / lens.m;
      if (lens.m > 0) {
        const h = hitBaseVerticalOpenY(x0, by1, by2, solids);
        if (h) return Math.max(inStart, lens.y + lens.m * (h.baseY - lens.y));
      } else {
        // Negative magnification flips vertical order
        const lo = Math.min(by1, by2) + 1e-5;
        const hi = Math.max(by1, by2) - 1e-5;
        let bestScreenY = Infinity;
        for (let i = 0; i < solids.length; i++) {
          const r = solids[i];
          if (r.disabled) continue;
          if (x0 >= r.x - 1e-9 && x0 <= r.x + r.w + 1e-9 && r.y < hi && r.y + r.h > lo) {
            const baseExit = Math.min(hi, r.y + r.h);
            const sy = Math.max(inStart, lens.y + lens.m * (baseExit - lens.y));
            if (sy < bestScreenY) bestScreenY = sy;
          }
        }
        if (bestScreenY < Infinity) return bestScreenY;
      }
    }

    // 3. Lower outside-lens segment
    const outBotStart = Math.max(yTop, cBot);
    if (yBottom > outBotStart + 2e-5) {
      const h = hitBaseVerticalOpenY(x, outBotStart, yBottom, solids);
      if (h) return h.baseY;
    }

    return null;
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
        zones.blindRing = { x: lens.x, y: lens.y, rInner: lens.r / lens.m, rOuter: lens.r };
      } else if (lens.m > 0 && lens.m < 1) {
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
    getWorldWidth,
    isLiveActive,
    isStampActive,
    resolveSolidTerrain,
    screenToBase,
    liveAnchorToScreen,
    hitBaseSolid,
    isSolidScreen,
    isVerticalColumnBlocked,
    firstVerticalColumnHit,
    circleChordAtY,
    getTransformedStampCircle,
    getDebugOpticalZones,
    getRailPoint,
    getRailLength,
    projectPointToRail
  };
});
