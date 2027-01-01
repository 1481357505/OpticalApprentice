// Contextual Next-Step Hint Engine (read-only; never mutates game state).
// Uses player-visible landmarks & visual stop cues (zero coordinates or pixel numbers),
// plus an optional suggested lens center `spot` only rendered when the player explicitly asks.
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(
      require("../core/optics.js"),
      require("../core/nav-graph.js"),
      require("../core/world-state.js")
    );
  } else {
    root.OA = root.OA || {};
    root.OA.Hints = factory(root.OA.Optics, root.OA.NavGraph, root.OA.WorldState);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Optics, NavGraph, WorldState) {
  "use strict";

  function canWalkTo(state, lv, tx, ty, tolX = 5, tolY = 6) {
    if (!state || !state.navGraph || state.player.falling) return false;
    const activeLv = WorldState.roomLevel(lv, state.room);
    const plan = NavGraph.planWalkPath(state.navGraph, state, activeLv, state.player.x, state.player.y, tx, ty);
    if (!plan || !plan.ok || plan.blockedMarker || !plan.waypoints || !plan.waypoints.length) return false;
    const end = plan.waypoints[plan.waypoints.length - 1];
    return Math.abs(end.x - tx) <= tolX && Math.abs(end.y - ty) <= tolY;
  }

  function canReachGoalNow(state, lv) {
    const goalRoom = lv.goal.room ?? 0;
    if (state.room !== goalRoom) return false;
    const thresholds = WorldState.getVisibleGoalThresholds(state, lv);
    return thresholds.some((th) => canWalkTo(state, lv, th.x, th.y, Math.max(14, th.tolX), 10));
  }

  function make(stage, text, spot = null, walkSpot = null, uiTarget = null) {
    return { stage, text, spot, walkSpot, uiTarget };
  }

  // ---------------- 1-1 初见 ----------------
  function hintFirstSight(state, lv) {
    const px = state.player.x;
    const L = state.lens;
    // Keep the first page concrete. The observation and idea are intentionally
    // distinct from the optional, exact action and its position marker.
    const lesson = (observation, idea, action) => ({ ...action, observation, idea });
    if (canReachGoalNow(state, lv)) {
      return lesson("从脚下沿着桥面往右看，路还断着吗？", "只要眼前的路连着，就可以一次走到星门。",
        make("直达终点", "保持镜片不动，点最右边的星门。", null, {
          x: lv.goal.x, y: lv.goal.y, label: "点星门"
        }));
    }
    const gate = lv.solids.find(s => s.id === "gate");
    if (gate && px < gate.x + gate.w + NavGraph.HALF_FOOT && canWalkTo(state, lv, 546, 360)) {
      return lesson("再比一比，门下的空隙现在有多高？", "人走出矮门前，要让这条缝一直开着。",
        make("门前 · 穿过矮门", "保持镜片不动，点矮门右边的桥面走过去。", null, {
          x: 546, y: 360, label: "点此穿过矮门"
        }));
    }
    if (px < 360) {
      if (L.inRack) {
        return make("门前 · 装回圆镜", "点「装回凸镜」或桥面上的圆环，把镜片装回轨道。");
      }
      return lesson("比一比学徒的身高和矮门下的空隙。", "镜片能放大石头，也能放大石头下面的空隙。学徒始终一样高。",
        make("门前 · 放大矮门", "把凸镜拖到矮门下方，等空隙比学徒高了，再点门后的桥面。", { x: 360, y: 360, m: 2 }));
    }
    if (px < 720) {
      if (L.inRack) {
        return make("门后 · 装回圆镜", "点「装回凸镜」或桥面上的圆环，把镜片装回轨道。");
      }
      if (canWalkTo(state, lv, 808, 360)) {
        return lesson("两道断口中，哪一道已经合上了？", "桥中间的石墩可以落脚。先站上去，再管另一道缝。",
          make("门后 · 走上中墩", "点两道断口之间的石墩，等学徒站稳。", null, {
            x: 808, y: 360, label: "点此走上中墩"
          }));
      }
      if (px > 670) {
        return make(
          "断口边缘 · 拉近岸接桥",
          "你正站在断口最边缘，向右硬推会让脚下路面缩回：把圆镜向左拉到左岸断口偏左，看到左岸伸向中墩接通就松手（或先退回门后空地，再把圆镜向右拖过中墩）。",
          { x: 570, y: 360, m: 2 }
        );
      }
      return lesson("刚才放大空隙帮你过了门。现在，放大桥上的缝会怎样？", "看看两道缝中间的石墩。镜心偏向它的一头时，另一头会伸得更远。",
        make("门后 · 接通左侧断口", "把镜心移到石墩右端。左边的缝一合上，就走到石墩上。", { x: 872, y: 360, m: 2 }));
    }
    if (L.inRack) {
      return make("中墩 · 装回开场位", "点「装回凸镜」，开场时的镜位正好接通右岸。");
    }
    if (L.x < 712 && px < 855) {
      return make("中墩 · 先走到右端", "先点击中墩靠右的一端往前走几步，再把圆镜向右拉回开场位置接通远岸。", null, {
        x: 872,
        y: 360,
        label: "先走到中墩右端"
      });
    }
    return lesson("还记得刚翻开这页时，哪一边的桥连着星门吗？", "已经走过的那截桥可以重新断开。只要让石墩的另一头伸出去就够了。",
      make("中墩 · 找回开场时的桥", "把镜心移到石墩左端，等右边的缝合上，再点星门。", { x: 744, y: 360, m: 2 }));
  }

  // ---------------- 1-2 逆行 ----------------
  function hintAgainstTheLens(state, lv) {
    const { x: px, y: py, support } = state.player;
    const src = support ? support.sourceId : "";
    const L = state.lens;
    if (canReachGoalNow(state, lv)) {
      return make("直达终点", "挡门的粗桥墩已经移开，直接点击左侧终点星门过关。");
    }
    if (py <= 320) {
      if (src === "start" || px < 220) {
        if (L.inRack || L.mountId !== "upper") {
          return make("上层 · 装回桥面轨道", "点击左上「桥面」圆圈插座（或「装入桥面」），把凸镜装回上层轨道。");
        }
        if (canWalkTo(state, lv, 266, 280)) {
          return make("第一幕 · 走上独立石板", "点击前方带中央三道刻痕的独立石板，站上去准备摆渡。", null, {
            x: 266,
            y: 280,
            label: "点此走上独立石板"
          });
        }
        return make(
          "第一幕 · 接回独立石板",
          "把上层圆镜移回左岸和石板之间，看到石板左端接上左岸后走上去。",
          { x: 374, y: 280, m: 2 }
        );
      }
      if (src === "boat") {
        if (canWalkTo(state, lv, 620, 280)) {
          return make("第一幕 · 走上固定桥面", "石板已经靠岸，点击右侧带斜纹的固定桥面走下石板。", null, {
            x: 620,
            y: 280,
            label: "点此走下石板"
          });
        }
        return make(
          "第一幕 · 反向拖动摆渡",
          "把上层圆镜向【左】拖：独立石板会和镜子反向移动，一直拖到石板右端靠上带斜纹的固定桥面就松手。",
          { x: 266, y: 280, m: 2 }
        );
      }
      if (L.inRack || L.mountId !== "upper") {
        return make("第二幕 · 装回桥面轨道", "先把凸镜装回上层「桥面」轨道，用来把右端桥头伸到下方石板上方。");
      }
      if (px >= 928 && px <= 972) {
        return make(
          "第三幕 · 撤桥落井",
          "你正站在下方石板正上方：轻点镜柄（或点「收镜」）撤去临时桥面竖直落下，也可直接点击下方石板迈落。",
          null,
          { x: 968, y: 520, label: "点此主动迈落（或直接收镜）" },
          "rack"
        );
      }
      if (canWalkTo(state, lv, 952, 280) || canWalkTo(state, lv, 952, 520)) {
        return make(
          "第三幕 · 落向下方石板",
          "伸出的桥头已经悬在下方石板正上方：直接点击右下方的石板主动落下（或先走到伸出的桥头上再收镜落下）。",
          null,
          { x: 968, y: 520, label: "点此主动落向下板" }
        );
      }
      return make(
        "第二幕 · 悬空伸长桥头",
        "站在固定桥面上，把上层圆镜向【右】拖到井口桥头处，直到伸出的临时桥面与右下方的石板上下重叠。",
        { x: 780, y: 280, m: 2 }
      );
    }
    if (src === "return") {
      if (!L.inRack && L.mountId === "upper") {
        return make(
          "第四幕 · 换装桥腹下轨",
          "你已落到下层石板：直接点击下层圆圈插座（或「装入桥腹」）一键把凸镜换到下轨。",
          null,
          { x: 968, y: 520, label: "点此插座换到下轨" },
          "socket:lower"
        );
      }
      if (L.inRack) {
        return make(
          "第四幕 · 装入桥腹轨道",
          "点击下层回廊上的圆圈插座（或「装入桥腹」），把凸镜装到下轨。",
          null,
          { x: 968, y: 520, label: "点此装入下轨" },
          "socket:lower"
        );
      }
      if (canWalkTo(state, lv, 744, 520)) {
        return make(
          "第四幕 · 关键一步：先下石板",
          "下板已接上左侧回廊！先点击左侧带斜纹的固定回廊【走下石板】，留在板上直接往回拉镜会被一起带回井边。",
          null,
          { x: 744, y: 520, label: "先点此走上固定回廊" }
        );
      }
      return make(
        "第四幕 · 乘板靠岸",
        "把下层圆镜向【右】拖到底，让下板反向载着你向【左】靠上带斜纹的固定回廊。",
        { x: 1048, y: 520, m: 2 }
      );
    }
    if (L.inRack || L.mountId !== "lower") {
      return make("第四幕 · 装入桥腹轨道", "先把凸镜装到下层「桥腹」轨道，准备把挡门的粗柱移开。");
    }
    return make(
      "第四幕 · 裁开挡门粗柱",
      "你已站稳在固定回廊上：把下层圆镜向【左】拖到粗桥墩右侧，盯着柱身直到中段从左镜缘消失、星门前通畅就松手。",
      { x: 836, y: 520, m: 2 }
    );
  }

  // ---------------- 1-3 消失的楼层 ----------------
  function hintTowerVanishingFloor(state, lv, ui) {
    const { x: px, y: py, support } = state.player;
    const src = support ? support.sourceId : "";
    const L = state.lens;
    const armed = !!(ui && ui.armedMountId);
    if (canReachGoalNow(state, lv)) {
      return make("塔顶回环 · 抵达", "塔顶通路已贯通，一路向左点击起点正上方的终点星门即可过关。");
    }
    if (py <= 215) {
      if (px > 840) {
        if (!L.inRack && L.x > 1250) {
          return make("第四幕 · 收镜过西缝", "先轻点镜柄（或点「收镜」）取下凸镜，准备去接通左侧屋顶的窄断口。");
        }
        if (L.inRack) {
          return make(
            "第四幕 · 接通屋顶窄缝",
            armed
              ? "把凸镜放到左侧屋顶窄断口偏右的楼板高度，放大两侧楼板合拢缺口。"
              : "先选取「凸镜 ×2」，再放到左侧屋顶窄断口偏右的楼板高度。",
            { x: 980, y: 200, m: 2 }
          );
        }
        return make(
          "第四幕 · 接通屋顶窄缝",
          "把凸镜移到左侧屋顶窄断口偏右的楼板高度，看到缺口合拢后一路向左走向星门。",
          { x: 980, y: 200, m: 2 }
        );
      }
      return make("塔顶回环", "继续向左点击终点星门即可过关。");
    }
    if (py > 320 && py < 400 && px < 1450) {
      if (px < 430) {
        if (canWalkTo(state, lv, 580, 360)) {
          return make("第一幕 · 穿过立墙", "立墙脚下已经让出通路，点击墙右侧地面穿过去。", null, {
            x: 620,
            y: 360,
            label: "点此穿过立墙"
          });
        }
        if (L.inRack) {
          return make(
            "第一幕 · 墙下开口",
            armed
              ? "把凸镜放到前方细立墙右侧的地面高度，让墙脚从左镜缘消失。"
              : "先选取「凸镜 ×2」，再放到细立墙右侧的地面高度裁开墙脚。",
            { x: 580, y: 360, m: 2 }
          );
        }
        return make(
          "第一幕 · 墙下开口",
          "把凸镜向右平拖到细立墙右侧的地面高度，看到墙脚从左镜缘消失、脚下连成通路就松手，再点墙后地面。",
          { x: 580, y: 360, m: 2 }
        );
      }
      if (canWalkTo(state, lv, 1060, 520)) {
        return make("第一幕 · 下落塔底", "上方楼板开口和下层断桥已经同时就绪，直接点击下方塔芯底部长廊主动迈落下去。", null, {
          x: 1060,
          y: 520,
          label: "点此下层长廊迈落"
        });
      }
      if (!L.inRack && L.y < 440) {
        return make(
          "第一幕 · 一镜两用",
          "直接点「凸镜 ×2 · 换位」拿起凸镜，把它放到下层左柱左侧的断口高度，一镜同时截开脚下楼板并接通下层断桥。",
          { x: 820, y: 520, m: 2 }
        );
      }
      if (L.inRack) {
        return make(
          "第一幕 · 截开楼板并接桥",
          armed
            ? "点击下层左柱左侧断口处的地面高度放下凸镜，同时打开上方楼板落口并接通下层。"
            : "点「凸镜 ×2」，再放到下层左柱左侧的断口高度。",
          { x: 820, y: 520, m: 2 }
        );
      }
      return make(
        "第一幕 · 截开楼板并接桥",
        "移动凸镜对准下层左柱左侧断口高度，直到脚下楼板截出开口、下方断桥接通，再点击下层长廊落下。",
        { x: 820, y: 520, m: 2 }
      );
    }
    if (py >= 480) {
      if (px < 1390) {
        if (canWalkTo(state, lv, 1690, 520)) {
          return make("第二幕 · 穿过双柱低梁", "低梁下方净空已放大，点击右侧长廊穿过去。", null, {
            x: 1690,
            y: 520,
            label: "点此穿过低梁"
          });
        }
        if (!L.inRack && L.x < 1050) {
          return make(
            "第二幕 · 移镜过低梁",
            "点「凸镜 ×2 · 换位」拿起左侧旧镜，放到两根桥柱正中间的地面高度，把头顶低梁向上推开。",
            { x: 1266, y: 520, m: 2 }
          );
        }
        if (L.inRack) {
          return make(
            "第二幕 · 放大梁下净空",
            armed
              ? "点击两根桥柱正中间的地面高度放下凸镜，放大低梁下方的通行空间。"
              : "点「凸镜 ×2」，再放到两根桥柱正中间的地面高度。",
            { x: 1266, y: 520, m: 2 }
          );
        }
        return make(
          "第二幕 · 放大梁下净空",
          "把凸镜拖到双柱正中间的地面高度，看到低梁底边在镜里抬高、留出通行空间后点击右侧长廊。",
          { x: 1266, y: 520, m: 2 }
        );
      }
      if (src === "openLift") {
        if (canWalkTo(state, lv, 1860, 360)) {
          return make("第三幕 · 走上中层平台", "升降板已经升到与中层齐平，点击左侧中层地面离板上岸。", null, {
            x: 1860,
            y: 360,
            label: "点此走上中层"
          });
        }
        return make(
          "第三幕 · 反向抬升升降板",
          "站在升降板上，把凸镜竖直向下拖到底层长廊高度，直到板像反向升到与左侧中层平台齐平。",
          { x: 2300, y: 520, m: 2 }
        );
      }
      if (canWalkTo(state, lv, 2300, 520) && !L.inRack && L.x > 2100) {
        return make("第三幕 · 登上露天井升降板", "升降板像已经降到脚边齐平，点击最右侧镜内的升降板走上去。", null, {
          x: 2300,
          y: 520,
          label: "点此登上升降板"
        });
      }
      if (!L.inRack && L.x < 1900) {
        return make(
          "第三幕 · 准备东井升降",
          "点「凸镜 ×2 · 换位」拿起左侧旧镜，放到最右侧悬空升降板正上方的中层高度，把板像压到脚边。",
          { x: 2300, y: 360, m: 2 }
        );
      }
      if (L.inRack) {
        return make(
          "第三幕 · 压低升降板像",
          armed
            ? "点击最右侧悬空升降板正上方的中层高度放下凸镜，让板像降到脚下齐平。"
            : "点「凸镜 ×2」，再放到最右侧升降板正上方的中层高度。",
          { x: 2300, y: 360, m: 2 }
        );
      }
      return make(
        "第三幕 · 压低升降板像",
        "把凸镜调整到最右侧升降板正上方的中层高度，看到板像与脚下长廊接平后点击登板。",
        { x: 2300, y: 360, m: 2 }
      );
    }
    if (src === "openLift") {
      if (canWalkTo(state, lv, 1860, 360)) {
        return make("第三幕 · 走上中层平台", "点击左侧中层平台走下升降板。", null, {
          x: 1860,
          y: 360,
          label: "点此走上中层平台"
        });
      }
      return make(
        "第三幕 · 升齐中层平台",
        "继续向下拖动凸镜，直到脚下升降板像与左侧中层平台完全齐平。",
        { x: 2300, y: 520, m: 2 }
      );
    }
    if (src === "blindLift") {
      if (py <= 204) {
        return make(
          "第四幕 · 收镜让屋顶托住你",
          "你已经乘短板穿过暂时消失的屋顶、升到顶层高度！此时直接轻点镜柄（或点「收镜」），原屋顶会在脚下复现并稳稳托住你（也可向右微移凸镜直接接上左岸）。",
          null,
          null,
          "rack"
        );
      }
      return make(
        "第四幕 · 穿顶上升",
        "站在封顶井短板像上，把凸镜竖直向下拖到中层平台高度：镜子会同时裁开上方屋顶并把你送到顶层高度！",
        { x: 1590, y: 360, m: 2 }
      );
    }
    if (canWalkTo(state, lv, 1590, 360) && !L.inRack && L.x < 1750) {
      return make("第四幕 · 登上封顶井短板", "短板像已降到脚边，点击左侧封顶井内的短板走上去。", null, {
        x: 1590,
        y: 360,
        label: "点此登上封顶井短板"
      });
    }
    if (!L.inRack && L.x > 1900) {
      return make(
        "第四幕 · 转向左侧封顶井",
        "点「凸镜 ×2 · 换位」拿起右侧凸镜，放到左侧封顶井短板正上方的屋顶高度，把短板像压到脚边。",
        { x: 1590, y: 200, m: 2 }
      );
    }
    if (L.inRack) {
      return make(
        "第四幕 · 压低封顶井短板",
        armed
          ? "点击左侧封顶井短板正上方的屋顶高度放下凸镜，让短板像降到脚下齐平。"
          : "点「凸镜 ×2」，再放到左侧封顶井短板正上方的屋顶高度。",
        { x: 1590, y: 200, m: 2 }
      );
    }
    return make(
      "第四幕 · 压低封顶井短板",
      "把凸镜中心对准左侧封顶井短板正上方的屋顶高度，看到短板像与脚下中层平台齐平后点击登板。",
      { x: 1590, y: 200, m: 2 }
    );
  }

  // ---------------- 2-1 第二块石头 ----------------
  function hintSecondStone(state, lv) {
    const { y: py, support } = state.player;
    const src = support ? support.sourceId : "";
    const layer = support ? support.layer : "";
    const L = state.lens;
    if (canReachGoalNow(state, lv)) {
      return make("直达终点", "底层门廊已经接通，点击左下方的终点星门即可过关。");
    }
    if (L.inRack) {
      return make("装回桥井轨道", "点击下方圆圈插座（或「装回凹镜」），先把凹镜装回竖轨。");
    }
    if (py <= 295) {
      if (src === "stone" && layer === "live") {
        return make(
          "第二幕 · 随石板像同向下降",
          "你已踩在长石板的半倍缩小像上！把凹镜沿竖轨向下拉到底端，随短板像一起降到中层西岸高度。",
          { x: 640, y: 490, m: 0.5 }
        );
      }
      if (py >= 285) {
        if (canWalkTo(state, lv, 640, 290)) {
          return make("东岸绕行 · 走上短板像", "镜内的短板像已经与东岸齐平，点击左侧镜内的短板走上去。");
        }
        return make(
          "东岸绕行 · 对齐短板像",
          "把凹镜沿竖轨向上推到中上段微调，直到镜内的缩小短板像与脚下东岸齐平，再走上去。",
          { x: 640, y: 390, m: 0.5 }
        );
      }
      if (canWalkTo(state, lv, 640, 265)) {
        return make("第一幕 · 落上第二块石头", "上方长板中央已截出缺口，直接点击缺口下方露出的缩小短板像主动迈落上去。", null, {
          x: 640,
          y: 265,
          label: "点此落上短板像"
        });
      }
      return make(
        "第一幕 · 截开上方长板",
        "把凹镜沿竖轨向上推到顶端，截开上方长板中央并露出下方的半倍短板像。",
        { x: 640, y: 340, m: 0.5 }
      );
    }
    if (py >= 330 && py <= 350) {
      if (src === "stone") {
        return make(
          "第三幕 · 先走出镜面换支撑",
          "注意你脚下仍是带刻痕的石板像（现在上拉会升回上层）：请先点击左侧镜外的西岸实地走出去。",
          null,
          { x: 380, y: 340, label: "先点此走到镜外西岸" }
        );
      }
      if (src === "west" && layer === "base") {
        if (L.y > 355) {
          return make(
            "第三幕 · 抬回西岸像",
            "站在镜外西岸不动，把凹镜推回竖轨顶端，让镜内重新接上带斜纹的固定西岸像。",
            { x: 640, y: 340, m: 0.5 }
          );
        }
        return make(
          "第四幕 · 踩上固定西岸像",
          "现在镜内接平的是带斜纹的西岸像（不再是石板）：点击走进镜内的西岸像，准备随岸面下降。",
          null,
          { x: 542, y: 340, label: "点此踩上镜内西岸像" }
        );
      }
      return make(
        "第四幕 · 随岸面降入门廊",
        "你已换乘到带斜纹的西岸像上！把凹镜沿竖轨向下拉到底端，随岸面像降到底层门廊并接通左岸。",
        { x: 640, y: 490, m: 0.5 }
      );
    }
    return make("抵达门廊", "向左点击底层门廊上的终点星门过关。");
  }

  // ---------------- 2-2 长桥的下半生 ----------------
  function hintLongBridgeUnderpass(state, lv, ui) {
    const { x: px, y: py, support } = state.player;
    const src = support ? support.sourceId : "";
    const L = state.lens;
    const armed = !!(ui && ui.armedMountId);
    if (canReachGoalNow(state, lv)) {
      return make("终点门廊", "已到达底层门廊，直接点击星门即可过关。");
    }
    if (px < 920 && py <= 275) {
      if (py > 245) {
        if (src === "beam") {
          if (canWalkTo(state, lv, 470, 220)) {
            return make("第一幕 · 登上中转小石台", "屋梁像已升到与小石台齐平，点击右侧小石台走上去。", null, {
              x: 470,
              y: 220,
              label: "点此走上小石台"
            });
          }
          return make(
            "第一幕 · 抬升屋梁像",
            "保持站在屋梁像上，把凹镜稳稳向上拖，看到梁像升高到与右侧中转小石台齐平就松手。",
            { x: 355, y: 350, m: 0.5 }
          );
        }
        if (canWalkTo(state, lv, 355, 267)) {
          return make("第一幕 · 走上屋梁像", "头顶屋梁的缩小像已与脚下平台齐平，点击走进右侧镜内的梁像。", null, {
            x: 355,
            y: 267,
            label: "点此走上屋梁像"
          });
        }
        if (L.inRack) {
          return make(
            "第一幕 · 借头顶屋梁搭桥",
            armed
              ? "把凹镜放到起点右下方的空白处，让头顶长屋梁的缩小像刚好接平脚下平台。"
              : "先点「凹镜 ×½」，再放到起点右下方空白处，把头顶长屋梁映到脚下高度。",
            { x: 355, y: 444, m: 0.5 }
          );
        }
        return make(
          "第一幕 · 借头顶屋梁搭桥",
          "把凹镜拖到起点右下方空白处，上下微调直到【头顶长屋梁的缩小像正好与脚下平台齐平】，再走上梁像。",
          { x: 355, y: 444, m: 0.5 }
        );
      }
      if (canWalkTo(state, lv, 1050, 220)) {
        return make("第一幕 · 走上长桥", "右侧长桥已经接通，点击向右走上长桥。", null, {
          x: 1050,
          y: 220,
          label: "点此向右走上长桥"
        });
      }
      if (!L.inRack && L.x < 520) {
        return make(
          "第一幕 · 一梁二用接长桥",
          "站在中转小石台上点「凹镜 ×½ · 换位」拿起凹镜，放到小石台和右侧桥头之间的下方空白处，再次借头顶屋梁接通长桥。",
          { x: 640, y: 350, m: 0.5 }
        );
      }
      if (L.inRack) {
        return make(
          "第一幕 · 接通右侧长桥",
          armed
            ? "把凹镜放到小石台与右侧引桥之间的下方空白处，让头顶屋梁的缩小像接平两侧。"
            : "点「凹镜 ×½」，再放到小石台右下方空白处借梁搭桥。",
          { x: 640, y: 350, m: 0.5 }
        );
      }
      return make(
        "第一幕 · 接通右侧长桥",
        "把凹镜移到小石台与右侧引桥之间的下方空白处，微调高度直到【头顶屋梁的缩小像接平两侧】再向右过桥。",
        { x: 640, y: 350, m: 0.5 }
      );
    }
    if (py <= 235 && px >= 700) {
      if (px < 1300) {
        return make("第二幕 · 走向东端井口", "沿长桥继续向右走到东侧井口附近。", null, {
          x: 1410,
          y: 220,
          label: "点此走向东井口"
        });
      }
      if (canWalkTo(state, lv, 1680, 350)) {
        return make("第二幕 · 落入东井台", "缩小的桥端已提前收边并对准下方东井台，直接点击右下方的东井台主动迈落。", null, {
          x: 1680,
          y: 350,
          label: "点此东井台迈落"
        });
      }
      if (!L.inRack && L.x < 1000) {
        return make(
          "第二幕 · 缩短长桥右端",
          "点「凹镜 ×½ · 换位」把留在西侧的凹镜拿过来，放到长桥右端偏左的桥面高度，让桥头在镜内提前结束以露出下方东井落台。",
          { x: 1450, y: 220, m: 0.5 }
        );
      }
      if (L.inRack) {
        return make(
          "第二幕 · 缩短长桥右端",
          armed
            ? "把凹镜放到长桥右端偏左的桥面高度，缩短桥头露出下方缩进的东井台。"
            : "点「凹镜 ×½」，再放到长桥右端偏左的桥面高度缩短桥端。",
          { x: 1450, y: 220, m: 0.5 }
        );
      }
      return make(
        "第二幕 · 缩短长桥右端",
        "调整凹镜到长桥右端偏左的桥面高度，让缩小的桥头边缘正好对准下方东井台，再点下层落下。",
        { x: 1450, y: 220, m: 0.5 }
      );
    }
    if (py > 280 && py < 450) {
      if (src === "board") {
        if (canWalkTo(state, lv, 940, 390)) {
          return make("第三幕 · 离板走上西岸", "桥板像已接上固定西岸，点击左侧西岸走下桥板。", null, {
            x: 940,
            y: 390,
            label: "点此走上西岸"
          });
        }
        return make(
          "第三幕 · 桥腹单板摆渡",
          "站在桥板像上，把凹镜向左下方斜着拖动，直到桥板像载着你降到左侧固定西岸高度并靠岸。",
          { x: 1190, y: 560, m: 0.5 }
        );
      }
      if (px >= 1300) {
        if (canWalkTo(state, lv, 1390, 350)) {
          return make("第三幕 · 登上长桥板像", "头顶长桥板的缩小像已接到脚边，点击左侧镜内的桥板像登板摆渡。", null, {
            x: 1390,
            y: 350,
            label: "点此登上桥板像"
          });
        }
        if (!L.inRack && L.y < 360) {
          return make(
            "第三幕 · 借头顶桥板回程",
            "点「凹镜 ×½ · 换位」拿起上方凹镜，放到东井台左下方空白处，把头顶刚走过的长桥板缩小映到脚下高度。",
            { x: 1450, y: 480, m: 0.5 }
          );
        }
        if (L.inRack) {
          return make(
            "第三幕 · 映射头顶长桥板",
            armed
              ? "把凹镜放到东井台左下方空白处，让头顶长桥板的缩小像降到与东井台齐平。"
              : "点「凹镜 ×½」，再放到东井台左下方空白处。",
            { x: 1450, y: 480, m: 0.5 }
          );
        }
        return make(
          "第三幕 · 映射头顶长桥板",
          "微调凹镜到东井台左下方，直到【上方长桥板的缩小像正好接平东井台左端】，再点击登板。",
          { x: 1450, y: 480, m: 0.5 }
        );
      }
      if (canWalkTo(state, lv, 885, 675)) {
        return make(
          "第四幕 · 落向底层门廊",
          "挡路的石舌原物与缩像都已让开下落线，直接点击最下方的底层门廊主动落下！",
          null,
          { x: 885, y: 675, label: "点此底层门廊迈落" }
        );
      }
      if (!L.inRack && L.x > 1165) {
        return make(
          "第四幕 · 把石舌缩像拉离下落线",
          "站在固定西岸不动，把凹镜向左微调到下方石舌的右侧偏下，既盖住石舌原物右端、又让缩像避开左侧下落通道。",
          { x: 1078, y: 560, m: 0.5 }
        );
      }
      if (L.inRack) {
        return make(
          "第四幕 · 移开下方石舌挡路",
          armed
            ? "把凹镜放到下方中层石舌的右侧偏下位置，盖住石舌右端并把它的缩像拉离下落通道。"
            : "下方中层石舌挡住了落向门廊的路：先点「凹镜 ×½」，放到石舌右侧偏下处移开它。",
          { x: 1078, y: 560, m: 0.5 }
        );
      }
      return make(
        "第四幕 · 移开下方石舌挡路",
        "站在西岸把凹镜调到下方石舌右侧偏下，让石舌原物右端与镜内缩像都避开左侧下落线，再直接点击底层门廊落下。",
        { x: 1078, y: 560, m: 0.5 }
      );
    }
    if (src === "stone" || (py >= 525 && py <= 580)) {
      return make(
        "第四幕 · 石舌遮门需退回西岸",
        "你落在了中层石舌上（石舌正盖着下方门廊，无法直接下到星门）：请点「撤销 Z」回到西岸，先把凹镜放在石舌右侧偏下把石舌缩像拉离下落线，再点底层门廊！",
        null,
        null,
        "undo"
      );
    }
    return make("终点门廊", "点击底层门廊上的星门过关。", null, { x: 862, y: 675, label: "点此终点星门" });
  }

  // ---------------- 2-3 门曾经来过 ----------------
  function hintDoorOncePassed(state, lv, ui) {
    const { x: px, y: py, support } = state.player;
    const src = support ? support.sourceId : "";
    const layer = support ? support.layer : "";
    const L = state.lens;
    const armed = !!(ui && ui.armedMountId);

    if (
      py >= 480 &&
      py <= 500 &&
      !L.inRack &&
      Math.abs(L.y + 0.5 * (440 - L.y) - 490) <= 5 &&
      canWalkTo(state, lv, L.x + 0.5 * (850 - L.x), 490, 12, 8)
    ) {
      return make("终幕 · 回头走进门影", "缩小的小门已经稳稳落在你身后的浮石上！向左点击镜中的小门门槛即可通关。", null, {
        x: L.x + 0.5 * (850 - L.x),
        y: 490,
        label: "点此走进小门"
      });
    }

    if (py >= 205 && py <= 235) {
      if (px < 420) {
        if (canWalkTo(state, lv, 1090, 220)) {
          return make("第一幕 · 借梁过断桥", "头顶横梁的缩小像已跨过两侧矮坎（留意镜中下方悬空的小门影），点击右侧东桥走过去。", null, {
            x: 1090,
            y: 220,
            label: "点此走过断桥"
          });
        }
        if (L.inRack) {
          return make(
            "第一幕 · 借横梁接桥",
            armed
              ? "把凹镜放到前方断口的正下方，让头顶横梁的缩小像架平两侧矮坎。"
              : "先点「凹镜 ×½」，再放到前方断口的正下方借梁搭桥。",
            { x: 500, y: 350, m: 0.5 }
          );
        }
        return make(
          "第一幕 · 借横梁接桥",
          "把凹镜拖到前方断口的正下方，直到【头顶横梁的缩小像架平两侧矮坎】，再向右过桥。",
          { x: 500, y: 350, m: 0.5 }
        );
      }
      if (src === "plate") {
        if (canWalkTo(state, lv, 2110, 160)) {
          return make("第二幕 · 走上高处东廊", "长板像已升接右侧东廊，点击东廊离板上岸。", null, {
            x: 2110,
            y: 160,
            label: "点此走上高处东廊"
          });
        }
        return make(
          "第二幕 · 乘长板上升",
          "站在长板像上（下方有镂空连梁阻隔，不可半途收镜），把凹镜向右上方拖动，直到长板像升到与右上东廊齐平并接通。",
          { x: 1650, y: 260, m: 0.5 }
        );
      }
      if (canWalkTo(state, lv, 1460, 220) && !L.inRack && L.x > 1150) {
        return make("第二幕 · 登上长板像", "高处独立长板的缩小像已接到东桥右端，点击右侧镜内的长板像登板。", null, {
          x: 1460,
          y: 220,
          label: "点此登上长板像"
        });
      }
      if (!L.inRack && L.x < 900) {
        return make(
          "第二幕 · 取镜去东桥右端",
          "点「凹镜 ×½ · 换位」把留在西侧的凹镜拿过来，放到东桥右端右下方空白处，把最高处的独立长板映到脚边。",
          { x: 1350, y: 380, m: 0.5 }
        );
      }
      if (L.inRack) {
        return make(
          "第二幕 · 映射高处长板",
          armed
            ? "把凹镜放到东桥右端的右下方空白处，让最高处独立长板的缩小像降到与脚下齐平。"
            : "点「凹镜 ×½」，再放到东桥右端的右下方空白处。",
          { x: 1350, y: 380, m: 0.5 }
        );
      }
      return make(
        "第二幕 · 映射高处长板",
        "微调凹镜到东桥右端右下方，直到【最高处长板的缩小像正好接齐东桥右端】后点击登板。",
        { x: 1350, y: 380, m: 0.5 }
      );
    }

    if (py <= 175) {
      if (!L.inRack) {
        return make(
          "第二幕末 · 先收镜再落窄台",
          "先点「收镜」（或轻点镜柄），再直接点击最右侧下方的窄台从东廊右端主动落下。",
          null,
          null,
          "rack"
        );
      }
      return make("第二幕末 · 落向东侧窄台", "直接点击最右侧下方的窄台，从东廊右端主动迈落下去。", null, {
        x: 2230,
        y: 320,
        label: "点此窄台主动迈落"
      });
    }

    if (py >= 305 && py <= 335) {
      if (px >= 2000) {
        if (canWalkTo(state, lv, 1500, 320)) {
          return make("第三幕 · 走过东廊的像", "上方东廊的缩小像已经搭成回程桥（可见长短两处梁托），点击左侧回程台走过去。", null, {
            x: 1500,
            y: 320,
            label: "点此走上左侧回程台"
          });
        }
        if (L.inRack) {
          return make(
            "第三幕 · 借头顶东廊搭回程桥",
            armed
              ? "把凹镜放到脚下窄台的左下方空白处，让头顶刚走过的东廊映到脚下高度接通左侧回程台。"
              : "先点「凹镜 ×½」，再放到东侧窄台的左下方空白处。",
            { x: 2010, y: 480, m: 0.5 }
          );
        }
        return make(
          "第三幕 · 借头顶东廊搭回程桥",
          "把凹镜调到东侧窄台左下方，直到【上方东廊的缩小像接平脚下窄台与左侧回程台】，再向左走过去。",
          { x: 2010, y: 480, m: 0.5 }
        );
      }
      if (!L.inRack) {
        return make("第三幕末 · 收镜下底层", "先收起凹镜，再直接点击左下方的底层长隧从回程台左端主动落下。", null, null, "rack");
      }
      return make("第三幕末 · 落入底层长隧", "点击左下方的底层长隧，从回程台左端主动迈落到底层。", null, {
        x: 780,
        y: 590,
        label: "点此底层长隧迈落"
      });
    }

    if (py >= 575) {
      if (src === "isle") {
        return make(
          "第四幕 · 乘浮石像升回原石",
          "站在浮石像上，把凹镜向右上方拖到那块浮石原物正中，看到浮石像与原浮石重合后收镜落脚原浮石。",
          { x: 620, y: 490, m: 0.5 }
        );
      }
      if (canWalkTo(state, lv, 535, 590) && !L.inRack && L.x < 480) {
        return make("第四幕 · 踏上浮石像", "上方浮石的缩小像已降到长隧最左端，点击最左侧镜内的浮石像站上去。", null, {
          x: 535,
          y: 590,
          label: "点此踏上浮石像"
        });
      }
      if (L.inRack) {
        return make(
          "第四幕 · 把浮石映到长隧左端",
          armed
            ? "把凹镜放到长隧最左端的左下方空白处，让上方浮石的缩小像降到与长隧齐平。"
            : "点「凹镜 ×½」，再放到长隧最左端的左下方空白处。",
          { x: 380, y: 690, m: 0.5 }
        );
      }
      return make(
        "第四幕 · 把浮石映到长隧左端",
        "把凹镜移到长隧左端的左下方，直到【上方浮石的缩小像与长隧左端接平】后走上去。",
        { x: 380, y: 690, m: 0.5 }
      );
    }

    if (layer === "live") {
      return make(
        "第四幕 · 交接给浮石原物",
        "浮石像已与原浮石同高重叠：现在点「收镜」（或轻点镜柄），让脚下承重无缝交给原浮石！",
        null,
        null,
        "rack"
      );
    }
    if (px < 695) {
      return make(
        "终幕 · 站到浮石右端",
        "先收起透镜（若未收），点击走到脚下浮石最右端，给身后留出映出门影的踏面。",
        null,
        { x: 715, y: 490, label: "先站到浮石最右端" }
      );
    }
    if (!L.inRack) {
      return make(
        "终幕 · 切开封闭石室映出小门",
        "右侧真门锁在四面围合的石室里无法直接进入：把凹镜调整到浮石左下方，用右镜缘切开石室右壁、把缩小的小门映在你身后浮石上，再回头向左走进小门！",
        { x: 500, y: 540, m: 0.5 }
      );
    }
    return make(
      "终幕 · 切开封闭石室映出小门",
      armed
        ? "把凹镜放到浮石左下方，用右镜缘切开右侧封闭石室的右壁、让缩小门影落在你身后的浮石顶面上，再回头走进小门过关！"
        : "右侧真门被石室四面封死：请点「凹镜 ×½」，放到浮石左下方切开石室把小门映到自己身后！",
      { x: 500, y: 540, m: 0.5 }
    );
  }

  // ---------------- 3-1 半程升降台 ----------------
  function hintHalfwayLift(state, lv, ui) {
    const { x: px, y: py, support } = state.player;
    const src = support ? support.sourceId : "";
    const L = state.lens;
    const armedM = ui ? ui.armedLensM : null;

    if (canReachGoalNow(state, lv)) {
      return make("直达终点", "上层回廊断口与矮梁均已解决，直接点击最左侧终点星门过关！");
    }
    if (py <= 145) {
      if (px > 820) {
        if (!L.inRack && L.x > 1100) {
          return make(
            "第四幕 · 收镜回西窗",
            "先收起留在东井的凸镜，向左走到上层回廊断口前，准备用 ×2 凸镜一镜过缝和矮梁。",
            null,
            null,
            "rack"
          );
        }
        if (L.inRack) {
          return make(
            "第四幕 · 一镜过断口与矮梁",
            armedM === 2
              ? "把「凸镜 ×2」放到上层断口偏左的走廊高度，一面镜子同时接通断口并推开前方矮梁。"
              : "点「凸镜 ×2」，放到上层断口偏左的走廊高度。",
            { x: 680, y: 130, m: 2 }
          );
        }
        return make(
          "第四幕 · 一镜过断口与矮梁",
          "把「凸镜 ×2」调到上层断口偏左的走廊高度，看到断口合拢且矮梁让开后一路向左走向星门。",
          { x: 680, y: 130, m: 2 }
        );
      }
      return make(
        "第四幕 · 放大矮梁净空",
        "把「凸镜 ×2」放到矮梁右侧走廊高度放大通行空间，再向左点击终点星门。",
        { x: 680, y: 130, m: 2 }
      );
    }

    if (py >= 330) {
      if (px < 260) {
        if (canWalkTo(state, lv, 445, 350)) {
          return make("第一幕 · 走上中庭平台", "左侧窄口已经接通，点击走进中间的中庭石台（站到中庭靠中间位置）。", null, {
            x: 445,
            y: 350,
            label: "点此走上中庭"
          });
        }
        if (L.inRack || L.m !== 2) {
          return make(
            "第一幕 · 放大中庭接通左岸",
            "点「凸镜 ×2」，放到左岸和中庭之间的窄口处放大中庭接通左岸。",
            { x: 410, y: 350, m: 2 }
          );
        }
        return make(
          "第一幕 · 放大中庭接通左岸",
          "把「凸镜 ×2」向右微拖到左窄口偏右，看到左岸和中庭接平就松手，再走上中庭中间。",
          { x: 410, y: 350, m: 2 }
        );
      }
      if (px < 750) {
        if (canWalkTo(state, lv, 1160, 350)) {
          return make("第一幕 · 借下横梁过宽口", "下方长横梁的缩小像已补齐宽断口，点击向右前往东侧长廊。", null, {
            x: 1160,
            y: 350,
            label: "点此向右过宽口"
          });
        }
        if (!L.inRack && L.m === 2) {
          return make(
            "第一幕 · 在中庭换用凹镜",
            "站在中庭原石中间直接点击「凹镜 ×½」撤掉凸镜（脚下原石会稳稳托住你），再把凹镜放到右侧宽断口正上方。",
            { x: 680, y: 200, m: 0.5 }
          );
        }
        if (L.inRack) {
          return make(
            "第一幕 · 把底部横梁映上来",
            armedM === 0.5
              ? "把「凹镜 ×½」放到右侧宽断口正上方的空白处，把下方长横梁缩小映到脚下高度搭桥。"
              : "点「凹镜 ×½」，再放到右侧宽断口正上方的空白处。",
            { x: 680, y: 200, m: 0.5 }
          );
        }
        return make(
          "第一幕 · 把底部横梁映上来",
          "把「凹镜 ×½」调到宽断口正上方，直到【底部横梁的缩小像正好补齐两侧宽口】，再向右过桥。",
          { x: 680, y: 200, m: 0.5 }
        );
      }
      if (src === "lift") {
        return make(
          "第二幕 · 凹镜抬升半程",
          "站在短板像上，把「凹镜 ×½」一路竖直向上拖到顶部空白处（把你抬到与原升降板齐高或上方），准备在半空换镜！",
          { x: 1660, y: 70, m: 0.5 }
        );
      }
      if (canWalkTo(state, lv, 1600, 350) && !L.inRack && L.m === 0.5 && L.x > 1450) {
        return make("第二幕 · 登上短板像", "上方升降板的缩小短板像已降到脚边齐平，点击走进右侧镜内的短板像。", null, {
          x: 1600,
          y: 350,
          label: "点此登上短板像"
        });
      }
      if (!L.inRack && (L.x < 1200 || L.m !== 0.5)) {
        return make(
          "第二幕 · 在东井放置凹镜",
          "先收起西侧旧镜并选取「凹镜 ×½」，放到东井上方升降板的正下方空白处，把板像降到脚边。",
          { x: 1660, y: 510, m: 0.5 }
        );
      }
      if (L.inRack) {
        return make(
          "第二幕 · 压低升降板像",
          armedM === 0.5
            ? "把「凹镜 ×½」放到东井升降板的正下方空白处，让缩小短板像降到与东廊齐平。"
            : "点「凹镜 ×½」，再放到东井升降板的正下方空白处。",
          { x: 1660, y: 510, m: 0.5 }
        );
      }
      return make(
        "第二幕 · 压低升降板像",
        "微调「凹镜 ×½」到东井升降板正下方，看到缩小短板像接齐东廊右端后点击登板。",
        { x: 1660, y: 510, m: 0.5 }
      );
    }

    if (!L.inRack && L.m === 0.5) {
      return make(
        "第三幕 · 半空换用凸镜",
        "短板像还差一截够不到左岸！现在直接点击「凸镜 ×2」撤掉凹镜，下方露出的完整原升降板会当场接住你！"
      );
    }
    if (L.inRack) {
      return make(
        "第三幕 · 原板上放凸镜",
        armedM === 2
          ? "原升降板已托住你！把「凸镜 ×2」放到脚下升降板偏左处（靠近那两道双刻痕附近），放大板面。"
          : "点「凸镜 ×2」，再放到脚下升降板偏左处放大板面。",
        { x: 1500, y: 190, m: 2 }
      );
    }
    if (canWalkTo(state, lv, 1000, 130)) {
      return make("第三幕 · 走上上层回廊", "放大后的升降板已经接通左上层回廊，点击左侧上廊离板上岸！", null, {
        x: 1000,
        y: 130,
        label: "点此走上上层回廊"
      });
    }
    return make(
      "第三幕 · 凸镜反向抬升接岸",
      "站在放大后的升降板上，把「凸镜 ×2」缓慢向下拖，看到【升降板像反向抬高并接平左上层回廊】就松手！",
      { x: 1500, y: 250, m: 2 }
    );
  }

  // ---------------- 3-2 纸的背面 ----------------
  function hintPaperReverse(state, lv, ui) {
    const { x: px, y: py } = state.player;
    const L = state.lens;
    const armedM = ui ? ui.armedLensM : null;

    if (canReachGoalNow(state, lv)) {
      return make("直达终点", "立柱脚已让开且门廊踏面已抬齐，直接点击最左侧终点星门过关！");
    }

    if (state.room === 0) {
      if (px > 700) {
        if (px < 940) {
          if (canWalkTo(state, lv, 1190, 190)) {
            return make("第一幕 · 前往右侧层门", "起点右侧断口已接通，一路向右走到右侧层门门口。", null, {
              x: 1190,
              y: 190,
              label: "点此向右前往层门"
            });
          }
          if (L.inRack || L.m !== 2) {
            return make(
              "第一幕 · 接通起点断口",
              "选取「凸镜 ×2」，放到起点右侧断口的走廊高度，放大接通走廊。",
              { x: 1080, y: 190, m: 2 }
            );
          }
          return make(
            "第一幕 · 接通起点断口",
            "把「凸镜 ×2」向上拖到起点右侧断口的走廊高度，看到断口合拢后向右走向层门。",
            { x: 1080, y: 190, m: 2 }
          );
        }
        const checkA = WorldState.inspectPassage(state, lv, "A");
        if (checkA.canUse) {
          return make("第一幕 · 翻到纸的背面", "门框底边已合拢成实线！点击门框、右侧「去后景 (E)」或按 E 键穿过纸面进入后景。");
        }
        if (Math.abs(px - 1740) > 26 && !L.inRack && L.m === 2 && L.x >= 1500 && L.x <= 1650) {
          return make("第一幕 · 走到层门门口", "背面立柱已移开，点击走到最右侧层门门口，再过门进入后景。");
        }
        if (Math.abs(px - 1740) > 26 && px < 1710 && !L.inRack && L.x < 1300) {
          return make("第一幕 · 先走到门口观察", "先向右走到右侧层门门口，留意门后那根挡住身体空间的虚线立柱。");
        }
        if (!L.inRack && L.x < 1400) {
          return make(
            "第一幕 · 移开背面挡门立柱",
            "门框背面有一根虚线立柱挡路：先收起左侧旧凸镜，再把「凸镜 ×2」放到门框偏左的走廊上，让镜面右侧盖住柱脚并把它推离门口，直到【门框底边变成实线】。",
            { x: 1590, y: 190, m: 2 }
          );
        }
        if (L.inRack) {
          return make(
            "第一幕 · 移开背面挡门立柱",
            armedM === 2
              ? "把「凸镜 ×2」放到门框偏左的走廊上，让镜面右侧盖住门后虚线立柱，直到门框底边合拢实线。"
              : "点「凸镜 ×2」，放到门框偏左的走廊上推开背面虚线立柱。",
            { x: 1590, y: 190, m: 2 }
          );
        }
        return make(
          "第一幕 · 移开背面挡门立柱",
          "把「凸镜 ×2」微调到门框偏左的走廊上，让背面虚线立柱退出右镜缘，看到【门框底边合拢成实线】即可过门。",
          { x: 1590, y: 190, m: 2 }
        );
      }

      if (py <= 330) {
        return make("第四幕 · 撤镜落入门廊", "你已回到正面隔墙左侧并踩在短梁像上！现在点击「凸镜 ×2」（或「收镜」），撤掉凹镜自然落到下方的门廊上。");
      }
      if (L.inRack || L.m !== 2) {
        return make(
          "第四幕 · 放凸镜准备抬高门廊",
          armedM === 2
            ? "把「凸镜 ×2」放到脚下门廊的左中段，盖住左侧挡路的竖立柱。"
            : "点「凸镜 ×2」，放到脚下门廊的左中段，盖住左侧挡路立柱。",
          { x: 390, y: 435, m: 2 }
        );
      }
      return make(
        "第四幕 · 移柱并抬齐门廊",
        "把门廊左中段的「凸镜 ×2」缓慢向下拖，直到【左侧柱脚移出左镜缘，且脚下门廊像升高到与最左终点台齐平】就松手，再点星门！",
        { x: 390, y: 475, m: 2 }
      );
    }

    if (py <= 210) {
      if (canWalkTo(state, lv, 1020, 315)) {
        return make("第二幕 · 落向背面下层长台", "上方长廊已截出落口，直接点击下方的中层长台主动迈落下去。", null, {
          x: 1020,
          y: 315,
          label: "点此下层长台迈落"
        });
      }
      if (px > 1500) {
        return make(
          "第二幕 · 走到长廊中段",
          "先向左走到长廊中段（下方长台的上方附近），离开门口的凸镜范围方便收镜。",
          null,
          { x: 1350, y: 190, label: "先向左走到长廊中段" }
        );
      }
      if (!L.inRack && L.x > 1400) {
        return make(
          "第二幕 · 截开背面长廊",
          "先收起门口的凸镜，再把「凸镜 ×2」放到中段下层长台的高度，让凸镜上缘截断头顶长廊打开下落缺口。",
          { x: 1030, y: 315, m: 2 }
        );
      }
      if (L.inRack) {
        return make(
          "第二幕 · 截开背面长廊",
          armedM === 2
            ? "把「凸镜 ×2」放到中段下层长台的高度，让凸镜上缘裁开上方长廊露出落口。"
            : "点「凸镜 ×2」，放到中段下层长台的高度打开上方落口。",
          { x: 1030, y: 315, m: 2 }
        );
      }
      return make(
        "第二幕 · 截开背面长廊",
        "把「凸镜 ×2」移到中段下层长台高度，看到上方长廊截出足够宽的落口后点击下层长台落下。",
        { x: 1030, y: 315, m: 2 }
      );
    }

    const checkB = WorldState.inspectPassage(state, lv, "B");
    if (checkB.canUse) {
      return make("第三幕 · 穿过层门回正面", "正反两面路沿已在脚下合拢！点击门框、右侧「去前景 (E)」或按 E 键回到正面。");
    }
    if (canWalkTo(state, lv, 500, 315) && Math.abs(px - 500) > 22) {
      return make("第三幕 · 走到左侧层门", "上方长廊的缩小像已经接通左侧层门，先点击走到左侧门框里站好。");
    }
    if (Math.abs(px - 500) <= 22 && !L.inRack && L.m === 0.5) {
      return make(
        "第三幕 · 原地偏拖对齐两面",
        "站在左侧门框里别动，把脚下的「凹镜 ×½」慢慢向【右】平移，盯着短梁下方那个虚线方头：看到【方头移到你双脚正下方、门框底边合拢实线】就能按 E 回正面！",
        { x: 590, y: 440, m: 0.5 }
      );
    }
    if (!L.inRack && L.m === 2) {
      return make(
        "第三幕 · 换用凹镜借长廊",
        "点击「凹镜 ×½」撤掉凸镜，再把凹镜放到左侧门框正下方，借头顶同一条长廊映出通往门框的路。",
        { x: 500, y: 440, m: 0.5 }
      );
    }
    if (L.inRack) {
      return make(
        "第三幕 · 借头顶长廊接通层门",
        armedM === 0.5
          ? "把「凹镜 ×½」放到左侧门框正下方空白处，让头顶长廊的缩小像降到脚下高度接通层门。"
          : "点「凹镜 ×½」，再放到左侧门框正下方空白处。",
        { x: 500, y: 440, m: 0.5 }
      );
    }
    return make(
      "第三幕 · 对齐层门正反两面",
      "先把「凹镜 ×½」放到左侧门框正下方走过去，再原地把凹镜向右偏拖，直到正面短梁的虚线方头移到脚下、门底合拢。",
      { x: 500, y: 440, m: 0.5 }
    );
  }

  // ---------------- 3-3 最后一页 (2040x720, dual room + dual lens + 2x/1x dual endings) ----------------
  function hintLastPage(state, lv, ui) {
    const { x: px, y: py, support } = state.player;
    const src = support ? support.sourceId : "";
    const L = state.lens;
    const armedM = ui && ui.armedMountId ? ui.armedLensM : null;

    if (canReachGoalNow(state, lv)) {
      const thresholds = WorldState.getVisibleGoalThresholds(state, lv);
      const isBigImage = thresholds.some((th) => th.layer === "live" && th.scale > 1.5 && canWalkTo(state, lv, th.x, th.y));
      return isBigImage
        ? make("第四幕 · 走进降临的大星门", "两倍大的星门已经降到中庭高度并接通地面，直接点击大星门或门槛过关。")
        : make("第四幕 · 走进高台上的星门", "中庭像已经升到与左侧高台齐平，直接向左走进高台上的星门过关。");
    }

    // ---- Front Page (room = 0) ----
    if (state.room === 0) {
      // East side: Act 1 (boarding back-room boat via Passage A, including 19-step lower apron route)
      if (px >= 1060) {
        const checkA = WorldState.inspectPassage(state, lv, "A");
        if (checkA.canUse) {
          return make("第一幕 · 跨页登上背面的船", "甲门两面均已合拢！点击甲门框、右侧「去后景 (E)」或按 E 键翻到背面踩上长板。");
        }
        if (canWalkTo(state, lv, 1700, 150) && Math.abs(px - 1700) > 20) {
          return make("第一幕 · 走到甲门前", "正面低廊与背面长板像已同时升到门口高度，先点击走到右侧甲门框里站好。");
        }

        // 19-step alt: player stepped down onto lower apron first
        if (py >= 195) {
          if (Math.abs(px - 1700) > 36 && canWalkTo(state, lv, 1700, 210)) {
            return make("第一幕 · 走到低廊甲门下方", "你已落到正面低廊：先走到右侧甲门正下方，再用「凸镜 ×2」把低廊和背面船一起抬到门口。");
          }
          if (L.inRack || L.m !== 2) {
            return make(
              "第一幕 · 放凸镜抬起低廊与背板",
              armedM === 2
                ? "把「凸镜 ×2」放到低廊略偏左的高度，准备把脚下低廊和背面长板一起向上抬到甲门。"
                : "点「凸镜 ×2」，放到低廊略偏左的路面高度。",
              { x: 1580, y: 210, m: 2 }
            );
          }
          if (Math.abs(L.x - 1580) > 45 && L.y < 235) {
            return make(
              "第一幕 · 横移凸镜避开横梁",
              "先把「凸镜 ×2」沿低廊向左移到横梁下方偏左，再垂直向下拖把脚下低廊和背面船一起抬到甲门高度。",
              { x: 1580, y: 210, m: 2 }
            );
          }
          return make(
            "第一幕 · 下拖凸镜升上甲门",
            "站在低廊甲门下方，把「凸镜 ×2」缓慢向下拖，让脚下低廊和更厚的背面虚线板底同时升到甲门高度。",
            { x: 1580, y: 270, m: 2 }
          );
        }

        if (L.inRack || L.m !== 2) {
          return make(
            "第一幕 · 用凸镜托起门下两条线",
            armedM === 2
              ? "把「凸镜 ×2」放到低廊偏左下方，让横梁移出镜缘，把正面低廊和背面虚线板底一起抬到甲门高度。"
              : "看看门下的两条线（正面低廊与更厚的背面虚线板底）：选取「凸镜 ×2」放到低廊偏左下方把它们一起抬到门口。",
            { x: 1580, y: 270, m: 2 }
          );
        }
        return make(
          "第一幕 · 门另一边是船",
          "看看门下的两条线：把「凸镜 ×2」向左下方拖到低廊偏左下方，让头顶横梁退到镜缘外，看到低廊与背面虚线板底一起升到甲门高度就松手。",
          { x: 1580, y: 270, m: 2 }
        );
      }

      // West side: Act 3 landing from B & Act 4 finale (supports both 2x giant door & 20-step original door!)
      if (!L.inRack && px >= 588) {
        return make(
          "第三幕 · 先走出矮拱再收镜",
          "镜子拿开以后，头顶的矮拱会回到原位压住你！先向左走出矮拱范围来到中庭中央，再收起透镜。",
          null,
          { x: 520, y: 360, label: "先向左走出矮拱范围" }
        );
      }
      if (!L.inRack && (src === "plinth" || L.m === 0.5)) {
        return make(
          "第三幕 · 原位收镜归还中庭",
          "已经走出矮拱范围！现在点击「收镜」（或轻点镜柄），脚下不会下落，原中庭会在同一高度稳稳接住你。",
          null,
          null,
          "rack"
        );
      }
      if (!L.inRack && L.m === 2 && L.x >= 340 && L.x <= 500 && L.y >= 330) {
        return make(
          "第四幕 · 抬升中庭走向高台原门",
          "你正在抬高脚下的中庭：把「凸镜 ×2」垂直向下拖，直到脚下中庭像升到与左侧高台齐平，再向左走进原星门。",
          { x: 416, y: 424, m: 2 }
        );
      }
      return make(
        "第四幕 · 最后一次对齐",
        armedM === 2
          ? "开头你把路送到了门前，这次可以把门送到脚下：把「凸镜 ×2」放到左侧高台星门的正上方，让高台和两倍大的星门一起降到中庭高度（也可放到脚下中庭再下拖抬升自己去原门）。"
          : "开头你把路送到了门前，这次还有什么能动？点「凸镜 ×2」，放到左侧高台星门正上方让大门降到脚边（或放到中庭脚下再下拖升上高台）。",
        { x: 194, y: 232, m: 2 }
      );
    }

    // ---- Back Page (room = 1) ----
    // Act 2: High on the independent boat `ark`
    if (py < 300) {
      if (!L.inRack && L.m === 2) {
        if (px > 1645) {
          return make(
            "第二幕 · 先找落脚处再换镜",
            "如果现在镜子消失，原来的板还在你脚下吗？先向左走到长板中段（落回下方原长板覆盖范围内），再切回凹镜。",
            null,
            { x: 1500, y: 150, label: "先走到长板中段" }
          );
        }
        return make(
          "第二幕 · 撤凸镜落回原长板",
          "现在已经站在原长板正上方！点击「凹镜 ×½」（或「收镜」），撤掉凸镜稳稳短落到下方的原长板上。",
          null,
          null,
          "lens-0.5"
        );
      }
      if (L.inRack) {
        return make(
          "第二幕 · 放凹镜准备向左摆渡",
          armedM === 0.5
            ? "把「凹镜 ×½」放到当前脚下略偏右的长板高度，踩上短板缩像准备向左摆渡。"
            : "点「凹镜 ×½」，放到脚下长板略偏右的高度。",
          { x: 1540, y: 210, m: 0.5 }
        );
      }
      // On ark@live under 0.5x concave lens
      if (canWalkTo(state, lv, 1210, 430)) {
        if (px <= 1270) {
          return make(
            "第二幕 · 迈落或直接撤船入廊",
            "板和人都已越过左下方西下廊的边缘：可以直接点击西下廊主动迈落，也可以直接收镜垂直落到下廊上。",
            null,
            { x: 1210, y: 430, label: "点此西下廊迈落" }
          );
        }
        return make(
          "第二幕 · 从板头主动迈落西下廊",
          "看板头和下廊已经重叠——人虽还没到廊上，板头已经够了！直接点击左下方的西下廊主动迈落下去。",
          null,
          { x: 1210, y: 430, label: "点此西下廊主动迈落" }
        );
      }
      return make(
        "第二幕 · 乘短板向左摆渡",
        "站在短板缩像上，把「凹镜 ×½」水平向左拖，看到左板头探过左下方西下廊的右沿就松手，再点西下廊落下。",
        { x: 1110, y: 210, m: 0.5 }
      );
    }

    // 22-step alt: standing on back-room short eave `echo` at y=360
    if (py >= 340 && py <= 380) {
      const checkB = WorldState.inspectPassage(state, lv, "B");
      if (checkB.canUse) {
        return make("第三幕 · 穿过乙门回正面中庭", "乙门正反两面均已可站！点击乙门框、右侧「去前景 (E)」或按 E 键回到正面。");
      }
      if (!L.inRack && L.m === 0.5 && canWalkTo(state, lv, 640, 360) && Math.abs(px - 640) > 20) {
        return make("第三幕 · 沿短檐缩像走到乙门", "背面短檐的缩像已经延伸到乙门，点击走到乙门框里站好。");
      }
      if (!L.inRack && L.m === 2) {
        return make(
          "第三幕 · 站在短檐上换用凹镜",
          "你已站在背面短檐上：可以直接走回乙门框过门，也可以点击「凹镜 ×½」先撤掉凸镜，再把凹镜放到乙门右侧同高处借短檐缩像接通乙门。",
          { x: 760, y: 360, m: 0.5 }
        );
      }
      return make(
        "第三幕 · 用凹镜接通短檐与乙门",
        armedM === 0.5
          ? "把「凹镜 ×½」放到乙门右侧与脚下短檐齐平处，让短檐缩像与正面中庭像同时在乙门合拢。"
          : "点「凹镜 ×½」，放到乙门右侧与脚下齐平处。",
        { x: 760, y: 360, m: 0.5 }
      );
    }

    // Act 3: On back-room lower corridor `gallery` (y=430)
    const checkB = WorldState.inspectPassage(state, lv, "B");
    if (checkB.canUse) {
      return make("第三幕 · 穿过乙门回到旧中庭", "两页更低的地面已同时托起乙门！点击乙门框、右侧「去前景 (E)」或按 E 键回到正面。");
    }
    if (!L.inRack && L.m === 0.5) {
      return make(
        "第三幕 · 收起凹镜向西穿墙",
        "已落稳在背面西下廊，先点击「收镜」（或轻点镜柄），再沿下廊向左走入西窗。",
        null,
        null,
        "rack"
      );
    }
    if (px > 1060) {
      return make(
        "第三幕 · 沿西下廊穿过隔墙",
        "沿脚下的背面西下廊一路向左走，穿过正面厚隔墙投影展开西窗视野。",
        null,
        { x: 1020, y: 430, label: "点此向左走入西窗" }
      );
    }
    if (Math.abs(px - 640) > 24) {
      return make(
        "第三幕 · 走到乙门正下方",
        "看另一页：正面矮拱下面那层更低的基座和你脚下一样高。先走到悬空乙门正下方站好。",
        null,
        { x: 640, y: 430, label: "点此站到乙门正下方" }
      );
    }
    if (L.inRack || L.m !== 2) {
      return make(
        "第三幕 · 脚下放凸镜准备抬升",
        armedM === 2
          ? "把「凸镜 ×2」放到当前脚下（乙门正下方的下廊处），准备把下廊和正面基座一起抬到乙门。"
          : "看另一页，拱下那层更低的基座和你脚下一样高：点「凸镜 ×2」，放到当前脚下下廊处。",
        { x: 640, y: 430, m: 2 }
      );
    }
    return make(
      "第三幕 · 下拖凸镜托起两页地面",
      "站在乙门正下方，把「凸镜 ×2」垂直向下拖，直到脚下地面把你送到乙门高度、同时另一页矮拱退出镜缘且基座接住乙门。",
      { x: 640, y: 500, m: 2 }
    );
  }

  // ---------------- Built-in Prototype Levels (batch1) ----------------
  function hintProtoGateBridge(state, lv) {
    if (canReachGoalNow(state, lv)) {
      return make("直达终点", "断桥已经接通，直接点击最右侧终点星门过关。");
    }
    if (state.player.x < 280) {
      if (canWalkTo(state, lv, 520, 440)) {
        return make("穿过矮门", "矮门下方空间已放大，点击门右侧地面走过去。", null, {
          x: 520,
          y: 440,
          label: "点此穿过矮门"
        });
      }
      return make(
        "放大矮门",
        "把凸镜向左拖到矮门正下方，看到门下净空比学徒高再走过去。",
        { x: 276, y: 440, m: 2 }
      );
    }
    return make(
      "接通断崖",
      "把凸镜向右拖到左岸断崖边缘（别停在断崖正中），放大岸边接通对岸后走向星门。",
      { x: 754, y: 440, m: 2 }
    );
  }

  function hintProtoUnderBridge(state, lv) {
    const { x: px, y: py, support } = state.player;
    const L = state.lens;
    if (canReachGoalNow(state, lv)) {
      return make("直达终点", "下层回廊已接通，点击左侧终点星门过关。");
    }
    if (py < 360) {
      if (px >= 775 && px <= 845) {
        return make(
          "撤桥落上浮板",
          "你正站在下层浮板正上方：点击「收镜」撤去临时桥面，落到下层浮板上。",
          null,
          null,
          "rack"
        );
      }
      if (canWalkTo(state, lv, 810, 242)) {
        return make(
          "走上临时桥头",
          "吊闸已抬高且桥面已伸长，点击走到吊闸右侧伸出的桥头上（下层浮板正上方）。",
          null,
          { x: 810, y: 242, label: "点此走到临时桥头" }
        );
      }
      return make(
        "抬起吊闸并伸桥",
        "把上轨凸镜向左拉到底，同时抬高头顶吊闸并伸长右侧桥面。",
        { x: 654, y: 242, m: 2 }
      );
    }
    if (L.inRack || L.mountId !== "lower") {
      return make(
        "换装下轨",
        "点击「装入：下轨」（或下层右侧圆圈插座），把凸镜装到桥下轨道。",
        null,
        { x: 890, y: 506, label: "点此装入下轨" },
        "socket:lower"
      );
    }
    if (support && support.sourceId === "shuttle") {
      if (canWalkTo(state, lv, 470, 506)) {
        return make("走上固定回廊", "浮板已经靠岸，点击左侧固定回廊走下浮板。", null, {
          x: 470,
          y: 506,
          label: "点此走上固定回廊"
        });
      }
      return make(
        "浮板反向摆渡",
        "把下轨凸镜向右拖到底，让浮板反向载着你向左接上固定回廊。",
        { x: 890, y: 506, m: 2 }
      );
    }
    return make(
      "伸长回廊过断口",
      "站在固定回廊上把下轨凸镜向左拉到底，接通门前断口后点击星门。",
      { x: 490, y: 506, m: 2 }
    );
  }

  function hintProtoBoardingLift(state, lv) {
    const { x: px, support } = state.player;
    const src = support ? support.sourceId : "";
    const L = state.lens;
    if (canReachGoalNow(state, lv)) {
      return make("直达终点", "升降台已接通右侧高台，点击终点星门过关。");
    }
    if (px < 320 && src !== "balcony") {
      if (src === "ferry_stone") {
        if (canWalkTo(state, lv, 464, 440)) {
          return make("登上中转台", "浮石已靠岸，点击右侧中转台离板上岸。", null, {
            x: 464,
            y: 440,
            label: "点此登上中转台"
          });
        }
        return make(
          "横轨反向摆渡",
          "把横轨凸镜向左拉到底，让浮石反向载着你向右接上中转台。",
          { x: 212, y: 440, m: 2 }
        );
      }
      return make("踏上岸边浮石", "确保凸镜在横轨右端，点击走上岸边的横渡浮石。", null, {
        x: 244,
        y: 440,
        label: "点此踏上浮石"
      });
    }
    if (L.inRack || L.mountId !== "rail_v") {
      return make(
        "切换到右侧竖轨",
        "站在中转台上直接点击右侧竖轨圆圈插座（或「装入：竖轨插座 B」）切换到竖轨。",
        null,
        { x: 700, y: 392, label: "点此切换到竖轨" },
        "socket:rail_v"
      );
    }
    if (src === "lift_stone") {
      if (Math.abs(px - 700) > 35) {
        return make(
          "回到中央准星站位",
          "站得偏左会在上升途中撞到圆镜缘：请先把竖轨凸镜推回上端，走到升降台中央准星处再向下拉。",
          { x: 700, y: 392, m: 2 }
        );
      }
      return make(
        "下拉抬升登顶",
        "站在中央准星处，把竖轨凸镜向下拉到底，让升降台反向抬升接通右侧高台。",
        { x: 700, y: 468, m: 2 }
      );
    }
    if (canWalkTo(state, lv, 700, 440)) {
      return make("对准中央准星登台", "点击右侧升降台正中央的准星标记站上去，避免站偏撞到镜缘。", null, {
        x: 700,
        y: 440,
        label: "点此中央准星登台"
      });
    }
    return make(
      "压低升降台",
      "先把竖轨凸镜推回上端，让升降台降到与中转台齐平后再站到中央准星处。",
      { x: 700, y: 392, m: 2 }
    );
  }

  // ---------------- Generic Fallback for Custom Editor Levels ----------------
  function hintGenericLevel(state, lv) {
    if (Array.isArray(lv.hints) && lv.hints.length > 0) {
      const entry = lv.hints[0];
      return make("关卡提示", typeof entry === "string" ? entry : String(entry.text || ""));
    }
    if (canReachGoalNow(state, lv)) {
      return make("直达终点", "当前位置已与终点连通，直接点击星门即可过关。");
    }
    if (lv.backRoom) {
      const pCheck = WorldState.inspectPassage(state, lv);
      if (pCheck.status === "ready") {
        return make("切换场景", "当前层门正反两面均已可站，点击层门或按 E 键切换场景。");
      }
      if (pCheck.status === "at_door_blocked") {
        return make(
          "层门受阻",
          pCheck.failureKind === "low_ceiling"
            ? "另一层门口有墙柱挡住身体空间，请移动透镜移开障碍后再过门。"
            : "另一层门口脚下缺少足够宽的踏面，请移动透镜把另一层的梁或岸接到门口。"
        );
      }
    }
    if (state.lens.inRack) {
      const hasFree = (lv.mounts || []).some((m) => m.kind === "free");
      return make(
        "放置透镜",
        hasFree
          ? "选取透镜后点击画面目标位置放置，用透镜接通断口或调整高度。"
          : "点击画面上的圆圈插座或镜架按钮，把透镜装入轨道。"
      );
    }
    if (state.player.support && state.player.support.terrain === "platform") {
      return make(
        "独立平台载人",
        state.lens.m > 1
          ? "你正站在独立平台上：拖动 ×2 凸镜时平台会向相反方向载着你移动，靠岸后记得走上固定地面。"
          : "你正站在独立平台的缩小像上：拖动 ×½ 凹镜时平台像会同向载着你移动一半距离。"
      );
    }
    return make(
      "下一步思路",
      state.lens.m > 1
        ? "尝试拖动 ×2 凸镜靠近断口一侧岸边（伸长路面）或矮梁/墙脚处（放大通行净空），再点击目标路面。"
        : "尝试把 ×½ 凹镜放在远处横梁或平台与当前位置之间，把远处的结构缩小映射到脚边作为桥梁或升降台。"
    );
  }

  /**
   * Builds 3 clear, concrete progressive layers (1: 当前目标 -> 2: 破局思路 -> 3: 具体操作)
   * plus a unified visual `guide` ({ spot, walkSpot, uiTarget }) covering 100% of puzzle steps.
   */
  function enrichProgressiveHint(h, state, lv, ui) {
    if (!h || !state || !lv) return h;
    if (h.stage === "已过关" || h.stage === "行动中" || h.stage === "提示") {
      return { ...h, layers: [h.text], guide: null };
    }

    const txt = h.text || "";
    const spot = h.spot || null;
    let walkSpot = h.walkSpot || null;
    let uiTarget = h.uiTarget || null;
    const sup = state.player && state.player.support;
    const onPlat = !!(sup && sup.terrain === "platform");
    const hasDual = Array.isArray(lv.lensOptions) && lv.lensOptions.length > 1;
    const hasFree = (lv.mounts || []).some((m) => m.kind === "free");
    const armed = !!(ui && ui.armedMountId);
    const armedM = ui ? ui.armedLensM : null;

    // Auto-complete visual guide targets for goal, passage, socket, stow, swap, and arming steps
    if (canReachGoalNow(state, lv) && !walkSpot) {
      const th = WorldState.getVisibleGoalThresholds(state, lv).find((t) =>
        canWalkTo(state, lv, t.x, t.y, Math.max(14, t.tolX), 10)
      );
      if (th) {
        walkSpot = {
          x: th.x,
          y: th.y,
          label: th.layer === "live" ? (th.scale < 1 ? "点此走进小门" : "点此走进大星门") : "点此进终点星门"
        };
      }
    }
    if (lv.backRoom && !walkSpot && !spot) {
      const pCheck = WorldState.inspectPassage(state, lv);
      if (pCheck.status === "ready") {
        const door = (lv.passages || []).find((d) => Math.abs(state.player.x - d.x) <= 28) || (lv.passages || [])[0];
        if (door) {
          walkSpot = { x: door.x, y: door.y - 24, label: state.room ? "点门框回正面 (E)" : "点门框去后景 (E)" };
        }
        if (!uiTarget) uiTarget = "room";
      } else if (/走到.*门/.test(txt) && lv.passages && lv.passages.length) {
        const targetDoor = /甲|右侧层门/.test(txt) ? lv.passages[0] : lv.passages[lv.passages.length - 1];
        if (targetDoor) {
          walkSpot = { x: targetDoor.x, y: targetDoor.y, label: "先走到层门门口" };
        }
      }
    }
    if (state.lens.inRack && !spot && !walkSpot && !hasFree && lv.mounts && lv.mounts.length) {
      let targetMount = lv.mounts[0];
      if (/桥腹|下轨|下层/.test(txt)) targetMount = lv.mounts.find((m) => m.id === "lower") || targetMount;
      else if (/竖轨/.test(txt)) targetMount = lv.mounts.find((m) => m.id === "rail_v") || targetMount;
      if (targetMount && targetMount.kind === "rail") {
        const sx = targetMount.socketX !== undefined ? targetMount.socketX : targetMount.x1;
        const sy = targetMount.socketY !== undefined ? targetMount.socketY : targetMount.y1;
        walkSpot = { x: sx, y: sy, label: "点此插座装回圆镜" };
        if (!uiTarget) uiTarget = "socket:" + targetMount.id;
      }
    }
    if (!uiTarget) {
      if (state.lens.inRack && spot) {
        const readySame = armed && (spot.m === undefined || Math.abs((armedM || state.lens.m) - spot.m) < 0.1);
        if (!readySame) {
          uiTarget = hasDual ? (spot.m < 1 ? "lens-0.5" : "lens-2") : "rack-arm";
        }
      } else if (!state.lens.inRack) {
        if (spot && spot.m !== undefined && Math.abs(state.lens.m - spot.m) > 0.1) {
          uiTarget = spot.m < 1 ? "lens-0.5" : "lens-2";
        } else if (!spot && /×½|凹镜/.test(txt) && state.lens.m > 1) {
          uiTarget = "lens-0.5";
        } else if (!spot && /×2|凸镜/.test(txt) && state.lens.m < 1) {
          uiTarget = "lens-2";
        } else if (!spot && !walkSpot && /回架收镜|收起|收镜|轻点镜柄|撤掉|撤去/.test(txt)) {
          uiTarget = "rack";
        } else if (spot && hasFree && /换位|收起|收回/.test(txt)) {
          uiTarget = hasDual ? (spot.m < 1 ? "lens-0.5" : "lens-2") : "rack-arm";
        }
      }
    }

    // Universal fallback for any remaining custom-level or intermediate walk/lens state
    if (!spot && !walkSpot && !uiTarget) {
      if (state.lens.inRack) {
        uiTarget = hasDual ? "lens-2" : "rack-arm";
      } else if (!state.lens.inRack && /左|右|走/.test(txt) && lv.goal) {
        const worldW = Optics.getWorldWidth(lv);
        const dir = /向左/.test(txt) ? -1 : /向右/.test(txt) ? 1 : lv.goal.x >= state.player.x ? 1 : -1;
        walkSpot = {
          x: Math.max(24, Math.min(worldW - 24, state.player.x + dir * 160)),
          y: state.player.y,
          label: "沿此方向前进"
        };
      } else {
        uiTarget = "rack";
      }
    }

    const guide = spot || walkSpot || uiTarget ? { spot, walkSpot, uiTarget } : null;
    if (h.observation && h.idea) return { ...h, layers: [h.observation, h.idea, txt], guide };
    const tagPrefix = h.stage ? `【${h.stage}】` : "";
    let obs = "";
    let rel = "";

    if (canReachGoalNow(state, lv)) {
      obs = `${tagPrefix}终点星门的门槛与你脚下路面已经彻底接通，无需再动透镜。`;
      rel = "无论是原处的星门还是镜内完整露出的缩放门影，直接点击星门即可走过去通关。";
      return { ...h, layers: [obs, rel, txt], guide };
    }

    if (lv.backRoom) {
      const pCheck = WorldState.inspectPassage(state, lv);
      if (pCheck.status === "ready") {
        obs = `${tagPrefix}你正站在层门框内，看门框底边——已经合拢成深色实线门槛。`;
        rel = "门底变实线代表纸张正反两面同时可站立，现在点门框、换景按钮或按 E 键即可过门。";
        return { ...h, layers: [obs, rel, txt], guide };
      }
      if (pCheck.status === "at_door_blocked") {
        if (pCheck.failureKind === "low_ceiling") {
          obs = `${tagPrefix}门框底边仍是断开的虚线：仔细看门框里的淡色虚线轮廓，背面有一根柱脚或梁挡住了门口身体空间。`;
          rel = "正反两页共用同一面透镜：把 ×2 凸镜放在门框偏一侧，就能把另一页挡门的虚线柱脚推到镜缘之外。";
        } else {
          obs = `${tagPrefix}门框底边仍是虚线：当前这一面虽能站立，但另一页门口脚下还是悬空的。`;
          rel = "站在固定地面上移镜不会带你走，却能把另一页的虚线梁头或地面像挪到你双脚正下方托住门口。";
        }
        return { ...h, layers: [obs, rel, txt], guide };
      }
    }

    // A stowed rail lens has no projected bridge yet. Suggest the real control first.
    if (state.lens.inRack && !hasFree && uiTarget && uiTarget.startsWith("socket:")) {
      const rail = lv.mounts.find((mount) => mount.id === uiTarget.slice(7));
      const name = rail && rail.label ? rail.label + "轨道" : "轨道";
      obs = "透镜还在架上。沿着路面找一找，哪里留着一个空圆环？";
      rel = lv.mounts.length === 1
        ? "空圆环是透镜的起点。把镜片装回去，再沿轨道拖动。"
        : "两条轨道的高度不同。先把镜片装在" + name + "上。";
      return { ...h, layers: [obs, rel, txt], guide };
    }

    if (onPlat || /板|浮石|船/.test(txt)) {
      if (!spot && /收起|收镜|撤|换用/.test(txt)) {
        obs = `${tagPrefix}对照镜外露出的原建筑或原石板轮廓，看看撤掉当前透镜后双脚正下方会落在哪块实心踏面上。`;
        rel = "撤掉透镜（或直接点另一枚镜片换镜）时临时像消失，下方同高或低处的原石板/原屋顶会直接接住你。";
      } else if (!spot && /迈落|落下|落向/.test(txt)) {
        obs = `${tagPrefix}看你脚下石板的边缘与左下方/右下方目标平台——上下两处边缘已经重叠或对齐。`;
        rel = "不需要先收镜：直接点击下层目标平台，学徒就会自己走到板端边缘主动迈步落下去。";
      } else if (!spot) {
        obs = `${tagPrefix}留意脚下是带刻痕的独立石板（会随镜移动），还是带固定斜纹的实岸（移镜时人留原地）。`;
        rel = "需要乘板摆渡时先点击登板；板靠岸后必须【先点击走上固定斜纹岸面】，否则再移镜又会把你带回去。";
      } else if (spot.m === 2) {
        obs = `${tagPrefix}看独立石板与目标岸边的方向差——需要让这块石板往哪边平移或抬升？`;
        rel = "在 ×2 凸镜里，独立石板会朝你拖镜的【相反方向】移动：想让板往左升，就把凸镜往右下或下方拖。";
      } else {
        obs = `${tagPrefix}同时看高处/远处的原独立长板，以及镜内带同样刻痕的半倍缩小板像。`;
        rel = "×½ 凹镜放在长板下方能把板像拉低到脚边登板；登板后拖动凹镜，板像就会【同向】载着你去往高处或对岸。";
      }
      return { ...h, layers: [obs, rel, txt], guide };
    }

    if (!spot) {
      if (/矮拱|压住|矮门|吊闸|低梁/.test(txt)) {
        obs = `${tagPrefix}抬头看头顶原建筑的矮拱或低梁——它现在只是被透镜暂时推开了。`;
        rel = "站在矮拱原位置下方直接收镜会压头失败；先沿着当前地面走出矮拱投影范围，再收起透镜。";
      } else if (/收起|收镜|撤/.test(txt)) {
        obs = `${tagPrefix}当前这一段桥梁/抬升任务已经完成，看看你双脚是否已经站稳在固定原地形上。`;
        rel = "轻点镜柄上的圆环可以收起透镜。先看看镜片移开后，什么会接住你。";
      } else if (/迈落|落下|落向|低台|窄台|下层|长隧/.test(txt)) {
        obs = `${tagPrefix}顺着当前路面边缘往下看：下层目标平台已经暴露在畅通无阻的下落通道正下方。`;
        rel = "直接用鼠标或手指【点击下层目标平台的踏面】，学徒会自动走到边缘迈步落下去。";
      } else {
        obs = `${tagPrefix}看刚刚接通的新路面——前方哪一块固定台面是脱离透镜也能稳稳站立的中转点？`;
        rel = "先点击走到前方的固定中转台、门口或浮石右端站好，再动手调整下一处镜位。";
      }
      return { ...h, layers: [obs, rel, txt], guide };
    }

    if (spot.m === 2) {
      if (/正上方|降到|大门/.test(txt)) {
        obs = `${tagPrefix}左侧高台上的星门比你脚下的中庭高出一截，而西侧并没有升降板。`;
        rel = "反过来想：把 ×2 凸镜放在高台星门的【正上方】，凸镜会把高台与两倍大的星门一起向下压降到中庭高度！";
      } else if (/截|落口/.test(txt)) {
        obs = `${tagPrefix}上下两层被一整块连续楼板隔开了，无法直接点下层下落。`;
        rel = "把 ×2 凸镜放在下层走廊的高度，凸镜上缘会把上方楼板推到镜框外，直接在楼板上截出真实的下落缺口。";
      } else if (/净空|矮|柱|立墙/.test(txt)) {
        obs = `${tagPrefix}前方有矮梁压头或竖柱/立墙挡路，学徒身体高度恒定穿不过去。`;
        rel = "把 ×2 凸镜盖在矮门正下方可放大两倍通行高度；把凸镜偏放在立墙/柱子一侧，就能把墙脚推到圆镜缘外消失。";
      } else {
        obs = `${tagPrefix}注意断口的位置——如果把 ×2 凸镜正对着空隙正中央，空隙本身也会被放大两倍！`;
        rel = "必须把 ×2 凸镜偏向断口其中一侧的实岸（或放在路面下方往下拖），让实岸向镜缘延伸去接通对岸。";
      }
    } else {
      if (/小门|门影|背后|身后|石室/.test(txt)) {
        obs = `${tagPrefix}右侧真门锁在四面围合的石室里无法进入，但你脚下正踩着浮石原物（移镜不会再带你走）。`;
        rel = "先站到浮石最右端，再把 ×½ 凹镜放到浮石左下方：右镜缘会切开封闭石室的右壁，把可进入的小门映在你身后浮石上！";
      } else if (/石舌/.test(txt)) {
        obs = `${tagPrefix}底层星门就在正下方，但中层那块突出的石舌刚好横在西岸的下落通道上。`;
        rel = "站在西岸把 ×½ 凹镜放到石舌右侧偏下：既盖住石舌原物右端，又把石舌缩像向右拉离下落线，就能直接点底层门廊落下。";
      } else if (/缩短|提前结束/.test(txt)) {
        obs = `${tagPrefix}脚下长桥伸得太远，盖过了右下方往里缩进的东井落台，走到桥头也落不上去。`;
        rel = "把 ×½ 凹镜放在长桥右端偏左处，让桥头在镜内向镜心收缩提前结束，就能露出下方的东井落台。";
      } else {
        obs = `${tagPrefix}脚下断口太宽，抬头或低头找找附近那根更长的横梁（或刚走过的上层长廊）。`;
        rel = "把 ×½ 凹镜放在那根长横梁与脚下断口的正中间高度，就能把横梁缩小映射到脚下搭成临时桥梁或升降台。";
      }
    }
    return { ...h, layers: [obs, rel, txt], guide };
  }

  function getNextHint(state, lv, ui) {
    if (!state || !lv) return enrichProgressiveHint(make("提示", "关卡尚未载入。"), state, lv);
    if (state.won) {
      return enrichProgressiveHint(
        make("已过关", "已抵达终点！可点「重开 (R)」再次游玩，或点「撤销 (Z)」回看上一步。"),
        state,
        lv
      );
    }
    if (state.player.falling || state.player.walking) {
      return enrichProgressiveHint(
        make("行动中", "等待学徒停步或落稳后，将自动更新下一步提示。"),
        state,
        lv
      );
    }

    const key = lv.editorSourceKey || lv.key || lv.id;
    let raw;
    switch (key) {
      case "first-sight":
      case "1-1-first":
        raw = hintFirstSight(state, lv);
        break;
      case "against-the-lens":
      case "1-2-reverse":
        raw = hintAgainstTheLens(state, lv);
        break;
      case "tower-vanishing-floor":
      case "1-3-tower":
        raw = hintTowerVanishingFloor(state, lv, ui);
        break;
      case "second-stone":
      case "2-1-stone":
        raw = hintSecondStone(state, lv);
        break;
      case "long-bridge-underpass":
      case "2-2-bridge":
        raw = hintLongBridgeUnderpass(state, lv, ui);
        break;
      case "door-once-passed":
      case "2-3-door":
        raw = hintDoorOncePassed(state, lv, ui);
        break;
      case "halfway-lift":
      case "3-1-lift":
        raw = hintHalfwayLift(state, lv, ui);
        break;
      case "paper-reverse":
      case "3-2-paper":
        raw = hintPaperReverse(state, lv, ui);
        break;
      case "last-page":
      case "3-3-finale":
        raw = hintLastPage(state, lv, ui);
        break;
      case "gate-bridge":
      case "1-1":
        raw = hintProtoGateBridge(state, lv);
        break;
      case "under-bridge":
      case "1-2":
        raw = hintProtoUnderBridge(state, lv);
        break;
      case "boarding-lift":
      case "1-3":
        raw = hintProtoBoardingLift(state, lv);
        break;
      default:
        raw = hintGenericLevel(state, lv);
        break;
    }
    return enrichProgressiveHint(raw, state, lv, ui);
  }

  return { getNextHint, canWalkTo, canReachGoalNow };
});
