// Progressive Mechanic Onboarding & Minimalist Controls Guide (Independent from Puzzle Hints)
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.OA = root.OA || {};
    root.OA.Coach = factory(root);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  const STORAGE_KEY = "oa-coach-v1";
  const SCHEMA_VERSION = 1;

  const STEPS = {
    walk: {
      id: "walk",
      title: "点地面走动",
      body: "点击可达路面，学徒会自动走过去。",
      skipLabel: "知道了"
    },
    drag: {
      id: "drag",
      title: "拖动镜子",
      body: "按住镜框、镜柄或镜内空白处拖动。",
      skipLabel: "知道了"
    },
    platform: {
      id: "platform",
      title: "石板会跟着动",
      body: "站在带刻痕的石板上移镜，人会跟着走。",
      skipLabel: "知道了"
    },
    stow: {
      id: "stow",
      title: "轻点镜柄收镜",
      body: "点一下镜柄圆圈，或按右侧「回架」。",
      skipLabel: "知道了"
    },
    concave: {
      id: "concave",
      title: "凹镜缩小",
      body: "凹镜会把镜里的东西缩成一半。",
      skipLabel: "知道了"
    },
    switchLens: {
      id: "switchLens",
      title: "切换透镜",
      body: "点凹凸镜按钮切换，一次只能放一面。",
      skipLabel: "知道了"
    },
    room: {
      id: "room",
      title: "前后景切换",
      body: "走到层门前点门，或点「看后景」对照。",
      skipLabel: "知道了"
    }
  };

  let memoryDone = {};
  let loaded = false;

  function loadDone() {
    if (loaded) return memoryDone;
    loaded = true;
    try {
      const raw = root.localStorage && root.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && parsed.done && typeof parsed.done === "object") {
          memoryDone = { ...parsed.done };
        }
      }
    } catch (_e) {
      // Fall back to in-memory tracking if storage is unavailable.
    }
    return memoryDone;
  }

  function saveDone() {
    try {
      if (root.localStorage) {
        root.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ version: SCHEMA_VERSION, done: memoryDone })
        );
      }
    } catch (_e) {
      // Never block gameplay on storage write failures.
    }
  }

  function isDone(stepId) {
    return !!loadDone()[stepId];
  }

  function markDone(stepId) {
    if (!stepId || !STEPS[stepId]) return false;
    const d = loadDone();
    if (d[stepId]) return false;
    d[stepId] = true;
    saveDone();
    return true;
  }

  function resetAll() {
    memoryDone = {};
    loaded = true;
    saveDone();
  }

  function getStepMeta(stepId) {
    return STEPS[stepId] || null;
  }

  function getLensOptions(lv) {
    if (!lv) return [2];
    if (Array.isArray(lv.lensOptions) && lv.lensOptions.length > 0) return lv.lensOptions;
    const m = lv.initialLens && typeof lv.initialLens.m === "number" ? lv.initialLens.m : 2;
    return [m];
  }

  function hasPlatform(lv) {
    const solids = (lv && lv.solids) || [];
    if (solids.some((s) => s.terrain === "platform")) return true;
    const backSolids = (lv && lv.backRoom && lv.backRoom.solids) || [];
    return backSolids.some((s) => s.terrain === "platform");
  }

  function isStandingOnPlatform(state) {
    const sup = state && state.player && state.player.support;
    return !!(sup && (sup.terrain === "platform" || sup.carriedByLive));
  }

  /**
   * Returns at most ONE progressive onboarding step ID appropriate right now,
   * or null when no onboarding cue should be shown.
   * Never exposes puzzle solutions or target coordinates.
   */
  function pickActiveStep(state, lv, opts) {
    if (!state || !lv) return null;
    if (opts && (opts.disabled || opts.hidden || opts.armed)) return null;
    if (state.won || state.player.walking || state.player.falling) return null;

    const done = loadDone();
    const lens = state.lens || { inRack: true, m: 2 };
    const isDual = getLensOptions(lv).length > 1;
    const canRack = !(lv.capabilities && lv.capabilities.rack === false);
    const hasFree = Array.isArray(lv.mounts) && lv.mounts.some((m) => m.kind === "free");
    const hasMultiMount = Array.isArray(lv.mounts) && lv.mounts.length > 1;
    const hasPlat = hasPlatform(lv);

    // 1. New chapter-specific mechanics take immediate context priority when encountered.
    if (lv.backRoom && !done.room) return "room";
    if (isDual && !done.switchLens) return "switchLens";
    if (!lens.inRack && lens.m < 1 && !done.concave) return "concave";
    if (hasPlat && isStandingOnPlatform(state) && !done.platform) return "platform";

    // 2. Foundational 1-1 controls in sequence (walk -> drag).
    if (!done.walk) return "walk";
    if (!done.drag && !lens.inRack) return "drag";

    // Teach the moving support before asking the player to take it away.
    if (hasPlat && !done.platform && done.walk && done.drag) {
      return "platform";
    }

    // A single rail needs no stow lesson. Never suggest removing the floor
    // under a rider, or interrupt the opening of a new page with a rack cue.
    if (!done.stow && !lens.inRack && canRack && (hasMultiMount || hasFree) &&
        !isStandingOnPlatform(state) && state.history?.length) return "stow";

    return null;
  }

  function getUiTarget(stepId) {
    if (stepId === "stow") return "rack";
    if (stepId === "switchLens") return "lensOptions";
    if (stepId === "room") return "roomPanel";
    return null;
  }

  function getGestureSvg(stepId) {
    if (stepId === "walk") {
      return (
        '<svg viewBox="0 0 44 32" width="44" height="32" aria-hidden="true">' +
        '<path d="M4 25H40" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' +
        '<g class="coach-anim-walk">' +
        '<circle cx="13" cy="11" r="2.6" fill="#fffdf6" stroke="currentColor" stroke-width="1.4"/>' +
        '<rect x="10.2" y="14" width="5.6" height="6.8" fill="#fffdf6" stroke="currentColor" stroke-width="1.4"/>' +
        '<path d="M11.6 20.8L10.4 25M14.4 20.8L15.6 25" stroke="currentColor" stroke-width="1.4"/>' +
        '</g>' +
        '<circle class="coach-anim-tap" cx="31" cy="25" r="4.5" fill="none" stroke="var(--accent)" stroke-width="1.5"/>' +
        '</svg>'
      );
    }
    if (stepId === "drag") {
      return (
        '<svg viewBox="0 0 44 32" width="44" height="32" aria-hidden="true">' +
        '<g class="coach-anim-slide">' +
        '<circle cx="20" cy="15" r="9.5" fill="rgba(251,243,223,0.7)" stroke="currentColor" stroke-width="1.6"/>' +
        '<path d="M26.8 21.8L31.5 26.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
        '</g>' +
        '<path d="M7 15H11M7 15L9.5 12.5M7 15L9.5 17.5M37 15H33M37 15L34.5 12.5M37 15L34.5 17.5" stroke="var(--accent)" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>' +
        '</svg>'
      );
    }
    if (stepId === "platform") {
      return (
        '<svg viewBox="0 0 44 32" width="44" height="32" aria-hidden="true">' +
        '<g class="coach-anim-glide">' +
        '<rect x="10" y="19" width="24" height="7" fill="#fffdf6" stroke="currentColor" stroke-width="1.5"/>' +
        '<path d="M13 19.5V25.5M31 19.5V25.5M22 22V25.5M19 23.5V25.5M25 23.5V25.5" stroke="currentColor" stroke-width="1.1"/>' +
        '<circle cx="22" cy="8.2" r="2.5" fill="#fffdf6" stroke="currentColor" stroke-width="1.4"/>' +
        '<rect x="19.3" y="11" width="5.4" height="5" fill="#fffdf6" stroke="currentColor" stroke-width="1.35"/>' +
        '<path d="M20.6 16L19.6 19M23.4 16L24.4 19" stroke="currentColor" stroke-width="1.35"/>' +
        '</g>' +
        '</svg>'
      );
    }
    if (stepId === "stow") {
      return (
        '<svg viewBox="0 0 44 32" width="44" height="32" aria-hidden="true">' +
        '<circle cx="17" cy="14" r="9.5" fill="rgba(251,243,223,0.6)" stroke="currentColor" stroke-width="1.5"/>' +
        '<path d="M24 20.8L29.5 26" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>' +
        '<circle cx="31.5" cy="27.2" r="3" fill="#fffdf6" stroke="currentColor" stroke-width="1.5"/>' +
        '<circle class="coach-anim-tap" cx="31.5" cy="27.2" r="6" fill="none" stroke="var(--accent)" stroke-width="1.4"/>' +
        '</svg>'
      );
    }
    if (stepId === "concave") {
      return (
        '<svg viewBox="0 0 44 32" width="44" height="32" aria-hidden="true">' +
        '<circle cx="22" cy="16" r="11" fill="rgba(218,236,252,0.55)" stroke="currentColor" stroke-width="1.5"/>' +
        '<circle class="coach-anim-shrink" cx="22" cy="16" r="8" fill="none" stroke="#214e78" stroke-width="1.2" stroke-dasharray="2.5 2"/>' +
        '<path d="M17 16H27" stroke="#214e78" stroke-width="1.4" stroke-linecap="round"/>' +
        '</svg>'
      );
    }
    if (stepId === "switchLens") {
      return (
        '<svg viewBox="0 0 44 32" width="44" height="32" aria-hidden="true">' +
        '<g class="coach-anim-swap-a">' +
        '<path d="M12 7Q18 16 12 25Q6 16 12 7Z" fill="rgba(22,32,42,0.12)" stroke="currentColor" stroke-width="1.5"/>' +
        '</g>' +
        '<path d="M19 13H25M23 11L25 13L23 15M25 19H19M21 17L19 19L21 21" stroke="var(--accent)" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<g class="coach-anim-swap-b">' +
        '<path d="M27 7H37Q33 16 37 25H27Q31 16 27 7Z" fill="rgba(69,132,190,0.2)" stroke="#214e78" stroke-width="1.5"/>' +
        '</g>' +
        '</svg>'
      );
    }
    if (stepId === "room") {
      return (
        '<svg viewBox="0 0 44 32" width="44" height="32" aria-hidden="true">' +
        '<g class="coach-anim-page">' +
        '<rect x="16" y="5" width="16" height="20" rx="1.5" fill="#eef5fc" stroke="#214e78" stroke-width="1.25" stroke-dasharray="2.5 2"/>' +
        '</g>' +
        '<rect x="11" y="8" width="16" height="20" rx="1.5" fill="#fff" stroke="currentColor" stroke-width="1.5"/>' +
        '<path d="M16 19.5L19 16.5L22 19.5" fill="none" stroke="#214e78" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>' +
        '</svg>'
      );
    }
    return "";
  }

  /**
   * Restrained world-space gesture cue rendered directly on the canvas so visual pointers
   * align 1:1 with the real apprentice, ground, platform, lens handle, and doorway.
   */
  function drawWorldCue(ctx, stepId, state, lv, camX, timeSec) {
    if (!ctx || !stepId || !state || !lv) return;
    if (state.won || state.player.falling) return;

    const pulse = 0.5 + 0.5 * Math.sin(timeSec * 3.8);
    const wave = (timeSec * 0.85) % 1;
    const isBlue = !!(lv.lensOptions && lv.lensOptions.length > 1) || !!lv.backRoom;
    const accent = isBlue ? "#214e78" : "#a66d26";
    const accentRgb = isBlue ? "33,78,120" : "166,109,38";

    ctx.save();
    ctx.translate(-(camX || 0), 0);

    if (stepId === "walk") {
      // Gentle expanding tap ripple on reachable ground just ahead of the apprentice
      const px = state.player.x;
      const py = state.player.y;
      const nodes = (state.navGraph && state.navGraph.nodes) || [];
      let tx = px + 84;
      let ty = py;
      for (const n of nodes) {
        if (Math.abs(n.y - py) <= 6 && px >= n.sx1 - 2 && px <= n.sx2 + 2) {
          if (n.sx2 - px >= 60) tx = Math.min(n.sx2 - 18, px + 96);
          else if (px - n.sx1 >= 60) tx = Math.max(n.sx1 + 18, px - 96);
          ty = n.y;
          break;
        }
      }
      ctx.strokeStyle = `rgba(${accentRgb},${(1 - wave) * 0.72})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(tx, ty - 1, 5 + wave * 18, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = `rgba(${accentRgb},${0.35 + pulse * 0.35})`;
      ctx.beginPath();
      ctx.arc(tx, ty - 1, 4.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (stepId === "drag" && state.lens && !state.lens.inRack) {
      const L = state.lens;
      const mnt = (lv.mounts || []).find((m) => m.id === L.mountId);
      const isVerticalRail = mnt && mnt.kind === "rail" && Math.abs((mnt.x2 ?? 0) - (mnt.x1 ?? 0)) < Math.abs((mnt.y2 ?? 0) - (mnt.y1 ?? 0));
      const slide = Math.sin(timeSec * 2.7) * 14;

      // Subtle glowing halo outside the lens rim
      ctx.strokeStyle = `rgba(${accentRgb},${0.26 + pulse * 0.28})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(L.x, L.y, L.r + 5, 0, Math.PI * 2);
      ctx.stroke();

      // Tiny bidirectional drag chevrons on the rim
      ctx.strokeStyle = `rgba(${accentRgb},${0.78})`;
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (isVerticalRail) {
        const ax = L.x;
        const yTop = L.y - L.r - 18 + slide * 0.5;
        const yBot = L.y + L.r + 18 + slide * 0.5;
        ctx.beginPath();
        ctx.moveTo(ax - 7, yTop + 6); ctx.lineTo(ax, yTop); ctx.lineTo(ax + 7, yTop + 6);
        ctx.moveTo(ax - 7, yBot - 6); ctx.lineTo(ax, yBot); ctx.lineTo(ax + 7, yBot - 6);
        ctx.stroke();
      } else {
        const ay = L.y;
        const xL = L.x - L.r - 18 + slide * 0.5;
        const xR = L.x + L.r + 18 + slide * 0.5;
        ctx.beginPath();
        ctx.moveTo(xL + 6, ay - 7); ctx.lineTo(xL, ay); ctx.lineTo(xL + 6, ay + 7);
        ctx.moveTo(xR - 6, ay - 7); ctx.lineTo(xR, ay); ctx.lineTo(xR - 6, ay + 7);
        ctx.stroke();
      }
    } else if (stepId === "stow" && state.lens && !state.lens.inRack) {
      const L = state.lens;
      const ang = Math.PI * 0.25;
      const kx = L.x + Math.cos(ang) * (L.r + 36);
      const ky = L.y + Math.sin(ang) * (L.r + 36);
      // Only draw world ring when handle lies inside viewport
      if (kx >= camX - 20 && kx <= camX + 1300 && ky >= -20 && ky <= 740) {
        ctx.strokeStyle = `rgba(${accentRgb},${(1 - wave) * 0.85})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(kx, ky, 13 + wave * 18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(${accentRgb},${0.55 + pulse * 0.3})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(kx, ky, 16, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (stepId === "concave" && state.lens && !state.lens.inRack && state.lens.m < 1) {
      const L = state.lens;
      const rIn = L.r - 8 - wave * 28;
      ctx.strokeStyle = `rgba(33,78,120,${(1 - wave) * 0.58})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.arc(L.x, L.y, Math.max(24, rIn), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (stepId === "platform") {
      // Gently pulse the platform the apprentice stands on, or the first visible platform slab
      const activeLv = lv.backRoom && state.room ? lv.backRoom : lv;
      const supId = state.player.support && state.player.support.sourceId;
      let target =
        (activeLv.solids || []).find((s) => s.terrain === "platform" && s.id === supId) ||
        (activeLv.solids || []).find((s) => s.terrain === "platform");
      if (target) {
        let sx1 = target.x;
        let sy1 = target.y;
        let sw = target.w;
        let sh = target.h;
        if (state.lens && !state.lens.inRack && state.player.support?.carriedByLive) {
          const L = state.lens;
          sx1 = L.x + L.m * (target.x - L.x);
          sy1 = L.y + L.m * (target.y - L.y);
          sw = target.w * Math.abs(L.m);
          sh = target.h * Math.abs(L.m);
        }
        ctx.strokeStyle = `rgba(${accentRgb},${0.38 + pulse * 0.42})`;
        ctx.lineWidth = 2.4;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(sx1 - 4, sy1 - 4, sw + 8, sh + 8);
        ctx.setLineDash([]);
      }
    } else if (stepId === "room" && lv.backRoom && Array.isArray(lv.passages) && lv.passages.length > 0) {
      // Gently pulse the closest passage doorway
      const px = state.player.x;
      const door = lv.passages.reduce((best, d) =>
        !best || Math.abs(d.x - px) < Math.abs(best.x - px) ? d : best
      , null);
      if (door) {
        ctx.strokeStyle = `rgba(33,78,120,${0.32 + pulse * 0.45})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.roundRect
          ? ctx.roundRect(door.x - 24, door.y - 62, 48, 66, 6)
          : ctx.rect(door.x - 24, door.y - 62, 48, 66);
        ctx.stroke();
      }
    }

    ctx.restore();
    void accent;
  }

  return {
    STORAGE_KEY,
    STEPS,
    isDone,
    markDone,
    resetAll,
    getStepMeta,
    pickActiveStep,
    getUiTarget,
    getGestureSvg,
    drawWorldCue
  };
});
