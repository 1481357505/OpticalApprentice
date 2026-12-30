// Nine-Page Apprentice Notebook: Real Clear Records & Ending Variant Storage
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
      caption: "规程写着断口宽过一步；镜片一偏，桥便长出来接住了人。"
    },
    {
      key: "against-the-lens",
      id: "1-2-reverse",
      chapter: 1,
      chapterTitle: "第一章 · 消失的边界",
      title: "1-2 逆行",
      caption: "前人把游标刻痕藏进桥石，手往前推，石板却载着人逆行。"
    },
    {
      key: "tower-vanishing-floor",
      id: "1-3-tower",
      chapter: 1,
      chapterTitle: "第一章 · 消失的边界",
      title: "1-3 消失的楼层",
      caption: "尺度司批注此层从未存在；收镜时，消失的屋顶又稳稳回到脚下。"
    },
    {
      key: "second-stone",
      id: "2-1-stone",
      chapter: 2,
      chapterTitle: "第二章 · 重叠的世界",
      title: "2-1 第二块石头",
      caption: "头顶巨石缩到脚边，露出同一道划痕——高处本没那么神圣。"
    },
    {
      key: "long-bridge-underpass",
      id: "2-2-bridge",
      chapter: 2,
      chapterTitle: "第二章 · 重叠的世界",
      title: "2-2 长桥的下半生",
      caption: "官定桥面下原本只有死墙，移开挡路的石舌才露出旧门廊。"
    },
    {
      key: "door-once-passed",
      id: "2-3-door",
      chapter: 2,
      chapterTitle: "第二章 · 重叠的世界",
      title: "2-3 门曾经来过",
      caption: "大门被画在够不着的死角，回头才认出路过的小影就能走出去。"
    },
    {
      key: "halfway-lift",
      id: "3-1-lift",
      chapter: 3,
      chapterTitle: "第三章 · 尺度的秘密",
      title: "3-1 半程升降台",
      caption: "单一镜片只肯送到半途，在半空站稳换镜才够得到高处。"
    },
    {
      key: "paper-reverse",
      id: "3-2-paper",
      chapter: 3,
      chapterTitle: "第三章 · 尺度的秘密",
      title: "3-2 纸的背面",
      caption: "正面绝壁不留缝隙，翻到纸背才明白再严的规程也管不到背面。"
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
      quote: "中庭未动，高悬的门落到了脚边。"
    },
    "court-rises": {
      short: "人升上去",
      title: "让自己升上去",
      quote: "高门分毫未改，你抬起中庭走了上去。"
    },
    custom: {
      short: "另一种走法",
      title: "另一种走法",
      quote: "你用自己的尺度走出了这页死档。"
    },
    legacy: {
      short: "已通关",
      title: "最后一页",
      quote: "九页黑白死档，在这里重新染回了颜色。"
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
    getVariantMeta
  };
});
