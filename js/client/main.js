// Client Input, Level Hot-Reload (H), Two-Step Rack/Socket & Fixed 60Hz Loop
(function (root) {
  "use strict";

  const Optics = root.OA.Optics;
  const WorldState = root.OA.WorldState;
  const Renderer = root.OA.Renderer;

  let levelsData = null;
  let activeLevelIdx = 0;
  let state = null;
  let debugOn = false;

  const pointer = { x: 640, y: 360, down: false };
  let gesture = null;
  let blind = false;
  let winReported = false;
  let roomPanel, roomName, btnRoom;

  let canvas, ctx, statusPill, noteText, rackSlot, rackStateText, rackHint, rackSockets, btnRack, btnUndo, btnDebug;

  async function loadLevelsFromSource() {
    if (root.OA_INLINE_LEVELS) {
      levelsData = root.OA_INLINE_LEVELS;
      return;
    }
    const resp = await fetch("data/levels.json?t=" + Date.now());
    if (!resp.ok) throw new Error("Failed to load data/levels.json: " + resp.status);
    levelsData = await resp.json();
  }

  function currentLevel() {
    return levelsData.levels[activeLevelIdx];
  }

  function buildLevelTabs() {
    const tabs = document.getElementById("levelTabs");
    tabs.replaceChildren();
    levelsData.levels.forEach((lv, index) => {
      const btn = document.createElement("button");
      btn.className = "tab-btn";
      btn.dataset.id = lv.id;
      const title = String(lv.title || lv.id);
      btn.textContent = title;
      btn.addEventListener("click", () => selectLevel(index));
      tabs.appendChild(btn);
    });
  }

  function buildLevelSockets(lv) {
    rackSockets.innerHTML = "";
    for (const m of lv.mounts) {
      const btn = document.createElement("button");
      btn.className = "socket-btn";
      btn.dataset.mountId = m.id;
      btn.addEventListener("click", () => {
        cancelGesture();
        const curLv = currentLevel();
        if (state.lens.inRack) {
          WorldState.mountLens(state, curLv, m.id);
        } else {
          state.feedback.conflict = {
            reason: "请严格按两步换架：先点【回架收镜】，再点击目标插座装入"
          };
        }
        syncUI();
      });
      rackSockets.appendChild(btn);
    }
  }

  function selectLevel(idx) {
    cancelGesture();
    activeLevelIdx = Math.max(0, Math.min(levelsData.levels.length - 1, idx));
    state = WorldState.createLevelState(currentLevel());
    winReported = false;

    document.querySelectorAll(".tab-btn").forEach((b, i) => {
      b.classList.toggle("active", i === activeLevelIdx);
    });
    buildLevelSockets(currentLevel());
    syncUI();
  }

  function syncUI() {
    const lv = currentLevel();
    noteText.textContent = state.won ? lv.noteClear || "已抵达终点。" : blind ? "让学徒抵达终点门。" : lv.noteIntro || "";
    if (root.OA_EDITOR_PREVIEW && state.won && !winReported) {
      root.parent.postMessage({ type: "oa-win", levelId: lv.id }, "*");
      winReported = true;
    }
    if (!state.won) winReported = false;
    roomPanel.hidden = !lv.backRoom;
    if (lv.backRoom) {
      roomName.textContent = state.room ? "当前 · 后景" : "当前 · 前景";
      btnRoom.textContent = state.room ? "去前景 (E)" : "去后景 (E)";
      btnRoom.disabled = !WorldState.findPassage(state, lv);
    }
    document.getElementById("rackLensIcon").textContent = state.lens.m.toFixed(1) + "×";
    document.getElementById("btnBlind").setAttribute("aria-pressed", String(blind));

    // Rack slot & button state
    btnRack.disabled = state.lens.inRack || state.won;
    btnRack.textContent = state.lens.inRack ? "镜已在架" : "回架收镜";
    btnRack.classList.toggle("rack-holding", state.lens.inRack);

    rackSlot.classList.toggle("occupied", state.lens.inRack);
    rackStateText.textContent = state.lens.inRack ? `待取 (${state.lens.m.toFixed(1)}×)` : "使用中";
    rackHint.textContent = state.lens.inRack
      ? "两步式换架：请点击下方或画布中的【目标插座】装入透镜"
      : WorldState.getMountById(lv, state.lens.mountId)?.kind === "free"
      ? "自由手持：拖镜框/镜柄移动，松手自动吸附接缝"
      : "铜轨约束：拖镜沿导轨滑动；如需换轨请先点【回架收镜】";

    // Update existing socket buttons without destroying DOM nodes
    const btns = rackSockets.querySelectorAll(".socket-btn");
    lv.mounts.forEach((m, i) => {
      const btn = btns[i];
      if (!btn) return;
      const isHere = !state.lens.inRack && state.lens.mountId === m.id;
      btn.className = "socket-btn" + (isHere ? " mounted" : "");
      btn.textContent = isHere ? `● ${m.label || m.id}（当前）` : `○ 装入：${m.label || m.id}`;
      btn.disabled = isHere || state.won;
    });

    btnUndo.disabled = state.history.length === 0 && !state.lens.dragging;
    btnDebug.disabled = blind;
    btnDebug.textContent = debugOn ? "调试层: 开 (G)" : "调试层: 关 (G)";
    btnDebug.classList.toggle("active-on", debugOn);

    // Status pill
    if (state.feedback.conflict) {
      statusPill.textContent = blind ? "操作受阻，请检查脚下和上方空间" : state.feedback.conflict.reason;
      statusPill.classList.add("warn");
    } else if (state.feedback.blockedMarker) {
      statusPill.textContent = blind ? "前方暂时无法通行" : state.feedback.blockedMarker.reason;
      statusPill.classList.add("warn");
    } else if (state.won) {
      statusPill.textContent = `已抵达终点！${lv.noteClear || ""}`;
      statusPill.classList.remove("warn");
    } else if (blind) {
      statusPill.textContent = "点路面行走 · 拖镜框或镜柄移镜";
      statusPill.classList.remove("warn");
    } else if (state.player.passiveInsideLive) {
      statusPill.textContent = "透镜正覆盖学徒（未绑定）：点脚下可原地登台，或直接点路面行走";
      statusPill.classList.remove("warn");
    } else if (state.player.anchor) {
      statusPill.textContent = "已登台绑定（脚下亮铜线）：拖动透镜可载人移动";
      statusPill.classList.remove("warn");
    } else {
      statusPill.textContent = "点地自动寻路；拖镜框/镜柄移动透镜（松手自动吸附亮金星接缝）";
      statusPill.classList.remove("warn");
    }
  }

  function toLogicCoords(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * Optics.LOGIC_W,
      y: ((e.clientY - rect.top) / rect.height) * Optics.LOGIC_H
    };
  }

  function isPointerOnLensGrabZone(px, py) {
    if (!Optics.isLiveActive(state.lens)) return false;
    const L = state.lens;
    const dist = Math.hypot(px - L.x, py - L.y);
    // Grab handle knob
    const ang = Math.PI * 0.25;
    const kx = L.x + Math.cos(ang) * (L.r + 36);
    const ky = L.y + Math.sin(ang) * (L.r + 36);
    if (Math.hypot(px - kx, py - ky) <= 22) return true;

    // Rim ring band (+-18px around R so clicking inside on walkable surfaces STILL walks!)
    if (Math.abs(dist - L.r) <= 18) return true;

    // For rail-mounted lenses, grabbing anywhere near the center (outside player feet) also slides comfortably
    const mnt = WorldState.getMountById(currentLevel(), L.mountId);
    if (mnt && mnt.kind === "rail" && dist <= L.r) {
      const onPlayer =
        Math.abs(px - state.player.x) <= 22 && py >= state.player.y - 52 && py <= state.player.y + 12;
      if (!onPlayer) {
        // Check if user clicked right on a walkable surface inside lens; if not, grab lens!
        const g = state.navGraph;
        const clickedRoad = g.nodes.some(
          (n) => px >= n.sx1 - 10 && px <= n.sx2 + 10 && Math.abs(py - n.y) <= 22
        );
        if (!clickedRoad) return true;
      }
    }
    return false;
  }

  function findSocketAtPointer(px, py) {
    const lv = currentLevel();
    for (const m of lv.mounts) {
      if (m.kind !== "rail") continue;
      const sx = m.socketX !== undefined ? m.socketX : m.x1;
      const sy = m.socketY !== undefined ? m.socketY : m.y1;
      if (Math.hypot(px - sx, py - sy) <= 20) return m;
    }
    return null;
  }

  // One captured pointer owns the whole gesture. A tap on a rim crossing
  // a road must still reach the road, even when it is close to the player.
  function onPointerDown(e) {
    if (gesture || !e.isPrimary || e.button !== 0 || state.won) return;
    const pt = toLogicCoords(e);
    Object.assign(pointer, pt, { down: true });
    const socket = findSocketAtPointer(pt.x, pt.y);
    const mount = socket && (state.lens.inRack || state.lens.mountId !== socket.id);
    gesture = {
      id: e.pointerId, start: pt, sx: e.clientX, sy: e.clientY,
      lensX: state.lens.x, lensY: state.lens.y,
      socket: mount ? socket : null,
      grab: !mount && isPointerOnLensGrabZone(pt.x, pt.y),
      threshold: e.pointerType === "touch" ? 5 : 3,
      moved: false, dragging: false
    };
    canvas.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e) {
    const g = gesture;
    if (g && g.id !== e.pointerId) return;
    const pt = toLogicCoords(e);
    Object.assign(pointer, pt);
    if (!g) return;
    if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < g.threshold) return;
    g.moved = true;
    if (!g.grab) return;
    const lv = currentLevel();
    if (!g.dragging) {
      if (!WorldState.beginLensDrag(state, lv).ok) return;
      g.dragging = true;
    }
    // Apply the grab offset before projecting the lens center onto the rail.
    WorldState.updateLensDrag(state, lv, g.lensX + pt.x - g.start.x, g.lensY + pt.y - g.start.y);
    syncUI();
  }

  function releasePointer() {
    const g = gesture;
    gesture = null;
    pointer.down = false;
    if (g && canvas.hasPointerCapture(g.id)) canvas.releasePointerCapture(g.id);
  }

  function cancelGesture(e) {
    if (!gesture || (e && e.pointerId !== undefined && e.pointerId !== gesture.id)) return false;
    if (gesture.dragging) WorldState.cancelLensDrag(state, currentLevel());
    releasePointer();
    syncUI();
    return true;
  }

  function onPointerUp(e) {
    const g = gesture;
    if (!g || g.id !== e.pointerId) return;
    const end = toLogicCoords(e);
    if (end.x !== pointer.x || end.y !== pointer.y) onPointerMove(e);
    releasePointer();
    const lv = currentLevel();
    if (g.dragging) {
      WorldState.endLensDrag(state, lv);
    } else if (!g.moved) {
      const { x, y } = g.start;
      // A short tap targets the fixed doorway. Keep the floor itself free
      // for boarding a lens, and preserve dragging even when the rim overlaps.
      const door = lv.backRoom && lv.passages?.find(d =>
        Math.abs(x - d.x) <= 23 && y >= d.y - 62 && y < d.y - 8
      );
      if (door && !(g.socket && state.lens.inRack)) {
        if (WorldState.findPassage(state, lv, door.id)) WorldState.usePassage(state, lv, door.id);
        else WorldState.clickSurface(state, lv, door.x, door.y);
      } else if (g.socket) {
        if (state.lens.inRack) WorldState.mountLens(state, lv, g.socket.id);
        else state.feedback.conflict = { reason: "请先收镜回架，再点击目标插座" };
      } else if (!g.grab || state.navGraph.nodes.some(n =>
        x >= n.sx1 - 8 && x <= n.sx2 + 8 && Math.abs(y - n.y) <= 22
      ) || (Math.abs(x - state.player.x) <= 18 && Math.abs(y - state.player.y) <= 48)) {
        WorldState.clickSurface(state, lv, x, y);
      }
    }
    syncUI();
  }

  function changeRoom() {
    if (gesture || btnRoom.disabled) return;
    WorldState.usePassage(state, currentLevel());
    syncUI();
  }

  function undoOrCancel() {
    if (!cancelGesture()) WorldState.undo(state, currentLevel());
    syncUI();
  }

  function reset() {
    cancelGesture();
    WorldState.restart(state, currentLevel());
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
    canvas = document.getElementById("stageCanvas");
    ctx = canvas.getContext("2d");
    statusPill = document.getElementById("statusPill");
    noteText = document.getElementById("noteText");
    rackSlot = document.getElementById("rackSlot");
    rackStateText = document.getElementById("rackStateText");
    rackHint = document.getElementById("rackHint");
    rackSockets = document.getElementById("rackSockets");
    btnRack = document.getElementById("btnRack");
    btnUndo = document.getElementById("btnUndo");
    btnDebug = document.getElementById("btnDebug");

    await loadLevelsFromSource();

    roomPanel = document.getElementById("roomPanel");
    roomName = document.getElementById("roomName");
    btnRoom = document.getElementById("btnRoom");
    btnRoom.addEventListener("click", changeRoom);
    buildLevelTabs();

    btnRack.addEventListener("click", () => {
      cancelGesture();
      WorldState.rackLens(state, currentLevel());
      syncUI();
    });
    btnUndo.addEventListener("click", undoOrCancel);
    document.getElementById("btnReset").addEventListener("click", reset);
    document.getElementById("btnBlind").addEventListener("click", () => {
      blind = !blind;
      if (blind) debugOn = false;
      syncUI();
    });
    btnDebug.addEventListener("click", () => {
      debugOn = !debugOn;
      syncUI();
    });

    // The canvas handles taps via pointerup. Suppress synthetic touch clicks and flings here only.
    canvas.addEventListener("touchstart", e => e.preventDefault(), { passive: false });
    canvas.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", cancelGesture);
    canvas.addEventListener("lostpointercapture", cancelGesture);
    window.addEventListener("blur", cancelGesture);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) cancelGesture();
    });

    window.addEventListener("keydown", (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === "Escape") {
        cancelGesture();
      } else if (e.code === "KeyE") {
        changeRoom();
      } else if (e.code === "KeyZ") {
        undoOrCancel();
      } else if (e.code === "KeyR") {
        reset();
      } else if (e.code === "KeyG" && !blind) {
        debugOn = !debugOn;
        syncUI();
      } else if (e.code === "KeyH") {
        hotReloadLevels().catch(console.error);
      }
    });

    selectLevel(0);

    // Fixed 60Hz accumulator loop
    let last = performance.now();
    let acc = 0;
    const STEP = 1 / 60;

    function frame(now) {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      acc += dt;
      while (acc >= STEP) {
        const wasWalking = state.player.walking;
        const wasWon = state.won;
        WorldState.step(state, currentLevel(), STEP);
        if ((wasWalking && !state.player.walking) || state.won !== wasWon) {
          syncUI();
        }
        acc -= STEP;
      }

      Renderer.render(ctx, state, currentLevel(), { debug: debugOn, pointer, blind });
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
        statusPill.classList.add("warn");
      }
    });
  });
})(typeof globalThis !== "undefined" ? globalThis : this);
