// Minimalist Geometric Wireframe Renderer & G-Key Debug Overlay
(function (root) {
  "use strict";

  const Optics = root.OA.Optics;
  const W = Optics.LOGIC_W;
  const H = Optics.LOGIC_H;

  function drawWireframeWorld(ctx, state, level, insideLens, blind) {
    // 1. Clean high-contrast background
    ctx.fillStyle = insideLens ? "#f7f3e8" : "#fcfbf8";
    ctx.fillRect(-W, -H, W * 3, H * 3);

    // 20px geometric scale grid inside lens (and subtle 40px base reference)
    ctx.strokeStyle = insideLens ? "rgba(166, 109, 38, 0.22)" : "rgba(0, 0, 0, 0.055)";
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
      // Hint at the other room without drawing its markers, exit or footing.
      const inactive = state.room ? level : level.backRoom;
      ctx.save();
      ctx.strokeStyle = "rgba(33, 89, 121, .28)";
      ctx.lineWidth = insideLens ? 0.8 : 1.4;
      ctx.setLineDash([6, 6]);
      for (const r of inactive.solids) ctx.strokeRect(r.x, r.y, r.w, r.h);
      ctx.restore();
      level = root.OA.WorldState.roomLevel(level, state.room);
    }

    // 2. Solids as crisp geometric wireframe blocks with diagonal hatching
    for (const r of level.solids) {
      ctx.fillStyle = insideLens ? "#efece4" : "#f2f0ea";
      ctx.fillRect(r.x, r.y, r.w, r.h);

      ctx.strokeStyle = "#1b1b1b";
      ctx.lineWidth = insideLens ? 1.0 : 1.6;
      ctx.strokeRect(r.x, r.y, r.w, r.h);

      // Subtle architectural cross-hatch lines near top edge for instant surface legibility
      ctx.save();
      ctx.beginPath();
      ctx.rect(r.x, r.y, r.w, Math.min(r.h, 28));
      ctx.clip();
      ctx.strokeStyle = "rgba(27, 27, 27, 0.14)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      const xStart = Math.max(-500, r.x - 30);
      const xEnd = Math.min(W + 500, r.x + r.w + 30);
      for (let hx = xStart; hx <= xEnd; hx += 12) {
        ctx.moveTo(hx, r.y);
        ctx.lineTo(hx - 14, r.y + 18);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 3. Level reference markers (rest zone, crosshair rivet on lift stone, labels)
    if (level.markers) {
      for (const m of level.markers) {
        if (m.kind === "zone") {
          ctx.save();
          ctx.strokeStyle = "#3a6b4c";
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(m.x1, m.y - 2);
          ctx.lineTo(m.x2, m.y - 2);
          ctx.stroke();
          ctx.setLineDash([]);
          if (!insideLens && !blind) {
            ctx.fillStyle = "#3a6b4c";
            ctx.font = '12px "Microsoft YaHei", sans-serif';
            ctx.textAlign = "center";
            ctx.fillText(m.label, (m.x1 + m.x2) * 0.5, m.y + 22);
          }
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
        } else if (m.kind === "label" && !insideLens && !blind) {
          ctx.save();
          ctx.fillStyle = "#66635c";
          ctx.font = '12px "Microsoft YaHei", sans-serif';
          ctx.textAlign = "center";
          ctx.fillText(m.label, m.x, m.y);
          ctx.restore();
        }
      }
    }

    // 4. Goal Door Wireframe
    if ((level.goal.room ?? 0) === state.room) {
      drawGoalWireframe(ctx, level.goal.x, level.goal.y);
    }
  }

  function drawGoalWireframe(ctx, gx, gy) {
    ctx.save();
    ctx.translate(gx, gy);
    ctx.strokeStyle = "#1b1b1b";
    ctx.lineWidth = 2;
    ctx.strokeRect(-16, -52, 32, 52);
    ctx.beginPath();
    ctx.arc(0, -52, 16, Math.PI, 0);
    ctx.stroke();

    ctx.fillStyle = "#1b1b1b";
    ctx.font = 'bold 12px "Microsoft YaHei", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText("终", 0, -26);
    ctx.restore();
  }

  function drawRailsAndSockets(ctx, state, level) {
    if (!level.mounts) return;
    for (const m of level.mounts) {
      if (m.kind !== "rail") continue;
      const isMountedHere = !state.lens.inRack && state.lens.mountId === m.id;

      ctx.save();
      // Double-line brass rail track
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

      // End stops
      [
        [m.x1, m.y1],
        [m.x2, m.y2]
      ].forEach(([ex, ey]) => {
        ctx.fillStyle = "#1b1b1b";
        ctx.beginPath();
        ctx.arc(ex, ey, 4, 0, Math.PI * 2);
        ctx.fill();
      });

      // Socket mount point (clickable when lens is in rack!)
      const sx = m.socketX !== undefined ? m.socketX : m.x1;
      const sy = m.socketY !== undefined ? m.socketY : m.y1;
      ctx.fillStyle = state.lens.inRack ? "#fff3d6" : "#fff";
      ctx.strokeStyle = state.lens.inRack ? "#a66d26" : "#1b1b1b";
      ctx.lineWidth = state.lens.inRack ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.arc(sx, sy, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#1b1b1b";
      ctx.font = '11px "Microsoft YaHei", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText(m.label || m.id, sx, sy - 18);
      ctx.restore();
    }
  }

  // Passage frames stay in screen space even when covered by the lens.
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

  function drawApprentice(ctx, state) {
    const p = state.player;
    ctx.save();
    ctx.translate(p.x, p.y);

    // Anchor / Passive Sweep foot indicator
    if (p.anchor) {
      // Solid short copper line under feet = Actively Boarded
      ctx.strokeStyle = "#c2731a";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(-12, 2);
      ctx.lineTo(12, 2);
      ctx.stroke();
    } else if (p.passiveInsideLive) {
      // Dashed ring under feet = Passively swept, click feet to board in place!
      ctx.strokeStyle = "#1d4e89";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(-14, 3);
      ctx.lineTo(14, 3);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Minimalist geometric apprentice figure (height = 44px, foot width = 16px)
    const walkBob = p.walking ? Math.abs(Math.sin(state.tick * 0.28)) * 2.5 : 0;
    ctx.fillStyle = "#1b1b1b";
    ctx.strokeStyle = "#1b1b1b";
    ctx.lineWidth = 1.6;

    // Legs (16px stance span)
    const swing = p.walking ? Math.sin(state.tick * 0.28) * 5 : 0;
    ctx.beginPath();
    ctx.moveTo(-3, -16 - walkBob);
    ctx.lineTo(-5 - swing, 0);
    ctx.moveTo(3, -16 - walkBob);
    ctx.lineTo(5 + swing, 0);
    ctx.stroke();

    // Torso box (width 14)
    ctx.fillStyle = "#fff";
    ctx.fillRect(-7, -34 - walkBob, 14, 18);
    ctx.strokeRect(-7, -34 - walkBob, 14, 18);

    // Head circle (top at y = -44)
    ctx.beginPath();
    ctx.arc(0, -39 - walkBob, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Facing dot
    ctx.fillStyle = "#1b1b1b";
    ctx.beginPath();
    ctx.arc(p.facing * 2.5, -39 - walkBob, 1.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawLensFrameAndFeedback(ctx, state) {
    if (!Optics.isLiveActive(state.lens)) return;
    const L = state.lens;
    const conflict = state.feedback.conflict;

    ctx.save();
    // Circular optical rim
    ctx.beginPath();
    ctx.arc(L.x, L.y, L.r, 0, Math.PI * 2);
    ctx.strokeStyle = conflict ? "#b83624" : L.dragging ? "#c2731a" : "#1b1b1b";
    ctx.lineWidth = conflict ? 4.5 : L.dragging ? 3.5 : 2.5;
    ctx.stroke();

    // Center crosshair
    ctx.strokeStyle = "rgba(27, 27, 27, 0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(L.x - 6, L.y);
    ctx.lineTo(L.x + 6, L.y);
    ctx.moveTo(L.x, L.y - 6);
    ctx.lineTo(L.x, L.y + 6);
    ctx.stroke();

    // Grab handle / knob at bottom-right rim (touch friendly)
    const ang = Math.PI * 0.25;
    const hx = L.x + Math.cos(ang) * L.r;
    const hy = L.y + Math.sin(ang) * L.r;
    const hx2 = L.x + Math.cos(ang) * (L.r + 36);
    const hy2 = L.y + Math.sin(ang) * (L.r + 36);

    ctx.strokeStyle = "#1b1b1b";
    ctx.lineWidth = 7;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(hx2, hy2);
    ctx.stroke();

    ctx.fillStyle = L.dragging ? "#fdf5e6" : "#fff";
    ctx.strokeStyle = "#1b1b1b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(hx2, hy2, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Gold alignment star(s) when within +-6px true-connectivity preview
    const snap = state.feedback.snapPreview;
    if (snap && snap.stars && snap.stars.length > 0) {
      for (const st of snap.stars) {
        drawGoldStar(ctx, st.x, st.y, st.exact ? 8 : 6.5);
      }
    }

    ctx.restore();
  }

  function drawGoldStar(ctx, x, y, r) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "#e6a825";
    ctx.strokeStyle = "#1b1b1b";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const rad = i % 2 === 0 ? r : r * 0.42;
      const a = (i * Math.PI) / 4;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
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
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rip.x, rip.y, 6 + t * 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Unreachable target -> gray short bar at brink (不得只靠颜色区分)
    const bm = state.feedback.blockedMarker;
    if (bm) {
      ctx.save();
      ctx.strokeStyle = "#7a766d";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(bm.x, bm.y - 10);
      ctx.lineTo(bm.x, bm.y + 10);
      ctx.moveTo(bm.x - 6, bm.y);
      ctx.lineTo(bm.x + 6, bm.y);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Conflict outline around apprentice when drag/rack blocked
    const conf = state.feedback.conflict;
    if (conf && conf.highlightPlayer) {
      ctx.save();
      ctx.strokeStyle = "#b83624";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(state.player.x - 13, state.player.y - 47, 26, 50);
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  function drawDebugOverlay(ctx, state, level, pointer) {
    const zones = Optics.getDebugOpticalZones(state.lens, state.stamp);
    const g = state.navGraph;

    ctx.save();

    // 1. Optical Zones & Blind Ring
    if (zones.blindRing) {
      ctx.strokeStyle = "rgba(184, 54, 36, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(zones.blindRing.x, zones.blindRing.y, zones.blindRing.rInner, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 2. NavGraph Blocked Headroom Segments (Red)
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

    // 3. NavGraph Walkable Treads (Bright Green) & Foot-Center Range (Thick Green)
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

        // Node ID & endpoints
        ctx.fillStyle = "#0e5e2d";
        ctx.font = "10px Consolas, monospace";
        ctx.textAlign = "center";
        ctx.fillText(`N${n.id}[${Math.round(n.sx1)}..${Math.round(n.sx2)}]`, (n.sx1 + n.sx2) * 0.5, n.y - 6);
      }

      // Edges (Seam connections)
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

    // 4. Apprentice Clearance Box (16 x 46) & Anchor Vector
    ctx.strokeStyle = "#1d4e89";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(state.player.x - 8, state.player.y - 46, 16, 46);
    if (state.player.anchor) {
      ctx.strokeStyle = "#c2731a";
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(state.player.x, state.player.y);
      ctx.lineTo(state.player.anchor.qx, state.player.anchor.qy);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 5. Top-left Telemetry Box
    const mapped = Optics.screenToBase(pointer.x, pointer.y, state.lens, state.stamp);
    const lines = [
      `DEBUG (G) | Level: ${level.id} | Layer@Mouse: ${mapped.layer} (${mapped.effM}x)`,
      `Mouse Screen: (${Math.round(pointer.x)}, ${Math.round(pointer.y)}) -> Base: (${Math.round(mapped.x)}, ${Math.round(mapped.y)})`,
      `Lens: ${state.lens.inRack ? "IN RACK" : `mount=${state.lens.mountId} L=(${state.lens.x.toFixed(1)}, ${state.lens.y.toFixed(1)}) R=${state.lens.r} M=${state.lens.m}`}`,
      `Player: (${state.player.x.toFixed(1)}, ${state.player.y.toFixed(1)}) | Anchor: ${
        state.player.anchor
          ? `ACTIVE q=(${state.player.anchor.qx.toFixed(1)}, ${state.player.anchor.qy.toFixed(1)})`
          : state.player.passiveInsideLive
          ? "PASSIVE_IN_LENS"
          : "BASE_OUTSIDE"
      }`,
      `Snap: ${
        state.feedback.snapPreview
          ? `dist=${state.feedback.snapPreview.dist.toFixed(1)}px stars=${state.feedback.snapPreview.stars.length}`
          : "none"
      } | Conflict: ${state.feedback.conflict ? state.feedback.conflict.reason : "none"}`
    ];

    ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
    ctx.strokeStyle = "#1b1b1b";
    ctx.lineWidth = 1;
    ctx.fillRect(10, 10, 620, 88);
    ctx.strokeRect(10, 10, 620, 88);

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

    // 1. Base 1x World
    drawWireframeWorld(ctx, state, level, false, opts && opts.blind);

    // 2. Live Lens Clipped World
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

      ctx.restore();
    }

    // 3. Rails, Sockets, Apprentice, Lens Frame & Feedback
    drawRailsAndSockets(ctx, state, level);
    drawPassages(ctx, state, level);
    drawApprentice(ctx, state);
    drawLensFrameAndFeedback(ctx, state);
    drawFeedbackOverlays(ctx, state);

    // 4. Optional G-key Debug Layer
    if (opts && opts.debug) {
      drawDebugOverlay(ctx, state, level, opts.pointer);
    }

    // 5. Minimal Victory Banner
    if (state.won) {
      ctx.save();
      ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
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
