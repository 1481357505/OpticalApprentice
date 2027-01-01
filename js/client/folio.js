// Bound-paper presentation. Keep all level state, gestures and saves in main.js.
(function(root) {
  "use strict";
  const $ = id => document.getElementById(id);
  const shell = document.querySelector(".app-shell");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const node = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };
  const pad = n => String(n).padStart(2, "0");
  const set = (el, value) => { if (el.textContent !== value) el.textContent = value; };
  const ribbon = (num = "") => node("span", "bookmark", num);
  const page = lv => root.OA.Journal.resolvePageMeta(lv);
  function title(el, label) {
    const parts = /^(\d-\d)\s+(.+)$/.exec(label);
    el.classList.toggle("long-title", (parts?.[2].length || 0) >= 6);
    if (parts) el.replaceChildren(node("span", "chapter-no", parts[1]), node("span", "level-name", parts[2]));
    else el.textContent = label;
  }

  // Four registered layers, measured in the 1800 by 600 cover drawing.
  // Only the stone is magnified. The sundial stays planted under the moving rim.
  let motion = 0, request = 0, shown = -1, introduced = false;
  const illustrations = new Map();
  function image(id) {
    if (!illustrations.has(id)) {
      const art = new Image();
      art.src = root.OA_INLINE_PLATES?.["flyleaf/" + id] || "assets/folio/cover-" + id + ".webp";
      illustrations.set(id, art.decode().then(() => art));
    }
    return illustrations.get(id);
  }
  function cover(levels, completed, open) {
    if (!open) {
      $("coverEpigraph").classList.remove("introducing");
      request++;
      cancelAnimationFrame(motion);
      shown = -1;
      return;
    }
    const progress = [0, 1, 2].map(i => {
      const chapter = levels.slice(i * 3, i * 3 + 3);
      return chapter.length === 3 && chapter.every(completed);
    });
    const stage = progress.indexOf(false) < 0 ? 3 : progress.indexOf(false);
    $("coverRibbon").dataset.progress = stage;
    if (shown === stage) return;
    shown = stage;
    if (stage === 3) {
      // Once the book is complete, the apprentice gets the last word on its cover.
      const note = $("endingNote").cloneNode(true);
      $("coverEpigraph").replaceChildren(...note.childNodes);
    }
    const serial = ++request;
    cancelAnimationFrame(motion);
    const surface = $("coverPrint");
    const paint = assets => {
      if (serial !== request) return;
      surface.width = Math.min(2400, Math.max(1200, Math.round(surface.clientWidth * devicePixelRatio / 3) * 3));
      surface.height = surface.width / 3;
      const g = surface.getContext("2d"), scale = surface.width / 1800;
      g.scale(scale, scale);
      g.imageSmoothingQuality = "high";
      if (stage) {
        g.drawImage(assets[0], 0, 0, 1800, 600);
        return;
      }
      const [paper, wall, stone, rim] = assets;
      const draw = x => {
        g.clearRect(0, 0, 1800, 600);
        g.drawImage(paper, 0, 0, 1800, 600);
        g.save();
        g.beginPath();
        g.arc(x, 295, 267.2, 0, Math.PI*2);
        g.clip();
        g.drawImage(wall, 580, 0, 780, 600);
        g.translate(x, 295);
        g.scale(2, 2);
        g.drawImage(stone, 720 - x, -5, 510, 160);
        g.restore();
        g.drawImage(rim, 595 + x - 895, 0, 680, 600);
      };
      if (introduced || reduced.matches || levels.some(completed)) return draw(895);
      introduced = true;
      $("coverEpigraph").classList.add("introducing");
      const start = performance.now();
      function move(now) {
        if (serial !== request) return;
        const t = reduced.matches ? 1 : Math.max(0, Math.min(1, (now - start - 500) / 2010));
        const u = t*t*t*(10 + t*(-15 + t*6));
        draw(1063 - 168*u);
        if (t < 1) motion = requestAnimationFrame(move);
      }
      move(start);
    };
    Promise.all((stage ? [stage] : ["paper","backdrop","stone","rim"]).map(image))
      .then(paint).catch(() => { if (serial === request) shown = -1; });
  }

  // One loose sheet, accessible both before playing and after either ending.
  function mountLetter() {
    const dialog = $("authorLetter"), back = $("btnLetterBack"), copy = $("btnCopyGitHub");
    const link = $("authorGitHub");
    let opener, resetTimer;
    $("endingNote").hidden = false;
    $("btnFinaleFirst").classList.remove("win-next-btn");
    for (const button of [$("btnCoverLetter"), $("btnFinaleLetter")]) {
      const ending = button === $("btnFinaleLetter");
      button.hidden = false;
      button.addEventListener("click", () => {
        opener = button;
        set($("letterGreeting"), ending ? "谢谢你陪他走到这里。" : "谢谢你翻开这本手札。");
        set(back, ending ? "返回结局" : "返回封面");
        dialog.showModal();
        root.OA.Audio?.play("flip");
      });
    }
    back.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", () => {
      clearTimeout(resetTimer);
      set(copy, "复制网址");
      opener?.focus({preventScroll:true});
    });
    copy.addEventListener("click", async () => {
      clearTimeout(resetTimer);
      try {
        await navigator.clipboard.writeText(link.href);
      } catch {
        if (!dialog.open) return;
        // Local HTML readers may deny clipboard access. Keep the URL selectable.
        const selection = getSelection();
        selection.selectAllChildren(link);
        let copied = false;
        try { copied = document.execCommand("copy"); } catch {}
        if (!copied) {
          set(copy, matchMedia("(pointer:coarse)").matches ? "长按网址复制" : "请手动复制");
          return;
        }
        selection.removeAllRanges();
      }
      if (!dialog.open) return;
      set(copy, "已复制");
      resetTimer = setTimeout(() => set(copy, "复制网址"), 2000);
    });
  }

  function mount(levels) {
    if (root.OA_EDITOR_PREVIEW || !levels.length || !levels.every(l => !!page(l))) return false;
    $("classicStyle").media = "not all";
    $("folioStyle").media = "all";
    document.body.classList.add("illustrated");
    const many = levels.length > 4;
    shell.classList.toggle("one-level", !many);
    const brand = document.querySelector(".brand");
    brand.prepend(ribbon());
    const mark = ribbon();
    mark.id = "coverRibbon";
    mark.append(node("i"),node("i"),node("i"));
    document.querySelector(".notebook-cover-card").prepend(mark);
    $("openNotebook").hidden = !many;
    $("sideRack").prepend($("btnRack"));
    const rail = node("div", "pan-rail");
    rail.append($("btnPanLeft"), node("span","view-range"), $("btnPanRight"), $("btnRecenter"));
    const desk = document.querySelector(".desk-area");
    desk.append(rail, $("overviewBar"), $("winBar"), $("finaleCard"),
      node("span","desk-chapter"),node("span","desk-page"));
    const sheet = node("div","impression");
    sheet.innerHTML = '<div class="impression-heading"><span></span><strong></strong></div>' +
      '<canvas id="winPrint" aria-label="本关完整彩画"></canvas><span class="star-print" aria-hidden="true"></span>';
    $("winBar").prepend(sheet);
    const finalHead = node("header","ending-head");
    finalHead.append(ribbon("09"),node("span","ending-chapter","第三章 · 尺度的秘密"), node("h2","","最后一页"));
    const leaf = node("div","ending-leaf");
    leaf.append(finalHead, ...$("finaleCard").children);
    $("finaleCard").append(leaf);
    $("finaleCard").setAttribute("aria-modal", "true");
    mountLetter();
    $("guideTitle").before(ribbon());
    $("journalFolio").classList.add("bookmark");
    document.querySelector(".journal-title-row").append($("btnJournalCorner"));
    $("journalBook").insertBefore(node("div","page-illustration"), $("journalCaption"));
    $("journalBook").append(node("div","unwritten","还没走到这一页"));
    $("btnJournalClose").textContent = "合上";
    $("btnJournalPrev").textContent = "上一页";
    $("btnJournalNext").textContent = "下一页";
    $("printHeading").hidden = false;
    $("inspectPrint").addEventListener("click", () => $("plateZoom").click());
    return true;
  }

  function decorateMenu(menu, groups) {
    const head = menu.querySelector(".level-menu-head");
    const footer = node("footer","menu-actions");
    const [book,guide,home,close] = head.querySelectorAll("button");
    if (home && close) {
      home.textContent = "回到封面";
      home.classList.add("return-cover");
      guide.classList.add("open-guide");
      book.classList.add("open-book");
      footer.append(home,book,guide);
      close.setAttribute("aria-label","合上目录");
    }
    head.prepend(ribbon());
    head.querySelector("strong").textContent = "章节目录";
    const columns = node("div","chapter-columns");
    const chapters = menu.querySelectorAll(".level-menu-chapter");
    chapters.forEach((sec,i) => {
      const [index,name] = groups[i].name.split(/\s*·\s*/);
      const heading = sec.querySelector(".level-menu-chapter-title");
      const stamp = node("div","chapter-drawing");
      sec.dataset.chapter = i+1;
      heading.replaceChildren(stamp,node("span","small-heading",index),node("strong","",name || ""));
      for (const btn of sec.querySelectorAll(".level-menu-item")) {
        const label = btn.firstElementChild;
        title(label,label.textContent);
        if (!btn.querySelector(".level-menu-check")) btn.append(node("span","level-menu-check"));
        else btn.classList.add("finished");
      }
      columns.append(sec);
    });
    menu.append(columns,footer);
  }

  let level, winRequest = 0, winKey;
  function renderWin(lv, room, visible) {
    const bar = $("winBar");
    const key = visible ? lv.key + room : null;
    if (key === winKey) return;
    winKey = key;
    const serial = ++winRequest;
    bar.classList.remove("printed");
    if (!visible) return;
    const group = bar.querySelector(".impression-heading");
    group.firstElementChild.textContent = lv.chapter;
    group.lastElementChild.textContent = lv.title.replace(/^\d-\d\s*/, "");
    const a = document.createElement("canvas"), density = innerWidth <= 920 ? 1 : 1.5;
    a.width = lv.worldWidth*density;
    a.height = 720*density;
    root.OA.Plates.printTo(a,lv,room,1).then(ok => {
      if (serial !== winRequest || !ok) return;
      const target = $("winPrint");
      target.width = a.width;
      target.height = a.height;
      target.getContext("2d").drawImage(a,0,0);
      a.width = a.height = 1;
      bar.classList.add("printed");
    }).catch(() => { /* keep the live, already colourised canvas */ });
  }

  function positionView(lv, x, playerX) {
    if (!(lv.worldWidth > 1280)) return;
    const f = 1280/lv.worldWidth;
    const rail = shell.querySelector(".view-range");
    rail.style.setProperty("--width",100*f + "%");
    rail.style.setProperty("--left",Math.max(0,Math.min(1-f,x/lv.worldWidth))*100+"%");
    rail.style.setProperty("--walker",Math.max(0,Math.min(1,playerX/lv.worldWidth))*100+"%");
  }

  function hud(lv, state, options) {
    if (lv !== level) {
      level = lv;
      title(document.querySelector(".brand h1"), lv.title);
      set(document.querySelector(".desk-chapter"),lv.chapter);
      set(document.querySelector(".desk-page"),pad(page(lv).index+1) + "  /  09");
      shell.classList.toggle("wide-sheet",lv.worldWidth > 1280);
      shell.classList.toggle("two-sides",!!lv.backRoom);
      shell.classList.toggle("two-lenses",lv.lensOptions?.length > 1);
    }
    shell.classList.toggle("small-lens",state.lens.m < 1);
    shell.classList.toggle("in-rack",state.lens.inRack);
    shell.classList.toggle("observing",!$("overviewBar").hidden);
    shell.classList.toggle("peeking",options.peek);
    shell.classList.toggle("cleared",!$("winBar").hidden);
    const ending = !$("finaleCard").hidden;
    if (ending !== shell.classList.contains("ending")) {
      shell.classList.toggle("ending", ending);
      shell.querySelector(".topbar").inert = ending;
      shell.querySelector(".pan-rail").inert = ending;
      if (ending) $("btnFinaleLetter").focus({preventScroll:true});
    }
    shell.classList.toggle("choosing",!$("levelMenu").hidden);
    const locked = !$("levelMenu").hidden || ending;
    document.querySelector(".brand").inert = locked;
    $("sideRack").inert = locked || state.won;
    positionView(lv, options.camera, state.player.x);
    renderWin(lv,state.room,options.print);
  }

  // A proof of the same frame above the thumb. Cropping the existing canvas
  // keeps the rim, soles, and the held-lens preview identical to the playfield.
  const narrowPage = matchMedia("(max-aspect-ratio:2/3) and (max-width:640px)");
  let proof, proofCtx;
  function showDetail(canvas, lens, cameraX, player) {
    if (!narrowPage.matches) return;
    if (!proof) {
      proof = node("canvas", "lens-detail");
      proof.setAttribute("aria-hidden", "true");
      proof.hidden = true;
      proof.width = canvas.width / 2;
      proofCtx = proof.getContext("2d", {alpha:false});
      shell.append(proof);
    }
    if (proof.hidden) {
      proof.hidden = false;
      shell.classList.add("inspecting-lens");
      const box = proof.getBoundingClientRect();
      proof.height = Math.min(canvas.height, Math.round(proof.width * box.height / box.width));
    }
    const w = proof.width, h = proof.height;
    let top = lens.y - h / 2;
    // Keep the rider's shoes in shot even when gripping the upper rim.
    const distance = Math.hypot(player.x - lens.x, player.y - lens.y);
    const weight = Math.min(1, Math.max(0, (lens.r + 80 - distance) / 64));
    top += weight * (Math.max(player.y + 36 - h, Math.min(top, player.y - 72)) - top);
    const x = Math.max(0, Math.min(canvas.width - w, Math.round(lens.x - cameraX - w / 2)));
    const y = Math.max(0, Math.min(canvas.height - h, Math.round(top)));
    proofCtx.drawImage(canvas, x, y, w, h, 0, 0, w, h);
  }
  function hideDetail() {
    if (!proof || proof.hidden) return;
    proof.hidden = true;
    shell.classList.remove("inspecting-lens");
  }

  const diary = {
    "first-sight":["规程写着，这处断口宽过一步。","镜片往左挪半寸，桥却长出来接住了我。"],
    "against-the-lens":["前人早把游标刻痕藏进了桥石。","手把镜子往前推，石板却载着我逆行。"],
    "tower-vanishing-floor":["尺度司批注说，这一层从未存在。","收镜时，消失的屋顶又稳稳托住了脚。"],
    "second-stone":["头顶威压的巨石，在凹镜里缩到脚边。","两块石头竟有同一道划痕，高处并不神圣。"],
    "long-bridge-underpass":["从官定桥面往下看，只有一片死墙。","移开挡路的石舌，桥底旧门廊才露出来。"],
    "door-once-passed":["他们把大门画在够不着的死角。","绕完书房才认出，路过的小影就能走出去。"],
    "halfway-lift":["只靠放大或缩小，都只肯送我到半途。","我在半空站稳，等你放下这枚，换上另一枚。"],
    "paper-reverse":["正面绝壁砌到天顶，不留一丝缝隙。","翻到纸背才明白，再严的规程也管不到背面。"],
    "door-descends":["大度量官把门画在高处，原是要人仰望。","中庭未动分毫，我把高门迎进镜里落到脚边。"],
    "court-rises":["高台上的门，我们分毫未改。","抬起脚下的中庭，沿着自己的尺度走了出去。"],
    "last-page":["九页黑白死档，在这里重新染回了颜色。","走出最后一扇门时，又想起了第一座桥。"]
  };
  function journal(p, variant) {
    const book = $("journalBook");
    book.classList.toggle("blank",!p.cleared);
    title($("journalPageTitle"),p.title);
    $("journalFolio").textContent = pad(p.index + 1);
    const name = $("printHeading");
    name.firstElementChild.textContent = p.chapterTitle;
    name.lastElementChild.textContent = p.title.replace(/^\d-\d\s*/, "");
    if (!p.cleared) return;
    const lines = diary[variant] || diary[p.key];
    if (lines) $("journalCaption").replaceChildren(...lines.map(line => node("span","",line)));
    if (!$("btnJournalCorner").hidden) {
      const i = p.order.indexOf(variant);
      $("journalVariantTag").hidden = true;
      $("btnJournalCorner").textContent = root.OA.Journal.getVariantMeta(variant).short+"  "+(i+1)+" / "+p.order.length;
      $("btnJournalCorner").setAttribute("aria-label", "切换结局记录，当前为"+$("btnJournalCorner").textContent);
    }
  }
  root.OA.Folio = {mount,cover,decorateMenu,hud,positionView,journal,showDetail,hideDetail};
})(window);
