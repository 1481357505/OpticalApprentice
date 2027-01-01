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
  const Coach = root.OA.Coach || null;
  const OpticalFeedback = root.OA.OpticalFeedback;
  let folio = null;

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
  let finalePlateRequest = 0;
  let lastFinalePlateKey = "";
  let bookOpen = false;
  let bookPageIdx = 0;
  let bookLastVariant = null;
  let bookSwipe = null;
  let moreOpen = false;
  let guideOpen = false;
  let activeCoachStep = null;
  let lastCoachRendered = "";
  let roomFlipFlash = 0;
  let peekOtherRoom = false;
  let peekPressAt = 0;
  let keyQHeld = false;
  let passagePeek = null;
  let pendingDoorInspectId = null;
  let response = null;
  let rackPreview = null;
  let recentFailures = [];
  let walkSoundAcc = 0;
  let pageToastTimer = null;
  const CLEARED_KEY = "oa-cleared-v1";
  const LAST_LEVEL_KEY = "oa-last-level-v1";
  const STATS_KEY = "oa-playtest-stats-v1";
  const INTRO_SEEN_KEY = "oa-wide-intro-seen-v1";
  const clearedIds = loadClearedIds();
  const introSeenIds = loadIntroSeenIds();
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

  const pointer = { x: 640, y: 360, down: false, active: false, shift: false };
  let gesture = null;
  let pendingDrag = null;
  let armedMountId = null;
  let armedLensM = null;
  let placementPreview = null;
  let beforeRestart = null;
  let paintTail = 0;
  const Plates = root.OA.Plates;
  let penOnly = false, revealedAt = 0, finaleWaiting = false, lastArtTick = 0;
  // Hold the step at the star, then let the wash finish before the final card.
  const PRINT_HOLD_MS = 260;
  const PRINT_REST_MS = 980;
  try { penOnly = localStorage.getItem("oa_simple_stage") === "1"; } catch {}
  root.addEventListener("oaplate", () => { paintTail = 12; });
  function preparePlate(lv) {
    appShell?.classList.toggle("art-edition", !penOnly && !!Plates?.available(lv));
    const control = document.getElementById("btnArt");
    if (control) {
      control.hidden = !Plates?.available(lv);
      control.setAttribute("aria-checked", String(!penOnly));
      control.querySelector(".more-menu-state").textContent = penOnly ? "关" : "开";
    }
    if (!penOnly) Plates?.prepare(lv);
    paintTail = 12;
  }
  let cameraX = 0;
  let cameraTargetX = 0;
  let cameraPan = null;
  let manualPanActive = false;
  let overviewMode = false;
  let overviewExiting = false;
  let overviewCam = { x: 0, y: 0, zoom: 1 };
  let overviewAnim = null;
  let overviewSavedCamX = 0;
  const overviewPointers = new Map();
  let overviewGesture = null;
  let introAnim = null;
  const reduceMotion = root.matchMedia?.("(prefers-reduced-motion: reduce)");
  reduceMotion?.addEventListener?.("change", () => { paintTail = 12; });
  let winReported = false;
  let roomPanel, roomName, btnRoom, btnPeekRoom;

  let canvas, ctx, statusPill, rackSlot, rackStateText, rackSockets, lensOptionsEl, appShell, btnRack, btnUndo, btnDebug;
  let btnMusic, btnSound, btnHint, hintCard, hintStageTag, hintCardBody, hintCardFoot, btnHintMore, btnHintSpot;
  let btnOverview, btnPanLeft, btnPanRight, btnRecenter, introSkipPill, overviewBar, overviewBadge, btnOverviewFit, btnOverviewPeek, btnOverviewExit;
  let levelMenu, btnLevelPicker, btnPrevLevel, btnNextLevel, winBar, winBarText, btnWinNext;
  let notebookCover, coverKicker, coverProgress, btnCoverStart, btnCoverFirst, btnCoverChapters, btnCoverJournal;
  let pageTurnToast, pageTurnChapter, pageTurnTitle;
  let finaleCard, finaleProgressBadge, finaleTitle, finaleQuote, finaleSketchCanvas, finaleSketchBar, finaleVariantTabs, finaleVariantCount;
  let btnFinaleInspect, btnFinaleBook, btnFinaleChapters, btnFinaleFirst, btnWinJournal;
  let journalModal, journalBook, journalChapter, journalFolio, btnJournalClose, journalPageTitle, journalVariantTag;
  let journalStage, btnJournalCorner, journalCaption, btnJournalPrev, journalIndex, btnJournalNext, btnJournalGo;
  let btnMore, moreMenu, btnOpenGuide, btnResetCoach, btnCoverGuide;
  let guideModal, guideGrid, btnGuideClose, btnGuideResetCoach;
  let coachPill, coachIcon, coachTitle, coachBody, btnCoachSkip;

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

  // Measure once at each end of an actual action. Hover previews, intermediate
  // snap candidates and undo do not discover a route or play a success sound.
  function beforeLensChange(lv) {
    response = null;
    if (!root.OA_EDITOR_PREVIEW) return OpticalFeedback?.measure(state, lv);
  }

  function respondToLens(lv, before, heardDoors = []) {
    if (!before || state.won || state.player.falling || state.feedback.conflict) return false;
    response = OpticalFeedback.change(before, OpticalFeedback.measure(state, lv));
    if (!response) return false;
    paintTail = 12;
    if (!response.joins.length && !response.doors.length) return false;
    if (response.doors.some(d => d.id === passagePeek?.doorId)) passagePeek = null;
    if (response.joins.length || response.doors.some(d => !heardDoors.includes(d))) playSfx("join");
    return true;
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
    if (folio) syncCoachUI(lv);
    // Force reflow so transition runs cleanly
    void pageTurnToast.offsetWidth;
    pageTurnToast.classList.add("visible");
    pageToastTimer = setTimeout(() => {
      pageTurnToast.classList.remove("visible");
      pageToastTimer = setTimeout(() => {
        pageTurnToast.hidden = true;
        if (folio && lv === currentLevel()) syncCoachUI(lv);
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
    folio?.cover(levelsData.levels, lv => clearedIds.has(levelProgressKey(lv)), coverOpen);
    notebookCover.inert = bookOpen || guideOpen;
    appShell.inert = coverOpen || bookOpen || guideOpen;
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
    if (folio) {
      notebookCover.classList.toggle("resuming", !coverProgress.hidden);
      btnCoverStart.setAttribute("aria-label",btnCoverStart.textContent);
    }
    btnCoverChapters.setAttribute("aria-controls", "levelMenu");
    document.title = "光学学徒手札";
    if (document.activeElement !== document.body) btnCoverStart.focus({ preventScroll: true });
  }

  function setCoverOpen(open) {
    coverOpen = !!open;
    if (coverOpen) {
      menuOpen = false;
      hintOpen = false;
      moreOpen = false;
      if (moreMenu) moreMenu.hidden = true;
      if (btnMore) btnMore.setAttribute("aria-expanded", "false");
      journalOpen = false;
      finalePlateRequest++;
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
      if (!bookmarks.has(currentLevel())) {
        startWideIntroPan(currentLevel());
        syncUI();
      }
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

  function getClientSnapOpts(isTouch, dragDir, prevSnap, lensMOverride) {
    const rect = canvas ? canvas.getBoundingClientRect() : null;
    const m = lensMOverride !== undefined ? lensMOverride : (state && state.lens ? state.lens.m : 2);
    const radius =
      WorldState && typeof WorldState.computeSnapRadius === "function"
        ? WorldState.computeSnapRadius(!!isTouch, rect ? rect.width : 0, m)
        : 26;
    const magnet =
      WorldState && typeof WorldState.computeLiveMagnetRadius === "function"
        ? WorldState.computeLiveMagnetRadius(!!isTouch, rect ? rect.width : 0, m)
        : { capture: 15, breakaway: 26 };
    return {
      radius,
      magnetCapture: magnet.capture,
      magnetBreakaway: magnet.breakaway,
      dragDir: dragDir || null,
      prevSnap: prevSnap || null
    };
  }

  function noteRepeatedFailure(kind, x, y) {
    if (!state || !state.feedback) return;
    let visKind = String(kind || "lack_support");
    let fx = x;
    let fy = y;
    const conf = state.feedback.conflict;
    const bm = state.feedback.blockedMarker;
    const dfc = state.feedback.dropFailCue;

    if (visKind === "door_blocked" || visKind === "blocked_passage") {
      visKind = "blocked_passage";
    } else if (conf && (visKind === "drag_blocked" || visKind === "stow_blocked" || visKind === "mount_blocked" || visKind === "low_ceiling" || visKind === "lack_support")) {
      if (conf.kind) visKind = conf.kind;
      const pt = conf.rimPoint || conf.breakPoint || state.player;
      if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
        fx = pt.x;
        fy = pt.y;
      }
    } else if (dfc && (visKind === "walk_blocked" || visKind === "goal_blocked")) {
      visKind = dfc.kind === "gap" ? "gap" : "low_ceiling";
      fx = dfc.dropX;
      fy = dfc.endY;
    } else if (bm && (visKind === "walk_blocked" || visKind === "goal_blocked")) {
      visKind = bm.kind || "lack_support";
      fx = bm.x;
      fy = bm.y;
    }

    if (!Number.isFinite(fx) || !Number.isFinite(fy)) return;

    const bucket =
      visKind === "low_ceiling" || visKind === "wall" || visKind === "high_step"
        ? visKind
        : visKind === "blocked_passage"
        ? "blocked_passage"
        : "lack_support";
    const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
    recentFailures = recentFailures.filter((f) => nowMs - f.at <= 14000);
    recentFailures.push({ bucket, kind: visKind, x: fx, y: fy, at: nowMs });
    if (recentFailures.length > 16) recentFailures.shift();

    const sameBucket = recentFailures.filter((f) => f.bucket === bucket);
    const nearMatches = sameBucket.filter((f) => Math.hypot(f.x - fx, f.y - fy) <= 220);
    const repeatCount = nearMatches.length >= 2 ? nearMatches.length : sameBucket.length;
    if (repeatCount >= 2) {
      state.feedback.repeatCue = {
        kind: visKind,
        x: fx,
        y: fy,
        count: repeatCount,
        age: 0,
        duration: 1.85
      };
      paintTail = 12;
    }
  }

  function recordFailureSpot(lv, x, y, kind) {
    noteRepeatedFailure(kind, x, y);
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

  function loadIntroSeenIds() {
    const out = new Set();
    try {
      const raw = root.localStorage && root.localStorage.getItem(INTRO_SEEN_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) arr.forEach((k) => typeof k === "string" && out.add(k));
      }
    } catch (_e) {
      // Ignore storage access errors.
    }
    return out;
  }

  function markIntroSeen(lv) {
    const k = levelProgressKey(lv);
    if (!k || introSeenIds.has(k)) return;
    introSeenIds.add(k);
    try {
      if (root.localStorage) {
        root.localStorage.setItem(INTRO_SEEN_KEY, JSON.stringify(Array.from(introSeenIds)));
      }
    } catch (_e) {
      // Ignore storage access errors.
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
      if (Coach && guideModal) {
        const gBtn = document.createElement("button");
        gBtn.type = "button";
        gBtn.className = "level-menu-cover-btn";
        gBtn.textContent = "操作指南";
        gBtn.addEventListener("click", () => {
          toggleMenu(false);
          openGuideModal();
        });
        hRight.appendChild(gBtn);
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
    folio?.decorateMenu(levelMenu,groups);
  }

  function buildLevelTabs() {
    const tabs = document.getElementById("levelTabs");
    const notebook = folio && document.getElementById("openNotebook");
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
      if (notebook) group.append(notebook);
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
      if (overviewMode || overviewExiting) exitOverview(true);
      introAnim = null;
      hintOpen = false;
      hintSpotOn = false;
      moreOpen = false;
      if (moreMenu) moreMenu.hidden = true;
      if (btnMore) btnMore.setAttribute("aria-expanded", "false");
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

  function isWideLevel(lv) {
    return !!(lv && Optics.getWorldWidth(lv) > Optics.LOGIC_W + 4);
  }

  function getOverviewMinZoom(lv) {
    const worldW = Math.max(Optics.LOGIC_W, Optics.getWorldWidth(lv));
    return Math.min(0.95, (Optics.LOGIC_W - 44) / worldW);
  }

  function clampOverviewCamera(x, y, zoom, lv) {
    const minZ = getOverviewMinZoom(lv);
    const z = Math.max(minZ, Math.min(1.35, zoom));
    const worldW = Optics.getWorldWidth(lv);
    const vw = Optics.LOGIC_W / z;
    const vh = Optics.LOGIC_H / z;
    const padX = 22 / z;
    const cx = vw >= worldW ? (worldW - vw) * 0.5 : Math.max(-padX, Math.min(worldW - vw + padX, x));
    const cy = vh >= Optics.LOGIC_H ? (Optics.LOGIC_H - vh) * 0.5 : Math.max(0, Math.min(Optics.LOGIC_H - vh, y));
    return { x: cx, y: cy, zoom: z };
  }

  function fitOverviewCamera(lv) {
    return clampOverviewCamera(0, 0, getOverviewMinZoom(lv), lv);
  }

  function startOverviewAnim(toCam, duration = 0.34, onDone = null) {
    if (reduceMotion?.matches || duration <= 0) {
      overviewCam = { x: toCam.x, y: toCam.y, zoom: toCam.zoom };
      overviewAnim = null;
      paintTail = 12;
      if (typeof onDone === "function") onDone();
      return;
    }
    overviewAnim = {
      fromX: overviewCam.x,
      fromY: overviewCam.y,
      fromZoom: overviewCam.zoom,
      toX: toCam.x,
      toY: toCam.y,
      toZoom: toCam.zoom,
      time: 0,
      duration,
      onDone
    };
    paintTail = 12;
  }

  function releaseOverviewPointers() {
    const ids = [...overviewPointers.keys()];
    overviewPointers.clear();
    overviewGesture = null;
    canvas?.classList.remove("overview-dragging");
    for (const id of ids) {
      if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    }
  }

  function clearOverviewImmediate() {
    overviewMode = false;
    overviewExiting = false;
    overviewAnim = null;
    releaseOverviewPointers();
    manualPanActive = false;
    introAnim = null;
    canvas?.classList.remove("overview-active");
  }

  function enterOverview() {
    const lv = currentLevel();
    if (!isWideLevel(lv) || coverOpen || bookOpen || guideOpen || state.player.falling || state.won) return;
    if (overviewMode || overviewExiting || gesture || state.lens.dragging) return;
    // Looking around must not clear the lens in hand or change the saved step.
    response = null;
    pointer.active = false;
    hintOpen = false;
    hintSpotOn = false;
    moreOpen = false;
    if (moreMenu) moreMenu.hidden = true;
    if (btnMore) btnMore.setAttribute("aria-expanded", "false");
    menuOpen = false;
    introAnim = null;
    overviewSavedCamX = cameraTargetX;
    overviewCam = { x: cameraX, y: 0, zoom: 1 };
    overviewMode = true;
    overviewExiting = false;
    startOverviewAnim(fitOverviewCamera(lv), 0.36, () => syncOverviewHud(lv));
    syncUI();
  }

  function exitOverview(instant = false, follow = false) {
    if (!overviewMode && !overviewExiting) return;
    releaseOverviewPointers();
    peekOtherRoom = false;
    keyQHeld = false;
    // Exit/M/Esc restores the pre-overview view. The walker button always
    // leaves manual pan, even when the apprentice was off screen on entry.
    if (follow) manualPanActive = false;
    const x = follow ? computeCameraTarget(state, currentLevel(), overviewSavedCamX, true) : overviewSavedCamX;
    const target = { x, y: 0, zoom: 1 };
    overviewExiting = true;
    startOverviewAnim(target, instant ? 0 : 0.30, () => {
      overviewMode = false;
      overviewExiting = false;
      cameraX = x;
      cameraTargetX = x;
      cameraPan = null;
      syncUI();
    });
    syncUI();
  }

  function toggleOverview() {
    if (overviewMode && !overviewExiting) exitOverview(false);
    else enterOverview();
  }

  function skipIntroAnim() {
    if (!introAnim) return;
    cameraX = introAnim.to.x;
    cameraTargetX = introAnim.to.x;
    cameraPan = null;
    introAnim = null;
    paintTail = 12;
    syncUI();
  }

  function startWideIntroPan(lv) {
    if (
      !isWideLevel(lv) ||
      root.OA_EDITOR_PREVIEW ||
      coverOpen ||
      reduceMotion?.matches ||
      introSeenIds.has(levelProgressKey(lv))
    ) {
      return;
    }
    markIntroSeen(lv);
    const fit = fitOverviewCamera(lv);
    introAnim = {
      phase: "hold",
      time: 0,
      holdDur: 0.85,
      panDur: 0.92,
      from: fit,
      to: { x: cameraTargetX, y: 0, zoom: 1 }
    };
    paintTail = 12;
  }

  function panCameraBy(dir) {
    const lv = currentLevel();
    if (!isWideLevel(lv) || coverOpen || bookOpen || guideOpen || menuOpen || state.won || overviewExiting) return;
    if (introAnim) {
      skipIntroAnim();
      return;
    }
    if (overviewMode && !overviewExiting) {
      const step = (Optics.LOGIC_W / overviewCam.zoom) * 0.45 * dir;
      const next = clampOverviewCamera(overviewCam.x + step, overviewCam.y, overviewCam.zoom, lv);
      startOverviewAnim(next, 0.24, () => syncOverviewHud(lv));
      syncOverviewHud(lv);
      return;
    }
    if (gesture || state.lens.dragging || state.player.falling) return;
    const maxCam = Math.max(0, Optics.getWorldWidth(lv) - Optics.LOGIC_W);
    const nextX = Math.max(0, Math.min(maxCam, cameraTargetX + dir * 480));
    if (Math.abs(nextX - cameraTargetX) < 1) return;
    manualPanActive = true;
    cameraTargetX = nextX;
    cameraPan = { from: cameraX, duration: 0.26, time: 0 };
    paintTail = 12;
    syncUI();
  }

  function recenterCameraToApprentice() {
    if (overviewExiting || gesture || state.lens.dragging || state.player.falling) return;
    if (overviewMode) {
      exitOverview(false, true);
      return;
    }
    manualPanActive = false;
    const target = computeCameraTarget(state, currentLevel(), cameraTargetX, true);
    cameraTargetX = target;
    cameraPan = { from: cameraX, duration: 0.28, time: 0 };
    paintTail = 12;
    syncUI();
  }

  // One screen pixel of drag moves the paper by one screen pixel. Re-anchor
  // at each event, so reversing at an edge never has to repay an overshoot.
  function dragPage(g, viewPt) {
    const lv = currentLevel();
    const limit = Optics.getWorldWidth(lv) - Optics.LOGIC_W;
    const dx = (g.panLastX ?? g.start.x - g.camX) - viewPt.x;
    g.panLastX = viewPt.x;
    const x = Math.max(0, Math.min(limit, cameraX + dx));
    if (x === cameraX && !g.panning) return;
    if (!g.panning) {
      g.panning = true;
      g.resumeView = {target:cameraTargetX, pan:cameraPan, manual:manualPanActive};
      canvas.style.cursor = "grabbing";
      appShell.classList.add("panning-sheet");
    }
    cameraPan = null;
    manualPanActive = true;
    cameraTargetX = cameraX = x;
    folio?.positionView(lv, x, state.player.x);
    if (btnPanLeft && btnPanRight) {
      btnPanLeft.hidden = x <= 2;
      btnPanRight.hidden = x >= limit - 2;
    }
    paintTail = 2;
  }

  function cancelPageDrag() {
    const g = gesture;
    if (!g?.panning && !g?.panOnly) return false;
    if (g.resumeView) {
      cameraX = g.camX;
      cameraTargetX = g.resumeView.target;
      cameraPan = g.resumeView.pan;
      manualPanActive = g.resumeView.manual;
    }
    releasePointer();
    syncUI();
    return true;
  }

  // Touch controls sit on the paper. Keep the edges usable as landing targets
  // even on short landscape screens where a button spans 90 world units.
  function placePanButton(button, right) {
    if (button.hidden) return;
    if (overviewMode || !state.navGraph) {
      button.style.top = "";
      return;
    }
    const x = cameraTargetX + (right ? Optics.LOGIC_W - 54 : 54);
    const roads = state.navGraph.raw.filter(s => s.x1 - 76 <= x && s.x2 + 76 >= x);
    const lens = state.lens;
    const knob = (lens.r + 36) * Math.SQRT1_2;
    const avoidGrip = !lens.inRack && Math.abs(x - lens.x - knob) < 96;
    const y = [360, 504, 216, 612, 108].find(y =>
      !roads.some(s => Math.abs(s.y - y) < 94) &&
      !(avoidGrip && Math.abs(lens.y + knob - y) < 99));
    button.style.top = ((y ?? 360) * 100 / Optics.LOGIC_H) + "%";
  }

  function syncOverviewHud(lv) {
    const wide = isWideLevel(lv);
    const blockedByModal =
      coverOpen ||
      bookOpen ||
      guideOpen ||
      menuOpen ||
      journalOpen ||
      !!(finaleCard && !finaleCard.hidden);

    if (btnOverview) {
      const ovOn = !!(overviewMode && !overviewExiting);
      btnOverview.hidden = !wide;
      btnOverview.disabled = !!state.player.falling || state.lens.dragging || overviewExiting || state.won;
      btnOverview.setAttribute("aria-pressed", String(ovOn));
      btnOverview.classList.toggle("active-on", ovOn);
      btnOverview.innerHTML = folio
        ? (ovOn ? "退出" : "全图") + "<kbd>M</kbd>"
        : ovOn ? "退出全图<kbd>M</kbd>" : "查看全图<kbd>M</kbd>";
      btnOverview.setAttribute("aria-label", ovOn ? "退出全图" : "查看全图");
    }

    if (introSkipPill) {
      introSkipPill.hidden = !introAnim || blockedByModal;
    }

    if (overviewBar) {
      const showBar = !!(overviewMode && !overviewExiting && !blockedByModal);
      overviewBar.hidden = !showBar;
      if (showBar) {
        const minZ = getOverviewMinZoom(lv);
        const atFit = overviewCam.zoom <= minZ + 0.025;
        const pct = Math.round(overviewCam.zoom * 100);
        const roomSuffix =
          lv.backRoom ? (peekOtherRoom ? (state.room === 0 ? " · 后景" : " · 前景") : state.room === 0 ? " · 前景" : " · 后景") : "";
        if (overviewBadge) {
          overviewBadge.textContent = `${atFit ? "点画面放大" : "拖动查看 · " + pct + "%"}${roomSuffix}`;
        }
        if (btnOverviewFit) btnOverviewFit.disabled = atFit;
        if (btnOverviewPeek) {
          btnOverviewPeek.hidden = !lv.backRoom;
          if (lv.backRoom) {
            const otherLabel = state.room === 0 ? "后景" : "前景";
            const curLabel = state.room === 0 ? "前景" : "后景";
            btnOverviewPeek.textContent = peekOtherRoom ? `返回${curLabel}` : `看${otherLabel}`;
            btnOverviewPeek.setAttribute("aria-pressed", String(peekOtherRoom));
          }
        }
      }
    }

    if (canvas) {
      canvas.classList.toggle("overview-active", !!(overviewMode && !overviewExiting));
      if (!overviewMode) canvas.classList.remove("overview-dragging");
    }

    const showPan =
      wide &&
      !blockedByModal &&
      !introAnim &&
      !state.lens.dragging &&
      !state.player.falling &&
      !(winBar && !winBar.hidden);
    if (btnPanLeft && btnPanRight) {
      if (!showPan) {
        btnPanLeft.hidden = true;
        btnPanRight.hidden = true;
      } else if (overviewMode && !overviewExiting) {
        const worldW = Optics.getWorldWidth(lv);
        const vw = Optics.LOGIC_W / overviewCam.zoom;
        const canScroll = vw < worldW - 6;
        btnPanLeft.hidden = !canScroll || overviewCam.x <= 4;
        btnPanRight.hidden = !canScroll || overviewCam.x >= worldW - vw - 4;
      } else if (!overviewExiting) {
        const maxCam = Math.max(0, Optics.getWorldWidth(lv) - Optics.LOGIC_W);
        btnPanLeft.hidden = cameraTargetX <= 2;
        btnPanRight.hidden = cameraTargetX >= maxCam - 2;
      } else {
        btnPanLeft.hidden = true;
        btnPanRight.hidden = true;
      }
      if (!folio) {
        placePanButton(btnPanLeft, false);
        placePanButton(btnPanRight, true);
      }
    }

    if (btnRecenter) {
      const autoCam = wide ? computeCameraTarget(state, lv, cameraTargetX, true) : 0;
      const offCenter = manualPanActive && Math.abs(cameraTargetX - autoCam) > 2;
      btnRecenter.hidden = !showPan || !offCenter || overviewMode || overviewExiting;
    }
  }

  function snapCameraToPlayer() {
    manualPanActive = false;
    cameraTargetX = computeCameraTarget(state, currentLevel(), cameraTargetX, true);
    cameraX = cameraTargetX;
    cameraPan = null;
  }

  function updateCamera(dt) {
    // Map the entire gesture to a stationary page. Freeze a pan the instant
    // the player touches down, including during a new walk or drop.
    if (overviewMode || overviewExiting || introAnim) return;
    if (gesture || state.lens.dragging || state.player.walking || state.player.falling) return;
    if (!manualPanActive) {
      const target = computeCameraTarget(state, currentLevel(), cameraTargetX);
      if (target !== cameraTargetX) {
        cameraTargetX = target;
        const distance = Math.abs(target - cameraX);
        cameraPan = { from: cameraX, duration: Math.min(0.58, 0.22 + distance / 2700), time: 0 };
      }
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

  // A short click is still the native button action. Holding the rack button
  // only compares the two sheets. Releasing it never commits this comparison.
  function bindRackComparison(button) {
    let press = null;
    let swallowClick = false;
    const holdMs = 340;
    function eligible() {
      return state && !button.disabled && !state.lens.inRack && !state.won &&
        !gesture && !overviewMode && !overviewExiting && !introAnim && !peekOtherRoom &&
        !state.player.falling && !coverOpen && !bookOpen && !menuOpen && !guideOpen;
    }
    function start(id) {
      if (!eligible() || press) return;
      const owner = state;
      function compare() {
        press.held = true;
        if (owner !== state || !eligible()) return;
        // A press begun during a walk must never turn into a tap on release.
        // Wait until the soles and camera settle before taking the snapshot.
        if (state.player.walking || cameraPan) {
          press.timer = setTimeout(compare, 50);
          return;
        }
        rackPreview = OpticalFeedback.previewRack(state, currentLevel());
        if (!rackPreview) return;
        press.shown = true;
        button.classList.add("rack-compare");
        button.classList.toggle("rack-blocked", !rackPreview.ok);
        button.setAttribute("aria-pressed", "true");
        paintTail = 2;
      }
      // Count from the press, even if a busy first frame delays painting.
      const started = performance.now();
      press = {id, timer:setTimeout(compare, holdMs)};
      if (folio && !reduceMotion?.matches) {
        const active = press;
        button.classList.add("rack-press");
        function progress() {
          if (press !== active || active.shown) return;
          const amount = Math.min(1, (performance.now() - started) / holdMs);
          button.style.setProperty("--hold-progress", String(amount));
          if (amount < 1) requestAnimationFrame(progress);
        }
        progress();
      }
    }
    function finish(cancel) {
      if (!press) return;
      const {timer, id, shown, held} = press;
      clearTimeout(timer);
      press = null;
      button.classList.remove("rack-press", "rack-compare", "rack-blocked");
      button.style.removeProperty("--hold-progress");
      if (id !== "space") swallowClick = !!(held || cancel);
      if (shown) {
        rackPreview = null;
        button.removeAttribute("aria-pressed");
        paintTail = 2;
      }
      if (!cancel && !held && id === "space") button.click();
    }
    const cancel = () => finish(true);
    window.addEventListener("pointerdown", e => {
      if (press && e.pointerId !== press.id) cancel();
    }, true);
    button.addEventListener("pointerdown", e => {
      if (e.button !== 0 || !e.isPrimary) return;
      swallowClick = false;
      start(e.pointerId);
      if (press) try { button.setPointerCapture(e.pointerId); } catch (_) {}
    });
    button.addEventListener("pointerup", e => {
      if (e.pointerId !== press?.id) return;
      const r = button.getBoundingClientRect();
      finish(e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
    });
    for (const name of ["lostpointercapture","pointercancel"]) {
      button.addEventListener(name, e => { if (e.pointerId === press?.id) cancel(); });
    }
    button.addEventListener("contextmenu", e => e.preventDefault());
    button.addEventListener("click", e => {
      if (swallowClick && e.detail !== 0) {
        e.stopImmediatePropagation();
        e.preventDefault();
        swallowClick = false;
      }
    }, true);
    button.addEventListener("keydown", e => {
      if (e.code !== "Space" || (!press && !eligible())) return;
      e.preventDefault();
      if (!e.repeat) start("space");
    });
    button.addEventListener("keyup", e => {
      if (e.code === "Space" && press?.id === "space") {
        e.preventDefault();
        finish(false);
      }
    });
    window.addEventListener("keydown", e => {
      if (!press || e.code === "Space") return;
      cancel();
      if (e.code === "Escape") {
        e.stopImmediatePropagation();
        e.preventDefault();
      }
    }, true);
    button.addEventListener("blur", cancel);
    window.addEventListener("blur", cancel);
    window.addEventListener("resize", cancel);
    document.addEventListener("visibilitychange", cancel);
  }

  // The rack, lens buttons, rail sockets and handle share the same transaction.
  // A free lens stays in hand during a fall. A rail can only engage after a safe stow.
  function operateLens(target = null, requestedM) {
    if (overviewMode || overviewExiting || introAnim || state.player.falling || state.won) return;
    cancelGesture();
    const lv = currentLevel();
    const m = requestedM ?? state.lens.m;
    const rail = target && target.kind === "rail";
    if (rail && state.lens.mountId === target.id && state.lens.m === m) return;
    const cancel = target && armedMountId === target.id && armedLensM === m;
    const before = beforeLensChange(lv);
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
      if (Coach && !root.OA_EDITOR_PREVIEW) Coach.markDone("stow");
      if ((!rail || result.startedFall) && !respondToLens(lv, before)) playSfx("stow");
    }

    if (requestedM !== undefined && Coach && !root.OA_EDITOR_PREVIEW && WorldState.getLensOptions(lv).length > 1) {
      Coach.markDone("switchLens");
    }

    if (rail && !state.player.falling) {
      // Keep just the pre-stow snapshot even when the undo stack is at capacity.
      const history = stowing && state.history.slice();
      const result = WorldState.mountLens(state, lv, target.id, undefined, undefined, m);
      if (result.ok && history) state.history = history;
      if (!result.ok || !respondToLens(lv, before)) playSfx(result.ok ? "mount" : "block");
      if (!result.ok) recordFailureSpot(lv, state.player.x, state.player.y, "mount_blocked");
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
      if (folio) {
        btn.querySelector(".lens-opt-label").textContent = (m < 1 ? "凹镜 " : "凸镜 ") + formatLensLabel(m);
      }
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

  function triggerPassagePeek(doorId, duration = 2.0) {
    if (!doorId) return;
    passagePeek = { doorId, timer: duration };
    paintTail = 12;
  }

  function renderFinalePlate(lv) {
    if (!finaleSketchCanvas) return;
    const serial = ++finalePlateRequest;
    const target =
      (levelsData && levelsData.levels.find((item) => item.key === "last-page")) ||
      (Journal && Journal.isLastPageLevel(lv) ? lv : null);
    if (!target || !Plates?.available(target)) {
      finaleSketchCanvas.hidden = true;
      return;
    }
    finaleSketchCanvas.hidden = false;
    const density = window.innerWidth <= 920 || navigator.deviceMemory < 4 ? 1 : 1.5;
    const art = document.createElement("canvas");
    art.width = Math.round(Optics.getWorldWidth(target) * density);
    art.height = Math.round(Optics.LOGIC_H * density);
    Plates.printTo(art, target, 0, 1).then((ok) => {
      if (serial !== finalePlateRequest || !finaleCard || finaleCard.hidden) return;
      if (!ok) {
        finaleSketchCanvas.hidden = true;
        return;
      }
      const pad = Math.max(4, Math.round(6 * density));
      finaleSketchCanvas.width = art.width + pad * 2;
      finaleSketchCanvas.height = art.height + pad * 2;
      const sctx = finaleSketchCanvas.getContext("2d");
      if (sctx) {
        sctx.fillStyle = "#fff9ed";
        sctx.fillRect(0, 0, finaleSketchCanvas.width, finaleSketchCanvas.height);
        sctx.drawImage(art, pad, pad);
        sctx.strokeStyle = "#887855";
        sctx.lineWidth = Math.max(1, Math.round(density));
        sctx.strokeRect(pad - 0.5, pad - 0.5, art.width + 1, art.height + 1);
        sctx.strokeStyle = "rgba(194, 173, 132, 0.55)";
        sctx.strokeRect(0.5, 0.5, finaleSketchCanvas.width - 1, finaleSketchCanvas.height - 1);
      }
      art.width = art.height = 1;
    }).catch(() => {
      if (serial === finalePlateRequest) finaleSketchCanvas.hidden = true;
    });
  }

  function openLastPageJournal() {
    if (!Journal || root.OA_EDITOR_PREVIEW) return;
    if (useCompactPicker()) {
      openJournalBook(Journal.PAGES.length - 1);
      return;
    }
    const rec = Journal.getLastPageRecord();
    if (!selectedFinaleVariant || !rec.variants[selectedFinaleVariant]) {
      selectedFinaleVariant = rec.latest;
    }
    journalOpen = true;
    finaleDismissed = false;
    lastFinalePlateKey = "";
    syncUI();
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

  let printMode = "light", printRequest = 0;
  function displayPlate(page) {
    const target = levelsData.levels.find(lv => lv.key === page.key);
    const choices = document.getElementById("plateViews");
    const zoom = document.getElementById("plateZoom");
    const serial = ++printRequest;
    const enabled = page.cleared && Plates?.available(target);
    choices.hidden = !enabled;
    if (!target?.backRoom && printMode.startsWith("back")) printMode = printMode === "back" ? "light" : "ink";
    const back = printMode.startsWith("back");
    const plateKind = back ? (printMode === "back" ? "light" : "ink") : (printMode === "ink" ? "ink" : "light");
    journalBook.classList.toggle("show-plate", !!enabled);
    journalBook.classList.toggle("panorama", target?.worldWidth >= 2400 && !!enabled);
    zoom.hidden = !enabled;
    const inspect = document.getElementById("inspectPrint");
    inspect.hidden = !folio || !enabled;
    inspect.disabled = true;
    if (!enabled) return false;
    for (const btn of choices.children) {
      const {side,print} = btn.dataset;
      if (side != null) {
        btn.hidden = !folio || !target.backRoom;
        btn.setAttribute("aria-pressed",String((side === "1") === back));
      } else if (print) {
        btn.hidden = print.startsWith("back") && (!!folio || !target.backRoom);
        btn.setAttribute("aria-pressed",String(print === (folio ? plateKind : printMode)));
      }
    }
    if (!folio && btnJournalCorner) btnJournalCorner.hidden = true;
    const art = document.createElement("canvas");
    const density = window.innerWidth <= 920 || navigator.deviceMemory < 4 ? 1.5 : 2;
    art.width = Optics.getWorldWidth(target)*density;
    art.height = Optics.LOGIC_H*density;
    zoom.disabled = true;
    const view = document.getElementById("journalPlate");
    view.width = art.width; view.height = art.height;
    view.dataset.title = page.title + "-" + (back ? "后景" : "") + (plateKind === "ink" ? "版画" : "彩画");
    Plates.printTo(art,target,back?1:0,plateKind==="ink"?0:1).then(ok => {
      if(serial!==printRequest || !bookOpen)return;
      if(!ok)throw Error("Unavailable");
      view.getContext("2d").drawImage(art,0,0);
      zoom.disabled = inspect.disabled = false;
      art.width = art.height = 1;
    }).catch(()=>{
      if(serial!==printRequest || !bookOpen)return;
      zoom.disabled = inspect.disabled = true;
    });
    return true;
  }

  function renderBookPage(animate = false, turnDir = 0) {
    if (!journalModal || !Journal) return;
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
        if (folio) dot.textContent = String(idx + 1).padStart(2,"0");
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
      btnJournalGo.textContent = page.cleared ? (folio ? "重玩本关" : "重玩这一关") : "前往这一关";
    }

    if (journalStage && turnDir !== 0 && !reduceMotion?.matches) {
      journalStage.classList.remove("turning-next", "turning-prev");
      void journalStage.offsetWidth;
      journalStage.classList.add(turnDir > 0 ? "turning-next" : "turning-prev");
    }

    folio?.journal(page, variantKey);
    displayPlate(page);
  }

  function openJournalBook(pageIdx) {
    if (!journalModal || !Journal || root.OA_EDITOR_PREVIEW) return;
    menuOpen = false;
    journalOpen = false;
    finalePlateRequest++;
    bookPageIdx = typeof pageIdx === "number" ? pageIdx : defaultBookPageIndex();
    bookLastVariant = null;
    printMode = "light";
    bookOpen = true;
    journalModal.hidden = false;
    if (notebookCover) notebookCover.inert = true;
    if (appShell) appShell.inert = true;
    playSfx("flip");
    renderBookPage(false, 0);
    if (btnJournalClose) btnJournalClose.focus({ preventScroll: true });
    syncUI();
  }

  function buildGuideCards() {
    if (!guideGrid || !Coach) return;
    const cards = [
      { id: "walk", title: "点击地面移动", desc: "点可达路面自动走过去；点下层台阶会自动落下。" },
      { id: "drag", title: "移镜与看远处", desc: "拖镜框或镜内移镜。宽关拖镜外画面，按住 Shift 或中键可随处平移。" },
      { id: "platform", title: "固定地面与石板", desc: "斜纹地面原地不动；带刻痕的石板会带着人走。" },
      { id: "stow", title: "轻点镜柄收镜", desc: "长按收镜按钮预览，松手还原。轻点镜柄收镜，选镜后点画面放下。" },
      { id: "switchLens", title: "凹凸镜与换镜", desc: "凸镜放大（×2），凹镜缩小（×½）；一次只能放一面。" },
      { id: "room", title: "前后景切换", desc: "走到层门前点门翻页；点「看后景」可随时对照。" }
    ];
    guideGrid.replaceChildren(...cards.map((c, index) => {
      const el = document.createElement("div");
      el.className = "guide-card";
      el.innerHTML =
        `<span class="guide-card-icon">${Coach.getGestureSvg(c.id)}</span>` +
        `<div class="guide-card-meta"><strong>${c.title}</strong><span>${c.desc}</span></div>`;
      if (folio) {
        el.querySelector(".guide-card-icon").replaceChildren();
        el.dataset.diagram = index;
        el.querySelector("strong").textContent = ["点地面走动","拖动透镜","认准载人板","收镜与放镜","切换透镜","看后景与过门"][index];
        el.querySelector(".guide-card-meta span").textContent = [
          "点路面走过去，点下层台阶落下。", "拖镜框、镜内或小人移镜。宽关拖镜外画面，按住 Shift 或中键可随处平移。",
          "刻痕板能载人，斜纹地面固定。", "轻点镜柄收镜。长按收镜按钮预览，松手还原。选镜后按住画面，松手放下。",
          "凸镜放到两倍大，凹镜缩到一半。", "按住看另一面，松手返回。点层门走过去。"
        ][index];
      }
      return el;
    }));
  }

  function setMoreMenuOpen(open) {
    moreOpen = !!open;
    if (moreMenu) moreMenu.hidden = !moreOpen;
    if (btnMore) btnMore.setAttribute("aria-expanded", String(moreOpen));
    syncUI();
  }

  function openGuideModal() {
    if (!guideModal) return;
    moreOpen = false;
    menuOpen = false;
    if (moreMenu) moreMenu.hidden = true;
    if (btnMore) btnMore.setAttribute("aria-expanded", "false");
    buildGuideCards();
    guideOpen = true;
    guideModal.hidden = false;
    if (notebookCover) notebookCover.inert = true;
    if (appShell) appShell.inert = true;
    if (btnGuideClose) btnGuideClose.focus({ preventScroll: true });
    syncUI();
  }

  function closeGuideModal() {
    if (!guideOpen) return;
    guideOpen = false;
    if (guideModal) guideModal.hidden = true;
    if (notebookCover) notebookCover.inert = bookOpen;
    if (appShell) appShell.inert = coverOpen || bookOpen;
    syncUI();
  }

  function syncCoachUI(lv) {
    document.querySelectorAll(".coach-ui-highlight").forEach((el) => el.classList.remove("coach-ui-highlight"));
    if (!Coach || !coachPill || root.OA_EDITOR_PREVIEW) {
      activeCoachStep = null;
      if (coachPill) coachPill.hidden = true;
      return;
    }
    const hideCoach =
      peekOtherRoom ||
      (folio && pageTurnToast && !pageTurnToast.hidden) ||
      state.lens.dragging ||
      coverOpen ||
      bookOpen ||
      guideOpen ||
      menuOpen ||
      hintOpen ||
      hintSpotOn ||
      moreOpen ||
      journalOpen ||
      overviewMode ||
      overviewExiting ||
      !!introAnim ||
      state.won ||
      !!(finaleCard && !finaleCard.hidden);
    const step = Coach.pickActiveStep(state, lv, {
      disabled: false,
      hidden: hideCoach,
      armed: !!(armedMountId && state.lens.inRack)
    });
    activeCoachStep = step;
    if (!step) {
      coachPill.hidden = true;
      lastCoachRendered = "";
      return;
    }
    const meta = Coach.getStepMeta(step);
    if (!meta) {
      coachPill.hidden = true;
      return;
    }
    if (step !== lastCoachRendered) {
      lastCoachRendered = step;
      if (coachIcon) {
        if (folio) coachIcon.dataset.diagram = ["walk","drag","platform","stow","switchLens","room"].indexOf(step === "concave" ? "switchLens" : step);
        else coachIcon.innerHTML = Coach.getGestureSvg(step);
      }
      if (coachTitle) coachTitle.textContent = meta.title;
      if (coachBody) {
        const tips = { stow:"轻点收镜，长按「收镜」预览，松手还原。", drag:"拖镜框、镜内或小人，都能移镜。" };
        coachBody.textContent = (folio && tips[step]) || meta.body;
      }
      if (btnCoachSkip) btnCoachSkip.textContent = meta.skipLabel || "知道了";
    }
    coachPill.hidden = false;
    // Leave the grab knob touchable. In short landscape viewports the old
    // bottom-centred skip button could intercept the very first vertical drag.
    const handleY = state.lens.y + (state.lens.r + 36) * Math.SQRT1_2;
    const handleX = state.lens.x - cameraX + (state.lens.r + 36) * Math.SQRT1_2;
    const lowGrip = !state.lens.inRack && handleY > 490 && handleY < 754 &&
                    handleX > -30 && handleX < 925;
    const lowLens = !state.lens.inRack && state.lens.y > 465 && state.lens.x - cameraX < 920;
    coachPill.classList.toggle("coach-at-top", lowGrip || lowLens || state.player.y > 520);
    const uiTarget = Coach.getUiTarget(step);
    if (uiTarget === "rack" && btnRack && !btnRack.disabled) {
      btnRack.classList.add("coach-ui-highlight");
    } else if (uiTarget === "lensOptions" && lensOptionsEl && !lensOptionsEl.hidden) {
      lensOptionsEl.classList.add("coach-ui-highlight");
    } else if (uiTarget === "roomPanel" && roomPanel && !roomPanel.hidden) {
      roomPanel.classList.add("coach-ui-highlight");
    }
    paintTail = 12;
  }

  function closeJournalBook() {
    if (!bookOpen) return;
    bookOpen = false;
    printRequest++;
    if (journalModal) journalModal.hidden = true;
    if (folio) {
      const plate = document.getElementById("journalPlate");
      plate.width = plate.height = 1;
    }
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

  function hasPendingFinale(lv) {
    if (!state.won || root.OA_EDITOR_PREVIEW || finaleDismissed || !finaleCard) return false;
    // The contents let readers reach the last page before filling all nine pages.
    if (Journal?.isLastPageLevel(lv) && (folio || levelsData.levels.length === 1)) return true;
    return canBookmark() && levelsData.levels.length === 9 && countClearedInPack() === 9;
  }

  function syncFinaleCardContent(lv, visible) {
    if (!finaleCard) return;
    if (!visible) {
      finalePlateRequest++;
      lastFinalePlateKey = "";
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
    if (finaleQuote && finaleQuote.textContent !== meta.quote) {
      const pause = meta.quote.indexOf("，") + 1;
      if (folio && pause) {
        const opening = document.createElement("span");
        opening.textContent = meta.quote.slice(0, pause);
        finaleQuote.replaceChildren(opening, meta.quote.slice(pause));
      } else finaleQuote.textContent = meta.quote;
    }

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
      if (levelsData.levels.length <= 1) btnFinaleFirst.textContent = "重玩本关";
      else if (folio) btnFinaleFirst.textContent = nextUnread(activeLevelIdx) < 0 ? "从头再玩" : "继续解谜";
      else btnFinaleFirst.textContent = "回到 1-1 初见";
    }

    const plateKey = (lv && lv.key) || "last-page";
    if (plateKey !== lastFinalePlateKey) {
      lastFinalePlateKey = plateKey;
      renderFinalePlate(lv);
    }
  }

  function selectLevel(idx, isInitialBoot = false) {
    cancelGesture();
    clearOverviewImmediate();
    beforeRestart = null;
    pointer.active = false;
    armedMountId = null;
    armedLensM = null;
    journalOpen = false;
    finalePlateRequest++;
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
    lastFinalePlateKey = "";
    roomFlipFlash = 0;
    peekOtherRoom = false;
    keyQHeld = false;
    passagePeek = null;
    pendingDoorInspectId = null;
    response = null;
    recentFailures = [];
    const prevChapter = state && levelsData.levels[activeLevelIdx] ? levelsData.levels[activeLevelIdx].chapter : "";
    activeLevelIdx = Math.max(0, Math.min(levelsData.levels.length - 1, idx));
    const lv = currentLevel();
    preparePlate(lv);
    revealedAt = 0;
    finaleWaiting = false;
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
    if (!restored) {
      startWideIntroPan(lv);
    }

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
    const fallLocked = !!state.player.falling;
    const viewPaused = !!(overviewMode || overviewExiting || introAnim);
    const locked = fallLocked || viewPaused;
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
        revealedAt = performance.now();
        finaleWaiting = !penOnly && !reduceMotion?.matches && !!Plates?.available(lv);
        const firstClear = markLevelCleared(lv);
        if (Journal) {
          const recorded = Journal.recordClear(state, lv);
          if (recorded && Journal.isLastPageLevel(lv)) {
            selectedFinaleVariant = recorded.variant;
            lastFinalePlateKey = "";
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
      revealedAt = 0;
      finaleWaiting = false;
      finaleDismissed = false;
    }

    const autoFinale = hasPendingFinale(lv);
    if (finaleCard) {
      const showFinale = journalOpen || (autoFinale && !finaleWaiting);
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
      if (folio) {
        btnLevelPicker.textContent = "目录";
        btnLevelPicker.setAttribute("aria-label","章节目录，当前 " + titleSpan.textContent);
      } else btnLevelPicker.append(titleSpan, countSpan);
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
        const showJournalBtn = !!(showWinBar && Journal && (Journal.isLastPageLevel(lv) || Plates?.available(lv)));
        btnWinJournal.hidden = !showJournalBtn;
        btnWinJournal.textContent = Plates?.available(lv) ? "查看画作" : "查看手札";
      }
      if (showWinBar) {
        const label = !penOnly && Plates?.available(lv) ? "已收入手札" : `已过关 · ${lv.title || lv.id}`;
        if (folio && autoFinale && finaleWaiting) {
          // Never send the reader back to page one while the last wash is developing.
          winBarText.textContent = label;
          btnWinNext.hidden = false;
          btnWinNext.textContent = "查看结局";
        } else if (levelsData.levels.length <= 1) {
          winBarText.textContent = label;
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
            winBarText.textContent = label;
            btnWinNext.textContent = `下一关：${nextLv.title || nextLv.id} →`;
          }
        }
      }
    }

    roomPanel.hidden = !lv.backRoom;
    if (lv.backRoom) {
      const coarse = !!root.matchMedia?.("(pointer: coarse)").matches;
      const key = coarse || folio ? "" : " (E)";
      const peekKey = coarse || folio ? "" : " (Q)";
      const pCheck = WorldState.inspectPassage(state, lv);
      roomName.textContent = (folio ? "" : "当前 · ") + (state.room ? "后景" : "前景");
      if (btnPeekRoom) {
        const otherLabel = state.room ? "前景" : "后景";
        btnPeekRoom.textContent = (peekOtherRoom ? "返回" + (state.room ? "后景" : "前景") : "看" + otherLabel) + peekKey;
        btnPeekRoom.setAttribute("aria-pressed", String(peekOtherRoom));
        btnPeekRoom.disabled = !!state.player.falling || overviewExiting || !!introAnim || state.won;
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
    btnRack.title = state.lens.inRack ? "" : "轻点收镜 · 长按预览，松手还原";

    const hasFreeMount = lv.mounts.some((m) => m.kind === "free");
    if (folio && singleRail) {
      const power = document.createElement("span");
      power.className = "rack-power";
      power.textContent = formatLensLabel(state.lens.m);
      const action = (state.lens.inRack ? "装回" : "收起") + (state.lens.m < 1 ? "凹镜" : "凸镜");
      btnRack.replaceChildren(action, power);
    } else if (folio) {
      btnRack.textContent = armedMountId ? "取消" : state.lens.inRack ? "已收镜" : "收镜";
    }
    rackSlot.hidden = hasDualLens;
    rackSlot.tabIndex = hasFreeMount && !locked && !state.won ? 0 : -1;
    rackSlot.setAttribute("aria-disabled", String(rackSlot.tabIndex < 0));
    document.getElementById("rackLensIcon").textContent = formatLensLabel(state.lens.m);
    rackSlot.classList.toggle("occupied", state.lens.inRack);
    rackSlot.classList.toggle("arming", !!(armedMountId && !locked));
    rackSlot.classList.toggle("repositionable", !!(hasFreeMount && !locked && !state.won));
    rackStateText.textContent = fallLocked
      ? "下落锁镜"
      : viewPaused
      ? "观察中"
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
          stateEl.textContent = fallLocked
            ? isArmed
              ? "落锁 · 待放"
              : "落锁"
            : viewPaused
            ? isMounted
              ? "使用中"
              : "观察中"
            : isMounted
            ? hasFreeMount
              ? (folio ? "换位" : "使用中 · 换位")
              : "使用中"
            : isArmed
            ? (folio ? "待放" : "待放 · 可微调")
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
      if (folio) {
        if (m.kind === "rail") {
          btn.textContent = isHere ? m.label + " " + formatLensLabel(state.lens.m) : "装入" + m.label;
        } else {
          const lens = document.createElement("span");
          lens.textContent = (state.lens.m < 1 ? "凹镜 " : "凸镜 ") + formatLensLabel(state.lens.m);
          const action = document.createElement("span");
          action.className = "free-action";
          action.textContent = isArming ? "点画面放置" : isHere ? "换位" : "选取";
          btn.replaceChildren(lens, action);
        }
        btn.setAttribute("aria-pressed",String(isHere || isArming));
      }
      btn.disabled = locked || (isHere && m.kind !== "free") || state.won;
    });

    btnUndo.disabled = locked || (!beforeRestart && state.history.length === 0 && !state.lens.dragging && !armedMountId);
    const btnResetEl = document.getElementById("btnReset");
    if (btnResetEl) btnResetEl.disabled = overviewMode || overviewExiting || !!introAnim;
    btnUndo.firstElementChild.textContent = beforeRestart ? "撤回重开" : armedMountId && state.history.length === 0 ? "取消" : "撤销";
    if (btnMusic && AudioFx && typeof AudioFx.isMusicMuted === "function") {
      const mMuted = AudioFx.isMusicMuted();
      btnMusic.setAttribute("aria-checked", String(!mMuted));
      btnMusic.classList.toggle("muted", mMuted);
      btnMusic.innerHTML = `<span class="more-menu-label">背景音乐</span><span class="more-menu-state">${mMuted ? "关" : "开"}</span>`;
      btnMusic.title = mMuted ? "开启背景音乐" : "关闭背景音乐";
    }
    if (btnSound && AudioFx) {
      const sMuted = typeof AudioFx.isSfxMuted === "function" ? AudioFx.isSfxMuted() : AudioFx.isMuted();
      btnSound.setAttribute("aria-checked", String(!sMuted));
      btnSound.classList.toggle("muted", sMuted);
      btnSound.innerHTML = `<span class="more-menu-label">操作音效</span><span class="more-menu-state">${sMuted ? "关" : "开"}</span>`;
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
    btnDebug.setAttribute("aria-checked", String(debugOn));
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
          // Stage names often contain the answer ("放大矮门", "回头进门").
          // Reveal them only when the reader explicitly requests the action.
          const heading = clampedDepth === 1 ? "先观察" : "换个思路";
          const stage = clampedDepth === totalLayers ? (info.stage || "下一步") : heading;
          hintStageTag.textContent = totalLayers > 1 ? `${stage} · ${clampedDepth}/${totalLayers}` : stage;
          const body = layers[clampedDepth - 1] || info.text || "";
          const tag = "【" + info.stage + "】";
          hintCardBody.textContent = body.startsWith(tag) ? body.slice(tag.length) : body;
          // Keep the suggested destination uncovered on a landscape phone (predict target camera so panning doesn't stale-flip).
          const point = nextGuide && (nextGuide.spot || nextGuide.walkSpot);
          const camRef = manualPanActive ? cameraTargetX : computeCameraTarget(state, lv, cameraTargetX);
          hintCard.classList.toggle("hint-left", !!(hintSpotOn && point && point.x - camRef > Optics.LOGIC_W / 2));
          if (hintCardFoot && btnHintSpot && btnHintMore) {
            const hasMore = clampedDepth < totalLayers;
            const showSpotBtn = !!nextGuide;
            btnHintMore.hidden = !hasMore;
            if (hasMore) {
              btnHintMore.textContent = clampedDepth === 1 ? "看思路" : nextGuide ? "看操作并标出" : "看具体操作";
            }
            btnHintSpot.hidden = !showSpotBtn;
            btnHintSpot.setAttribute("aria-pressed", String(hintSpotOn));
            btnHintSpot.textContent = hintSpotOn ? "隐藏指引" : "直接标位置";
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

    syncCoachUI(lv);
    syncOverviewHud(lv);
    if (folio) {
      folio.hud(lv,state,{
        peek: peekOtherRoom,
        camera: cameraTargetX,
        // Let the moving ink dry before the full-page print covers the canvas.
        print: state.won && !finaleWaiting && !penOnly && !!Plates?.available(lv)
      });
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

  // A half-size goal can be only four CSS pixels wide in portrait. Only
  // expand the tap test. Visibility, occlusion and the path still decide.
  function goalTapPadding(isTouch) {
    return isTouch ? Math.max(12, Math.min(30, 11 * Optics.LOGIC_W / canvas.clientWidth - 8)) : 6;
  }

  // A tap is resolved only on release. The apprentice is also a grip for
  // the live lens, including where the head, scarf or feet cross its rim.
  function getLensGrabInfo(px, py, isTouch = false) {
    const L = state.lens;
    if (!Optics.isLiveActive(L)) return { grab: false };
    const lv = currentLevel();
    const mnt = WorldState.getMountById(lv, L.mountId);
    const canMove = mnt && (mnt.kind === "rail" || mnt.kind === "free");
    const units = isTouch ? Optics.LOGIC_W / Math.max(240, canvas.getBoundingClientRect().width) : 1;
    const half = Math.max(22, Math.min(40, units * 13));
    const onPlayer = canMove && Math.abs(px - state.player.x) <= half &&
      Math.abs(py - state.player.y + 22) <= Math.max(33, half);
    const dist = Math.hypot(px - L.x, py - L.y);
    const grip = (L.r + 36) * Math.SQRT1_2;
    const onHandle = Math.hypot(px - L.x - grip, py - L.y - grip) <= (isTouch ? 40 : 26);
    const onRim = Math.abs(dist - L.r) <= (isTouch ? 26 : 20);
    const inside = canMove && dist <= L.r;
    if (!onHandle && !onRim && !onPlayer && !inside) return { grab: false };
    // On a small display the road and rim often share a fingertip. Preserve
    // the same tap slop on both sides of that seam, including the metal edge.
    const onRoad = ((inside && !onRim) || (isTouch && onRim)) && !onPlayer && !onHandle && (
      lv.passages?.some(d => Math.abs(px - d.x) <= (isTouch ? 34 : 28) && py >= d.y - 68 && py <= d.y + 6) ||
      WorldState.findVisibleGoalHit(state, lv, px, py, goalTapPadding(isTouch)) ||
      state.navGraph.nodes.some(n => px >= n.sx1 - 14 && px <= n.sx2 + 14 && py >= n.y - 48 && py <= n.y + 26)
    );
    return { grab: true, onHandle, onPlayer, onRoad };
  }

  function isCurrentRoomSurfaceNear(px, py) {
    const g = state && state.navGraph;
    if (!g) return false;
    return (
      g.nodes.some((n) => px >= n.sx1 - 28 && px <= n.sx2 + 28 && py >= n.y - 62 && py <= n.y + 44) ||
      g.raw.some((s) => px >= s.x1 - 24 && px <= s.x2 + 24 && Math.abs(py - s.y) <= 44)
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

  function setShiftPan(held) {
    if (pointer.shift === held) return;
    pointer.shift = held;
    if (pointer.active && !gesture && state) updateCanvasCursor(pointer);
  }

  function updateCanvasCursor(viewPt) {
    if (!canvas) return;
    if (overviewMode || overviewExiting || introAnim) {
      canvas.style.cursor = "";
      return;
    }
    if (state.won || state.player.falling) {
      canvas.style.cursor = "default";
      return;
    }
    if (gesture && (gesture.dragging || gesture.panning || gesture.panOnly)) {
      canvas.style.cursor = "grabbing";
      return;
    }
    if (pointer.shift && !gesture && isWideLevel(currentLevel())) {
      canvas.style.cursor = "ew-resize";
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
    if (grabInfo.onPlayer && !grabInfo.onHandle) {
      canvas.style.cursor = "grab";
      return;
    }
    if (grabInfo.onHandle) {
      canvas.style.cursor = "pointer";
      return;
    }
    const onDoor =
      lv.backRoom &&
      lv.passages?.some((d) => Math.abs(px - d.x) <= 28 && py >= d.y - 68 && py <= d.y + 6);
    const onGoal = !!WorldState.findVisibleGoalHit(state, lv, px, py, 6);
    if (onDoor || onGoal || isCurrentRoomSurfaceNear(px, py)) {
      canvas.style.cursor = "pointer";
      return;
    }
    if (grabInfo.grab) {
      canvas.style.cursor = "grab";
      return;
    }
    canvas.style.cursor = isWideLevel(lv) && insideCanvas(viewPt) ? "ew-resize" : "default";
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
    if (overviewMode || overviewExiting || introAnim || peekOtherRoom) return null;
    if (pointer.shift && !gesture && isWideLevel(lv)) return null;
    if (!armedMountId || !state.lens.inRack || state.player.falling || !insideCanvas(pointer)) return null;
    const holding = !!(gesture && gesture.armMount && !gesture.socket);
    if (!holding && (!pointer.active || gesture)) return null;
    const m = armedLensM ?? state.lens.m;
    const pos = holding && !gesture.moved ? gesture.start : { x: pointer.x + cameraX, y: pointer.y };
    const isTouch = !!(gesture && gesture.touch);
    const snapOpts = getClientSnapOpts(isTouch, null, null, m);
    const maxDy = Math.min(snapOpts.radius, isTouch ? 48 : 38);
    const maxDx = Math.min(snapOpts.radius * 0.85, isTouch ? 40 : 30);
    const key = [pos.x, pos.y, m, holding, maxDy.toFixed(1), maxDx.toFixed(1), state.player.x, state.player.y].join("/");
    if (placementPreview && placementPreview.key === key) return placementPreview;
    const aligned = WorldState.resolveFreePlacement(state, lv, pos.x, pos.y, maxDy, m, {
      maxDx,
      allowSafeNudge: true
    });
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
    if (menuOpen || coverOpen || bookOpen || guideOpen) return;
    const fromIntro = !!introAnim;
    if (fromIntro) {
      if (e.pointerType === "mouse" && e.button !== 0 && e.button !== 1) return;
      skipIntroAnim();
      // The scale has changed under the pointer. This press can take over
      // the camera, never grab a lens or issue a walk at the new scale.
      if (e.pointerType !== "mouse") return;
    }
    if (overviewExiting) return;
    if (overviewMode) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      overviewAnim = null;
      overviewPointers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
      try { canvas.setPointerCapture(e.pointerId); } catch (_err) {}
      if (overviewPointers.size === 1) {
        overviewGesture = {
          mode: "pan",
          id: e.pointerId,
          sx: e.clientX,
          sy: e.clientY,
          lastX: e.clientX,
          lastY: e.clientY,
          moved: false,
          hadPinch: false
        };
      } else if (overviewPointers.size >= 2) {
        const pts = Array.from(overviewPointers.values());
        const dist = Math.hypot(pts[1].clientX - pts[0].clientX, pts[1].clientY - pts[0].clientY);
        const mx = (pts[0].clientX + pts[1].clientX) * 0.5;
        const my = (pts[0].clientY + pts[1].clientY) * 0.5;
        overviewGesture = { mode: "pinch", lastDist: dist, lastMx: mx, lastMy: my, moved: true, hadPinch: true };
      }
      canvas.classList.add("overview-dragging");
      return;
    }
    const mouseOnWidePage = e.pointerType === "mouse" && isWideLevel(currentLevel());
    // Decide once on press: releasing Shift first must never place the lens.
    const panOnly = mouseOnWidePage && (e.button === 1 || (e.button === 0 && (e.shiftKey || fromIntro)));
    if (gesture || !e.isPrimary || (e.button !== 0 && !panOnly) || state.won || state.player.falling) return;
    if (panOnly) e.preventDefault(); // Do not enter browser auto-scroll.
    if (!panOnly && peekOtherRoom && !keyQHeld) {
      peekOtherRoom = false;
      syncUI();
      // Closing a latched peek must not also walk or put the selected
      // lens on a different sheet at the very same screen position.
      return;
    }
    if (!panOnly && peekOtherRoom && armedMountId) return;
    if (AudioFx && !root.OA_EDITOR_PREVIEW && typeof AudioFx.unlock === "function") {
      AudioFx.unlock();
    }
    const camX = cameraX;
    const viewPt = toViewCoords(e);
    const pt = { x: viewPt.x + camX, y: viewPt.y };
    const isTouch = e.pointerType === "touch";
    Object.assign(pointer, viewPt, { down: true, active: !isTouch, shift: mouseOnWidePage && e.shiftKey });
    const socket = findSocketAtPointer(pt.x, pt.y, isTouch);
    const mount = socket && (state.lens.inRack || state.lens.mountId !== socket.id);
    // A socket can overlap the image. Keep its tap action but allow a
    // deliberate drag through it, without changing the active mounting.
    const grabInfo = armedMountId || panOnly ? { grab: false } : getLensGrabInfo(pt.x, pt.y, isTouch);
    const canPan = panOnly || (mouseOnWidePage && !armedMountId && !grabInfo.grab);
    // CSS pixels, independent of zoom and canvas resolution. Allow a little
    // more finger jitter on the paths, where most taps are intended to walk.
    const dragThreshold = isTouch
      ? (!grabInfo.grab && !armedMountId ? 11 : grabInfo.onRoad ? 9 : 5)
      : (canPan ? 5 : grabInfo.onRoad ? 4 : 3);
    gesture = {
      id: e.pointerId,
      startedAt: performance.now(),
      fromPeek: peekOtherRoom,
      camX,
      canPan,
      panOnly,
      panning: false,
      start: pt,
      sx: e.clientX,
      sy: e.clientY,
      lensX: state.lens.x,
      lensY: state.lens.y,
      lastDragX: state.lens.x,
      lastDragY: state.lens.y,
      dirX: 0,
      dirY: 0,
      magnetLock: null,
      magnetCooldown: null,
      socket: mount ? socket : null,
      grab: grabInfo.grab,
      onHandle: !mount && grabInfo.onHandle,
      touch: isTouch,
      armMount: panOnly ? null : armedMountId,
      armLensM: armedLensM,
      threshold: dragThreshold,
      moved: false,
      dragging: false
    };
    try { canvas.setPointerCapture(e.pointerId); } catch (_err) { /* window also tracks this pointer */ }
    if (panOnly) updateCanvasCursor(viewPt);
  }

  function applyDragTarget(tx, ty, viewPt, starting) {
    const lv = currentLevel();
    const g = gesture;
    let moveSpeed = 0;
    if (g) {
      const stepDx = tx - g.lastDragX;
      const stepDy = ty - g.lastDragY;
      moveSpeed = Math.hypot(stepDx, stepDy);
      if (moveSpeed > 0.35) {
        g.dirX = g.dirX * 0.45 + stepDx * 0.55;
        g.dirY = g.dirY * 0.45 + stepDy * 0.55;
        g.lastDragX = tx;
        g.lastDragY = ty;
      }
    }
    const snapOpts = getClientSnapOpts(
      !!(g && g.touch),
      g ? { dx: g.dirX, dy: g.dirY } : null,
      state.feedback.snapPreview
    );

    // Real-time magnetic detent while dragging: smoothly catches nearby alignments when slowing down,
    // holds rock-steady inside breakaway radius, and releases cleanly with cooldown when pulled past.
    let effX = tx;
    let effY = ty;
    let heldByMagnet = false;
    if (g && g.magnetLock) {
      const distLock = Math.hypot(tx - g.magnetLock.x, ty - g.magnetLock.y);
      if (distLock <= snapOpts.magnetBreakaway) {
        effX = g.magnetLock.x;
        effY = g.magnetLock.y;
        heldByMagnet = true;
      } else {
        g.magnetCooldown = {
          x: g.magnetLock.x,
          y: g.magnetLock.y,
          clearDist: snapOpts.magnetBreakaway + 14
        };
        g.magnetLock = null;
      }
    }
    if (g && g.magnetCooldown && Math.hypot(tx - g.magnetCooldown.x, ty - g.magnetCooldown.y) > g.magnetCooldown.clearDist) {
      g.magnetCooldown = null;
    }

    let res = { ok: true, blocked: false };
    if (!heldByMagnet || Math.hypot(state.lens.x - effX, state.lens.y - effY) > 0.05) {
      res = WorldState.updateLensDrag(state, lv, effX, effY, snapOpts);
    }

    // Engage real-time magnetic lock when player slows down close to a valid alignment candidate
    if (g && !heldByMagnet && state.lens.dragging && res.ok && !res.startedFall && !res.autoRestored && moveSpeed < 34) {
      const cand = state.feedback.snapPreview;
      if (cand && cand.dist > 0.4 && cand.dist <= snapOpts.magnetCapture) {
        const cooled =
          g.magnetCooldown && Math.hypot(cand.x - g.magnetCooldown.x, cand.y - g.magnetCooldown.y) <= 10;
        if (!cooled) {
          const prevX = state.lens.x;
          const prevY = state.lens.y;
          const lockRes = WorldState.updateLensDrag(state, lv, cand.x, cand.y, snapOpts);
          if (lockRes.ok && Math.hypot(state.lens.x - cand.x, state.lens.y - cand.y) < 0.6) {
            g.magnetLock = { x: state.lens.x, y: state.lens.y, kind: cand.kind };
            heldByMagnet = true;
            res = lockRes;
            state.feedback.snapPulse = {
              x: state.lens.x,
              y: state.lens.y,
              fromX: prevX,
              fromY: prevY,
              r: state.lens.r,
              age: 0,
              duration: 0.24,
              stars: cand.stars || [],
              goalLandings: cand.goalLandings || [],
              clearPassages: cand.clearPassages || []
            };
            playSfx("snap");
          }
        }
      }
    }

    // Consume overshoot at a rail end, obstruction or map boundary (skipped while gently held in magnetic detent).
    if (g && state.lens.dragging && res.ok && !heldByMagnet) {
      const L = state.lens;
      const rail = WorldState.getMountById(lv, L.mountId)?.kind === "rail";
      if (res.blocked || (rail ? L.t <= 0 || L.t >= 1 :
          tx < 20 || tx > Optics.getWorldWidth(lv) - 20 || ty < 20 || ty > Optics.LOGIC_H - 20)) {
        g.lensX += L.x - tx;
        g.lensY += L.y - ty;
        g.lastDragX = L.x;
        g.lastDragY = L.y;
        g.dirX = g.dirY = 0;
      }
    }
    if (g && lv.backRoom && OpticalFeedback) {
      const open = OpticalFeedback.openDoors(state, lv);
      const previous = g.liveDoors || g.before?.doors || [];
      if (!heldByMagnet && open.some(d => !previous.includes(d))) playSfx("snap");
      if (open.some(d => d.id === passagePeek?.doorId)) passagePeek = null;
      g.liveDoors = open;
    }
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
    if (overviewMode) {
      if (overviewExiting || !overviewPointers.has(e.pointerId)) return;
      overviewPointers.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
      const lv = currentLevel();
      const rect = canvas.getBoundingClientRect();
      if (overviewPointers.size >= 2) {
        const pts = Array.from(overviewPointers.values());
        const dist = Math.hypot(pts[1].clientX - pts[0].clientX, pts[1].clientY - pts[0].clientY);
        const mx = (pts[0].clientX + pts[1].clientX) * 0.5;
        const my = (pts[0].clientY + pts[1].clientY) * 0.5;
        if (overviewGesture && overviewGesture.mode === "pinch" && overviewGesture.lastDist > 4 && dist > 4) {
          const prevVx = ((overviewGesture.lastMx - rect.left) / Math.max(1, rect.width)) * Optics.LOGIC_W;
          const prevVy = ((overviewGesture.lastMy - rect.top) / Math.max(1, rect.height)) * Optics.LOGIC_H;
          const curVx = ((mx - rect.left) / Math.max(1, rect.width)) * Optics.LOGIC_W;
          const curVy = ((my - rect.top) / Math.max(1, rect.height)) * Optics.LOGIC_H;
          const wx = overviewCam.x + prevVx / overviewCam.zoom;
          const wy = overviewCam.y + prevVy / overviewCam.zoom;
          const nz = Math.max(getOverviewMinZoom(lv), Math.min(1.35, overviewCam.zoom * (dist / overviewGesture.lastDist)));
          overviewCam = clampOverviewCamera(wx - curVx / nz, wy - curVy / nz, nz, lv);
        }
        overviewGesture = { mode: "pinch", lastDist: dist, lastMx: mx, lastMy: my, moved: true, hadPinch: true };
        paintTail = 12;
        syncOverviewHud(lv);
      } else if (overviewGesture && overviewGesture.mode === "pan" && overviewGesture.id === e.pointerId) {
        const cdx = e.clientX - overviewGesture.lastX;
        const cdy = e.clientY - overviewGesture.lastY;
        if (!overviewGesture.moved && Math.hypot(e.clientX - overviewGesture.sx, e.clientY - overviewGesture.sy) >= 6) {
          overviewGesture.moved = true;
        }
        overviewGesture.lastX = e.clientX;
        overviewGesture.lastY = e.clientY;
        if (overviewGesture.moved) {
          const vdx = (cdx / Math.max(1, rect.width)) * Optics.LOGIC_W;
          const vdy = (cdy / Math.max(1, rect.height)) * Optics.LOGIC_H;
          overviewCam = clampOverviewCamera(
            overviewCam.x - vdx / overviewCam.zoom,
            overviewCam.y - vdy / overviewCam.zoom,
            overviewCam.zoom,
            lv
          );
          paintTail = 12;
          syncOverviewHud(lv);
        }
      }
      return;
    }
    const g = gesture;
    if (g && g.id !== e.pointerId) return;
    const viewPt = toViewCoords(e);
    Object.assign(pointer, viewPt, { active: e.pointerType !== "touch", shift: e.pointerType === "mouse" && e.shiftKey });
    if (!g) {
      updateCanvasCursor(viewPt);
      return;
    }
    if (state.player.falling || state.won) {
      // A walk completed or a drop began while the paper was being held.
      releasePointer();
      return;
    }
    const pt = { x: viewPt.x + g.camX, y: viewPt.y };
    if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < g.threshold) return;
    g.moved = true;
    if (g.canPan) {
      if (g.panning || Math.abs(e.clientX - g.sx) >= g.threshold) dragPage(g, viewPt);
      return;
    }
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
      g.before = beforeLensChange(lv);
      if (Coach && !root.OA_EDITOR_PREVIEW) {
        Coach.markDone("drag");
        if (state.lens && state.lens.m < 1) Coach.markDone("concave");
        if (state.player && state.player.support && (state.player.support.terrain === "platform" || state.player.support.carriedByLive)) {
          Coach.markDone("platform");
        }
      }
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
    folio?.hideDetail();
    gesture = null;
    pendingDrag = null;
    pointer.down = false;
    if (g && g.touch) pointer.active = false;
    if (g?.panning || g?.panOnly) {
      appShell.classList.remove("panning-sheet");
      updateCanvasCursor(pointer);
    }
    if (g && canvas.hasPointerCapture(g.id)) canvas.releasePointerCapture(g.id);
  }

  function finishInterruptedDrag(e) {
    if (overviewPointers.size && (e?.pointerId == null || overviewPointers.has(e.pointerId))) {
      releaseOverviewPointers();
      return true;
    }
    if (!gesture || (e && e.pointerId !== undefined && e.pointerId !== gesture.id)) return false;
    flushPendingDrag();
    if (gesture && gesture.dragging && state.lens.dragging && !state.player.falling) {
      const snapOpts = getClientSnapOpts(
        gesture.touch,
        { dx: gesture.dirX, dy: gesture.dirY },
        state.feedback.snapPreview
      );
      WorldState.endLensDrag(state, currentLevel(), snapOpts);
    }
    releasePointer();
    syncUI();
    return true;
  }

  function cancelGesture(e) {
    if (overviewMode && e && e.pointerId !== undefined && overviewPointers.has(e.pointerId)) {
      releaseOverviewPointers();
      return true;
    }
    if (!gesture || (e && e.pointerId !== undefined && e.pointerId !== gesture.id)) return false;
    pendingDrag = null;
    if (gesture.dragging && state.lens.dragging) WorldState.cancelLensDrag(state, currentLevel());
    releasePointer();
    syncUI();
    return true;
  }

  function walkTo(lv, x, y, failureKind = "walk_blocked", passageId = null) {
    const result = WorldState.clickSurface(state, lv, x, y);
    if (!result?.ok) return;
    pendingDoorInspectId = result.reachable ? passageId : null;
    // Reaching the first obstruction still teaches walking. Do not send a
    // player who just reached the low gate back through the tap tutorial.
    if (state.player.walking || result.reachable) {
      manualPanActive = false;
      if (Coach && !root.OA_EDITOR_PREVIEW) Coach.markDone("walk");
    }
    if (result.reachable === false) {
      playSfx("block");
      recordFailureSpot(lv, x, y, failureKind);
    }
  }

  function onPointerUp(e) {
    if (overviewMode) {
      if (!overviewPointers.has(e.pointerId)) return;
      overviewPointers.delete(e.pointerId);
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
      const lv = currentLevel();
      if (overviewPointers.size === 0) {
        canvas.classList.remove("overview-dragging");
        const og = overviewGesture;
        overviewGesture = null;
        if (og && !og.moved && !og.hadPinch && !overviewExiting) {
          const viewPt = toViewCoords(e);
          const wx = overviewCam.x + viewPt.x / overviewCam.zoom;
          const wy = overviewCam.y + viewPt.y / overviewCam.zoom;
          const worldW = Optics.getWorldWidth(lv);
          if (wx >= -40 && wx <= worldW + 40 && wy >= -40 && wy <= Optics.LOGIC_H + 40) {
            const targetZoom = overviewCam.zoom < 0.92 ? 1.0 : Math.min(1.22, Math.max(1.0, overviewCam.zoom));
            const targetCam = clampOverviewCamera(
              wx - Optics.LOGIC_W / (2 * targetZoom),
              wy - Optics.LOGIC_H / (2 * targetZoom),
              targetZoom,
              lv
            );
            startOverviewAnim(targetCam, 0.28, () => syncOverviewHud(lv));
          }
        }
        syncOverviewHud(lv);
      } else if (overviewPointers.size === 1) {
        const [remId, remPt] = overviewPointers.entries().next().value;
        overviewGesture = {
          mode: "pan",
          id: remId,
          sx: remPt.clientX,
          sy: remPt.clientY,
          lastX: remPt.clientX,
          lastY: remPt.clientY,
          moved: true,
          hadPinch: true
        };
      }
      return;
    }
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
    if (g.panning || g.panOnly || state.won) {
      if (g.panning && !state.player.walking &&
          Math.abs(cameraX - computeCameraTarget(state, currentLevel(), cameraX, true)) <= 2) {
        manualPanActive = false;
      }
      syncUI();
      return;
    }
    if (state.player.falling) {
      syncUI();
      return;
    }
    const lv = currentLevel();
    if (g.dragging) {
      const snapOpts = getClientSnapOpts(g.touch, { dx: g.dirX, dy: g.dirY }, state.feedback.snapPreview);
      const endRes = WorldState.endLensDrag(state, lv, snapOpts);
      const joined = endRes.ok && !endRes.terminatedEarly && respondToLens(lv, g.before, g.liveDoors);
      if (!joined && endRes.snapped) playSfx("snap");
      if (state.feedback.conflict && !endRes.snapped) {
        const rp = state.feedback.conflict.rimPoint || state.player;
        recordFailureSpot(lv, rp.x, rp.y, state.feedback.conflict.kind || "drag_blocked");
      }
    } else if (g.armMount && state.lens.inRack && !g.socket) {
      // Exiting the paper cancels the placement only. The lens stays selected.
      if (insideCanvas(endView)) {
        const { x, y } = g.moved ? { x: endView.x + g.camX, y: endView.y } : g.start;
        const targetM = g.armLensM ?? state.lens.m;
        const snapOpts = getClientSnapOpts(g.touch, null, null, targetM);
        const maxDy = Math.min(snapOpts.radius, g.touch ? 48 : 38);
        const maxDx = Math.min(snapOpts.radius * 0.85, g.touch ? 40 : 30);
        const aligned = WorldState.resolveFreePlacement(state, lv, x, y, maxDy, targetM, {
          maxDx,
          allowSafeNudge: true
        });
        const before = beforeLensChange(lv);
        const res = WorldState.mountLens(state, lv, g.armMount, aligned.x, aligned.y, targetM);
        const joined = res.ok && respondToLens(lv, before);
        if (res.ok && aligned.aligned) {
          state.feedback.snapPulse = {
            x: state.lens.x,
            y: state.lens.y,
            fromX: x,
            fromY: y,
            r: state.lens.r,
            age: 0,
            duration: 0.28,
            stars: state.feedback.snapPreview?.stars || [],
            goalLandings: state.feedback.snapPreview?.goalLandings || [],
            clearPassages: state.feedback.snapPreview?.clearPassages || []
          };
        }
        if (res.ok || res.autoRestored) {
          armedMountId = null;
          armedLensM = null;
        }
        if (!joined) playSfx(!res.ok ? "block" : aligned.aligned ? "snap" : "mount");
        if (!res.ok) recordFailureSpot(lv, x, y, "mount_blocked");
      }
    } else if (!g.moved && !g.fromPeek && !peekOtherRoom) {
      const { x, y } = g.start;
      const door =
        lv.backRoom &&
        lv.passages?.find((d) => Math.abs(x - d.x) <= (g.touch ? 34 : 28) && y >= d.y - 68 && y <= d.y + 6);
      if (g.onHandle && !state.lens.inRack) {
        operateLens();
      } else if (door && !(g.socket && state.lens.inRack)) {
        pendingDoorInspectId = null;
        const pCheck = WorldState.inspectPassage(state, lv, door.id);
        if (pCheck.status === "ready" || pCheck.status === "at_door_blocked") {
          const res = WorldState.usePassage(state, lv, door.id);
          if (res.ok) {
            if (Coach && !root.OA_EDITOR_PREVIEW) Coach.markDone("room");
            peekOtherRoom = false;
            passagePeek = null;
            roomFlipFlash = 1;
            playSfx("flip");
          } else {
            triggerPassagePeek(door.id, 2.1);
            playSfx("block");
            recordFailureSpot(lv, door.x, door.y, "door_blocked");
          }
        } else {
          walkTo(lv, door.x, door.y, "walk_blocked", door.id);
        }
      } else if (g.socket) {
        operateLens(g.socket);
      } else {
        const goalHit = WorldState.findVisibleGoalHit(state, lv, x, y, goalTapPadding(g.touch));
        if (goalHit) {
          // Both stars answer a curious tap, even before there is a way in.
          const pair = !root.OA_EDITOR_PREVIEW && OpticalFeedback?.doorPair(state, lv);
          if (pair) response = { joins:[], pair:goalHit.layer === "live" ? pair.reverse() : pair, age:0, duration:1.26 };
          walkTo(lv, goalHit.x, goalHit.y, "goal_blocked");
        } else if (isCurrentRoomSurfaceNear(x, y)) {
          walkTo(lv, x, y);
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
    if (overviewMode || overviewExiting || introAnim || gesture || state.player.falling || state.won) return;
    const lv = currentLevel();
    const preCheck = WorldState.inspectPassage(state, lv);
    const res = WorldState.usePassage(state, lv);
    if (res && res.ok) {
      if (Coach && !root.OA_EDITOR_PREVIEW) Coach.markDone("room");
      peekOtherRoom = false;
      passagePeek = null;
      roomFlipFlash = 1;
      playSfx("flip");
    } else if (res && !res.ok) {
      if (preCheck && preCheck.door) triggerPassagePeek(preCheck.door.id, 2.1);
      playSfx("block");
      recordFailureSpot(lv, state.player.x, state.player.y, "door_blocked");
    }
    syncUI();
  }

  function undoOrCancel() {
    if (overviewMode || overviewExiting || introAnim || cancelPageDrag()) return;
    response = null;
    manualPanActive = false;
    armedMountId = null;
    armedLensM = null;
    if (!cancelGesture()) {
      journalOpen = false;
      finalePlateRequest++;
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
    response = null;
    if (overviewMode || overviewExiting) exitOverview(true);
    introAnim = null;
    manualPanActive = false;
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
    finalePlateRequest++;
    peekOtherRoom = false;
    keyQHeld = false;
    passagePeek = null;
    pendingDoorInspectId = null;
    recentFailures = [];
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
    if (hintOpen) {
      menuOpen = false;
      moreOpen = false;
      if (moreMenu) moreMenu.hidden = true;
      if (btnMore) btnMore.setAttribute("aria-expanded", "false");
    }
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
    btnOverview = document.getElementById("btnOverview");
    btnPanLeft = document.getElementById("btnPanLeft");
    btnPanRight = document.getElementById("btnPanRight");
    btnRecenter = document.getElementById("btnRecenter");
    introSkipPill = document.getElementById("introSkipPill");
    overviewBar = document.getElementById("overviewBar");
    overviewBadge = document.getElementById("overviewBadge");
    btnOverviewFit = document.getElementById("btnOverviewFit");
    btnOverviewPeek = document.getElementById("btnOverviewPeek");
    btnOverviewExit = document.getElementById("btnOverviewExit");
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
    btnJournalCorner = document.getElementById("btnJournalCorner");
    journalCaption = document.getElementById("journalCaption");
    btnJournalPrev = document.getElementById("btnJournalPrev");
    journalIndex = document.getElementById("journalIndex");
    btnJournalNext = document.getElementById("btnJournalNext");
    btnJournalGo = document.getElementById("btnJournalGo");
    btnMore = document.getElementById("btnMore");
    moreMenu = document.getElementById("moreMenu");
    btnOpenGuide = document.getElementById("btnOpenGuide");
    btnResetCoach = document.getElementById("btnResetCoach");
    btnCoverGuide = document.getElementById("btnCoverGuide");
    guideModal = document.getElementById("guideModal");
    guideGrid = document.getElementById("guideGrid");
    btnGuideClose = document.getElementById("btnGuideClose");
    btnGuideResetCoach = document.getElementById("btnGuideResetCoach");
    coachPill = document.getElementById("coachPill");
    coachIcon = document.getElementById("coachIcon");
    coachTitle = document.getElementById("coachTitle");
    coachBody = document.getElementById("coachBody");
    btnCoachSkip = document.getElementById("btnCoachSkip");

    if (AudioFx && !root.OA_EDITOR_PREVIEW) {
      const unlockAudio = () => AudioFx.unlock();
      document.addEventListener("pointerdown", unlockAudio, { passive: true });
      document.addEventListener("touchend", unlockAudio, { passive: true });
      document.addEventListener("click", unlockAudio, { passive: true });
      document.addEventListener("WeixinJSBridgeReady", unlockAudio, { passive: true });
      document.addEventListener("keydown", unlockAudio, { once: true });
    }

    await loadLevelsFromSource();
    if (root.OA.Folio?.mount(levelsData.levels)) {
      folio = root.OA.Folio;
      document.getElementById("openNotebook").addEventListener("click", () => {
        finishInterruptedDrag();
        hintOpen = false;
        setMoreMenuOpen(false);
        openJournalBook(undefined, true);
      });
    }
    if (!folio && levelsData.levels.length > 1 && !root.OA_EDITOR_PREVIEW &&
        (!root.OA_INLINE_PLATES || root.OA_INLINE_PLATES.cover)) {
      const vignette = new Image();
      vignette.alt = "";
      vignette.className = "engraved-frontispiece";
      vignette.onload = () => {
        const scene = document.querySelector(".cover-scene");
        scene?.replaceChildren(vignette);
        notebookCover?.classList.add("engraved");
      };
      vignette.src = root.OA_INLINE_PLATES
        ? "data:image/webp;base64," + root.OA_INLINE_PLATES.cover
        : "assets/plates/cover.webp";
    }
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
        try { btnPeekRoom.setPointerCapture(e.pointerId); } catch (_err) {}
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
      btnPeekRoom.addEventListener("pointercancel", () => {
        if (peekPressAt < 0) {
          peekOtherRoom = false;
          syncUI();
        }
        peekPressAt = 0;
      });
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

    if (OpticalFeedback?.previewRack && !root.OA_EDITOR_PREVIEW) bindRackComparison(btnRack);
    btnRack.addEventListener("click", () => {
      const lv = currentLevel();
      operateLens(state.lens.inRack && isSingleRail(lv) ? lv.mounts[0] : null);
    });
    btnUndo.addEventListener("click", undoOrCancel);
    document.getElementById("btnReset").addEventListener("click", reset);
    if (btnOverview) btnOverview.addEventListener("click", toggleOverview);
    if (btnPanLeft) btnPanLeft.addEventListener("click", () => panCameraBy(-1));
    if (btnPanRight) btnPanRight.addEventListener("click", () => panCameraBy(1));
    if (btnRecenter) btnRecenter.addEventListener("click", recenterCameraToApprentice);
    if (introSkipPill) introSkipPill.addEventListener("click", skipIntroAnim);
    if (btnOverviewFit) {
      btnOverviewFit.addEventListener("click", () => {
        if (!overviewMode || overviewExiting) return;
        const lv = currentLevel();
        startOverviewAnim(fitOverviewCamera(lv), 0.28, () => syncOverviewHud(lv));
        syncOverviewHud(lv);
      });
    }
    if (btnOverviewPeek) {
      btnOverviewPeek.addEventListener("click", () => {
        const lv = currentLevel();
        if (!lv || !lv.backRoom || !overviewMode || overviewExiting) return;
        peekOtherRoom = !peekOtherRoom;
        paintTail = 12;
        syncUI();
      });
    }
    if (btnOverviewExit) btnOverviewExit.addEventListener("click", recenterCameraToApprentice);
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
    if (btnMore) {
      btnMore.addEventListener("click", (e) => {
        e.stopPropagation();
        if (!moreOpen) {
          hintOpen = false;
          menuOpen = false;
        }
        setMoreMenuOpen(!moreOpen);
      });
    }
    document.getElementById("btnArt")?.addEventListener("click", () => {
      penOnly = !penOnly;
      try { localStorage.setItem("oa_simple_stage", penOnly ? "1" : "0"); } catch {}
      preparePlate(currentLevel());
      setMoreMenuOpen(false);
    });
    if (btnOpenGuide) btnOpenGuide.addEventListener("click", openGuideModal);
    if (btnCoverGuide) btnCoverGuide.addEventListener("click", openGuideModal);
    if (btnGuideClose) btnGuideClose.addEventListener("click", closeGuideModal);
    if (guideModal) {
      guideModal.addEventListener("click", (e) => {
        if (e.target === guideModal) closeGuideModal();
      });
    }
    const doResetCoach = () => {
      if (!Coach) return;
      Coach.resetAll();
      lastCoachRendered = "";
      moreOpen = false;
      if (moreMenu) moreMenu.hidden = true;
      if (btnMore) btnMore.setAttribute("aria-expanded", "false");
      if (guideOpen) closeGuideModal();
      else syncUI();
    };
    if (btnResetCoach) btnResetCoach.addEventListener("click", doResetCoach);
    if (btnGuideResetCoach) btnGuideResetCoach.addEventListener("click", doResetCoach);
    if (btnCoachSkip) {
      btnCoachSkip.addEventListener("click", () => {
        if (Coach && activeCoachStep) {
          Coach.markDone(activeCoachStep);
          lastCoachRendered = "";
          syncUI();
        }
      });
    }
    document.addEventListener("click", (e) => {
      if (moreOpen && moreMenu && btnMore && !moreMenu.contains(e.target) && !btnMore.contains(e.target)) {
        setMoreMenuOpen(false);
      }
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
          const camRef = manualPanActive ? cameraTargetX : computeCameraTarget(state, currentLevel(), cameraTargetX);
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
      btnWinJournal.addEventListener("click", () => {
        if (!Plates?.available(currentLevel())) return openLastPageJournal(true);
        openJournalBook(Journal.PAGES.findIndex(page => page.key === currentLevel().key), true);
      });
    }
    if (btnWinNext) {
      btnWinNext.addEventListener("click", () => {
        if (folio && finaleWaiting && hasPendingFinale(currentLevel())) {
          finaleWaiting = false;
          syncUI();
          return;
        }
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
        finalePlateRequest++;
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
    const viewer = document.getElementById("plateViewer");
    const authorLetter = document.getElementById("authorLetter");
    const zoomArt = document.getElementById("journalPlate");
    document.getElementById("plateViews").addEventListener("click", e => {
      const {print,side} = e.target.dataset;
      if (!print && side == null) return;
      if (side != null) {
        const ink = printMode.endsWith("ink");
        printMode = side === "1" ? (ink ? "back-ink" : "back") : (ink ? "ink" : "light");
      } else if (folio && printMode.startsWith("back") && (print === "light" || print === "ink")) {
        printMode = print === "ink" ? "back-ink" : "back";
      } else if (print === "light" || print === "ink" || print === "back" || print === "back-ink") {
        printMode = print;
      } else return;
      renderBookPage(false);
    });
    const large = document.getElementById("plateLarge");
    const plateScroll = document.getElementById("plateScroll");
    const detail = document.getElementById("zoomPlateDetail");
    function setDetail(on, atX = .5, atY = .5) {
      detail.textContent = on ? "适合屏幕" : "放大细看";
      detail.setAttribute("aria-pressed", String(on));
      plateScroll.classList.toggle("detail", on);
      plateScroll.scrollLeft = atX * large.clientWidth - plateScroll.clientWidth / 2;
      plateScroll.scrollTop = atY * large.clientHeight - plateScroll.clientHeight / 2;
    }
    let swipedPrint = false;
    const printButton = document.getElementById("plateZoom");
    function openPrint() {
      if (viewer.open || !bookOpen || printButton.disabled || printButton.hidden) return;
      large.width = zoomArt.width;
      large.height = zoomArt.height;
      large.getContext("2d").drawImage(zoomArt, 0, 0);
      viewer.showModal();
      setDetail(false);
    }
    printButton.addEventListener("click", e => {
      if (!swipedPrint || !e.detail) openPrint();
    });
    detail.addEventListener("click", () => setDetail(!plateScroll.classList.contains("detail")));
    let pan = null;
    large.addEventListener("pointerdown", e => {
      if (e.pointerType !== "mouse" || e.button !== 0 || !plateScroll.classList.contains("detail")) return;
      pan = { x:e.clientX, y:e.clientY, left:plateScroll.scrollLeft, top:plateScroll.scrollTop, dragged:false };
      large.setPointerCapture(e.pointerId);
    });
    large.addEventListener("pointermove", e => {
      if (!pan || !large.hasPointerCapture(e.pointerId)) return;
      const dx = pan.x - e.clientX, dy = pan.y - e.clientY;
      if (Math.abs(dx) + Math.abs(dy) < 4 && !pan.dragged) return;
      pan.dragged = true;
      plateScroll.scrollLeft = pan.left + dx;
      plateScroll.scrollTop = pan.top + dy;
    });
    large.addEventListener("pointercancel", () => { pan = null; });
    large.addEventListener("click", e => {
      const ignore = pan?.dragged;
      pan = null;
      if (ignore) return;
      const r = large.getBoundingClientRect();
      setDetail(!plateScroll.classList.contains("detail"),(e.clientX-r.x)/r.width,(e.clientY-r.y)/r.height);
    });
    document.getElementById("savePlate").addEventListener("click", () => {
      const name = zoomArt.dataset.title + ".png";
      zoomArt.toBlob(blob => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }, "image/png");
    });
    document.getElementById("closePlate").addEventListener("click", () => viewer.close());
    viewer.addEventListener("click", e => {
      if (e.target === viewer || e.target === plateScroll) viewer.close();
    });
    viewer.addEventListener("close", () => { pan = null; large.width = large.height = 1; });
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
        swipedPrint = false;
        if (!e.isPrimary || e.button !== 0 || e.target.closest("button:not(#plateZoom)")) return;
        const print = e.target.closest("#plateZoom");
        // Touch captures the hit element implicitly. Hold on to mouse drags too.
        if (print && e.pointerType === "mouse") {
          try { e.target.setPointerCapture(e.pointerId); } catch (_err) {}
        }
        bookSwipe = { id: e.pointerId, x: e.clientX, y: e.clientY, print: !!print };
      });
      const finishBookSwipe = (e) => {
        if (!bookSwipe || e.pointerId !== bookSwipe.id) return;
        const dx = e.clientX - bookSwipe.x;
        const dy = e.clientY - bookSwipe.y;
        const touchPrint = bookSwipe.print && e.pointerType === "touch";
        swipedPrint = bookSwipe.print && Math.hypot(dx, dy) >= 10;
        bookSwipe = null;
        // Some browsers suppress the first synthetic click after a swipe.
        // Give the native click priority, then recover a stationary tap.
        if (touchPrint && !swipedPrint) {
          const ticket = printRequest;
          requestAnimationFrame(() => { if (ticket === printRequest) openPrint(); });
        }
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
        finalePlateRequest++;
        toggleMenu(true);
      });
    }
    if (btnFinaleFirst) {
      btnFinaleFirst.addEventListener("click", () => {
        journalOpen = false;
        finalePlateRequest++;
        if (levelsData.levels.length <= 1) reset();
        else selectLevel(folio ? Math.max(0, nextUnread(activeLevelIdx)) : 0);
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
    canvas.addEventListener(
      "wheel",
      (e) => {
        if (!overviewMode || overviewExiting) return;
        e.preventDefault();
        overviewAnim = null;
        const lv = currentLevel();
        const viewPt = toViewCoords(e);
        const wx = overviewCam.x + viewPt.x / overviewCam.zoom;
        const wy = overviewCam.y + viewPt.y / overviewCam.zoom;
        const factor = Math.exp(-e.deltaY * 0.0014);
        const nz = Math.max(getOverviewMinZoom(lv), Math.min(1.35, overviewCam.zoom * factor));
        overviewCam = clampOverviewCamera(wx - viewPt.x / nz, wy - viewPt.y / nz, nz, lv);
        paintTail = 12;
        syncOverviewHud(lv);
      },
      { passive: false }
    );
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("auxclick", e => {
      if (e.button === 1 && isWideLevel(currentLevel())) e.preventDefault();
    });
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", cancelGesture);
    canvas.addEventListener("lostpointercapture", finishInterruptedDrag);
    window.addEventListener("blur", () => {
      setShiftPan(false);
      finishInterruptedDrag();
      if (keyQHeld || peekPressAt < 0) {
        keyQHeld = false;
        peekOtherRoom = false;
        peekPressAt = 0;
        syncUI();
      }
    });
    // A rotation changes the client-to-canvas mapping. Finish the current
    // stroke before interpreting any pointers in the new orientation.
    window.addEventListener("resize", () => {
      if (gesture || overviewPointers.size) finishInterruptedDrag();
      bookSwipe = null;
    });
    document.addEventListener("visibilitychange", () => {
      if (AudioFx && typeof AudioFx.setMusicHidden === "function") {
        AudioFx.setMusicHidden(document.hidden);
      }
      if (document.hidden) {
        setShiftPan(false);
        finishInterruptedDrag();
        if (!unopened) savePlaytestStats();
      }
    });

    window.addEventListener("keydown", (e) => {
      if (viewer.open || authorLetter?.open || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Shift") {
        setShiftPan(true);
        return;
      }
      if (guideOpen) {
        if (e.code === "Escape") {
          e.preventDefault();
          closeGuideModal();
        }
        return;
      }
      if (moreOpen && e.code === "Escape") {
        e.preventDefault();
        setMoreMenuOpen(false);
        return;
      }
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
      if (folio && !finaleCard.hidden && e.code !== "Escape") return;
      if (introAnim) {
        e.preventDefault();
        skipIntroAnim();
        return;
      }
      if (e.code === "KeyM") {
        const lv = currentLevel();
        if (isWideLevel(lv)) {
          e.preventDefault();
          toggleOverview();
        }
        return;
      }
      if (e.code === "ArrowLeft" || e.code === "ArrowRight") {
        const lv = currentLevel();
        if (isWideLevel(lv)) {
          e.preventDefault();
          panCameraBy(e.code === "ArrowLeft" ? -1 : 1);
        }
        return;
      }
      if (e.code === "Escape") {
        if (cancelPageDrag()) {
          e.preventDefault();
          return;
        }
        if (overviewMode) {
          e.preventDefault();
          exitOverview(false);
          return;
        }
        if (journalOpen || (finaleCard && !finaleCard.hidden)) {
          journalOpen = false;
          finaleDismissed = true;
          finalePlateRequest++;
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
        if (!overviewMode && !overviewExiting) reset();
      } else if (e.code === "KeyG") {
        debugOn = !debugOn;
        syncUI();
      } else if (e.code === "KeyH") {
        hotReloadLevels().catch(console.error);
      }
    });
    window.addEventListener("keyup", (e) => {
      if (e.key === "Shift") setShiftPan(e.shiftKey);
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
      if (coverOpen || bookOpen || authorLetter?.open || document.hidden) {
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
        if (rackPreview) {
          acc -= STEP;
          continue;
        }
        if (introAnim) {
          introAnim.time += STEP;
          if (introAnim.phase === "hold" && introAnim.time >= introAnim.holdDur) {
            introAnim.phase = "pan";
            introAnim.time = 0;
          } else if (introAnim.phase === "pan" && introAnim.time >= introAnim.panDur) {
            cameraX = introAnim.to.x;
            cameraTargetX = introAnim.to.x;
            cameraPan = null;
            introAnim = null;
            syncUI();
          }
          acc -= STEP;
          continue;
        }
        if (overviewMode || overviewExiting) {
          if (overviewAnim) {
            overviewAnim.time += STEP;
            const rawT = Math.min(1, overviewAnim.time / Math.max(0.001, overviewAnim.duration));
            const ease = rawT * rawT * (3 - 2 * rawT);
            overviewCam = {
              x: overviewAnim.fromX + (overviewAnim.toX - overviewAnim.fromX) * ease,
              y: overviewAnim.fromY + (overviewAnim.toY - overviewAnim.fromY) * ease,
              zoom: overviewAnim.fromZoom + (overviewAnim.toZoom - overviewAnim.fromZoom) * ease
            };
            if (rawT >= 1) {
              const done = overviewAnim.onDone;
              overviewAnim = null;
              if (typeof done === "function") done();
            }
          }
          acc -= STEP;
          continue;
        }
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
        if (response) {
          response.age += STEP;
          if (response.age >= response.duration || state.won || roomFlipFlash > 0) {
            response = null;
            paintTail = Math.max(paintTail, 1);
          }
        }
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
          // Show where the real step caught a rider after a swap in midair.
          const previous = state.history[state.history.length - 1];
          if (!root.OA_EDITOR_PREVIEW && state.lens.inRack && previous?.player.support?.carriedByLive) {
            const contact = OpticalFeedback?.footContact(state);
            if (contact) response = {joins:[contact], age:0, duration:.78};
          }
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
          if (pCheck.status === "ready") {
            const pRes = WorldState.usePassage(state, curLv, arrivedId);
            if (pRes && pRes.ok) {
              if (Coach && !root.OA_EDITOR_PREVIEW) Coach.markDone("room");
              peekOtherRoom = false;
              passagePeek = null;
              roomFlipFlash = 1;
              playSfx("flip");
              syncUI();
            }
          } else if (pCheck.status === "at_door_blocked") {
            triggerPassagePeek(arrivedId, 1.85);
          }
        }
        if (wasWalking !== state.player.walking || wasFalling !== state.player.falling || state.won !== wasWon) {
          syncUI();
        }
        acc -= STEP;
      }

      const curLv = currentLevel();
      const armPreview = previewPlacement(curLv);
      // Keep simulation time and input live, but let still paper stay still.
      // The short tail finishes the apprentice's step and clears expired cues.
      const moving = state.player.walking || state.player.falling || state.lens.dragging ||
          (!state.won && !peekOtherRoom && !rackPreview && Renderer.poseSettling(state)) ||
          state.player.landedTimer > 0 || state.feedback.clickRipple || state.feedback.dropCue ||
          (response && !reduceMotion?.matches) || state.feedback.repeatCue || state.feedback.snapPulse ||
          roomFlipFlash > 0 || (passagePeek && passagePeek.timer > 0) ||
          cameraX !== cameraTargetX || armPreview !== lastPreview;
      // A paused walk under the overview, a static coaching card or a still
      // locator should never force full-rate repaints on high-refresh screens.
      if (debugOn || overviewAnim || introAnim || (!overviewMode && moving)) paintTail = 12;
      lastPreview = armPreview;
      const inArt = !penOnly && Plates?.available(curLv);
      const sinceClear = state.won ? now - revealedAt : 0;
      const printMs = Optics.getWorldWidth(curLv) > Optics.LOGIC_W ? 6550 : 5800;
      const printEnd = PRINT_HOLD_MS + printMs;
      if (finaleWaiting && (reduceMotion?.matches || sinceClear >= printEnd + PRINT_REST_MS)) {
        finaleWaiting = false;
        syncUI();
      }
      // Let motes and spindles move at a quiet pace. Direct manipulation retains
      // the normal input cadence. Reduced motion needs no idle animation.
      const idleArt = inArt && (state.won || !state.lens.inRack);
      if ((activeCoachStep || overviewMode || idleArt) && !reduceMotion?.matches && !menuOpen && !guideOpen &&
          now - lastArtTick >= (state.won && sinceClear <= printEnd + 48 ? 30 : 47)) {
        paintTail = Math.max(paintTail, 1);
      }
      if (paintTail <= 0) {
        requestAnimationFrame(frame);
        return;
      }
      paintTail--;
      const activeHintSpot = hintSpotOn && currentHintSpot ? currentHintSpot : null;
      let renderCamX = cameraX;
      let renderCamY = 0;
      let renderZoom = 1;
      if (introAnim) {
        if (introAnim.phase === "hold") {
          renderCamX = introAnim.from.x;
          renderCamY = introAnim.from.y;
          renderZoom = introAnim.from.zoom;
        } else {
          const rawT = Math.min(1, introAnim.time / Math.max(0.001, introAnim.panDur));
          const ease = rawT * rawT * (3 - 2 * rawT);
          renderCamX = introAnim.from.x + (introAnim.to.x - introAnim.from.x) * ease;
          renderCamY = introAnim.from.y + (introAnim.to.y - introAnim.from.y) * ease;
          renderZoom = introAnim.from.zoom + (introAnim.to.zoom - introAnim.from.zoom) * ease;
        }
      } else if (overviewMode || overviewExiting) {
        renderCamX = overviewCam.x;
        renderCamY = overviewCam.y;
        renderZoom = overviewCam.zoom;
      } else if (rackPreview) {
        // A reader may have panned to the far end. Show an off-screen
        // comparison without moving their actual camera or changing follow.
        const {origin, lens} = rackPreview;
        const w = Optics.LOGIC_W;
        if ((origin.x < cameraX || origin.x > cameraX+w) &&
            (lens.x+lens.r < cameraX || lens.x-lens.r > cameraX+w)) {
          renderCamX = Math.max(0, Math.min(Optics.getWorldWidth(curLv)-w, lens.x-w/2));
        }
      }
      lastArtTick = now;
      const finish = inArt && state.won && !root.OA_EDITOR_PREVIEW;
      const reveal = finish ? reduceMotion?.matches ? 1 : Math.min(1, Math.max(0, (sinceClear - PRINT_HOLD_MS) / printMs)) : 0;
      if (finish) {
        const u = Plates.smooth((reveal - .115) / .815);
        const w = Optics.getWorldWidth(curLv);
        const shortPage = w <= Optics.LOGIC_W;
        // Reserve a footer for touch controls on short landscape displays.
        // In portrait the actions flow below the page.
        const compact = window.innerWidth > window.innerHeight && window.innerHeight <= 600;
        const footer = compact ? Math.max(.13, 62/Math.max(canvas.clientHeight,210)) : .13;
        const fit = Math.min(1 - .07 - footer, Optics.LOGIC_W / w);
        const topShare = Math.min(.5, (1 - fit - footer) / (1 - fit));
        renderZoom += (fit - renderZoom)*u;
        renderCamX = shortPage ? (w - Optics.LOGIC_W/renderZoom)*.5 : renderCamX*(1-u);
        renderCamY = (1 - 1/renderZoom)*Optics.LOGIC_H*topShare;
      }
      Renderer.render(ctx, rackPreview?.sheet || state, curLv, {
        wire: !inArt,
        artTime: reduceMotion?.matches ? 0 : now / 1000,
        reducedMotion: !!reduceMotion?.matches,
        response: !rackPreview && !peekOtherRoom && !armPreview && !state.won ? response : null,
        rackPreview,
        reveal,
        debug: debugOn,
        pointer,
        blind: true,
        cameraX: renderCamX,
        cameraY: renderCamY,
        cameraZoom: renderZoom,
        overview: !!(overviewMode && !overviewExiting),
        introOverview: !!introAnim,
        overviewPulse: reduceMotion?.matches ? 0 : now * 0.001,
        cameraPanning: !!(cameraPan || Math.abs(cameraX - cameraTargetX) > 2),
        armed: !!(armedMountId && state.lens.inRack),
        armPreview,
        hintSpot: rackPreview ? null : activeHintSpot,
        roomFlipFlash,
        peekOtherRoom,
        passagePeek,
        playtestStat: debugOn && !root.OA_EDITOR_PREVIEW ? getLevelStat(curLv) : null,
        editorPreview: !!root.OA_EDITOR_PREVIEW
      });
      if (folio && gesture?.touch) {
        if (gesture.dragging) folio.showDetail(canvas, state.lens, cameraX, state.player);
        else if (!armPreview?.holding) folio.hideDetail();
        else if (gesture.moved || now - gesture.startedAt >= 150) {
          folio.showDetail(canvas, { ...armPreview, r:state.lens.r }, cameraX, state.player);
        } else paintTail = Math.max(paintTail, 1); // No flash on a quick tap.
      }
      if (!rackPreview && Coach && activeCoachStep && !overviewMode && !overviewExiting && !introAnim && !reduceMotion?.matches && !root.OA_EDITOR_PREVIEW) {
        Coach.drawWorldCue(ctx, activeCoachStep, state, curLv, cameraX, now * 0.001);
      } else if (!rackPreview && Coach && activeCoachStep && !overviewMode && !overviewExiting && !introAnim && !root.OA_EDITOR_PREVIEW) {
        Coach.drawWorldCue(ctx, activeCoachStep, state, curLv, cameraX, 0);
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  root.OA_APP_READY = true;
  window.addEventListener("DOMContentLoaded", () => {
    const opening = document.getElementById("openingPage");
    init().then(() => opening?.remove()).catch((err) => {
      console.error(err);
      if (opening) {
        opening.classList.add("failed");
        document.getElementById("openingStatus").textContent = "手札没能打开，请检查网络后重试。";
      } else if (statusPill) {
        statusPill.textContent = "加载关卡失败：" + err.message;
        statusPill.hidden = false;
      }
    });
  });
})(typeof globalThis !== "undefined" ? globalThis : this);
