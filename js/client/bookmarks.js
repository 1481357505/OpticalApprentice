// A bookmark is a settled position, never a running gesture, route or fall.
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("../core/optics.js"), require("../core/world-state.js"));
  } else {
    root.OA.Bookmarks = factory(root.OA.Optics, root.OA.WorldState);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Optics, World) {
  "use strict";

  const PREFIX = "oa-bookmark-v1:";
  const layouts = new WeakMap();
  function layoutOf(level) {
    if (!layouts.has(level)) {
      // Edits to a title or walkthrough must not invalidate a playable position.
      const { id, worldWidth, start, goal, solids, backRoom, passages, mounts, initialLens, initialStamp, lensOptions } = level;
      layouts.set(level, JSON.stringify({ id, worldWidth, start, goal, solids, backRoom, passages, mounts, initialLens, initialStamp, lensOptions }));
    }
    return layouts.get(level);
  }

  function pack({ room, player, lens }) {
    return [room, player.x, player.y, player.facing, lens.inRack ? null : lens.mountId, lens.x, lens.y, lens.t, lens.m];
  }

  function unpack(row, level, initial) {
    if (!Array.isArray(row) || row.length !== 9) throw Error("Invalid bookmark");
    const [room, x, y, facing, id, lx, ly, t, m] = row;
    const width = Optics.getWorldWidth(level);
    const mount = id === null ? null : World.getMountById(level, id);
    if ((room !== 0 && !(room === 1 && level.backRoom)) || ![1, -1].includes(facing) ||
        ![x, y, lx, ly, t].every(Number.isFinite) || x < 0 || x > width || y < 0 || y > Optics.LOGIC_H ||
        lx < 0 || lx > width || ly < 0 || ly > Optics.LOGIC_H || t < 0 || t > 1 ||
        !World.getLensOptions(level).includes(m) || (id !== null && !mount)) throw Error("Invalid bookmark position");
    if (mount && mount.kind === "rail") {
      const pt = Optics.getRailPoint(mount, t);
      if (Math.hypot(pt.x - lx, pt.y - ly) > 0.01) throw Error("Invalid rail position");
    }
    return {
      room, won: false,
      player: { ...initial.player, x, y, facing, lastSafeStand: { x, y }, support: null },
      lens: { ...initial.lens, inRack: id === null, mountId: id, x: lx, y: ly, t, m },
      stamp: initial.stamp
    };
  }

  function create(getStorage) {
    const cache = new Map();
    const storageKey = (level) => PREFIX + (level.key || level.id);

    // A blocked file:// origin or a full quota still permits switching pages in this session.
    function write(level, data) {
      const key = storageKey(level);
      cache.set(key, data);
      try {
        if (data) getStorage().setItem(key, JSON.stringify(data));
        else getStorage().removeItem(key);
      } catch (_e) { /* session only */ }
    }

    function read(level) {
      const key = storageKey(level);
      if (!cache.has(key)) {
        try {
          cache.set(key, JSON.parse(getStorage().getItem(key)));
        } catch (_e) {
          cache.set(key, null);
        }
      }
      const data = cache.get(key);
      return data && data.layout === layoutOf(level) && Array.isArray(data.steps) &&
        data.steps.length > 1 && data.steps.length <= 81 ? data : null;
    }

    function save(level, state, pending = null, elapsed = 0) {
      if (state.player.walking || state.player.falling || state.lens.dragging || state.dragPreSnapshot) return;
      if (state.won || !state.history.length) {
        if (read(level)) write(level, null);
        return;
      }
      if (!state.player.support) return;
      const steps = state.history.map(pack);
      steps.push(pack(state));
      write(level, { layout: layoutOf(level), steps, pending, elapsed: Math.round(elapsed * 10) / 10 });
    }

    function restore(level) {
      const data = read(level);
      if (!data) return null;
      try {
        const state = World.createLevelState(level);
        const initial = World.makeSnapshot(state);
        const steps = data.steps.map((row) => unpack(row, level, initial));
        World.restoreSnapshot(state, steps.pop(), level);
        if (!state.player.support || World.checkVictory(state, level)) throw Error("Invalid standing position");
        state.history = steps;
        const pending = state.lens.inRack && World.getLensOptions(level).includes(data.pending) ? data.pending : null;
        const elapsed = Number.isFinite(data.elapsed) && data.elapsed > 0 ? data.elapsed : 0;
        return { state, pending, elapsed };
      } catch (_e) {
        write(level, null);
        return null;
      }
    }

    return { save, restore, has: (level) => !!read(level) };
  }

  return { create };
});
