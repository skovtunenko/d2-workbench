import assert from "node:assert/strict";
import {mkdtempSync, readdirSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {pathToFileURL} from "node:url";
import {open, skip} from "./chrome-page.mjs";
import {fileOf, own} from "./skill-path.mjs";

const LANGS = readdirSync(fileOf("vendor/highlightjs/es/languages/")).map((file) => file.replace(".min.js", ""));
const PARTS = {overtype: "vendor/overtype/overtype.min.js", pane: "md-pane.mjs", core: "vendor/highlightjs/es/core.min.js", ...Object.fromEntries(LANGS.map((name) => [`lang-${name}`, `vendor/highlightjs/es/languages/${name}.min.js`]))};
const STUDIO_RULES_THAT_MUST_NOT_MOVE_THE_COPY = "h1, h2 { font-size: 30px; letter-spacing: -.02em; text-wrap: balance; margin: 20px 0; } code { padding: 2px 6px; font-size: 12px; } pre { padding: 16px; border: 1px solid; } li { margin: 6px 0; padding-left: 8px; }";
const PAGE = `<!DOCTYPE html><meta charset="utf-8"><style>:root { --bg: #fff; --ink: #0a0f25; --soft: #676c7e; --line: #cfd2dd; --accent: #0d32b2; --code-text: #55561b; --mono: Menlo, monospace; }
* { box-sizing: border-box; } #box { width: 520px; height: 300px; } ${STUDIO_RULES_THAT_MUST_NOT_MOVE_THE_COPY}</style>
<div id="box"></div>
${Object.entries(PARTS).map(([id, file]) => `<script type="text/plain" id="${id}">${own(file)}</script>`).join("\n")}
<script type="module">
const out = {errors: []}, load = (id) => import(URL.createObjectURL(new Blob([document.getElementById(id).textContent], {type: "text/javascript"})));
addEventListener("error", (event) => out.errors.push(event.message));
try {
  const [, {mdPane}, {default: hljs}] = await Promise.all(["overtype", "pane", "core"].map(load));
  for (const name of ${JSON.stringify(LANGS)}) hljs.registerLanguage(name, (await load("lang-" + name)).default);
  const calls = [], box = document.getElementById("box"), pane = mdPane(box, "# Start", {OverType: globalThis.OverType, hljs, change: (text) => calls.push(text)}), area = pane.textarea, layer = box.querySelector(".overtype-preview");
  out.start = [pane.value(), layer.querySelector("h1").textContent, box.querySelectorAll(".overtype-toolbar, .overtype-link-tooltip").length, calls.length];
  pane.focus();
  document.execCommand("selectAll");
  document.execCommand("insertText", false, "## Two **bold** and \`code\`");
  out.typed = [layer.querySelector("h2").textContent, layer.querySelector("strong").textContent, layer.querySelector("code").textContent, calls.length];
  const fence = "\`\`\`go\\nfunc main() { return \\"x\\" }\\n\\n\`\`\`\\nafter\\n\`\`\`js\\nconst a = 1\\n\`\`\`\\n\`\`\`d2\\na -> b\\n\`\`\`";
  pane.set(fence);
  out.fence = [[...layer.querySelectorAll(".hljs-keyword")].map((it) => it.textContent), layer.querySelector(".hljs-string").textContent, getComputedStyle(layer.querySelector(".hljs-string")).color, layer.textContent.includes("a -> b")];
  const odd = "a\\u00a0b\\tc\\n\\n\\t- x \\u00a0\\n  trailing  \\n";
  pane.set(odd);
  out.round = [pane.value() === odd, area.value === odd, calls.length];
  const eventOfTypeInInStudio = new Event("input"), bubblingEvent = new Event("input", {bubbles: true});
  area.value = "**one**"; area.dispatchEvent(eventOfTypeInInStudio);
  out.outside = [layer.querySelector("strong").textContent];
  area.value = "**two**"; area.dispatchEvent(bubblingEvent);
  out.outside.push(layer.querySelector("strong").textContent, calls.length, calls.at(-1));
  pane.set("- one");
  area.setSelectionRange(0, 5);
  out.keys = [["Enter"], ["Tab"], ["Tab", {shiftKey: true}], ...["b", "i", "k", "e", "[", "]"].map((key) => [key, {metaKey: true}]), ["8", {metaKey: true, shiftKey: true, code: "Digit8"}], ["1", {metaKey: true, altKey: true, code: "Digit1"}]]
    .filter(([key, more]) => !area.dispatchEvent(new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true, ...more}))).map(([key]) => key);
  await passes(50);
  out.keptText = pane.value();
  const long = "# " + "A heading that is long enough to wrap on this page ".repeat(2) + "\\n\\n" + "Words **with** marks and \`code\` in a [link](https://example.com/a/long/address) and more. ".repeat(6) + "\\n\\n1. one\\n   - two\\n> quote\\n\\n\`\`\`go\\nfunc main() {\\n\\treturn " + "x + ".repeat(40) + "\\n}\\n\\n\`\`\`\\n| a | b |\\n---\\n\\tA tab ~~here~~ *there*\\n\\nLATE";
  const pxFromMirrorToLayerAtLateCharacter = (text) => {
    pane.set(text);
    const css = getComputedStyle(area), mirrorWithMetricsOfTextField = document.createElement("div"), at = text.lastIndexOf("LATE"), range = document.createRange(), walk = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
    mirrorWithMetricsOfTextField.style.cssText = "position:absolute;visibility:hidden;margin:0;white-space:pre-wrap;overflow-wrap:break-word;font-family:" + css.fontFamily + ";font-size:" + css.fontSize + ";line-height:" + css.lineHeight + ";tab-size:" + css.tabSize + ";font-kerning:none;font-variant-ligatures:none;padding:" + css.padding + ";width:" + area.clientWidth + "px";
    mirrorWithMetricsOfTextField.textContent = text;
    document.body.append(mirrorWithMetricsOfTextField);
    range.setStart(mirrorWithMetricsOfTextField.firstChild, at); range.setEnd(mirrorWithMetricsOfTextField.firstChild, at + 4);
    const base = mirrorWithMetricsOfTextField.getBoundingClientRect(), one = range.getBoundingClientRect(), high = Math.max(mirrorWithMetricsOfTextField.scrollHeight, area.clientHeight);
    mirrorWithMetricsOfTextField.remove();
    let node; while (walk.nextNode()) if (walk.currentNode.data.includes("LATE")) node = walk.currentNode;
    range.setStart(node, node.data.indexOf("LATE")); range.setEnd(node, node.data.indexOf("LATE") + 4);
    layer.scrollTop = 0;
    const two = range.getBoundingClientRect(), from = layer.getBoundingClientRect();
    return [one.left - base.left - (two.left - from.left + layer.scrollLeft), one.top - base.top - (two.top - from.top + layer.scrollTop), area.scrollHeight - layer.scrollHeight, high - area.scrollHeight];
  };
  out.place = pxFromMirrorToLayerAtLateCharacter(long);
  out.empty = pxFromMirrorToLayerAtLateCharacter("\`\`\`go\\nx\\n\\n\\n\`\`\`\\n\\n\\nLATE");
  pane.set(long);
  area.scrollTop = 40;
  await passes(100);
  out.scroll = [area.scrollTop, layer.scrollTop];
  const many = "Words **with** marks and a [link](https://example.com) here.\\n".repeat(300), times = [];
  pane.set(many);
  void layer.offsetHeight;
  for (let n = 0; n < 11; n++) {
    await new Promise(requestAnimationFrame);
    const from = performance.now();
    pane.set(many + n);
    void layer.offsetHeight;
    times.push(performance.now() - from);
  }
  out.ms = times.sort((a, b) => a - b)[5];
  pane.destroy();
  out.gone = [box.childNodes.length, area.isConnected];
} catch (error) { out.errors.push(String(error.stack ?? error)); }
globalThis.out = out;
</script>`;

test("the Markdown text field paints what is typed and leaves every key to the studio", {timeout: 60_000, skip}, async () => {
  const dir = mkdtempSync(join(tmpdir(), "d2-md-test-")), file = join(dir, "page.html");
  let page;
  try {
    writeFileSync(file, PAGE);
    page = await open(pathToFileURL(file).href, dir, "globalThis.out", "1000,600");
    const out = await page.run("out");
    assert.deepEqual(out.errors, []);
    assert.deepEqual(out.start, ["# Start", "# Start", 0, 0], "no toolbar, no box at a link, and no call for the first text");
    assert.deepEqual(out.typed, ["## Two **bold** and `code`", "**bold**", "`code`", 1], "typing shows styled Markdown and calls change once");
    assert.deepEqual(out.fence, [["func", "return", "const"], '"x"', "rgb(85, 86, 27)", true], "a fence has the colors of hljs, and an unknown language stays plain text");
    assert.deepEqual(out.round, [true, true, 1], "U+00A0 and tabs come back, and set calls no change");
    assert.deepEqual(out.outside, ["**one**", "**two**", 3, "**two**"]);
    assert.deepEqual([out.keys, out.keptText], [[], "- one"], "OverType takes no key: each is free for the studio");
    for (const [name, shifts] of Object.entries({place: out.place, empty: out.empty})) assert.ok(shifts.every((px) => Math.abs(px) <= 1), `${name}: ${shifts} px apart`);
    assert.deepEqual(out.scroll, [40, 40]);
    assert.deepEqual(out.gone, [0, false]);
    const limitAbove32To63MsOfActionsRunners = 75, budget = process.env.GITHUB_ACTIONS === "true" ? limitAbove32To63MsOfActionsRunners : 50;
    const report = `300 lines painted in ${out.ms.toFixed(1)} ms (limit ${budget} ms)`;
    assert.ok(out.ms < budget, report);
    console.log(report);
  } finally {
    await page?.close();
    rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  }
});

test("a part of the page never ends its script element", () => {
  for (const file of [...Object.values(PARTS), "vim-adapter.mjs", "vendor/codemirror-vim-core/vim.js"]) assert.doesNotMatch(own(file), /<\/script|<!--[\s\S]*<script/i, file);
});
