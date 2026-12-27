// Client Input v3.0: Fall Input Lock, Post-Fall Gesture Isolation, Rack/Socket & Fixed 60Hz Loop
(function (root) {
  "use strict";

  // Opening the source entry by double-click cannot fetch local JSON in most browsers.
  // Use the same self-contained file as the play link, keeping the requested level.
  if (root.location?.protocol === "file:" && !root.OA_INLINE_LEVELS && !root.OA_EDITOR_PREVIEW) {
    const proto = new URLSearchParams(location.search).get("pack") === "proto";
    const file = proto ? "optical-apprentice-batch1.html" : "光学学徒手札-九关合集.html";
    location.replace("dist/" + file + location.search + location.hash);
    return;
  }

  const Optics = root.OA.Optics;
  const WorldState = root.OA.WorldState;
  const Renderer = root.OA.Renderer;
  const Hints = root.OA.Hints;
  const AudioFx = root.OA.Audio || null;
  const Journal = root.OA.Journal || null;

  let levelsData = null;
  let activeLevelIdx = 0;
  let state = null;
  let debugOn = false;
  let hintOpen = false;
  let hintDepth = 1;
  let lastHintStateKey = "";
  let hintSpotOn = false;
  let currentHintSpot = null;
  let lastHintSpotKey = "";
  let menuOpen = false;
  let coverOpen = false;
  let finaleDismissed = false;
  let journalOpen = false;
  let selectedFinaleVariant = null;
  let sketchAnimId = 0;
  let lastSketchKey = "";
  let pendingSketchAnimate = false;
  let bookOpen = false;
  let bookPageIdx = 0;
  let bookLastVariant = null;
  let bookAnimId = 0;
  let bookSwipe = null;
  let roomFlipFlash = 0;
  let peekOtherRoom = false;
  let peekPressAt = 0;
  let keyQHeld = false;
  let passagePeek = null;
  let pendingDoorInspectId = null;
  let lastClearDoorCount = 0;
  let lastExactSnapCount = 0;
  let walkSoundAcc = 0;
  let pageToastTimer = null;
  const CLEARED_KEY = "oa-cleared-v1";
  const LAST_LEVEL_KEY = "oa-last-level-v1";
  const STATS_KEY = "oa-playtest-stats-v1";
  const clearedIds = loadClearedIds();
  const playtestStats = loadPlaytestStats();
  let savedResumeId = loadSavedResumeId();
  let statsSaveAcc = 0;
  const bookmarks = root.OA.Bookmarks.create(() => root.localStorage);
  let savedStep = null;
  let savedPending = null;
  let unopened = false;

  const FORMAL_DRAFT_FILES = [
    "data/drafts/first-sight.json",
    "data/drafts/against-the-lens.json",
    "data/drafts/tower-vanishing-floor.json",
    "data/drafts/second-stone.json",
    "data/drafts/long-bridge-underpass.json",
    "data/drafts/door-once-passed.json",
    "data/drafts/halfway-lift.json",
    "data/drafts/paper-reverse.json",
    "data/drafts/last-page.json"
  ];

  const pointer = { x: 640, y: 360, down: false, active: false };
  let gesture = null;
  let pendingDrag = null;
  let armedMountId = null;
  let armedLensM = null;
  let placementPreview = null;
  let beforeRestart = null;
  let paintTail = 0;
  let cameraX = 0;
  let cameraTargetX = 0;
  let cameraPan = null;
  const reduceMotion = root.matchMedia?.("(prefers-reduced-motion: reduce)");
  let winReported = false;
  let roomPanel, roomName, btnRoom, btnPeekRoom;

  let canvas, ctx, statusPill, rackSlot, rackStateText, rackSockets, lensOptionsEl, appShell, btnRack, btnUndo, btnDebug;
  let btnMusic, btnSound, btnHint, hintCard, hintStageTag, hintCardBody, hintCardFoot, btnHintMore, btnHintSpot;
  let levelMenu, btnLevelPicker, btnPrevLevel, btnNextLevel, winBar, winBarText, btnWinNext;
  let notebookCover, coverKicker, coverProgress, btnCoverStart, btnCoverFirst, btnCoverChapters, btnCoverJournal;
  let pageTurnToast, pageTurnChapter, pageTurnTitle;
  let finaleCard, finaleProgressBadge, finaleTitle, finaleQuote, finaleSketchCanvas, finaleSketchBar, finaleVariantTabs, finaleVariantCount;
  let btnFinaleInspect, btnFinaleBook, btnFinaleChapters, btnFinaleFirst, btnWinJournal;
  let journalModal, journalBook, journalChapter, journalFolio, btnJournalClose, journalPageTitle, journalVariantTag;
  let journalStage, journalCanvas, btnJournalCorner, journalCaption, btnJournalPrev, journalIndex, btnJournalNext, btnJournalGo;

  function syncMusicState(lv) {
    if (!AudioFx || typeof AudioFx.syncMusic !== "function") return;
    if (root.OA_EDITOR_PREVIEW || coverOpen || !lv || !state) {
      AudioFx.syncMusic("", 0, false, "none");
      return;
    }
    const lensMode =
      !state.lens || state.lens.inRack
        ? "none"
        : state.lens.m > 1
        ? "convex"
        : "concave";
    AudioFx.syncMusic(lv, state.room, true, lensMode);
  }

  function playSfx(kind) {
    if (AudioFx && !root.OA_EDITOR_PREVIEW) {
      AudioFx.play(kind);
    }
  }

  function showPageTurnToast(lv) {
    if (!pageTurnToast || root.OA_EDITOR_PREVIEW || coverOpen || !lv) return;
    if (pageToastTimer) clearTimeout(pageToastTimer);
    if (pageTurnChapter) {
      pageTurnChapter.textContent = lv.chapter || "";
      pageTurnChapter.hidden = !lv.chapter;
    }
    if (pageTurnTitle) {
      pageTurnTitle.textContent = lv.title || lv.id;
    }
    pageTurnToast.hidden = false;
    // Force reflow so transition runs cleanly
    void pageTurnToast.offsetWidth;
    pageTurnToast.classList.add("visible");
    pageToastTimer = setTimeout(() => {
      pageTurnToast.classList.remove("visible");
      pageToastTimer = setTimeout(() => {
        pageTurnToast.hidden = true;
      }, 250);
    }, 1050);
  }

  function canBookmark() {
    return useCompactPicker() && !root.OA_EDITOR_PREVIEW;
  }

  function nextUnread(after) {
    const pages = levelsData.levels;
    for (let i = 1; i <= pages.length; i++) {
      const idx = (after + i) % pages.length;
      if (!clearedIds.has(levelProgressKey(pages[idx]))) return idx;
    }
    return -1;
  }

  function resumeIndex() {
    const pages = levelsData.levels;
    const idx = pages.findIndex((lv) => lv.id === savedResumeId);
    if (idx >= 0 && (bookmarks.has(pages[idx]) || !clearedIds.has(levelProgressKey(pages[idx])))) return idx;
    const pending = pages.findIndex((lv) => bookmarks.has(lv));
    if (pending >= 0) return pending;
    return Math.max(0, nextUnread(idx));
  }

  function rememberPage(idx) {
    if (!canBookmark()) return;
    const id = idx < 0 ? "" : levelsData.levels[idx].id;
    if (savedResumeId === id) return;
    savedResumeId = id;
    try {
      if (id) root.localStorage.setItem(LAST_LEVEL_KEY, id);
      else root.localStorage.removeItem(LAST_LEVEL_KEY);
    } catch (_e) { /* in-memory only */ }
  }

  function savePosition() {
    if (!canBookmark() || unopened || gesture || state.player.walking || state.player.falling || state.lens.dragging) return;
    const step = state.history[state.history.length - 1] || null;
    const pending = armedMountId ? armedLensM : null;
    if (step === savedStep && pending === savedPending) return;
    savedStep = step;
    savedPending = pending;
    const lv = currentLevel();
    bookmarks.save(lv, state, pending, getLevelStat(lv).runSec);
    if (!state.won) rememberPage(activeLevelIdx);
  }

  function syncCoverUI() {
    if (!notebookCover || !levelsData) return;
    notebookCover.hidden = !coverOpen;
    notebookCover.inert = bookOpen;
    appShell.inert = coverOpen || bookOpen;
    if (!coverOpen) return;
    if (btnCoverJournal) {
      btnCoverJournal.hidden = !(Journal && useCompactPicker() && !root.OA_EDITOR_PREVIEW);
    }
    const total = levelsData.levels.length;
    const cleared = countClearedInPack();
    const idx = resumeIndex();
    const lv = levelsData.levels[idx];
    const paused = bookmarks.has(lv);
    coverKicker.textContent = total === 9 ? "三章 · 九页" : "共 " + total + " 页";
    const marks = document.getElementById("coverMarks");
    marks.replaceChildren(...levelsData.levels.map((page) => {
      const mark = document.createElement("i");
      if (clearedIds.has(levelProgressKey(page))) mark.className = "finished";
      else if (bookmarks.has(page)) mark.className = "paused";
      return mark;
    }));
    coverProgress.hidden = !cleared && !paused;
    coverProgress.textContent = cleared === total ? "全部通关" : "已完成 " + cleared + " / " + total + " 关";
    btnCoverStart.textContent = paused ? "继续 " + lv.title
      : cleared === total ? "从头再玩" : idx || cleared ? "进入 " + lv.title : "翻开手札";
    btnCoverFirst.hidden = idx === 0;
    btnCoverChapters.setAttribute("aria-controls", "levelMenu");
    document.title = "光学学徒手札";
    if (document.activeElement !== document.body) btnCoverStart.focus({ preventScroll: true });
  }

  function setCoverOpen(open) {
    coverOpen = !!open;
    if (coverOpen) {
      menuOpen = false;
      hintOpen = false;
      journalOpen = false;
      stopSketchAnim();
    }
    syncCoverUI();
    syncUI();
  }

  function openPage(idx, showMenu = false) {
    const entering = unopened || idx !== activeLevelIdx || state.won;
    coverOpen = false;
    unopened = false;
    syncCoverUI();
    playSfx("flip");
    if (entering) selectLevel(idx, true);
    else {
      document.title = "光学学徒手札 · " + currentLevel().title;
      syncMusicState(currentLevel());
    }
    if (showMenu) toggleMenu(true);
    else showPageTurnToast(currentLevel());
  }

  function loadPlaytestStats() {
    try {
      const raw = root.localStorage && root.localStorage.getItem(STATS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && parsed.levels) return parsed;
      }
    } catch (_e) {
      // Ignore restricted storage errors.
    }
    return { version: 1, levels: {} };
  }

  function savePlaytestStats() {
    if (root.OA_EDITOR_PREVIEW) return;
    try {
      if (root.localStorage) {
        root.localStorage.setItem(STATS_KEY, JSON.stringify(playtestStats));
      }
    } catch (_e) {
      // Ignore restricted storage errors.
    }
  }

  function getLevelStat(lv) {
    const k = levelProgressKey(lv);
    if (!k) return null;
    if (!playtestStats.levels[k]) {
      playtestStats.levels[k] = {
        id: lv.id,
        title: lv.title || lv.id,
        enters: 0,
        clears: 0,
        activeSec: 0,
        runSec: 0,
        lastClearSec: null,
        bestClearSec: null,
        undos: 0,
        resets: 0,
        hintOpens: 0,
        maxHintLayer: 0,
        spotUses: 0,
        fails: []
      };
    }
    return playtestStats.levels[k];
  }

  function recordFailureSpot(lv, x, y, kind) {
    if (root.OA_EDITOR_PREVIEW) return;
    const st = getLevelStat(lv);
    if (!st || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const rx = Math.round(x / 16) * 16;
    const ry = Math.round(y / 16) * 16;
    const tag = String(kind || "blocked");
    let entry = st.fails.find((f) => Math.abs(f.x - rx) <= 16 && Math.abs(f.y - ry) <= 16 && f.kind === tag);
    if (entry) {
      entry.count += 1;
    } else {
      st.fails.push({ x: rx, y: ry, kind: tag, count: 1 });
    }
    st.fails.sort((a, b) => b.count - a.count);
    if (st.fails.length > 12) st.fails.length = 12;
    savePlaytestStats();
  }

  root.OA_PLAYTEST_STATS = {
    getSummary: () => JSON.parse(JSON.stringify(playtestStats)),
    exportJson: () => JSON.stringify(playtestStats, null, 2),
    clear: () => {
      playtestStats.levels = {};
      savePlaytestStats();
    }
  };

  function loadSavedResumeId() {
    try {
      return (root.localStorage && root.localStorage.getItem(LAST_LEVEL_KEY)) || "";
    } catch (_e) {
      return "";
    }
  }

  function loadClearedIds() {
    const out = new Set();
    try {
      const raw = root.localStorage && root.localStorage.getItem(CLEARED_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) arr.forEach((k) => typeof k === "string" && out.add(k));
      }
    } catch (_e) {
      // Ignore storage access errors (e.g., strict file:// privacy settings).
    }
    return out;
  }

  function levelProgressKey(lv) {
    return String((lv && (lv.key || lv.id)) || "");
  }

  function markLevelCleared(lv) {
    const k = levelProgressKey(lv);
    if (!k || clearedIds.has(k)) return false;
    clearedIds.add(k);
    try {
      if (root.localStorage) {
        root.localStorage.setItem(CLEARED_KEY, JSON.stringify(Array.from(clearedIds)));
      }
    } catch (_e) {
      // Ignore storage access errors.
    }
    return true;
  }

  function countClearedInPack() {
    if (!levelsData || !levelsData.levels) return 0;
    return levelsData.levels.filter((lv) => clearedIds.has(levelProgressKey(lv))).length;
  }

  async function loadLevelsFromSource() {
    if (root.OA_INLINE_LEVELS) {
      levelsData = root.OA_INLINE_LEVELS;
      return;
    }
    let useProto = false;
    try {
      useProto = new URLSearchParams(root.location && root.location.search).get("pack") === "proto";
    } catch (_e) {
      useProto = false;
    }
    const stamp = "?t=" + Date.now();
    if (!useProto) {
      const drafts = await Promise.all(
        FORMAL_DRAFT_FILES.map(async (f) => {
          const r = await fetch(f + stamp);
          if (!r.ok) throw new Error("Failed to load " + f + ": " + r.status);
          return r.json();
        })
      );
      levelsData = { version: "3.2", canvas: { width: 1280, height: 720 }, levels: drafts };
      return;
    }
    const resp = await fetch("data/levels.json" + stamp);
    if (!resp.ok) throw new Error("Failed to load data/levels.json: " + resp.status);
    levelsData = await resp.json();
  }

  function currentLevel() {
    return levelsData.levels[activeLevelIdx];
  }

  function useCompactPicker() {
    return !!(levelsData && levelsData.levels && levelsData.levels.length > 4);
  }

  function buildLevelMenu() {
    if (!levelMenu || !levelsData) return;
    levelMenu.replaceChildren();
    if (!useCompactPicker()) return;

    const head = document.createElement("div");
    head.className = "level-menu-head";
    const hTitle = document.createElement("strong");
    hTitle.textContent = "章节选关";
    const hRight = document.createElement("div");
    hRight.className = "level-menu-head-meta";
    const hCount = document.createElement("span");
    hCount.textContent = `已通关 ${countClearedInPack()} / ${levelsData.levels.length}`;
    hRight.appendChild(hCount);
    if (notebookCover && !root.OA_EDITOR_PREVIEW) {
      if (Journal && useCompactPicker()) {
        const jBtn = document.createElement("button");
        jBtn.type = "button";
        jBtn.className = "level-menu-cover-btn";
        jBtn.textContent = "手札画页";
        jBtn.addEventListener("click", () => {
          toggleMenu(false);
          const curPage = Journal.resolvePageMeta(currentLevel());
          openJournalBook(curPage ? curPage.index : 0, true);
        });
        hRight.appendChild(jBtn);
      }
      const coverBtn = document.createElement("button");
      coverBtn.type = "button";
      coverBtn.className = "level-menu-cover-btn";
      coverBtn.textContent = "封面";
      coverBtn.addEventListener("click", () => setCoverOpen(true));
      hRight.appendChild(coverBtn);
    }
    const close = document.createElement("button");
    close.type = "button";
    close.className = "level-menu-cover-btn menu-close";
    close.textContent = "×";
    close.setAttribute("aria-label", "收起目录");
    close.addEventListener("click", () => toggleMenu(false));
    hRight.appendChild(close);
    head.append(hTitle, hRight);
    levelMenu.appendChild(head);

    const groups = [];
    levelsData.levels.forEach((lv, index) => {
      const ch = lv.chapter || "关卡";
      let g = groups[groups.length - 1];
      if (!g || g.name !== ch) {
        g = { name: ch, items: [] };
        groups.push(g);
      }
      g.items.push({ lv, index });
    });

    for (const g of groups) {
      const sec = document.createElement("section");
      sec.className = "level-menu-chapter";
      const t = document.createElement("div");
      t.className = "level-menu-chapter-title";
      t.textContent = g.name;
      const grid = document.createElement("div");
      grid.className = "level-menu-grid";
      for (const { lv, index } of g.items) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "level-menu-item" + (index === activeLevelIdx ? " active" : "");
        btn.dataset.id = lv.id;
        if (index === activeLevelIdx) btn.setAttribute("aria-current", "page");
        if (canBookmark() && bookmarks.has(lv)) {
          btn.classList.add("bookmarked");
          btn.title = "从上次站稳处继续";
          btn.setAttribute("aria-label", lv.title + "，可续玩");
        }
        const nameSpan = document.createElement("span");
        nameSpan.textContent = String(lv.title || lv.id);
        btn.appendChild(nameSpan);
        if (clearedIds.has(levelProgressKey(lv))) {
          const chk = document.createElement("span");
          chk.className = "level-menu-check";
          chk.textContent = "✓";
          chk.setAttribute("aria-label", "已通关");
          btn.appendChild(chk);
        }
        btn.addEventListener("click", () => selectLevel(index));
        grid.appendChild(btn);
      }
      sec.append(t, grid);
      levelMenu.appendChild(sec);
    }
  }

  function buildLevelTabs() {
    const tabs = document.getElementById("levelTabs");
    tabs.replaceChildren();
    btnLevelPicker = null;
    btnPrevLevel = null;
    btnNextLevel = null;

    if (useCompactPicker()) {
      const group = document.createElement("div");
      group.className = "level-nav-group";

      btnPrevLevel = document.createElement("button");
      btnPrevLevel.type = "button";
      btnPrevLevel.id = "btnPrevLevel";
      btnPrevLevel.className = "ctrl-btn level-nav-arrow";
      btnPrevLevel.textContent = "‹";
      btnPrevLevel.title = "上一关";
      btnPrevLevel.setAttribute("aria-label", "上一关");
      btnPrevLevel.addEventListener("click", () => selectLevel(activeLevelIdx - 1));

      btnLevelPicker = document.createElement("button");
      btnLevelPicker.type = "button";
      btnLevelPicker.className = "ctrl-btn level-picker-btn";
      btnLevelPicker.id = "btnLevelPicker";
      btnLevelPicker.setAttribute("aria-expanded", "false");
      btnLevelPicker.setAttribute("aria-controls", "levelMenu");
      btnLevelPicker.addEventListener("click", () => toggleMenu());

      btnNextLevel = document.createElement("button");
      btnNextLevel.type = "button";
      btnNextLevel.id = "btnNextLevel";
      btnNextLevel.className = "ctrl-btn level-nav-arrow";
      btnNextLevel.textContent = "›";
      btnNextLevel.title = "下一关";
      btnNextLevel.setAttribute("aria-label", "下一关");
      btnNextLevel.addEventListener("click", () => selectLevel(activeLevelIdx + 1));

      group.append(btnPrevLevel, btnLevelPicker, btnNextLevel);
      tabs.appendChild(group);
      buildLevelMenu();
      return;
    }

    levelsData.levels.forEach((lv, index) => {
      const btn = document.createElement("button");
      btn.className = "tab-btn";
      btn.dataset.id = lv.id;
      btn.textContent = String(lv.title || lv.id);
      btn.addEventListener("click", () => selectLevel(index));
      tabs.appendChild(btn);
    });
  }

  function toggleMenu(force) {
    if (!useCompactPicker()) return;
    menuOpen = typeof force === "boolean" ? force : !menuOpen;
    if (menuOpen) {
      finishInterruptedDrag();
      hintOpen = false;
      hintSpotOn = false;
      buildLevelMenu();
    }
    syncUI();
    if (menuOpen) levelMenu.querySelector(".level-menu-item.active")?.focus({ preventScroll: true });
    else btnLevelPicker?.focus({ preventScroll: true });
  }

  const CAMERA_PRESETS = {
    "long-bridge-underpass": {
      westX: 0,
      eastX: 700,
      enterEastAt: (px, py) => (py <= 260 && px >= 1020) || px >= 1150,
      enterWestAt: (px, _py, onPlatform) => px <= 980 && !onPlatform
    },
    "door-once-passed": {
      pad: 24,
      pickTarget: (px, py, _onPlatform, prevTarget, snap) => {
        if (px <= 840) return 0;
        if (py >= 500 && px <= 960) return 0;
        if (py >= 290 && py <= 350 && px <= 1940) return 540;
        if (py >= 280 && py <= 360 && px >= 1980) return 1040;
        if (py <= 260 && px >= 1040) return 980;
        if (py >= 400 && px >= 1400) return 980;
        if (snap) return px >= 1040 ? 980 : 0;
        return prevTarget;
      }
    }
  };

  function computeCameraTarget(st, lv, prevTarget = cameraTargetX, snap = false) {
    const worldW = Optics.getWorldWidth(lv);
    const maxCam = Math.max(0, worldW - Optics.LOGIC_W);
    if (maxCam <= 0) return 0;
    const px = st.player.x;
    const py = st.player.y;
    const onPlatform = !!(st.player.support && st.player.support.terrain === "platform");

    // Optional small per-level camera framing config (with overlap & hysteresis)
    const preset = (lv && lv.camera) || CAMERA_PRESETS[lv && lv.key];
    if (preset) {
      const pad = preset.pad !== undefined ? preset.pad : 120;
      let target;
      if (typeof preset.pickTarget === "function") {
        target = Math.max(0, Math.min(maxCam, preset.pickTarget(px, py, onPlatform, prevTarget, snap)));
      } else {
        const westX = Math.max(0, Math.min(maxCam, preset.westX ?? 0));
        const eastX = Math.max(0, Math.min(maxCam, preset.eastX ?? maxCam));
        target = prevTarget >= (westX + eastX) * 0.5 ? eastX : westX;
        if (typeof preset.enterEastAt === "function" && preset.enterEastAt(px, py, onPlatform)) {
          target = eastX;
        } else if (typeof preset.enterWestAt === "function" && preset.enterWestAt(px, py, onPlatform)) {
          target = westX;
        } else if (preset.eastEnterX !== undefined && px >= preset.eastEnterX) {
          target = eastX;
        } else if (preset.westEnterX !== undefined && px <= preset.westEnterX && !onPlatform) {
          target = westX;
        } else if (snap) {
          target = px >= 1020 ? eastX : westX;
        }
      }
      if (px - target < pad) target = Math.max(0, px - Math.max(pad, 140));
      if (px - target > Optics.LOGIC_W - pad) target = Math.min(maxCam, px - Optics.LOGIC_W + Math.max(pad, 140));
      return Math.max(0, Math.min(maxCam, target));
    }

    // Existing 1-3《消失的楼层》and generic wide-map framing (kept untouched)
    let target;
    if (px <= 820 && py <= 420) {
      target = 0;
    } else if (px >= 1480 && (py > 240 || onPlatform)) {
      target = Math.min(maxCam, 1240);
    } else if (px >= 1820) {
      target = Math.min(maxCam, 1240);
    } else if (px > 820) {
      target = Math.min(maxCam, 560);
    } else {
      target = 0;
    }
    if (px - target < 120) target = Math.max(0, px - 220);
    if (px - target > Optics.LOGIC_W - 120) target = Math.min(maxCam, px - Optics.LOGIC_W + 220);
    return Math.max(0, Math.min(maxCam, target));
  }

  function snapCameraToPlayer() {
    cameraTargetX = computeCameraTarget(state, currentLevel(), cameraTargetX, true);
    cameraX = cameraTargetX;
    cameraPan = null;
  }

  function updateCamera(dt) {
    // Map the entire gesture to a stationary page. Freeze a pan the instant
    // the player touches down, including during a new walk or drop.
    if (gesture || state.lens.dragging || state.player.walking || state.player.falling) return;
    const target = computeCameraTarget(state, currentLevel(), cameraTargetX);
    if (target !== cameraTargetX) {
      cameraTargetX = target;
      const distance = Math.abs(target - cameraX);
      cameraPan = { from: cameraX, duration: Math.min(0.58, 0.22 + distance / 2700), time: 0 };
    }
    if (!cameraPan) return;
    cameraPan.time += dt;
    const t = cameraPan.time / cameraPan.duration;
    if (t >= 1 || reduceMotion?.matches) {
      cameraX = cameraTargetX;
      cameraPan = null;
    } else {
      cameraX = cameraPan.from + (cameraTargetX - cameraPan.from) * t * t * (3 - 2 * t);
    }
  }

  function lensOptionSvg(m) {
    if (m < 1) {
      // Concave biconcave silhouette )( inside subtle blue circle
      return '<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">' +
        '<circle cx="16" cy="16" r="14" fill="none" stroke="currentColor" stroke-width="1.3" stroke-dasharray="3 2" opacity="0.6"/>' +
        '<path d="M10 6 L22 6 Q17 16 22 26 L10 26 Q15 16 10 6 Z" fill="rgba(69,132,190,0.22)" stroke="currentColor" stroke-width="1.6"/>' +
        '</svg>';
    }
    // Convex biconvex silhouette () inside crisp circle
    return '<svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">' +
      '<circle cx="16" cy="16" r="14" fill="none" stroke="currentColor" stroke-width="1.3" opacity="0.45"/>' +
      '<path d="M16 5 Q23 16 16 27 Q9 16 16 5 Z" fill="rgba(22,32,42,0.12)" stroke="currentColor" stroke-width="1.6"/>' +
      '</svg>';
  }

  function formatLensLabel(m) {
    return m < 1 ? "×½" : "×2";
  }

  function isSingleRail(lv) {
    return !lv.backRoom && lv.mounts.length === 1 && lv.mounts[0].kind === "rail" &&
      WorldState.getLensOptions(lv).length === 1;
  }

  // The rack, lens buttons, rail sockets and handle share the same transaction.
  // A free lens stays in hand during a fall. A rail can only engage after a safe stow.
  function operateLens(target = null, requestedM) {
    if (state.player.falling || state.won) return;
    cancelGesture();
    const lv = currentLevel();
    const m = requestedM ?? state.lens.m;
    const rail = target && target.kind === "rail";
    if (rail && state.lens.mountId === target.id && state.lens.m === m) return;
    const cancel = target && armedMountId === target.id && armedLensM === m;
    armedMountId = null;
    armedLensM = null;
    const stowing = !state.lens.inRack;
    if (stowing) {
      const result = WorldState.rackLens(state, lv);
      if (!result.ok) {
        playSfx("block");
        recordFailureSpot(lv, state.player.x, state.player.y, "stow_blocked");
        syncUI();
        return;
      }
      if (!rail || result.startedFall) playSfx("stow");
    }

    if (rail && !state.player.falling) {
      // Keep just the pre-stow snapshot even when the undo stack is at capacity.
      const history = stowing && state.history.slice();
      const result = WorldState.mountLens(state, lv, target.id, undefined, undefined, m);
      if (result.ok && history) state.history = history;
      playSfx(result.ok ? "mount" : "block");
    } else if (target && !rail && !cancel) {
      armedMountId = target.id;
      armedLensM = m;
      if (!stowing) playSfx("arm");
    }
    syncUI();
  }

  function buildLensOptions(lv) {
    const opts = WorldState.getLensOptions(lv);
    lensOptionsEl.innerHTML = "";
    if (opts.length <= 1) {
      lensOptionsEl.hidden = true;
      return;
    }
    lensOptionsEl.hidden = false;
    for (const m of opts) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lens-opt-btn " + (m < 1 ? "concave" : "convex");
      btn.dataset.m = String(m);
      btn.innerHTML =
        `<span class="lens-opt-glyph">${lensOptionSvg(m)}</span>` +
        `<span class="lens-opt-meta"><span class="lens-opt-label">${formatLensLabel(m)}</span><span class="lens-opt-state"></span></span>`;
      const target = lv.mounts.find((mnt) => mnt.kind === "free") || lv.mounts[0];
      btn.addEventListener("click", () => operateLens(target, m));
      lensOptionsEl.appendChild(btn);
    }
  }

  function buildLevelSockets(lv) {
    rackSockets.innerHTML = "";
    for (const m of lv.mounts) {
      const btn = document.createElement("button");
      btn.className = "socket-btn";
      btn.dataset.mountId = m.id;
      btn.addEventListener("click", () => operateLens(m));
      rackSockets.appendChild(btn);
    }
  }

  function countClearDoorways(st, lv) {
    if (!st || !lv || !lv.backRoom || !lv.passages?.length || !WorldState.inspectDoorway) return 0;
    let n = 0;
    for (const d of lv.passages) {
      const dw = WorldState.inspectDoorway(st, lv, d.id);
      if (dw && dw.bothSidesClear) n += 1;
    }
    return n;
  }

  function triggerPassagePeek(doorId, duration = 2.0) {
    if (!doorId) return;
    passagePeek = { doorId, timer: duration };
    paintTail = 12;
  }

  function stopSketchAnim() {
    if (sketchAnimId) {
      cancelAnimationFrame(sketchAnimId);
      sketchAnimId = 0;
    }
  }

  function renderFinaleSketch(summary, animate = false) {
    if (!finaleSketchCanvas || !Journal) return;
    stopSketchAnim();
    const cssW = 420;
    const cssH = 188;
    const dpr = Math.min(2, root.devicePixelRatio || 1);
    if (finaleSketchCanvas.width !== Math.round(cssW * dpr) || finaleSketchCanvas.height !== Math.round(cssH * dpr)) {
      finaleSketchCanvas.width = Math.round(cssW * dpr);
      finaleSketchCanvas.height = Math.round(cssH * dpr);
    }
    const sctx = finaleSketchCanvas.getContext("2d");
    if (!sctx) return;

    const paintFrame = (prog) => {
      sctx.save();
      sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      Journal.drawLastPageSketch(sctx, summary, cssW, cssH, prog);
      sctx.restore();
    };

    if (!animate || reduceMotion?.matches) {
      paintFrame(1);
      return;
    }
    const duration = 1280;
    const t0 = performance.now();
    const stepAnim = (now) => {
      const raw = Math.min(1, Math.max(0, (now - t0) / duration));
      const eased = 1 - Math.pow(1 - raw, 2.2);
      paintFrame(eased);
      if (raw < 1) {
        sketchAnimId = requestAnimationFrame(stepAnim);
      } else {
        sketchAnimId = 0;
      }
    };
    sketchAnimId = requestAnimationFrame(stepAnim);
  }

  function openLastPageJournal(animate = true) {
    if (!Journal || root.OA_EDITOR_PREVIEW) return;
    if (useCompactPicker()) {
      openJournalBook(Journal.PAGES.length - 1, animate);
      return;
    }
    const rec = Journal.getLastPageRecord();
    if (!selectedFinaleVariant || !rec.variants[selectedFinaleVariant]) {
      selectedFinaleVariant = rec.latest;
    }
    journalOpen = true;
    finaleDismissed = false;
    pendingSketchAnimate = !!animate;
    lastSketchKey = "";
    syncUI();
  }

  function stopBookAnim() {
    if (bookAnimId) {
      cancelAnimationFrame(bookAnimId);
      bookAnimId = 0;
    }
  }

  function defaultBookPageIndex() {
    if (!Journal) return 0;
    if (!coverOpen && levelsData) {
      const cur = Journal.resolvePageMeta(currentLevel());
      if (cur) return cur.index;
    }
    const snap = Journal.getBookSnapshot(clearedIds);
    // Open at the most recently cleared page if any, else Page 1
    let latestIdx = -1;
    let latestAt = -1;
    snap.forEach((p, idx) => {
      if (!p.cleared) return;
      const rec = p.latest && p.variants[p.latest];
      const at = rec && rec.at ? rec.at : 0;
      if (latestIdx < 0 || at >= latestAt) {
        latestIdx = idx;
        latestAt = at;
      }
    });
    return latestIdx >= 0 ? latestIdx : 0;
  }

  function renderBookPage(animate = false, turnDir = 0) {
    if (!journalModal || !journalCanvas || !Journal) return;
    stopBookAnim();
    const pages = Journal.getBookSnapshot(clearedIds);
    const total = pages.length;
    bookPageIdx = Math.max(0, Math.min(total - 1, bookPageIdx));
    const page = pages[bookPageIdx];
    const isLast = page.key === "last-page";

    if (journalBook) journalBook.dataset.chapter = String(page.chapter);
    if (journalChapter) journalChapter.textContent = page.chapterTitle;
    if (journalFolio) journalFolio.textContent = `${String(bookPageIdx + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;
    if (journalPageTitle) journalPageTitle.textContent = page.title;

    let summary = null;
    let variantKey = page.latest;
    if (page.cleared) {
      if (isLast) {
        if (!bookLastVariant || !page.variants[bookLastVariant]) {
          bookLastVariant = page.latest;
        }
        variantKey = bookLastVariant || "legacy";
        summary = bookLastVariant ? page.variants[bookLastVariant] : null;
      } else {
        summary = page.latest ? page.variants[page.latest] : null;
      }
    }

    if (journalVariantTag) {
      if (page.cleared && isLast && summary) {
        journalVariantTag.textContent = Journal.getVariantMeta(variantKey).title;
        journalVariantTag.hidden = false;
      } else {
        journalVariantTag.hidden = true;
      }
    }

    if (btnJournalCorner) {
      if (page.cleared && isLast && page.order.length > 1) {
        const curPos = Math.max(0, page.order.indexOf(variantKey));
        const nextVar = page.order[(curPos + 1) % page.order.length];
        btnJournalCorner.textContent = `切换：${Journal.getVariantMeta(nextVar).short} (${curPos + 1}/${page.order.length})`;
        btnJournalCorner.hidden = false;
      } else {
        btnJournalCorner.hidden = true;
      }
    }

    if (journalCaption) {
      if (!page.cleared) {
        journalCaption.textContent = "还没走到这一页";
        journalCaption.classList.add("is-blank");
      } else if (isLast) {
        journalCaption.textContent = Journal.getVariantMeta(variantKey).quote;
        journalCaption.classList.remove("is-blank");
      } else {
        journalCaption.textContent = page.caption;
        journalCaption.classList.remove("is-blank");
      }
    }

    if (btnJournalPrev) btnJournalPrev.disabled = bookPageIdx <= 0;
    if (btnJournalNext) btnJournalNext.disabled = bookPageIdx >= total - 1;

    if (journalIndex) {
      journalIndex.replaceChildren(...pages.map((p, idx) => {
        const dot = document.createElement("button");
        dot.type = "button";
        dot.className = "journal-dot" + (p.cleared ? " cleared" : "") + (idx === bookPageIdx ? " active" : "");
        dot.setAttribute("role", "tab");
        dot.setAttribute("aria-selected", String(idx === bookPageIdx));
        dot.setAttribute("aria-label", `${p.title}${p.cleared ? "（已记录）" : "（空白页）"}`);
        dot.title = p.title;
        dot.addEventListener("click", () => goJournalPage(idx));
        return dot;
      }));
    }

    if (btnJournalGo) {
      const targetLvIdx = levelsData
        ? levelsData.levels.findIndex((lv) => levelProgressKey(lv) === page.key || lv.id === page.id)
        : -1;
      const showGo = useCompactPicker() && targetLvIdx >= 0;
      btnJournalGo.hidden = !showGo;
      btnJournalGo.dataset.levelIndex = String(targetLvIdx);
      btnJournalGo.textContent = page.cleared ? "重玩这一关" : "前往这一关";
    }

    if (journalStage && turnDir !== 0 && !reduceMotion?.matches) {
      journalStage.classList.remove("turning-next", "turning-prev");
      void journalStage.offsetWidth;
      journalStage.classList.add(turnDir > 0 ? "turning-next" : "turning-prev");
    }

    const cssW = 520;
    const cssH = 250;
    const dpr = Math.min(2, root.devicePixelRatio || 1);
    if (journalCanvas.width !== Math.round(cssW * dpr) || journalCanvas.height !== Math.round(cssH * dpr)) {
      journalCanvas.width = Math.round(cssW * dpr);
      journalCanvas.height = Math.round(cssH * dpr);
    }
    const jctx = journalCanvas.getContext("2d");
    if (!jctx) return;

    const paintFrame = (prog) => {
      jctx.save();
      jctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      Journal.drawPageSketch(jctx, page.key, {
        cleared: page.cleared,
        summary,
        width: cssW,
        height: cssH,
        progress: prog
      });
      jctx.restore();
    };

    if (!animate || !page.cleared || reduceMotion?.matches) {
      paintFrame(1);
      return;
    }
    const duration = isLast ? 1180 : 760;
    const t0 = performance.now();
    const stepAnim = (now) => {
      const raw = Math.min(1, Math.max(0, (now - t0) / duration));
      const eased = 1 - Math.pow(1 - raw, 2.2);
      paintFrame(eased);
      if (raw < 1) {
        bookAnimId = requestAnimationFrame(stepAnim);
      } else {
        bookAnimId = 0;
      }
    };
    bookAnimId = requestAnimationFrame(stepAnim);
  }

  function openJournalBook(pageIdx, animate = true) {
    if (!journalModal || !Journal || root.OA_EDITOR_PREVIEW) return;
    menuOpen = false;
    journalOpen = false;
    stopSketchAnim();
    bookPageIdx = typeof pageIdx === "number" ? pageIdx : defaultBookPageIndex();
    bookLastVariant = null;
    bookOpen = true;
    journalModal.hidden = false;
    if (notebookCover) notebookCover.inert = true;
    if (appShell) appShell.inert = true;
    playSfx("flip");
    renderBookPage(animate, 0);
    if (btnJournalClose) btnJournalClose.focus({ preventScroll: true });
    syncUI();
  }

  function closeJournalBook() {
    if (!bookOpen) return;
    bookOpen = false;
    stopBookAnim();
    if (journalModal) journalModal.hidden = true;
    if (notebookCover) notebookCover.inert = false;
    if (appShell) appShell.inert = coverOpen;
    syncCoverUI();
    syncUI();
  }

  function goJournalPage(targetIdx) {
    if (!bookOpen || !Journal) return;
    const clamped = Math.max(0, Math.min(Journal.PAGES.length - 1, targetIdx));
    if (clamped === bookPageIdx) return;
    const dir = clamped > bookPageIdx ? 1 : -1;
    bookPageIdx = clamped;
    playSfx("flip");
    renderBookPage(true, dir);
  }

  function turnJournalPage(delta) {
    goJournalPage(bookPageIdx + delta);
  }

  function syncFinaleCardContent(lv, visible) {
    if (!finaleCard) return;
    if (!visible) {
      stopSketchAnim();
      lastSketchKey = "";
      return;
    }
    const rec = Journal ? Journal.getLastPageRecord() : { latest: null, variants: {}, order: [] };
    if (!selectedFinaleVariant || !rec.variants[selectedFinaleVariant]) {
      selectedFinaleVariant = rec.latest;
    }
    const summary = selectedFinaleVariant ? rec.variants[selectedFinaleVariant] : null;
    const variantKey = summary ? summary.variant : "legacy";
    const meta = Journal ? Journal.getVariantMeta(variantKey) : { title: "光学学徒手札", quote: "" };

    if (finaleProgressBadge) {
      const total = levelsData.levels.length;
      finaleProgressBadge.textContent =
        total === 1
          ? "3-3 最后一页"
          : `已完成 ${countClearedInPack()} / ${total} 关`;
    }
    if (finaleTitle) finaleTitle.textContent = meta.title;
    if (finaleQuote) finaleQuote.textContent = meta.quote;

    if (finaleSketchBar && finaleVariantTabs && finaleVariantCount) {
      finaleVariantTabs.replaceChildren();
      if (rec.order.length > 1) {
        for (const vKey of rec.order) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "finale-variant-btn" + (vKey === variantKey ? " active" : "");
          b.setAttribute("aria-pressed", String(vKey === variantKey));
          b.textContent = Journal.getVariantMeta(vKey).short;
          b.addEventListener("click", () => {
            selectedFinaleVariant = vKey;
            pendingSketchAnimate = false;
            lastSketchKey = "";
            syncFinaleCardContent(lv, true);
          });
          finaleVariantTabs.appendChild(b);
        }
        finaleVariantCount.textContent = `已记录 ${rec.order.length} 种结局`;
        finaleSketchBar.hidden = false;
      } else if (rec.order.length === 1) {
        finaleVariantCount.textContent = "已记录 1 / 2 种结局";
        finaleSketchBar.hidden = false;
      } else {
        finaleSketchBar.hidden = true;
      }
    }

    if (btnFinaleBook) btnFinaleBook.hidden = !useCompactPicker();
    if (btnFinaleChapters) btnFinaleChapters.hidden = !useCompactPicker();
    if (btnFinaleFirst) {
      btnFinaleFirst.textContent = levelsData.levels.length <= 1 ? "重玩本关" : "回到 1-1 初见";
    }

    const sketchKey = `${variantKey}|${summary ? summary.at : "legacy"}`;
    if (sketchKey !== lastSketchKey) {
      lastSketchKey = sketchKey;
      const shouldAnim = pendingSketchAnimate;
      pendingSketchAnimate = false;
      renderFinaleSketch(summary, shouldAnim);
    }
  }

  function selectLevel(idx, isInitialBoot = false) {
    cancelGesture();
    beforeRestart = null;
    pointer.active = false;
    armedMountId = null;
    armedLensM = null;
    journalOpen = false;
    stopSketchAnim();
    peekOtherRoom = false;
    keyQHeld = false;
    passagePeek = null;
    pendingDoorInspectId = null;
    hintOpen = false;
    hintDepth = 1;
    lastHintStateKey = "";
    hintSpotOn = false;
    currentHintSpot = null;
    lastHintSpotKey = "";
    menuOpen = false;
    finaleDismissed = false;
    journalOpen = false;
    stopSketchAnim();
    lastSketchKey = "";
    roomFlipFlash = 0;
    peekOtherRoom = false;
    keyQHeld = false;
    passagePeek = null;
    pendingDoorInspectId = null;
    lastExactSnapCount = 0;
    const prevChapter = state && levelsData.levels[activeLevelIdx] ? levelsData.levels[activeLevelIdx].chapter : "";
    activeLevelIdx = Math.max(0, Math.min(levelsData.levels.length - 1, idx));
    const lv = currentLevel();
    const restored = canBookmark() ? bookmarks.restore(lv) : null;
    state = restored ? restored.state : WorldState.createLevelState(lv);
    if (restored && restored.pending) {
      const free = lv.mounts.find((m) => m.kind === "free");
      if (free) {
        armedMountId = free.id;
        armedLensM = restored.pending;
      }
    }
    savedStep = state.history[state.history.length - 1] || null;
    savedPending = armedLensM;
    winReported = false;
    lastClearDoorCount = countClearDoorways(state, lv);
    if (!isInitialBoot && !coverOpen) {
      if (lv.chapter && lv.chapter !== prevChapter) playSfx("flip");
      showPageTurnToast(lv);
    }
    if (!unopened && !root.OA_EDITOR_PREVIEW) {
      const stStat = getLevelStat(lv);
      stStat.enters += 1;
      stStat.runSec = restored ? restored.elapsed : 0;
      savePlaytestStats();
      rememberPage(activeLevelIdx);
    }
    snapCameraToPlayer();

    if (!unopened && levelsData.levels.length > 1 && !root.OA_EDITOR_PREVIEW) {
      document.title = "光学学徒手札 · " + (lv.title || lv.id);
      try {
        if (root.history && root.history.replaceState) {
          root.history.replaceState(null, "", "#" + lv.id);
        }
      } catch (_e) {
        // Ignore history errors on restricted origins.
      }
    }

    document.querySelectorAll(".tab-btn").forEach((b, i) => {
      b.classList.toggle("active", i === activeLevelIdx);
    });
    buildLevelMenu();
    buildLensOptions(lv);
    buildLevelSockets(lv);
    syncUI();
  }

  function syncUI() {
    paintTail = 12;
    placementPreview = null;
    if (state.history.length || state.won) beforeRestart = null;
    const lv = currentLevel();
    syncMusicState(lv);
    const locked = !!state.player.falling;
    savePosition();
    const lensOpts = WorldState.getLensOptions(lv);
    const hasDualLens = lensOpts.length > 1;
    const singleRail = isSingleRail(lv);
    if (appShell) {
      appShell.classList.toggle("book-layout", useCompactPicker() || levelsData.levels.length === 1);
      appShell.classList.toggle("single-rail", singleRail);
      appShell.classList.toggle("single-free", !hasDualLens && lv.mounts.length === 1 && lv.mounts[0].kind === "free");
      appShell.classList.toggle(
        "chapter-blueprint",
        Renderer.isBlueprintStyle ? Renderer.isBlueprintStyle(lv) : false
      );
    }

    if (root.OA_EDITOR_PREVIEW && state.won && !winReported) {
      root.parent.postMessage({ type: "oa-win", levelId: lv.id }, "*");
      winReported = true;
    }
    if (state.won && !root.OA_EDITOR_PREVIEW) {
      if (!winReported) {
        winReported = true;
        const firstClear = markLevelCleared(lv);
        if (Journal) {
          const recorded = Journal.recordClear(state, lv);
          if (recorded && Journal.isLastPageLevel(lv)) {
            selectedFinaleVariant = recorded.variant;
            pendingSketchAnimate = true;
            lastSketchKey = "";
          }
        }
        finaleDismissed = !firstClear && lv.key !== "last-page";
        if (canBookmark()) rememberPage(nextUnread(activeLevelIdx));
        playSfx("win");
        const stStat = getLevelStat(lv);
        if (stStat) {
          stStat.clears += 1;
          stStat.lastClearSec = Math.round(stStat.runSec * 10) / 10;
          if (stStat.bestClearSec == null || stStat.lastClearSec < stStat.bestClearSec) {
            stStat.bestClearSec = stStat.lastClearSec;
          }
          savePlaytestStats();
        }
      }
    }
    if (!state.won) {
      winReported = false;
      lastClearDoorCount = countClearDoorways(state, lv);
      finaleDismissed = false;
    }

    if (finaleCard) {
      const complete = countClearedInPack() === levelsData.levels.length;
      const isLastPage = !!(Journal && Journal.isLastPageLevel(lv));
      const autoFinale = !!(
        state.won &&
        !root.OA_EDITOR_PREVIEW &&
        !finaleDismissed &&
        ((canBookmark() && levelsData.levels.length === 9 && complete) ||
          (levelsData.levels.length === 1 && isLastPage))
      );
      const showFinale = !!(journalOpen || autoFinale);
      finaleCard.hidden = !showFinale;
      syncFinaleCardContent(lv, showFinale);
    }

    if (useCompactPicker() && btnLevelPicker && levelMenu) {
      const done = clearedIds.has(levelProgressKey(lv)) ? " ✓" : "";
      btnLevelPicker.replaceChildren();
      const titleSpan = document.createElement("span");
      titleSpan.textContent = String(lv.title || lv.id) + done;
      const countSpan = document.createElement("span");
      countSpan.className = "level-picker-count";
      countSpan.textContent = `${activeLevelIdx + 1}/${levelsData.levels.length} ▾`;
      btnLevelPicker.append(titleSpan, countSpan);
      btnLevelPicker.setAttribute("aria-expanded", String(menuOpen));
      btnPrevLevel.disabled = activeLevelIdx <= 0;
      btnNextLevel.disabled = activeLevelIdx >= levelsData.levels.length - 1;
      levelMenu.hidden = !menuOpen;
      document.getElementById("menuShade").hidden = !menuOpen;
      document.getElementById("levelTabs").inert = menuOpen;
      document.querySelector(".actions").inert = menuOpen;
      document.querySelector(".desk-area").inert = menuOpen;
    } else if (levelMenu) {
      levelMenu.hidden = true;
    }

    if (winBar && winBarText && btnWinNext) {
      const showWinBar = state.won && !root.OA_EDITOR_PREVIEW && (!finaleCard || finaleCard.hidden);
      winBar.hidden = !showWinBar;
      if (btnWinJournal) {
        const showJournalBtn = !!(showWinBar && Journal && Journal.isLastPageLevel(lv));
        btnWinJournal.hidden = !showJournalBtn;
      }
      if (showWinBar) {
        if (levelsData.levels.length <= 1) {
          winBarText.textContent = `已过关 · ${lv.title || lv.id}`;
          btnWinNext.hidden = true;
        } else {
          btnWinNext.hidden = false;
          const isLast = activeLevelIdx >= levelsData.levels.length - 1;
          if (isLast) {
            const unread = nextUnread(activeLevelIdx);
            const next = levelsData.levels[Math.max(0, unread)];
            winBarText.textContent = "已完成 " + countClearedInPack() + " / " + levelsData.levels.length + " 关";
            btnWinNext.textContent = (unread < 0 ? "回到 " : "继续 ") + next.title;
          } else {
            const nextLv = levelsData.levels[activeLevelIdx + 1];
            winBarText.textContent = `已过关 · ${lv.title || lv.id}`;
            btnWinNext.textContent = `下一关：${nextLv.title || nextLv.id} →`;
          }
        }
      }
    }

    roomPanel.hidden = !lv.backRoom;
    if (lv.backRoom) {
      const coarse = !!root.matchMedia?.("(pointer: coarse)").matches;
      const key = coarse ? "" : " (E)";
      const peekKey = coarse ? "" : " (Q)";
      const pCheck = WorldState.inspectPassage(state, lv);
      roomName.textContent = state.room ? "当前 · 后景" : "当前 · 前景";
      if (btnPeekRoom) {
        const otherLabel = state.room ? "前景" : "后景";
        btnPeekRoom.textContent = (peekOtherRoom ? "返回" + (state.room ? "后景" : "前景") : "看" + otherLabel) + peekKey;
        btnPeekRoom.setAttribute("aria-pressed", String(peekOtherRoom));
        btnPeekRoom.disabled = locked || state.won;
      }
      if (pCheck.status === "at_door_blocked") {
        btnRoom.textContent = (state.room ? "前景受阻" : "后景受阻") + key;
        btnRoom.disabled = locked;
        btnRoom.dataset.state = "blocked";
        btnRoom.setAttribute("aria-disabled", "true");
      } else if (pCheck.status === "ready") {
        btnRoom.textContent = (state.room ? "去前景" : "去后景") + key;
        btnRoom.disabled = locked;
        btnRoom.dataset.state = "ready";
        btnRoom.setAttribute("aria-disabled", "false");
      } else {
        btnRoom.textContent = (state.room ? "去前景" : "去后景") + key;
        btnRoom.disabled = true;
        btnRoom.dataset.state = "none";
        btnRoom.setAttribute("aria-disabled", "true");
      }
    } else {
      peekOtherRoom = false;
    }
    document.getElementById("rackLensIcon").textContent = state.lens.m.toFixed(1) + "×";

    // Preserve armedMountId / armedLensM during mid-fall lock so landing does NOT lose selection
    // (still requires a fresh post-landing click/tap to place; never auto-places).
    if (!state.lens.inRack || state.won) {
      armedMountId = null;
      armedLensM = null;
    }
    if (armedMountId && !lv.mounts.some((m) => m.id === armedMountId && m.kind === "free")) {
      armedMountId = null;
      armedLensM = null;
    }

    canvas.classList.toggle("arming", !!(armedMountId && !locked));

    // Rack slot & button state (locked during fall; undo/reset remain available!)
    btnRack.disabled = locked || (state.lens.inRack && !singleRail && !armedMountId) || state.won;
    btnRack.textContent = singleRail
      ? (state.lens.inRack ? "装回" : "收起") + (state.lens.m < 1 ? "凹镜 ×½" : "凸镜 ×2")
      : armedMountId ? "取消待放" : state.lens.inRack ? "镜已在架" : "回架收镜";
    btnRack.classList.toggle("rack-holding", state.lens.inRack);

    const hasFreeMount = lv.mounts.some((m) => m.kind === "free");
    rackSlot.hidden = hasDualLens;
    rackSlot.tabIndex = hasFreeMount && !locked && !state.won ? 0 : -1;
    rackSlot.setAttribute("aria-disabled", String(rackSlot.tabIndex < 0));
    document.getElementById("rackLensIcon").textContent = formatLensLabel(state.lens.m);
    rackSlot.classList.toggle("occupied", state.lens.inRack);
    rackSlot.classList.toggle("arming", !!(armedMountId && !locked));
    rackSlot.classList.toggle("repositionable", !!(hasFreeMount && !locked && !state.won));
    rackStateText.textContent = locked
      ? "下落锁镜"
      : armedMountId
      ? "点画面放置"
      : state.lens.inRack
      ? `待取 (${state.lens.m.toFixed(1)}×)`
      : hasFreeMount
      ? "使用中 · 点此换位"
      : "使用中";

    if (hasDualLens) {
      lensOptionsEl.hidden = false;
      const optBtns = lensOptionsEl.querySelectorAll(".lens-opt-btn");
      optBtns.forEach((btn) => {
        const m = Number(btn.dataset.m);
        const isMounted = !state.lens.inRack && state.lens.m === m;
        const isArmed = state.lens.inRack && armedMountId && armedLensM === m;
        btn.classList.toggle("mounted", isMounted);
        btn.classList.toggle("arming", !!isArmed);
        btn.setAttribute("aria-pressed", String(!!(isMounted || isArmed)));
        btn.disabled = locked || (isMounted && !hasFreeMount) || state.won;
        const stateEl = btn.querySelector(".lens-opt-state");
        if (stateEl) {
          stateEl.textContent = locked
            ? isArmed
              ? "落锁 · 待放"
              : "落锁"
            : isMounted
            ? hasFreeMount
              ? "使用中 · 换位"
              : "使用中"
            : isArmed
            ? "待放 · 可微调"
            : state.lens.inRack
            ? "选取"
            : "换镜";
        }
      });
    } else {
      lensOptionsEl.hidden = true;
    }

    const onlyFreeMount = lv.mounts.length === 1 && lv.mounts[0].kind === "free";
    rackSockets.hidden = hasDualLens && onlyFreeMount;
    const btns = rackSockets.querySelectorAll(".socket-btn");
    lv.mounts.forEach((m, i) => {
      const btn = btns[i];
      if (!btn) return;
      const isHere = !state.lens.inRack && state.lens.mountId === m.id;
      const isArming = state.lens.inRack && armedMountId === m.id;
      btn.className = "socket-btn" + (isHere ? " mounted" : "") + (isArming ? " arming" : "");
      btn.textContent = isHere
        ? m.kind === "free"
          ? (state.lens.m < 1 ? "凹镜 ×½" : "凸镜 ×2") + " · 换位"
          : `● ${m.label || m.id}（当前）`
        : isArming
        ? "待放 · 按住微调"
        : m.kind === "free" && state.lens.inRack
        ? (state.lens.m < 1 ? "选取凹镜 ×½" : "选取凸镜 ×2")
        : `○ 装入：${m.label || m.id}`;
      btn.disabled = locked || (isHere && m.kind !== "free") || state.won;
    });

    btnUndo.disabled = !beforeRestart && state.history.length === 0 && !state.lens.dragging && !armedMountId;
    btnUndo.firstElementChild.textContent = beforeRestart ? "撤回重开" : armedMountId && state.history.length === 0 ? "取消" : "撤销";
    if (btnMusic && AudioFx && typeof AudioFx.isMusicMuted === "function") {
      const mMuted = AudioFx.isMusicMuted();
      btnMusic.setAttribute("aria-pressed", String(mMuted));
      btnMusic.classList.toggle("muted", mMuted);
      btnMusic.textContent = mMuted ? "音乐关" : "音乐开";
      btnMusic.title = mMuted ? "开启背景音乐" : "关闭背景音乐";
    }
    if (btnSound && AudioFx) {
      const sMuted = typeof AudioFx.isSfxMuted === "function" ? AudioFx.isSfxMuted() : AudioFx.isMuted();
      btnSound.setAttribute("aria-pressed", String(sMuted));
      btnSound.classList.toggle("muted", sMuted);
      btnSound.textContent = sMuted ? "音效关" : "音效开";
      btnSound.title = sMuted ? "开启操作音效" : "关闭操作音效";
    }
    const allowDebugUi =
      debugOn ||
      (() => {
        try {
          return new URLSearchParams(root.location && root.location.search).get("debug") === "1";
        } catch (_e) {
          return false;
        }
      })();
    btnDebug.hidden = !allowDebugUi;
    btnDebug.disabled = false;
    btnDebug.textContent = debugOn ? "调试层: 开 (G)" : "调试层: 关 (G)";
    btnDebug.classList.toggle("active-on", debugOn);
    function updateAudioDebugPill() {
      if (!statusPill) return;
      if (allowDebugUi && debugOn && AudioFx && typeof AudioFx.getMusicState === "function") {
        const ms = AudioFx.getMusicState();
        statusPill.dataset.audioDebug = "1";
        statusPill.textContent = `BGM ch=${ms.chapter} m=${ms.muted ? 1 : 0} play=${ms.playing} mode=${ms.fallback || "wa"} t=${(ms.offset || 0).toFixed(1)}s ctx=${ms.ctxState}/${ms.sr} buf=${ms.bufInfo} html=${ms.htmlInfo}${ms.lastError ? " err=" + ms.lastError : ""}`;
        statusPill.hidden = false;
      } else if (statusPill.dataset.audioDebug === "1") {
        delete statusPill.dataset.audioDebug;
        statusPill.hidden = true;
        statusPill.textContent = "";
      }
    }

    if (btnHint && hintCard) {
      btnHint.setAttribute("aria-expanded", String(hintOpen));
      hintCard.hidden = !hintOpen;
      let activeUiTarget = null;
      if ((hintOpen || hintSpotOn) && Hints && typeof Hints.getNextHint === "function") {
        const info = Hints.getNextHint(state, lv, { armedMountId, armedLensM });
        const layers = Array.isArray(info.layers) && info.layers.length > 0 ? info.layers : [info.text || ""];
        const totalLayers = layers.length;
        const stateKey = `${info.stage || ""}|${info.text || ""}`;
        if (stateKey !== lastHintStateKey) {
          // Only reset depth when hint card is closed; keep active walkthrough depth while card stays open!
          if (!hintOpen) hintDepth = 1;
          lastHintStateKey = stateKey;
          paintTail = 12;
        }
        const clampedDepth = Math.max(1, Math.min(totalLayers, hintDepth));
        const nextGuide = info.guide || (info.spot ? { spot: info.spot } : null);
        const guideKey = nextGuide
          ? JSON.stringify([nextGuide.spot || null, nextGuide.walkSpot || null, nextGuide.uiTarget || null])
          : "";
        const inMotion = !!(state.player.walking || state.player.falling);
        if (guideKey !== lastHintSpotKey) {
          if (!hintOpen && clampedDepth < 3) hintSpotOn = false;
          if (!nextGuide && (!hintOpen || state.won || !inMotion)) hintSpotOn = false;
          lastHintSpotKey = guideKey;
          paintTail = 12;
        }
        currentHintSpot = nextGuide;
        if (hintSpotOn && nextGuide && nextGuide.uiTarget) {
          activeUiTarget = nextGuide.uiTarget;
        }
        if (hintOpen) {
          const depthLabels = ["观察", "思路", "操作"];
          const layerSuffix = totalLayers > 1 ? ` (${clampedDepth}/${totalLayers} · ${depthLabels[clampedDepth - 1] || "提示"})` : "";
          hintStageTag.textContent = (info.stage ? "提示 · " + info.stage : "下一步提示") + layerSuffix;
          const body = layers[clampedDepth - 1] || info.text || "";
          const tag = "【" + info.stage + "】";
          hintCardBody.textContent = body.startsWith(tag) ? body.slice(tag.length) : body;
          // Keep the suggested destination uncovered on a landscape phone (predict target camera so panning doesn't stale-flip).
          const point = nextGuide && (nextGuide.spot || nextGuide.walkSpot);
          const camRef = computeCameraTarget(state, lv, cameraTargetX);
          hintCard.classList.toggle("hint-left", !!(hintSpotOn && point && point.x - camRef > Optics.LOGIC_W / 2));
          if (hintCardFoot && btnHintSpot && btnHintMore) {
            const hasMore = clampedDepth < totalLayers;
            const showSpotBtn = !!nextGuide;
            btnHintMore.hidden = !hasMore;
            if (hasMore) {
              btnHintMore.textContent = clampedDepth === 1 ? "看思路 (2/3)" : "看具体操作并标出 (3/3)";
            }
            btnHintSpot.hidden = !showSpotBtn;
            btnHintSpot.setAttribute("aria-pressed", String(hintSpotOn));
            btnHintSpot.textContent = hintSpotOn ? "隐藏画面指引" : "在画面标出位置";
            hintCardFoot.hidden = !hasMore && !showSpotBtn;
          }
        }
      } else {
        hintSpotOn = false;
        currentHintSpot = null;
        lastHintSpotKey = "";
        if (hintCardFoot) hintCardFoot.hidden = true;
      }
      // Highlight exact UI control when visual hint points to a topbar or side-rack button
      document.querySelectorAll(".hint-target-highlight").forEach((el) => el.classList.remove("hint-target-highlight"));
      if (activeUiTarget && !state.won && !locked && !menuOpen && !coverOpen) {
        let targetEl = null;
        if (activeUiTarget === "rack") targetEl = btnRack;
        else if (activeUiTarget === "room") targetEl = btnRoom;
        else if (activeUiTarget === "undo") targetEl = btnUndo;
        else if (activeUiTarget === "rack-arm") {
          targetEl = !rackSlot.hidden && rackSlot.offsetParent ? rackSlot : rackSockets.querySelector(".socket-btn");
        } else if (activeUiTarget === "lens-2" || activeUiTarget === "lens-0.5") {
          const wantM = activeUiTarget === "lens-0.5" ? "0.5" : "2";
          targetEl = lensOptionsEl.querySelector(`.lens-opt-btn[data-m="${wantM}"]`);
        } else if (activeUiTarget.startsWith("socket:")) {
          const mId = activeUiTarget.slice(7);
          targetEl = isSingleRail(lv) ? btnRack : Array.from(rackSockets.children).find((b) => b.dataset.mountId === mId);
        }
        if (targetEl) targetEl.classList.add("hint-target-highlight");
      }
      btnHint.classList.toggle("active-on", hintOpen || hintSpotOn);
    }

    // Keep gameplay completely free of hint/failure popup text; rely on visual feedback on canvas.
    if (allowDebugUi && debugOn) {
      updateAudioDebugPill();
    } else {
      delete statusPill.dataset.audioDebug;
      statusPill.hidden = true;
      statusPill.textContent = "";
    }
  }

  function toViewCoords(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * Optics.LOGIC_W,
      y: ((e.clientY - rect.top) / rect.height) * Optics.LOGIC_H
    };
  }

  function toWorldCoords(e, camX = cameraX) {
    const sc = toViewCoords(e);
    return { x: sc.x + camX, y: sc.y };
  }

  function getLensGrabInfo(px, py, isTouch = false) {
    if (!Optics.isLiveActive(state.lens)) return { grab: false, onHandle: false, onRoadInside: false };
    const L = state.lens;
    const dist = Math.hypot(px - L.x, py - L.y);
    const ang = Math.PI * 0.25;
    const kx = L.x + Math.cos(ang) * (L.r + 36);
    const ky = L.y + Math.sin(ang) * (L.r + 36);
    if (Math.hypot(px - kx, py - ky) <= (isTouch ? 34 : 22)) {
      return { grab: true, onHandle: true, onRoadInside: false };
    }

    if (Math.abs(dist - L.r) <= (isTouch ? 22 : 18)) {
      return { grab: true, onHandle: false, onRoadInside: false };
    }

    const lv = currentLevel();
    const mnt = WorldState.getMountById(lv, L.mountId);
    if (mnt && (mnt.kind === "rail" || mnt.kind === "free") && dist <= L.r) {
      const onPlayer =
        Math.abs(px - state.player.x) <= 22 && py >= state.player.y - 52 && py <= state.player.y + 12;
      const onDoor =
        lv.backRoom &&
        lv.passages?.some((d) => Math.abs(px - d.x) <= 23 && py >= d.y - 62 && py < d.y - 8);
      const onGoal = !!WorldState.findVisibleGoalHit(state, lv, px, py, isTouch ? 6 : 2);
      const g = state.navGraph;
      const clickedRoad = g.nodes.some(
        (n) => px >= n.sx1 - 10 && px <= n.sx2 + 10 && py >= n.y - 44 && py <= n.y + 22
      );
      return {
        grab: true,
        onHandle: false,
        onRoadInside: !!(onPlayer || onDoor || onGoal || clickedRoad)
      };
    }
    return { grab: false, onHandle: false, onRoadInside: false };
  }

  function isCurrentRoomSurfaceNear(px, py) {
    const g = state && state.navGraph;
    if (!g) return false;
    return (
      g.nodes.some((n) => px >= n.sx1 - 20 && px <= n.sx2 + 20 && py >= n.y - 56 && py <= n.y + 36) ||
      g.raw.some((s) => px >= s.x1 - 16 && px <= s.x2 + 16 && Math.abs(py - s.y) <= 36)
    );
  }

  function isUnwalkableStructureAt(px, py, lv) {
    const mapped = Optics.screenToBase(px, py, state.lens, state.stamp);
    const activeLv = WorldState.roomLevel(lv, state.room);
    const hitActiveSolid = (activeLv.solids || []).some(
      (r) => !r.disabled && mapped.x >= r.x - 4 && mapped.x <= r.x + r.w + 4 && mapped.y >= r.y - 6 && mapped.y <= r.y + r.h + 4
    );
    if (hitActiveSolid) return true;

    if ((lv.goal.room ?? 0) === state.room) {
      if (Math.abs(mapped.x - lv.goal.x) <= 22 && mapped.y >= lv.goal.y - 54 && mapped.y <= lv.goal.y + 8) {
        return true;
      }
    }

    if (lv.backRoom) {
      const inactive = state.room ? lv : lv.backRoom;
      const hitGhost = (inactive.solids || []).some(
        (r) => !r.disabled && mapped.x >= r.x - 6 && mapped.x <= r.x + r.w + 6 && mapped.y >= r.y - 12 && mapped.y <= r.y + r.h + 6
      );
      if (hitGhost) return true;
    }
    return false;
  }

  function updateCanvasCursor(viewPt) {
    if (!canvas) return;
    if (state.won || state.player.falling) {
      canvas.style.cursor = "default";
      return;
    }
    if (gesture && gesture.dragging) {
      canvas.style.cursor = "grabbing";
      return;
    }
    if (armedMountId && state.lens.inRack) {
      canvas.style.cursor = "crosshair";
      return;
    }
    if (!viewPt || !pointer.active) {
      canvas.style.cursor = "default";
      return;
    }
    const px = viewPt.x + cameraX;
    const py = viewPt.y;
    const lv = currentLevel();
    const socket = findSocketAtPointer(px, py, false);
    if (socket && (state.lens.inRack || state.lens.mountId !== socket.id)) {
      canvas.style.cursor = "pointer";
      return;
    }
    const grabInfo = getLensGrabInfo(px, py, false);
    if (grabInfo.onHandle) {
      canvas.style.cursor = "pointer";
      return;
    }
    const onDoor =
      lv.backRoom &&
      lv.passages?.some((d) => Math.abs(px - d.x) <= 23 && py >= d.y - 62 && py < d.y - 8);
    const onGoal = !!WorldState.findVisibleGoalHit(state, lv, px, py, 2);
    if (onDoor || onGoal || isCurrentRoomSurfaceNear(px, py)) {
      canvas.style.cursor = "pointer";
      return;
    }
    if (grabInfo.grab) {
      canvas.style.cursor = "grab";
      return;
    }
    canvas.style.cursor = "default";
  }

  function findSocketAtPointer(px, py, isTouch = false) {
    const lv = currentLevel();
    const hitR = isTouch && state.lens.inRack ? 26 : 20;
    for (const m of lv.mounts) {
      if (m.kind !== "rail") continue;
      const sx = m.socketX !== undefined ? m.socketX : m.x1;
      const sy = m.socketY !== undefined ? m.socketY : m.y1;
      if (Math.hypot(px - sx, py - sy) <= hitR) return m;
    }
    return null;
  }

  function insideCanvas(pt) {
    return pt.x >= 0 && pt.y >= 0 && pt.x <= Optics.LOGIC_W && pt.y <= Optics.LOGIC_H;
  }

  // Hover shows the outline. Holding a selected lens shows the actual image
  // and exact seams, without changing support, history, sound or win state.
  function previewPlacement(lv) {
    if (!armedMountId || !state.lens.inRack || state.player.falling || !insideCanvas(pointer)) return null;
    const holding = !!(gesture && gesture.armMount && !gesture.socket);
    if (!holding && (!pointer.active || gesture)) return null;
    const m = armedLensM ?? state.lens.m;
    const pos = holding && !gesture.moved ? gesture.start : { x: pointer.x + cameraX, y: pointer.y };
    const key = [pos.x, pos.y, m, holding, state.player.x, state.player.y].join("/");
    if (placementPreview && placementPreview.key === key) return placementPreview;
    const aligned = WorldState.resolveFreePlacement(state, lv, pos.x, pos.y, 10, m);
    const preview = { ...aligned, key, m, holding };
    if (holding && !state.player.walking) {
      const probe = { ...WorldState.makeSnapshot(state), history: [], feedback: {}, navGraph: state.navGraph };
      const trial = WorldState.mountLens(probe, lv, armedMountId, aligned.x, aligned.y, m);
      preview.blocked = !trial.ok;
      if (trial.ok) preview.joins = probe.navGraph.rimConnections.filter((s) => s.exact);
    }
    placementPreview = preview;
    return preview;
  }

  function onPointerDown(e) {
    if (menuOpen || coverOpen || gesture || !e.isPrimary || e.button !== 0 || state.won || state.player.falling) return;
    if (peekOtherRoom && !keyQHeld) {
      peekOtherRoom = false;
      syncUI();
    }
    if (AudioFx && !root.OA_EDITOR_PREVIEW && typeof AudioFx.unlock === "function") {
      AudioFx.unlock();
    }
    const camX = cameraX;
    const viewPt = toViewCoords(e);
    const pt = { x: viewPt.x + camX, y: viewPt.y };
    const isTouch = e.pointerType === "touch";
    Object.assign(pointer, viewPt, { down: true, active: !isTouch });
    const socket = findSocketAtPointer(pt.x, pt.y, isTouch);
    const mount = socket && (state.lens.inRack || state.lens.mountId !== socket.id);
    const grabInfo = !mount && !armedMountId
      ? getLensGrabInfo(pt.x, pt.y, isTouch)
      : { grab: false, onHandle: false, onRoadInside: false };
    const dragThreshold = grabInfo.onRoadInside
      ? isTouch
        ? 16
        : 12
      : isTouch
      ? 6
      : 3;
    gesture = {
      id: e.pointerId,
      camX,
      start: pt,
      sx: e.clientX,
      sy: e.clientY,
      lensX: state.lens.x,
      lensY: state.lens.y,
      socket: mount ? socket : null,
      grab: grabInfo.grab,
      onHandle: grabInfo.onHandle,
      touch: isTouch,
      armMount: armedMountId,
      armLensM: armedLensM,
      threshold: dragThreshold,
      moved: false,
      dragging: false
    };
    canvas.setPointerCapture(e.pointerId);
  }

  function applyDragTarget(tx, ty, viewPt, starting) {
    const lv = currentLevel();
    const res = WorldState.updateLensDrag(state, lv, tx, ty);
    const exactNow = (state.feedback.snapPreview?.stars || []).filter((s) => s.exact).length;
    const clearDoorsNow = countClearDoorways(state, lv);
    if (exactNow > lastExactSnapCount || clearDoorsNow > lastClearDoorCount) {
      playSfx("snap");
    }
    if (clearDoorsNow > lastClearDoorCount) {
      passagePeek = null;
    }
    lastExactSnapCount = exactNow;
    lastClearDoorCount = clearDoorsNow;
    if (res.blocked) {
      playSfx("block");
    }
    if (res.startedFall || res.autoRestored || !state.lens.dragging) {
      releasePointer();
    }
    if (viewPt && gesture) updateCanvasCursor(viewPt);
    // The canvas follows each drag sample. Rebuild the controls only on a transition.
    if (starting || !gesture) syncUI();
  }

  function flushPendingDrag() {
    if (!pendingDrag) return;
    const req = pendingDrag;
    pendingDrag = null;
    if (!gesture || !gesture.dragging || state.player.falling) return;
    applyDragTarget(req.x, req.y, req.viewPt, false);
  }

  function onPointerMove(e) {
    const g = gesture;
    if (g && g.id !== e.pointerId) return;
    const viewPt = toViewCoords(e);
    Object.assign(pointer, viewPt, { active: e.pointerType !== "touch" });
    if (!g) {
      updateCanvasCursor(viewPt);
      return;
    }
    if (state.player.falling) {
      // Drop started -> terminate gesture so old finger movement never jumps lens after landing!
      releasePointer();
      return;
    }
    const pt = { x: viewPt.x + g.camX, y: viewPt.y };
    if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < g.threshold) return;
    g.moved = true;
    if (!g.grab) return;
    const lv = currentLevel();
    const starting = !g.dragging;
    const targetX = g.lensX + pt.x - g.start.x;
    const targetY = g.lensY + pt.y - g.start.y;
    if (starting) {
      if (!WorldState.beginLensDrag(state, lv).ok) {
        releasePointer();
        return;
      }
      g.dragging = true;
      updateCanvasCursor(viewPt);
      applyDragTarget(targetX, targetY, viewPt, true);
      return;
    }
    // Coalesce high-frequency 120Hz/240Hz touch/mouse pointermove events to one update per display frame.
    pendingDrag = { x: targetX, y: targetY, viewPt };
    paintTail = 12;
  }

  function releasePointer() {
    const g = gesture;
    gesture = null;
    pendingDrag = null;
    pointer.down = false;
    if (g && g.touch) pointer.active = false;
    if (g && canvas.hasPointerCapture(g.id)) canvas.releasePointerCapture(g.id);
  }

  function finishInterruptedDrag(e) {
    if (!gesture || (e && e.pointerId !== undefined && e.pointerId !== gesture.id)) return false;
    flushPendingDrag();
    if (gesture && gesture.dragging && state.lens.dragging && !state.player.falling) {
      WorldState.endLensDrag(state, currentLevel());
    }
    releasePointer();
    syncUI();
    return true;
  }

  function cancelGesture(e) {
    if (!gesture || (e && e.pointerId !== undefined && e.pointerId !== gesture.id)) return false;
    pendingDrag = null;
    if (gesture.dragging && state.lens.dragging) WorldState.cancelLensDrag(state, currentLevel());
    releasePointer();
    syncUI();
    return true;
  }

  function onPointerUp(e) {
    const g = gesture;
    if (!g || g.id !== e.pointerId) return;
    const endView = toViewCoords(e);
    if (endView.x !== pointer.x || endView.y !== pointer.y) onPointerMove(e);
    flushPendingDrag();
    // onPointerMove may have already released gesture if support-loss triggered fall/restore
    if (!gesture) {
      syncUI();
      return;
    }
    releasePointer();
    if (state.player.falling) {
      syncUI();
      return;
    }
    const lv = currentLevel();
    if (g.dragging) {
      const endRes = WorldState.endLensDrag(state, lv);
      if (endRes.snapped) playSfx("snap");
      if (state.feedback.conflict && !endRes.snapped) {
        const rp = state.feedback.conflict.rimPoint || state.player;
        recordFailureSpot(lv, rp.x, rp.y, state.feedback.conflict.kind || "drag_blocked");
      }
    } else if (g.armMount && state.lens.inRack && !g.socket) {
      // Exiting the paper cancels the placement only. The lens stays selected.
      if (insideCanvas(endView)) {
        const { x, y } = g.moved ? { x: endView.x + g.camX, y: endView.y } : g.start;
        const targetM = g.armLensM ?? state.lens.m;
        const aligned = WorldState.resolveFreePlacement(state, lv, x, y, 10, targetM);
        const res = WorldState.mountLens(state, lv, g.armMount, aligned.x, aligned.y, targetM);
        if (res.ok || res.autoRestored) {
          armedMountId = null;
          armedLensM = null;
        }
        const clearDoorsNow = countClearDoorways(state, lv);
        if (res.ok && clearDoorsNow > lastClearDoorCount) {
          passagePeek = null;
          playSfx("snap");
        }
        lastClearDoorCount = clearDoorsNow;
        playSfx(res.ok ? "mount" : "block");
        if (!res.ok) recordFailureSpot(lv, x, y, "mount_blocked");
      }
    } else if (!g.moved) {
      const { x, y } = g.start;
      const door =
        lv.backRoom &&
        lv.passages?.find((d) => Math.abs(x - d.x) <= 23 && y >= d.y - 62 && y < d.y - 8);
      if (g.onHandle && !state.lens.inRack) {
        operateLens();
      } else if (door && !(g.socket && state.lens.inRack)) {
        pendingDoorInspectId = null;
        const pCheck = WorldState.inspectPassage(state, lv, door.id);
        if (pCheck.status === "ready" || pCheck.status === "at_door_blocked") {
          const res = WorldState.usePassage(state, lv, door.id);
          if (res.ok) {
            peekOtherRoom = false;
            passagePeek = null;
            roomFlipFlash = 1;
            lastClearDoorCount = countClearDoorways(state, lv);
            playSfx("flip");
          } else {
            triggerPassagePeek(door.id, 2.1);
            playSfx("block");
            recordFailureSpot(lv, door.x, door.y, "door_blocked");
          }
        } else {
          const res = WorldState.clickSurface(state, lv, door.x, door.y);
          if (res && res.reachable !== false) {
            pendingDoorInspectId = door.id;
          } else if (res && res.reachable === false) {
            playSfx("block");
            recordFailureSpot(lv, door.x, door.y, "walk_blocked");
          }
        }
      } else if (g.socket) {
        operateLens(g.socket);
      } else {
        const goalHit = WorldState.findVisibleGoalHit(state, lv, x, y, e.pointerType === "touch" ? 6 : 2);
        if (goalHit) {
          const res = WorldState.clickSurface(state, lv, goalHit.x, goalHit.y);
          if (res && res.reachable === false) {
            playSfx("block");
            recordFailureSpot(lv, goalHit.x, goalHit.y, "goal_blocked");
          }
        } else if (isCurrentRoomSurfaceNear(x, y)) {
          const res = WorldState.clickSurface(state, lv, x, y);
          if (res && res.reachable === false) {
            playSfx("block");
            recordFailureSpot(lv, x, y, "walk_blocked");
          }
        } else if (isUnwalkableStructureAt(x, y, lv)) {
          playSfx("block");
          state.feedback.clickRipple = { x, y, reachable: false, age: 0 };
        } else {
          state.feedback.clickRipple = { x, y, blank: true, age: 0 };
        }
      }
    }
    updateCanvasCursor(endView);
    syncUI();
  }

  function changeRoom() {
    if (gesture || state.player.falling || state.won) return;
    const lv = currentLevel();
    const preCheck = WorldState.inspectPassage(state, lv);
    const res = WorldState.usePassage(state, lv);
    if (res && res.ok) {
      peekOtherRoom = false;
      passagePeek = null;
      roomFlipFlash = 1;
      lastClearDoorCount = countClearDoorways(state, lv);
      playSfx("flip");
    } else if (res && !res.ok) {
      if (preCheck && preCheck.door) triggerPassagePeek(preCheck.door.id, 2.1);
      playSfx("block");
      recordFailureSpot(lv, state.player.x, state.player.y, "door_blocked");
    }
    syncUI();
  }

  function undoOrCancel() {
    armedMountId = null;
    armedLensM = null;
    if (!cancelGesture()) {
      journalOpen = false;
      stopSketchAnim();
      let res;
      if (beforeRestart && !state.history.length) {
        state = beforeRestart.state;
        armedMountId = beforeRestart.mount;
        armedLensM = beforeRestart.m;
        getLevelStat(currentLevel()).runSec = beforeRestart.elapsed;
        beforeRestart = null;
        res = { ok: true };
      } else {
        res = WorldState.undo(state, currentLevel());
      }
      if (res && res.ok) {
        const stStat = getLevelStat(currentLevel());
        if (stStat && !root.OA_EDITOR_PREVIEW) {
          stStat.undos += 1;
          savePlaytestStats();
        }
        snapCameraToPlayer();
      }
    }
    syncUI();
  }

  function reset() {
    cancelGesture();
    // Retain one in-memory rescue only. Restart still clears the on-disk bookmark.
    if (canBookmark() && !state.won && state.history.length) {
      if (state.player.walking || state.player.falling) WorldState.undo(state, currentLevel());
      beforeRestart = {
        state,
        mount: state.lens.inRack ? armedMountId : null,
        m: state.lens.inRack ? armedLensM : null,
        elapsed: getLevelStat(currentLevel()).runSec
      };
    }
    armedMountId = null;
    armedLensM = null;
    journalOpen = false;
    stopSketchAnim();
    peekOtherRoom = false;
    keyQHeld = false;
    passagePeek = null;
    pendingDoorInspectId = null;
    hintOpen = false;
    hintDepth = 1;
    lastHintStateKey = "";
    hintSpotOn = false;
    currentHintSpot = null;
    lastHintSpotKey = "";
    menuOpen = false;
    const stStat = getLevelStat(currentLevel());
    if (stStat && !root.OA_EDITOR_PREVIEW) {
      stStat.resets += 1;
      stStat.runSec = 0;
      savePlaytestStats();
    }
    state = WorldState.createLevelState(currentLevel());
    snapCameraToPlayer();
    syncUI();
  }

  function toggleHint(force) {
    const wasOpen = hintOpen;
    if (pageTurnToast) pageTurnToast.hidden = true;
    hintOpen = typeof force === "boolean" ? force : !hintOpen;
    if (hintOpen && !wasOpen) {
      hintDepth = 1;
      const stStat = getLevelStat(currentLevel());
      if (stStat && !root.OA_EDITOR_PREVIEW) {
        stStat.hintOpens += 1;
        stStat.maxHintLayer = Math.max(stStat.maxHintLayer || 0, 1);
        savePlaytestStats();
      }
    }
    if (!hintOpen) {
      hintDepth = 1;
      hintSpotOn = false;
      currentHintSpot = null;
      lastHintSpotKey = "";
    }
    if (hintOpen) menuOpen = false;
    syncUI();
  }

  async function hotReloadLevels() {
    if (root.OA_INLINE_LEVELS) return;
    const prevId = currentLevel().id;
    await loadLevelsFromSource();
    const idx = levelsData.levels.findIndex((l) => l.id === prevId);
    buildLevelTabs();
    selectLevel(idx >= 0 ? idx : 0);
  }

  async function init() {
    if (root.OA_EDITOR_PREVIEW) {
      document.body.classList.add("editor-preview");
    }
    canvas = document.getElementById("stageCanvas");
    ctx = canvas.getContext("2d");
    statusPill = document.getElementById("statusPill");
    rackSlot = document.getElementById("rackSlot");
    rackStateText = document.getElementById("rackStateText");
    rackSockets = document.getElementById("rackSockets");
    lensOptionsEl = document.getElementById("lensOptions");
    appShell = document.querySelector(".app-shell");
    btnRack = document.getElementById("btnRack");
    btnUndo = document.getElementById("btnUndo");
    btnMusic = document.getElementById("btnMusic");
    btnSound = document.getElementById("btnSound");
    btnDebug = document.getElementById("btnDebug");
    btnHint = document.getElementById("btnHint");
    hintCard = document.getElementById("hintCard");
    hintStageTag = document.getElementById("hintStageTag");
    hintCardBody = document.getElementById("hintCardBody");
    hintCardFoot = document.getElementById("hintCardFoot");
    btnHintMore = document.getElementById("btnHintMore");
    btnHintSpot = document.getElementById("btnHintSpot");
    levelMenu = document.getElementById("levelMenu");
    winBar = document.getElementById("winBar");
    winBarText = document.getElementById("winBarText");
    btnWinNext = document.getElementById("btnWinNext");
    notebookCover = document.getElementById("notebookCover");
    coverKicker = document.getElementById("coverKicker");
    coverProgress = document.getElementById("coverProgress");
    btnCoverStart = document.getElementById("btnCoverStart");
    btnCoverFirst = document.getElementById("btnCoverFirst");
    btnCoverChapters = document.getElementById("btnCoverChapters");
    btnCoverJournal = document.getElementById("btnCoverJournal");
    pageTurnToast = document.getElementById("pageTurnToast");
    pageTurnChapter = document.getElementById("pageTurnChapter");
    pageTurnTitle = document.getElementById("pageTurnTitle");
    finaleCard = document.getElementById("finaleCard");
    finaleProgressBadge = document.getElementById("finaleProgressBadge");
    finaleTitle = document.getElementById("finaleTitle");
    finaleQuote = document.getElementById("finaleQuote");
    finaleSketchCanvas = document.getElementById("finaleSketchCanvas");
    finaleSketchBar = document.getElementById("finaleSketchBar");
    finaleVariantTabs = document.getElementById("finaleVariantTabs");
    finaleVariantCount = document.getElementById("finaleVariantCount");
    btnFinaleInspect = document.getElementById("btnFinaleInspect");
    btnFinaleBook = document.getElementById("btnFinaleBook");
    btnFinaleChapters = document.getElementById("btnFinaleChapters");
    btnFinaleFirst = document.getElementById("btnFinaleFirst");
    btnWinJournal = document.getElementById("btnWinJournal");
    journalModal = document.getElementById("journalModal");
    journalBook = document.getElementById("journalBook");
    journalChapter = document.getElementById("journalChapter");
    journalFolio = document.getElementById("journalFolio");
    btnJournalClose = document.getElementById("btnJournalClose");
    journalPageTitle = document.getElementById("journalPageTitle");
    journalVariantTag = document.getElementById("journalVariantTag");
    journalStage = document.getElementById("journalStage");
    journalCanvas = document.getElementById("journalCanvas");
    btnJournalCorner = document.getElementById("btnJournalCorner");
    journalCaption = document.getElementById("journalCaption");
    btnJournalPrev = document.getElementById("btnJournalPrev");
    journalIndex = document.getElementById("journalIndex");
    btnJournalNext = document.getElementById("btnJournalNext");
    btnJournalGo = document.getElementById("btnJournalGo");

    if (AudioFx && !root.OA_EDITOR_PREVIEW) {
      const unlockAudio = () => AudioFx.unlock();
      document.addEventListener("pointerdown", unlockAudio, { passive: true });
      document.addEventListener("touchend", unlockAudio, { passive: true });
      document.addEventListener("click", unlockAudio, { passive: true });
      document.addEventListener("WeixinJSBridgeReady", unlockAudio, { passive: true });
      document.addEventListener("keydown", unlockAudio, { once: true });
    }

    await loadLevelsFromSource();
    if (AudioFx && !root.OA_EDITOR_PREVIEW && typeof AudioFx.preloadChapter === "function" && levelsData?.levels?.length) {
      AudioFx.preloadChapter(levelsData.levels[resumeIndex()] || levelsData.levels[0]);
    }

    roomPanel = document.getElementById("roomPanel");
    roomName = document.getElementById("roomName");
    btnRoom = document.getElementById("btnRoom");
    btnPeekRoom = document.getElementById("btnPeekRoom");
    btnRoom.addEventListener("click", changeRoom);
    if (btnPeekRoom) {
      btnPeekRoom.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || btnPeekRoom.disabled) return;
        peekPressAt = performance.now();
        if (!peekOtherRoom) {
          peekOtherRoom = true;
          peekPressAt = -peekPressAt; // negative signals freshly turned on by this press
          syncUI();
        }
      });
      const finishPeekBtn = () => {
        if (peekPressAt < 0) {
          const heldMs = performance.now() - -peekPressAt;
          peekPressAt = 0;
          // Hold > 240ms works as spring-loaded momentary peek; quick tap (<240ms) latches toggle on!
          if (heldMs > 240 && peekOtherRoom) {
            peekOtherRoom = false;
            syncUI();
          }
        } else if (peekPressAt > 0) {
          peekPressAt = 0;
          peekOtherRoom = false;
          syncUI();
        }
      };
      btnPeekRoom.addEventListener("pointerup", finishPeekBtn);
      btnPeekRoom.addEventListener("pointercancel", finishPeekBtn);
      btnPeekRoom.addEventListener("keydown", (e) => {
        if (e.code === "Space" || e.code === "Enter") {
          e.preventDefault();
          peekOtherRoom = !peekOtherRoom;
          syncUI();
        }
      });
    }
    buildLevelTabs();

    rackSlot.addEventListener("keydown", (e) => {
      if (e.code === "Space" || e.code === "Enter") {
        e.preventDefault();
        rackSlot.click();
      }
    });
    rackSlot.addEventListener("click", () => {
      const free = currentLevel().mounts.find((m) => m.kind === "free");
      if (free) operateLens(free);
    });

    btnRack.addEventListener("click", () => {
      const lv = currentLevel();
      operateLens(state.lens.inRack && isSingleRail(lv) ? lv.mounts[0] : null);
    });
    btnUndo.addEventListener("click", undoOrCancel);
    document.getElementById("btnReset").addEventListener("click", reset);
    if (btnMusic && AudioFx && typeof AudioFx.toggleMusic === "function") {
      btnMusic.addEventListener("click", () => {
        AudioFx.toggleMusic();
        syncUI();
      });
    }
    if (btnSound && AudioFx) {
      btnSound.addEventListener("click", () => {
        if (typeof AudioFx.toggleSfx === "function") AudioFx.toggleSfx();
        else AudioFx.toggleMute();
        syncUI();
      });
    }
    btnDebug.addEventListener("click", () => {
      debugOn = !debugOn;
      syncUI();
    });
    if (btnHint) {
      btnHint.addEventListener("click", () => toggleHint());
    }
    const btnHintClose = document.getElementById("btnHintClose");
    if (btnHintClose) {
      btnHintClose.addEventListener("click", () => toggleHint(false));
    }
    if (btnHintMore) {
      btnHintMore.addEventListener("click", () => {
        hintDepth = Math.min(3, hintDepth + 1);
        // Reaching Layer 3 ("看具体操作并标出 (3/3)") automatically lights up the visual canvas guide!
        if (hintDepth >= 3 && currentHintSpot) {
          hintSpotOn = true;
        }
        paintTail = 12;
        const stStat = getLevelStat(currentLevel());
        if (stStat && !root.OA_EDITOR_PREVIEW) {
          stStat.maxHintLayer = Math.max(stStat.maxHintLayer || 0, hintDepth);
          if (hintDepth >= 3 && currentHintSpot) stStat.spotUses += 1;
          savePlaytestStats();
        }
        syncUI();
      });
    }
    if (btnHintSpot) {
      btnHintSpot.addEventListener("click", () => {
        if (!currentHintSpot) return;
        hintSpotOn = !hintSpotOn;
        paintTail = 12;
        if (hintSpotOn) {
          const stStat = getLevelStat(currentLevel());
          if (stStat && !root.OA_EDITOR_PREVIEW) {
            stStat.spotUses += 1;
            savePlaytestStats();
          }
        }
        syncUI();
        const focusPt = currentHintSpot && (currentHintSpot.spot || currentHintSpot.walkSpot || null);
        if (hintSpotOn && hintOpen && focusPt && hintCard && canvas && window.innerHeight <= 460) {
          const cardRect = hintCard.getBoundingClientRect();
          const cRect = canvas.getBoundingClientRect();
          const camRef = computeCameraTarget(state, currentLevel(), cameraTargetX);
          const sx = cRect.left + ((focusPt.x - camRef) / Optics.LOGIC_W) * cRect.width;
          const sy = cRect.top + (focusPt.y / Optics.LOGIC_H) * cRect.height;
          const overlapsCard =
            sx >= cardRect.left - 36 &&
            sx <= cardRect.right + 36 &&
            sy >= cardRect.top - 36 &&
            sy <= cardRect.bottom + 36;
          if (overlapsCard) {
            hintOpen = false;
            syncUI();
          }
        }
      });
    }
    const btnWinReplay = document.getElementById("btnWinReplay");
    if (btnWinReplay) {
      btnWinReplay.addEventListener("click", reset);
    }
    if (btnWinJournal) {
      btnWinJournal.addEventListener("click", () => openLastPageJournal(true));
    }
    if (btnWinNext) {
      btnWinNext.addEventListener("click", () => {
        const nextIdx = activeLevelIdx >= levelsData.levels.length - 1 ? Math.max(0, nextUnread(activeLevelIdx)) : activeLevelIdx + 1;
        selectLevel(nextIdx);
      });
    }
    btnCoverStart.addEventListener("click", () => openPage(resumeIndex()));
    btnCoverFirst.addEventListener("click", () => openPage(0));
    btnCoverChapters.addEventListener("click", () => openPage(resumeIndex(), true));
    if (btnCoverJournal) {
      btnCoverJournal.addEventListener("click", () => openJournalBook(undefined, true));
    }
    if (btnFinaleInspect) {
      btnFinaleInspect.addEventListener("click", () => {
        finaleDismissed = true;
        journalOpen = false;
        stopSketchAnim();
        syncUI();
      });
    }
    if (btnFinaleBook) {
      btnFinaleBook.addEventListener("click", () => {
        finaleDismissed = true;
        openJournalBook(Journal ? Journal.PAGES.length - 1 : 0, true);
      });
    }
    if (btnJournalClose) btnJournalClose.addEventListener("click", closeJournalBook);
    if (journalModal) {
      journalModal.addEventListener("click", (e) => {
        if (e.target === journalModal) closeJournalBook();
      });
    }
    if (btnJournalPrev) btnJournalPrev.addEventListener("click", () => turnJournalPage(-1));
    if (btnJournalNext) btnJournalNext.addEventListener("click", () => turnJournalPage(1));
    if (btnJournalCorner) {
      btnJournalCorner.addEventListener("click", () => {
        if (!Journal) return;
        const rec = Journal.getLastPageRecord();
        if (rec.order.length <= 1) return;
        const curPos = Math.max(0, rec.order.indexOf(bookLastVariant || rec.latest));
        bookLastVariant = rec.order[(curPos + 1) % rec.order.length];
        playSfx("flip");
        renderBookPage(true, 0);
      });
    }
    if (btnJournalGo) {
      btnJournalGo.addEventListener("click", () => {
        const idx = Number(btnJournalGo.dataset.levelIndex);
        closeJournalBook();
        if (Number.isInteger(idx) && idx >= 0) {
          if (coverOpen) openPage(idx);
          else selectLevel(idx);
        }
      });
    }
    if (journalBook) {
      journalBook.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || e.target.closest("button")) return;
        bookSwipe = { id: e.pointerId, x: e.clientX, y: e.clientY };
      });
      const finishBookSwipe = (e) => {
        if (!bookSwipe || e.pointerId !== bookSwipe.id) return;
        const dx = e.clientX - bookSwipe.x;
        const dy = e.clientY - bookSwipe.y;
        bookSwipe = null;
        if (Math.abs(dx) >= 44 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          turnJournalPage(dx < 0 ? 1 : -1);
        }
      };
      journalBook.addEventListener("pointerup", finishBookSwipe);
      journalBook.addEventListener("pointercancel", () => { bookSwipe = null; });
    }
    if (btnFinaleChapters) {
      btnFinaleChapters.addEventListener("click", () => {
        finaleDismissed = true;
        journalOpen = false;
        stopSketchAnim();
        toggleMenu(true);
      });
    }
    if (btnFinaleFirst) {
      btnFinaleFirst.addEventListener("click", () => {
        journalOpen = false;
        stopSketchAnim();
        if (levelsData.levels.length <= 1) reset();
        else selectLevel(0);
      });
    }
    canvas.addEventListener("contextmenu", (e) => {
      if (armedMountId) {
        e.preventDefault();
        armedMountId = null;
        armedLensM = null;
        syncUI();
      }
    });
    document.getElementById("menuShade").addEventListener("click", () => toggleMenu(false));

    canvas.addEventListener("pointerleave", () => {
      pointer.active = false;
      updateCanvasCursor(null);
    });
    canvas.addEventListener("touchstart", (e) => e.preventDefault(), { passive: false });
    canvas.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", cancelGesture);
    canvas.addEventListener("lostpointercapture", finishInterruptedDrag);
    window.addEventListener("blur", finishInterruptedDrag);
    document.addEventListener("visibilitychange", () => {
      if (AudioFx && typeof AudioFx.setMusicHidden === "function") {
        AudioFx.setMusicHidden(document.hidden);
      }
      if (document.hidden) {
        finishInterruptedDrag();
        if (!unopened) savePlaytestStats();
      }
    });

    window.addEventListener("keydown", (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (bookOpen) {
        if (e.code === "Escape") {
          e.preventDefault();
          closeJournalBook();
        } else if (e.code === "ArrowLeft") {
          e.preventDefault();
          turnJournalPage(-1);
        } else if (e.code === "ArrowRight") {
          e.preventDefault();
          turnJournalPage(1);
        }
        return;
      }
      if (coverOpen) {
        if (e.code === "Escape" || ((e.code === "Enter" || e.code === "Space") && e.target.tagName !== "BUTTON")) {
          e.preventDefault();
          openPage(resumeIndex());
        }
        return;
      }
      if (menuOpen) {
        if (e.code === "Escape") {
          e.preventDefault();
          toggleMenu(false);
        }
        return;
      }
      if (e.code === "Escape") {
        if (journalOpen || (finaleCard && !finaleCard.hidden)) {
          journalOpen = false;
          finaleDismissed = true;
          stopSketchAnim();
          syncUI();
          return;
        }
        if (peekOtherRoom) {
          peekOtherRoom = false;
          keyQHeld = false;
          syncUI();
          return;
        }
        if ((hintOpen || hintSpotOn) && !armedMountId && !gesture) {
          toggleHint(false);
          return;
        }
        armedMountId = null;
        armedLensM = null;
        cancelGesture();
        syncUI();
      } else if (e.code === "KeyQ") {
        const lv = currentLevel();
        if (lv && lv.backRoom && !state.won && !state.player.falling) {
          keyQHeld = true;
          peekOtherRoom = true;
          syncUI();
        }
      } else if (e.code === "Slash" || e.key === "?" || e.key === "？") {
        toggleHint();
      } else if (e.code === "KeyE") {
        changeRoom();
      } else if (e.code === "KeyZ") {
        undoOrCancel();
      } else if (e.code === "KeyR") {
        reset();
      } else if (e.code === "KeyG") {
        debugOn = !debugOn;
        syncUI();
      } else if (e.code === "KeyH") {
        hotReloadLevels().catch(console.error);
      }
    });
    window.addEventListener("keyup", (e) => {
      if (e.code === "KeyQ" && keyQHeld) {
        keyQHeld = false;
        if (peekOtherRoom) {
          peekOtherRoom = false;
          syncUI();
        }
      }
    });

    const initialHash = (location.hash || "").slice(1);
    let noCoverParam = false;
    try {
      noCoverParam = new URLSearchParams(root.location && root.location.search).get("nocover") === "1";
    } catch (_e) {
      noCoverParam = false;
    }
    const shouldShowCover =
      !root.OA_EDITOR_PREVIEW && useCompactPicker() && !initialHash && !noCoverParam;

    unopened = coverOpen = shouldShowCover;
    selectLevel(shouldShowCover ? resumeIndex() : levelsData.levels.findIndex((lv) => lv.id === initialHash), true);
    if (coverOpen) syncCoverUI();

    let last = performance.now();
    let acc = 0;
    let debugPillAcc = 0;
    const STEP = 1 / 60;
    let lastPreview = null;

    function frame(now) {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      if (coverOpen || bookOpen || document.hidden) {
        requestAnimationFrame(frame);
        return;
      }
      if (pendingDrag) {
        flushPendingDrag();
      }
      if (debugOn && statusPill && statusPill.dataset.audioDebug === "1" && AudioFx && typeof AudioFx.getMusicState === "function") {
        debugPillAcc += dt;
        if (debugPillAcc >= 0.4) {
          debugPillAcc = 0;
          const ms = AudioFx.getMusicState();
          statusPill.textContent = `BGM ch=${ms.chapter} m=${ms.muted ? 1 : 0} play=${ms.playing} mode=${ms.fallback || "wa"} t=${(ms.offset || 0).toFixed(1)}s ctx=${ms.ctxState}/${ms.sr} buf=${ms.bufInfo} html=${ms.htmlInfo}${ms.lastError ? " err=" + ms.lastError : ""}`;
        }
      }
      acc += dt;
      while (acc >= STEP) {
        const curLv = currentLevel();
        const wasWalking = state.player.walking;
        const wasFalling = state.player.falling;
        const wasWon = state.won;
        if (!state.won && !menuOpen && !root.OA_EDITOR_PREVIEW) {
          const stStat = getLevelStat(curLv);
          if (stStat) {
            stStat.activeSec += STEP;
            stStat.runSec += STEP;
            statsSaveAcc += STEP;
            if (statsSaveAcc >= 5) {
              statsSaveAcc = 0;
              savePlaytestStats();
            }
          }
        }
        WorldState.step(state, curLv, STEP);
        updateCamera(STEP);
        if (state.player.walking && !state.player.falling) {
          walkSoundAcc += STEP;
          if (walkSoundAcc >= 0.19) {
            walkSoundAcc = 0;
            playSfx("step");
          }
        } else {
          walkSoundAcc = 0.14;
        }
        if (wasFalling && !state.player.falling) {
          playSfx("land");
        }
        if (roomFlipFlash > 0) {
          roomFlipFlash = Math.max(0, roomFlipFlash - STEP / 0.2);
        }
        if (passagePeek && passagePeek.timer > 0) {
          passagePeek.timer = Math.max(0, passagePeek.timer - STEP);
          if (passagePeek.timer <= 0) passagePeek = null;
        }
        if (wasWalking && !state.player.walking && pendingDoorInspectId) {
          const arrivedId = pendingDoorInspectId;
          pendingDoorInspectId = null;
          const pCheck = WorldState.inspectPassage(state, curLv, arrivedId);
          if (pCheck.status === "at_door_blocked") {
            triggerPassagePeek(arrivedId, 1.85);
          }
        }
        if (wasWalking !== state.player.walking || wasFalling !== state.player.falling || state.won !== wasWon) {
          lastClearDoorCount = countClearDoorways(state, curLv);
          syncUI();
        }
        acc -= STEP;
      }

      const curLv = currentLevel();
      const armPreview = previewPlacement(curLv);
      // Keep simulation time and input live, but let still paper stay still.
      // The short tail finishes the apprentice's step and clears expired cues.
      if (debugOn || state.player.walking || state.player.falling || state.lens.dragging ||
          state.player.landedTimer > 0 || state.feedback.clickRipple || state.feedback.dropCue ||
          roomFlipFlash > 0 || (passagePeek && passagePeek.timer > 0) ||
          cameraX !== cameraTargetX || armPreview !== lastPreview) paintTail = 12;
      lastPreview = armPreview;
      if (paintTail <= 0) {
        requestAnimationFrame(frame);
        return;
      }
      paintTail--;
      const activeHintSpot = hintSpotOn && currentHintSpot ? currentHintSpot : null;
      Renderer.render(ctx, state, curLv, {
        debug: debugOn,
        pointer,
        blind: true,
        cameraX,
        cameraPanning: !!(cameraPan || Math.abs(cameraX - cameraTargetX) > 2),
        armed: !!(armedMountId && state.lens.inRack),
        armPreview,
        hintSpot: activeHintSpot,
        roomFlipFlash,
        peekOtherRoom,
        passagePeek,
        playtestStat: debugOn && !root.OA_EDITOR_PREVIEW ? getLevelStat(curLv) : null,
        editorPreview: !!root.OA_EDITOR_PREVIEW
      });
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  root.OA_APP_READY = true;
  window.addEventListener("DOMContentLoaded", () => {
    init().catch((err) => {
      console.error(err);
      if (statusPill) {
        statusPill.textContent = "加载关卡失败：" + err.message;
        statusPill.hidden = false;
      }
    });
  });
})(typeof globalThis !== "undefined" ? globalThis : this);
