// Minimalist Geometric Wireframe Renderer v3.0 & G-Key Debug Overlay
(function (root) {
  "use strict";

  const Optics = root.OA.Optics;
  const W = Optics.LOGIC_W;
  const H = Optics.LOGIC_H;

  function isPencilStyle(level) {
    return !!(level && typeof level.chapter === "string" && level.chapter.startsWith("第二章"));
  }

  function isBlueprintStyle(level) {
    return !!(level && typeof level.chapter === "string" && level.chapter.startsWith("第三章"));
  }

  const visStateMap = new WeakMap();

  // Finish the pose even on displays where twelve frames last less than
  // the rider's settling time, including the unanimated wireframe view.
  function poseSettling(state) {
    const v = visStateMap.get(state);
    return !!v && (v.walkBlend > 0 || v.stopSettle > 0 || Math.abs(v.vx) > .02 || Math.abs(v.vy) > .02);
  }

  function getVisState(state) {
    let v = visStateMap.get(state);
    if (!v) {
      v = { walkBlend: 0, stopSettle: 0, wasWalking: false, lastTick: state.tick || 0 };
      visStateMap.set(state, v);
    }
    return v;
  }

  function drawPencilSecondaryEdge(ctx, x1, y1, x2, y2, seed, invScale) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 8) return;
    const s1 = Math.sin(seed * 12.9898) * 43758.5453;
    const f1 = (s1 - Math.floor(s1) - 0.5) * 1.8;
    const s2 = Math.sin((seed + 7.13) * 78.233) * 43758.5453;
    const f2 = (s2 - Math.floor(s2) - 0.5) * 1.8;
    const nx = -dy / len;
    const ny = dx / len;
    ctx.beginPath();
    ctx.moveTo(x1 + nx * f1, y1 + ny * f1);
    ctx.quadraticCurveTo(
      (x1 + x2) * 0.5 + nx * (f1 - f2) * 0.55,
      (y1 + y2) * 0.5 + ny * (f1 - f2) * 0.55,
      x2 + nx * f2,
      y2 + ny * f2
    );
    ctx.stroke();
  }

  function drawSolidGeometry(ctx, r, insideLens, style = "paper", lensM = 2) {
    const isPlatform = Optics.resolveSolidTerrain(r) === "platform";
    const pencil = style === "pencil";
    const blueprint = style === "blueprint";
    const absM = insideLens && Number.isFinite(lensM) && Math.abs(lensM) > 1e-4 ? Math.abs(lensM) : 1;
    // Compensate canvas scale(L.m) so 0.5x concave strokes never fade below 1px and 2x convex strokes stay crisp
    const invScale = !insideLens ? 1 : absM < 1 ? 1 / absM : 0.72;

    if (isPlatform) {
      // Independent platform: distinct floating slab contour + local module tick marks that move with the slab
      ctx.fillStyle = blueprint
        ? insideLens
          ? lensM < 1
            ? "#d9e9f7"
            : "#e3edf6"
          : "#e6eff7"
        : pencil
        ? insideLens
          ? "#eddcb2"
          : "#e6d8ba"
        : insideLens
        ? "#e4d4b2"
        : "#ead9b6";
      ctx.fillRect(r.x, r.y, r.w, r.h);

      ctx.strokeStyle = blueprint ? "#16202a" : pencil ? "#23201b" : "#1b1b1b";
      ctx.lineWidth = (pencil ? 1.75 : 1.7) * invScale;
      ctx.strokeRect(r.x, r.y, r.w, r.h);
      // Reinforce walkable top edge on all independent platforms so slabs pop clearly from fixed masses
      ctx.save();
      ctx.strokeStyle = blueprint ? "#10283d" : pencil ? "#1b1814" : "#1b1b1b";
      ctx.lineWidth = (pencil ? 2.15 : 2.15) * invScale;
      ctx.beginPath();
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x + r.w, r.y);
      ctx.stroke();
      ctx.restore();

      // Distinct end-cap brackets on left and right ends so board/bank seams stay legible when flush
      const capInset = Math.min(4, r.w * 0.15);
      if (r.w >= 16 && r.h >= 8) {
        ctx.save();
        ctx.strokeStyle = blueprint ? "rgba(22, 32, 42, 0.65)" : pencil ? "rgba(27, 27, 27, 0.75)" : "#2f2213";
        ctx.lineWidth = (!blueprint && !pencil ? 1.8 : 1.45) * invScale;
        ctx.beginPath();
        ctx.moveTo(r.x + capInset, r.y + 1.5);
        ctx.lineTo(r.x + capInset, r.y + r.h - 1.5);
        ctx.moveTo(r.x + r.w - capInset, r.y + 1.5);
        ctx.lineTo(r.x + r.w - capInset, r.y + r.h - 1.5);
        ctx.stroke();
        ctx.restore();
      }

      // Platform-local module tick marks (刻痕随平台一起移动)
      ctx.save();
      ctx.beginPath();
      ctx.rect(r.x, r.y, r.w, r.h);
      ctx.clip();
      ctx.strokeStyle = blueprint ? "#214e78" : pencil ? "#4a3114" : "#5c3b10";
      ctx.lineWidth = (pencil ? 1.45 : 1.4) * invScale;
      const tickH = Math.min(pencil ? 8 : 7, Math.max(3, r.h * 0.45));
      ctx.beginPath();
      if (blueprint && r.w >= 80) {
        // Chapter 3 twin landmark notches near left end (+40, +58), strictly inside slab height
        for (const offset of [40, 58]) {
          ctx.moveTo(r.x + offset, r.y + 2);
          ctx.lineTo(r.x + offset, r.y + r.h - 2);
        }
      } else {
        for (let tx = r.x + 12; tx <= r.x + r.w - 10; tx += 20) {
          ctx.moveTo(tx, r.y);
          ctx.lineTo(tx, r.y + tickH);
        }
      }
      ctx.stroke();
      if (pencil && r.w >= 140 && r.h >= 12) {
        // Chapter 2 asymmetric long/short pair in local coords (midX±36, strictly within ±70)
        // Scales cleanly inside 0.5x concave lenses while keeping screen stroke crisp.
        const midX = r.x + r.w * 0.5;
        ctx.strokeStyle = "#33210d";
        ctx.lineWidth = insideLens ? Math.max(1.8, 2.4 * invScale) : 2.3;
        ctx.lineCap = "butt";
        ctx.beginPath();
        // Left long notch (full interior height)
        ctx.moveTo(midX - 36, r.y + 1.5);
        ctx.lineTo(midX - 36, r.y + r.h - 1.5);
        // Right short notch (upper ~55%)
        ctx.moveTo(midX + 36, r.y + 1.5);
        ctx.lineTo(midX + 36, r.y + Math.max(6, r.h * 0.56));
        ctx.stroke();
      } else if (!blueprint && !pencil && r.w >= 48 && r.h >= 10) {
        // Chapter 1 crisp triple center notch (┆┆┆) so moving slabs stand out clearly vs fixed hatching
        const midX = r.x + r.w * 0.5;
        ctx.strokeStyle = "#4c2f0a";
        ctx.lineWidth = 1.75 * invScale;
        ctx.beginPath();
        for (const dx of [-6, 0, 6]) {
          ctx.moveTo(midX + dx, r.y + 2);
          ctx.lineTo(midX + dx, r.y + r.h - 2);
        }
        ctx.stroke();
      } else if (blueprint && r.w >= 80) {
        // Slightly thicker crisp pair for instant recognition on base and imaged slab
        ctx.lineWidth = 1.8 * invScale;
        ctx.beginPath();
        for (const offset of [40, 58]) {
          ctx.moveTo(r.x + offset, r.y + 2.5);
          ctx.lineTo(r.x + offset, r.y + r.h - 2.5);
        }
        ctx.stroke();
      }
      ctx.restore();
    } else if (r.nonWalkable) {
      // Architectural open cross-braced tie-truss (nonWalkable: visibly open lattice, never reads as a walkable plank)
      ctx.save();
      ctx.strokeStyle = blueprint ? "rgba(22, 32, 42, 0.72)" : pencil ? "rgba(42, 34, 24, 0.72)" : "rgba(27, 27, 27, 0.72)";
      ctx.lineWidth = 1.25 * invScale;
      ctx.beginPath();
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x + r.w, r.y);
      ctx.moveTo(r.x, r.y + r.h);
      ctx.lineTo(r.x + r.w, r.y + r.h);
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x, r.y + r.h);
      ctx.moveTo(r.x + r.w, r.y);
      ctx.lineTo(r.x + r.w, r.y + r.h);
      ctx.stroke();

      ctx.beginPath();
      ctx.rect(r.x, r.y, r.w, r.h);
      ctx.clip();
      ctx.lineWidth = 1.05 * invScale;
      ctx.strokeStyle = blueprint ? "rgba(33, 78, 120, 0.45)" : pencil ? "rgba(68, 52, 32, 0.48)" : "rgba(27, 27, 27, 0.42)";
      const bay = Math.max(16, Math.min(28, Math.round(r.h * 1.35)));
      ctx.beginPath();
      for (let bx = r.x; bx < r.x + r.w; bx += bay) {
        const bx2 = Math.min(r.x + r.w, bx + bay);
        ctx.moveTo(bx, r.y + 1);
        ctx.lineTo(bx2, r.y + r.h - 1);
        ctx.moveTo(bx, r.y + r.h - 1);
        ctx.lineTo(bx2, r.y + 1);
      }
      ctx.stroke();
      ctx.restore();
    } else {
      // Fixed terrain: unified ground/wall mass.
      // Diagonal reference hatching is drawn in a dedicated screen-space pass
      // so fixed-ground texture NEVER slides when the lens moves!
      const isPaperSlab = !blueprint && !pencil && r.h <= 32 && r.w > r.h * 2;
      const isBlueprintSlab = blueprint && r.h <= 44 && r.w > r.h * 2;
      ctx.fillStyle = blueprint
        ? insideLens
          ? lensM < 1
            ? "#dde7f2"
            : "#e6edf5"
          : isBlueprintSlab
          ? "#e8edf3"
          : "#f2f4f7"
        : pencil
        ? insideLens
          ? "#f2e5be"
          : "#ebe4d2"
        : insideLens
        ? "#efece4"
        : isPaperSlab
        ? "#eeece4"
        : "#f5f4ef";
      ctx.fillRect(r.x, r.y, r.w, r.h);

      if (!blueprint && !pencil) {
        if (isPaperSlab) {
          // Quiet vertical end seams, crisp bottom soffit, dominant continuous top eaves line.
          ctx.strokeStyle = "rgba(27, 27, 27, 0.58)";
          ctx.lineWidth = 1.2 * invScale;
          ctx.beginPath();
          ctx.moveTo(r.x, r.y);
          ctx.lineTo(r.x, r.y + r.h);
          ctx.moveTo(r.x + r.w, r.y);
          ctx.lineTo(r.x + r.w, r.y + r.h);
          ctx.stroke();
          ctx.strokeStyle = "rgba(27, 27, 27, 0.78)";
          ctx.lineWidth = 1.35 * invScale;
          ctx.beginPath();
          ctx.moveTo(r.x, r.y + r.h);
          ctx.lineTo(r.x + r.w, r.y + r.h);
          ctx.stroke();
          ctx.strokeStyle = "#1b1b1b";
          ctx.lineWidth = 2.15 * invScale;
          ctx.beginPath();
          ctx.moveTo(r.x, r.y);
          ctx.lineTo(r.x + r.w, r.y);
          ctx.stroke();
        } else {
          // Suppress secondary vertical walls/masses slightly so continuous eaves & real gaps lead the eye.
          ctx.strokeStyle = "rgba(27, 27, 27, 0.6)";
          ctx.lineWidth = 1.2 * invScale;
          ctx.strokeRect(r.x, r.y, r.w, r.h);
        }
      } else if (blueprint) {
        // Chapter 3: cool-gray drafting hierarchy — crisp walkable top edge, quiet secondary cut faces.
        if (isBlueprintSlab) {
          ctx.strokeStyle = "rgba(32, 48, 64, 0.52)";
          ctx.lineWidth = 1.15 * invScale;
          ctx.beginPath();
          ctx.moveTo(r.x, r.y);
          ctx.lineTo(r.x, r.y + r.h);
          ctx.lineTo(r.x + r.w, r.y + r.h);
          ctx.lineTo(r.x + r.w, r.y);
          ctx.stroke();
          ctx.strokeStyle = "#16202a";
          ctx.lineWidth = 2.0 * invScale;
          ctx.beginPath();
          ctx.moveTo(r.x, r.y);
          ctx.lineTo(r.x + r.w, r.y);
          ctx.stroke();
        } else {
          ctx.strokeStyle = "rgba(32, 48, 64, 0.58)";
          ctx.lineWidth = 1.2 * invScale;
          ctx.strokeRect(r.x, r.y, r.w, r.h);
        }
      } else {
        // Chapter 2: crisp primary frame + restrained object-anchored graphite re-stroke on secondary edges only.
        ctx.strokeStyle = "#23201b";
        ctx.lineWidth = 1.45 * invScale;
        ctx.strokeRect(r.x, r.y, r.w, r.h);
        const seed = r.x * 0.13 + r.y * 0.29 + r.w * 0.07 + r.h * 0.19;
        ctx.save();
        ctx.strokeStyle = "rgba(58, 46, 32, 0.22)";
        ctx.lineWidth = 0.95 * invScale;
        ctx.lineCap = "round";
        drawPencilSecondaryEdge(ctx, r.x, r.y + r.h, r.x + r.w, r.y + r.h, seed, invScale);
        drawPencilSecondaryEdge(ctx, r.x, r.y + 1, r.x, r.y + r.h - 1, seed + 3.1, invScale);
        drawPencilSecondaryEdge(ctx, r.x + r.w, r.y + 1, r.x + r.w, r.y + r.h - 1, seed + 9.4, invScale);
        ctx.restore();
      }
      if (insideLens && absM < 1 && !r.nonWalkable && r.w >= 16) {
        // Keep shrunk 0.5x fixed-terrain walkable top treads sharp on mobile screens
        ctx.beginPath();
        ctx.lineWidth = 1.75 * invScale;
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(r.x + r.w, r.y);
        ctx.stroke();
      }
    }
  }

  /**
   * Draws fixed-terrain diagonal reference hatching strictly in screen space
   * (x_screen + y_screen = 12 * k). Both outside and inside the lens circle,
   * hatch lines remain completely anchored to the paper when the lens moves,
   * giving immediate visual contrast against independent platform ticks that move with the slab.
   */
  function drawFixedTerrainHatchScreenSpace(ctx, state, level, insideLens, camX = 0, viewW = W) {
    const activeLv = level.backRoom ? root.OA.WorldState.roomLevel(level, state.room) : level;
    const L = insideLens ? state.lens : null;
    if (insideLens && !Optics.isLiveActive(L)) return;

    const blueprint = isBlueprintStyle(level);
    const pencil = isPencilStyle(level);
    const spacing = blueprint ? 16 : 12;
    const viewLeft = camX;
    const viewRight = camX + viewW;
    ctx.save();
    ctx.strokeStyle = blueprint
      ? "rgba(32, 48, 64, 0.085)"
      : pencil
      ? "rgba(52, 42, 30, 0.13)"
      : "rgba(27, 27, 27, 0.19)";
    ctx.lineWidth = 1;

    for (const r of activeLv.solids) {
      if (r.disabled || r.nonWalkable || Optics.resolveSolidTerrain(r) === "platform") continue;

      let sx1 = r.x;
      let sy1 = r.y;
      let sx2 = r.x + r.w;
      let sy2 = r.y + r.h;
      if (L) {
        sx1 = L.x + L.m * (r.x - L.x);
        sy1 = L.y + L.m * (r.y - L.y);
        sx2 = L.x + L.m * (r.x + r.w - L.x);
        sy2 = L.y + L.m * (r.y + r.h - L.y);
      }

      const x0 = Math.max(viewLeft, Math.min(sx1, sx2));
      const x1 = Math.min(viewRight, Math.max(sx1, sx2));
      const topY = Math.min(sy1, sy2);
      const botY = Math.max(sy1, sy2);
      const y0 = Math.max(0, topY);
      const y1 = Math.min(H, Math.min(botY, topY + 28));
      if (x1 <= x0 || y1 <= y0) continue;

      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, y0, x1 - x0, y1 - y0);
      ctx.clip();

      // Anchor every line strictly to drawing coordinates (x + y = k * spacing)
      // so lines remain stationary when the lens moves AND scroll naturally with the paper camera.
      const cMin = Math.floor((x0 + y0) / spacing) * spacing;
      const cMax = Math.ceil((x1 + y1) / spacing) * spacing;
      ctx.beginPath();
      for (let c = cMin; c <= cMax; c += spacing) {
        ctx.moveTo(c - y0, y0);
        ctx.lineTo(c - y1, y1);
      }
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  function drawWireframeWorld(ctx, state, level, insideLens, blind, camX = 0, viewW = W) {
    const worldW = Optics.getWorldWidth(level);
    const pencil = isPencilStyle(level);
    const blueprint = isBlueprintStyle(level);
    const style = blueprint ? "blueprint" : pencil ? "pencil" : "paper";
    const lensM = state.lens ? state.lens.m : 2;
    // 1. Clean paper background (Ch3 cold white + subtle pale blue, no dense grid)
    ctx.fillStyle = blueprint
      ? insideLens
        ? lensM < 1
          ? "#e6f2fc"
          : "#eef6fd"
        : "#fbfdff"
      : pencil
      ? insideLens
        ? "#fff1c9"
        : "#f7f0e0"
      : insideLens
      ? "#f7f3e8"
      : "#fcfbf8";
    ctx.fillRect(-W, -H, worldW + W * 2, H * 3);

    // Chapter 3: restrained steel-blue optical drafting skeleton & anchored physics formulas on background paper,
    // and ultra-faint concentric lens reticle inside the optical glass (echoing A-几何图纸.png).
    if (blueprint) {
      if (!insideLens) {
        drawBlueprintDraftingLayer(ctx, level, camX);
      } else if (Optics.isLiveActive(state.lens)) {
        drawBlueprintLensReticle(ctx, state.lens);
      }
    }

    // Subtle paper grid (omitted in Chapter 3 minimalist drafting style)
    if (!blueprint) {
      ctx.strokeStyle = pencil
        ? insideLens
          ? "rgba(148, 108, 42, 0.075)"
          : "rgba(92, 78, 52, 0.04)"
        : insideLens
        ? "rgba(166, 109, 38, 0.1)"
        : "rgba(0, 0, 0, 0.04)";
      ctx.lineWidth = insideLens ? 0.6 : 1;
      const step = insideLens ? 20 : 40;
      const gridMinX = Math.floor((camX - 400) / step) * step;
      const gridMaxX = Math.ceil((camX + viewW + 400) / step) * step;
      const padMinX = insideLens ? Math.floor((Math.min(gridMinX, -400)) / step) * step : gridMinX;
      const padMaxX = insideLens ? Math.ceil((Math.max(gridMaxX, worldW + 400)) / step) * step : gridMaxX;
      ctx.beginPath();
      for (let x = padMinX; x <= padMaxX; x += step) {
        ctx.moveTo(x, -400);
        ctx.lineTo(x, H + 400);
      }
      for (let y = -400; y <= H + 400; y += step) {
        ctx.moveTo(padMinX, y);
        ctx.lineTo(padMaxX, y);
      }
      ctx.stroke();
    }

    if (level.backRoom) {
      // Inactive-room contour: faint overall, with localized dashed emphasis near passage doors
      // (strictly vertical sides and underside — never drawing a fake walkable top slab).
      const inactive = state.room ? level : level.backRoom;
      const invScale = insideLens && Optics.isLiveActive(state.lens) ? 1 / Math.abs(state.lens.m) : 1;
      const L = insideLens && Optics.isLiveActive(state.lens) ? state.lens : null;

      ctx.save();
      ctx.fillStyle = blueprint ? "rgba(42, 88, 126, 0.042)" : "rgba(42, 88, 126, 0.038)";
      ctx.strokeStyle = blueprint ? "rgba(33, 89, 121, 0.28)" : "rgba(33, 89, 121, 0.28)";
      ctx.lineWidth = (insideLens ? 1.15 : 1.3) * invScale;
      ctx.setLineDash([6 * invScale, 6 * invScale]);
      for (const r of inactive.solids) {
        if (!r.disabled) {
          ctx.fillRect(r.x, r.y, r.w, r.h);
          ctx.strokeRect(r.x, r.y, r.w, r.h);
        }
      }

      if (level.passages?.length) {
        for (const door of level.passages) {
          const sx1 = door.x - 110;
          const sy1 = door.y - 190;
          const sx2 = door.x + 110;
          const sy2 = door.y + 105;
          const bx1 = L ? L.x + (sx1 - L.x) / L.m : sx1;
          const by1 = L ? L.y + (sy1 - L.y) / L.m : sy1;
          const bx2 = L ? L.x + (sx2 - L.x) / L.m : sx2;
          const by2 = L ? L.y + (sy2 - L.y) / L.m : sy2;
          ctx.save();
          ctx.beginPath();
          ctx.rect(Math.min(bx1, bx2), Math.min(by1, by2), Math.abs(bx2 - bx1), Math.abs(by2 - by1));
          ctx.clip();
          // Faint interior tint on inactive walls/blocks near passage doors so blocking columns (3-2 A)
          // and dangling beam ends (3-2 B) read unmistakably as the other page without faking walkable floors.
          ctx.fillStyle = blueprint ? "rgba(33, 78, 120, 0.055)" : "rgba(33, 89, 121, 0.05)";
          for (const r of inactive.solids) {
            if (r.disabled) continue;
            if (r.h >= 34 || r.w <= 120) ctx.fillRect(r.x, r.y, r.w, r.h);
          }
          ctx.strokeStyle = blueprint ? "rgba(18, 56, 92, 0.86)" : "rgba(24, 72, 108, 0.72)";
          ctx.lineWidth = 2.0 * invScale;
          ctx.setLineDash([5 * invScale, 3.5 * invScale]);
          ctx.beginPath();
          for (const r of inactive.solids) {
            if (r.disabled) continue;
            // Vertical sides and underside only (leave top walkable line faint, and skip foot line flush on floor).
            ctx.moveTo(r.x, r.y);
            ctx.lineTo(r.x, r.y + r.h);
            const flushAtDoorFloor = Math.abs(r.y + r.h - door.y) <= 2;
            if (!flushAtDoorFloor) ctx.lineTo(r.x + r.w, r.y + r.h);
            else ctx.moveTo(r.x + r.w, r.y + r.h);
            ctx.lineTo(r.x + r.w, r.y);
          }
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.restore();
      level = root.OA.WorldState.roomLevel(level, state.room);
    }

    // 2. Goal Door Wireframe (drawn BEFORE solids so solids occluding threshold visibly cover it!)
    if ((level.goal.room ?? 0) === state.room) {
      drawGoalWireframe(ctx, level.goal.x, level.goal.y, insideLens, lensM);
    }

    // 3. Solids (Fixed Terrain vs Independent Platform)
    for (const r of level.solids) {
      if (r.disabled) continue;
      drawSolidGeometry(ctx, r, insideLens, style, lensM);
    }

    // 4. Optional level reference markers (text suppressed inside lens and in blind mode; keep visuals minimal)
    if (level.markers) {
      for (const m of level.markers) {
        if (m.kind === "zone") {
          ctx.save();
          ctx.strokeStyle = "#3a6b4c";
          ctx.lineWidth = 1.8;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(m.x1, m.y - 2);
          ctx.lineTo(m.x2, m.y - 2);
          ctx.stroke();
          ctx.restore();
        } else if (m.kind === "crosshair") {
          ctx.save();
          ctx.strokeStyle = "#a66d26";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(m.x, m.y + 6, 4, 0, Math.PI * 2);
          ctx.moveTo(m.x - 7, m.y + 6);
          ctx.lineTo(m.x + 7, m.y + 6);
          ctx.stroke();
          ctx.restore();
        }
      }
    }
  }

  function drawGoalWireframe(ctx, gx, gy, insideLens = false, lensM = 1) {
    const gScale = !insideLens ? 1 : lensM < 1 ? 1.75 : 0.68;
    ctx.save();
    ctx.translate(gx, gy);
    ctx.fillStyle = insideLens && lensM < 1 ? "rgba(255, 248, 228, 0.90)" : "rgba(255, 244, 214, 0.72)";
    ctx.strokeStyle = "#1b1b1b";
    ctx.lineWidth = 2 * gScale;

    ctx.beginPath();
    ctx.moveTo(-16, 0);
    ctx.lineTo(-16, -36);
    ctx.arc(0, -36, 16, Math.PI, 0);
    ctx.lineTo(16, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Distinct threshold bar (原门与小门共享同一种门槛和标志)
    ctx.lineWidth = 3.2 * gScale;
    ctx.beginPath();
    ctx.moveTo(-19, -1);
    ctx.lineTo(19, -1);
    ctx.stroke();

    // Wordless 4-point star emblem inside arch
    ctx.fillStyle = "#c48422";
    ctx.lineWidth = 1.3 * gScale;
    ctx.beginPath();
    ctx.moveTo(0, -37);
    ctx.lineTo(3, -27);
    ctx.lineTo(11, -24);
    ctx.lineTo(3, -21);
    ctx.lineTo(0, -11);
    ctx.lineTo(-3, -21);
    ctx.lineTo(-11, -24);
    ctx.lineTo(-3, -27);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function isHorizontalTreadRail(m, level) {
    if (!m || m.kind !== "rail" || Math.abs(m.y1 - m.y2) > 1) return false;
    const minX = Math.min(m.x1, m.x2);
    const maxX = Math.max(m.x1, m.x2);
    return (level.solids || []).some(
      (s) =>
        !s.disabled &&
        !s.nonWalkable &&
        Math.abs(s.y - m.y1) <= 2 &&
        Math.max(s.x, minX) < Math.min(s.x + s.w, maxX)
    );
  }

  function drawRailsAndSockets(ctx, state, level) {
    if (!level.mounts) return;
    const activeLv = level.backRoom ? root.OA.WorldState.roomLevel(level, state.room) : level;
    for (const m of level.mounts) {
      if (m.kind !== "rail") continue;
      const isMountedHere = !state.lens.inRack && state.lens.mountId === m.id;
      const onTread = isHorizontalTreadRail(m, activeLv);
      const subtleVerticalPencil = !onTread && isPencilStyle(level) && Math.abs(m.x1 - m.x2) <= 1;

      ctx.save();
      if (subtleVerticalPencil) {
        // Chapter 2 vertical rail: delicate guide & quiet upper tick so feet, slab notches, and seams stay unobstructed.
        const minY = Math.min(m.y1, m.y2);
        const maxY = Math.max(m.y1, m.y2);
        ctx.strokeStyle = isMountedHere ? "rgba(92, 74, 48, 0.34)" : "rgba(92, 74, 48, 0.28)";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 7]);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(m.x1, minY + 10);
        ctx.lineTo(m.x1, maxY - 12);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = "rgba(92, 74, 48, 0.48)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(m.x1 - 5, minY);
        ctx.lineTo(m.x1 + 5, minY);
        ctx.stroke();
      } else if (!onTread) {
        // Non-tread rails (vertical or floating) keep their dashed guide & end caps.
        ctx.strokeStyle = isMountedHere ? "#9a6118" : "#888379";
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 7]);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(m.x1, m.y1);
        ctx.lineTo(m.x2, m.y2);
        ctx.stroke();

        ctx.setLineDash([]);

        [
          [m.x1, m.y1],
          [m.x2, m.y2]
        ].forEach(([ex, ey]) => {
          ctx.fillStyle = "#1b1b1b";
          ctx.beginPath();
          ctx.arc(ex, ey, 4, 0, Math.PI * 2);
          ctx.fill();
        });
      }

      const sx = m.socketX !== undefined ? m.socketX : m.x1;
      const sy = m.socketY !== undefined ? m.socketY : m.y1;
      if (state.lens.inRack) {
        ctx.fillStyle = "#fff3d6";
        ctx.strokeStyle = "#a66d26";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(sx, sy, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#a66d26";
        ctx.beginPath();
        ctx.arc(sx, sy, 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else if ((onTread || subtleVerticalPencil) && isMountedHere) {
        // Softly weaken the occupied socket when overlapping a walkable line so gaps & doorway stay clean.
        ctx.fillStyle = "rgba(255, 255, 255, 0.38)";
        ctx.strokeStyle = "rgba(27, 27, 27, 0.2)";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(sx, sy, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = "#fff";
        ctx.strokeStyle = "#1b1b1b";
        ctx.lineWidth = onTread ? 1.6 : 1.5;
        ctx.beginPath();
        ctx.arc(sx, sy, onTread ? 10 : 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawInactiveSolidsClipped(ctx, state, level, targetRoom, fillStyle, strokeStyle, lineWidth, hatched) {
    const otherLv = root.OA.WorldState.roomLevel(level, targetRoom);
    const L = state.lens;
    const lensOn = Optics.isLiveActive(L);

    const paintPass = (inside) => {
      const inv = inside && lensOn && Math.abs(L.m) > 1e-4 ? 1 / Math.abs(L.m) : 1;
      ctx.save();
      if (inside) {
        ctx.beginPath();
        ctx.arc(L.x, L.y, L.r, 0, Math.PI * 2);
        ctx.clip();
        ctx.translate(L.x, L.y);
        ctx.scale(L.m, L.m);
        ctx.translate(-L.x, -L.y);
      } else if (lensOn) {
        // Clip to exterior of active lens circle using evenodd winding
        ctx.beginPath();
        ctx.rect(-4096, -2048, 12288, 6144);
        ctx.arc(L.x, L.y, L.r, 0, Math.PI * 2);
        ctx.clip("evenodd");
      }
      ctx.fillStyle = fillStyle;
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth * inv;
      ctx.setLineDash([5 * inv, 3.5 * inv]);
      for (const r of otherLv.solids || []) {
        if (r.disabled) continue;
        ctx.fillRect(r.x, r.y, r.w, r.h);
        ctx.strokeRect(r.x, r.y, r.w, r.h);
        if (hatched) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(r.x, r.y, r.w, r.h);
          ctx.clip();
          ctx.setLineDash([]);
          ctx.lineWidth = 1.15 * inv;
          const step = 9 * inv;
          ctx.beginPath();
          for (let d = r.x - r.h; d <= r.x + r.w + r.h; d += step) {
            ctx.moveTo(d, r.y + r.h);
            ctx.lineTo(d + r.h, r.y);
          }
          ctx.stroke();
          ctx.restore();
        }
      }
      ctx.restore();
    };

    paintPass(false);
    if (lensOn) paintPass(true);
  }

  function drawPassages(ctx, state, level, etched) {
    if (!level.backRoom || !level.passages?.length) return;
    const blueprint = isBlueprintStyle(level);
    const WS = root.OA.WorldState;
    const frames = root.OA.OpticalFeedback?.doorways(state, level);
    for (const [i,door] of level.passages.entries()) {
      const check = WS.inspectPassage(state, level, door.id);
      const dw = frames?.[i] || WS.inspectDoorway(state, level, door.id);
      const isReady = check.status === "ready";
      const isBlocked = check.status === "at_door_blocked";
      const alignedFromAfar = !!(dw && dw.bothSidesClear && !isReady);
      const otherWallInside = !!(dw && !dw.otherOk && dw.otherFailureKind === "low_ceiling");
      const otherFloorMissing = !!(dw && !dw.otherOk && dw.otherFailureKind === "lack_support");

      if (etched) {
        // Reset the paper immediately under the interactive frame, even when
        // the magnified image behind it contains a dark shaft or a wheel.
        ctx.save();
        ctx.translate(door.x,door.y);
        ctx.fillStyle = "rgba(255,249,226,0.79)";
        ctx.fillRect(-23,-64,46,62);
        ctx.strokeStyle = "#714820";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(-25,-2);ctx.lineTo(-25,-65);ctx.lineTo(25,-65);ctx.lineTo(25,-2);
        ctx.stroke();
        for (const x of [-24,24]) {
          ctx.fillStyle = "#c48138";
          ctx.fillRect(x-2,-66,4,5);
        }
        ctx.restore();
      }
      // 1. Offset dashed back-sheet frame (stacked-paper visual cue: front sheet + back sheet)
      ctx.save();
      ctx.translate(door.x + 3.5, door.y - 3);
      ctx.strokeStyle = isReady || alignedFromAfar ? "rgba(26, 82, 118, 0.45)" : "rgba(33, 89, 121, 0.34)";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 3.5]);
      ctx.strokeRect(-21, -61, 42, 60);
      ctx.restore();

      // 2. Live other-page obstacle shadow clipped strictly inside the doorway aperture!
      // When the player moves a lens to push a back-page column aside, this shadow visibly slides out of the doorway.
      if (otherWallInside) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(door.x - 15, door.y - 55, 30, 54);
        ctx.clip();
        drawInactiveSolidsClipped(
          ctx,
          state,
          level,
          1 - state.room,
          isBlocked ? "rgba(184, 54, 36, 0.16)" : "rgba(142, 59, 48, 0.10)",
          isBlocked ? "rgba(184, 54, 36, 0.62)" : "rgba(142, 59, 48, 0.42)",
          1.35,
          true
        );
        ctx.restore();
      }

      ctx.save();
      ctx.translate(door.x, door.y);

      if (isReady || alignedFromAfar) {
        // Both sides passable: sealed double frame with CLOSED solid bottom threshold sill (even when aligned from afar!)
        ctx.fillStyle = isReady ? "rgba(100, 182, 220, 0.28)" : "rgba(100, 182, 220, 0.18)";
        ctx.strokeStyle = "#1a5276";
        ctx.lineWidth = isReady ? 2.8 : 2.2;
        ctx.fillRect(-21, -61, 42, 60);
        ctx.strokeRect(-21, -61, 42, 60);
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-15, -55, 30, 54);
        // Distinct closed bottom threshold sill uniting both frames
        ctx.lineWidth = isReady ? 4.2 : 3.4;
        ctx.beginPath();
        ctx.moveTo(-22, -1);
        ctx.lineTo(22, -1);
        ctx.stroke();
        // Direction chevron above frame
        ctx.translate(0, isReady ? -72 : -69);
        if (state.room === 1) ctx.scale(1, -1);
        ctx.lineWidth = isReady ? 2.6 : 2.1;
        ctx.beginPath();
        ctx.moveTo(-7.5, 3);
        ctx.lineTo(0, -3);
        ctx.lineTo(7.5, 3);
        ctx.stroke();
      } else if (isBlocked) {
        // At door, other side blocked: open/broken bottom + crisp crossed stop notch (not color-only)
        ctx.fillStyle = "rgba(184, 54, 36, 0.07)";
        ctx.fillRect(-21, -61, 42, 60);
        ctx.strokeStyle = "#8e3b30";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        // Outer 3-sided frame (open bottom!)
        ctx.moveTo(-21, -1);
        ctx.lineTo(-21, -61);
        ctx.lineTo(21, -61);
        ctx.lineTo(21, -1);
        ctx.stroke();
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-15, -1);
        ctx.lineTo(-15, -55);
        ctx.lineTo(15, -55);
        ctx.lineTo(15, -1);
        ctx.stroke();
        // Dashed broken bottom threshold
        ctx.setLineDash([4, 5]);
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-20, -1);
        ctx.lineTo(20, -1);
        ctx.stroke();
        ctx.setLineDash([]);
        // Small crossed mark near top-center (above player head) indicating blocked side
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-5, -53);
        ctx.lineTo(5, -45);
        ctx.moveTo(5, -53);
        ctx.lineTo(-5, -45);
        ctx.stroke();
      } else {
        // Player not yet at door: hollow double frame with clear cue whether other page lacks floor or has obstacle
        ctx.fillStyle = blueprint ? "rgba(220, 234, 246, 0.14)" : "rgba(226, 241, 251, 0.28)";
        ctx.fillRect(-21, -61, 42, 60);
        ctx.strokeStyle = otherWallInside ? "rgba(142, 59, 48, 0.72)" : "rgba(33, 89, 121, 0.65)";
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        ctx.moveTo(-21, -1);
        ctx.lineTo(-21, -61);
        ctx.lineTo(21, -61);
        ctx.lineTo(21, -1);
        ctx.stroke();
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(-15, -1);
        ctx.lineTo(-15, -55);
        ctx.lineTo(15, -55);
        ctx.lineTo(15, -1);
        ctx.stroke();
        if (otherFloorMissing) {
          // Open dashed sill + subtle downward drop ticks showing other page is suspended over air
          ctx.setLineDash([3.5, 4.5]);
          ctx.lineWidth = 1.35;
          ctx.beginPath();
          ctx.moveTo(-19, -1);
          ctx.lineTo(19, -1);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(-15, 0);
          ctx.lineTo(-15, 4.5);
          ctx.moveTo(15, 0);
          ctx.lineTo(15, 4.5);
          ctx.stroke();
        }
        // Subtle hollow directional mark inside doorway
        ctx.translate(0, -30);
        if (state.room === 1) ctx.scale(1, -1);
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-6, 2.5);
        ctx.lineTo(0, -2.5);
        ctx.lineTo(6, 2.5);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  function drawLensFrameAndSeams(ctx, state, level, etched) {
    if (!Optics.isLiveActive(state.lens)) return;
    const L = state.lens;
    const locked = !!state.player.falling;
    const conflict = state.feedback.conflict;
    const dragBlocked = !!(conflict && (L.dragging || conflict.highlightPlayer));
    const blueprint = isBlueprintStyle(level);

    ctx.save();
    // Tactile outer grip halo while actively dragging the optical frame
    if (L.dragging && !locked && !dragBlocked) {
      ctx.save();
      ctx.strokeStyle = blueprint ? "rgba(33, 78, 120, 0.16)" : "rgba(194, 115, 26, 0.18)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(L.x, L.y, L.r + 2.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Circular optical rim (softly faded across ALL chapters when crossing apprentice body/feet so footing is unambiguous)
    const rimStroke = locked ? "#6b6860" : L.dragging ? (blueprint ? "#214e78" : "#c2731a") : blueprint ? "#16202a" : "#1b1b1b";
    const rimWidth = L.dragging ? 3.1 : 2.3;
    const pMidX = state.player.x;
    const pMidY = state.player.y - 20;
    const pDist = Math.hypot(pMidX - L.x, pMidY - L.y);
    const fadeNearPlayer = Math.abs(pDist - L.r) <= 30 && pDist > 1;
    if (fadeNearPlayer) {
      const ang = Math.atan2(pMidY - L.y, pMidX - L.x);
      const halfFade = Math.min(0.42, Math.max(0.15, 28 / L.r));
      ctx.beginPath();
      ctx.arc(L.x, L.y, L.r, ang + halfFade, ang - halfFade + Math.PI * 2);
      ctx.strokeStyle = rimStroke;
      ctx.lineWidth = rimWidth;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(L.x, L.y, L.r, ang - halfFade, ang + halfFade);
      ctx.strokeStyle = blueprint ? "rgba(22, 32, 42, 0.22)" : "rgba(27, 27, 27, 0.22)";
      ctx.lineWidth = 1.3;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(L.x, L.y, L.r, 0, Math.PI * 2);
      ctx.strokeStyle = rimStroke;
      ctx.lineWidth = rimWidth;
      ctx.stroke();
    }

    if (etched) root.OA.Plates.glass(ctx, L, state.player, L.dragging);

    // Architectural section-cut echo strictly outside the lens rim where fixed horizontal eaves meet the glass
    if (!isPencilStyle(level)) {
      const activeLv = level.backRoom ? root.OA.WorldState.roomLevel(level, state.room) : level;
      ctx.save();
      ctx.strokeStyle = blueprint ? "#214e78" : "#1b1b1b";
      ctx.lineCap = "butt";
      for (const r of activeLv.solids) {
        if (r.disabled || r.nonWalkable || Optics.resolveSolidTerrain(r) === "platform") continue;
        if (r.h > 32 || r.w <= r.h * 2) continue;
        const y0 = r.y;
        const y1 = r.y + r.h;
        if (Math.abs(y0 - L.y) >= L.r - 1 || Math.abs(y1 - L.y) >= L.r - 1) continue;
        const dx0 = Math.sqrt(L.r * L.r - (y0 - L.y) * (y0 - L.y));
        const dx1 = Math.sqrt(L.r * L.r - (y1 - L.y) * (y1 - L.y));
        for (const dir of [-1, 1]) {
          const x0 = L.x + dir * dx0;
          const x1 = L.x + dir * dx1;
          const spansRim =
            dir < 0
              ? r.x < Math.min(x0, x1) - 8 && r.x + r.w > Math.max(x0, x1) + 4
              : r.x < Math.min(x0, x1) - 4 && r.x + r.w > Math.max(x0, x1) + 8;
          if (!spansRim) continue;
          const a0 = Math.atan2(y0 - L.y, x0 - L.x);
          const a1 = Math.atan2(y1 - L.y, x1 - L.x);
          const dAng = ((a1 - a0 + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(L.x, L.y, L.r + 2.1, a0, a0 + dAng, dAng < 0);
          ctx.stroke();
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(x0 + dir * 2, y0);
          ctx.lineTo(x0 + dir * 9, y0);
          ctx.moveTo(x1 + dir * 2, y1);
          ctx.lineTo(x1 + dir * 9, y1);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Subtle rim-side rail constraint lugs for horizontal rails (replaces dashed line across road gaps)
    const activeMount = (level.mounts || []).find((m) => m.id === L.mountId);
    if (activeMount && activeMount.kind === "rail" && Math.abs(activeMount.y1 - activeMount.y2) <= 1) {
      const minX = Math.min(activeMount.x1, activeMount.x2);
      const maxX = Math.max(activeMount.x1, activeMount.x2);
      const atLeft = L.x <= minX + 0.5;
      const atRight = L.x >= maxX - 0.5;
      ctx.save();
      ctx.lineCap = "round";
      const drawLug = (dir, atEnd) => {
        const innerX = L.x + dir * (L.r + 2.5);
        const outerX = L.x + dir * (L.r + (atEnd ? 9 : 12.5));
        ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(innerX, L.y - 4.5);
        ctx.lineTo(outerX, L.y - 4.5);
        ctx.moveTo(innerX, L.y + 4.5);
        ctx.lineTo(outerX, L.y + 4.5);
        if (atEnd) {
          ctx.moveTo(outerX, L.y - 7);
          ctx.lineTo(outerX, L.y + 7);
        }
        ctx.stroke();

        ctx.strokeStyle = locked ? "#6b6860" : dragBlocked ? "#b83624" : L.dragging ? "#a66d26" : "rgba(74, 58, 36, 0.72)";
        ctx.lineWidth = L.dragging ? 2.1 : 1.7;
        ctx.beginPath();
        ctx.moveTo(innerX, L.y - 4.5);
        ctx.lineTo(outerX, L.y - 4.5);
        ctx.moveTo(innerX, L.y + 4.5);
        ctx.lineTo(outerX, L.y + 4.5);
        if (atEnd) {
          ctx.moveTo(outerX, L.y - 7);
          ctx.lineTo(outerX, L.y + 7);
        }
        ctx.stroke();
      };
      drawLug(-1, atLeft);
      drawLug(1, atRight);
      ctx.restore();
    }

    // Directional stop arc on the lens rim facing the blocked point (avoids full-circle red flash while clearly showing hard stop!)
    if (dragBlocked) {
      const refPt = conflict.rimPoint || { x: state.player.x, y: state.player.y - 18 };
      const blockAng = Math.atan2(refPt.y - L.y, refPt.x - L.x);
      ctx.save();
      ctx.strokeStyle = "#b83624";
      ctx.lineWidth = 4.6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(L.x, L.y, L.r, blockAng - 0.42, blockAng + 0.42);
      ctx.stroke();
      ctx.restore();
    }

    // Restrained optical glass bevel & upper-left specular reflection (dashed inner ring for 0.5x, continuous thin bevel for 2x)
    ctx.save();
    if (L.m < 1) {
      ctx.strokeStyle = "rgba(45, 98, 145, 0.26)";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.arc(L.x, L.y, Math.max(10, L.r - 5), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      ctx.strokeStyle = blueprint ? "rgba(33, 78, 120, 0.17)" : "rgba(150, 106, 42, 0.20)";
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.arc(L.x, L.y, Math.max(10, L.r - 4.5), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = blueprint ? "rgba(255, 255, 255, 0.72)" : "rgba(255, 255, 255, 0.58)";
    ctx.lineWidth = 3.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(L.x, L.y, Math.max(12, L.r - 14), Math.PI * 1.13, Math.PI * 1.37);
    ctx.stroke();
    ctx.restore();

    // Center crosshair (plus taut pull-stop T-bar when actively pulling past a hard limit!)
    if (L.dragging && conflict && conflict.pullTarget) {
      const dx = conflict.pullTarget.x - L.x;
      const dy = conflict.pullTarget.y - L.y;
      const pullDist = Math.hypot(dx, dy);
      if (pullDist > 1.5) {
        const ux = dx / pullDist;
        const uy = dy / pullDist;
        const capLen = Math.min(38, Math.max(14, pullDist * 0.45));
        const tx = L.x + ux * capLen;
        const ty = L.y + uy * capLen;

        ctx.save();
        ctx.strokeStyle = "#b83624";
        ctx.lineWidth = 2.2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(L.x, L.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.setLineDash([]);

        // Perpendicular hard-stop wall bar (⊣) at the end of taut vector
        const px = -uy * 8;
        const py = ux * 8;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(tx - px, ty - py);
        ctx.lineTo(tx + px, ty + py);
        ctx.stroke();
        ctx.restore();
      }
    }

    ctx.strokeStyle = dragBlocked ? "#b83624" : "rgba(27, 27, 27, 0.28)";
    ctx.lineWidth = dragBlocked ? 1.6 : 1;
    ctx.beginPath();
    ctx.moveTo(L.x - 5, L.y);
    ctx.lineTo(L.x + 5, L.y);
    ctx.moveTo(L.x, L.y - 5);
    ctx.lineTo(L.x, L.y + 5);
    ctx.stroke();

    // Grab handle / knob at bottom-right rim
    const ang = Math.PI * 0.25;
    const hx = L.x + Math.cos(ang) * L.r;
    const hy = L.y + Math.sin(ang) * L.r;
    const hx2 = L.x + Math.cos(ang) * (L.r + 36);
    const hy2 = L.y + Math.sin(ang) * (L.r + 36);

    ctx.strokeStyle = locked ? "#6b6860" : dragBlocked ? "#b83624" : "#1b1b1b";
    ctx.lineWidth = 6.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(hx2, hy2);
    ctx.stroke();

    ctx.fillStyle = locked ? "#e8e6e0" : dragBlocked ? "#fff0ed" : L.dragging ? "#fdf5e6" : "#fff";
    ctx.strokeStyle = locked ? "#6b6860" : dragBlocked ? "#b83624" : "#1b1b1b";
    ctx.lineWidth = dragBlocked ? 2.4 : 2;
    ctx.beginPath();
    ctx.arc(hx2, hy2, 10.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (etched && !locked && !dragBlocked) root.OA.Plates.handle(ctx, hx, hy, hx2, hy2);

    // Lock pin bar across handle knob while falling, or double stop-bars (||) when drag-blocked
    if (locked) {
      ctx.strokeStyle = "#4c4a44";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(hx2 - 5, hy2);
      ctx.lineTo(hx2 + 5, hy2);
      ctx.moveTo(hx2, hy2 - 4);
      ctx.lineTo(hx2, hy2 + 4);
      ctx.stroke();
    } else if (dragBlocked) {
      ctx.strokeStyle = "#b83624";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(hx2 - 3, hy2 - 4.5);
      ctx.lineTo(hx2 - 3, hy2 + 4.5);
      ctx.moveTo(hx2 + 3, hy2 - 4.5);
      ctx.lineTo(hx2 + 3, hy2 + 4.5);
      ctx.stroke();
    }

    // Seam-join closure marks & tactile magnetic snap preview / lock-in pulse
    const snap = etched && state.won ? null : state.feedback.snapPreview;
    if (snap) {
      if (
        L.dragging &&
        snap.dist > 0.5 &&
        Number.isFinite(snap.x) &&
        Number.isFinite(snap.y)
      ) {
        ctx.save();
        const guideCol = blueprint ? "rgba(33, 92, 146, 0.52)" : "rgba(196, 134, 24, 0.54)";
        const softCol = blueprint ? "rgba(33, 92, 146, 0.24)" : "rgba(196, 134, 24, 0.26)";
        // Subtle tether connecting current lens center to target magnetic snap center
        ctx.strokeStyle = softCol;
        ctx.lineWidth = 1.4;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(L.x, L.y);
        ctx.lineTo(snap.x, snap.y);
        ctx.stroke();

        // Clear ghost target rim ring so player immediately knows releasing will snap flush
        ctx.strokeStyle = guideCol;
        ctx.lineWidth = 1.75;
        ctx.setLineDash([7, 5]);
        ctx.beginPath();
        ctx.arc(snap.x, snap.y, L.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Cardinal alignment ticks on target ring + crisp center reticle
        ctx.lineWidth = 1.6;
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) * 0.5;
          ctx.beginPath();
          ctx.moveTo(snap.x + Math.cos(a) * (L.r - 6), snap.y + Math.sin(a) * (L.r - 6));
          ctx.lineTo(snap.x + Math.cos(a) * (L.r + 3), snap.y + Math.sin(a) * (L.r + 3));
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(snap.x - 5.5, snap.y);
        ctx.lineTo(snap.x + 5.5, snap.y);
        ctx.moveTo(snap.x, snap.y - 5.5);
        ctx.lineTo(snap.x, snap.y + 5.5);
        ctx.stroke();
        ctx.restore();
      } else if (L.dragging && snap.dist <= 0.5) {
        // Subtle warm brass lock-in halo while magnetically settled on an exact alignment
        ctx.save();
        ctx.strokeStyle = blueprint ? "rgba(38, 114, 176, 0.42)" : "rgba(218, 156, 36, 0.48)";
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(L.x, L.y, L.r + 3.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if (snap.stars && snap.stars.length > 0) {
        for (const st of snap.stars) {
          drawSeamJoinMark(ctx, st.x, st.y, st.exact);
        }
      }
      if (snap.goalLandings && snap.goalLandings.length > 0) {
        for (const gl of snap.goalLandings) {
          drawGoalSnapMark(ctx, gl.x, gl.y, snap.dist <= 0.5);
        }
      }
      if (snap.clearPassages && snap.clearPassages.length > 0) {
        for (const cp of snap.clearPassages) {
          drawPassageSnapMark(ctx, cp.x, cp.y, snap.dist <= 0.5);
        }
      }
    }

    // Brief tactile contracting ring + seam ripple right when auto-snap or magnet lock clicks in
    const pulse = state.feedback.snapPulse;
    if (pulse && pulse.age < (pulse.duration || 0.28)) {
      const t = Math.min(1, Math.max(0, pulse.age / (pulse.duration || 0.28)));
      const ease = 1 - (1 - t) * (1 - t);
      const alpha = (1 - t) * 0.58;
      const gx = pulse.fromX + (pulse.x - pulse.fromX) * ease;
      const gy = pulse.fromY + (pulse.y - pulse.fromY) * ease;
      ctx.save();
      ctx.strokeStyle = blueprint
        ? `rgba(36, 110, 172, ${alpha.toFixed(3)})`
        : `rgba(214, 148, 32, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 2.6 * (1 - t * 0.5);
      ctx.beginPath();
      ctx.arc(gx, gy, (pulse.r || L.r) + (1 - ease) * 6, 0, Math.PI * 2);
      ctx.stroke();
      const targets = [
        ...(pulse.stars || []),
        ...(pulse.goalLandings || []),
        ...(pulse.clearPassages || [])
      ];
      for (const pt of targets) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 6 + ease * 16, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore();
  }

  function drawGoalSnapMark(ctx, x, y, exact) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = exact ? "#b87914" : "rgba(184, 121, 20, 0.72)";
    ctx.fillStyle = exact ? "#f0b93a" : "rgba(240, 185, 58, 0.45)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-10, 0);
    ctx.lineTo(10, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(4, 0);
    ctx.lineTo(0, 5);
    ctx.lineTo(-4, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawPassageSnapMark(ctx, x, y, exact) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = exact ? "#1d5b8a" : "rgba(29, 91, 138, 0.72)";
    ctx.lineWidth = exact ? 2.1 : 1.6;
    ctx.beginPath();
    ctx.moveTo(-11, -3);
    ctx.lineTo(-11, 1);
    ctx.lineTo(11, 1);
    ctx.lineTo(11, -3);
    ctx.stroke();
    ctx.restore();
  }

  function drawSeamJoinMark(ctx, x, y, exact) {
    ctx.save();
    ctx.translate(x, y);
    if (exact) {
      // Closed flush seam stitch + small warm star pip
      ctx.strokeStyle = "#1b1b1b";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-7, 0);
      ctx.lineTo(7, 0);
      ctx.stroke();

      ctx.fillStyle = "#e6a825";
      ctx.strokeStyle = "#1b1b1b";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      const r = 5.5;
      for (let i = 0; i < 8; i++) {
        const rad = i % 2 === 0 ? r : r * 0.42;
        const a = (i * Math.PI) / 4;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.strokeStyle = "#c2731a";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Drawn AFTER lens frame, handle and rails so nothing ever occludes the foot-to-ground contact!
   */
  function drawApprentice(ctx, state, level, etched, seconds, still) {
    const p = state.player;
    const blueprint = isBlueprintStyle(level);
    const vis = getVisState(state);
    const isHorizWalk = p.walking && !p.falling;
    const dtTicks = Math.max(0, Math.min(4, (state.tick || 0) - vis.lastTick));
    vis.lastTick = state.tick || 0;

    // The soles belong to the board. Only the coat and upper body lag behind
    // its actual displacement, including the reversal through a convex lens.
    const carrier = !still && !p.walking && !p.falling && p.support?.carriedByLive
      ? p.support.sourceId : null;
    if (carrier != null && vis.actor === p && vis.carrier === carrier) {
      const decay = Math.pow(.82, dtTicks);
      const impulse = state.lens.dragging ? 1 / 28 : 0;
      const trail = (v, delta) => Math.max(-1, Math.min(1, v*decay + delta*impulse));
      vis.vx = trail(vis.vx, p.x - vis.x);
      vis.vy = trail(vis.vy, p.y - vis.y);
    } else {
      vis.vx = vis.vy = 0;
    }
    vis.actor = p;
    vis.carrier = carrier;
    vis.x = p.x;
    vis.y = p.y;

    if (isHorizWalk) {
      vis.walkBlend = Math.min(1, vis.walkBlend + 0.18 * dtTicks);
      vis.stopSettle = 0;
    } else {
      if (vis.wasWalking && !p.falling) {
        vis.stopSettle = 1;
      }
      vis.walkBlend = Math.max(0, vis.walkBlend - 0.22 * dtTicks);
      vis.stopSettle = Math.max(0, vis.stopSettle - 0.14 * dtTicks);
    }
    vis.wasWalking = isHorizWalk;

    ctx.save();
    ctx.translate(p.x, p.y);

    // Subtle platform-coupling ticks under shoes + live-image sole gleam (distinguishes platform vs fixed AND live vs base)
    if (!p.falling && p.support) {
      if (p.support.terrain === "platform") {
        ctx.strokeStyle = blueprint ? "#214e78" : "#8c5c1f";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-9, 2.2);
        ctx.lineTo(-4, 2.2);
        ctx.moveTo(4, 2.2);
        ctx.lineTo(9, 2.2);
        ctx.stroke();
      }
      if (p.support.layer === "live") {
        ctx.strokeStyle = blueprint ? "#2b6ca3" : "#c27c1e";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-2.8, 2.5);
        ctx.lineTo(2.8, 2.5);
        ctx.stroke();
      }
    }

    // Landing settle short lines & slight knee-bend crouch (落脚瞬间用短线或轻微屈膝表示站稳)
    let crouch = 0;
    if (p.landedTimer > 0) {
      const phase = p.landedTimer / 0.22;
      crouch = Math.sin(phase * Math.PI) * 3.6;
      ctx.save();
      ctx.globalAlpha = Math.min(1, phase * 1.3);
      ctx.strokeStyle = "#1b1b1b";
      ctx.lineWidth = 1.6;
      const spread = 11 + (1 - phase) * 5;
      ctx.beginPath();
      ctx.moveTo(-spread - 4, 0.5);
      ctx.lineTo(-spread, 0.5);
      ctx.moveTo(spread, 0.5);
      ctx.lineTo(spread + 4, 0.5);
      ctx.stroke();
      ctx.restore();
    } else if (vis.stopSettle > 0.05) {
      crouch = Math.sin(vis.stopSettle * Math.PI) * 1.2;
    }

    const walkBob = Math.abs(Math.sin(state.tick * 0.28)) * 2.4 * vis.walkBlend;
    const bodyDrop = crouch - walkBob - 1.6*vis.vy + .9*Math.abs(vis.vx);
    const leanX = p.facing * (1.15 * vis.walkBlend + 0.55 * Math.sin(vis.stopSettle * Math.PI)) - 4.5*vis.vx;

    // Subtle vertical descent hairlines while falling
    if (p.falling) {
      ctx.save();
      ctx.strokeStyle = "rgba(27, 27, 27, 0.26)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-9, -38);
      ctx.lineTo(-9, -46);
      ctx.moveTo(9, -35);
      ctx.lineTo(9, -43);
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = "#1b1b1b";
    ctx.strokeStyle = "#1b1b1b";
    ctx.lineWidth = 1.65;

    // Legs (16px stance span; smooth stride start/stop, knee bend on landing, air tuck while falling)
    const swing = Math.sin(state.tick * 0.28) * 5.2 * vis.walkBlend;
    ctx.beginPath();
    if (p.falling) {
      ctx.moveTo(-3, -16);
      ctx.lineTo(-4.5, -7.5);
      ctx.lineTo(-3.5, -1);
      ctx.moveTo(3, -16);
      ctx.lineTo(4.5, -7.5);
      ctx.lineTo(3.5, -1);
    } else if (crouch > 0.45) {
      ctx.moveTo(-3 + leanX * 0.4, -16 + bodyDrop);
      ctx.lineTo(-6.5, -8 + bodyDrop * 0.5);
      ctx.lineTo(-5, 0);
      ctx.moveTo(3 + leanX * 0.4, -16 + bodyDrop);
      ctx.lineTo(6.5, -8 + bodyDrop * 0.5);
      ctx.lineTo(5, 0);
    } else {
      ctx.moveTo(-3 + leanX * 0.5, -16 - walkBob);
      ctx.lineTo(-5 - swing, 0);
      ctx.moveTo(3 + leanX * 0.5, -16 - walkBob);
      ctx.lineTo(5 + swing, 0);
    }
    ctx.stroke();

    if (etched) {
      root.OA.Plates.apprentice(ctx, leanX, bodyDrop, p.facing, p.falling, vis.walkBlend, seconds, vis.vx, vis.vy);
      ctx.restore();
      return;
    }
    // Torso box (width 14, subtle air-flare hem when falling)
    ctx.fillStyle = "#fff";
    if (p.falling) {
      ctx.beginPath();
      ctx.moveTo(-6.5, -34);
      ctx.lineTo(6.5, -34);
      ctx.lineTo(8, -16);
      ctx.lineTo(-8, -16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillRect(-7 + leanX * 0.65, -34 + bodyDrop, 14, 18);
      ctx.strokeRect(-7 + leanX * 0.65, -34 + bodyDrop, 14, 18);
    }

    // Head circle (top at y = -44)
    ctx.beginPath();
    ctx.arc(leanX, -39 + bodyDrop, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Facing dot
    ctx.fillStyle = "#1b1b1b";
    ctx.beginPath();
    ctx.arc(leanX + p.facing * 2.5, -39 + bodyDrop, 1.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawCauseMarker(ctx, x, y, kind) {
    ctx.save();
    ctx.translate(x, y);

    if (kind === "low_ceiling" || kind === "wall" || kind === "high_step") {
      // 压头/碰墙 -> 强调梁底或墙面受阻线（横杠 + 短斜齿，不用大红圈）
      ctx.strokeStyle = "#b83624";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      if (kind === "wall" || kind === "high_step") {
        ctx.moveTo(0, -12);
        ctx.lineTo(0, 12);
        ctx.moveTo(-5, -7);
        ctx.lineTo(0, -12);
        ctx.moveTo(-5, 1);
        ctx.lineTo(0, -4);
        ctx.moveTo(-5, 9);
        ctx.lineTo(0, 4);
      } else {
        ctx.moveTo(-12, 0);
        ctx.lineTo(12, 0);
        ctx.moveTo(-8, 0);
        ctx.lineTo(-4, -5);
        ctx.moveTo(0, 0);
        ctx.lineTo(4, -5);
        ctx.moveTo(8, 0);
        ctx.lineTo(12, -5);
        // Upward clearance chevron below beam
        ctx.moveTo(-5, 7);
        ctx.lineTo(0, 3);
        ctx.lineTo(5, 7);
      }
      ctx.stroke();
    } else {
      // 缺支撑/断口/窄台 -> 强调断口与下坠缺口
      ctx.strokeStyle = "#9e3b24";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-9, -6);
      ctx.lineTo(-9, 2);
      ctx.moveTo(9, -6);
      ctx.lineTo(9, 2);
      // Downward chevron at gap
      ctx.moveTo(-5, 4);
      ctx.lineTo(0, 9);
      ctx.lineTo(5, 4);
      ctx.stroke();
    }

    ctx.restore();
  }

  // The fading circle and hollow figure mark the current pose. The solid
  // apprentice is where the same stow action would actually finish.
  function drawRackComparison(c, preview) {
    if (!preview?.ok) return;
    const {lens, origin, sheet, drop} = preview;
    const p = sheet.player;
    c.save();
    c.strokeStyle = "rgba(106,74,30,.52)";
    c.lineWidth = 2;
    c.setLineDash([10, 9]);
    c.beginPath();
    c.arc(lens.x, lens.y, lens.r, 0, Math.PI * 2);
    c.stroke();
    if (drop) {
      drawDashedApprenticeSilhouette(c, origin.x, origin.y, "#805021", origin.facing);
      if (p.y - origin.y > 64) {
        c.setLineDash([2, 7]);
        c.lineWidth = 3;
        c.lineCap = "round";
        c.strokeStyle = "#af711f";
        c.beginPath();
        c.moveTo(p.x, origin.y+5);
        c.lineTo(p.x, p.y-54);
        c.stroke();
      }
    }
    c.fillStyle = "#904a11";
    c.fillRect(p.x-12,p.y-1,24,5);
    c.fillStyle = "#ffdb7b";
    c.fillRect(p.x-10,p.y,20,2.4);
    c.restore();
  }

  function drawDashedApprenticeSilhouette(ctx, x, y, color, facing = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.75;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(-7, -34, 14, 18);
    ctx.beginPath();
    ctx.arc(0, -39, 5, 0, Math.PI * 2);
    ctx.moveTo(-3, -16);
    ctx.lineTo(-5.5, 0);
    ctx.moveTo(3, -16);
    ctx.lineTo(5.5, 0);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(facing * 2.4, -39, 1.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /**
   * Peeled-paper X-Ray window around a blocked passage doorway:
   * visually reveals the other page's blocking wall/column colliding with the apprentice's ghost silhouette,
   * OR the missing floor / nearby ledge gap on the other page.
   */
  function drawBlockedPassagePeek(ctx, state, level, doorId, alpha = 1, camX = 0) {
    if (!level.backRoom || !root.OA.WorldState.inspectDoorway) return;
    const dw = root.OA.WorldState.inspectDoorway(state, level, doorId);
    if (!dw || dw.bothSidesClear) return;
    const door = dw.door;
    const cx = door.x;
    const cy = door.y - 26;
    const rad = 96;
    const worldW = Optics.getWorldWidth(level);
    const otherLabel = state.room === 0 ? "后景" : "前景";
    const isWallBlock = dw.otherFailureKind === "low_ceiling";

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

    // 1. Peeled-page circular window revealing the other page's live optical geometry
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = "rgba(241, 247, 253, 0.94)";
    ctx.fillRect(cx - rad - 4, cy - rad - 4, rad * 2 + 8, rad * 2 + 8);

    // Other page's real geometry (1x outside lens, L.m inside lens)
    drawInactiveSolidsClipped(
      ctx,
      state,
      level,
      dw.targetRoom,
      isWallBlock ? "rgba(184, 54, 36, 0.16)" : "rgba(33, 89, 121, 0.16)",
      isWallBlock ? "#b83624" : "#1d5680",
      1.85,
      isWallBlock
    );

    // Apprentice projection on the other page
    drawDashedApprenticeSilhouette(
      ctx,
      door.x,
      door.y,
      isWallBlock ? "#b83624" : "#1d5680",
      state.player.facing || 1
    );

    if (isWallBlock) {
      if (dw.otherRimPoint) {
        drawCauseMarker(ctx, dw.otherRimPoint.x, dw.otherRimPoint.y, "low_ceiling");
      }
    } else {
      // Missing support on other page: downward drop arrow beneath empty shoes + alignment vector from nearest other-page ledge
      ctx.strokeStyle = "#b83624";
      ctx.lineWidth = 2.2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(door.x - 12, door.y + 1);
      ctx.lineTo(door.x + 12, door.y + 1);
      ctx.moveTo(door.x, door.y + 4);
      ctx.lineTo(door.x, door.y + 28);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(door.x - 6, door.y + 22);
      ctx.lineTo(door.x, door.y + 29);
      ctx.lineTo(door.x + 6, door.y + 22);
      ctx.stroke();

      if (dw.nearestOtherEdge && Math.hypot(dw.nearestOtherEdge.x - door.x, dw.nearestOtherEdge.y - door.y) > 8) {
        drawHintArrow(ctx, dw.nearestOtherEdge.x, dw.nearestOtherEdge.y, door.x, door.y, "#b83624", 2.1);
      }
    }
    ctx.restore();

    // 2. Crisp double loupe rim + concise 6-char causal badge
    ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "#8e3b30";
    ctx.lineWidth = 2.0;
    ctx.setLineDash([7, 4]);
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    const pillText = isWallBlock ? `${otherLabel}有墙挡着` : `${otherLabel}门口没路`;
    const pillY = cy - rad - 14 < 8 ? cy + rad + 6 : cy - rad - 24;
    drawHintPill(ctx, cx, pillY, pillText, "#8e3b30", "rgba(255, 250, 248, 0.96)", worldW, camX);

    ctx.restore();
  }

  function drawFeedbackOverlays(ctx, state, level, camX = 0, passagePeek = null) {
    const blueprint = isBlueprintStyle(level);
    const okColor = blueprint ? "#214e78" : "#1f6b52";

    // 1. Click / tap response (reachable landing target, unreachable X, or subtle blank-space acknowledgement)
    const rip = state.feedback.clickRipple;
    if (rip) {
      const dur = rip.blank ? 0.35 : 0.75;
      const t = Math.min(1, Math.max(0, rip.age / dur));
      ctx.save();
      if (rip.blank) {
        ctx.globalAlpha = (1 - t) * 0.42;
        ctx.strokeStyle = blueprint ? "#4a7399" : "#78736a";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(rip.x, rip.y, 3 + t * 9, 0, Math.PI * 2);
        ctx.stroke();
      } else if (rip.reachable) {
        const dx = rip.destX !== undefined ? rip.destX : rip.x;
        const dy = rip.destY !== undefined ? rip.destY : rip.y;
        ctx.globalAlpha = Math.max(0, 1 - t);
        ctx.strokeStyle = okColor;
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.arc(dx, dy, 4 + t * 15, 0, Math.PI * 2);
        ctx.stroke();
        // Crisp floor landing tick + downward pointer
        ctx.lineWidth = 2.1;
        ctx.beginPath();
        ctx.moveTo(dx - 8, dy - 1);
        ctx.lineTo(dx + 8, dy - 1);
        ctx.moveTo(dx - 4.5, dy - 9);
        ctx.lineTo(dx, dy - 3.5);
        ctx.lineTo(dx + 4.5, dy - 9);
        ctx.stroke();
      } else {
        // Unreachable click: unmistakable rust-red X + broken ring right at clicked point
        ctx.globalAlpha = Math.max(0, 1 - t * 0.92);
        ctx.strokeStyle = "#b83624";
        ctx.lineWidth = 2.2;
        const s = 5.5;
        ctx.beginPath();
        ctx.moveTo(rip.x - s, rip.y - s);
        ctx.lineTo(rip.x + s, rip.y + s);
        ctx.moveTo(rip.x + s, rip.y - s);
        ctx.lineTo(rip.x - s, rip.y + s);
        ctx.stroke();
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(rip.x, rip.y, 9 + t * 10, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    // 1b. Persistent subtle destination pin while walking on tread
    if (state.player.walking && !state.player.falling && state.player.waypoints && state.player.waypoints.length > 0) {
      const lastWp = state.player.waypoints[state.player.waypoints.length - 1];
      if (lastWp && Math.hypot(lastWp.x - state.player.x, lastWp.y - state.player.y) > 10) {
        ctx.save();
        ctx.globalAlpha = 0.72;
        ctx.strokeStyle = okColor;
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.moveTo(lastWp.x - 6, lastWp.y - 1);
        ctx.lineTo(lastWp.x + 6, lastWp.y - 1);
        ctx.moveTo(lastWp.x - 3.5, lastWp.y - 7.5);
        ctx.lineTo(lastWp.x, lastWp.y - 2.5);
        ctx.lineTo(lastWp.x + 3.5, lastWp.y - 7.5);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 2. Active drop brief edge + landing response (主动下落时在将要迈出的边缘和目标台面短暂回应)
    const cue = state.feedback.dropCue;
    if (cue) {
      const alpha = Math.max(0, 1 - cue.age / 0.85);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = "#1f6b52";
      ctx.lineWidth = 2.2;
      // Departure edge bracket
      const dir = cue.dropX >= cue.edgeX ? 1 : -1;
      ctx.beginPath();
      ctx.moveTo(cue.edgeX - dir * 7, cue.upperY - 2);
      ctx.lineTo(cue.edgeX, cue.upperY - 2);
      ctx.lineTo(cue.edgeX, cue.upperY + 7);
      // Target landing cradle on lower platform
      ctx.moveTo(cue.dropX - 10, cue.landY - 5);
      ctx.lineTo(cue.dropX - 10, cue.landY - 1.5);
      ctx.lineTo(cue.dropX + 10, cue.landY - 1.5);
      ctx.lineTo(cue.dropX + 10, cue.landY - 5);
      ctx.stroke();

      // Subtle vertical drop guide ticks
      ctx.setLineDash([3, 5]);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cue.dropX, cue.upperY + 4);
      ctx.lineTo(cue.dropX, cue.landY - 6);
      ctx.stroke();
      ctx.restore();
    }

    // 2b. Persistent blocked-drop vertical dashed cue (shows exact gap or obstruction beneath the edge)
    const dfc = state.feedback.dropFailCue;
    if (dfc) {
      ctx.save();
      const dir = dfc.dropX >= dfc.edgeX ? 1 : -1;
      ctx.strokeStyle = "#b83624";
      ctx.lineWidth = 2.4;
      // Departure edge lip bracket
      ctx.beginPath();
      ctx.moveTo(dfc.edgeX - dir * 8, dfc.upperY - 2);
      ctx.lineTo(dfc.edgeX, dfc.upperY - 2);
      ctx.lineTo(dfc.edgeX, dfc.upperY + 8);
      ctx.stroke();

      // Persistent vertical dashed fall ray (show short stub if blocked right at the lip)
      const rayEndY = dfc.endY - dfc.upperY < 16 ? dfc.upperY + 22 : dfc.endY;
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(dfc.dropX, dfc.upperY + 2);
      ctx.lineTo(dfc.dropX, rayEndY - 4);
      ctx.stroke();
      ctx.setLineDash([]);

      // End indicator bar at gap/landing/obstruction
      if (dfc.kind === "gap") {
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(dfc.dropX - 10, rayEndY - 4);
        ctx.lineTo(dfc.dropX, rayEndY + 5);
        ctx.lineTo(dfc.dropX + 10, rayEndY - 4);
        ctx.moveTo(dfc.dropX - 14, rayEndY + 2);
        ctx.lineTo(dfc.dropX - 14, rayEndY + 10);
        ctx.moveTo(dfc.dropX + 14, rayEndY + 2);
        ctx.lineTo(dfc.dropX + 14, rayEndY + 10);
        ctx.stroke();
      } else {
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(dfc.dropX - 10, rayEndY);
        ctx.lineTo(dfc.dropX + 10, rayEndY);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Blocked walk / drop marker pointing at exact cause
    const bm = state.feedback.blockedMarker;
    if (bm) {
      drawCauseMarker(ctx, bm.x, bm.y, bm.kind);
    }

    // 4. Drag / stow / passage conflict cause marker + apprentice protection frame
    const conf = state.feedback.conflict;
    const peekDoorId =
      (passagePeek && passagePeek.timer > 0 && passagePeek.doorId) ||
      (conf && conf.blockedPassage && conf.doorId) ||
      null;
    if (peekDoorId) {
      const fade =
        passagePeek && passagePeek.timer > 0 ? Math.min(1, passagePeek.timer / 0.35) : 1;
      drawBlockedPassagePeek(ctx, state, level, peekDoorId, fade, camX);
    }
    if (conf && !conf.blockedPassage) {
      if (conf.highlightPlayer) {
        ctx.save();
        ctx.strokeStyle = "#b83624";
        ctx.lineWidth = 1.9;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(state.player.x - 11, state.player.y - 46, 22, 48);
        ctx.setLineDash([]);
        if (conf.kind === "lack_support") {
          // Highlight protected footing directly beneath shoes
          ctx.lineWidth = 2.8;
          ctx.beginPath();
          ctx.moveTo(state.player.x - 12, state.player.y + 3);
          ctx.lineTo(state.player.x + 12, state.player.y + 3);
          ctx.stroke();
        }
        ctx.restore();
      }
      if (conf.rimPoint) {
        drawCauseMarker(ctx, conf.rimPoint.x, conf.rimPoint.y, conf.kind || "lack_support");
      }
      if (
        conf.breakPoint &&
        (!conf.rimPoint ||
          Math.hypot(conf.breakPoint.x - conf.rimPoint.x, conf.breakPoint.y - conf.rimPoint.y) > 12)
      ) {
        drawCauseMarker(ctx, conf.breakPoint.x, conf.breakPoint.y, "lack_support");
      }
    }

    // 5. Repeated same-class failure: restrained local pulse at the exact geometric cause
    const rc = state.feedback.repeatCue;
    if (rc && Number.isFinite(rc.x) && Number.isFinite(rc.y)) {
      const dur = rc.duration || 1.85;
      const p = Math.min(1, Math.max(0, (rc.age || 0) / dur));
      const wave = Math.abs(Math.sin(p * Math.PI * 3));
      const alpha = Math.pow(wave, 0.72) * (1 - p * 0.65) * 0.85;
      if (alpha > 0.04) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = "#b83624";
        ctx.fillStyle = "rgba(184, 54, 36, 0.10)";
        const expand = 4 + wave * 6;
        if (rc.kind === "low_ceiling") {
          ctx.lineWidth = 3.0;
          ctx.beginPath();
          ctx.moveTo(rc.x - 16 - expand * 0.5, rc.y);
          ctx.lineTo(rc.x + 16 + expand * 0.5, rc.y);
          ctx.stroke();
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(rc.x - 12, rc.y - 4);
          ctx.lineTo(rc.x + 12, rc.y - 4);
          ctx.moveTo(rc.x - 6, rc.y + 8 + wave * 2);
          ctx.lineTo(rc.x, rc.y + 3 + wave * 2);
          ctx.lineTo(rc.x + 6, rc.y + 8 + wave * 2);
          ctx.stroke();
        } else if (rc.kind === "wall" || rc.kind === "high_step") {
          ctx.lineWidth = 3.0;
          ctx.beginPath();
          ctx.moveTo(rc.x, rc.y - 16 - expand * 0.5);
          ctx.lineTo(rc.x, rc.y + 16 + expand * 0.5);
          ctx.stroke();
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(rc.x, rc.y, 10 + expand, 0, Math.PI * 2);
          ctx.stroke();
        } else if (rc.kind === "blocked_passage") {
          ctx.lineWidth = 2.4;
          ctx.strokeRect(rc.x - 17 - expand * 0.3, rc.y - 50 - expand * 0.3, 34 + expand * 0.6, 50 + expand * 0.3);
        } else {
          // gap / lack_support: highlight the missing footing or break edge locally
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.moveTo(rc.x - 14 - expand * 0.4, rc.y - 5);
          ctx.lineTo(rc.x - 14 - expand * 0.4, rc.y + 3);
          ctx.lineTo(rc.x - 6, rc.y + 3);
          ctx.moveTo(rc.x + 14 + expand * 0.4, rc.y - 5);
          ctx.lineTo(rc.x + 14 + expand * 0.4, rc.y + 3);
          ctx.lineTo(rc.x + 6, rc.y + 3);
          ctx.stroke();
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(rc.x, rc.y + 1, 11 + expand, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  function drawArmPreview(ctx, state, armPreview, level) {
    if (!armPreview || !state.lens.inRack || state.player.falling) return;
    const previewM = armPreview.m !== undefined ? armPreview.m : state.lens.m;
    const blueprint = isBlueprintStyle(level);
    ctx.save();
    ctx.strokeStyle = blueprint
      ? previewM < 1
        ? "rgba(33, 78, 120, 0.62)"
        : "rgba(22, 32, 42, 0.52)"
      : "rgba(31, 107, 82, 0.62)";
    ctx.fillStyle = blueprint
      ? previewM < 1
        ? "rgba(220, 236, 250, 0.25)"
        : "rgba(235, 241, 247, 0.24)"
      : "rgba(247, 243, 232, 0.26)";
    if (armPreview.blocked) {
      ctx.strokeStyle = "#a63b2c";
      ctx.fillStyle = "rgba(192, 83, 50, 0.07)";
    }
    ctx.lineWidth = armPreview.holding ? 2.6 : 1.8;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.arc(armPreview.x, armPreview.y, state.lens.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    if (armPreview.blocked) {
      ctx.translate(armPreview.x, armPreview.y);
      ctx.rotate(Math.PI / 4);
      ctx.translate(-armPreview.x, -armPreview.y);
    }
    ctx.beginPath();
    ctx.moveTo(armPreview.x - 6, armPreview.y);
    ctx.lineTo(armPreview.x + 6, armPreview.y);
    ctx.moveTo(armPreview.x, armPreview.y - 6);
    ctx.lineTo(armPreview.x, armPreview.y + 6);
    ctx.stroke();
    ctx.restore();
    for (const seam of armPreview.joins || []) drawSeamJoinMark(ctx, seam.x, seam.y, true);
  }

  /**
   * Optional visual action guide rendered when the player requests visual hint assistance (or opens Layer 3).
   * Supports lens placement/drag circles + directional drag vectors, walk/drop/door target pins,
   * handle stow callouts, and off-screen camera-edge arrows. Never alters geometry or collision.
   */
  function drawHintArrow(ctx, x1, y1, x2, y2, color, width = 2.2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    if (dist < 16) return;
    const ux = dx / dist;
    const uy = dy / dist;
    const sx = x1 + ux * 12;
    const sy = y1 + uy * 12;
    const ex = x2 - ux * 14;
    const ey = y2 - uy * 14;
    if (Math.hypot(ex - sx, ey - sy) < 6) return;

    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    ctx.setLineDash([]);

    const headLen = 9;
    const ang = Math.atan2(dy, dx);
    ctx.beginPath();
    ctx.moveTo(x2 - ux * 8, y2 - uy * 8);
    ctx.lineTo(x2 - ux * 8 - Math.cos(ang - 0.45) * headLen, y2 - uy * 8 - Math.sin(ang - 0.45) * headLen);
    ctx.lineTo(x2 - ux * 8 - Math.cos(ang + 0.45) * headLen, y2 - uy * 8 - Math.sin(ang + 0.45) * headLen);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawHintPill(ctx, x, y, label, stroke, tagBg, worldW, camX = 0) {
    if (!label) return;
    ctx.save();
    ctx.font = 'bold 12px "Microsoft YaHei", sans-serif';
    const tw = ctx.measureText(label).width + 16;
    const minX = x >= camX && x <= camX + W ? camX + 8 : 8;
    const maxX = x >= camX && x <= camX + W ? camX + W - tw - 8 : worldW - tw - 8;
    const tx = Math.max(minX, Math.min(maxX, x - tw * 0.5));
    const ty = Math.max(8, Math.min(H - 28, y));
    ctx.fillStyle = tagBg;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.3;
    ctx.fillRect(tx, ty, tw, 22);
    ctx.strokeRect(tx, ty, tw, 22);
    ctx.fillStyle = stroke;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, tx + tw * 0.5, ty + 11.5);
    ctx.restore();
  }

  function drawHintSpot(ctx, state, hintGuide, level, camX = 0, hintOpts = null) {
    if (!hintGuide || state.won || state.player.falling) return;
    const spot = hintGuide.x !== undefined ? hintGuide : hintGuide.spot || null;
    const walkSpot = hintGuide.walkSpot || null;
    const uiTarget = hintGuide.uiTarget || null;
    const armed = !!(hintOpts && hintOpts.armed);
    const cameraPanning = !!(hintOpts && hintOpts.cameraPanning);
    const blueprint = isBlueprintStyle(level);
    const worldW = Optics.getWorldWidth(level);
    const r = state.lens ? state.lens.r : 200;
    const stroke = blueprint ? "rgba(33, 78, 120, 0.84)" : "rgba(31, 107, 82, 0.84)";
    const walkStroke = blueprint ? "rgba(24, 98, 138, 0.9)" : "rgba(180, 98, 22, 0.92)";
    const fill = blueprint ? "rgba(180, 214, 246, 0.15)" : "rgba(218, 240, 228, 0.18)";
    const tagBg = blueprint ? "rgba(248, 251, 255, 0.95)" : "rgba(255, 253, 247, 0.95)";
    const pulse = 0.5 + 0.5 * Math.sin((state.tick || 0) * 0.12);

    ctx.save();

    // 1. Lens placement or drag destination circle + live directional drag vector
    if (spot) {
      const sameLensActive =
        !state.lens.inRack && (spot.m === undefined || Math.abs((state.lens.m || 1) - spot.m) < 0.1);
      const lensVisibleOnScreen =
        sameLensActive && state.lens.x + r >= camX + 28 && state.lens.x - r <= camX + W - 28;
      const needsRackAction =
        !!uiTarget &&
        (uiTarget === "rack-arm" ||
          uiTarget === "lens-2" ||
          uiTarget === "lens-0.5" ||
          uiTarget.startsWith("socket:"));
      const isDrag =
        sameLensActive &&
        lensVisibleOnScreen &&
        !needsRackAction &&
        Math.hypot(state.lens.x - spot.x, state.lens.y - spot.y) > 12;

      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2.1;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      if (isDrag) {
        drawHintArrow(ctx, state.lens.x, state.lens.y, spot.x, spot.y, stroke, 2.4);
      }

      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, 8 + pulse * 3, 0, Math.PI * 2);
      ctx.moveTo(spot.x - 12, spot.y);
      ctx.lineTo(spot.x + 12, spot.y);
      ctx.moveTo(spot.x, spot.y - 12);
      ctx.lineTo(spot.x, spot.y + 12);
      ctx.stroke();
      ctx.fillStyle = stroke;
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, 3.2, 0, Math.PI * 2);
      ctx.fill();

      const hasDual = Array.isArray(level && level.lensOptions) && level.lensOptions.length > 1 && spot.m !== undefined;
      const lensName = hasDual ? (spot.m < 1 ? "×½ 凹镜" : "×2 凸镜") : "圆镜";
      const wrongLensMounted = !state.lens.inRack && spot.m !== undefined && Math.abs((state.lens.m || 1) - spot.m) >= 0.1;
      let label;
      if (isDrag) {
        label = `把${lensName}拖到此圆心`;
      } else if (state.lens.inRack) {
        label = armed ? `点此圆心放置${lensName}` : `先点栏内按钮取镜，再点此放置`;
      } else if (wrongLensMounted) {
        label = `先点栏内「${lensName}」换镜，再点此放置`;
      } else if (!lensVisibleOnScreen || needsRackAction) {
        label = `先点栏内按钮取镜，再点此放置`;
      } else {
        label = `目标${lensName}中心`;
      }
      const ty = spot.y + 42 > H ? spot.y - 36 : spot.y + 14;
      drawHintPill(ctx, spot.x, ty, label, stroke, tagBg, worldW, camX);
    }

    // 2. Walk / board / active-drop / passage / goal target pin
    if (walkSpot) {
      drawHintArrow(ctx, state.player.x, state.player.y - 14, walkSpot.x, walkSpot.y - 8, walkStroke, 2.0);
      ctx.strokeStyle = walkStroke;
      ctx.fillStyle = blueprint ? "rgba(180, 220, 248, 0.24)" : "rgba(255, 226, 176, 0.28)";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(walkSpot.x, walkSpot.y - 4, 12 + pulse * 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = walkStroke;
      ctx.beginPath();
      ctx.arc(walkSpot.x, walkSpot.y - 4, 4.2, 0, Math.PI * 2);
      ctx.fill();

      const wy = walkSpot.y - 38 < 10 ? walkSpot.y + 12 : walkSpot.y - 36;
      drawHintPill(ctx, walkSpot.x, wy, walkSpot.label || "点击此处", walkStroke, tagBg, worldW, camX);
    }

    // 3. Handle stow callout when the next step is stowing the mounted lens
    if (uiTarget === "rack" && !state.lens.inRack) {
      const ang = Math.PI * 0.25;
      const hx = state.lens.x + Math.cos(ang) * (state.lens.r + 36);
      const hy = state.lens.y + Math.sin(ang) * (state.lens.r + 36);
      if (hx >= camX + 16 && hx <= camX + W - 16 && hy >= 12 && hy <= H - 12) {
        ctx.strokeStyle = walkStroke;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(hx, hy, 16 + pulse * 3.5, 0, Math.PI * 2);
        ctx.stroke();
        drawHintPill(ctx, hx, hy + 18 > H - 26 ? hy - 38 : hy + 18, "轻点镜柄收镜（或顶栏回架收镜）", walkStroke, tagBg, worldW, camX);
      }
    }

    // 4. Off-screen camera edge pointer on wide levels (wait until camera pan settles so it never flashes)
    const focusPt = spot || walkSpot;
    if (!cameraPanning && focusPt && (focusPt.x < camX + 24 || focusPt.x > camX + W - 24)) {
      const onLeft = focusPt.x < camX + 24;
      const edgeX = onLeft ? camX + 86 : camX + W - 86;
      const edgeY = Math.max(46, Math.min(H - 46, focusPt.y));
      drawHintPill(
        ctx,
        edgeX,
        edgeY - 11,
        onLeft ? "◀ 建议操作位置在左侧" : "建议操作位置在右侧 ▶",
        walkStroke,
        tagBg,
        worldW,
        camX
      );
    }

    ctx.restore();
  }

  function drawDebugOverlayWorld(ctx, state) {
    const zones = Optics.getDebugOpticalZones(state.lens, state.stamp);
    const g = state.navGraph;

    ctx.save();

    if (zones.blindRing) {
      ctx.strokeStyle = "rgba(184, 54, 36, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(zones.blindRing.x, zones.blindRing.y, zones.blindRing.rInner, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (g && g.blockedIntervals) {
      ctx.strokeStyle = "#d93025";
      ctx.lineWidth = 4;
      for (const b of g.blockedIntervals) {
        ctx.beginPath();
        ctx.moveTo(b.x1, b.y);
        ctx.lineTo(b.x2, b.y);
        ctx.stroke();
      }
    }

    if (g && g.nodes) {
      for (const n of g.nodes) {
        ctx.strokeStyle = "rgba(24, 148, 72, 0.45)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(n.sx1, n.y);
        ctx.lineTo(n.sx2, n.y);
        ctx.stroke();

        ctx.strokeStyle = "#189448";
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(n.fx1, n.y);
        ctx.lineTo(n.fx2, n.y);
        ctx.stroke();

        ctx.fillStyle = "#0e5e2d";
        ctx.font = "10px Consolas, monospace";
        ctx.textAlign = "center";
        ctx.fillText(`N${n.id}[${Math.round(n.sx1)}..${Math.round(n.sx2)}]`, (n.sx1 + n.sx2) * 0.5, n.y - 6);
      }

      ctx.strokeStyle = "#0088cc";
      ctx.lineWidth = 2;
      for (const n of g.nodes) {
        for (const e of n.edges) {
          if (e.to > n.id) {
            ctx.beginPath();
            ctx.moveTo(e.joinX, n.y - 8);
            ctx.lineTo(e.joinX, g.nodes[e.to].y + 8);
            ctx.stroke();
          }
        }
      }
    }

    // Apprentice Clearance Box (16 x 46)
    ctx.strokeStyle = "#1d4e89";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(state.player.x - 8, state.player.y - 46, 16, 46);
    ctx.restore();
  }

  function drawDebugOverlayHud(ctx, state, level, pointer, camX = 0, playtestStat = null) {
    const worldPtrX = (pointer ? pointer.x : 0) + camX;
    const worldPtrY = pointer ? pointer.y : 0;
    const mapped = Optics.screenToBase(worldPtrX, worldPtrY, state.lens, state.stamp);
    const sup = state.player.support;
    const supText = state.player.falling
      ? "FALLING (LENS LOCKED)"
      : sup
      ? `${sup.terrain.toUpperCase()}@${sup.layer}[${sup.sourceId}]${sup.carriedByLive ? " (CARRIED)" : ""}`
      : "NONE";
    const worldW = Optics.getWorldWidth(level);
    const lines = [
      `DEBUG (G) | Level: ${level.id} (${worldW}x${H}) | CamX: ${Math.round(camX)} | Room: ${state.room} | Layer: ${mapped.layer} (${mapped.effM}x)`,
      `Mouse View: (${Math.round(pointer ? pointer.x : 0)}, ${Math.round(worldPtrY)}) -> World: (${Math.round(worldPtrX)}, ${Math.round(worldPtrY)}) -> Base: (${Math.round(mapped.x)}, ${Math.round(mapped.y)})`,
      `Lens: ${state.lens.inRack ? "IN RACK" : `mount=${state.lens.mountId} L=(${state.lens.x.toFixed(1)}, ${state.lens.y.toFixed(1)}) R=${state.lens.r} M=${state.lens.m}`}`,
      `Player: (${state.player.x.toFixed(1)}, ${state.player.y.toFixed(1)}) | Support: ${supText}`,
      `Snap: ${
        state.feedback.snapPreview
          ? `dist=${state.feedback.snapPreview.dist.toFixed(1)}px seams=${state.feedback.snapPreview.stars.length}`
          : "none"
      } | Conflict: ${state.feedback.conflict ? state.feedback.conflict.reason : "none"}`
    ];
    if (playtestStat) {
      const topFail = (playtestStat.fails || [])[0];
      lines.push(
        `Playtest Local: time=${Math.round(playtestStat.activeSec || 0)}s best=${
          playtestStat.bestClearSec != null ? Math.round(playtestStat.bestClearSec) + "s" : "-"
        } undo=${playtestStat.undos || 0} reset=${playtestStat.resets || 0} hint=${playtestStat.hintOpens || 0}(L${
          playtestStat.maxHintLayer || 0
        })${topFail ? ` topFail=${topFail.kind}@(${topFail.x},${topFail.y})x${topFail.count}` : ""}`
      );
    }

    ctx.save();
    ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
    ctx.strokeStyle = "#1b1b1b";
    ctx.lineWidth = 1;
    const boxW = playtestStat ? 810 : 760;
    const boxH = 12 + lines.length * 16;
    ctx.fillRect(10, 10, boxW, boxH);
    ctx.strokeRect(10, 10, boxW, boxH);

    ctx.fillStyle = "#1b1b1b";
    ctx.font = "11.5px Consolas, monospace";
    ctx.textAlign = "left";
    lines.forEach((txt, i) => {
      ctx.fillText(txt, 18, 26 + i * 16);
    });
    ctx.restore();
  }

  /**
   * Restrained sketchbook corner scuffs & left binding stitches for Chapter 2 (DESIGN_SPEC v3.2).
   * Kept strictly in outer margins/corners so gameplay lines, treads, and rims stay crisp single strokes.
   */
  function drawPencilPageCorners(ctx) {
    ctx.save();
    // Stitched binding ticks along far-left sketchbook margin
    ctx.strokeStyle = "rgba(92, 74, 48, 0.26)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(9, H);
    ctx.stroke();
    ctx.fillStyle = "rgba(110, 82, 46, 0.38)";
    for (let y = 45; y < H; y += 90) {
      ctx.fillRect(2, y - 2, 10, 3.5);
    }

    // Soft graphite corner smudges / faint re-stroke arcs (no scenery, no stars, no hints)
    ctx.strokeStyle = "rgba(68, 60, 48, 0.11)";
    ctx.lineWidth = 1.1;
    ctx.lineCap = "round";
    ctx.beginPath();
    // Top-right corner
    ctx.moveTo(W - 95, 18);
    ctx.lineTo(W - 52, 12);
    ctx.moveTo(W - 86, 28);
    ctx.lineTo(W - 42, 20);
    // Bottom-left corner
    ctx.moveTo(28, H - 18);
    ctx.lineTo(92, H - 24);
    ctx.moveTo(34, H - 12);
    ctx.lineTo(76, H - 16);
    // Top-left corner
    ctx.moveTo(28, 18);
    ctx.lineTo(74, 15);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Ultra-faint concentric optical glass reticle drawn inside Chapter 3 lenses (behind all solids/contours).
   * Runs inside the scaled lens transform, so line widths are compensated by 1/|m|.
   */
  function drawBlueprintLensReticle(ctx, L) {
    const inv = Math.abs(L.m) > 1e-4 ? 1 / Math.abs(L.m) : 1;
    const r = L.r * inv;
    ctx.save();
    ctx.strokeStyle = "rgba(104, 150, 194, 0.18)";
    ctx.lineWidth = 0.9 * inv;
    for (const frac of [0.34, 0.66]) {
      ctx.beginPath();
      ctx.arc(L.x, L.y, r * frac, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(104, 150, 194, 0.22)";
    ctx.setLineDash([5 * inv, 6 * inv]);
    ctx.beginPath();
    ctx.moveTo(L.x - r, L.y);
    ctx.lineTo(L.x + r, L.y);
    ctx.moveTo(L.x, L.y - r);
    ctx.lineTo(L.x, L.y + r);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Chapter 3 steel-blue precision drafting skeleton + anchored optical physics formulas.
   * Inspired by A-几何图纸.png: restrained sweeping light-blue arcs, faint translucent wash ribbon,
   * quiet concentric target, crisp margin scales, +/• construction nodes, and sharp italic-serif
   * formulas anchored directly to nodes (strictly behind solids, zero fake walkable lines).
   */
  function drawBlueprintDraftingLayer(ctx, level, camX) {
    const key = level && (level.editorSourceKey || level.key || level.id);
    const arcInk = "rgba(104, 150, 194, 0.24)";
    const scaleInk = "rgba(88, 134, 178, 0.42)";
    const nodeBlue = "rgba(74, 128, 180, 0.68)";
    const formulaInk = "rgba(44, 92, 138, 0.72)";
    const subFormulaInk = "rgba(68, 118, 166, 0.52)";
    const mathFont = 'italic 16px "Cambria Math", "STIX Two Math", "Times New Roman", Georgia, serif';
    const smallMath = 'italic 13px "Cambria Math", "STIX Two Math", "Times New Roman", Georgia, serif';
    const tinyMath = 'italic 11.5px "Cambria Math", "STIX Two Math", "Times New Roman", Georgia, serif';

    function drawCross(x, y, size = 4.5) {
      ctx.save();
      ctx.strokeStyle = nodeBlue;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - size, y);
      ctx.lineTo(x + size, y);
      ctx.moveTo(x, y - size);
      ctx.lineTo(x, y + size);
      ctx.stroke();
      ctx.restore();
    }

    function drawNodeDot(x, y, r = 2.6) {
      ctx.save();
      ctx.fillStyle = nodeBlue;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function drawConcentricTarget(cx, cy, radii) {
      ctx.save();
      ctx.strokeStyle = "rgba(104, 150, 194, 0.22)";
      ctx.lineWidth = 0.95;
      for (const rr of radii) {
        ctx.beginPath();
        ctx.arc(cx, cy, rr, 0, Math.PI * 2);
        ctx.stroke();
      }
      const span = radii[radii.length - 1] + 22;
      ctx.strokeStyle = "rgba(104, 150, 194, 0.28)";
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(cx - span, cy);
      ctx.lineTo(cx + span, cy);
      ctx.moveTo(cx, cy - span * 0.85);
      ctx.lineTo(cx, cy + span * 0.85);
      ctx.stroke();
      ctx.setLineDash([]);
      drawCross(cx, cy, 5);
      ctx.restore();
    }

    function drawScaleBar(x, y, len, vertical, ticks = 6) {
      ctx.save();
      ctx.strokeStyle = scaleInk;
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (vertical) {
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + len);
        for (let i = 0; i <= ticks; i++) {
          const ty = y + (len * i) / ticks;
          const tw = i === 0 || i === ticks || i === Math.floor(ticks / 2) ? 6.5 : 4;
          ctx.moveTo(x, ty);
          ctx.lineTo(x + tw, ty);
        }
      } else {
        ctx.moveTo(x, y);
        ctx.lineTo(x + len, y);
        for (let i = 0; i <= ticks; i++) {
          const tx = x + (len * i) / ticks;
          const th = i === 0 || i === ticks || i === Math.floor(ticks / 2) ? 6.5 : 4;
          ctx.moveTo(tx, y);
          ctx.lineTo(tx, y - th);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    function drawArcLine(cx, cy, r, a1, a2, dashed = false) {
      ctx.save();
      ctx.strokeStyle = arcInk;
      ctx.lineWidth = 1;
      if (dashed) ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(cx, cy, r, a1, a2, false);
      ctx.stroke();
      ctx.restore();
    }

    function drawMiniLensIcon(cx, cy, convex, h) {
      const hh = h * 0.5;
      ctx.save();
      ctx.strokeStyle = formulaInk;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      if (convex) {
        ctx.moveTo(cx, cy - hh);
        ctx.quadraticCurveTo(cx + 3.6, cy, cx, cy + hh);
        ctx.quadraticCurveTo(cx - 3.6, cy, cx, cy - hh);
      } else {
        ctx.moveTo(cx - 3.8, cy - hh);
        ctx.lineTo(cx + 3.8, cy - hh);
        ctx.quadraticCurveTo(cx + 1.2, cy, cx + 3.8, cy + hh);
        ctx.lineTo(cx - 3.8, cy + hh);
        ctx.quadraticCurveTo(cx - 1.2, cy, cx - 3.8, cy - hh);
      }
      ctx.stroke();
      ctx.restore();
    }

    function drawFrac(num, den, cx, midY, w) {
      ctx.fillStyle = formulaInk;
      ctx.strokeStyle = formulaInk;
      ctx.lineWidth = 1;
      ctx.font = smallMath;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(num, cx, midY - 2);
      ctx.textBaseline = "top";
      ctx.fillText(den, cx, midY + 2);
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.5, midY);
      ctx.lineTo(cx + w * 0.5, midY);
      ctx.stroke();
    }

    function drawCalloutAnchor(nx, ny, tx, ty, dot = true) {
      ctx.save();
      ctx.strokeStyle = "rgba(88, 134, 178, 0.34)";
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(nx, ny);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      if (dot) drawNodeDot(nx, ny, 2.7);
      else drawCross(nx, ny, 4.5);
      ctx.restore();
    }

    function drawFormula(kind, x, y, anchor) {
      ctx.save();
      if (anchor) {
        drawCalloutAnchor(anchor.x, anchor.y, anchor.lx ?? x, anchor.ly ?? y, anchor.dot !== false);
      }
      ctx.translate(x, y);
      ctx.fillStyle = formulaInk;
      ctx.strokeStyle = formulaInk;

      if (kind === "gauss") {
        // 1/u + 1/v = 1/f
        drawFrac("1", "u", -40, 0, 14);
        ctx.font = mathFont;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("+", -21, 0);
        drawFrac("1", "v", -2, 0, 14);
        ctx.font = mathFont;
        ctx.textBaseline = "middle";
        ctx.fillText("=", 18, 0);
        drawFrac("1", "f", 38, 0, 14);
      } else if (kind === "focal-signs") {
        // Sleek () f > 0 · )( f < 0
        drawMiniLensIcon(-52, 0, true, 14);
        ctx.font = smallMath;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText("f > 0", -42, 0);
        ctx.fillStyle = subFormulaInk;
        ctx.fillText("·", -3, 0);
        drawMiniLensIcon(14, 0, false, 14);
        ctx.fillStyle = formulaInk;
        ctx.fillText("f < 0", 24, 0);
      } else if (kind === "magnification") {
        // m = h'/h = -v/u
        ctx.font = mathFont;
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText("m = ", -24, 0);
        drawFrac("h′", "h", -14, 0, 15);
        ctx.font = mathFont;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("= −", 10, 0);
        drawFrac("v", "u", 32, 0, 15);
      } else if (kind === "dual-m") {
        // m = -v/u  and  m₁ · m₂ = 1
        ctx.font = mathFont;
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText("m = −", -4, 0);
        drawFrac("v", "u", 10, 0, 15);
        ctx.fillStyle = subFormulaInk;
        ctx.font = tinyMath;
        ctx.textAlign = "center";
        ctx.fillText("m₁ = 2 ,  m₂ = ½   ( m₁m₂ = 1 )", 6, 22);
      } else if (kind === "snell") {
        // n₁ sin θ₁ = n₂ sin θ₂
        ctx.font = mathFont;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("n₁ sin θ₁ = n₂ sin θ₂", 0, 0);
      } else if (kind === "homothety") {
        // p' = L + m (p - L)
        ctx.font = mathFont;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("p′ = L + m ( p − L )", 0, 0);
      } else if (kind === "lensmaker") {
        // 1/f = (n - 1)(1/R₁ - 1/R₂) measured dynamically
        const parts = [
          { kind: "frac", num: "1", den: "f", w: 13 },
          { kind: "text", s: " = (n − 1) " },
          { kind: "paren", s: "(" },
          { kind: "frac", num: "1", den: "R₁", w: 19 },
          { kind: "text", s: " − " },
          { kind: "frac", num: "1", den: "R₂", w: 19 },
          { kind: "paren", s: ")" }
        ];
        let total = 0;
        for (const p of parts) {
          if (p.kind === "frac") p.adv = p.w + 4;
          else if (p.kind === "paren") {
            ctx.font = '21px "Cambria Math", "Times New Roman", Georgia, serif';
            p.adv = ctx.measureText(p.s).width + 2;
          } else {
            ctx.font = smallMath;
            p.adv = ctx.measureText(p.s).width;
          }
          total += p.adv;
        }
        let cx = -total * 0.5;
        for (const p of parts) {
          if (p.kind === "frac") {
            drawFrac(p.num, p.den, cx + p.adv * 0.5, 0, p.w);
          } else if (p.kind === "paren") {
            ctx.fillStyle = formulaInk;
            ctx.font = '21px "Cambria Math", "Times New Roman", Georgia, serif';
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(p.s, cx + p.adv * 0.5, 0.5);
          } else {
            ctx.fillStyle = formulaInk;
            ctx.font = smallMath;
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            ctx.fillText(p.s, cx, 0);
          }
          cx += p.adv;
        }
      }
      ctx.restore();
    }

    ctx.save();
    if (key === "halfway-lift" || key === "3-1-lift") {
      // Quiet margin ticks + 2 edge-margin optical formulas (cool negative space stays open)
      drawScaleBar(34, 445, 96, true, 6);
      drawScaleBar(1880, 42, 92, false, 6);
      drawFormula("gauss", 688, 52, null);
      drawFormula("dual-m", 700, 628, null);
    } else if (key === "paper-reverse" || key === "3-2-paper") {
      drawScaleBar(34, 515, 96, true, 6);
      drawScaleBar(1885, 42, 92, false, 6);
      drawFormula("gauss", 260, 62, null);
      drawFormula("focal-signs", 1555, 622, null);
    } else if (key === "last-page" || key === "3-3-finale") {
      drawScaleBar(22, 475, 92, true, 6);
      drawScaleBar(1790, 684, 92, false, 6);
      drawFormula("gauss", 430, 64, null);
      drawFormula("dual-m", 835, 630, null);
    } else {
      drawScaleBar(34, 495, 92, true, 6);
      drawScaleBar(1150, 42, 92, false, 6);
      drawFormula("gauss", 220, 64, null);
      drawFormula("magnification", 1060, 628, null);
    }
    ctx.restore();
    void camX;
  }

  function drawOverviewPlayerLocator(ctx, state, level, zoom, pulsePhase = 0) {
    const p = state.player;
    const blueprint = isBlueprintStyle(level);
    const invZ = 1 / Math.max(0.35, zoom);
    const accent = blueprint ? "#1d5b8a" : "#9c621d";
    const cy = p.y - 22;
    const baseR = 25 * Math.min(1.55, Math.max(1, invZ * 0.88));
    const wave = 0.5 + 0.5 * Math.sin(pulsePhase * 3.1);

    ctx.save();
    // Subtle outer pulse ring around apprentice
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.24 + 0.2 * (1 - wave);
    ctx.lineWidth = 1.4 * invZ;
    ctx.beginPath();
    ctx.arc(p.x, cy, baseR + wave * 9 * invZ, 0, Math.PI * 2);
    ctx.stroke();

    // Crisp restrained inner circle + short architectural callout pin above head
    ctx.globalAlpha = 0.84;
    ctx.lineWidth = 1.75 * invZ;
    ctx.setLineDash([4 * invZ, 3 * invZ]);
    ctx.beginPath();
    ctx.arc(p.x, cy, baseR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    const pinTop = Math.max(18, cy - baseR - 22 * invZ);
    ctx.lineWidth = 1.4 * invZ;
    ctx.beginPath();
    ctx.moveTo(p.x, cy - baseR - 2 * invZ);
    ctx.lineTo(p.x, pinTop);
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(p.x, pinTop, 3.4 * invZ, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawPlateTitle(ctx, level, margin, opacity) {
    if (margin < 34 || opacity <= 0) return;
    const name = level.title.replace(/^\d-\d\s*/, "");
    const plateNo = level.title.slice(0, 3).replace("-", " · ");
    const center = W / 2, tall = margin > 93;
    const y = margin * (tall ? .62 : .53);
    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.fillStyle = "#433220";
    ctx.font = (tall ? "34px" : "25px") + ' "Songti SC","STSong","SimSun",serif';
    const title = Array.from(name).join(" ");
    ctx.fillText(title, center, y);
    const offset = ctx.measureText(title).width / 2 + 30;
    ctx.lineWidth = 1;
    ctx.fillStyle = ctx.strokeStyle = "#a27a40";
    for (const dir of [-1, 1]) {
      const x = center + dir * offset;
      ctx.beginPath();
      ctx.moveTo(x, y); ctx.lineTo(x + dir * 90, y); ctx.stroke();
      ctx.save();ctx.translate(x, y);ctx.rotate(Math.PI/4);
      ctx.fillRect(-3, -3, 6, 6);ctx.restore();
    }
    if (tall) {
      ctx.font = "17px Georgia,serif";
      ctx.fillText(plateNo, center, y - 40);
    }
    ctx.restore();
  }

  // All pigment and extra edge work is display-only. Every stroke stays inside
  // the same solid and the same optical transform as its tread.
  function printEdges(c, stage, zoom, strength) {
    if (strength <= 0) return;
    const k = 1 / Math.min(1, zoom);
    c.save();
    c.globalAlpha *= strength;
    for (const r of stage.solids) {
      if (r.disabled || r.nonWalkable || r.h > 52 || r.w < 40 || r.h < 6) continue;
      c.fillStyle = "rgba(29,26,23,.46)";
      c.fillRect(r.x, r.y, r.w, 1.45 * k);
      c.fillStyle = r.terrain === "platform" ? "rgba(255,225,146,.49)" : "rgba(255,249,217,.32)";
      c.fillRect(r.x + 1.2, r.y + 1.52 * k, r.w - 2.4, 1.11 * k);
    }
    c.restore();
  }

  function washSurface(w, h) {
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    return cv;
  }

  // A wet edge advances from the actual feet (a projected door may be hundreds
  // of points from its original position). Make one stable field per impression.
  const washes = new WeakMap();
  function beginWash(q, player) {
    const x0 = player.x, y0 = player.y, width = q.w;
    const small = root.innerWidth < 960;
    const w = Math.ceil(width / (small ? 4.3 : 3)), h = Math.round(w * H / width);
    const mask = washSurface(w, h), m = mask.getContext("2d");
    const im = m.createImageData(w, h), wet = new Float32Array(w * h);
    const image = washSurface(width, H), d = image.getContext("2d");
    const grain = new Float32Array(128 * 128);
    let seed = 1009 + q.assets.ch * 3037;
    for (let i = 0; i < grain.length; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      grain[i] = seed / 4294967296 - .5;
    }
    function noise(x, y) {
      const i = Math.floor(x), j = Math.floor(y), u = x-i, v = y-j;
      const a = (j & 127) << 7, b = ((j+1) & 127) << 7;
      const l = i & 127, r = (i+1) & 127;
      return (grain[a+l]*(1-u) + grain[a+r]*u)*(1-v) + (grain[b+l]*(1-u) + grain[b+r]*u)*v;
    }
    const [beam, cx, cy, radius] = q.assets.layout.accent;
    const dxScale = width > W ? .72 : .86;
    const extent = Math.hypot(Math.max(x0, width-x0)*dxScale, Math.max(y0, H-y0));
    for (let y = 0, i = 0; y < h; y++) {
      const Y = (y+.5)*H/h, dy = Y-y0;
      const tread = 68*Math.exp(-((dy/27)**2)) + 35*Math.exp(-(((Y-beam)/45)**2));
      for (let x = 0; x < w; x++, i++) {
        const X = (x+.5)*width/w, dx = X-x0;
        const range = Math.hypot(dx*dxScale, dy);
        const curve = Math.hypot(X-cx, (Y-cy)*(q.assets.id === "1-1" ? 1.39 : 1));
        const arch = 57*Math.exp(-(((curve-radius)/53)**2));
        // Wide, overlapping passes, short dry bristles and grain along the wet edge.
        const sweep = dy + dx*.21 + 16*noise(X/125,Y/81);
        const brush = 92*noise(X/193,Y/82) + 51*noise(X/88,sweep/27)
                    + 21*noise(X/53,sweep/6) + 14*noise(X/11,Y/9) + 8*grain[i & 16383];
        const pull = Math.min(range*.54, (tread + arch - brush)*Math.min(1,range/129));
        wet[i] = Math.min(.955, (range-pull)/extent*.922);
      }
    }
    return { x0, y0, room:q.room, wet, mask, m, im, image, d };
  }

  function paintFromStep(c, art, q, player, seconds, u) {
    if (u >= 1) {
      washes.delete(q);
      art.layer(c, q, 1, seconds, false);
      return;
    }
    let a = washes.get(q);
    if (!a || a.x0 !== player.x || a.y0 !== player.y || a.room !== q.room) {
      a = beginWash(q, player);
      washes.set(q, a);
    }
    const { wet, mask, m, im, image, d } = a;
    const front = 1.054 * (.43*u + .57*art.smooth(u));
    for (let i = 0; i < wet.length; i++) {
      const f = (front-wet[i]) / (.047 + wet[i]*.048);
      im.data[i*4+3] = f <= 0 ? 0 : f >= 1 ? 255 : 255*f*f*(3-2*f);
    }
    m.putImageData(im, 0, 0);
    // The same paint layer as the journal, including the moving mechanisms.
    art.layer(d, q, 1, seconds, false);
    d.save();
    d.globalCompositeOperation = "destination-in";
    d.drawImage(mask, 0, 0, q.w, H);
    d.restore();
    c.drawImage(image, 0, 0);
  }

  // The scarf's ochre touches the paper in two short, broken strokes. The
  // point of contact stays visible even when the last step is inside the lens.
  function firstStroke(c, art, player, u) {
    if (u <= 0 || u >= .242) return;
    const drop = art.smooth(u / .043);
    const dry = 1 - art.smooth((u - .081) / .161);
    c.save();
    c.translate(player.x, player.y);
    c.globalAlpha *= drop * dry * .67;
    for (let i = 0; i < 2; i++) {
      const flow = art.smooth((u - i*.018) / .119);
      if (!flow) continue;
      c.save();
      c.scale((i ? -1 : 1) * (.11 + .89 * flow), i ? -.77 : 1);
      c.fillStyle = "#c48438";
      c.beginPath();
      c.moveTo(-1, -4);
      c.quadraticCurveTo(14, -8, 41, -1);
      c.lineTo(32, -.85);
      c.lineTo(55, 2.4);
      c.quadraticCurveTo(31, 2.8, 13, 5.7);
      c.lineTo(-1, 5);
      c.fill();
      c.strokeStyle = "#fae2a2";
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(0, -.46); c.quadraticCurveTo(14, -3, 34, .7);
      c.moveTo(11, .9); c.lineTo(26, .7);
      c.stroke();
      c.restore();
    }
    c.restore();
  }

  // Fade a complete figure, never its individual lines or gradients. A single
  // reusable sheet also keeps overlapping parts opaque until they fade together.
  function transferGroup(c, plate, opacity, draw) {
    if (opacity <= 0) return;
    if (opacity >= 1) {
      c.save();
      draw(c);
      c.restore();
      return;
    }
    const wash = washes.get(plate);
    const { width, height } = c.canvas;
    if (wash.transfer?.width !== width || wash.transfer.height !== height) {
      wash.transfer = washSurface(width, height);
    }
    const t = wash.transfer.getContext("2d");
    t.clearRect(0, 0, width, height);
    t.save();
    t.setTransform(c.getTransform());
    draw(t);
    t.restore();
    c.save();
    c.resetTransform();
    c.globalAlpha *= opacity;
    c.drawImage(wash.transfer, 0, 0);
    c.restore();
  }

  // No translucent seams between the glass backdrop, the room guides and the deck.
  function printGlass(c, art, q, stage, L, seconds, reveal) {
    const painting = washes.get(q);
    // Return the geometry to 1:1 before fading the image: no double edges.
    const opacity = 1 - art.smooth((reveal - .092) / .094);
    const releasing = opacity < 1 && !!painting;
    const scale = reveal > 0 ? 1 + (L.m - 1) * (1 - art.smooth(reveal / .092)) : L.m;
    let target = c;
    if (releasing) {
      const side = Math.ceil(L.r * 2) + 4;
      if (!painting.glass || painting.glass.width !== side) painting.glass = washSurface(side, side);
      target = painting.glass.getContext("2d");
      target.setTransform(1, 0, 0, 1, side/2-L.x, side/2-L.y);
    }
    target.save();
    art.inGlassBackdrop(target, q, seconds, L, 1);
    // A little more paper only under the live lens. No tint over the second
    // room's dashed lines, the tread, or the colour print in the notebook.
    target.fillStyle = q.assets.ch === 3 ? "#f0f4f5" : q.assets.ch === 2 ? "#faf4df" : "#fbf4e1";
    target.globalAlpha *= (q.assets.ch === 3 ? .085 : .09) * opacity;
    target.fillRect(L.x-L.r-2, L.y-L.r-2, 2*L.r+4, 2*L.r+4);
    target.restore();
    target.save();
    target.translate(L.x, L.y);
    target.scale(scale, scale);
    target.translate(-L.x, -L.y);
    art.inGlass(target, q, seconds);
    printEdges(target, stage, scale, opacity);
    target.restore();
    if (releasing) {
      const side = painting.glass.width;
      c.globalAlpha *= opacity;
      c.drawImage(painting.glass, L.x-side/2, L.y-side/2);
    }
  }

  function render(ctx, state, level, opts = {}) {
    const worldW = Optics.getWorldWidth(level);
    const maxCamX = Math.max(0, worldW - W);
    const zoom = opts && Number.isFinite(opts.cameraZoom) ? Math.max(0.25, opts.cameraZoom) : 1;
    const isZoomedView = Math.abs(zoom - 1) > 1e-3 || !!(opts && (opts.overview || opts.introOverview));
    const camX = isZoomedView
      ? (opts && Number.isFinite(opts.cameraX) ? opts.cameraX : 0)
      : Math.max(0, Math.min(maxCamX, (opts && opts.cameraX) || 0));
    const camY = isZoomedView && opts && Number.isFinite(opts.cameraY) ? opts.cameraY : 0;
    const viewW = W / zoom;

    ctx.clearRect(0, 0, W, H);

    const blueprint = isBlueprintStyle(level);
    const pencil = isPencilStyle(level);
    const peekActive = !!(opts && opts.peekOtherRoom && level.backRoom);
    const viewState = peekActive ? { ...state, room: 1 - state.room } : state;

    const art = root.OA.Plates;
    const plate = !opts?.wire && !opts?.editorPreview && art?.get(level, viewState.room);
    if (isZoomedView) {
      // Quiet desk surface behind the full architectural sheet when zoomed out
      ctx.fillStyle = plate ? "#f3eddf" : blueprint ? "#e7eef5" : pencil ? "#e6dfd0" : "#e8e5dd";
      ctx.fillRect(0, 0, W, H);
    }

    ctx.save();
    if (isZoomedView) {
      ctx.scale(zoom, zoom);
      ctx.translate(-camX, -camY);
      // Soft architectural sheet shadow + paper clip boundary
      ctx.save();
      ctx.fillStyle = blueprint ? "rgba(22, 36, 52, 0.10)" : "rgba(38, 32, 22, 0.11)";
      ctx.fillRect(6 / zoom, 8 / zoom, worldW, H);
      ctx.restore();
      ctx.beginPath();
      if (plate && state.won) {
        // Align the outer paper cut to device pixels. Keep the zoom and all
        // geometry inside the sheet continuous, including the optical image.
        const t = ctx.getTransform();
        const x = Math.round(t.e), y = Math.round(t.f);
        ctx.save();
        ctx.resetTransform();
        ctx.rect(x, y, Math.round(t.a * worldW + t.e) - x, Math.round(t.d * H + t.f) - y);
        ctx.restore();
      } else ctx.rect(0, 0, worldW, H);
      ctx.clip();
    } else {
      ctx.translate(-camX, 0);
    }

    // 1. Base 1x World + paper-anchored fixed-terrain reference hatching
    const secs = opts?.artTime || 0;
    const reveal = plate && state.won ? (opts?.reveal ?? 1) : 0;
    // A projected threshold moves when the lens returns to 1:1. Keep it under
    // the apprentice's feet until the silhouette has soaked into the sheet.
    const projected = reveal > 0 && Optics.isLiveActive(state.lens) &&
      (state.player.support?.layer === "live" ||
       Math.hypot(state.player.x-state.lens.x, state.player.y-state.lens.y) <= state.lens.r);
    const release = projected ? Math.max(0, (reveal - .117) * 1.4) : reveal;
    const fade = plate ? 1 - art.smooth(release / .186) : 1;
    const playerInk = !plate ? 1 : projected ? 1 - art.smooth((reveal-.035)/.082)
                                              : 1 - art.smooth((reveal-.145)/.174);
    const sheet = viewState.room && level.backRoom ? level.backRoom : level;
    if (plate) {
      if (reveal < 1) {
        art.layer(ctx, plate, 0, secs);
        if (!opts?.inkProof) printEdges(ctx, sheet, 1, fade);
      }
      if (reveal > 0) paintFromStep(ctx, art, plate, state.player, secs, reveal);
      else washes.delete(plate);
    } else {
      drawWireframeWorld(ctx, viewState, level, false, opts && opts.blind, camX, viewW);
      drawFixedTerrainHatchScreenSpace(ctx, viewState, level, false, camX, viewW);
    }

    // 2. Use the same optical transform for held previews and mounted lenses.
    const preview = opts && opts.armPreview;
    const glass = preview && preview.holding && state.lens.inRack
      ? { ...viewState, lens: { ...state.lens, inRack: false, x: preview.x, y: preview.y, m: preview.m } }
      : viewState;
    if (fade > 0 && Optics.isLiveActive(glass.lens)) {
      const L = glass.lens;
      ctx.save();
      ctx.beginPath();
      ctx.arc(L.x, L.y, L.r, 0, Math.PI * 2);
      ctx.clip();
      if (plate && !opts?.inkProof && art.inGlassBackdrop) {
        printGlass(ctx, art, plate, sheet, L, secs, release);
      } else {
        ctx.save();
        ctx.translate(L.x, L.y);
        ctx.scale(L.m, L.m);
        ctx.translate(-L.x, -L.y);
        if (plate) {
          ctx.fillStyle = "#fcf7ed";
          ctx.fillRect(-500, -500, worldW + 1000, H + 1000);
          art.layer(ctx, plate, 0, secs);
        } else drawWireframeWorld(ctx, glass, level, true, opts && opts.blind, camX, viewW);
        ctx.restore();
        if (!plate) drawFixedTerrainHatchScreenSpace(ctx, glass, level, true, camX, viewW);
      }
      ctx.restore();
    }

    if (plate && reveal > 0) firstStroke(ctx, art, state.player, projected ? reveal * 2.1 : reveal);

    // 3. Rails, Passages & Lens Frame FIRST, then Apprentice IN FRONT OF Lens Frame (DESIGN_SPEC v3.0)
    transferGroup(ctx, plate, fade, c => {
      if (!opts?.inkProof) drawRailsAndSockets(c, state, level);
      drawPassages(c, state, level, !!plate);
      if (!opts?.overview && !opts?.introOverview) {
        drawHintSpot(c, state, opts && opts.hintSpot, level, camX, {
          armed: !!(opts && opts.armed),
          cameraPanning: !!(opts && opts.cameraPanning)
        });
        drawArmPreview(c, state, opts && opts.armPreview, level);
      }
      drawLensFrameAndSeams(c, state, level, !!plate);
      drawRackComparison(c, opts?.rackPreview);
      if (opts?.response && !opts.overview && !opts.introOverview) {
        root.OA.OpticalFeedback.draw(c, opts.response, opts.reducedMotion);
      }
    });
    transferGroup(ctx, plate, playerInk, c => {
      if (peekActive) {
        drawDashedApprenticeSilhouette(c, state.player.x, state.player.y, "#1c4e76", state.player.facing || 1);
        if (!opts?.overview && !opts?.introOverview) {
          drawHintPill(
            c,
            state.player.x,
            Math.max(10, state.player.y - 72),
            "当前位置",
            "#1c4e76",
            "rgba(244, 249, 254, 0.95)",
            worldW,
            camX
          );
        }
      } else {
        drawApprentice(c, state, level, !!plate, secs, opts.reducedMotion);
      }
    });
    if (opts && (opts.overview || opts.introOverview)) {
      drawOverviewPlayerLocator(ctx, state, level, zoom, opts.overviewPulse || 0);
    }
    if (!opts?.overview && !opts?.introOverview) {
      drawFeedbackOverlays(ctx, state, level, camX, opts && opts.passagePeek);
    }

    // 4a. World-space Debug Geometry
    if (opts && opts.debug) {
      drawDebugOverlayWorld(ctx, state);
    }

    ctx.restore();

    if (isZoomedView) {
      // Crisp thin architectural sheet outline around the full level page
      ctx.save();
      ctx.strokeStyle = blueprint ? "rgba(22, 36, 52, 0.36)" : "rgba(38, 32, 22, 0.34)";
      ctx.lineWidth = 1.4;
      ctx.strokeRect(-camX * zoom, -camY * zoom, worldW * zoom, H * zoom);
      ctx.restore();
      if (plate && reveal > .855 && !opts?.overview) {
        drawPlateTitle(ctx, level, -camY * zoom, art.smooth((reveal - .855) / .145));
      }
    }

    if (peekActive && !opts?.overview && !opts?.introOverview) {
      const otherName = state.room === 0 ? "后景" : "前景";
      const curName = state.room === 0 ? "前景" : "后景";
      drawHintPill(
        ctx,
        W * 0.5,
        14,
        `${otherName}视图（点画面返回${curName}）`,
        "#1c4e76",
        "rgba(242, 248, 254, 0.96)",
        W,
        0
      );
    }

    // 4a-bis. Chapter 2 restrained pencil sketchbook binding & corner marks (viewport space)
    if (!plate && isPencilStyle(level)) {
      drawPencilPageCorners(ctx);
    }

    // 4a-ter. Subtle paper-flip veil & crease sweep when switching front/back room
    if (opts && opts.roomFlipFlash > 0) {
      const f = Math.min(1, opts.roomFlipFlash);
      const blueprint = isBlueprintStyle(level);
      ctx.save();
      ctx.fillStyle = blueprint
        ? `rgba(232, 242, 252, ${(0.22 * f).toFixed(3)})`
        : `rgba(250, 245, 232, ${(0.24 * f).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
      const sweepX = W * (1 - f);
      ctx.strokeStyle = blueprint
        ? `rgba(33, 78, 120, ${(0.28 * f).toFixed(3)})`
        : `rgba(120, 96, 60, ${(0.25 * f).toFixed(3)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(sweepX, 0);
      ctx.lineTo(sweepX, H);
      ctx.stroke();
      ctx.restore();
    }

    // 4b. Viewport-space Debug HUD
    if (opts && opts.debug) {
      drawDebugOverlayHud(ctx, state, level, opts.pointer, camX, opts.playtestStat || null);
    }

    // 5. Minimal Victory Banner (editor P-playtest only; playable bundles use the bottom #winBar)
    if (state.won && opts && opts.editorPreview) {
      ctx.save();
      ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
      ctx.strokeStyle = "#1b1b1b";
      ctx.lineWidth = 2;
      ctx.font = 'bold 18px "Microsoft YaHei", sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const title = "过关 · " + (level.title || level.id);
      const width = Math.min(W - 64, ctx.measureText(title).width + 56);
      ctx.fillRect((W - width) / 2, 26, width, 46);
      ctx.strokeRect((W - width) / 2, 26, width, 46);
      ctx.fillStyle = "#1b1b1b";
      ctx.fillText(title, W / 2, 49, width - 32);
      ctx.restore();
    }
  }

  root.OA = root.OA || {};
  root.OA.Renderer = { render, isBlueprintStyle, poseSettling };
})(typeof globalThis !== "undefined" ? globalThis : this);
