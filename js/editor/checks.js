// Shared by the browser editor and headless checks v3.0. Level data is read-only.
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(
      require("../core/optics.js"),
      require("../core/nav-graph.js"),
      require("../core/world-state.js")
    );
  } else {
    const oa = root.OA;
    oa.EditorChecks = factory(oa.Optics, oa.NavGraph, oa.WorldState);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Optics, Nav, World) {
  "use strict";

  function check(condition, message) {
    if (!condition) throw new Error(message);
  }

  function record(value, label) {
    check(value && typeof value === "object" && !Array.isArray(value), label + "应为对象");
  }

  function text(value, label, max = 128) {
    check(typeof value === "string" && value.length <= max, label + "应为不超过 " + max + " 字的文本");
  }

  function id(value, label) {
    text(value, label, 96);
    check(value.trim().length > 0, label + "不能为空");
  }

  function number(value, label, min = -4096, max = 4096) {
    check(Number.isFinite(value) && value >= min && value <= max, label + "须为 " + min + " 至 " + max + " 的数值");
  }

  function point(p, label) {
    record(p, label);
    number(p.x, label + " x");
    number(p.y, label + " y");
    if (p.name !== undefined) text(p.name, label + "名称");
  }

  function entries(items, label, max, visit, requireId = true) {
    check(Array.isArray(items) && items.length <= max, label + "应为数组，最多 " + max + " 项");
    const ids = new Set();
    for (const [i, item] of items.entries()) {
      const tag = label + "第 " + (i + 1) + " 项";
      record(item, tag);
      if (requireId || item.id !== undefined) {
        id(item.id, tag + "编号");
        check(!ids.has(item.id), tag + "编号重复");
        ids.add(item.id);
      }
      if (item.label !== undefined) text(item.label, tag + "标签");
      visit(item, tag);
    }
    return ids;
  }

  function validateRoom(room, label) {
    record(room, label);
    entries(room.solids, label + "实体", 128, (r, tag) => {
      point(r, tag);
      number(r.w, tag + "宽度", 1);
      number(r.h, tag + "高度", 1);
      if (r.terrain !== undefined) {
        check(
          r.terrain === "fixed" || r.terrain === "platform",
          tag + "的地形分类须为 fixed（固定地形）或 platform（独立平台）"
        );
      }
      for (const flag of ["disabled", "nonWalkable"]) {
        if (r[flag] !== undefined) check(typeof r[flag] === "boolean", tag + "的 " + flag + " 应为布尔值");
      }
    });
    if (room.markers !== undefined) {
      entries(
        room.markers,
        label + "标记",
        128,
        (m, tag) => {
          if (m.kind === "zone") {
            number(m.x1, tag + "左端");
            number(m.x2, tag + "右端");
            number(m.y, tag + "高度");
          } else {
            check(m.kind === "crosshair" || m.kind === "label", tag + "类型不支持");
            point(m, tag);
          }
        },
        false
      );
    }
  }

  function validate(lv) {
    record(lv, "关卡");
    id(lv.id, "关卡编号");
    if (lv.key !== undefined) id(lv.key, "关卡标识");
    for (const field of ["chapter", "title", "name", "noteIntro", "noteClear"]) {
      if (lv[field] !== undefined) text(lv[field], field, 512);
    }
    point(lv.start, "出生点");
    point(lv.goal, "终点");
    check(lv.start.room === undefined || lv.start.room === 0, "出生点应在前景");
    check(lv.goal.room === undefined || [0, 1].includes(lv.goal.room), "终点层号应为 0 或 1");
    if (lv.worldWidth !== undefined) number(lv.worldWidth, "世界宽度", Optics.LOGIC_W, 4096);
    if (lv.camera !== undefined) {
      record(lv.camera, "取景配置");
      for (const field of ["westX", "eastX", "eastEnterX", "westEnterX", "pad"]) {
        if (lv.camera[field] !== undefined) number(lv.camera[field], "取景参数 " + field, 0, 4096);
      }
    }
    validateRoom(lv, "前景");
    if (lv.backRoom !== undefined) validateRoom(lv.backRoom, "后景");
    if (lv.passages !== undefined) entries(lv.passages, "换层门", 32, point);
    check(lv.backRoom || (!lv.passages?.length && !lv.goal.room), "换层门或后景出口需要后景数据");

    const mounts = entries(lv.mounts, "镜架", 32, (m, tag) => {
      if (m.name !== undefined) text(m.name, tag + "名称");
      if (m.kind === "rail") {
        for (const key of ["x1", "y1", "x2", "y2"]) number(m[key], tag + " " + key);
        check(m.x1 !== m.x2 || m.y1 !== m.y2, tag + "的导轨两端不能重合");
        if (m.defaultT !== undefined) number(m.defaultT, tag + "默认进度", 0, 1);
      } else {
        check(m.kind === "free", tag + "只支持手持镜或直轨");
      }
      for (const key of ["defaultX", "defaultY", "socketX", "socketY"]) {
        if (m[key] !== undefined) number(m[key], tag + " " + key);
      }
    });
    check(mounts.size > 0, "请提供至少一个手持镜或直轨插座");
    const lens = lv.initialLens;
    point(lens, "初始镜心");
    number(lens.r, "透镜半径", 24, 360);
    check(lens.m === 2 || lens.m === 0.5, "透镜倍率只支持 2 或 0.5");
    if (lv.lensOptions !== undefined) {
      check(Array.isArray(lv.lensOptions) && lv.lensOptions.length > 0 && lv.lensOptions.length <= 2, "可选镜片应为 1 至 2 项的数组");
      const seen = new Set();
      for (const opt of lv.lensOptions) {
        check(opt === 2 || opt === 0.5, "可选镜片倍率只支持 2 或 0.5");
        check(!seen.has(opt), "可选镜片倍率不能重复");
        seen.add(opt);
      }
      check(seen.has(lens.m), "初始透镜倍率须包含在 lensOptions 中");
    }
    if (lens.t !== undefined) number(lens.t, "导轨进度", 0, 1);
    if (lens.inRack !== undefined) check(typeof lens.inRack === "boolean", "透镜在架状态应为布尔值");
    check((lens.inRack && lens.mountId == null) || mounts.has(lens.mountId), "初始透镜找不到对应镜架");
    check(lv.initialStamp === undefined, "此版只支持一面活动镜，暂不支持拓片");
    return lv;
  }

  // Drop reachability preview delegates directly to Nav.computeSingleDropPreview so editor and game always agree.

  function inspect(lv, room = 0) {
    const errors = [];
    const warnings = [];
    const state = World.createLevelState(lv);
    const levels = [lv];
    const graphs = [state.navGraph];
    if (lv.backRoom) {
      const back = World.roomLevel(lv, 1);
      levels.push(back);
      graphs.push(Nav.buildNavGraph(state, back));
    }
    function floorAt(layer, p, tolerance = Nav.FLAT_TOL) {
      if (!graphs[layer]) return null;
      const node = Nav.findStandingNode(graphs[layer], p.x, p.y, tolerance);
      return node && Nav.bodyBoxClearAt(p.x, node.y, state, levels[layer]) ? node : null;
    }

    const spawn = floorAt(0, lv.start, 1e-4);
    if (!spawn) errors.push("初始镜位下出生点站不稳，请将脚点放在前景路面并留足头顶空间。");
    if (!lv.solids.length) warnings.push("前景没有实体，请添加可站立的地形或平台。");
    if (lv.backRoom) {
      if (!lv.backRoom.solids.length) warnings.push("后景没有实体。");
      if (!lv.passages?.length) warnings.push("还没有换层门，学徒无法进入后景。");
    }
    let entrance = null;
    for (const door of lv.passages || []) {
      const front = floorAt(0, door);
      const back = floorAt(1, door);
      if (front && back) {
        if (!entrance) entrance = back;
      } else {
        const side = !front && !back ? "两层" : front ? "后景" : "前景";
        warnings.push("换层门「" + (door.name || door.id) + "」" + side + "初始无法站稳，请检查门槛或镜位。");
      }
    }

    // Check goal visibility & threshold standability (including valid concave/convex door images!)
    const goalRoom = lv.goal.room ?? 0;
    const goalState = { ...state, room: goalRoom, navGraph: graphs[goalRoom] };
    const thresholds = graphs[goalRoom] ? World.getVisibleGoalThresholds(goalState, lv, graphs[goalRoom]) : [];
    const safeGoal = thresholds.some((th) => floorAt(goalRoom, { x: th.x, y: th.y }));
    if (!safeGoal) warnings.push("终点在初始镜位下不可见、门槛被遮挡或缺少安全落脚点，可移镜后再检查。");

    const startNode = room === 1 ? entrance : spawn;
    const startPoint = room === 1 ? (lv.passages || []).find((d) => floorAt(1, d) === entrance) : lv.start;
    const dropPreview =
      graphs[room] && levels[room] && startNode && startPoint
        ? Nav.computeSingleDropPreview(graphs[room], state, levels[room], startNode, startPoint.x)
        : { walkNodes: [], floors: [], links: [] };
    const reachable = dropPreview.walkNodes.map((n) => ({ x1: n.fx1, x2: n.fx2, y: n.y }));

    return {
      errors,
      warnings,
      reachable,
      dropReachable: dropPreview.floors,
      dropLinks: dropPreview.links
    };
  }

  function settleMotion(state, lv, maxFrames = 1200) {
    for (let frame = 0; state.player.walking && frame < maxFrames; frame++) {
      World.step(state, lv, 1 / 60);
    }
    return !state.player.walking;
  }

  // Replay only an explicitly supplied trusted route.
  function replay(lv, steps) {
    const fail = (reason) => ({ won: false, message: reason + "。仅检查了这条路线，其他解法仍可能成立。" });
    if (!Array.isArray(steps) || !steps.length) return { won: false, message: "没有可供复测的原解。" };
    let index = 0;
    try {
      const state = World.createLevelState(lv);
      if (
        !Nav.findStandingNode(state.navGraph, lv.start.x, lv.start.y, 1e-4) ||
        !Nav.bodyBoxClearAt(lv.start.x, lv.start.y, state, lv)
      ) {
        return { won: false, message: "初始镜位下出生点站不稳，请先调整出生位置。" };
      }
      for (const s of steps) {
        index++;
        let action;
        switch (s.op) {
          case "dragLens": {
            action = World.beginLensDrag(state, lv);
            if (!action.ok) break;
            const drag = World.updateLensDrag(state, lv, s.x, s.y);
            action = World.endLensDrag(state, lv);
            if (!settleMotion(state, lv)) return fail("第 " + index + " 步下落超时");
            if (!drag.ok || (drag.blocked && !s.expectBlocked)) {
              action = { ok: false, reason: state.feedback.conflict?.reason || "移镜受阻" };
            }
            break;
          }
          case "clickWalk":
            action = World.clickSurface(state, lv, s.x, s.y);
            if (!settleMotion(state, lv)) return fail("第 " + index + " 步行走或下落超时");
            break;
          case "rackLens":
            action = World.rackLens(state, lv);
            if (!settleMotion(state, lv)) return fail("第 " + index + " 步收镜下落超时");
            break;
          case "mountLens":
            if (!World.getMountById(lv, s.mountId)) return fail("第 " + index + " 步所需的镜架已不存在");
            if (s.m !== undefined && !World.getLensOptions(lv).includes(s.m)) {
              return fail("第 " + index + " 步指定的透镜倍率不可用");
            }
            action = World.mountLens(state, lv, s.mountId, s.x, s.y, s.m);
            if (!settleMotion(state, lv)) return fail("第 " + index + " 步装镜下落超时");
            break;
          case "usePassage":
            action = World.usePassage(state, lv, s.passageId);
            break;
          default:
            return fail("第 " + index + " 步的动作无法识别");
        }
        if (!action.ok && !s.expectReject) return fail("第 " + index + " 步未完成，" + (action.reason || "操作被拒绝"));
        if (state.won) return { won: true, message: "原解可用，第 " + index + " 步抵达终点。" };
      }
      return fail("原解没有到达终点");
    } catch (err) {
      return fail("第 " + index + " 步复测中止，" + err.message);
    }
  }

  return { validate, inspect, replay };
});
