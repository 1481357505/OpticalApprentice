// Build the playable game and the offline editor from the same client and core.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(root, name), "utf8");
const encode = value => JSON.stringify(value).replace(/</g, "\\u003c");
const out = path.join(root, "dist");
const data = JSON.parse(read("data/levels.json"));
const firstSightDraft = JSON.parse(read("data/drafts/first-sight.json"));
const againstDraft = JSON.parse(read("data/drafts/against-the-lens.json"));
const towerDraft = JSON.parse(read("data/drafts/tower-vanishing-floor.json"));
const secondStoneDraft = JSON.parse(read("data/drafts/second-stone.json"));
const bridgeDraft = JSON.parse(read("data/drafts/long-bridge-underpass.json"));
const doorDraft = JSON.parse(read("data/drafts/door-once-passed.json"));
const liftDraft = JSON.parse(read("data/drafts/halfway-lift.json"));
const paperDraft = JSON.parse(read("data/drafts/paper-reverse.json"));
const lastPageDraft = JSON.parse(read("data/drafts/last-page.json"));
const firstSightData = { version: data.version, canvas: data.canvas, levels: [firstSightDraft] };
const againstData = { version: data.version, canvas: data.canvas, levels: [againstDraft] };
const towerData = { version: data.version, canvas: data.canvas, levels: [towerDraft] };
const secondStoneData = { version: data.version, canvas: data.canvas, levels: [secondStoneDraft] };
const bridgeData = { version: data.version, canvas: data.canvas, levels: [bridgeDraft] };
const doorData = { version: data.version, canvas: data.canvas, levels: [doorDraft] };
const liftData = { version: data.version, canvas: data.canvas, levels: [liftDraft] };
const paperData = { version: data.version, canvas: data.canvas, levels: [paperDraft] };
const lastPageData = { version: data.version, canvas: data.canvas, levels: [lastPageDraft] };
const allEightDrafts = [
  firstSightDraft,
  againstDraft,
  towerDraft,
  secondStoneDraft,
  bridgeDraft,
  doorDraft,
  liftDraft,
  paperDraft
];
const allNineDrafts = [...allEightDrafts, lastPageDraft];
const allEightData = { version: data.version, canvas: data.canvas, levels: allEightDrafts };
const allNineData = { version: data.version, canvas: data.canvas, levels: allNineDrafts };
const editorData = { version: data.version, canvas: data.canvas, levels: [...data.levels, ...allNineDrafts] };
const slot = "__OA_LEVEL_DATA__";
const audioSlot = "__OA_AUDIO_DATA__";
const core = ["js/core/optics.js", "js/core/nav-graph.js", "js/core/world-state.js"];

// Embed MP3 assets directly as base64 so file:// offline builds never fetch local files.
// WAV and source directories stay strictly outside bundled HTML.
const chapterMp3Base64 = {
  1: fs.readFileSync(path.join(root, "assets/audio/chapter-01-piano.mp3")).toString("base64"),
  2: fs.readFileSync(path.join(root, "assets/audio/chapter-02-acoustic.mp3")).toString("base64"),
  3: fs.readFileSync(path.join(root, "assets/audio/chapter-03-ambient.mp3")).toString("base64")
};
function pickChapterAudio(levels) {
  const outAudio = {};
  for (const lv of levels || []) {
    const m = typeof lv.id === "string" ? lv.id.match(/^([1-3])-/) : null;
    let ch = m ? Number(m[1]) : 0;
    if (!ch && typeof lv.chapter === "string") {
      if (lv.chapter.startsWith("第一章")) ch = 1;
      else if (lv.chapter.startsWith("第二章")) ch = 2;
      else if (lv.chapter.startsWith("第三章")) ch = 3;
    }
    if (ch && chapterMp3Base64[ch]) outAudio[ch] = chapterMp3Base64[ch];
  }
  return outAudio;
}

function inline(template, tag, code) {
  if (!template.includes(tag)) throw Error("Missing build tag " + tag);
  return template.replace(tag, () => code);
}
function inlineAsset(template, pattern, code, label) {
  if (!pattern.test(template)) throw Error("Missing build tag " + label);
  return template.replace(pattern, () => code);
}
function script(name) {
  return "<script>\n" + read(name).replace(/<\/script/gi, "<\\/script") + "\n</script>";
}
function style(name) {
  return "<style>\n" + read(name) + "\n</style>";
}
const uiRoot = path.join(root, "assets/folio");
function uiFile(name) {
  const type = {".webp":"image/webp", ".svg":"image/svg+xml", ".woff":"font/woff"}[path.extname(name)];
  if (!type) throw new Error("Unsupported illustration " + name);
  return "data:" + type + ";base64," + fs.readFileSync(path.join(uiRoot, name)).toString("base64");
}
// The book uses the same CSS, font and drawings online and in a file:// release.
const uiCSS = read("css/folio.css").replace(/url\("\.\.\/assets\/folio\/([a-z0-9/-]+\.[a-z]+)"\)/gi,
  (_, file) => 'url("' + uiFile(file) + '")');
// The file edition and editor ship their own levels and need no network splash.
const template = read("index.html").replace(/^  <!-- web-only -->[\s\S]*?<!-- \/web-only -->\r?\n/gm, "");
let game = inlineAsset(template, /<link id="classicStyle"[^>]+>/,
  '<style id="classicStyle">\n' + read("css/style.css") + '\n</style>', "css/style.css");
game = inlineAsset(game, /<link id="folioStyle"[^>]+>/,
  '<style id="folioStyle" media="not all">\n' + uiCSS + '\n</style>', "css/folio.css");
for (const file of [...core, "js/client/optical-feedback.js", "js/client/plates.js", "js/client/renderer.js", "js/client/hints.js", "js/client/audio.js", "js/client/bookmarks.js", "js/client/journal.js", "js/client/coach.js", "js/client/folio.js", "js/client/main.js"]) {
  const setup = file === core[0]
    ? "<script>window.OA_INLINE_LEVELS = " + slot + ";</script>\n<script>" + audioSlot + "</script>\n"
    : "";
  const escaped = file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  game = inlineAsset(
    game,
    new RegExp('<script src="' + escaped + '(?:\\?[^"]*)?"><\\/script>'),
    setup + script(file),
    file
  );
}
function plateCode(levels) {
  const files = {};
  // The master drawings and earlier editions are never embedded in releases.
  for (const lv of levels) {
    const id = /^([123]-[123])-/.exec(lv.id)?.[1];
    if (!id) continue;
    const dir = path.join(root, "assets", "levels", id, "v6");
    const layoutFile = path.join(dir, "layout.json");
    if (!fs.existsSync(layoutFile)) {
      if (process.argv.includes("--art")) throw new Error("Missing print for " + id);
      continue;
    }
    const prefix = "v6/" + id + "/";
    if (files[prefix+"layout"]) continue;
    const layout = JSON.parse(fs.readFileSync(layoutFile, "utf8"));
    files[prefix+"layout"] = layout;
    const plates = layout.verso ? ["bg", "deck", "back"] : ["bg", "deck"];
    for (const name of plates) for (const mode of ["ink","light"]) {
      const face = name + "-" + mode;
      files[prefix+face] = "data:image/jpeg;base64," +
        fs.readFileSync(path.join(dir, face + ".jpg")).toString("base64");
    }
  }
  if (levels.length > 4 && Object.keys(files).length) {
    for (const part of ["paper", "backdrop", "stone", "rim", "1", "2", "3"]) {
      files["flyleaf/" + part] = uiFile("cover-" + part + ".webp");
    }
  }
  return "window.OA_INLINE_PLATES=" + encode(files) + ";";
}
function buildPlayable(htmlBase, payload) {
  const audioMap = pickChapterAudio(payload.levels);
  const audioCode = Object.keys(audioMap).length
    ? "window.OA_INLINE_AUDIO=" + encode(audioMap) + ";"
    : "";
  return inline(inline(htmlBase, slot, encode(payload)), audioSlot, audioCode + plateCode(payload.levels));
}
// Art-only rebuilds can target a single chapter ID without touching the editor
// or re-encoding the other plate sets. The usual --art build includes the collection.
if (process.argv.includes("--art")) {
  const at = process.argv.indexOf("--level");
  const pick = at < 0 ? null : process.argv[at + 1];
  const drafts = at < 0 ? allNineDrafts : allNineDrafts.filter(lv => lv.id.startsWith(pick + "-"));
  if (!drafts.length) throw new Error("Unknown level id for --level");
  fs.mkdirSync(out, {recursive:true});
  for (const level of drafts) {
    const html = buildPlayable(game,{version:data.version,canvas:data.canvas,levels:[level]});
    const name = level.title.replace(" ", "-") + ".html";
    fs.writeFileSync(path.join(out,name),html);
    console.log("BUNDLED_OK",name,Buffer.byteLength(html));
  }
  if (at < 0) {
    const all = buildPlayable(game.replace("<title>光学学徒手札 · 关卡试玩</title>",
      "<title>光学学徒手札 · 九关合集</title>"),allNineData);
    fs.writeFileSync(path.join(out,"光学学徒手札-九关合集.html"),all);
    console.log("BUNDLED_OK","光学学徒手札-九关合集.html",Buffer.byteLength(all));
  }
  return;
}
const release = buildPlayable(game, data);
const firstSightRelease = buildPlayable(game, firstSightData);
const againstRelease = buildPlayable(game, againstData);
const towerRelease = buildPlayable(game, towerData);
const secondStoneRelease = buildPlayable(game, secondStoneData);
const bridgeRelease = buildPlayable(game, bridgeData);
const doorRelease = buildPlayable(game, doorData);
const liftRelease = buildPlayable(game, liftData);
const paperRelease = buildPlayable(game, paperData);
const lastPageRelease = buildPlayable(game, lastPageData);
const allEightRelease = buildPlayable(
  game.replace("<title>光学学徒手札 · 关卡试玩</title>", "<title>光学学徒手札 · 八关合集</title>"),
  allEightData
);
const allNineRelease = buildPlayable(
  game.replace("<title>光学学徒手札 · 关卡试玩</title>", "<title>光学学徒手札 · 九关合集</title>"),
  allNineData
);
const editorGame = inline(game, audioSlot, "window.OA_INLINE_PLATES={};");
const editor = inline(inline(read("js/editor/shell.html"), "<!-- styles -->", style("css/editor.css")),
  "<!-- scripts -->", [
    "<script>window.OA_TEMPLATES=" + encode(editorData) + ";window.OA_GAME=" + encode(editorGame) + ";</script>",
    ...[...core,"js/editor/checks.js","js/editor/editor.js"].map(script)
  ].join("\n"));
fs.mkdirSync(out, { recursive: true });
for (const [name, html] of [
  ["optical-apprentice-batch1.html", release],
  ["1-1-初见.html", firstSightRelease],
  ["1-2-逆行.html", againstRelease],
  ["1-3-消失的楼层.html", towerRelease],
  ["2-1-第二块石头.html", secondStoneRelease],
  ["2-2-长桥的下半生.html", bridgeRelease],
  ["2-3-门曾经来过.html", doorRelease],
  ["3-1-半程升降台.html", liftRelease],
  ["3-2-纸的背面.html", paperRelease],
  ["3-3-最后一页.html", lastPageRelease],
  ["光学学徒手札-八关合集.html", allEightRelease],
  ["光学学徒手札-九关合集.html", allNineRelease],
  ["editor.html", editor]
]) {
  fs.writeFileSync(path.join(out,name), html, "utf8");
  console.log("BUNDLED_OK",name,Buffer.byteLength(html,"utf8"));
}
