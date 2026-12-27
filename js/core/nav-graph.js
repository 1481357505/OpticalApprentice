// Pure Analytical 1D/2D Navigation Graph, Rim Seam Handoff, Vertical Drop & Pathfinding (Zero DOM/Canvas)
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./optics.js"));
  } else {
    root.OA = root.OA || {};
    root.OA.NavGraph = factory(root.OA.Optics);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Optics) {
  "use strict";

  const PLAYER_H = 44;
  const CLEARANCE_H = 46;
  const FOOT_W = 16;
  const HALF_FOOT = 8;
  const MIN_TREAD_W = 16;
  const FLAT_TOL = 6;
  const EPS = 1e-6; // Numerical roundoff only, never a gap allowance.
  const STEP_MAX = 18;

  // ---------------- 1D Interval Set Utilities ----------------
  function intersect1D(a, b) {
    const lo = Math.max(a[0], b[0]);
    const hi = Math.min(a[1], b[1]);
    return hi - lo > 1e-5 ? [lo, hi] : null;
  }

  function subtract1D(intervals, cut) {
    if (!cut) return intervals;
    const out = [];
    for (let i = 0; i < intervals.length; i++) {
      const iv = intervals[i];
      if (cut[1] <= iv[0] + 1e-5 || cut[0] >= iv[1] - 1e-5) {
        out.push(iv);
      } else {
        if (cut[0] - iv[0] > 1e-5) out.push([iv[0], cut[0]]);
        if (iv[1] - cut[1] > 1e-5) out.push([cut[1], iv[1]]);
      }
    }
    return out;
  }

  function transformInterval1D(x1, x2, cx, m) {
    const a = cx + m * (x1 - cx);
    const b = cx + m * (x2 - cx);
    return a <= b ? [a, b] : [b, a];
  }

  // ---------------- Candidate Surface Extraction ----------------
  function extractRawSurfaces(state, level) {
    const solids = state.activeSolids || level.solids;
    const lens = state.lens;
    const stamp = state.stamp;
    const liveOn = Optics.isLiveActive(lens);
    const stampOn = Optics.isStampActive(stamp);
    const tsCircle = Optics.getTransformedStampCircle(lens, stamp);

    const raw = [];
    const screenSpan = [0, Optics.getWorldWidth(level)];

    for (let i = 0; i < solids.length; i++) {
      const r = solids[i];
      if (r.disabled || r.nonWalkable) continue;
      const rx1 = r.x;
      const rx2 = r.x + r.w;
      const terrain = Optics.resolveSolidTerrain(r);

      // 1. Base 1x layer (outside live and outside stamp)
      {
        const Y = r.y;
        if (Y >= -20 && Y <= Optics.LOGIC_H + 20) {
          let ivs = [];
          const baseIv = intersect1D([rx1, rx2], screenSpan);
          if (baseIv) ivs.push(baseIv);
          if (liveOn) ivs = subtract1D(ivs, Optics.circleChordAtY(lens.x, lens.y, lens.r, Y));
          if (stampOn) ivs = subtract1D(ivs, Optics.circleChordAtY(stamp.x, stamp.y, stamp.r, Y));
          for (const iv of ivs) {
            raw.push({
              x1: iv[0],
              x2: iv[1],
              y: Y,
              layer: "base",
              effM: 1,
              sourceId: r.id,
              baseY: r.y,
              terrain
            });
          }
        }
      }

      // 2. Stamp-only layer (inside stamp, outside live)
      if (stampOn) {
        const y0 = stamp.m > 0 ? r.y : r.y + r.h;
        const Y = stamp.y + stamp.m * (y0 - stamp.y);
        if (Y >= -20 && Y <= Optics.LOGIC_H + 20) {
          const sChord = Optics.circleChordAtY(stamp.x, stamp.y, stamp.r, Y);
          if (sChord) {
            let iv = intersect1D(transformInterval1D(rx1, rx2, stamp.x, stamp.m), screenSpan);
            if (iv) iv = intersect1D(iv, sChord);
            let ivs = iv ? [iv] : [];
            if (liveOn) ivs = subtract1D(ivs, Optics.circleChordAtY(lens.x, lens.y, lens.r, Y));
            for (const seg of ivs) {
              raw.push({
                x1: seg[0],
                x2: seg[1],
                y: Y,
                layer: "stamp",
                effM: stamp.m,
                sourceId: r.id,
                baseY: y0,
                terrain
              });
            }
          }
        }
      }

      // 3. Live-only layer (inside live, outside transformed stamp)
      if (liveOn) {
        const y0 = lens.m > 0 ? r.y : r.y + r.h;
        const Y = lens.y + lens.m * (y0 - lens.y);
        if (Y >= -20 && Y <= Optics.LOGIC_H + 20) {
          const lChord = Optics.circleChordAtY(lens.x, lens.y, lens.r, Y);
          if (lChord) {
            let iv = intersect1D(transformInterval1D(rx1, rx2, lens.x, lens.m), screenSpan);
            if (iv) iv = intersect1D(iv, lChord);
            let ivs = iv ? [iv] : [];
            if (tsCircle) {
              ivs = subtract1D(ivs, Optics.circleChordAtY(tsCircle.x, tsCircle.y, tsCircle.r, Y));
            }
            for (const seg of ivs) {
              raw.push({
                x1: seg[0],
                x2: seg[1],
                y: Y,
                layer: "live",
                effM: lens.m,
                sourceId: r.id,
                baseY: y0,
                terrain
              });
            }
          }
        }
      }

      // 4. Compound live+stamp layer (inside BOTH live and transformed stamp)
      if (liveOn && stampOn && tsCircle) {
        const effM = lens.m * stamp.m;
        const y0 = effM > 0 ? r.y : r.y + r.h;
        const y1 = stamp.y + stamp.m * (y0 - stamp.y);
        const Y = lens.y + lens.m * (y1 - lens.y);
        if (Y >= -20 && Y <= Optics.LOGIC_H + 20) {
          const lChord = Optics.circleChordAtY(lens.x, lens.y, lens.r, Y);
          const tsChord = Optics.circleChordAtY(tsCircle.x, tsCircle.y, tsCircle.r, Y);
          if (lChord && tsChord) {
            const afterS = transformInterval1D(rx1, rx2, stamp.x, stamp.m);
            let iv = intersect1D(transformInterval1D(afterS[0], afterS[1], lens.x, lens.m), screenSpan);
            if (iv) iv = intersect1D(iv, lChord);
            if (iv) iv = intersect1D(iv, tsChord);
            if (iv) {
              raw.push({
                x1: iv[0],
                x2: iv[1],
                y: Y,
                layer: "live+stamp",
                effM,
                sourceId: r.id,
                baseY: y0,
                terrain
              });
            }
          }
        }
      }
    }

    return raw;
  }

  function mergeCoElevationTreads(raw) {
    const sorted = raw.slice().sort((a, b) => (Math.abs(a.y - b.y) > EPS ? a.y - b.y : a.x1 - b.x1));
    const mergedTreads = [];

    for (let i = 0; i < sorted.length; i++) {
      const s = sorted[i];
      let placed = false;
      for (let j = mergedTreads.length - 1; j >= 0; j--) {
        const m = mergedTreads[j];
        if (Math.abs(m.y - s.y) <= EPS && s.x1 <= m.x2 + EPS && s.x2 >= m.x1 - EPS) {
          m.x1 = Math.min(m.x1, s.x1);
          m.x2 = Math.max(m.x2, s.x2);
          m.parts.push(s);
          placed = true;
          break;
        }
      }
      if (!placed) {
        mergedTreads.push({ x1: s.x1, x2: s.x2, y: s.y, parts: [s] });
      }
    }

    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < mergedTreads.length; i++) {
        for (let j = i + 1; j < mergedTreads.length; j++) {
          const a = mergedTreads[i];
          const b = mergedTreads[j];
          if (Math.abs(a.y - b.y) <= EPS && b.x1 <= a.x2 + EPS && b.x2 >= a.x1 - EPS) {
            a.x1 = Math.min(a.x1, b.x1);
            a.x2 = Math.max(a.x2, b.x2);
            a.parts.push(...b.parts);
            mergedTreads.splice(j, 1);
            changed = true;
            break;
          }
        }
        if (changed) break;
      }
    }
    return mergedTreads;
  }

  // ---------------- Exact Clearance & Body Box Queries ----------------
  function columnHasClearance(x, y, state, level) {
    return !Optics.isVerticalColumnBlocked(x, y - CLEARANCE_H, y, state, level);
  }

  /**
   * Exact analytical blocked X-intervals for the open vertical strip (y - CLEARANCE_H, y)
   * clipped to [xMin, xMax]. Valid whenever stamp is inactive (all standard levels).
   * Returns merged sorted array of [a, b] intervals where at least one visible solid
   * intersects {x} x (y - CLEARANCE_H, y). Zero sampling, O(solids).
   */
  function computeAnalyticalBlockedIntervals(y, xMin, xMax, state, level) {
    const solids = state.activeSolids || level.solids;
    const lens = state.lens;
    const liveOn = Optics.isLiveActive(lens);
    const yTop = y - CLEARANCE_H;
    const yBot = y;
    const rawCuts = [];

    const lx = liveOn ? lens.x : 0;
    const ly = liveOn ? lens.y : 0;
    const lr = liveOn ? lens.r : 0;
    const lr2 = lr * lr;
    const lm = liveOn ? lens.m : 1;

    for (let i = 0; i < solids.length; i++) {
      const r = solids[i];
      if (r.disabled) continue;

      // 1. Base 1x solid outside the live lens circle
      const bvTop = r.y > yTop ? r.y : yTop;
      const bvBot = r.y + r.h < yBot ? r.y + r.h : yBot;
      if (bvBot - bvTop > 2e-5) {
        const bx1 = r.x - 1e-9 > xMin ? r.x - 1e-9 : xMin;
        const bx2 = r.x + r.w + 1e-9 < xMax ? r.x + r.w + 1e-9 : xMax;
        if (bx2 > bx1) {
          if (!liveOn) {
            rawCuts.push([bx1, bx2]);
          } else {
            // Segment (bvTop, bvBot) is completely hidden inside the convex circle iff both endpoints are inside.
            const dTop = Math.abs(bvTop - ly);
            const dBot = Math.abs(bvBot - ly);
            const dMax = dTop > dBot ? dTop : dBot;
            const remMin = lr2 - dMax * dMax;
            if (remMin <= 0) {
              rawCuts.push([bx1, bx2]);
            } else {
              const hMin = Math.sqrt(remMin);
              const holeL = lx - hMin;
              const holeR = lx + hMin;
              if (holeR <= bx1 || holeL >= bx2) {
                rawCuts.push([bx1, bx2]);
              } else {
                if (holeL > bx1) rawCuts.push([bx1, holeL]);
                if (holeR < bx2) rawCuts.push([holeR, bx2]);
              }
            }
          }
        }
      }

      // 2. Live-lens imaged solid inside the circle
      if (liveOn) {
        const syA = ly + lm * (r.y - ly);
        const syB = ly + lm * (r.y + r.h - ly);
        const sy1 = syA < syB ? syA : syB;
        const sy2 = syA > syB ? syA : syB;
        const ivTop = sy1 > yTop ? sy1 : yTop;
        const ivBot = sy2 < yBot ? sy2 : yBot;
        if (ivBot - ivTop > 2e-5) {
          // Closest Y in [ivTop, ivBot] to lens center determines widest chord touching the strip.
          const yNear = ly < ivTop ? ivTop : ly > ivBot ? ivBot : ly;
          const dyNear = yNear - ly;
          const remMax = lr2 - dyNear * dyNear;
          if (remMax > 0) {
            const hMax = Math.sqrt(remMax);
            const sxA = lx + lm * (r.x - lx);
            const sxB = lx + lm * (r.x + r.w - lx);
            const sx1 = sxA < sxB ? sxA : sxB;
            const sx2 = sxA > sxB ? sxA : sxB;
            let ix1 = sx1 > lx - hMax ? sx1 : lx - hMax;
            let ix2 = sx2 < lx + hMax ? sx2 : lx + hMax;
            if (ix1 < xMin) ix1 = xMin;
            if (ix2 > xMax) ix2 = xMax;
            if (ix2 > ix1 + 1e-6) {
              rawCuts.push([ix1, ix2]);
            }
          }
        }
      }
    }

    if (rawCuts.length <= 1) return rawCuts;
    rawCuts.sort((a, b) => a[0] - b[0]);
    const merged = [rawCuts[0]];
    for (let i = 1; i < rawCuts.length; i++) {
      const cur = rawCuts[i];
      const prev = merged[merged.length - 1];
      if (cur[0] <= prev[1] + 1e-5) {
        if (cur[1] > prev[1]) prev[1] = cur[1];
      } else {
        merged.push(cur);
      }
    }
    return merged;
  }

  /**
   * Exact analytical check for open rectangle (px - 8, px + 8) x (py - 46, py).
   * Falls back to fine column sampling only when legacy stamp lens is active.
   */
  function bodyBoxClearAt(px, py, state, level) {
    if (px - HALF_FOOT < -1e-6 || px + HALF_FOOT > Optics.getWorldWidth(level) + 1e-6) return false;
    const xLo = px - HALF_FOOT + 1e-3;
    const xHi = px + HALF_FOOT - 1e-3;
    if (!Optics.isStampActive(state.stamp)) {
      const cuts = computeAnalyticalBlockedIntervals(py, xLo, xHi, state, level);
      for (let i = 0; i < cuts.length; i++) {
        if (cuts[i][1] - cuts[i][0] > 1e-5) return false;
      }
      return true;
    }
    const N = 36;
    for (let i = 0; i <= N; i++) {
      const x = xLo + ((xHi - xLo) * i) / N;
      if (Optics.isVerticalColumnBlocked(x, py - CLEARANCE_H, py, state, level)) {
        return false;
      }
    }
    return true;
  }

  function refineClearTransition(xA, clearA, xB, trY, state, level) {
    let lo = xA;
    let hi = xB;
    for (let it = 0; it < 12; it++) {
      const mid = (lo + hi) * 0.5;
      if (columnHasClearance(mid, trY, state, level) === clearA) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    return (lo + hi) * 0.5;
  }

  /**
   * Merge co-elevation touching raw segments FIRST (per Spec: 先合并同高相接的可见踏面，再检查整只脚和身体),
   * then carve out blocked-clearance columns with sub-pixel binary refinement.
   */
  function buildNavGraph(state, level, focusX = null) {
    const raw = extractRawSurfaces(state, level);
    const mergedTreads = mergeCoElevationTreads(raw);

    const nodes = [];
    const blockedIntervals = [];

    const useAnalytical = !Optics.isStampActive(state.stamp);
    const STEP_SAMPLE = 0.45;
    for (let tIdx = 0; tIdx < mergedTreads.length; tIdx++) {
      const tr = mergedTreads[tIdx];
      const totalLen = tr.x2 - tr.x1;
      if (totalLen < 1) continue;

      if (useAnalytical) {
        let startBoundX = tr.x1;
        let endBoundX = tr.x2;
        if (focusX !== null) {
          const margin = 2 * MIN_TREAD_W;
          startBoundX = Math.max(tr.x1, focusX - margin);
          endBoundX = Math.min(tr.x2, focusX + margin);
          if (endBoundX - startBoundX < 1e-3) continue;
        }
        const cuts = computeAnalyticalBlockedIntervals(tr.y, startBoundX, endBoundX, state, level);
        let cursor = startBoundX;
        for (let cIdx = 0; cIdx < cuts.length; cIdx++) {
          const cut = cuts[cIdx];
          if (cut[0] > cursor + 1e-5) {
            emitNodeIfWideEnough(cursor, cut[0], tr, nodes, state, level);
          }
          if (cut[1] - cut[0] >= 1.5) {
            blockedIntervals.push({ x1: cut[0], x2: cut[1], y: tr.y });
          }
          if (cut[1] > cursor) cursor = cut[1];
        }
        if (endBoundX > cursor + 1e-5) {
          emitNodeIfWideEnough(cursor, endBoundX, tr, nodes, state, level);
        }
        continue;
      }

      const count = Math.max(2, Math.ceil(totalLen / STEP_SAMPLE));
      let first = 0;
      let last = count;
      if (focusX !== null) {
        const margin = 2 * MIN_TREAD_W;
        first = Math.max(0, Math.floor(((focusX - margin - tr.x1) * count) / totalLen));
        last = Math.min(count, Math.ceil(((focusX + margin - tr.x1) * count) / totalLen));
        if (first >= last) continue;
      }
      const startBoundX = first === 0 ? tr.x1 : tr.x1 + (totalLen * first) / count;
      const endBoundX = last === count ? tr.x2 : tr.x1 + (totalLen * last) / count;

      let runStart = null;
      let blockStart = null;
      let prevProbeX = null;
      let prevClear = null;

      for (let k = first; k <= last; k++) {
        const x = k === count ? tr.x2 : tr.x1 + (totalLen * k) / count;
        const probeX = Math.max(tr.x1 + 1e-4, Math.min(tr.x2 - 1e-4, x));
        const clear = columnHasClearance(probeX, tr.y, state, level);

        if (prevClear === null) {
          if (clear) runStart = startBoundX;
          else blockStart = startBoundX;
        } else if (clear !== prevClear) {
          const edgeX = refineClearTransition(prevProbeX, prevClear, probeX, tr.y, state, level);
          if (clear) {
            runStart = edgeX;
            if (blockStart !== null) {
              if (edgeX - blockStart >= 1.5) {
                blockedIntervals.push({ x1: blockStart, x2: edgeX, y: tr.y });
              }
              blockStart = null;
            }
          } else {
            blockStart = edgeX;
            if (runStart !== null) {
              emitNodeIfWideEnough(runStart, edgeX, tr, nodes, state, level);
              runStart = null;
            }
          }
        }
        prevProbeX = probeX;
        prevClear = clear;
      }

      if (runStart !== null) {
        emitNodeIfWideEnough(runStart, endBoundX, tr, nodes, state, level);
      }
      if (blockStart !== null && endBoundX - blockStart >= 1.5) {
        blockedIntervals.push({ x1: blockStart, x2: endBoundX, y: tr.y });
      }
    }

    nodes.sort((a, b) => (Math.abs(a.sx1 - b.sx1) > 0.5 ? a.sx1 - b.sx1 : a.y - b.y));
    nodes.forEach((n, idx) => {
      n.id = idx;
      n.edges = [];
    });

    // Connect adjacent nodes (Flat Seams <= 6px & physical risers up to 18px)
    const activeSeams = [];
    const liveLens = Optics.isLiveActive(state.lens) ? state.lens : null;
    function isSameRimArcJoin(xLeft, yLeft, xRight, yRight) {
      if (!liveLens) return false;
      const cL = Optics.circleChordAtY(liveLens.x, liveLens.y, liveLens.r, yLeft);
      const cR = Optics.circleChordAtY(liveLens.x, liveLens.y, liveLens.r, yRight);
      if (!cL || !cR) return false;
      return (
        (Math.abs(xLeft - cL[0]) <= 0.15 && Math.abs(xRight - cR[0]) <= 0.15) ||
        (Math.abs(xLeft - cL[1]) <= 0.15 && Math.abs(xRight - cR[1]) <= 0.15)
      );
    }

    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const A = nodes[i];
        const B = nodes[j];
        const dy = Math.abs(A.y - B.y);
        if (dy > STEP_MAX + EPS) continue;

        const [leftNode, rightNode] = A.sx1 <= B.sx1 ? [A, B] : [B, A];
        const onSameRimArc = dy <= FLAT_TOL && isSameRimArcJoin(leftNode.sx2, leftNode.y, rightNode.sx1, rightNode.y);
        if (rightNode.sx1 - leftNode.sx2 > EPS && dy <= FLAT_TOL && !onSameRimArc) continue;

        let joinX = (leftNode.sx2 + rightNode.sx1) / 2;
        if (dy > FLAT_TOL) {
          const upper = A.y < B.y ? A : B;
          const lower = upper === A ? B : A;
          const edge = upper === leftNode ? upper.sx2 : upper.sx1;
          if (Math.abs(leftNode.sx2 - rightNode.sx1) > 1.0 + EPS) continue;
          const covers = (part) => part.x1 <= edge + EPS && part.x2 >= edge - EPS;
          const riser = upper.parts.some(
            (top) =>
              covers(top) &&
              lower.parts.some(
                (bottom) => covers(bottom) && bottom.layer === top.layer && bottom.sourceId !== top.sourceId
              )
          );
          if (!riser) continue;
          joinX = edge;
        } else if (leftNode.sx2 - rightNode.sx1 > EPS) {
          joinX = rightNode.sx1;
        }

        const highY = Math.min(leftNode.y, rightNode.y);
        if (!bodyBoxClearAt(joinX, highY, state, level)) continue;

        const kind = dy <= FLAT_TOL ? "flat" : "step";
        const lx = Math.min(leftNode.fx2, Math.max(leftNode.fx1, joinX - HALF_FOOT));
        const rx = Math.max(rightNode.fx1, Math.min(rightNode.fx2, joinX + HALF_FOOT));

        leftNode.edges.push({ to: rightNode.id, joinX, kind, fromX: lx, toX: rx });
        rightNode.edges.push({ to: leftNode.id, joinX, kind, fromX: rx, toX: lx });
        activeSeams.push({ x: joinX, y1: leftNode.y, y2: rightNode.y, kind });
      }
    }

    const rimConnections = detectLiveRimConnections(nodes, state);

    return { nodes, raw, mergedTreads, blockedIntervals, activeSeams, rimConnections };
  }

  function emitNodeIfWideEnough(sx1, sx2, tr, nodes, state, level) {
    const exposedW = sx2 - sx1;
    if (exposedW + 1e-4 < MIN_TREAD_W) return; // Enforces >= 16px minimum tread width (15px rejected)

    let fx1 = sx1 + HALF_FOOT;
    let fx2 = sx2 - HALF_FOOT;
    if (fx2 < fx1) {
      const mid = (sx1 + sx2) * 0.5;
      fx1 = mid;
      fx2 = mid;
    }

    while (fx1 < fx2 && !bodyBoxClearAt(fx1, tr.y, state, level)) fx1 += 0.25;
    while (fx2 > fx1 && !bodyBoxClearAt(fx2, tr.y, state, level)) fx2 -= 0.25;
    if (!bodyBoxClearAt(fx1, tr.y, state, level)) return;

    nodes.push({
      id: -1,
      sx1,
      sx2,
      fx1,
      fx2,
      y: tr.y,
      parts: tr.parts
    });
  }

  function detectLiveRimConnections(nodes, state) {
    const lens = state.lens;
    if (!Optics.isLiveActive(lens)) return [];
    const stars = [];

    for (const n of nodes) {
      const chord = Optics.circleChordAtY(lens.x, lens.y, lens.r, n.y);
      if (!chord) continue;
      for (const rimX of chord) {
        if (rimX > n.sx1 + 4 && rimX < n.sx2 - 4) {
          stars.push({ x: rimX, y: n.y, exact: true });
        }
      }
    }
    for (const n of nodes) {
      for (const e of n.edges) {
        if (e.to > n.id && e.kind === "flat") {
          const d = Math.hypot(e.joinX - lens.x, n.y - lens.y);
          if (Math.abs(d - lens.r) <= 3.5) {
            stars.push({ x: e.joinX, y: (n.y + nodes[e.to].y) * 0.5, exact: false });
          }
        }
      }
    }
    return stars;
  }

  // ---------------- Foot Center Ownership & Standing Support ----------------
  function findStandingNode(graph, px, py, yTol = 6.5) {
    if (!graph || !graph.nodes) return null;
    let best = null;
    let bestDy = Infinity;
    for (const n of graph.nodes) {
      const dy = Math.abs(n.y - py);
      if (dy <= yTol && px >= n.fx1 - 1e-4 && px <= n.fx2 + 1e-4) {
        if (dy < bestDy) {
          bestDy = dy;
          best = n;
        }
      }
    }
    if (best) return best;

    // Also check flat-connected seam transitions (|y1 - y2| <= FLAT_TOL = 6px):
    // when a lens sweeps nearly horizontally over flat ground (slight mouse Y offset <= 6px),
    // [joinX - 8, joinX + 8] straddles the two touching treads smoothly without a false dead-zone!
    for (const leftNode of graph.nodes) {
      for (const e of leftNode.edges) {
        if (e.kind !== "flat" || e.to <= leftNode.id) continue;
        const rightNode = graph.nodes[e.to];
        const [L, R] = leftNode.sx1 <= rightNode.sx1 ? [leftNode, rightNode] : [rightNode, leftNode];
        if (
          px >= L.sx1 + HALF_FOOT - 1e-4 &&
          px <= R.sx2 - HALF_FOOT + 1e-4 &&
          px >= e.joinX - HALF_FOOT - 0.25 &&
          px <= e.joinX + HALF_FOOT + 0.25
        ) {
          const u = Math.max(0, Math.min(1, (px - (e.joinX - HALF_FOOT)) / FOOT_W));
          const standY = L.y + (R.y - L.y) * u;
          const dy = Math.abs(standY - py);
          if (dy <= yTol && dy < bestDy) {
            bestDy = dy;
            const owner = px < e.joinX - 1e-4 ? L : px > e.joinX + 1e-4 ? R : L;
            best = {
              id: owner.id,
              sx1: L.sx1,
              sx2: R.sx2,
              fx1: L.fx1,
              fx2: R.fx2,
              y: standY,
              parts: [...L.parts, ...R.parts],
              edges: owner.edges
            };
          }
        }
      }
    }
    return best;
  }

  /**
   * Determines which terrain piece owns foot center px on standing node:
   * - Foot center crossing seam hands over to new tread.
   * - Foot center exactly on shared seam between shore ("fixed") and platform ("platform") belongs to shore ("归岸").
   */
  function resolveFootSupport(node, px) {
    if (!node || !node.parts || node.parts.length === 0) return null;
    const touching = [];
    for (let i = 0; i < node.parts.length; i++) {
      const p = node.parts[i];
      if (px >= p.x1 - 1e-3 && px <= p.x2 + 1e-3) {
        touching.push(p);
      }
    }
    let chosen = null;
    if (touching.length > 0) {
      touching.sort((a, b) => {
        if (a.terrain !== b.terrain) return a.terrain === "fixed" ? -1 : 1; // Shared seam -> 归岸
        const aBase = a.layer === "base" || a.layer === "stamp";
        const bBase = b.layer === "base" || b.layer === "stamp";
        if (aBase !== bBase) return aBase ? -1 : 1;
        return 0;
      });
      chosen = touching[0];
    } else {
      let bestDist = Infinity;
      for (const p of node.parts) {
        const d = px < p.x1 ? p.x1 - px : px > p.x2 ? px - p.x2 : 0;
        if (d < bestDist) {
          bestDist = d;
          chosen = p;
        }
      }
    }
    if (!chosen) return null;
    return {
      terrain: chosen.terrain,
      layer: chosen.layer,
      sourceId: chosen.sourceId,
      effM: chosen.effM,
      y: node.y,
      carriedByLive: chosen.terrain === "platform" && (chosen.layer === "live" || chosen.layer === "live+stamp")
    };
  }

  /**
   * Checks whether uncarved merged visible treads still support full foot [px - 8, px + 8] near py.
   * Used to distinguish overhead ceiling squeeze (floor still exists) from support loss (floor gone).
   */
  function hasRawFootTreadAt(graph, px, py, yTol = FLAT_TOL + 0.5) {
    const treads = graph.mergedTreads || mergeCoElevationTreads(graph.raw || []);
    for (let i = 0; i < treads.length; i++) {
      const tr = treads[i];
      if (Math.abs(tr.y - py) <= yTol && px >= tr.x1 + HALF_FOOT - 1e-4 && px <= tr.x2 - HALF_FOOT + 1e-4) {
        return tr;
      }
    }
    return null;
  }

  // ---------------- Vertical Fall Raycast (No Lateral Inertia) ----------------
  /**
   * Traces vertical drop from (dropX, startY) straight downward.
   * Rules (DESIGN_SPEC v3.0):
   * - First surface encountered MUST support full 16px foot and 46px body clearance.
   * - Any narrow ledge, sidewall, or low beam obstructing the 16px shaft blocks the fall
   *   (never phases through to a lower platform).
   * - Falling past canvas bottom (y > LOGIC_H) fails.
   */
  function traceVerticalDrop(graph, state, level, dropX, startY) {
    const worldW = Optics.getWorldWidth(level);
    if (dropX - HALF_FOOT < -1e-5 || dropX + HALF_FOOT > worldW + 1e-5) {
      return {
        ok: false,
        kind: "out_of_bounds",
        hazardPoint: { x: Math.max(8, Math.min(worldW - 8, dropX)), y: startY },
        reason: "迈出位置超出画布边界"
      };
    }

    if (!bodyBoxClearAt(dropX, startY, state, level)) {
      return {
        ok: false,
        kind: "start_blocked",
        hazardPoint: { x: dropX, y: startY - 24 },
        reason: "迈出或起始位置受实体阻挡"
      };
    }

    // Find earliest solid contact across the open 16px foot span below startY
    const xLo = dropX - HALF_FOOT + 1e-3;
    const xHi = dropX + HALF_FOOT - 1e-3;
    const N = 36;
    let firstHitY = Infinity;
    let firstHitX = dropX;

    for (let i = 0; i <= N; i++) {
      const colX = xLo + ((xHi - xLo) * i) / N;
      const hitY = Optics.firstVerticalColumnHit(colX, startY - 1e-3, Optics.LOGIC_H + 1, state, level);
      if (hitY !== null && hitY < firstHitY) {
        firstHitY = hitY;
        firstHitX = colX;
      }
    }

    if (!Number.isFinite(firstHitY) || firstHitY > Optics.LOGIC_H) {
      return {
        ok: false,
        kind: "abyss",
        hazardPoint: { x: dropX, y: Math.min(Optics.LOGIC_H - 10, startY + 60) },
        reason: "下方无合法落台（会跌出画面）"
      };
    }

    // First hit must be a valid full-foot walkable node at ~firstHitY with 46px body clearance
    let landNode = null;
    let bestDy = Infinity;
    for (let i = 0; i < graph.nodes.length; i++) {
      const n = graph.nodes[i];
      if (n.y <= startY + 1e-3) continue;
      const dy = Math.abs(n.y - firstHitY);
      if (dy <= 1.2 && dropX >= n.fx1 - 1e-4 && dropX <= n.fx2 + 1e-4) {
        if (dy < bestDy) {
          bestDy = dy;
          landNode = n;
        }
      }
    }

    if (!landNode || !bodyBoxClearAt(dropX, landNode.y, state, level)) {
      const rawAtHit = hasRawFootTreadAt(graph, dropX, firstHitY, 2.0);
      if (rawAtHit) {
        return {
          ok: false,
          kind: "low_ceiling",
          hazardPoint: { x: dropX, y: rawAtHit.y - 24 },
          reason: "落点上方净空不足或受墙体阻挡"
        };
      }

      // Partial edge graze (< 16px foot width at firstHitY):
      // Distinguish an intermediate baffle obstructing a valid lower platform ("obstructed_shaft")
      // from overhanging a platform brink with only empty abyss beneath ("insufficient_edge" -> lack_support).
      const treads = graph.mergedTreads || mergeCoElevationTreads(graph.raw || []);
      const hasLowerFullTread =
        graph.nodes.some(
          (n) => n.y > firstHitY + 1.5 && dropX >= n.fx1 - 1e-4 && dropX <= n.fx2 + 1e-4
        ) ||
        treads.some(
          (tr) =>
            tr.y > firstHitY + 1.5 &&
            dropX >= tr.x1 + HALF_FOOT - 1e-4 &&
            dropX <= tr.x2 - HALF_FOOT + 1e-4
        );

      if (!hasLowerFullTread) {
        let brinkX = firstHitX;
        let bestBrinkDist = Infinity;
        for (const tr of treads) {
          if (Math.abs(tr.y - firstHitY) <= 2.0) {
            for (const ex of [tr.x1, tr.x2]) {
              const d = Math.abs(ex - dropX);
              if (d < bestBrinkDist) {
                bestBrinkDist = d;
                brinkX = ex;
              }
            }
          }
        }
        return {
          ok: false,
          kind: "insufficient_edge",
          hazardPoint: { x: brinkX, y: firstHitY },
          reason: "下方平台边缘不足双脚宽度，外侧悬空"
        };
      }

      return {
        ok: false,
        kind: "obstructed_shaft",
        hazardPoint: { x: firstHitX, y: firstHitY },
        reason: "下落通道存在窄边、挡板或低梁阻挡"
      };
    }

    // Double-check no column hits anything strictly above landNode.y
    for (let i = 0; i <= N; i++) {
      const colX = xLo + ((xHi - xLo) * i) / N;
      if (Optics.isVerticalColumnBlocked(colX, startY - 1e-3, landNode.y - 1e-3, state, level)) {
        return {
          ok: false,
          kind: "obstructed_shaft",
          hazardPoint: { x: colX, y: firstHitY },
          reason: "下落途中会碰触侧壁或窄台"
        };
      }
    }

    return {
      ok: true,
      landNode,
      dropX,
      landY: landNode.y
    };
  }

  // ---------------- Dijkstra Helper on Walkable Graph ----------------
  function computeDijkstra(graph, startNodeId, startX) {
    const nCount = graph.nodes.length;
    const dist = new Array(nCount).fill(Infinity);
    const prev = new Array(nCount).fill(null);
    const enterX = new Array(nCount).fill(startX);
    const visited = new Array(nCount).fill(false);

    dist[startNodeId] = 0;

    for (let step = 0; step < nCount; step++) {
      let u = -1;
      let bestD = Infinity;
      for (let i = 0; i < nCount; i++) {
        if (!visited[i] && dist[i] < bestD) {
          bestD = dist[i];
          u = i;
        }
      }
      if (u === -1) break;
      visited[u] = true;

      const uNode = graph.nodes[u];
      const ux = enterX[u];
      for (const edge of uNode.edges) {
        const v = edge.to;
        const cost = Math.abs(edge.fromX - ux) + Math.hypot(edge.toX - edge.fromX, graph.nodes[v].y - uNode.y);
        if (dist[u] + cost < dist[v] - 1e-5) {
          dist[v] = dist[u] + cost;
          prev[v] = { fromId: u, edge };
          enterX[v] = edge.toX;
        }
      }
    }

    return { dist, prev, enterX };
  }

  function stepOutBoxClear(standEdgeX, dropX, y, state, level) {
    const lo = Math.min(standEdgeX, dropX);
    const hi = Math.max(standEdgeX, dropX);
    const samples = 8;
    for (let i = 0; i <= samples; i++) {
      const sx = lo + ((hi - lo) * i) / samples;
      if (!bodyBoxClearAt(sx, y, state, level)) return false;
    }
    return true;
  }

  /**
   * Shared single-active-drop enumeration used by BOTH gameplay pathfinding (planWalkPath)
   * and editor reachability preview (EditorChecks.inspect).
   * Only allows dropping from walk-reachable edges strictly above landY, and only returns
   * destination platforms strictly below startNode.y (same-height cliffs never auto-drop).
   */
  function computeSingleDropPreview(graph, state, level, startNode, startX) {
    if (!graph || !startNode) {
      return { walkNodes: [], floors: [], links: [], options: [], failedEdges: [], firstFailure: null };
    }
    const { dist, prev, enterX } = computeDijkstra(graph, startNode.id, startX);
    const walkNodes = [];
    const walkIds = new Set();
    for (let i = 0; i < graph.nodes.length; i++) {
      if (dist[i] < Infinity) {
        walkNodes.push(graph.nodes[i]);
        walkIds.add(graph.nodes[i].id);
      }
    }

    const originY = startNode.y;
    const dropNodeIds = new Set();
    const links = [];
    const options = [];
    const failedEdges = [];
    let firstFailure = null;
    const postWalkCache = new Map();

    for (const uNode of walkNodes) {
      const sides = [
        { dir: -1, edgeX: uNode.sx1, standEdgeX: uNode.fx1, expectedStandX: uNode.sx1 + HALF_FOOT },
        { dir: 1, edgeX: uNode.sx2, standEdgeX: uNode.fx2, expectedStandX: uNode.sx2 - HALF_FOOT }
      ];
      for (const side of sides) {
        const dropX = side.edgeX + side.dir * HALF_FOOT;
        if (Math.abs(side.standEdgeX - side.expectedStandX) > 1.0) {
          if (!firstFailure) {
            firstFailure = {
              x: side.edgeX,
              y: uNode.y - 24,
              kind: "low_ceiling",
              reason: "上台边缘净空不足，无法迈出"
            };
          }
          continue;
        }
        if (!stepOutBoxClear(side.standEdgeX, dropX, uNode.y, state, level)) {
          if (!firstFailure) {
            firstFailure = {
              x: dropX,
              y: uNode.y - 22,
              kind: "wall",
              reason: "迈出边缘时会撞到侧面或上方实体"
            };
          }
          continue;
        }

        const dropRes = traceVerticalDrop(graph, state, level, dropX, uNode.y);
        if (!dropRes.ok) {
          failedEdges.push({
            upperNodeId: uNode.id,
            upperY: uNode.y,
            edgeX: side.edgeX,
            standEdgeX: side.standEdgeX,
            dir: side.dir,
            dropX,
            kind: dropRes.kind === "abyss" ? "gap" : "obstructed_drop",
            hazardPoint: dropRes.hazardPoint,
            reason: dropRes.reason
          });
          if (!firstFailure) {
            firstFailure = {
              x: dropRes.hazardPoint.x,
              y: dropRes.hazardPoint.y,
              kind: dropRes.kind === "abyss" ? "gap" : "obstructed_drop",
              reason: dropRes.reason
            };
          }
          continue;
        }
        // Cannot abuse short step-out to cross same-height gap, and target must lie strictly below start height
        if (dropRes.landY <= uNode.y + FLAT_TOL || dropRes.landY <= originY + FLAT_TOL) continue;

        const cacheKey = dropRes.landNode.id + "@" + dropX.toFixed(2);
        let postWalk = postWalkCache.get(cacheKey);
        if (!postWalk) {
          postWalk = computeDijkstra(graph, dropRes.landNode.id, dropX);
          postWalkCache.set(cacheKey, postWalk);
        }

        // Record preview link & newly reachable lower-than-start platforms (skipping already walk-reachable nodes!)
        let addsLowerNode = false;
        for (let ni = 0; ni < graph.nodes.length; ni++) {
          if (postWalk.dist[ni] === Infinity) continue;
          const n = graph.nodes[ni];
          if (!walkIds.has(n.id) && n.y > originY + FLAT_TOL) {
            dropNodeIds.add(n.id);
            addsLowerNode = true;
          }
        }
        if (addsLowerNode) {
          links.push({ edgeX: side.edgeX, upperY: uNode.y, dropX, landY: dropRes.landY });
        }

        options.push({
          upperNodeId: uNode.id,
          upperY: uNode.y,
          edgeX: side.edgeX,
          standEdgeX: side.standEdgeX,
          dir: side.dir,
          dropX,
          landNodeId: dropRes.landNode.id,
          landY: dropRes.landY,
          upperWalkCost: dist[uNode.id] + Math.abs(side.standEdgeX - enterX[uNode.id]),
          postWalk
        });
      }
    }

    const floors = Array.from(dropNodeIds).map((id) => {
      const n = graph.nodes[id];
      return { x1: n.fx1, x2: n.fx2, y: n.y };
    });

    return { dist, prev, enterX, walkNodes, floors, links, options, failedEdges, firstFailure };
  }

  /**
   * Find path from (px, py) to clicked (tx, ty).
   * v3.0 Rules:
   * 1. Clicking blank space or inactive room's ghost outline -> does NOT trigger walk.
   * 2. Clicking walk-reachable surface in current room -> normal walk (including stairs).
   * 3. Clicking visible LOWER platform (strictly below startNode.y) in current room -> at most 1 active drop,
   *    using the exact same drop enumeration as EditorChecks.inspect.
   *    A disconnected same-height staircase elsewhere does NOT suppress dropping onto the lower target!
   * 4. Clicking same-height cliff across gap / blocked doorway / higher cliff -> walk to nearest safe brink.
   */
  function planWalkPath(graph, state, level, px, py, tx, ty) {
    const startNode = findStandingNode(graph, px, py, 8);
    if (!startNode) {
      return { ok: false, waypoints: [], blockedReason: "当前脚下未处于稳固路面" };
    }

    // 1. Identify which visible node or surface in the CURRENT room was clicked
    let targetNode = null;
    let bestClickScore = Infinity;
    for (const n of graph.nodes) {
      const clampedX = Math.max(n.fx1, Math.min(n.fx2, tx));
      const dx = Math.abs(tx - clampedX);
      const dy = Math.abs(ty - n.y);
      if (tx >= n.sx1 - 20 && tx <= n.sx2 + 20 && ty >= n.y - 56 && ty <= n.y + 36) {
        const score = dy + dx * 0.5;
        if (score < bestClickScore) {
          bestClickScore = score;
          targetNode = n;
        }
      }
    }

    const clickedRawSurface =
      targetNode !== null ||
      graph.raw.some((s) => tx >= s.x1 - 16 && tx <= s.x2 + 16 && Math.abs(ty - s.y) <= 36);

    if (!clickedRawSurface) {
      return {
        ok: false,
        ignored: true,
        waypoints: [],
        blockedReason: "未点中当前场景可见路面"
      };
    }

    // 2. Shared walk & single-drop reachability search
    const search = computeSingleDropPreview(graph, state, level, startNode, px);
    const { dist, prev, enterX } = search;

    // 3. Case A: Clicked targetNode is reachable by normal walking!
    if (targetNode && dist[targetNode.id] < Infinity) {
      const destX = Math.max(targetNode.fx1, Math.min(targetNode.fx2, tx));
      const waypoints = reconstructWaypoints(graph, startNode.id, px, targetNode.id, destX, prev);
      return {
        ok: true,
        reachable: true,
        activeDrop: false,
        waypoints,
        destX,
        destY: targetNode.y,
        blockedMarker: null,
        dropCue: null
      };
    }

    // 4. Case B: Clicked a visible LOWER platform (strictly below startNode.y) -> single Active Drop
    const maxReachableY = search.walkNodes.reduce((acc, n) => Math.max(acc, n.y), -Infinity);

    if (targetNode && targetNode.y > startNode.y + FLAT_TOL) {
      const destX = Math.max(targetNode.fx1, Math.min(targetNode.fx2, tx));
      const candidates = [];
      let bestFailure = search.firstFailure;

      for (const opt of search.options) {
        if (targetNode.y <= opt.upperY + FLAT_TOL) continue;
        if (opt.postWalk.dist[targetNode.id] === Infinity) {
          const distToTarget = Math.hypot(opt.dropX - destX, opt.landY - targetNode.y);
          if (!bestFailure || distToTarget < (bestFailure.score ?? Infinity)) {
            bestFailure = {
              x: opt.dropX,
              y: opt.landY,
              kind: "obstructed_drop",
              reason: "落点与所点下层平台未连通",
              score: distToTarget
            };
          }
          continue;
        }

        const lowerWalkCost =
          opt.postWalk.dist[targetNode.id] + Math.abs(destX - opt.postWalk.enterX[targetNode.id]);
        const totalWalk = opt.upperWalkCost + FOOT_W + lowerWalkCost;
        const landDist = Math.hypot(opt.dropX - destX, opt.landY - targetNode.y);

        candidates.push({
          ...opt,
          landDist,
          totalWalk
        });
      }

      if (candidates.length > 0) {
        candidates.sort((a, b) => {
          if (Math.abs(a.landDist - b.landDist) > 0.5) return a.landDist - b.landDist;
          return a.totalWalk - b.totalWalk;
        });
        const best = candidates[0];
        const upperWps = reconstructWaypoints(graph, startNode.id, px, best.upperNodeId, best.standEdgeX, prev, true);
        const lowerWps = reconstructWaypoints(
          graph,
          best.landNodeId,
          best.dropX,
          targetNode.id,
          destX,
          best.postWalk.prev,
          true
        );
        const waypoints = [
          ...upperWps,
          { x: best.dropX, y: best.upperY, kind: "stepOut", edgeX: best.edgeX },
          { x: best.dropX, y: best.landY, kind: "fall" },
          ...lowerWps
        ];
        return {
          ok: true,
          reachable: true,
          activeDrop: true,
          waypoints,
          destX,
          destY: targetNode.y,
          blockedMarker: null,
          dropCue: {
            edgeX: best.edgeX,
            upperY: best.upperY,
            dropX: best.dropX,
            landY: best.landY
          }
        };
      }

      // If target is strictly below ALL reachable platforms and no drop route exists,
      // walk to the nearest open edge facing the target and emit a persistent vertical
      // dashed drop-fail cue showing exactly why it cannot drop cleanly.
      if (targetNode.y > maxReachableY + FLAT_TOL) {
        const edgeCandidates = [];
        for (const fe of search.failedEdges || []) {
          if (fe.upperY >= targetNode.y - FLAT_TOL) continue;
          const towardBonus = (destX - fe.edgeX) * fe.dir >= 0 ? 0 : 120;
          edgeCandidates.push({
            upperNodeId: fe.upperNodeId,
            upperY: fe.upperY,
            edgeX: fe.edgeX,
            standEdgeX: fe.standEdgeX,
            dropX: fe.dropX,
            endY:
              fe.kind === "gap"
                ? Math.min(Optics.LOGIC_H - 16, targetNode.y)
                : Math.min(Optics.LOGIC_H - 16, fe.hazardPoint ? fe.hazardPoint.y : targetNode.y),
            kind: fe.kind,
            reason: fe.reason,
            score: Math.abs(fe.edgeX - destX) + towardBonus
          });
        }
        for (const opt of search.options) {
          if (targetNode.y <= opt.upperY + FLAT_TOL) continue;
          if (opt.postWalk.dist[targetNode.id] !== Infinity) continue;
          const towardBonus = (destX - opt.edgeX) * (opt.dir || (opt.dropX >= opt.edgeX ? 1 : -1)) >= 0 ? 0 : 120;
          edgeCandidates.push({
            upperNodeId: opt.upperNodeId,
            upperY: opt.upperY,
            edgeX: opt.edgeX,
            standEdgeX: opt.standEdgeX,
            dropX: opt.dropX,
            endY: opt.landY,
            kind: "obstructed_drop",
            reason: "落点与所点下层平台未连通",
            score: Math.hypot(opt.dropX - destX, opt.landY - targetNode.y) + towardBonus
          });
        }

        if (edgeCandidates.length > 0) {
          edgeCandidates.sort((a, b) => a.score - b.score);
          const pick = edgeCandidates[0];
          const movesCloser = Math.abs(pick.edgeX - destX) < Math.abs(px - destX) - 1e-3;
          const alreadyNearEdge = Math.abs(pick.edgeX - px) <= 64;
          if (!movesCloser && !alreadyNearEdge) {
            const marker = bestFailure || {
              x: tx,
              y: targetNode.y,
              kind: "obstructed_drop",
              reason: "无法落到该下层平台（边缘或下落通道受阻）"
            };
            return {
              ok: true,
              reachable: false,
              activeDrop: false,
              stayedInPlace: true,
              waypoints: [],
              destX: px,
              destY: py,
              blockedMarker: marker,
              dropCue: null,
              dropFailCue: null
            };
          }
          const upperWps = reconstructWaypoints(
            graph,
            startNode.id,
            px,
            pick.upperNodeId,
            pick.standEdgeX,
            prev,
            false
          );
          const moved =
            upperWps.length > 1 ||
            (upperWps.length === 1 && Math.hypot(upperWps[0].x - px, upperWps[0].y - py) > 0.5);
          return {
            ok: true,
            reachable: false,
            activeDrop: false,
            stayedInPlace: !moved,
            waypoints: moved ? upperWps : [],
            destX: pick.standEdgeX,
            destY: pick.upperY,
            blockedMarker: {
              x: pick.dropX,
              y: pick.endY,
              kind: pick.kind,
              reason: pick.reason
            },
            dropCue: null,
            dropFailCue: {
              edgeX: pick.edgeX,
              upperY: pick.upperY,
              dropX: pick.dropX,
              endY: pick.endY,
              kind: pick.kind,
              reason: pick.reason
            }
          };
        }

        const marker = bestFailure || {
          x: tx,
          y: targetNode.y,
          kind: "obstructed_drop",
          reason: "无法落到该下层平台（边缘或下落通道受阻）"
        };
        return {
          ok: true,
          reachable: false,
          activeDrop: false,
          stayedInPlace: true,
          waypoints: [],
          destX: px,
          destY: py,
          blockedMarker: marker,
          dropCue: null,
          dropFailCue: null
        };
      }
    }

    // Check if player clicked on a raw lower platform that was too narrow (<16px) or low-headroom to form a targetNode
    if (!targetNode) {
      const rawBelow = graph.raw.find(
        (s) => tx >= s.x1 - 12 && tx <= s.x2 + 12 && Math.abs(ty - s.y) <= 30 && s.y > maxReachableY + FLAT_TOL
      );
      if (rawBelow) {
        const narrow = rawBelow.x2 - rawBelow.x1 + 1e-4 < MIN_TREAD_W;
        return {
          ok: true,
          reachable: false,
          activeDrop: false,
          stayedInPlace: true,
          waypoints: [],
          destX: px,
          destY: py,
          blockedMarker: {
            x: Math.max(rawBelow.x1, Math.min(rawBelow.x2, tx)),
            y: rawBelow.y,
            kind: narrow ? "narrow_ledge" : "low_ceiling",
            reason: narrow ? "下层落台宽度不足 16px，无法站稳" : "下层落台净空不足 46px"
          },
          dropCue: null
        };
      }
    }

    // 5. Case C: Same-height disconnected cliff / low doorway / higher cliff -> walk to closest reachable safe brink
    let bestStop = null;
    for (let i = 0; i < graph.nodes.length; i++) {
      if (dist[i] === Infinity) continue;
      const n = graph.nodes[i];
      const candidates = [n.fx1, n.fx2, Math.max(n.fx1, Math.min(n.fx2, tx))];
      for (const cx of candidates) {
        const euclid = Math.hypot(cx - tx, n.y - ty);
        const pathLen = dist[i] + Math.abs(cx - enterX[i]);
        if (
          !bestStop ||
          euclid < bestStop.euclid - 0.5 ||
          (Math.abs(euclid - bestStop.euclid) <= 0.5 &&
            (pathLen < bestStop.pathLen - 0.5 || (Math.abs(pathLen - bestStop.pathLen) <= 0.5 && i < bestStop.nodeId)))
        ) {
          bestStop = { nodeId: i, x: cx, y: n.y, euclid, pathLen };
        }
      }
    }

    const waypoints = reconstructWaypoints(graph, startNode.id, px, bestStop.nodeId, bestStop.x, prev);
    const stopNode = graph.nodes[bestStop.nodeId];
    const dir = tx >= bestStop.x ? 1 : -1;
    const brinkEdgeX = dir > 0 ? stopNode.sx2 : stopNode.sx1;
    const blockedMarker = diagnoseBlockedReason(brinkEdgeX, bestStop.y, dir, state, level);

    return {
      ok: true,
      reachable: false,
      activeDrop: false,
      waypoints,
      destX: bestStop.x,
      destY: bestStop.y,
      blockedMarker,
      dropCue: null
    };
  }

  function reconstructWaypoints(graph, startId, startX, targetId, destX, prev, omitZero = false) {
    const chain = [];
    let cur = targetId;
    while (cur !== startId && prev[cur]) {
      chain.push({ nodeId: cur, info: prev[cur] });
      cur = prev[cur].fromId;
    }
    chain.reverse();

    const pts = [];
    let cx = startX;
    let cy = graph.nodes[startId].y;

    for (const item of chain) {
      const e = item.info.edge;
      const nextNode = graph.nodes[item.nodeId];
      if (Math.abs(e.fromX - cx) > 0.25) {
        pts.push({ x: e.fromX, y: cy, kind: "walk" });
      }
      pts.push({ x: e.toX, y: nextNode.y, kind: e.kind });
      cx = e.toX;
      cy = nextNode.y;
    }

    if (Math.abs(destX - cx) > 0.25 || (!omitZero && pts.length === 0)) {
      pts.push({ x: destX, y: cy, kind: "walk" });
    }
    return pts;
  }

  function diagnoseBlockedReason(edgeX, y, dir, state, level) {
    const probeX = edgeX + dir * 6;
    const hasFloorAhead = Optics.isSolidScreen(probeX, y + 2, state, level);
    const hasWallLow = Optics.isSolidScreen(probeX, y - 12, state, level);
    const hasCeilingLow = !hasWallLow && !columnHasClearance(probeX, y, state, level);

    if (hasFloorAhead && hasCeilingLow) {
      let lo = 0;
      let hi = CLEARANCE_H;
      for (let j = 0; j < 16; ++j) {
        const mid = (lo + hi) / 2;
        if (Optics.isVerticalColumnBlocked(probeX, y - mid, y, state, level)) hi = mid;
        else lo = mid;
      }
      const h = Math.round(lo * 10) / 10;
      return {
        x: probeX,
        y: y - h,
        kind: "low_ceiling",
        reason: `门洞或梁底净空不足 (${h}px < ${CLEARANCE_H}px)`
      };
    }
    if (hasWallLow) {
      return {
        x: edgeX,
        y: y - 20,
        kind: "high_step",
        reason: "前方石坎过高 (> 18px)"
      };
    }
    return {
      x: edgeX,
      y,
      kind: "gap",
      reason: "前方断口未接通"
    };
  }

  return {
    PLAYER_H,
    CLEARANCE_H,
    FOOT_W,
    HALF_FOOT,
    MIN_TREAD_W,
    FLAT_TOL,
    STEP_MAX,
    extractRawSurfaces,
    mergeCoElevationTreads,
    columnHasClearance,
    bodyBoxClearAt,
    buildNavGraph,
    findStandingNode,
    resolveFootSupport,
    hasRawFootTreadAt,
    traceVerticalDrop,
    computeDijkstra,
    computeSingleDropPreview,
    planWalkPath
  };
});
