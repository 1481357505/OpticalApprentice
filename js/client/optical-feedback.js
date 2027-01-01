// Compare the two real walking surfaces on either side of a lens operation.
// No candidate graphs, solution coordinates, or changes to the physics state.
(function (root, create) {
  if (typeof module === "object" && module.exports) {
    module.exports = create(require("../core/world-state.js"), require("../core/optics.js"));
  } else {
    root.OA.OpticalFeedback = create(root.OA.WorldState, root.OA.Optics);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (World, Optics) {
  "use strict";

  // A single dry run on a private copy, through the same fall / headroom
  // checks as a tap. A held comparison never writes an undo or a clear.
  function previewRack(state, level) {
    if (state.won || state.lens.inRack || state.lens.dragging || state.player.walking || state.player.falling) return null;
    const sheet = World.createLevelState(level);
    World.restoreSnapshot(sheet, World.makeSnapshot(state), level);
    const result = World.rackLens(sheet, level);
    if (result.startedFall) {
      for (let i = 0; i < 300 && sheet.player.falling; i++) World.step(sheet, level, 1/60);
      if (sheet.player.falling) return null;
    }
    sheet.won = false;
    sheet.player.landedTimer = 0;
    sheet.tick = state.tick;
    return {sheet, ok:result.ok, drop:!!result.startedFall, lens:{...state.lens},
      origin:{x:state.player.x, y:state.player.y, facing:state.player.facing}};
  }

  function doorPair(state, level) {
    const L = state.lens;
    if (!Optics.isLiveActive(L) || L.m >= 1 || !level.goal || state.room !== (level.goal.room ?? 0)) return null;
    const ends = World.getVisibleGoalThresholds(state, level);
    const base = ends.find(t => t.layer === "base");
    const copy = ends.find(t => t.layer === "live");
    if (!base || !copy) return null;
    const room = World.roomLevel(level, state.room);
    const points = [];
    for (const t of [base, copy]) {
      const x = t.x, y = t.rawY - 24 * t.scale;
      const distance = Math.hypot(x - L.x, y - L.y);
      // A sliver of the frame or a star behind a solid gets no highlight.
      if ((t === base ? distance - L.r : L.r - distance) < 11 * t.scale ||
          Optics.isVerticalColumnBlocked(x, y - 7 * t.scale, y + 7 * t.scale, state, room)) return null;
      points.push({ x, y, scale:t.scale });
    }
    return points;
  }

  // The other sheet only changes when the geometry is rebuilt. Walking can
  // change whether the person is at a door, never whether both sills exist.
  const frames = new WeakMap();
  function doorways(state, level) {
    if (!level.backRoom || !level.passages?.length) return [];
    const graph = state.navGraph;
    const prev = graph && frames.get(graph);
    if (prev && prev.level === level && prev.room === state.room) return prev.list;
    const list = level.passages.map(d => World.inspectDoorway(state, level, d.id));
    if (graph) frames.set(graph, {level, room:state.room, list});
    return list;
  }
  function openDoors(state, level) {
    return doorways(state, level).filter(d => d?.bothSidesClear).map(d => d.door);
  }

  function footContact(state) {
    const p = state.player;
    if (p.falling || state.won || !p.support) return null;
    const n = state.navGraph.nodes.find(n => Math.abs(n.y-p.y) < .6 && n.sx1 <= p.x && n.sx2 >= p.x);
    if (!n) return null;
    return {x:p.x, y:p.y, a:Math.max(n.sx1, p.x-58), b:Math.min(n.sx2, p.x+58)};
  }

  function measure(state, level) {
    const p = state.player, g = state.navGraph;
    if (!g || p.falling || state.won) return null;
    const nodes = Array.from(World.getReachableNodeIds(g, p.x, p.y), id => g.nodes[id]);
    const spans = [];
    for (const n of nodes) {
      for (const part of n.parts) {
        // One tread can be interrupted by a low lintel. Clip to the portion
        // this player can actually stand on before inspecting its ends.
        const a = Math.max(n.sx1, part.x1), b = Math.min(n.sx2, part.x2);
        if (b - a >= 4) spans.push({a, b, y:n.y, id:part.sourceId, layer:part.layer});
      }
    }
    const joins = [];
    for (const seam of g.rimConnections) {
      if (!seam.exact) continue;
      const {x, y} = seam;
      const near = spans.filter(s => Math.abs(s.y - y) <= 0.6);
      const left = near.find(s => Math.abs(s.b - x) <= 0.6);
      const right = near.find(s => Math.abs(s.a - x) <= 0.6);
      if (!left || !right || left.id === right.id || left.layer === right.layer) continue;
      joins.push({x, y, a:Math.max(left.a, x-88), b:Math.min(right.b, x+88), left:left.id, right:right.id});
    }
    const blocks = g.blockedIntervals.filter(b => b.x2 - b.x1 >= 8 && b.x2 - b.x1 <= 260 &&
      nodes.some(n => Math.abs(n.y - b.y) < 0.6 &&
        (Math.abs(n.sx2 - b.x1) < 1 || Math.abs(n.sx1 - b.x2) < 1)));
    return {room:state.room, nodes, blocks, joins, pair:doorPair(state, level),
      doors:openDoors(state, level), carried:!!p.support?.carriedByLive,
      caught:state.lens.inRack ? footContact(state) : null};
  }

  function change(before, after) {
    if (!before || !after || before.room !== after.room) return null;
    const joins = after.joins.filter(j =>
      !before.joins.some(k => j.left === k.left && j.right === k.right));
    // A vanished board may leave a real roof exactly under the shoes.
    if (before.carried && after.caught && !before.caught) joins.push(after.caught);
    // A doorway can become passable without joining two different solids.
    if (!joins.length) {
      for (const {x1, x2, y} of before.blocks) {
        const n = after.nodes.find(n => Math.abs(n.y-y) < .6 && n.sx1 < x1-4 && n.sx2 > x2+4);
        if (!n) continue;
        joins.push({x:(x1+x2)/2, y, a:Math.max(n.sx1,x1-14), b:Math.min(n.sx2,x2+14), clearance:true});
        break;
      }
    }
    const pair = !before.pair && after.pair;
    const doors = after.doors.filter(d => !before.doors.some(old => old.id === d.id));
    return joins.length || doors.length || pair ? {joins, doors, pair, age:0, duration:pair ? 1.48 : .78} : null;
  }

  // Short glints use the same four-point cut as the engraved star on the door.
  function glint(c, x, y, radius) {
    const g = c.createRadialGradient(x,y,0,x,y,radius*1.52);
    g.addColorStop(0, "#fff6bcec");
    g.addColorStop(.4, "#ffd26387");
    g.addColorStop(1, "#e49a2800");
    c.fillStyle = g;
    c.fillRect(x-radius*1.6,y-radius*1.6,radius*3.2,radius*3.2);
    c.beginPath();
    c.moveTo(x,y-radius);
    for (const [dx,dy] of [[.16,-.16],[.8,0],[.16,.16],[0,1],[-.16,.16],[-.8,0],[-.16,-.16]]) {
      c.lineTo(x+dx*radius,y+dy*radius);
    }
    c.closePath();
    c.strokeStyle = "#a45d15";
    c.lineWidth = 1.25;
    c.stroke();
    c.fillStyle = "#fffad9";
    c.fill();
  }

  function draw(c, cue, still) {
    if (!cue) return;
    const t = still ? .25 : cue.age / .78;
    // A paired frame closes on its own threshold. No star here: the player
    // still needs to step through, and this door is not the chapter exit.
    if (t < 1 && cue.doors?.length) {
      c.save();
      const gap = still ? 0 : 16 * Math.pow(Math.max(0, 1 - 2.6*t), 3);
      c.globalAlpha *= still ? .95 : Math.min(1, 14*t, (1-t)*1.85);
      c.lineWidth = 3;
      c.lineCap = "round";
      c.lineJoin = "round";
      for (const {x,y} of cue.doors) {
        for (const sign of [-1,1]) {
          const inner = x + sign*gap;
          const outer = inner + sign*21;
          c.strokeStyle = "#28838d";
          c.beginPath();
          c.moveTo(inner, y-61);
          c.lineTo(outer, y-61);
          c.lineTo(outer, y-1);
          c.lineTo(inner, y-1);
          c.stroke();
        }
        if (gap < 1) {
          c.strokeStyle = "#fff4b3";
          c.beginPath();
          c.moveTo(x-20,y-2);
          c.lineTo(x+20,y-2);
          c.stroke();
        }
      }
      c.restore();
    }
    if (t < 1 && cue.joins.length) {
      c.save();
      c.globalAlpha *= still ? .86 : Math.min(1, t*12, (1-t)*1.65);
      const reach = 1 - Math.pow(1 - Math.min(1,t*1.75), 3);
      for (const {x,y,a,b,clearance} of cue.joins) {
        const x1 = x-(x-a)*reach, x2 = x+(b-x)*reach;
        // Let a newly clear doorway catch light in the negative space.
        // Keep the four-point symbol exclusive to actual doors.
        const h = clearance ? 44 : 12;
        const wash = c.createLinearGradient(x,y,x,y-h);
        wash.addColorStop(0, "#ffbf4685");
        wash.addColorStop(1, "#ffda7100");
        c.fillStyle = wash;
        c.beginPath();
        c.moveTo(x1,y);
        c.lineTo(x1+(x-x1)*.32,y-h);
        c.lineTo(x2-(x2-x)*.32,y-h);
        c.lineTo(x2,y);
        c.fill();
        const fill = c.createLinearGradient(x1-1,y,x2+1,y);
        fill.addColorStop(0, "#ecc15b00");
        fill.addColorStop(.18, "#ed9827");
        fill.addColorStop(.5, "#ffde76");
        fill.addColorStop(.82, "#ed9827");
        fill.addColorStop(1, "#ecc15b00");
        c.fillStyle = fill;
        c.fillRect(x1,y-1,x2-x1,6);
        c.fillStyle = "#fff9c9";
        c.fillRect(x1+1,y,Math.max(0,x2-x1-2),1.8);
      }
      c.restore();
    }
    if (!cue.pair) return;
    cue.pair.forEach(({x,y,scale}, i) => {
      const u = still ? .5 : (cue.age - (cue.joins.length ? .22 : 0) - i*.46)/.8;
      if (u <= 0 || u >= 1) return;
      c.save();
      const pulse = Math.sin(Math.PI*u);
      c.globalAlpha *= pulse;
      glint(c,x,y,(9 + 13*pulse)*Math.sqrt(scale));
      c.restore();
    });
  }

  return {measure, change, doorPair, doorways, openDoors, footContact, previewRack, draw};
});
