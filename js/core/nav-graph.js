// Pure Analytical 1D Navigation Graph, Rim Seam Snap & Pathfinding (Zero DOM/Canvas dependencies)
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
  const LADDER_MIN_W = 14;
  const LADDER_END_TOL = 14;

  // ---------------- 1D Interval Set Utilities ----------------
  function intersect1D(a, b) {
    const lo = Math.max(a[0], b[0]);
    const hi = Math.min(a[1], b[1]);
    return hi - lo > 1e-4 ? [lo, hi] : null;
  }

  function subtract1D(intervals, cut) {
    if (!cut) return intervals;
    const out = [];
    for (let i = 0; i < intervals.length; i++) {
      const iv = intervals[i];
      if (cut[1] <= iv[0] + 1e-4 || cut[0] >= iv[1] - 1e-4) {
        out.push(iv);
      } else {
        if (cut[0] - iv[0] > 1e-4) out.push([iv[0], cut[0]]);
        if (iv[1] - cut[1] > 1e-4) out.push([cut[1], iv[1]]);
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
    const screenSpan = [0, Optics.LOGIC_W];

    for (let i = 0; i < solids.length; i++) {
      const r = solids[i];
      if (r.disabled || r.nonWalkable) continue;
      const rx1 = r.x;
      const rx2 = r.x + r.w;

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
            raw.push({ x1: iv[0], x2: iv[1], y: Y, layer: "base", effM: 1, sourceId: r.id, baseY: r.y });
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
                baseY: y0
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
                baseY: y0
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
                baseY: y0
              });
            }
          }
        }
      }
    }

    return raw;
  }

  // ---------------- Co-Elevation Merging & Clearance Carving ----------------
  function columnHasClearance(x, y, state, level) {
    // Check that just below y is solid (actual support) and [y - 46, y - 0.5] is completely free of solids!
    // Exact check at critical vertical offsets (inclusive of exact 46px clearance per Spec: 净空恰 46 合格)
    const probes = [0.6, 4, 10, 17, 24, 31, 38, 45.6];
    for (let i = 0; i < probes.length; i++) {
      if (Optics.isSolidScreen(x, y - probes[i], state, level)) {
        return false;
      }
    }
    return true;
  }

  function bodyBoxClearAt(px, py, state, level) {
    const xs = [px - HALF_FOOT + 0.35, px - 4, px, px + 4, px + HALF_FOOT - 0.35];
    for (let i = 0; i < xs.length; i++) {
      if (!columnHasClearance(xs[i], py, state, level)) return false;
    }
    return true;
  }

  /**
   * Merge co-elevation touching raw segments FIRST (per Spec: 同高相接的支撑先合并再量宽),
   * then carve out blocked-clearance columns to produce exposed walkable treads and standing nodes.
   */
  function buildNavGraph(state, level, focusX = null) {
    const raw = extractRawSurfaces(state, level);

    // Group and merge segments whose Y differs by only by floating-point roundoff and whose X intervals touch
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

    // Second pass in case growing m.x2 bridged two clusters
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

    const nodes = [];
    const blockedIntervals = []; // For G-key debug overlay (red ceiling/doorway blocked bands)

    const STEP_SAMPLE = 1.0;
    for (let tIdx = 0; tIdx < mergedTreads.length; tIdx++) {
      const tr = mergedTreads[tIdx];
      const totalLen = tr.x2 - tr.x1;
      if (totalLen < 2) continue;

      // Carve into exposed clear sub-treads (every column clear of 46px overhead solids)
      const count = Math.max(2, Math.ceil(totalLen / STEP_SAMPLE));
      // During a swept drag only the support under the feet is queried.
      // Keep the original sample positions. Rebuild the full graph before
      // exposing the new frame to pathfinding, snap previews or rendering.
      let first = 0, last = count;
      if (focusX !== null) {
        const margin = 2 * MIN_TREAD_W;
        first = Math.max(0, Math.floor((focusX - margin - tr.x1) * count / totalLen));
        last = Math.min(count, Math.ceil((focusX + margin - tr.x1) * count / totalLen));
        if (first >= last) continue;
      }
      const endX = last === count ? tr.x2 : tr.x1 + (totalLen * last) / count;
      let runStart = null;
      let blockStart = null;

      for (let k = first; k <= last; k++) {
        const x = k === count ? tr.x2 : tr.x1 + (totalLen * k) / count;
        // Probe slightly inside segment endpoints so vertical walls touching x1/x2 don't falsely clip endpoints
        const probeX = Math.max(tr.x1 + 0.25, Math.min(tr.x2 - 0.25, x));
        const clear = columnHasClearance(probeX, tr.y, state, level);

        if (clear) {
          if (runStart === null) runStart = x;
          if (blockStart !== null) {
            if (x - blockStart >= 2) {
              blockedIntervals.push({ x1: blockStart, x2: x, y: tr.y });
            }
            blockStart = null;
          }
        } else {
          if (blockStart === null) blockStart = x;
          if (runStart !== null) {
            emitNodeIfWideEnough(runStart, x, tr, nodes, state, level);
            runStart = null;
          }
        }
      }
      if (runStart !== null) {
        emitNodeIfWideEnough(runStart, endX, tr, nodes, state, level);
      }
      if (blockStart !== null && endX - blockStart >= 2) {
        blockedIntervals.push({ x1: blockStart, x2: endX, y: tr.y });
      }
    }

    // Stable deterministic sort
    nodes.sort((a, b) => (Math.abs(a.sx1 - b.sx1) > 0.5 ? a.sx1 - b.sx1 : a.y - b.y));
    nodes.forEach((n, idx) => {
      n.id = idx;
      n.edges = [];
    });

    // Connect adjacent nodes (Flat Seams <= 6px & physical risers up to 18px)
    const activeSeams = [];
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const A = nodes[i];
        const B = nodes[j];
        const dy = Math.abs(A.y - B.y);
        if (dy > STEP_MAX + EPS) continue;

        const [leftNode, rightNode] = A.sx1 <= B.sx1 ? [A, B] : [B, A];
        if (rightNode.sx1 - leftNode.sx2 > EPS && dy <= FLAT_TOL) continue;

        // Only a real, same-layer solid edge qualifies as a riser. The lower
        // tread must extend to that edge even if headroom sampling trimmed it.
        let joinX = (leftNode.sx2 + rightNode.sx1) / 2;
        if (dy > FLAT_TOL) {
          const upper = A.y < B.y ? A : B;
          const lower = upper === A ? B : A;
          const edge = upper === leftNode ? upper.sx2 : upper.sx1;
          if (Math.abs(leftNode.sx2 - rightNode.sx1) > STEP_SAMPLE + EPS) continue;
          const covers = part => part.x1 <= edge + EPS && part.x2 >= edge - EPS;
          const riser = upper.parts.some(top => covers(top) &&
            lower.parts.some(bottom => covers(bottom) && bottom.layer === top.layer &&
              bottom.sourceId !== top.sourceId));
          if (!riser) continue;
          joinX = edge;
        } else if (leftNode.sx2 - rightNode.sx1 > EPS) {
          joinX = rightNode.sx1;
        }

        // Swept headroom check across the transition [joinX - 8, joinX + 8] at upper elevation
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

    // Also record internal optical-rim seams inside already-merged flat nodes (for gold star feedback!)
    const rimConnections = detectLiveRimConnections(nodes, state);

    return { nodes, raw, blockedIntervals, activeSeams, rimConnections };
  }

  function emitNodeIfWideEnough(sx1, sx2, tr, nodes, state, level) {
    const exposedW = sx2 - sx1;
    if (exposedW + EPS < MIN_TREAD_W) return; // Enforces 16px minimum tread width!

    // Valid foot-center range [fx1, fx2]
    let fx1 = sx1 + HALF_FOOT;
    let fx2 = sx2 - HALF_FOOT;
    if (fx2 < fx1) {
      const mid = (sx1 + sx2) * 0.5;
      fx1 = mid;
      fx2 = mid;
    }

    // Refine endpoints to guarantee bodyBoxClearAt
    while (fx1 < fx2 && !bodyBoxClearAt(fx1, tr.y, state, level)) fx1 += 0.5;
    while (fx2 > fx1 && !bodyBoxClearAt(fx2, tr.y, state, level)) fx2 -= 0.5;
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

  /**
   * Detect points where a live-lens rim boundary actively joins an inner surface and an outer surface
   */
  function detectLiveRimConnections(nodes, state) {
    const lens = state.lens;
    if (!Optics.isLiveActive(lens)) return [];
    const stars = [];

    for (const n of nodes) {
      const chord = Optics.circleChordAtY(lens.x, lens.y, lens.r, n.y);
      if (!chord) continue;
      for (const rimX of chord) {
        // If a continuous walkable node spans cleanly across rimX (both inside & outside covered >= 6px)
        if (rimX > n.sx1 + 4 && rimX < n.sx2 - 4) {
          stars.push({ x: rimX, y: n.y, exact: true });
        }
      }
    }
    // Also check cross-node flat seams sitting right on the live lens rim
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

  // ---------------- Standing Support & Pathfinding ----------------
  function findStandingNode(graph, px, py, yTol = 6.5) {
    let best = null;
    let bestDy = Infinity;
    for (const n of graph.nodes) {
      const dy = Math.abs(n.y - py);
      if (dy <= yTol && px >= n.fx1 - EPS && px <= n.fx2 + EPS) {
        if (dy < bestDy) {
          bestDy = dy;
          best = n;
        }
      }
    }
    return best;
  }

  /**
   * Find path from (px, py) to clicked (tx, ty).
   * If target is unreachable, walk to the reachable safe brink closest in straight-line distance to (tx, ty).
   */
  function planWalkPath(graph, state, level, px, py, tx, ty) {
    const startNode = findStandingNode(graph, px, py, 8);
    if (!startNode) {
      return { ok: false, waypoints: [], blockedReason: "当前脚下未处于稳固路面" };
    }

    // 1. Identify which node the user clicked (if any)
    let targetNode = null;
    let bestClickScore = Infinity;
    for (const n of graph.nodes) {
      const clampedX = Math.max(n.fx1, Math.min(n.fx2, tx));
      const dx = Math.abs(tx - clampedX);
      const dy = Math.abs(ty - n.y);
      // Comfortable click hit band around visible road
      if (tx >= n.sx1 - 24 && tx <= n.sx2 + 24 && dy <= 54) {
        const score = dy + dx * 0.5;
        if (score < bestClickScore) {
          bestClickScore = score;
          targetNode = n;
        }
      }
    }

    // 2. Dijkstra from startNode across reachable component
    const dist = new Array(graph.nodes.length).fill(Infinity);
    const prev = new Array(graph.nodes.length).fill(null);
    const enterX = new Array(graph.nodes.length).fill(px);
    const visited = new Array(graph.nodes.length).fill(false);

    dist[startNode.id] = 0;

    for (let step = 0; step < graph.nodes.length; step++) {
      let u = -1;
      let bestD = Infinity;
      for (let i = 0; i < graph.nodes.length; i++) {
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

    // 3. Case A: Clicked targetNode is reachable!
    if (targetNode && dist[targetNode.id] < Infinity) {
      const destX = Math.max(targetNode.fx1, Math.min(targetNode.fx2, tx));
      const waypoints = reconstructWaypoints(graph, startNode.id, px, targetNode.id, destX, prev);
      return {
        ok: true,
        reachable: true,
        waypoints,
        destX,
        destY: targetNode.y,
        blockedMarker: null
      };
    }

    // 4. Case B: Target unreachable -> choose reachable brink endpoint minimizing Euclidean distance to (tx, ty)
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
      waypoints,
      destX: bestStop.x,
      destY: bestStop.y,
      blockedMarker
    };
  }

  function reconstructWaypoints(graph, startId, startX, targetId, destX, prev) {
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
      if (Math.abs(e.fromX - cx) > 0.5) {
        pts.push({ x: e.fromX, y: cy, kind: "walk" });
      }
      pts.push({ x: e.toX, y: nextNode.y, kind: e.kind });
      cx = e.toX;
      cy = nextNode.y;
    }

    if (Math.abs(destX - cx) > 0.5 || pts.length === 0) {
      pts.push({ x: destX, y: cy, kind: "walk" });
    }
    return pts;
  }

  function diagnoseBlockedReason(edgeX, y, dir, state, level) {
    const probeX = edgeX + dir * 6;
    // Check if there is floor right ahead but low ceiling (dwarf doorway!)
    const hasFloorAhead = Optics.isSolidScreen(probeX, y + 2, state, level);
    const hasWallLow = Optics.isSolidScreen(probeX, y - 12, state, level);
    const hasCeilingLow = !hasWallLow && !columnHasClearance(probeX, y, state, level);

    if (hasFloorAhead && hasCeilingLow) {
      // Measure the boundary, not the count of integer air samples.
      let lo = 0, hi = CLEARANCE_H;
      for (let j = 0; j < 16; ++j) {
        const mid = (lo + hi) / 2;
        if (Optics.isSolidScreen(probeX, y - mid, state, level)) hi = mid;
        else lo = mid;
      }
      const h = Math.round(hi * 10) / 10;
      return {
        x: probeX,
        y: y - h,
        kind: "low_ceiling",
        reason: `拱门净空不足 (${h}px < ${CLEARANCE_H}px)`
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
      x: edgeX + dir * 4,
      y,
      kind: "gap",
      reason: "前方断崖未接通"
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
    columnHasClearance,
    bodyBoxClearAt,
    buildNavGraph,
    findStandingNode,
    planWalkPath
  };
});
