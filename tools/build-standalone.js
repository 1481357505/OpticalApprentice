// Build the playable game and the offline editor from the same client and core.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const read = name => fs.readFileSync(path.join(root, name), "utf8");
const encode = value => JSON.stringify(value).replace(/</g, "\\u003c");
const out = path.join(root, "dist");
const data = JSON.parse(read("data/levels.json"));
const slot = "__OA_LEVEL_DATA__";
const core = ["js/core/optics.js", "js/core/nav-graph.js", "js/core/world-state.js"];

function inline(template, tag, code) {
  if (!template.includes(tag)) throw Error("Missing build tag " + tag);
  return template.replace(tag, () => code);
}
function script(name) {
  return "<script>\n" + read(name).replace(/<\/script/gi, "<\\/script") + "\n</script>";
}
function style(name) {
  return "<style>\n" + read(name) + "\n</style>";
}
let game = inline(read("index.html"), '<link rel="stylesheet" href="css/style.css" />', style("css/style.css"));
for (const file of [...core, "js/client/renderer.js", "js/client/main.js"]) {
  const setup = file === core[0] ? "<script>window.OA_INLINE_LEVELS = " + slot + ";</script>\n" : "";
  game = inline(game, '<script src="' + file + '"></script>', setup + script(file));
}
const release = inline(game, slot, encode(data));
const editor = inline(inline(read("js/editor/shell.html"), "<!-- styles -->", style("css/editor.css")),
  "<!-- scripts -->", [
    "<script>window.OA_TEMPLATES=" + encode(data) + ";window.OA_GAME=" + encode(game) + ";</script>",
    ...[...core,"js/editor/checks.js","js/editor/editor.js"].map(script)
  ].join("\n"));
fs.mkdirSync(out, { recursive: true });
for (const [name, html] of [["optical-apprentice-batch1.html",release],["editor.html",editor]]) {
  fs.writeFileSync(path.join(out,name), html, "utf8");
  console.log("BUNDLED_OK",name,Buffer.byteLength(html,"utf8"));
}
