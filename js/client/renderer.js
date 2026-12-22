// Minimalist Geometric Wireframe Renderer v3.0 & G-Key Debug Overlay
(function (root) {
  "use strict";

  const Optics = root.OA.Optics;
  const W = Optics.LOGIC_W;
  const H = Optics.LOGIC_H;

  function drawSolidGeometry(ctx, r, insideLens) {
    const isPlatform = Optics.resolveSolidTerrain(r) === "platform";

    if (isPlatform) {
      // Independent platform: distinct floating slab contour + local module tick marks that move with the slab
      ctx.fillStyle = insideLens ? "#e7dcc4" : "#ece3d0";
      ctx.fillRect(r.x, r.y, r.w, r.h);

      ctx.strokeStyle = "#1b1b1b";
      ctx.lineWidth = insideLens ? 1.15 : 1.75;
      ctx.strokeRect(r.x, r.y, r.w, r.h);

      // Distinct end-cap brackets on left and right ends
      const capInset = Math.min(4, r.w * 0.15);
      if (r.w >= 16 && r.h >= 8) {
        ctx.save();
        ctx.strokeStyle = "rgba(27, 27, 27, 0.55)";
        ctx.lineWidth = insideLens ? 0.9 : 1.2;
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
      ctx.strokeStyle = "#6e4918";
      ctx.lineWidth = insideLens ? 1.0 : 1.3;
      const tickH = Math.min(7, Math.max(3, r.h * 0.45));
      ctx.beginPath();
      for (let tx = r.x + 12; tx <= r.x + r.w - 10; tx += 20) {
        ctx.moveTo(tx, r.y);
        ctx.lineTo(tx, r.y + tickH);
      }
      // Subtle center notch for clear motion tracking
      const midX = r.x + r.w * 0.5;
      ctx.moveTo(midX - 3, r.y + Math.min(r.h * 0.5, 6));
      ctx.lineTo(midX + 3, r.y + Math.min(r.h * 0.5, 6));
      ctx.stroke();
      ctx.restore();
    } else {
      // Fixed terrain: unified ground/wall mass.
      // Diagonal reference hatching is drawn in a dedicated screen-space pass
      // so fixed-ground texture NEVER slides when the lens moves!
      ctx.fillStyle = insideLens ? "#efece4" : "#f2f0ea";
      ctx.fillRect(r.x, r.y, r.w, r.h);

      ctx.strokeStyle = "#1b1b1b";
      ctx.lineWidth = insideLens ? 1.0 : 1.6;
      ctx.strokeRect(r.x, r.y, r.w, r.h);
    }
  }

  /**
   * Draws fixed-terrain diagonal reference hatching strictly in screen space
   * (x_screen + y_screen = 12 * k). Both outside and inside the lens circle,
   * hatch lines remain completely anchored to the paper when the lens moves,
   * giving immediate visual contrast against independent platform ticks that move with the slab.
   */
  function drawFixedTerrainHatchScreenSpace(ctx, state, level, insideLens) {
    const activeLv = level.backRoom ? root.OA.WorldState.roomLevel(level, state.room) : level;
    const L = insideLens ? state.lens : null;
    if (insideLens && !Optics.isLiveActive(L)) return;

    const spacing = 12;
    ctx.save();
    ctx.strokeStyle = "rgba(27, 27, 27, 0.14)";
    ctx.lineWidth = 1;

    for (const r of activeLv.solids) {
      if (r.disabled || Optics.resolveSolidTerrain(r) === "platform") continue;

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

      const x0 = Math.max(0, Math.min(sx1, sx2));
      const x1 = Math.min(W, Math.max(sx1, sx2));
      const topY = Math.min(sy1, sy2);
      const botY = Math.max(sy1, sy2);
      const y0 = Math.max(0, topY);
      const y1 = Math.min(H, Math.min(botY, topY + 28));
      if (x1 <= x0 || y1 <= y0) continue;

      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, y0, x1 - x0, y1 - y0);
      ctx.clip();

      // Anchor every line strictly to screen coordinates (x + y = k * spacing)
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

  function drawWireframeWorld(ctx, state, level, insideLens, blind) {
    // 1. Clean warm notebook paper background
    ctx.fillStyle = insideLens ? "#f7f3e8" : "#fcfbf8";
    ctx.fillRect(-W, -H, W * 3, H * 3);

    // Subtle paper grid
    ctx.strokeStyle = insideLens ? "rgba(166, 109, 38, 0.2)" : "rgba(0, 0, 0, 0.05)";
    ctx.lineWidth = insideLens ? 0.6 : 1;
    const step = insideLens ? 20 : 40;
    ctx.beginPath();
    for (let x = -400; x <= W + 400; x += step) {
      ctx.moveTo(x, -400);
      ctx.lineTo(x, H + 400);
    }
    for (let y = -400; y <= H + 400; y += step) {
      ctx.moveTo(-400, y);
      ctx.lineTo(W + 400, y);
    }
    ctx.stroke();

    if (level.backRoom) {
      // Faint contour of the inactive scene
      const inactive = state.room ? level : level.backRoom;
      ctx.save();
      ctx.strokeStyle = "rgba(33, 89, 121, .26)";
      ctx.lineWidth = insideLens ? 0.8 : 1.35;
      ctx.setLineDash([6, 6]);
      for (const r of inactive.solids) {
        if (!r.disabled) ctx.strokeRect(r.x, r.y, r.w, r.h);
      }
      ctx.restore();
      level = root.OA.WorldState.roomLevel(level, state.room);
    }

    // 2. Goal Door Wireframe (drawn BEFORE solids so solids occluding threshold visibly cover it!)
    if ((level.goal.room ?? 0) === state.room) {
      drawGoalWireframe(ctx, level.goal.x, level.goal.y);
    }

    // 3. Solids (Fixed Terrain vs Independent Platform)
    for (const r of level.solids) {
      if (r.disabled) continue;
      drawSolidGeometry(ctx, r, insideLens);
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

  function drawGoalWireframe(ctx, gx, gy) {
    ctx.save();
    ctx.translate(gx, gy);
    ctx.fillStyle = "rgba(255, 244, 214, 0.55)";
    ctx.strokeStyle = "#1b1b1b";
    ctx.lineWidth = 2;

    ctx.beginPath();
    ctx.moveTo(-16, 0);
    ctx.lineTo(-16, -36);
    ctx.arc(0, -36, 16, Math.PI, 0);
    ctx.lineTo(16, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Distinct threshold bar (原门与小门共享同一种门槛和标志)
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-19, -1);
    ctx.lineTo(19, -1);
    ctx.stroke();

    // Wordless 4-point star emblem inside arch
    ctx.fillStyle = "#c48422";
    ctx.lineWidth = 1.3;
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

  function drawRailsAndSockets(ctx, state, level) {
    if (!level.mounts) return;
    for (const m of level.mounts) {
      if (m.kind !== "rail") continue;
      const isMountedHere = !state.lens.inRack && state.lens.mountId === m.id;

      ctx.save();
      ctx.strokeStyle = isMountedHere ? "#8c5c1f" : "#8b867b";
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(m.x1, m.y1);
      ctx.lineTo(m.x2, m.y2);
      ctx.stroke();

      ctx.strokeStyle = "#fcfbf8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(m.x1, m.y1);
      ctx.lineTo(m.x2, m.y2);
      ctx.stroke();

      [
        [m.x1, m.y1],
        [m.x2, m.y2]
      ].forEach(([ex, ey]) => {
        ctx.fillStyle = "#1b1b1b";
        ctx.beginPath();
        ctx.arc(ex, ey, 4, 0, Math.PI * 2);
        ctx.fill();
      });

      const sx = m.socketX !== undefined ? m.socketX : m.x1;
      const sy = m.socketY !== undefined ? m.socketY : m.y1;
      ctx.fillStyle = state.lens.inRack ? "#fff3d6" : "#fff";
      ctx.strokeStyle = state.lens.inRack ? "#a66d26" : "#1b1b1b";
      ctx.lineWidth = state.lens.inRack ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.arc(sx, sy, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawPassages(ctx, state, level) {
    if (!level.backRoom || !level.passages?.length) return;
    const ready = root.OA.WorldState.findPassage(state, level);
    for (const door of level.passages) {
      ctx.save();
      ctx.translate(door.x, door.y);
      ctx.strokeStyle = "#215979";
      ctx.fillStyle = ready === door ? "rgba(100, 182, 220, .32)" : "rgba(226, 241, 251, .6)";
      ctx.lineWidth = ready === door ? 3 : 2;
      ctx.fillRect(-21, -61, 42, 60);
      ctx.strokeRect(-21, -61, 42, 60);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-15, -55, 30, 54);
      ctx.translate(0, ready === door ? -72 : -30);
      if (state.room === 1) ctx.scale(1, -1);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-8, 3);
      ctx.lineTo(0, -3);
      ctx.lineTo(8, 3);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawLensFrameAndSeams(ctx, state) {
    if (!Optics.isLiveActive(state.lens)) return;
    const L = state.lens;
    const locked = !!state.player.falling;
    const conflict = state.feedback.conflict;
    const dragBlocked = !!(conflict && (L.dragging || conflict.highlightPlayer));

    ctx.save();
    // Circular optical rim
    ctx.beginPath();
    ctx.arc(L.x, L.y, L.r, 0, Math.PI * 2);
    ctx.strokeStyle = locked ? "#6b6860" : L.dragging ? "#c2731a" : "#1b1b1b";
    ctx.lineWidth = L.dragging ? 3.4 : 2.5;
    ctx.stroke();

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

    // Subtle concave inner tick cue for 0.5x vs 2x
    if (L.m < 1) {
      ctx.save();
      ctx.strokeStyle = "rgba(45, 98, 145, 0.25)";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.arc(L.x, L.y, Math.max(10, L.r - 5), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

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

    // Seam-join closure marks (通路接上就让接缝合拢)
    const snap = state.feedback.snapPreview;
    if (snap && snap.stars && snap.stars.length > 0) {
      for (const st of snap.stars) {
        drawSeamJoinMark(ctx, st.x, st.y, st.exact);
      }
    }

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
  function drawApprentice(ctx, state) {
    const p = state.player;
    ctx.save();
    ctx.translate(p.x, p.y);

    // Subtle platform-coupling ticks under shoes when standing on an independent platform
    if (!p.falling && p.support && p.support.terrain === "platform") {
      ctx.strokeStyle = "#8c5c1f";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-9, 2.2);
      ctx.lineTo(-4, 2.2);
      ctx.moveTo(4, 2.2);
      ctx.lineTo(9, 2.2);
      ctx.stroke();
    }

    // Landing settle short lines & slight knee-bend crouch (落脚瞬间用短线或轻微屈膝表示站稳)
    let crouch = 0;
    if (p.landedTimer > 0) {
      const phase = p.landedTimer / 0.22;
      crouch = Math.sin(phase * Math.PI) * 3.5;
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
    }

    const isHorizWalk = p.walking && !p.falling;
    const walkBob = isHorizWalk ? Math.abs(Math.sin(state.tick * 0.28)) * 2.4 : 0;
    const bodyDrop = crouch - walkBob;

    ctx.fillStyle = "#1b1b1b";
    ctx.strokeStyle = "#1b1b1b";
    ctx.lineWidth = 1.65;

    // Legs (16px stance span; slight knee bend on landing or air tuck while falling)
    const swing = isHorizWalk ? Math.sin(state.tick * 0.28) * 5 : 0;
    ctx.beginPath();
    if (p.falling) {
      ctx.moveTo(-3, -16);
      ctx.lineTo(-4, -7);
      ctx.lineTo(-3.5, -1);
      ctx.moveTo(3, -16);
      ctx.lineTo(4, -7);
      ctx.lineTo(3.5, -1);
    } else if (crouch > 0.4) {
      ctx.moveTo(-3, -16 + bodyDrop);
      ctx.lineTo(-6.5, -8 + bodyDrop * 0.5);
      ctx.lineTo(-5, 0);
      ctx.moveTo(3, -16 + bodyDrop);
      ctx.lineTo(6.5, -8 + bodyDrop * 0.5);
      ctx.lineTo(5, 0);
    } else {
      ctx.moveTo(-3, -16 - walkBob);
      ctx.lineTo(-5 - swing, 0);
      ctx.moveTo(3, -16 - walkBob);
      ctx.lineTo(5 + swing, 0);
    }
    ctx.stroke();

    // Torso box (width 14)
    ctx.fillStyle = "#fff";
    ctx.fillRect(-7, -34 + bodyDrop, 14, 18);
    ctx.strokeRect(-7, -34 + bodyDrop, 14, 18);

    // Head circle (top at y = -44)
    ctx.beginPath();
    ctx.arc(0, -39 + bodyDrop, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Facing dot
    ctx.fillStyle = "#1b1b1b";
    ctx.beginPath();
    ctx.arc(p.facing * 2.5, -39 + bodyDrop, 1.3, 0, Math.PI * 2);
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

  function drawFeedbackOverlays(ctx, state) {
    // 1. Click ripple
    const rip = state.feedback.clickRipple;
    if (rip) {
      const t = rip.age / 0.75;
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = rip.reachable ? "#1b1b1b" : "#8a857b";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(rip.x, rip.y, 5 + t * 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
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

    // 3. Blocked walk / drop marker pointing at exact cause
    const bm = state.feedback.blockedMarker;
    if (bm) {
      drawCauseMarker(ctx, bm.x, bm.y, bm.kind);
    }

    // 4. Drag / stow / passage conflict cause marker + apprentice protection frame
    const conf = state.feedback.conflict;
    if (conf) {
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
  }

  function drawDebugOverlay(ctx, state, level, pointer) {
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

    const mapped = Optics.screenToBase(pointer.x, pointer.y, state.lens, state.stamp);
    const sup = state.player.support;
    const supText = state.player.falling
      ? "FALLING (LENS LOCKED)"
      : sup
      ? `${sup.terrain.toUpperCase()}@${sup.layer}[${sup.sourceId}]${sup.carriedByLive ? " (CARRIED)" : ""}`
      : "NONE";
    const lines = [
      `DEBUG (G) | Level: ${level.id} | Room: ${state.room} | MouseLayer: ${mapped.layer} (${mapped.effM}x)`,
      `Mouse Screen: (${Math.round(pointer.x)}, ${Math.round(pointer.y)}) -> Base: (${Math.round(mapped.x)}, ${Math.round(mapped.y)})`,
      `Lens: ${state.lens.inRack ? "IN RACK" : `mount=${state.lens.mountId} L=(${state.lens.x.toFixed(1)}, ${state.lens.y.toFixed(1)}) R=${state.lens.r} M=${state.lens.m}`}`,
      `Player: (${state.player.x.toFixed(1)}, ${state.player.y.toFixed(1)}) | Support: ${supText}`,
      `Snap: ${
        state.feedback.snapPreview
          ? `dist=${state.feedback.snapPreview.dist.toFixed(1)}px seams=${state.feedback.snapPreview.stars.length}`
          : "none"
      } | Conflict: ${state.feedback.conflict ? state.feedback.conflict.reason : "none"}`
    ];

    ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
    ctx.strokeStyle = "#1b1b1b";
    ctx.lineWidth = 1;
    ctx.fillRect(10, 10, 640, 88);
    ctx.strokeRect(10, 10, 640, 88);

    ctx.fillStyle = "#1b1b1b";
    ctx.font = "11.5px Consolas, monospace";
    ctx.textAlign = "left";
    lines.forEach((txt, i) => {
      ctx.fillText(txt, 18, 26 + i * 16);
    });

    ctx.restore();
  }

  function render(ctx, state, level, opts) {
    ctx.clearRect(0, 0, W, H);

    // 1. Base 1x World + screen-space stable fixed-terrain reference hatching
    drawWireframeWorld(ctx, state, level, false, opts && opts.blind);
    drawFixedTerrainHatchScreenSpace(ctx, state, level, false);

    // 2. Live Lens Clipped World + screen-space stable fixed-terrain reference hatching
    if (Optics.isLiveActive(state.lens)) {
      const L = state.lens;
      ctx.save();
      ctx.beginPath();
      ctx.arc(L.x, L.y, L.r, 0, Math.PI * 2);
      ctx.clip();

      ctx.save();
      ctx.translate(L.x, L.y);
      ctx.scale(L.m, L.m);
      ctx.translate(-L.x, -L.y);
      drawWireframeWorld(ctx, state, level, true, opts && opts.blind);
      ctx.restore();

      // Fixed-terrain hatching stays anchored to screen paper even inside the lens!
      drawFixedTerrainHatchScreenSpace(ctx, state, level, true);

      ctx.restore();
    }

    // 3. Rails, Passages & Lens Frame FIRST, then Apprentice IN FRONT OF Lens Frame (DESIGN_SPEC v3.0)
    drawRailsAndSockets(ctx, state, level);
    drawPassages(ctx, state, level);
    drawLensFrameAndSeams(ctx, state);
    drawApprentice(ctx, state);
    drawFeedbackOverlays(ctx, state);

    // 4. Optional G-key Debug Layer
    if (opts && opts.debug) {
      drawDebugOverlay(ctx, state, level, opts.pointer);
    }

    // 5. Minimal Victory Banner
    if (state.won) {
      ctx.save();
      ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
      ctx.strokeStyle = "#1b1b1b";
      ctx.lineWidth = 2;
      ctx.fillRect(W * 0.5 - 190, 26, 380, 62);
      ctx.strokeRect(W * 0.5 - 190, 26, 380, 62);

      ctx.fillStyle = "#1b1b1b";
      ctx.font = 'bold 18px "Microsoft YaHei", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(`过关 · ${level.title}`, W * 0.5, 52);
      ctx.font = '12.5px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = "#66635c";
      ctx.fillText(level.noteClear || "", W * 0.5, 75);
      ctx.restore();
    }
  }

  root.OA = root.OA || {};
  root.OA.Renderer = { render };
})(typeof globalThis !== "undefined" ? globalThis : this);
