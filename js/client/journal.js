// Nine-Page Apprentice Notebook (3A + 3B): Real Clear Records & Minimalist Architectural Sketches
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root, require("../core/world-state.js"));
  } else {
    root.OA = root.OA || {};
    root.OA.Journal = factory(root, root.OA.WorldState);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (root, WorldState) {
  "use strict";

  const STORAGE_KEY = "oa-journal-v1";
  const SCHEMA_VERSION = 1;
  const LAST_PAGE_KEY = "last-page";

  const PAGES = [
    {
      key: "first-sight",
      id: "1-1-first",
      chapter: 1,
      chapterTitle: "第一章 · 消失的边界",
      title: "1-1 初见",
      caption: "中墩两侧的断桥，在镜里接上了。"
    },
    {
      key: "against-the-lens",
      id: "1-2-reverse",
      chapter: 1,
      chapterTitle: "第一章 · 消失的边界",
      title: "1-2 逆行",
      caption: "镜子往前移，脚下的石板带着人往回走。"
    },
    {
      key: "tower-vanishing-floor",
      id: "1-3-tower",
      chapter: 1,
      chapterTitle: "第一章 · 消失的边界",
      title: "1-3 消失的楼层",
      caption: "收起镜子，消失的屋顶又回到了脚下。"
    },
    {
      key: "second-stone",
      id: "2-1-stone",
      chapter: 2,
      chapterTitle: "第二章 · 重叠的世界",
      title: "2-1 第二块石头",
      caption: "头顶的原板，在脚下缩成了另一块石头。"
    },
    {
      key: "long-bridge-underpass",
      id: "2-2-bridge",
      chapter: 2,
      chapterTitle: "第二章 · 重叠的世界",
      title: "2-2 长桥的下半生",
      caption: "移开挡路的石舌，底下的门廊才露出来。"
    },
    {
      key: "door-once-passed",
      id: "2-3-door",
      chapter: 2,
      chapterTitle: "第二章 · 重叠的世界",
      title: "2-3 门曾经来过",
      caption: "回头才认出，路过的那扇小门就在身后。"
    },
    {
      key: "halfway-lift",
      id: "3-1-lift",
      chapter: 3,
      chapterTitle: "第三章 · 尺度的秘密",
      title: "3-1 半程升降台",
      caption: "先借缩小的短板升一半，再换镜抬上去。"
    },
    {
      key: "paper-reverse",
      id: "3-2-paper",
      chapter: 3,
      chapterTitle: "第三章 · 尺度的秘密",
      title: "3-2 纸的背面",
      caption: "翻到纸背，把正反两面的断口同时接上。"
    },
    {
      key: "last-page",
      id: "3-3-finale",
      chapter: 3,
      chapterTitle: "第三章 · 尺度的秘密",
      title: "3-3 最后一页",
      caption: ""
    }
  ];

  const PAGE_BY_KEY = new Map();
  const PAGE_BY_ID = new Map();
  PAGES.forEach((p, idx) => {
    p.index = idx;
    PAGE_BY_KEY.set(p.key, p);
    PAGE_BY_ID.set(p.id, p);
  });

  const VARIANT_META = {
    "door-descends": {
      short: "门降下来",
      title: "让门降下来",
      quote: "中庭没动，门在镜里落到了脚边。"
    },
    "court-rises": {
      short: "人升上去",
      title: "让自己升上去",
      quote: "门还在高台上，你抬起中庭走了上去。"
    },
    custom: {
      short: "另一种走法",
      title: "另一种走法",
      quote: "你用另一种摆法走到了门口。"
    },
    legacy: {
      short: "已通关",
      title: "最后一页",
      quote: "再通一次这一关，这里会记下你走出的画面。"
    }
  };

  let memoryStore = { version: SCHEMA_VERSION, entries: {} };

  function loadStore(overrideStore) {
    if (overrideStore && typeof overrideStore === "object" && overrideStore.entries) {
      return overrideStore;
    }
    try {
      const raw = root.localStorage && root.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && parsed.entries && typeof parsed.entries === "object") {
          memoryStore = { version: SCHEMA_VERSION, entries: parsed.entries };
          return memoryStore;
        }
      }
    } catch (_e) {
      // Fall back to in-memory store when storage is unavailable or corrupted.
    }
    return memoryStore;
  }

  function saveStore(store) {
    memoryStore = store;
    try {
      if (root.localStorage) {
        root.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
      }
    } catch (_e) {
      // Never block gameplay if storage write fails.
    }
  }

  function resolvePageMeta(lvOrKey) {
    if (!lvOrKey) return null;
    if (typeof lvOrKey === "string") {
      return PAGE_BY_KEY.get(lvOrKey) || PAGE_BY_ID.get(lvOrKey) || null;
    }
    const candidates = [lvOrKey.editorSourceKey, lvOrKey.key, lvOrKey.id];
    for (const c of candidates) {
      if (!c) continue;
      const hit = PAGE_BY_KEY.get(c) || PAGE_BY_ID.get(c);
      if (hit) return hit;
    }
    return null;
  }

  function isLastPageLevel(lv) {
    const page = resolvePageMeta(lv);
    return !!(page && page.key === LAST_PAGE_KEY);
  }

  function getPages() {
    return PAGES.slice();
  }

  function round1(n) {
    return Math.round((Number(n) || 0) * 10) / 10;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  /**
   * Builds a compact victory summary strictly from real victory physics:
   * matched goal threshold (live vs base), foot support, and active lens.
   * Works for all 9 formal pages without guessing from steps or clicks.
   */
  function captureClearSummary(state, lv) {
    const page = resolvePageMeta(lv);
    if (!state || !lv || !page) return null;
    const matched =
      WorldState && typeof WorldState.matchVictoryThreshold === "function"
        ? WorldState.matchVictoryThreshold(state, lv)
        : null;
    const goal = lv.goal || { x: 0, y: 0 };
    const door = matched
      ? {
          x: round1(matched.x),
          y: round1(matched.y),
          scale: round1(matched.scale),
          layer: matched.layer === "live" ? "live" : "base"
        }
      : {
          x: round1(goal.x),
          y: round1(goal.y),
          scale: 1,
          layer: "base"
        };

    const sup = state.player && state.player.support;
    const support = {
      id: sup ? String(sup.sourceId || "") : "",
      layer: sup && sup.layer === "live" ? "live" : "base",
      terrain: sup && sup.terrain === "platform" ? "platform" : "fixed"
    };
    const L = state.lens || { inRack: true, x: 0, y: 0, r: 200, m: 2 };
    const lens = {
      inRack: !!L.inRack,
      x: round1(L.x),
      y: round1(L.y),
      r: round1(L.r || 200),
      m: round1(L.m || 2)
    };

    let variant = "cleared";
    if (page.key === LAST_PAGE_KEY) {
      variant = "custom";
      if (door.layer === "live" && door.y > goal.y + 8) {
        variant = "door-descends";
      } else if (door.layer === "base" && Math.abs(door.y - goal.y) <= 8) {
        variant = "court-rises";
      }
    }

    return {
      v: SCHEMA_VERSION,
      key: page.key,
      variant,
      door,
      goal: { x: round1(goal.x), y: round1(goal.y) },
      player: {
        x: round1(state.player.x),
        y: round1(state.player.y),
        facing: state.player.facing < 0 ? -1 : 1
      },
      support,
      lens,
      room: state.room ? 1 : 0,
      at: Date.now()
    };
  }

  function captureEndingSummary(state, lv) {
    if (!isLastPageLevel(lv)) return null;
    return captureClearSummary(state, lv);
  }

  function recordClear(state, lv) {
    const summary = captureClearSummary(state, lv);
    if (!summary) return null;
    const store = loadStore();
    const key = summary.key;
    if (!store.entries[key] || typeof store.entries[key] !== "object") {
      store.entries[key] = { latest: summary.variant, variants: {} };
    }
    const bucket = store.entries[key];
    if (!bucket.variants || typeof bucket.variants !== "object") bucket.variants = {};
    // Deduplicate by (level key, composition variant); 3-3 retains both endings independently.
    bucket.variants[summary.variant] = summary;
    bucket.latest = summary.variant;
    saveStore(store);
    return summary;
  }

  function recordEnding(state, lv) {
    if (!isLastPageLevel(lv)) return null;
    return recordClear(state, lv);
  }

  function getPageRecord(keyOrLv, overrideStore) {
    const page = resolvePageMeta(keyOrLv);
    if (!page) return { latest: null, variants: {}, order: [] };
    const store = loadStore(overrideStore);
    const bucket = store.entries && store.entries[page.key];
    if (!bucket || !bucket.variants) return { latest: null, variants: {}, order: [] };
    let order;
    if (page.key === LAST_PAGE_KEY) {
      order = ["door-descends", "court-rises", "custom"].filter((k) => !!bucket.variants[k]);
    } else {
      order = Object.keys(bucket.variants).filter((k) => !!bucket.variants[k]);
    }
    const latest = bucket.latest && bucket.variants[bucket.latest] ? bucket.latest : order[0] || null;
    return { latest, variants: bucket.variants, order };
  }

  function getLastPageRecord(overrideStore) {
    return getPageRecord(LAST_PAGE_KEY, overrideStore);
  }

  function isPageCleared(keyOrLv, clearedSet, overrideStore) {
    const page = resolvePageMeta(keyOrLv);
    if (!page) return false;
    if (clearedSet) {
      if (typeof clearedSet.has === "function") {
        if (clearedSet.has(page.key) || clearedSet.has(page.id)) return true;
      } else if (Array.isArray(clearedSet)) {
        if (clearedSet.includes(page.key) || clearedSet.includes(page.id)) return true;
      }
    }
    const rec = getPageRecord(page.key, overrideStore);
    return rec.order.length > 0;
  }

  function getBookSnapshot(clearedSet, overrideStore) {
    return PAGES.map((page) => {
      const rec = getPageRecord(page.key, overrideStore);
      const cleared = isPageCleared(page.key, clearedSet, overrideStore);
      return {
        ...page,
        cleared,
        latest: rec.latest,
        variants: rec.variants,
        order: rec.order
      };
    });
  }

  function getVariantMeta(variant) {
    return VARIANT_META[variant] || VARIANT_META.custom;
  }

  // ---------------- Shared Minimalist Architectural Drawing Primitives ----------------
  function drawStrokeSegment(ctx, x1, y1, x2, y2, frac) {
    if (frac <= 0) return null;
    const f = Math.min(1, frac);
    const ex = x1 + (x2 - x1) * f;
    const ey = y1 + (y2 - y1) * f;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    return { x: ex, y: ey };
  }

  function drawAnimatedRect(ctx, x, y, w, h, frac) {
    if (frac <= 0) return null;
    const f = Math.min(1, frac);
    if (f >= 0.999) {
      ctx.strokeRect(x, y, w, h);
      return { x, y };
    }
    const edges = [
      [x, y, x + w, y],
      [x + w, y, x + w, y + h],
      [x + w, y + h, x, y + h],
      [x, y + h, x, y]
    ];
    const perim = 2 * (w + h);
    let rem = f * perim;
    let tip = { x, y };
    for (const [ax, ay, bx, by] of edges) {
      const len = Math.hypot(bx - ax, by - ay);
      if (rem <= 0) break;
      const segFrac = Math.min(1, rem / Math.max(1e-4, len));
      tip = drawStrokeSegment(ctx, ax, ay, bx, by, segFrac) || tip;
      rem -= len;
    }
    return tip;
  }

  function drawHatchedBlock(ctx, x, y, w, h, opts, frac) {
    if (frac <= 0) return null;
    const o = opts || {};
    const f = Math.min(1, frac);
    ctx.save();
    if (f > 0.38 && o.fill) {
      ctx.fillStyle = o.fill;
      ctx.fillRect(x, y, w, h);
    }
    if (f > 0.55 && o.hatch) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.strokeStyle = o.hatch;
      ctx.lineWidth = 0.8;
      const step = o.step || 8;
      ctx.beginPath();
      for (let d = x - h; d <= x + w + h; d += step) {
        ctx.moveTo(d, y + h);
        ctx.lineTo(d + h, y);
      }
      ctx.stroke();
      ctx.restore();
    }
    ctx.strokeStyle = o.stroke || "#1a1917";
    ctx.lineWidth = o.lineWidth || 1.35;
    if (o.dash) ctx.setLineDash(o.dash);
    const tip = drawAnimatedRect(ctx, x, y, w, h, f);
    if (o.graphite && f > 0.85) {
      // Deterministic gentle graphite double-edge for Chapter 2 (no jitter)
      ctx.strokeStyle = "rgba(43, 42, 38, 0.24)";
      ctx.lineWidth = 0.85;
      ctx.strokeRect(x + 0.9, y + 0.6, w - 0.6, h - 0.4);
    }
    ctx.restore();
    return tip;
  }

  function drawSlab(ctx, x, y, w, h, opts, frac) {
    if (frac <= 0) return null;
    const o = opts || {};
    const f = Math.min(1, frac);
    ctx.save();
    if (f > 0.35) {
      ctx.fillStyle = o.fill || "#fffdf7";
      ctx.fillRect(x, y, w, h);
    }
    ctx.strokeStyle = o.stroke || "#1a1917";
    ctx.lineWidth = o.lineWidth || 1.5;
    const tip = drawAnimatedRect(ctx, x, y, w, h, f);
    if (f > 0.65) {
      const cap = Math.min(4.5, Math.max(2.5, w * 0.06));
      ctx.lineWidth = Math.max(1.0, (o.lineWidth || 1.5) * 0.78);
      ctx.beginPath();
      // Left & right endcaps
      ctx.moveTo(x + cap, y + 0.8);
      ctx.lineTo(x + cap, y + h - 0.8);
      ctx.moveTo(x + w - cap, y + 0.8);
      ctx.lineTo(x + w - cap, y + h - 0.8);
      // Notches (center or left-offset)
      const nFrac = o.notchPos != null ? o.notchPos : 0.5;
      const nx = x + w * nFrac;
      const gap = Math.max(3.5, Math.min(7, w * 0.08));
      if (o.notchStyle === "pair") {
        // Long + short pair (2-1 / 3-1)
        ctx.moveTo(nx - gap * 0.5, y + h);
        ctx.lineTo(nx - gap * 0.5, y + h * 0.32);
        ctx.moveTo(nx + gap * 0.5, y + h);
        ctx.lineTo(nx + gap * 0.5, y + h * 0.54);
      } else {
        // Three center ticks (Chapter 1)
        ctx.moveTo(nx - gap, y + h);
        ctx.lineTo(nx - gap, y + h * 0.58);
        ctx.moveTo(nx, y + h);
        ctx.lineTo(nx, y + h * 0.34);
        ctx.moveTo(nx + gap, y + h);
        ctx.lineTo(nx + gap, y + h * 0.58);
      }
      ctx.stroke();
    }
    if (o.graphite && f > 0.85) {
      ctx.strokeStyle = "rgba(43, 42, 38, 0.22)";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x + 1, y + h + 0.8);
      ctx.lineTo(x + w - 1, y + h + 0.5);
      ctx.stroke();
    }
    ctx.restore();
    return tip;
  }

  function drawSketchDoor(ctx, x, y, scale, style, frac) {
    if (frac <= 0) return null;
    const f = Math.min(1, frac);
    const w = 16 * scale;
    const h = 36 * scale;
    ctx.save();
    ctx.translate(x, y);
    if (style === "ghost") {
      ctx.strokeStyle = "rgba(62, 92, 118, 0.38)";
      ctx.lineWidth = 1.1;
      ctx.setLineDash([3, 3]);
    } else if (style === "distant") {
      ctx.fillStyle = "rgba(255, 248, 232, 0.48)";
      ctx.strokeStyle = "rgba(43, 42, 38, 0.55)";
      ctx.lineWidth = 1.15;
    } else {
      ctx.fillStyle = "rgba(255, 244, 214, 0.78)";
      ctx.strokeStyle = "#16202a";
      ctx.lineWidth = Math.max(1.2, Math.min(2.2, 1.55 * Math.sqrt(scale)));
    }

    ctx.beginPath();
    ctx.moveTo(-w, 0);
    ctx.lineTo(-w, -h * f);
    if (f > 0.35) {
      const archF = Math.min(1, (f - 0.35) / 0.35);
      ctx.arc(0, -h, w, Math.PI, Math.PI + Math.PI * archF);
    }
    if (f > 0.7) {
      const rightF = Math.min(1, (f - 0.7) / 0.3);
      ctx.lineTo(w, -h * (1 - rightF));
    }
    if (style !== "ghost" && f >= 0.98) {
      ctx.closePath();
      ctx.fill();
    }
    ctx.stroke();

    if (style !== "ghost" && f > 0.4) {
      ctx.setLineDash([]);
      ctx.lineWidth = Math.max(1.6, Math.min(2.7, 2.1 * Math.sqrt(scale)));
      const tF = Math.min(1, (f - 0.4) / 0.4);
      ctx.beginPath();
      ctx.moveTo(-(w + 2.5) * tF, -0.5);
      ctx.lineTo((w + 2.5) * tF, -0.5);
      ctx.stroke();
    }

    if (style !== "ghost" && f > 0.65) {
      const sF = Math.min(1, (f - 0.65) / 0.35);
      const rOuter = 9.5 * scale * sF;
      const rInner = 2.8 * scale * sF;
      ctx.save();
      ctx.translate(0, -23 * scale);
      ctx.fillStyle = style === "distant" ? "rgba(196, 132, 34, 0.55)" : "#c48422";
      ctx.strokeStyle = style === "distant" ? "rgba(43, 42, 38, 0.5)" : "#16202a";
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(0, -rOuter);
      ctx.lineTo(rInner, -rInner);
      ctx.lineTo(rOuter * 0.85, 0);
      ctx.lineTo(rInner, rInner);
      ctx.lineTo(0, rOuter);
      ctx.lineTo(-rInner, rInner);
      ctx.lineTo(-rOuter * 0.85, 0);
      ctx.lineTo(-rInner, -rInner);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    return { x: x + w, y: y - h * (1 - f) };
  }

  function drawSketchApprentice(ctx, x, y, facing, frac, scaleMul) {
    if (frac <= 0) return null;
    const f = Math.min(1, frac);
    const sc = scaleMul || 0.74;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sc, sc);
    ctx.strokeStyle = "#16202a";
    ctx.fillStyle = "#ffffff";
    ctx.lineWidth = 1.7;
    ctx.lineCap = "round";
    const legF = Math.min(1, f * 2.5);
    ctx.beginPath();
    ctx.moveTo(-2.4, -13);
    ctx.lineTo(-2.4 - 2.2 * legF, -13 + 13 * legF);
    ctx.moveTo(2.4, -13);
    ctx.lineTo(2.4 + 2.2 * legF, -13 + 13 * legF);
    ctx.stroke();
    if (f > 0.3) {
      const tf = Math.min(1, (f - 0.3) / 0.4);
      if (tf >= 0.95) ctx.fillRect(-5.5, -27.5, 11, 14.5);
      drawAnimatedRect(ctx, -5.5, -27.5, 11, 14.5, tf);
    }
    if (f > 0.65) {
      const hf = Math.min(1, (f - 0.65) / 0.35);
      ctx.beginPath();
      ctx.arc(0, -32, 4.1, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * hf);
      if (hf >= 0.95) ctx.fill();
      ctx.stroke();
      if (hf >= 0.92) {
        ctx.fillStyle = "#16202a";
        ctx.beginPath();
        ctx.arc((facing < 0 ? -1 : 1) * 1.9, -32, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    return { x, y: y - 34 * sc };
  }

  function drawPaperSheet(ctx, width, height, chapter) {
    ctx.save();
    ctx.clearRect(0, 0, width, height);
    if (chapter === 1) {
      // Chapter 1: Warm drafting paper with faint square grid
      ctx.fillStyle = "#fffdf6";
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = "rgba(155, 142, 118, 0.13)";
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      for (let gx = 20; gx < width; gx += 20) {
        ctx.moveTo(gx, 1);
        ctx.lineTo(gx, height - 1);
      }
      for (let gy = 20; gy < height; gy += 20) {
        ctx.moveTo(1, gy);
        ctx.lineTo(width - 1, gy);
      }
      ctx.stroke();
      ctx.strokeStyle = "#d5cebe";
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, width - 1, height - 1);
    } else if (chapter === 2) {
      // Chapter 2: Soft ivory graphite notebook sheet with faint margin line
      ctx.fillStyle = "#fcfaf2";
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = "rgba(128, 121, 106, 0.15)";
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(16, 12);
      ctx.lineTo(16, height - 12);
      ctx.moveTo(19, 12);
      ctx.lineTo(19, height - 12);
      ctx.stroke();
      ctx.strokeStyle = "#d1c9b7";
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, width - 1, height - 1);
    } else {
      // Chapter 3: Cool drafting blueprint paper with left ruler ticks
      ctx.fillStyle = "#fbfdff";
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = "#cbd6e1";
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, width - 1, height - 1);
      ctx.strokeStyle = "rgba(88, 134, 178, 0.34)";
      ctx.beginPath();
      ctx.moveTo(10, height - 14);
      ctx.lineTo(10, height - 54);
      for (let i = 0; i <= 5; i++) {
        const ty = height - 14 - i * 8;
        ctx.moveTo(10, ty);
        ctx.lineTo(10 + (i % 2 === 0 ? 4.5 : 2.8), ty);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawLensRim(ctx, lx, ly, lr, m, chapter, frac, dashedOnly) {
    if (frac <= 0) return null;
    const f = Math.min(1, frac);
    ctx.save();
    const rimColor =
      chapter === 3 ? "#1d4b75" : chapter === 2 ? "#2d3b48" : "#1c1b18";
    ctx.strokeStyle = dashedOnly ? "rgba(64, 58, 48, 0.34)" : rimColor;
    ctx.lineWidth = dashedOnly ? 1.15 : 1.6;
    if (dashedOnly) ctx.setLineDash([4, 4]);
    const startA = -Math.PI * 0.75;
    const endA = startA + Math.PI * 2 * f;
    ctx.beginPath();
    ctx.arc(lx, ly, lr, startA, endA);
    ctx.stroke();
    if (!dashedOnly && m < 1 && f > 0.7) {
      // Quiet inner dashed ring distinguishes concave ×½ lens
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = chapter === 3 ? "rgba(29, 75, 117, 0.42)" : "rgba(45, 59, 72, 0.36)";
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(lx, ly, Math.max(4, lr - 4), startA, endA);
      ctx.stroke();
    }
    if (!dashedOnly && f > 0.85) {
      // Short subtle handle stub at bottom-right
      ctx.setLineDash([]);
      const ha = Math.PI * 0.26;
      const hx1 = lx + Math.cos(ha) * lr;
      const hy1 = ly + Math.sin(ha) * lr;
      const hx2 = lx + Math.cos(ha) * (lr + 12);
      const hy2 = ly + Math.sin(ha) * (lr + 12);
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(hx1, hy1);
      ctx.lineTo(hx2, hy2);
      ctx.stroke();
      ctx.fillStyle = chapter === 3 ? "#fbfdff" : "#fffdf6";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(hx2 + Math.cos(ha) * 3.5, hy2 + Math.sin(ha) * 3.5, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    return { x: lx + Math.cos(endA) * lr, y: ly + Math.sin(endA) * lr };
  }

  function drawPencilPoint(ctx, tip, progress, chapter) {
    if (!tip || progress <= 0.02 || progress >= 0.995) return;
    ctx.save();
    ctx.fillStyle = chapter === 3 ? "#214e78" : chapter === 2 ? "#4a463d" : "#24221e";
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // ---------------- Blank Uncleared Page (No Spoilers) ----------------
  function drawBlankPageSketch(ctx, page, width, height) {
    const ch = (page && page.chapter) || 1;
    drawPaperSheet(ctx, width, height, ch);
    ctx.save();
    const m = 28;
    const arm = 12;
    ctx.strokeStyle = ch === 3 ? "rgba(88, 134, 178, 0.28)" : "rgba(122, 113, 96, 0.26)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    // Four quiet corner crop marks
    ctx.moveTo(m, m + arm); ctx.lineTo(m, m); ctx.lineTo(m + arm, m);
    ctx.moveTo(width - m - arm, m); ctx.lineTo(width - m, m); ctx.lineTo(width - m, m + arm);
    ctx.moveTo(m, height - m - arm); ctx.lineTo(m, height - m); ctx.lineTo(m + arm, height - m);
    ctx.moveTo(width - m - arm, height - m); ctx.lineTo(width - m, height - m); ctx.lineTo(width - m, height - m - arm);
    ctx.stroke();

    // Subtle center baseline mark (nothing resembling any level geometry)
    ctx.strokeStyle = ch === 3 ? "rgba(88, 134, 178, 0.16)" : "rgba(122, 113, 96, 0.16)";
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.moveTo(width * 0.36, height * 0.5);
    ctx.lineTo(width * 0.64, height * 0.5);
    ctx.stroke();
    ctx.setLineDash([]);

    // Quiet page number in bottom-right corner
    const num = String(((page && page.index) || 0) + 1).padStart(2, "0");
    ctx.fillStyle = ch === 3 ? "rgba(65, 102, 138, 0.42)" : "rgba(116, 106, 90, 0.45)";
    ctx.font = '600 12px "Songti SC", "SimSun", Georgia, serif';
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    ctx.fillText(num, width - 16, height - 12);
    ctx.restore();
  }

  // ---------------- Individual Page Compositions (1-1 .. 3-2) ----------------
  function makeViewport(width, height, wx0, wy0, ww, wh) {
    const padX = 16;
    const padY = 12;
    const innerW = width - padX * 2;
    const innerH = height - padY * 2;
    const scale = Math.min(innerW / ww, innerH / wh);
    const ox = padX + (innerW - ww * scale) * 0.5;
    const oy = padY + (innerH - wh * scale) * 0.5;
    return {
      scale,
      mx: (wx) => ox + (wx - wx0) * scale,
      my: (wy) => oy + (wy - wy0) * scale,
      ms: (v) => v * scale
    };
  }

  // 1-1《初见》: 中墩两侧的断桥（塔脚与基座轮廓与 3-3 首尾呼应）
  function drawFirstSightSketch(ctx, summary, width, height, p) {
    drawPaperSheet(ctx, width, height, 1);
    const { scale, mx, my, ms } = makeViewport(width, height, 18, 112, 776, 356);
    const pBase = Math.min(1, p / 0.42);
    const pLens = clamp((p - 0.32) / 0.38, 0, 1);
    const pFinal = clamp((p - 0.64) / 0.36, 0, 1);
    let tip = null;

    const fixedOpts = { fill: "#f4efe2", hatch: "rgba(110, 98, 78, 0.22)", stroke: "#1a1917", lineWidth: 1.35 };

    // Architectural plinth & pier footings (deliberately echoes 3-3's y=430 plinth & vertical piers!)
    if (pBase > 0.04) {
      ctx.save();
      ctx.strokeStyle = "rgba(58, 52, 42, 0.3)";
      ctx.lineWidth = 0.95;
      drawStrokeSegment(ctx, mx(42), my(430), mx(756), my(430), pBase);
      drawStrokeSegment(ctx, mx(126), my(382), mx(126), my(462), pBase);
      drawStrokeSegment(ctx, mx(430), my(382), mx(430), my(462), pBase);
      drawStrokeSegment(ctx, mx(472), my(382), mx(472), my(462), pBase);
      drawStrokeSegment(ctx, mx(668), my(382), mx(668), my(462), pBase);
      ctx.restore();
    }

    // Left overhead low-door lintel (iconic first obstacle of 1-1)
    if (pBase > 0.1) {
      const f = clamp((pBase - 0.1) / 0.5, 0, 1);
      tip = drawHatchedBlock(ctx, mx(152), my(154), ms(34), ms(170), fixedOpts, f) || tip;
    }

    // Left bank, central pier (中墩), right bank — leaving real gaps on both sides of the central pier
    if (pBase > 0.24) {
      const f = clamp((pBase - 0.24) / 0.76, 0, 1);
      drawHatchedBlock(ctx, mx(42), my(360), ms(268), ms(22), fixedOpts, f);
      // Central pier (中墩)
      drawHatchedBlock(ctx, mx(412), my(360), ms(78), ms(22), fixedOpts, f);
      // Right bank leading to star door
      tip = drawHatchedBlock(ctx, mx(592), my(360), ms(164), ms(22), fixedOpts, f) || tip;
    }

    // Horizontal rail ticks (chapter 1 rail cue)
    if (pLens > 0.05) {
      const rawLx = summary && summary.lens && !summary.lens.inRack ? summary.lens.x : 744;
      // Map 1-1 world rail [320..960] cleanly into sketch [210..560]
      const mappedLx = clamp(185 + ((rawLx - 320) / 640) * 370, 340, 520);
      const lx = mx(mappedLx);
      const ly = my(352);
      const lr = ms(118);

      ctx.save();
      ctx.beginPath();
      ctx.arc(lx, ly, lr, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "rgba(250, 236, 200, 0.44)";
      ctx.globalAlpha = Math.min(1, pLens * 1.3);
      ctx.fillRect(lx - lr, ly - lr, lr * 2, lr * 2);
      ctx.globalAlpha = 1;
      // Magnified central pier stretched x2 inside the convex lens to bridge the gap to right bank!
      const pierL = lx + 2 * (mx(412) - lx);
      const pierR = lx + 2 * (mx(490) - lx);
      const bankL = lx + 2 * (mx(592) - lx);
      drawHatchedBlock(
        ctx,
        pierL,
        my(360),
        pierR - pierL,
        ms(32),
        { fill: "#efe7d4", hatch: "rgba(110, 98, 78, 0.24)", stroke: "#1a1917", lineWidth: 1.65 },
        pLens
      );
      if (bankL < lx + lr) {
        drawHatchedBlock(
          ctx,
          bankL,
          my(360),
          lx + lr - bankL + 10,
          ms(32),
          { fill: "#efe7d4", hatch: "rgba(110, 98, 78, 0.24)", stroke: "#1a1917", lineWidth: 1.65 },
          pLens
        );
      }
      ctx.restore();

      // Subtle short rail ticks outside lens rim
      ctx.save();
      ctx.strokeStyle = "rgba(90, 82, 68, 0.45)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(lx - lr - 12, ly); ctx.lineTo(lx - lr - 4, ly);
      ctx.moveTo(lx + lr + 4, ly); ctx.lineTo(lx + lr + 12, ly);
      ctx.stroke();
      ctx.restore();

      tip = drawLensRim(ctx, lx, ly, lr, 2, 1, pLens, false) || tip;
    }

    if (pFinal > 0) {
      drawSketchDoor(ctx, mx(694), my(360), scale * 1.15, "solid", pFinal);
      const facing = summary && summary.player ? summary.player.facing : 1;
      tip = drawSketchApprentice(ctx, mx(652), my(360), facing, pFinal, 0.78) || tip;
    }
    drawPencilPoint(ctx, tip, p, 1);
  }

  // 1-2《逆行》: 反向移动的石板与学徒
  function drawAgainstLensSketch(ctx, summary, width, height, p) {
    drawPaperSheet(ctx, width, height, 1);
    const { scale, mx, my, ms } = makeViewport(width, height, 20, 120, 760, 350);
    const pBase = Math.min(1, p / 0.42);
    const pLens = clamp((p - 0.32) / 0.38, 0, 1);
    const pFinal = clamp((p - 0.64) / 0.36, 0, 1);
    let tip = null;
    const fixedOpts = { fill: "#f4efe2", hatch: "rgba(110, 98, 78, 0.22)", stroke: "#1a1917", lineWidth: 1.3 };

    if (pBase > 0.05) {
      // Upper gallery & drop shaft on right
      drawHatchedBlock(ctx, mx(48), my(206), ms(420), ms(20), fixedOpts, pBase);
      drawHatchedBlock(ctx, mx(610), my(206), ms(138), ms(20), fixedOpts, pBase);
      // Lower corridor left shore (with door) & right landing
      drawHatchedBlock(ctx, mx(48), my(382), ms(310), ms(22), fixedOpts, pBase);
      tip = drawHatchedBlock(ctx, mx(624), my(382), ms(124), ms(22), fixedOpts, pBase) || tip;
      // Ghosted cropped pillar above lower shore (showing how lens clears it)
      ctx.save();
      ctx.strokeStyle = "rgba(80, 72, 58, 0.32)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      drawAnimatedRect(ctx, mx(340), my(226), ms(26), ms(156), pBase);
      ctx.restore();
    }

    if (pLens > 0.04) {
      const rawLx = summary && summary.lens && !summary.lens.inRack ? summary.lens.x : 836;
      const lx = mx(clamp(280 + ((rawLx - 600) / 520) * 280, 390, 530));
      const ly = my(370);
      const lr = ms(118);

      ctx.save();
      ctx.beginPath();
      ctx.arc(lx, ly, lr, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "rgba(250, 236, 200, 0.44)";
      ctx.globalAlpha = Math.min(1, pLens * 1.3);
      ctx.fillRect(lx - lr, ly - lr, lr * 2, lr * 2);
      ctx.globalAlpha = 1;
      // Magnified movable stone slab inside lens (with endcaps & center notches)
      drawSlab(ctx, lx - ms(78), my(382), ms(156), ms(22), { fill: "#fffdf7", stroke: "#1a1917", lineWidth: 1.65 }, pLens);
      ctx.restore();

      // Subtle opposed motion cues: slab moves left while lens pulls right
      if (pLens > 0.55) {
        const af = clamp((pLens - 0.55) / 0.45, 0, 1);
        ctx.save();
        ctx.strokeStyle = "#8a5a18";
        ctx.lineWidth = 1.15;
        // Leftward slab-drift cue above slab
        const sy = my(336);
        drawStrokeSegment(ctx, lx + ms(22), sy, lx - ms(34), sy, af);
        if (af > 0.75) {
          ctx.beginPath();
          ctx.moveTo(lx - ms(26), sy - 3.5); ctx.lineTo(lx - ms(34), sy); ctx.lineTo(lx - ms(26), sy + 3.5);
          ctx.stroke();
        }
        // Rightward lens-drag cue below lower rail
        const ry = my(424);
        ctx.strokeStyle = "rgba(58, 52, 42, 0.65)";
        drawStrokeSegment(ctx, lx - ms(28), ry, lx + ms(32), ry, af);
        if (af > 0.75) {
          ctx.beginPath();
          ctx.moveTo(lx + ms(24), ry - 3.5); ctx.lineTo(lx + ms(32), ry); ctx.lineTo(lx + ms(24), ry + 3.5);
          ctx.stroke();
        }
        ctx.restore();
      }
      tip = drawLensRim(ctx, lx, ly, lr, 2, 1, pLens, false) || tip;
    }

    if (pFinal > 0) {
      drawSketchDoor(ctx, mx(152), my(382), scale * 1.15, "solid", pFinal);
      // Show apprentice riding/stepping off toward the door
      drawSketchApprentice(ctx, mx(200), my(382), -1, pFinal, 0.78);
      // Small subtle counter-stance silhouette on the slab only if legacy/generic doesn't fake path — keep single real apprentice!
      tip = { x: mx(200), y: my(354) };
    }
    drawPencilPoint(ctx, tip, p, 1);
  }

  // 1-3《消失的楼层》: 消失后重新出现的屋顶
  function drawTowerSketch(ctx, summary, width, height, p) {
    drawPaperSheet(ctx, width, height, 1);
    const { scale, mx, my, ms } = makeViewport(width, height, 20, 110, 760, 355);
    const pBase = Math.min(1, p / 0.44);
    const pLens = clamp((p - 0.32) / 0.36, 0, 1);
    const pFinal = clamp((p - 0.64) / 0.36, 0, 1);
    let tip = null;
    const fixedOpts = { fill: "#f4efe2", hatch: "rgba(110, 98, 78, 0.22)", stroke: "#1a1917", lineWidth: 1.35 };
    const quietFixed = { fill: "#f7f3e8", hatch: "rgba(110, 98, 78, 0.14)", stroke: "rgba(26, 25, 23, 0.55)", lineWidth: 1.05 };

    if (pBase > 0.04) {
      // Lower tower floor & twin vertical tower columns
      drawHatchedBlock(ctx, mx(56), my(418), ms(688), ms(20), quietFixed, pBase);
      drawHatchedBlock(ctx, mx(284), my(244), ms(28), ms(174), quietFixed, pBase);
      drawHatchedBlock(ctx, mx(480), my(244), ms(28), ms(174), quietFixed, pBase);
      // Mid-level courtyard floor inside the tower
      drawHatchedBlock(ctx, mx(56), my(326), ms(452), ms(18), quietFixed, pBase);
      // Right shaft movable blindLift resting quietly underneath
      drawSlab(ctx, mx(544), my(306), ms(112), ms(18), { fill: "#fffdf7", stroke: "rgba(26, 25, 23, 0.72)", lineWidth: 1.25 }, pBase);
      // HERO: Continuous roof floor returning solidly across the top!
      tip = drawHatchedBlock(ctx, mx(56), my(222), ms(656), ms(22), {
        fill: "#eee7d5",
        hatch: "rgba(92, 80, 60, 0.28)",
        stroke: "#1a1917",
        lineWidth: 1.75
      }, pBase) || tip;
    }

    if (pLens > 0.04) {
      // If player finished with lens stowed (classic roof return), draw faint dashed circle where lens used to be;
      // if they finished with lens mounted (alt solution), show their actual lens circle cleanly.
      const lensMounted = !!(summary && summary.lens && !summary.lens.inRack);
      const lx = mx(lensMounted ? clamp(120 + (summary.lens.x / 2560) * 560, 170, 620) : 596);
      const ly = my(lensMounted ? clamp(150 + (summary.lens.y / 720) * 260, 195, 340) : 254);
      const lr = ms(108);
      if (lensMounted) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(lx, ly, lr, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(250, 236, 200, 0.34)";
        ctx.fill();
        ctx.restore();
        tip = drawLensRim(ctx, lx, ly, lr, 2, 1, pLens, false) || tip;
      } else {
        // Dashed outline recalls where the roof vanished before stowing the lens
        tip = drawLensRim(ctx, lx, ly, lr, 2, 1, pLens, true) || tip;
      }
    }

    if (pFinal > 0) {
      drawSketchDoor(ctx, mx(146), my(222), scale * 1.15, "solid", pFinal);
      const facing = summary && summary.player ? summary.player.facing : -1;
      tip = drawSketchApprentice(ctx, mx(192), my(222), facing, pFinal, 0.78) || tip;
    }
    drawPencilPoint(ctx, tip, p, 1);
  }

  // 2-1《第二块石头》: 头顶的原板与脚下的缩小像
  function drawSecondStoneSketch(ctx, summary, width, height, p) {
    drawPaperSheet(ctx, width, height, 2);
    const { scale, mx, my, ms } = makeViewport(width, height, 20, 110, 760, 355);
    const pBase = Math.min(1, p / 0.42);
    const pLens = clamp((p - 0.32) / 0.38, 0, 1);
    const pFinal = clamp((p - 0.64) / 0.36, 0, 1);
    let tip = null;
    const gFixed = { fill: "#f2eee2", hatch: "rgba(96, 90, 78, 0.2)", stroke: "#2b2a26", lineWidth: 1.3, graphite: true };

    if (pBase > 0.04) {
      // West & east high abutments + lower west bank (door) & lower right ledge
      drawHatchedBlock(ctx, mx(48), my(206), ms(118), ms(20), gFixed, pBase);
      drawHatchedBlock(ctx, mx(634), my(206), ms(118), ms(20), gFixed, pBase);
      drawHatchedBlock(ctx, mx(48), my(388), ms(238), ms(22), gFixed, pBase);
      drawHatchedBlock(ctx, mx(520), my(388), ms(232), ms(22), gFixed, pBase);
      // HERO 1: Overhead full-scale independent slab with long/short central notch pair
      tip = drawSlab(ctx, mx(186), my(204), ms(428), ms(20), {
        fill: "#fffdf7",
        stroke: "#2b2a26",
        lineWidth: 1.55,
        notchStyle: "pair",
        graphite: true
      }, pBase) || tip;
    }

    if (pLens > 0.04) {
      // Vertical rail down center
      ctx.save();
      ctx.strokeStyle = "rgba(86, 82, 74, 0.35)";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      drawStrokeSegment(ctx, mx(400), my(236), mx(400), my(436), pLens);
      ctx.restore();

      const rawLy = summary && summary.lens && !summary.lens.inRack ? summary.lens.y : 490;
      const ly = my(clamp(285 + ((rawLy - 340) / 150) * 65, 295, 360));
      const lx = mx(400);
      const lr = ms(116);

      ctx.save();
      ctx.beginPath();
      ctx.arc(lx, ly, lr, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "rgba(218, 232, 244, 0.42)";
      ctx.globalAlpha = Math.min(1, pLens * 1.3);
      ctx.fillRect(lx - lr, ly - lr, lr * 2, lr * 2);
      ctx.globalAlpha = 1;
      // HERO 2: Half-scale shrunken image of that exact overhead slab below!
      const imgY = ly + 0.5 * (my(204) - ly);
      const imgW = ms(428) * 0.5;
      drawSlab(ctx, lx - imgW * 0.5, imgY, imgW, ms(13), {
        fill: "#f5f9fc",
        stroke: "#233240",
        lineWidth: 1.55,
        notchStyle: "pair"
      }, pLens);
      ctx.restore();

      // Subtle optical drop ticks connecting overhead original to half-scale image
      if (pLens > 0.5) {
        const af = clamp((pLens - 0.5) / 0.5, 0, 1);
        ctx.save();
        ctx.strokeStyle = "rgba(45, 72, 98, 0.38)";
        ctx.lineWidth = 0.95;
        ctx.setLineDash([2.5, 3]);
        const imgY = ly + 0.5 * (my(204) - ly);
        drawStrokeSegment(ctx, mx(186), my(224), lx - ms(107), imgY, af);
        drawStrokeSegment(ctx, mx(614), my(224), lx + ms(107), imgY, af);
        ctx.restore();
      }
      tip = drawLensRim(ctx, lx, ly, lr, 0.5, 2, pLens, false) || tip;
    }

    if (pFinal > 0) {
      drawSketchDoor(ctx, mx(130), my(388), scale * 1.12, "solid", pFinal);
      const facing = summary && summary.player ? summary.player.facing : -1;
      tip = drawSketchApprentice(ctx, mx(174), my(388), facing, pFinal, 0.78) || tip;
    }
    drawPencilPoint(ctx, tip, p, 2);
  }

  // 2-2《长桥的下半生》: 石舌移开后露出的门廊
  function drawLongBridgeSketch(ctx, summary, width, height, p) {
    drawPaperSheet(ctx, width, height, 2);
    const { scale, mx, my, ms } = makeViewport(width, height, 20, 110, 760, 355);
    const pBase = Math.min(1, p / 0.42);
    const pLens = clamp((p - 0.32) / 0.38, 0, 1);
    const pFinal = clamp((p - 0.64) / 0.36, 0, 1);
    let tip = null;
    const gFixed = { fill: "#f2eee2", hatch: "rgba(96, 90, 78, 0.2)", stroke: "#2b2a26", lineWidth: 1.3, graphite: true };

    if (pBase > 0.04) {
      // Upper west shore & distant right bridge abutment
      drawHatchedBlock(ctx, mx(48), my(218), ms(250), ms(20), gFixed, pBase);
      drawHatchedBlock(ctx, mx(612), my(218), ms(136), ms(20), gFixed, pBase);
      // Overhead stone tongue (ghosted dashed where concave lens shifts it away)
      ctx.save();
      ctx.strokeStyle = "rgba(86, 80, 68, 0.34)";
      ctx.lineWidth = 1.05;
      ctx.setLineDash([4, 3]);
      drawAnimatedRect(ctx, mx(300), my(286), ms(168), ms(18), pBase);
      ctx.restore();
      // HERO: Lower exposed porch leading straight to the original door!
      tip = drawHatchedBlock(ctx, mx(244), my(406), ms(340), ms(22), {
        ...gFixed,
        lineWidth: 1.65
      }, pBase) || tip;
    }

    if (pLens > 0.04) {
      const rawLx = summary && summary.lens && !summary.lens.inRack ? summary.lens.x : 560;
      const lx = mx(clamp(320 + ((rawLx - 420) / 480) * 200, 420, 560));
      const ly = my(300);
      const lr = ms(118);

      ctx.save();
      ctx.beginPath();
      ctx.arc(lx, ly, lr, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "rgba(218, 232, 244, 0.42)";
      ctx.globalAlpha = Math.min(1, pLens * 1.3);
      ctx.fillRect(lx - lr, ly - lr, lr * 2, lr * 2);
      ctx.globalAlpha = 1;
      // Shifted half-scale stone tongue pulled aside to the right inside the concave lens!
      const tX = lx + 0.5 * (mx(300) - lx);
      const tW = ms(168) * 0.5;
      const tY = ly + 0.5 * (my(286) - ly);
      drawHatchedBlock(ctx, tX, tY, tW, ms(12), {
        fill: "#eaeff4",
        hatch: "rgba(45, 72, 98, 0.18)",
        stroke: "#233240",
        lineWidth: 1.45
      }, pLens);
      ctx.restore();

      // Clear vertical drop path from west shore down to the revealed lower porch
      if (pLens > 0.45) {
        const df = clamp((pLens - 0.45) / 0.55, 0, 1);
        ctx.save();
        ctx.strokeStyle = "#2b4d6e";
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 3]);
        drawStrokeSegment(ctx, mx(316), my(226), mx(316), my(402), df);
        if (df > 0.78) {
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(mx(316) - 3.5, my(396));
          ctx.lineTo(mx(316), my(403));
          ctx.lineTo(mx(316) + 3.5, my(396));
          ctx.stroke();
        }
        ctx.restore();
      }
      tip = drawLensRim(ctx, lx, ly, lr, 0.5, 2, pLens, false) || tip;
    }

    if (pFinal > 0) {
      drawSketchDoor(ctx, mx(508), my(406), scale * 1.15, "solid", pFinal);
      const facing = summary && summary.player ? summary.player.facing : 1;
      tip = drawSketchApprentice(ctx, mx(462), my(406), facing, pFinal, 0.78) || tip;
    }
    drawPencilPoint(ctx, tip, p, 2);
  }

  // 2-3《门曾经来过》: 回头才发现的小门
  function drawDoorOncePassedSketch(ctx, summary, width, height, p) {
    drawPaperSheet(ctx, width, height, 2);
    const { scale, mx, my, ms } = makeViewport(width, height, 20, 110, 760, 355);
    const pBase = Math.min(1, p / 0.42);
    const pLens = clamp((p - 0.32) / 0.38, 0, 1);
    const pFinal = clamp((p - 0.64) / 0.36, 0, 1);
    let tip = null;
    const gFixed = { fill: "#f2eee2", hatch: "rgba(96, 90, 78, 0.2)", stroke: "#2b2a26", lineWidth: 1.3, graphite: true };

    if (pBase > 0.04) {
      // Upper corridor framing roof
      drawHatchedBlock(ctx, mx(88), my(168), ms(564), ms(18), {
        ...gFixed,
        stroke: "rgba(43, 42, 38, 0.52)",
        lineWidth: 1.05
      }, pBase);
      // Floating final stone (isle) on the left-center
      drawHatchedBlock(ctx, mx(240), my(366), ms(234), ms(22), { ...gFixed, lineWidth: 1.6 }, pBase);
      // Unreachable distant real door on the far right bank across the chasm
      tip = drawHatchedBlock(ctx, mx(586), my(366), ms(156), ms(22), gFixed, pBase) || tip;
      if (pBase > 0.55) {
        drawSketchDoor(ctx, mx(664), my(366), scale * 1.15, "distant", clamp((pBase - 0.55) / 0.45, 0, 1));
      }
    }

    if (pLens > 0.04) {
      // Concave lens sits to the left so the distant real door projects a crisp 0.5× small door onto the floating stone!
      const lx = mx(246);
      const ly = my(348);
      const lr = ms(122);

      ctx.save();
      ctx.beginPath();
      ctx.arc(lx, ly, lr, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "rgba(218, 232, 244, 0.42)";
      ctx.globalAlpha = Math.min(1, pLens * 1.3);
      ctx.fillRect(lx - lr, ly - lr, lr * 2, lr * 2);
      ctx.globalAlpha = 1;
      // Floating stone surface continuing cleanly inside lens
      drawHatchedBlock(ctx, mx(240), my(366), ms(234), ms(22), {
        fill: "#edf3f8",
        hatch: "rgba(45, 72, 98, 0.16)",
        stroke: "#233240",
        lineWidth: 1.55
      }, pLens);
      ctx.restore();

      // Delicate optical projection line from far real door back to the small door image
      if (pLens > 0.45) {
        const rf = clamp((pLens - 0.45) / 0.55, 0, 1);
        ctx.save();
        ctx.strokeStyle = "rgba(43, 77, 110, 0.4)";
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 4]);
        drawStrokeSegment(ctx, mx(644), my(342), mx(324), my(348), rf);
        ctx.restore();
      }
      tip = drawLensRim(ctx, lx, ly, lr, 0.5, 2, pLens, false) || tip;
    }

    if (pFinal > 0) {
      // HERO: Half-scale small star-door right on the stone, apprentice turning BACK (facing left) into it!
      const dScale = summary && summary.door && summary.door.scale ? clamp(summary.door.scale, 0.45, 0.7) : 0.54;
      drawSketchDoor(ctx, mx(302), my(366), scale * 1.15 * dScale, "solid", pFinal);
      const facing = summary && summary.player ? summary.player.facing : -1;
      tip = drawSketchApprentice(ctx, mx(362), my(366), facing < 0 ? -1 : -1, pFinal, 0.78) || tip;
    }
    drawPencilPoint(ctx, tip, p, 2);
  }

  // 3-1《半程升降台》: 交替承重的长短平台
  function drawHalfwayLiftSketch(ctx, summary, width, height, p) {
    drawPaperSheet(ctx, width, height, 3);
    const { scale, mx, my, ms } = makeViewport(width, height, 20, 108, 760, 356);
    const pBase = Math.min(1, p / 0.42);
    const pLens = clamp((p - 0.32) / 0.38, 0, 1);
    const pFinal = clamp((p - 0.64) / 0.36, 0, 1);
    let tip = null;
    const bpFixed = { fill: "#e8edf3", hatch: "rgba(33, 78, 120, 0.14)", stroke: "#16202a", lineWidth: 1.35 };

    if (pBase > 0.04) {
      // Upper left gallery & deep vertical well wall on right
      drawHatchedBlock(ctx, mx(48), my(198), ms(268), ms(22), bpFixed, pBase);
      drawHatchedBlock(ctx, mx(674), my(152), ms(30), ms(290), bpFixed, pBase);
      drawHatchedBlock(ctx, mx(316), my(420), ms(388), ms(22), {
        ...bpFixed,
        stroke: "rgba(22, 32, 42, 0.48)",
        lineWidth: 1.05
      }, pBase);
      // HERO 1: Original long platform (lift) at mid-well height with left-side notch pair
      tip = drawSlab(ctx, mx(390), my(286), ms(256), ms(20), {
        fill: "#ffffff",
        stroke: "#16202a",
        lineWidth: 1.5,
        notchPos: 0.24,
        notchStyle: "pair"
      }, pBase) || tip;
    }

    if (pLens > 0.04) {
      // Ghosted half-scale short slab recall in the lower well (first half of the climb via concave lens)
      ctx.save();
      ctx.strokeStyle = "rgba(33, 78, 120, 0.38)";
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      drawAnimatedRect(ctx, mx(472), my(354), ms(128), ms(12), pLens);
      ctx.restore();

      // Active convex lens lifting the slab flush up to the upper-left gallery (second half of the climb!)
      const lx = mx(404);
      const ly = my(242);
      const lr = ms(118);

      ctx.save();
      ctx.beginPath();
      ctx.arc(lx, ly, lr, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "rgba(229, 240, 251, 0.48)";
      ctx.globalAlpha = Math.min(1, pLens * 1.3);
      ctx.fillRect(lx - lr, ly - lr, lr * 2, lr * 2);
      ctx.globalAlpha = 1;
      // Elevated magnified slab bridging straight into the upper gallery (y=198)
      drawSlab(ctx, mx(316), my(198), ms(210), ms(24), {
        fill: "#dce8f4",
        stroke: "#16202a",
        lineWidth: 1.75,
        notchPos: 0.24,
        notchStyle: "pair"
      }, pLens);
      ctx.restore();

      // Two-stage vertical handoff line (short -> base -> elevated)
      if (pLens > 0.5) {
        const af = clamp((pLens - 0.5) / 0.5, 0, 1);
        ctx.save();
        ctx.strokeStyle = "#214e78";
        ctx.lineWidth = 1.15;
        ctx.setLineDash([3, 3]);
        drawStrokeSegment(ctx, mx(534), my(350), mx(534), my(310), af);
        drawStrokeSegment(ctx, mx(442), my(282), mx(442), my(226), af);
        if (af > 0.78) {
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(mx(442) - 3.5, my(232));
          ctx.lineTo(mx(442), my(225));
          ctx.lineTo(mx(442) + 3.5, my(232));
          ctx.stroke();
        }
        ctx.restore();
      }
      const mUsed = summary && summary.lens && !summary.lens.inRack ? summary.lens.m : 2;
      tip = drawLensRim(ctx, lx, ly, lr, mUsed, 3, pLens, false) || tip;
    }

    if (pFinal > 0) {
      drawSketchDoor(ctx, mx(126), my(198), scale * 1.12, "solid", pFinal);
      const facing = summary && summary.player ? summary.player.facing : -1;
      tip = drawSketchApprentice(ctx, mx(172), my(198), facing, pFinal, 0.76) || tip;
    }
    drawPencilPoint(ctx, tip, p, 3);
  }

  // 3-2《纸的背面》: 正反两页相互接通的道路
  function drawPaperReverseSketch(ctx, summary, width, height, p) {
    drawPaperSheet(ctx, width, height, 3);
    const { scale, mx, my, ms } = makeViewport(width, height, 20, 108, 760, 356);
    const pBase = Math.min(1, p / 0.42);
    const pLens = clamp((p - 0.32) / 0.38, 0, 1);
    const pFinal = clamp((p - 0.64) / 0.36, 0, 1);
    let tip = null;
    const bpFixed = { fill: "#e8edf3", hatch: "rgba(33, 78, 120, 0.13)", stroke: "#16202a", lineWidth: 1.4 };

    function drawMiniPassage(px, py, frac) {
      if (frac <= 0) return;
      const w = ms(32);
      const h = ms(50);
      ctx.save();
      // Back sheet offset outline (blue dashed)
      ctx.strokeStyle = "rgba(33, 78, 120, 0.65)";
      ctx.lineWidth = 1.1;
      ctx.setLineDash([3, 2]);
      ctx.strokeRect(px - w * 0.5 + 3.5, py - h - 3, w, h);
      // Front sheet outline (solid dark ink)
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(251, 253, 255, 0.85)";
      ctx.fillRect(px - w * 0.5, py - h, w, h);
      ctx.strokeStyle = "#16202a";
      ctx.lineWidth = 1.45;
      drawAnimatedRect(ctx, px - w * 0.5, py - h, w, h, frac);
      ctx.restore();
    }

    if (pBase > 0.04) {
      // FRONT PAGE (solid): central dividing wall, right entry ledge, left short beam, lower left door porch
      drawHatchedBlock(ctx, mx(430), my(154), ms(26), ms(270), bpFixed, pBase);
      drawHatchedBlock(ctx, mx(540), my(286), ms(196), ms(20), bpFixed, pBase);
      drawHatchedBlock(ctx, mx(240), my(286), ms(136), ms(20), bpFixed, pBase);
      drawHatchedBlock(ctx, mx(56), my(396), ms(286), ms(22), bpFixed, pBase);

      // BACK PAGE (drafting-blue dashed at the same architectural datum, crossing cleanly past the front wall!)
      ctx.save();
      ctx.strokeStyle = "#214e78";
      ctx.fillStyle = "rgba(222, 236, 250, 0.34)";
      ctx.lineWidth = 1.35;
      ctx.setLineDash([5, 4]);
      if (pBase > 0.45) {
        ctx.fillRect(mx(280), my(286), ms(340), ms(20));
      }
      tip = drawAnimatedRect(ctx, mx(280), my(286), ms(340), ms(20), pBase) || tip;
      ctx.restore();

      // Twin passage doorways linking front & back pages (乙门 left, 甲门 right)
      if (pBase > 0.55) {
        const df = clamp((pBase - 0.55) / 0.45, 0, 1);
        drawMiniPassage(mx(312), my(286), df);
        drawMiniPassage(mx(594), my(286), df);
      }
    }

    if (pLens > 0.04) {
      // Lens bridging the front short beam & back gallery right at 乙门 doorway
      const lx = mx(308);
      const ly = my(292);
      const lr = ms(108);

      ctx.save();
      ctx.beginPath();
      ctx.arc(lx, ly, lr, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "rgba(224, 238, 252, 0.46)";
      ctx.globalAlpha = Math.min(1, pLens * 1.3);
      ctx.fillRect(lx - lr, ly - lr, lr * 2, lr * 2);
      ctx.globalAlpha = 1;
      // Both front solid beam and back dashed gallery meeting continuously under 乙门
      drawHatchedBlock(ctx, mx(216), my(286), ms(178), ms(20), {
        fill: "#dce8f4",
        hatch: "rgba(33, 78, 120, 0.18)",
        stroke: "#16202a",
        lineWidth: 1.65
      }, pLens);
      ctx.strokeStyle = "#214e78";
      ctx.lineWidth = 1.45;
      ctx.setLineDash([4, 3]);
      drawStrokeSegment(ctx, mx(280), my(286), mx(418), my(286), pLens);
      ctx.restore();

      const mUsed = summary && summary.lens && !summary.lens.inRack ? summary.lens.m : 2;
      tip = drawLensRim(ctx, lx, ly, lr, mUsed, 3, pLens, false) || tip;
    }

    if (pFinal > 0) {
      drawSketchDoor(ctx, mx(118), my(396), scale * 1.12, "solid", pFinal);
      const facing = summary && summary.player ? summary.player.facing : -1;
      tip = drawSketchApprentice(ctx, mx(164), my(396), facing, pFinal, 0.76) || tip;
    }
    drawPencilPoint(ctx, tip, p, 3);
  }

  // ---------------- 3-3《最后一页》Minimalist Architectural Line Sketch (3A) ----------------
  function drawLastPageSketch(ctx, summary, width, height, progress = 1) {
    if (!ctx || !width || !height) return;
    const p = clamp(progress, 0, 1);
    const variant = summary ? summary.variant : "legacy";

    const { scale, mx, my, ms } = makeViewport(width, height, 18, 112, 776, 356);

    drawPaperSheet(ctx, width, height, 3);

    const pBase = Math.min(1, p / 0.42);
    const pLens = clamp((p - 0.32) / 0.38, 0, 1);
    const pFinal = clamp((p - 0.64) / 0.36, 0, 1);
    let pencilTip = null;

    // Shared courtyard architectural baseline (plinth & vertical piers echo 1-1's bridge base!)
    ctx.save();
    ctx.strokeStyle = "rgba(22, 32, 42, 0.45)";
    ctx.fillStyle = "rgba(232, 238, 244, 0.72)";
    ctx.lineWidth = 1.1;

    if (pBase > 0.02) {
      if (pBase > 0.35) ctx.fillRect(mx(30), my(140), ms(740), ms(22));
      pencilTip = drawStrokeSegment(ctx, mx(30), my(140), mx(770), my(140), Math.min(1, pBase * 1.6)) || pencilTip;
      drawStrokeSegment(ctx, mx(30), my(162), mx(770), my(162), Math.min(1, pBase * 1.4));
    }

    if (pBase > 0.16) {
      const af = Math.min(1, (pBase - 0.16) / 0.48);
      if (af > 0.5) {
        ctx.fillStyle = "rgba(235, 240, 245, 0.85)";
        ctx.fillRect(mx(600), my(162), ms(136), ms(168));
        ctx.save();
        ctx.beginPath();
        ctx.rect(mx(600), my(162), ms(136), ms(168));
        ctx.clip();
        ctx.strokeStyle = "rgba(33, 78, 120, 0.13)";
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        for (let d = mx(580); d <= mx(760); d += 9) {
          ctx.moveTo(d, my(330));
          ctx.lineTo(d + ms(168), my(162));
        }
        ctx.stroke();
        ctx.restore();
      }
      ctx.strokeStyle = "rgba(22, 32, 42, 0.62)";
      ctx.lineWidth = 1.15;
      pencilTip = drawAnimatedRect(ctx, mx(600), my(162), ms(136), ms(168), af) || pencilTip;
    }

    if (pBase > 0.34) {
      const bf = Math.min(1, (pBase - 0.34) / 0.66);
      ctx.strokeStyle = variant === "door-descends" ? "rgba(32, 48, 64, 0.34)" : "#16202a";
      ctx.lineWidth = variant === "door-descends" ? 1.0 : 1.55;
      if (variant === "door-descends") ctx.setLineDash([4, 3]);
      if (bf > 0.5 && variant !== "door-descends") {
        ctx.fillStyle = "#e8edf3";
        ctx.fillRect(mx(70), my(296), ms(226), ms(22));
      }
      drawAnimatedRect(ctx, mx(70), my(296), ms(226), ms(22), bf);
      ctx.setLineDash([]);

      ctx.fillStyle = "#e8edf3";
      if (bf > 0.5) {
        ctx.fillRect(mx(30), my(360), ms(230), ms(22));
        ctx.fillRect(mx(320), my(360), ms(440), ms(22));
      }
      ctx.strokeStyle = variant === "court-rises" ? "rgba(32, 48, 64, 0.42)" : "#16202a";
      ctx.lineWidth = variant === "court-rises" ? 1.1 : 1.55;
      drawAnimatedRect(ctx, mx(30), my(360), ms(230), ms(22), bf);
      pencilTip = drawAnimatedRect(ctx, mx(320), my(360), ms(440), ms(22), bf) || pencilTip;

      // Plinth & pier footings echoing 1-1's bridge base (bookend motif!)
      ctx.strokeStyle = "rgba(32, 48, 64, 0.3)";
      ctx.lineWidth = 0.95;
      drawStrokeSegment(ctx, mx(42), my(430), mx(756), my(430), bf);
      drawStrokeSegment(ctx, mx(126), my(382), mx(126), my(462), bf);
      drawStrokeSegment(ctx, mx(430), my(382), mx(430), my(462), bf);
      drawStrokeSegment(ctx, mx(472), my(382), mx(472), my(462), bf);
      drawStrokeSegment(ctx, mx(668), my(382), mx(668), my(462), bf);
    }
    ctx.restore();

    const lens = summary && summary.lens;
    const goal = (summary && summary.goal) || { x: 194, y: 296 };
    const door = (summary && summary.door) || { x: 194, y: 296, scale: 1, layer: "base" };
    const player = (summary && summary.player) || { x: 194, y: 296, facing: -1 };

    if (pLens > 0 && summary) {
      const hasLens = lens && !lens.inRack && lens.r > 10;
      const lx = hasLens ? mx(lens.x) : mx(240);
      const ly = hasLens ? my(lens.y) : my(260);
      const lr = hasLens ? ms(lens.r) : ms(160);

      if (hasLens) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(lx, ly, lr, 0, Math.PI * 2);
        ctx.clip();

        ctx.fillStyle = lens.m < 1 ? "rgba(218, 236, 252, 0.42)" : "rgba(229, 240, 251, 0.46)";
        ctx.globalAlpha = Math.min(1, pLens * 1.4);
        ctx.fillRect(lx - lr, ly - lr, lr * 2, lr * 2);

        if (variant === "door-descends") {
          const slabY = my(door.y);
          const slabX1 = mx(lens.x + lens.m * (70 - lens.x));
          const slabX2 = mx(lens.x + lens.m * (296 - lens.x));
          const slabH = ms(22 * Math.abs(lens.m));
          ctx.fillStyle = "#e3ecf5";
          ctx.fillRect(slabX1, slabY, slabX2 - slabX1, slabH);
          ctx.strokeStyle = "#16202a";
          ctx.lineWidth = 1.65;
          drawStrokeSegment(ctx, slabX1, slabY, slabX2, slabY, pLens);
          ctx.strokeStyle = "rgba(22, 32, 42, 0.55)";
          ctx.lineWidth = 1.05;
          drawStrokeSegment(ctx, slabX1, slabY + slabH, slabX2, slabY + slabH, pLens);
        } else if (variant === "court-rises") {
          const liftY = my(lens.y + lens.m * (360 - lens.y));
          const liftX1 = mx(lens.x + lens.m * (320 - lens.x));
          const liftX2 = mx(lens.x + lens.m * (600 - lens.x));
          const liftH = ms(22 * Math.abs(lens.m));
          ctx.fillStyle = "#dce8f4";
          ctx.fillRect(liftX1, liftY, liftX2 - liftX1, liftH);
          ctx.strokeStyle = "#16202a";
          ctx.lineWidth = 1.8;
          drawStrokeSegment(ctx, liftX1, liftY, liftX2, liftY, pLens);
          ctx.strokeStyle = "rgba(33, 78, 120, 0.55)";
          ctx.lineWidth = 1.05;
          drawStrokeSegment(ctx, liftX1, liftY + liftH, liftX2, liftY + liftH, pLens);
        }
        ctx.restore();

        ctx.save();
        ctx.strokeStyle = "#1d4b75";
        ctx.lineWidth = 1.55;
        ctx.beginPath();
        ctx.arc(lx, ly, lr, -Math.PI * 0.75, -Math.PI * 0.75 + Math.PI * 2 * pLens);
        ctx.stroke();
        const endA = -Math.PI * 0.75 + Math.PI * 2 * pLens;
        pencilTip = { x: lx + Math.cos(endA) * lr, y: ly + Math.sin(endA) * lr };
        ctx.restore();
      }

      ctx.save();
      ctx.strokeStyle = "#214e78";
      ctx.fillStyle = "#214e78";
      ctx.lineWidth = 1.25;
      ctx.setLineDash([3, 3]);
      if (variant === "door-descends") {
        drawSketchDoor(ctx, mx(goal.x), my(goal.y), scale, "ghost", pLens);
        const vx = mx(goal.x + 68);
        const yTop = my(goal.y);
        const yBot = my(door.y);
        drawStrokeSegment(ctx, vx, yTop, vx, yBot, pLens);
        if (pLens > 0.75) {
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(vx - 3.5, yBot - 5);
          ctx.lineTo(vx, yBot - 0.5);
          ctx.lineTo(vx + 3.5, yBot - 5);
          ctx.stroke();
        }
      } else if (variant === "court-rises") {
        const vx = mx(416);
        const yBot = my(360);
        const yTop = my(goal.y + 4);
        drawStrokeSegment(ctx, vx, yBot, vx, yTop, pLens);
        if (pLens > 0.75) {
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(vx - 3.5, yTop + 5);
          ctx.lineTo(vx, yTop + 0.5);
          ctx.lineTo(vx + 3.5, yTop + 5);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    if (pFinal > 0) {
      if (variant === "legacy") {
        drawSketchDoor(ctx, mx(194), my(296), scale, "solid", pFinal);
        pencilTip = drawSketchApprentice(ctx, mx(460), my(360), -1, pFinal) || pencilTip;
      } else {
        const doorScale = clamp(door.scale, 0.55, 1.85) * scale;
        drawSketchDoor(ctx, mx(door.x), my(door.y), doorScale, "solid", pFinal);
        const appOffset = door.scale < 1.3 ? 11 : 0;
        const appX = mx(player.x) + appOffset;
        const appY = my(player.y);
        pencilTip = drawSketchApprentice(ctx, appX, appY, player.facing || -1, pFinal) || pencilTip;
      }
    }

    drawPencilPoint(ctx, pencilTip, p, 3);
  }

  const PAGE_DRAWERS = {
    "first-sight": drawFirstSightSketch,
    "against-the-lens": drawAgainstLensSketch,
    "tower-vanishing-floor": drawTowerSketch,
    "second-stone": drawSecondStoneSketch,
    "long-bridge-underpass": drawLongBridgeSketch,
    "door-once-passed": drawDoorOncePassedSketch,
    "halfway-lift": drawHalfwayLiftSketch,
    "paper-reverse": drawPaperReverseSketch,
    "last-page": drawLastPageSketch
  };

  /**
   * Unified renderer for any of the 9 notebook pages.
   * Uncleared pages render cleanly blank with zero spoilers.
   */
  function drawPageSketch(ctx, pageKeyOrLv, opts) {
    if (!ctx) return;
    const o = opts || {};
    const width = o.width || 520;
    const height = o.height || 250;
    const progress = o.progress == null ? 1 : clamp(o.progress, 0, 1);
    const page = resolvePageMeta(pageKeyOrLv) || PAGES[0];
    if (!o.cleared) {
      drawBlankPageSketch(ctx, page, width, height);
      return;
    }
    const drawer = PAGE_DRAWERS[page.key] || drawLastPageSketch;
    drawer(ctx, o.summary || null, width, height, progress);
  }

  return {
    STORAGE_KEY,
    PAGES,
    getPages,
    resolvePageMeta,
    isLastPageLevel,
    captureClearSummary,
    captureEndingSummary,
    recordClear,
    recordEnding,
    getPageRecord,
    getLastPageRecord,
    isPageCleared,
    getBookSnapshot,
    getVariantMeta,
    drawLastPageSketch,
    drawPageSketch
  };
});
