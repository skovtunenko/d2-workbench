// The D2 text editor: its text logic in Node, then the pane in headless Chrome, with real key events through the DevTools protocol.
// Run from the repository root, outside a sandbox that stops Chrome:
//   node --test build/**/d2-workbench/tests/d2-pane.test.mjs
// PANE_SHOT=<file.png> also keeps a picture of the pane with a real D2 text.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {pathToFileURL} from "node:url";
import {chrome, own, skip} from "./chrome-page.mjs";
import {skillUrl} from "./skill-path.mjs";
const {firstChange, hints, pairAt, sameWords, statementIcons, tokenize} = await import(skillUrl("assets/d2-pane.mjs"));

// a token of more than one line gives one entry for each line, as the CodeMirror mode gave them
const tokensByLine = (text) => tokenize(text).flatMap(({kind, from, to}) => text.slice(from, to).split("\n").filter(Boolean).map((part) => `${kind} ${part}`));

test("names, arrows, labels, and words of the language", () => {
  assert.deepEqual(tokensByLine("api-v2 -> db: hi -> there {style.stroke-width: 4} # note"), ["propertyName api-v2", "operator ->", "propertyName db", "punctuation :", "text hi -> there", "bracket {", "keyword style", "punctuation .", "keyword stroke-width", "punctuation :", "atom 4", "bracket }", "comment # note"]);
  assert.deepEqual(tokensByLine("...@kit; a <-> b -- c"), ["variableName.special ...@kit", "bracket ;", "propertyName a", "operator <->", "propertyName b", "operator --", "propertyName c"]);
  assert.deepEqual(tokensByLine("a.fill: #ff0000 # red\nb: x # c").slice(3), ["punctuation :", "atom #ff0000", "comment # red", "propertyName b", "punctuation :", "text x", "comment # c"], "a hex color after the colon is a value");
});
test("the text of a label is one piece, and the value of a reserved word is another kind", () => {
  assert.deepEqual(tokensByLine("db: Orders 2026 (main) {shape: stored-data; style.opacity: 0.4}\n(a -> b)[0]: ${x} left"), ["propertyName db", "punctuation :", "text Orders 2026 (main)", "bracket {", "keyword shape", "punctuation :", "value stored-data", "bracket ;", "keyword style", "punctuation .", "keyword opacity", "punctuation :", "atom 0.4", "bracket }",
    "bracket (", "propertyName a", "operator ->", "propertyName b", "bracket )", "bracket [", "propertyName 0", "bracket ]", "punctuation :", "variableName.special ${x}", "text left"]);
});
test("each reserved word of the language has the color of a keyword", () => {
  const words = /### Reserved words\n([^.]+)\./.exec(own("../references/d2-language.md"))[1].split(", ");
  assert.ok(words.length > 40);
  assert.deepEqual(words.filter((word) => tokensByLine(`a.${word}: x`)[2] !== `keyword ${word}`), []);
});
test("a block string ends only at its own mark", () => {
  assert.deepEqual(tokensByLine("a: |||md\n  | x | -> y\n||| {shape: text}").slice(2), ["string |||md", "string   | x | -> y", "string |||", "bracket {", "keyword shape", "punctuation :", "value text", "bracket }"]);
  assert.deepEqual(tokensByLine("a: |`ts\n x || y\n`|\nb").slice(2), ["string |`ts", "string  x || y", "string `|", "propertyName b"]);
  const blocks = (text) => tokenize(text).filter((it) => it.inside).map(({lang, from, to, inside}) => [lang, text.slice(from, to), text.slice(inside.from, inside.to)]);
  assert.deepEqual(blocks("a: |md\n  # hi\n| {x}\nb: |go f() |\nc: |`ts\n a || b\n`|\nd: |||py\n | x\n|||"), [["md", "|md\n  # hi\n|", "\n  # hi\n"], ["go", "|go f() |", " f() "], ["ts", "|`ts\n a || b\n`|", "\n a || b\n"], ["py", "|||py\n | x\n|||", "\n | x\n"]]);
  assert.deepEqual(blocks("a: |md\n open"), [["md", "|md\n open", "\n open"]], "a block that nobody closed yet runs to the end");
  assert.deepEqual(blocks("a: |!@md x @!| y !@|\nb: ||`js z `|| |`|"), [["md", "|!@md x @!| y !@|", " x @!| y "], ["js", "||`js z `|| |`|", " z `|| "]], "the signs of the closing mark stand in the order of the opening one, as in D2 0.12");
});
test("quotes and block comments", () => {
  assert.deepEqual(tokensByLine('"a: b" -> c\n"""\nx -> y\n"""\nd'), ['string "a: b"', "operator ->", "propertyName c", 'comment """', "comment x -> y", 'comment """', "propertyName d"]);
});
test("the icon of a line says what the statement draws or sets", () => {
  const icons = (text) => statementIcons(text, tokenize(text)).map(({from, icon}) => `${text.slice(from).match(/^[^\s:;{]+/)[0]} ${icon}`);
  assert.deepEqual(icons("a; b: B\nc: {\n  d\n  e -> d\n}\nc.d -> a: x {style.animated: true}\nf.style.fill: red\nf.shape: circle\n# note\ndirection: right"), ["a block", "b block", "c group", "d block", "e arrow", "c.d arrow"]);
  assert.deepEqual(icons("a: {shape: cylinder}\nb: {\n  shape: person\n}\nc: |md\n  x -> y\n|\nd: |go f() |\ne: {shape: sql_table; id: int}\nf: {shape: Hexagon}\ng: {shape: step}"), ["a database", "b user", "c type", "d md-code", "e md-table", "id block", "f hexagon", "g block"]);
  assert.deepEqual(icons("classes: {store: {shape: cylinder}; x.shape: circle}\na.class: store\nb: {class: store}\nvars: {d2-config: {theme: 1}}\n*.style.fill: red\n(a -> b)[0].style.opacity: 0.4"), ["classes theme", "b database", "vars adjust"], "what classes and vars hold draws nothing, and neither does the style of a line");
  assert.deepEqual(icons("a\nlayers: {\n  one: {\n    b -> c\n  }\n}"), ["a block", "layers layers", "one layers", "b arrow"]);
  assert.deepEqual(icons("a: {\n  b: {shape: cloud\n} } }\nc -> "), ["a group", "b cloud", "c arrow"], "a text with errors has its icons");
});
test("a bracket at the cursor and its pair", () => {
  const pair = (marked) => { const at = marked.indexOf("¦"), text = marked.replace("¦", ""); return pairAt(text, tokenize(text), at).map((it) => it.from); };
  assert.deepEqual(["a: ¦{b: {c}}", "a: {¦b: {c}}", "a: {b: {c}¦}", "a: {b: {c}}¦", "a: {b¦: {c}}"].map(pair), [[3, 10], [3, 10], [7, 9], [3, 10], []]);
  assert.deepEqual(["a: ¦{", "a }¦", 'a: "{¦}"', "(a -> b)¦[0]"].map(pair), [[], [], [], [0, 7]], "a bracket without a pair or inside a string has none");
});
test("the first change, the same words, and what fits at the cursor", () => {
  const change = (old, next) => { const at = firstChange(old, next); return `${next.slice(0, at)}¦${next.slice(at)}`; };
  assert.equal(change("a\nb\nc\nd\n", "a\nbX\nc\ndY\n"), "a\nbX¦\nc\ndY\n");
  assert.equal(change("a\nb\nc\n", "a\nnew\nb\nc\nend\n"), "a\nnew\n¦b\nc\nend\n");
  assert.equal(change("a\nb\nc\nd", "a\nc\nD"), "a\n¦c\nD");
  assert.equal(change("a", "a\nb\n"), "a\nb\n¦");
  const same = (text, word) => sameWords(text, text.indexOf(word), text.indexOf(word) + word.length).map((it) => it.from);
  assert.deepEqual(same("b\ndb\nb -> db\nlabel: b->c; a--b; a-b; b-a", "b"), [5, 20, 29]);
  assert.deepEqual(same("label b", "abe"), [], "a part of a word is not a word");
  const fits = (marked) => { const at = marked.indexOf("¦"), text = marked.replace("¦", ""), hint = hints(text, tokenize(text), at); return hint && [hint.list.slice(0, 4).join(" "), hint.sure]; };
  assert.deepEqual(fits("a.shape: cy¦"), ["cylinder", true]);
  assert.deepEqual(fits("a -> b: {target-arrowhead.shape: cf-m¦}"), ["cf-many cf-many-required", true]);
  assert.deepEqual(fits("a -> b: {source-arrowhead: {shape: tr¦}}"), ["triangle", true]);
  assert.deepEqual(fits("a.style.stroke-d¦"), ["stroke-dash", true]);
  assert.deepEqual(fits("a: {\n  style: {\n    mul¦\n  }\n}"), ["multiple", true]);
  assert.deepEqual(fits("a.style.animated: ¦"), ["true false", false]);
  assert.deepEqual(fits("near-me; a.near: top-c¦"), ["top-center", true]);
  assert.deepEqual(fits("server; service; a -> ser¦"), ["server service", false]);
  assert.deepEqual(fits("sh¦\nshop"), ["shop shape", false]);
  assert.deepEqual(fits("s¦\nshop"), null, "one letter where a new name can stand is no question yet");
  assert.deepEqual([fits("a: |md\n sh¦\n|"), fits("# sh¦"), fits("a: some sh¦")], [null, null, null]);
});

const vendor = (file) => own(`vendor/highlightjs/es/${file}`), LANGS = ["go", "python", "javascript", "typescript", "sql", "bash", "json", "yaml", "java", "rust", "c", "markdown"];
const part = (id, text) => `<script type="text/plain" id="${id}">${text}</script>`;
const PAGE = `<!doctype html><meta charset="utf-8"><style>
:root { --bg: #fff; --ink: #0a0f25; --soft: #676c7e; --line: #cfd2dd; --accent: #0d32b2; --bad: #b3261e; --warn: #a85a00; --code-name: #115bcd; --code-key: #117555; --code-value: #7f4995; --code-text: #55561b; --code-number: #903a03; }
* { box-sizing: border-box; } body { margin: 0; font: 13px/1.45 sans-serif; color: var(--ink); } button, select, textarea, input { font: inherit; color: inherit; } :focus-visible { outline: 2px solid red; }
#host { width: 420px; height: 620px; } [hidden] { display: none !important; }</style><div id="host"></div><button id="after">after</button>
${part("pane", own("d2-pane.mjs"))}${part("core", vendor("core.min.js"))}${LANGS.map((it) => part(`lang-${it}`, vendor(`languages/${it}.min.js`))).join("")}
<script type="module">
const load = (id) => import(URL.createObjectURL(new Blob([document.getElementById(id).textContent], {type: "text/javascript"})));
const {d2Editor, tokenize} = await load("pane");
const {default: hljs} = await load("core");
for (const it of ${JSON.stringify(LANGS)}) hljs.registerLanguage(it, (await load("lang-" + it)).default);
const host = document.getElementById("host");
/** A new pane; ¦ is the cursor, «…» the selection. */
globalThis.open = (marked, size = "", more = {}) => {
  globalThis.pane.destroy?.(); // before the first pane the name is the script element's
  host.replaceChildren(); host.hidden = false; host.style.cssText = size;
  globalThis.log = [];
  globalThis.pane = d2Editor(host, "", (text) => log.push(text), {hljs, undo: () => log.push("undo"), redo: () => log.push("redo"), ...more});
  pane.area.focus(); put(marked); log.length = 0;
};
globalThis.put = (marked) => {
  const a = marked.search(/[¦«]/), bare = marked.replace(/[¦«]/, ""), b = bare.indexOf("»"), text = b < 0 ? bare : bare.replace("»", "");
  pane.replace(text); if (a >= 0) pane.area.setSelectionRange(a, b < 0 ? a : b); document.dispatchEvent(new Event("selectionchange"));
};
globalThis.shown = () => { const {value, selectionStart: a, selectionEnd: b} = pane.area; return a === b ? value.slice(0, a) + "¦" + value.slice(a) : value.slice(0, a) + "«" + value.slice(a, b) + "»" + value.slice(b); };
globalThis.drawnText = () => [...pane.body.children].map((it) => it.textContent).join("\\n");
globalThis.same = () => drawnText() === pane.area.value;
globalThis.marked = (cls) => [...pane.body.querySelectorAll("." + cls)].map((it) => it.textContent);
globalThis.colored = (line) => [...pane.body.children[line].querySelectorAll("span")].map((it) => it.className + " " + it.textContent);
globalThis.said = () => host.querySelector(".d2e-say").innerText;
globalThis.listed = () => [...host.querySelectorAll(".d2e-list:not([hidden]) li")].map((it) => (it.ariaSelected === "true" ? ">" : "") + it.textContent);
/** How far apart the layer and the textarea have a character, across: the browser's own hit test finds its middle to a tenth of a px. */
globalThis.apart = (offset) => {
  let left = offset, row;
  for (row of pane.body.children) { if (left < row.textContent.length) break; left -= row.textContent.length + 1; }
  const texts = document.createTreeWalker(row, NodeFilter.SHOW_TEXT), range = document.createRange();
  let node = texts.nextNode(); while (left >= node.length) { left -= node.length; node = texts.nextNode(); }
  range.setStart(node, left); range.setEnd(node, left + 1);
  const box = range.getBoundingClientRect(), y = box.top + box.height / 2, hit = (x, y) => document.caretPositionFromPoint(x, y);
  if (hit(box.left + 1, y)?.offsetNode !== pane.area) return "the textarea is not under the point";
  let x = box.left - 3; while (x < box.right + 3 && hit(x, y).offset <= offset) x += .1; // from its middle on, the cursor goes after the character
  return Math.abs(x - (box.left + box.width / 2));
};
/** The pixels that differ strongly between two pictures, and the dark pixels of the first. */
globalThis.unlike = async (...pictures) => {
  const [a, b] = await Promise.all(pictures.map(async (data) => { const image = await createImageBitmap(await (await fetch("data:image/png;base64," + data)).blob()), pen = new OffscreenCanvas(image.width, image.height).getContext("2d"); pen.drawImage(image, 0, 0); return pen.getImageData(0, 0, image.width, image.height).data; }));
  let bad = 0, ink = 0; for (let i = 0; i < a.length; i += 4) { if (Math.abs(a[i] - b[i]) > 128) bad++; if (a[i] < 128) ink++; }
  return [bad, ink];
};
document.head.append(Object.assign(document.createElement("style"), {textContent: ".plain .d2e-line * { color: var(--ink); font-style: normal; text-decoration: none; -webkit-text-stroke: 0; } .plain .d2e-line::before { visibility: hidden; } .plain .d2e-line { background: none !important; } .plain textarea { caret-color: transparent !important; } .plain.field .d2e-layer { visibility: hidden; } .plain.field textarea { color: var(--ink) !important; }"}));
globalThis.ready = true;
</script>`;

const LONG = "users: 1000 запросов приходят одновременно и читают один и тот же ключ {style.multiple: true}\n\tcache -> db: ключ истёк, идут все <1000> & ещё немного \"слов в кавычках\" для переноса строки # и примечание note\n";
const [, , DEMO] = readFileSync(new URL("cache-stampede.md", import.meta.url), "utf8").split("```d2\n").map((it) => it.split("```")[0]).slice(1);

test("the pane in headless Chrome", {skip}, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "d2-pane-test-")), page = join(dir, "pane.html"), profile = join(dir, "profile");
  writeFileSync(page, PAGE);
  const browser = spawn(chrome, ["--headless=new", "--disable-gpu", "--disable-extensions", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--window-size=900,800", pathToFileURL(page).href], {stdio: "ignore"}), gone = new Promise((done) => browser.once("exit", done).once("error", done));
  let socket;
  try {
    const file = join(profile, "DevToolsActivePort"), wait = (ms) => new Promise((done) => setTimeout(done, ms));
    for (let i = 0; i < 200 && !existsSync(file) && browser.exitCode === null; i++) await wait(50);
    assert.ok(existsSync(file), "Chrome is on this machine and did not start");
    const port = readFileSync(file, "utf8").split("\n")[0];
    let target;
    for (let i = 0; i < 100 && !target; i++) { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((it) => it.type === "page"); if (!target) await wait(50); }
    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((done, fail) => { socket.onopen = done; socket.onerror = fail; });
    const waiting = new Map(), errors = [];
    let count = 0;
    socket.onmessage = ({data}) => { const it = JSON.parse(data); if (it.method === "Runtime.exceptionThrown") errors.push(it.params.exceptionDetails.exception?.description ?? it.params.exceptionDetails.text); if (it.id) { waiting.get(it.id)(it); waiting.delete(it.id); } };
    const send = (method, params = {}) => new Promise((done, fail) => { const id = ++count; waiting.set(id, ({result, error}) => (error ? fail(new Error(`${method}: ${error.message}`)) : done(result))); socket.send(JSON.stringify({id, method, params})); });
    const run = async (expression) => { const {result, exceptionDetails: bad} = await send("Runtime.evaluate", {expression, awaitPromise: true, returnByValue: true}); if (bad) throw new Error(bad.exception?.description ?? bad.text); return result.value; };
    const CODES = {Enter: 13, Tab: 9, Escape: 27, Backspace: 8, F8: 119, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37}, TEXTS = {Enter: "\r"}, MODS = {alt: 1, ctrl: 2, meta: 4, shift: 8}, mod = process.platform === "darwin" ? "meta" : "ctrl";
    const press = async (name) => {
      const names = name.length > 1 ? name.split("+") : [name], key = names.pop(), modifiers = names.reduce((sum, it) => sum | MODS[it === "mod" ? mod : it], 0), text = modifiers & 7 ? undefined : TEXTS[key] ?? (key.length === 1 ? key : undefined);
      const event = {key, modifiers, windowsVirtualKeyCode: CODES[key] ?? (/^[a-z ]$/i.test(key) ? key.toUpperCase().charCodeAt(0) : 0), code: /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : key};
      await send("Input.dispatchKeyEvent", {...event, type: text ? "keyDown" : "rawKeyDown", text, commands: key === "Backspace" ? ["deleteBackward"] : []});
      await send("Input.dispatchKeyEvent", {...event, type: "keyUp"});
    };
    const keys = async (marked, ...names) => { await run(`open(${JSON.stringify(marked)})`); for (const name of names) await press(name); assert.equal(await run("same()"), true, `the layer has the text after ${names.join(" ")}`); return run("shown()"); };
    await send("Runtime.enable");
    await send("Emulation.setDeviceMetricsOverride", {width: 1000, height: 1000, deviceScaleFactor: 1, mobile: false});
    for (let i = 0; i < 200 && !(await run("globalThis.ready")); i++) await wait(50);
    assert.deepEqual(errors, []);

    await t.test("the five methods", async () => {
      assert.deepEqual(await run(`open("a -> b¦"); pane.append("c"); [shown(), log, same()]`), ["a -> b¦\nc\n", ["a -> b\nc\n"], true], "a line of its own, the cursor stays, change runs");
      assert.deepEqual(await run(`log.length = 0; pane.append("d"); [shown(), log.length]`), ["a -> b¦\nc\nd\n", 1]);
      assert.deepEqual(await run(`log.length = 0; pane.replace("a -> bee\\nc\\nd2\\n"); [shown(), log]`), ["a -> bee¦\nc\nd2\n", ["a -> bee\nc\nd2\n"]]);
      assert.deepEqual(await run(`log.length = 0; pane.replace(pane.area.value); pane.undo(); pane.redo(); log`), ["undo", "redo"]);
      assert.deepEqual(await run(`document.getElementById("after").focus(); pane.select([2, 0], [2, 2]); [shown(), document.activeElement === pane.area, pane.cursorLine(), pane.body.querySelector(".on").textContent]`), ["a -> bee\nc\n«d2»\n", true, 2, "d2"]);
    });
    await t.test("problems: the underline, the sign, the words by keyboard and by mouse", async () => {
      await run(`open("orders\\n¦ordres -> orders\\n\\nend"); pane.problems([{from: [1, 0], to: [1, 6], message: "ordres is new", severity: "warning"}, {from: [3, 1], to: [3, 1], message: "bad end"}, {message: "no place"}])`);
      assert.deepEqual(await run(`[marked("d2e-warning"), marked("d2e-error"), said(), pane.area.getAttribute("aria-invalid"), [...pane.body.children].map((it) => it.className)]`), [["ordres"], ["n"], "Warning, line 2: ordres is new", "true", ["d2e-line", "d2e-line on warning", "d2e-line", "d2e-line error"]]);
      const box = await run(`(({left, top, height}) => ({x: left + 90, y: top + height / 2}))(pane.lineBox(3))`);
      await send("Input.dispatchMouseEvent", {type: "mouseMoved", ...box});
      assert.equal(await run("said()"), "Error, line 4: bad end");
      await send("Input.dispatchMouseEvent", {type: "mouseMoved", x: 700, y: 300});
      assert.equal(await run("said()"), "Warning, line 2: ordres is new");
      await run(`pane.area.setSelectionRange(0, 0)`);
      for (const name of ["x", "Enter"]) await press(name);
      assert.deepEqual(await run(`[marked("d2e-warning"), said(), [...pane.body.children].map((it) => it.className)]`), [["ordres"], "", ["d2e-line", "d2e-line on", "d2e-line warning", "d2e-line", "d2e-line error"]], "a mark goes with its text");
      assert.deepEqual(await run(`pane.problems([]); [marked("d2e-warning"), pane.area.getAttribute("aria-invalid")]`), [[], "false"]);
    });
    await t.test("the strip at the right edge: marks of the problems and the part in view", async () => {
      const mouse = async (type, {x, y}) => send("Input.dispatchMouseEvent", {type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1});
      const place = (what) => run(`(({left, top, width, height}) => ({x: left + width / 2, y: top + height / 2, height}))(host.querySelector("${what}").getBoundingClientRect())`);
      const inStrip = async (share) => { const {x, y, height} = await place(".d2e-ruler"); return {x, y: y + (share - .5) * height}; };
      const frame = () => run("new Promise((done) => requestAnimationFrame(() => setTimeout(done)))");
      await run(`open(Array.from({length: 200}, (_, n) => "a" + n).join("\\n") + "¦"); pane.problems([{from: [150, 0], to: [150, 4], message: "second"}, {from: [50, 0], to: [50, 3], message: "first", severity: "warning"}])`);
      assert.deepEqual(await run(`[...host.querySelectorAll(".d2e-ruler i")].map((it) => [it.className, it.title, Math.round(parseFloat(it.style.top))])`), [["error", "second", 75], ["warning", "first", 25]]);
      const mark = await place(".d2e-ruler i.warning"); await mouse("mousePressed", mark); await mouse("mouseReleased", mark);
      assert.deepEqual(await run(`[pane.cursorLine(), pane.area.selectionEnd - pane.area.selectionStart, document.activeElement === pane.area]`), [50, 3, true]);
      const middle = () => run("(pane.area.scrollTop + pane.area.clientHeight / 2) / pane.area.scrollHeight");
      await mouse("mousePressed", await inStrip(.4)); assert.ok(Math.abs(await middle() - .4) < .02);
      await mouse("mouseMoved", await inStrip(.6)); assert.ok(Math.abs(await middle() - .6) < .02);
      await mouse("mouseReleased", await inStrip(.6)); await mouse("mouseMoved", await inStrip(.2)); assert.ok(Math.abs(await middle() - .6) < .02, "after the release the text stays");
      await frame();
      assert.ok(Math.abs((await run(`(({top, height}) => (parseFloat(top) + parseFloat(height) / 2) / 100)(host.querySelector(".d2e-ruler b").style)`)) - .6) < .02);
      assert.equal(await run(`open("a -> b"); host.querySelector(".d2e-ruler b").hidden`), true, "a text that fits has no part in view");
    });
    await t.test("F8 goes to the next problem and round", async () => {
      await run(`open("¦a\\nb\\nc\\nd"); pane.problems([{from: [3, 0], to: [3, 1], message: "z"}, {from: [1, 0], to: [1, 1], message: "y", severity: "warning"}])`);
      const lines = []; for (const name of ["F8", "F8", "F8", "shift+F8", "shift+F8"]) { await press(name); lines.push(await run("pane.cursorLine()")); }
      assert.deepEqual(lines, [1, 3, 1, 3, 1]);
      await run("pane.problems([])"); await press("F8");
      assert.deepEqual(await run("[pane.cursorLine(), log.length]"), [1, 0], "without problems the cursor stays");
    });
    await t.test("the icons stand beside the numbers and are no part of the text", async () => {
      const icons = `[...pane.body.children].map((row) => row.querySelector(".d2e-icon")?.dataset.icon ?? "")`;
      await run(`open("a -> b\\n\\nc: {shape: circle}¦", "", {icon: (name) => '<svg data-name="' + name + '"></svg>'})`);
      assert.deepEqual(await run(`[${icons}, same(), apart(1) < 1, apart(12) < 1]`), [["arrow", "", "circle"], true, true, true]);
      await run(`pane.replace("a\\n\\nc: {shape: cloud}")`);
      assert.deepEqual(await run(icons), ["block", "", "cloud"], "a new shape changes the icon");
    });
    await t.test("the keys", async () => {
      assert.equal(await keys("a: x¦", "Tab"), "  a: x¦");
      assert.equal(await keys("«a\n\nb\n»c", "Tab"), "«  a\n\n  b\n»c", "an empty line stays empty; a line that the selection only touches stays");
      assert.equal(await keys("  a\n«   b\n c»", "shift+Tab"), "  a\n« b\nc»");
      assert.equal(await keys("  a: {¦", "Enter"), "  a: {\n    ¦");
      assert.equal(await keys("  a¦b", "Enter"), "  a\n  ¦b");
      assert.equal(await keys("a: ¦", "{", "Enter", "b"), "a: {\n  b¦\n}");
      assert.equal(await keys("a: {\n  ¦", "}"), "a: {\n}¦");
      assert.equal(await keys("a: {\n  b: {\n    ¦", "}"), "a: {\n  b: {\n  }¦");
      assert.equal(await keys("a: ¦", '"', "x", '"', " "), 'a: "x" ¦', "a quote closes itself and is typed over");
      assert.equal(await keys("don¦", "'", "t"), "don't¦");
      assert.equal(await keys("¦", '"', '"', '"'), '"""¦');
      assert.equal(await keys("a: ¦b", "("), "a: (¦b");
      assert.equal(await keys("a: «b c»", '"'), 'a: "«b c»"');
      assert.equal(await keys("a¦", "[", "Backspace"), "a¦");
      assert.equal(await keys("a}¦} ", "ArrowLeft", "}"), "a}¦}} ", "only a sign that the pane wrote is typed over");
      assert.equal(await keys("«  a\n\n    b»", "mod+/"), "«  # a\n\n  #   b»");
      assert.equal(await keys("«  # a\n\n  #   b»", "mod+/"), "«  a\n\n    b»");
      assert.equal(await keys("a: #x¦", "mod+/"), "# a: #x¦");
      await keys("a¦", "mod+z", "mod+shift+z");
      assert.deepEqual(await run("log"), ["undo", "redo"]);
      await keys("a¦", "b", "c");
      assert.deepEqual(await run("log"), ["ab", "abc"]);
      await keys("a¦", "Escape", "Tab");
      assert.equal(await run("document.activeElement.id"), "after", "Escape, then Tab, leaves the text");
    });
    await t.test("an IME composes its text without the keys of the pane", async () => {
      await run(`open("a: ¦")`);
      await send("Input.imeSetComposition", {text: "に", selectionStart: 1, selectionEnd: 1});
      await send("Input.imeSetComposition", {text: "にほ", selectionStart: 2, selectionEnd: 2});
      assert.deepEqual(await run("[drawnText(), same()]"), ["a: にほ", true]);
      await send("Input.insertText", {text: "日本"});
      assert.deepEqual(await run("[shown(), same()]"), ["a: 日本¦", true]);
    });
    await t.test("the other places of the selected word", async () => {
      assert.deepEqual(await run(`open("b\\ndb\\nb -> db\\nlabel: b\\n¦"); pane.select([0, 0], [0, 1]); marked("d2e-match")`), ["b", "b"]);
      assert.deepEqual(await run(`pane.select([1, 0], [1, 1]); marked("d2e-match")`), []);
    });
    await t.test("a pair of brackets has the color of its depth, and an extra closing one breaks nothing", async () => {
      assert.deepEqual(await run(`open("a: { b: { c: { d: { } } } }\\n} ¦e: { }"); [colored(0), colored(1)].map((line) => line.filter((it) => /[{}]/.test(it)).join(" "))`),
        ["d2e-deep0 { d2e-deep1 { d2e-deep2 { d2e-deep0 { d2e-deep0 } d2e-deep2 } d2e-deep1 } d2e-deep0 }", "d2e-deep0 } d2e-deep0 { d2e-deep0 }"]);
    });
    await t.test("a change from outside, as Vim makes it", async () => {
      assert.deepEqual(await run(`open("a\\nb\\nc¦"); pane.area.value = "a\\nc: |go\\n  func f() {}\\n|\\n"; pane.area.setSelectionRange(2, 2); pane.area.dispatchEvent(new Event("input", {bubbles: true})); [same(), log.length, pane.cursorLine(), colored(2)[0], colored(1)]`),
        [true, 1, 1, "hljs-keyword func", ["d2e-name c", "d2e-soft :", "d2e-str |go"]]);
      assert.deepEqual(await run(`put("a: |nolang\\n  x\\u00a0y <b>&amp;\\n|"); [same(), colored(1)]`), [true, ["d2e-str   x\u00a0y <b>&amp;"]], "a language that nobody knows has one color");
    });
    await t.test("the layer has the text of the textarea after 200 random edits", async () => {
      const wrong = await run(`(() => {
        open(${JSON.stringify(DEMO)}); let seed = 7; const next = (n) => (seed = (seed * 48271) % 2147483647) % n, BITS = ["|", "|md\\n", "\\n", "\\n\\n\\n", "{", "}", '"', "#", "a -> b", "\\u00a0", "<b>&", "\\t", "", "", "", "😀", "|go\\nfunc f() { return \\"<a>\\" }\\n|", '"""\\n', "й"];
        for (let i = 0; i < 200; i++) {
          const {area} = pane, a = next(area.value.length + 1), b = Math.min(area.value.length, a + next(12)); area.setRangeText(BITS[next(BITS.length)], a, b, "end"); area.dispatchEvent(new Event("input", {bubbles: true}));
          if (i % 9 === 0) pane.problems([{from: [next(20), 0], to: [next(30), 5], message: "x"}]);
          // the lines drawn step by step are the lines that a new pane draws at once
          if (!same()) return [i, drawnText(), area.value];
          if (i % 20 === 0) { pane.problems([]); area.setSelectionRange(0, 0); document.dispatchEvent(new Event("selectionchange")); const plain = () => pane.body.innerHTML.replace(/ data-n="\\d+"/g, ""), now = plain(), text = area.value, kept = pane; open(text.replace(/[¦«»]/g, "")); pane.area.setSelectionRange(0, 0); document.dispatchEvent(new Event("selectionchange")); if (plain() !== now) return [i, "colors", now, plain()]; }
        }
      })()`);
      assert.equal(wrong, undefined);
    });
    await t.test("a late character stands at one place in both, at each zoom, with wrapped lines", async (t) => {
      let worst = 0;
      for (const zoom of [.8, .9, 1, 1.1, 1.25, 1.5]) for (const width of [320, 420]) {
        const places = await run(`(() => { document.documentElement.style.zoom = ${zoom}; open(${JSON.stringify(LONG.repeat(60))}, "width: ${width}px"); pane.area.scrollTop = 1e6; pane.lineBox(0);
          const all = pane.area.value, ends = [all.length - 3, all.lastIndexOf("ещё"), all.lastIndexOf("multiple"), all.lastIndexOf("cache") + 1]; return {heights: [pane.area.scrollHeight, pane.body.parentNode.scrollHeight], ends: ends.map(apart)}; })()`);
        assert.ok(Math.abs(places.heights[0] - places.heights[1]) <= 1, `zoom ${zoom}, width ${width}: heights ${places.heights}`);
        for (const it of places.ends) { assert.ok(it < 1, `zoom ${zoom}, width ${width}: ${it}`); worst = Math.max(worst, it); }
        const pictures = [];
        for (const look of ["plain", "plain field"]) { await run(`document.body.className = "${look}"; new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))`); pictures.push((await send("Page.captureScreenshot", {clip: {x: 45 * zoom, y: 0, width: (width - 50) * zoom, height: 600 * zoom, scale: 1}})).data); }
        const [bad, ink] = await run(`document.body.className = ""; unlike(...${JSON.stringify(pictures)})`);
        assert.ok(ink > 5000 && !bad, `zoom ${zoom}, width ${width}: ${bad} of ${ink} pixels differ`);
      }
      await run(`document.documentElement.style.zoom = ""`);
      t.diagnostic(`the greatest distance across: ${worst.toFixed(2)} px; no pixel of the two pictures differs strongly`);
    });
    await t.test("the places for the studio", async () => {
      const it = await run(`(() => { open(${JSON.stringify(LONG.repeat(40))}); const area = pane.area.getBoundingClientRect(), box = pane.lineBox(1), out = [pane.lineAt(box.top + 1), pane.lineAt(box.bottom + 1), pane.overflows, box.height > 40];
        pane.select([60, 0], [60, 5]); const mid = pane.lineBox(60); out.push(Math.abs(mid.top + 10 - (area.top + area.bottom) / 2) < 25, pane.lineBox(999)); host.hidden = true; out.push(pane.lineBox(1)); return out; })()`);
      assert.deepEqual(it, [1, 2, true, true, true, null, null]);
    });
    await t.test("suggestions", async () => {
      assert.equal(await keys("a.shape:¦", " ", "c", "y", "Enter"), "a.shape: cylinder¦");
      assert.equal(await keys("a.style.¦", "s", "t", "r", "ArrowDown", "Tab"), "a.style.stroke-dash¦");
      assert.equal(await keys("shop\n¦", "s", "h", "Enter"), "shop\nsh\n¦", "where a new name can stand, Enter ends the line");
      assert.equal(await keys("shop\n¦", "s", "h", "Tab"), "shop\nshop¦");
      assert.equal(await keys("a.shape: ¦", "c", "Escape", "Enter"), "a.shape: c\n¦");
      await keys("a.shape: ¦", "h");
      assert.deepEqual(await run(`[listed(), pane.suggesting, pane.area.getAttribute("aria-activedescendant") === host.querySelector("li").id]`), [[">hexagon"], true, true]);
      await run(`open(${JSON.stringify(LONG.repeat(20))} + "a.shape: ¦")`);
      await press("c");
      const [low, bottom] = await run(`[host.querySelector(".d2e-list").getBoundingClientRect().bottom, pane.area.getBoundingClientRect().bottom]`);
      assert.ok(low <= bottom, "at the end of the text the list stands over the word");
    });
    await t.test("one key draws one line again, and only the lines in view have a number", async () => {
      const drawn = (keys) => run(`(async () => { const seen = new Set(), eye = new MutationObserver((all) => all.forEach((it) => seen.add(it.target))); eye.observe(pane.body, {childList: true, subtree: true}); ${keys}; await 0; eye.disconnect(); seen.delete(pane.body); return seen.size; })()`);
      const numbers = () => run(`(async () => { await new Promise((done) => requestAnimationFrame(() => setTimeout(done))); const box = pane.area.getBoundingClientRect(), rows = [...pane.body.children], shown = rows.filter((it) => it.getBoundingClientRect().bottom > box.top + 1 && it.getBoundingClientRect().top < box.bottom - 1);
        return [shown.length > 9, shown.every((it) => getComputedStyle(it, "::before").content === '"' + (rows.indexOf(it) + 1) + '"'), rows.filter((it) => it.dataset.n).length < 200]; })()`);
      await run(`open(Array.from({length: 2000}, (_, n) => "a" + n + " -> b" + n + ": go").join("\\n") + "¦")`);
      assert.deepEqual(await numbers(), [true, true, true]);
      await run(`pane.area.setSelectionRange(5, 5); pane.area.scrollTop = 0`);
      assert.equal(await drawn(`document.execCommand("insertText", false, "x")`), 1, "a letter");
      assert.ok(await drawn(`document.execCommand("insertText", false, "\\n")`) <= 2, "a line break");
      assert.deepEqual(await numbers(), [true, true, true], "after a new line at the top");
      await run(`pane.area.scrollTop = 9000`);
      assert.deepEqual(await numbers(), [true, true, true], "after a scroll");
    });
    await t.test("replace keeps the place of the scroll", async () => {
      assert.deepEqual(await run(`(async () => { open("¦" + ${JSON.stringify(LONG.repeat(60))}); document.getElementById("after").focus(); pane.area.scrollTop = 900; await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
        pane.replace(pane.area.value + "end"); return [pane.area.scrollTop, pane.body.parentNode.scrollTop]; })()`), [900, 900]);
    });
    await t.test("a closed list leaves no name of an option on the textarea", async () => {
      for (const key of ["Escape", "Tab", "ctrl+["]) { await keys("a.shape: ¦", "h"); assert.ok(await run(`pane.area.hasAttribute("aria-activedescendant")`)); await press(key); assert.deepEqual(await run(`new Promise((done) => setTimeout(() => done([pane.suggesting, pane.area.hasAttribute("aria-activedescendant")]), 20))`), [false, false], key); }
    });
    await t.test("U+0000 does not come in", async () => {
      assert.deepEqual(await run(`open(""); pane.replace("a\\0b -> c"); pane.select([0, 5], [0, 7]); [shown(), log, same()]`), ["ab ->« c»", ["ab -> c"], true]);
      assert.deepEqual(await run(`log.length = 0; pane.area.setRangeText("x\\0y", 0, 0, "end"); pane.area.dispatchEvent(new Event("input", {bubbles: true})); pane.append("\\0d"); [shown(), log, same()]`), ["xy¦ab -> c\nd\n", ["xyab -> c", "xyab -> c\nd\n"], true]);
    });
    await t.test("destroy ends every listener and observer", async () => {
      const count = async (what) => { const {result} = await send("Runtime.evaluate", {expression: what}); return (await send("DOMDebugger.getEventListeners", {objectId: result.objectId})).listeners.length; };
      await run(`open("a -> b"); globalThis.gone = [pane.area, host.firstChild, host.querySelector("ul")]; pane.destroy(); log.length = 0`);
      assert.deepEqual([await count("gone[0]"), await count("gone[1]"), await count("gone[2]"), await run("host.children.length")], [0, 0, 0, 0]);
      const left = await count("document");
      await run(`for (let n = 0; n < 5; n++) { open("a"); pane.destroy(); }`);
      assert.equal(await count("document"), left, "the document keeps none");
      const numberWrittenAgain = await run(`(async () => { const row = gone[1].querySelector(".d2e-line"); delete row.dataset.n; host.append(gone[1]); await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done)))); return row.dataset.n ?? null; })()`);
      assert.equal(numberWrittenAgain, null);
    });
    await t.test("the time of one key", async (t) => {
      for (const lines of [200, 2000, 10000]) {
        const {script, frame} = await run(`(async () => {
          open(Array.from({length: ${lines}}, (_, n) => (n % 5 ? "  node" + n + ".child: Label " + n + " {style.stroke-width: 4}" : "a" + n + " -> b" + n + ": go")).join("\\n")); const {area} = pane, own = [], all = [], frame = () => new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
          const middle = area.value.indexOf("\\n", area.value.length / 2); area.setSelectionRange(middle, middle); await frame();
          for (let i = 0; i < 25; i++) { await frame(); const start = performance.now(); document.execCommand("insertText", false, i % 5 ? "x" : "\\n"); own.push(performance.now() - start); area.scrollHeight; pane.body.offsetHeight; all.push(performance.now() - start); }
          const mid = (list) => list.sort((a, b) => a - b)[12]; return {script: mid(own), frame: mid(all)};
        })()`);
        if (lines === 2000) assert.ok(frame < 50, `${frame.toFixed(1)} ms for one key at 2,000 lines`);
        t.diagnostic(`${lines} lines: ${script.toFixed(1)} ms for the key, ${frame.toFixed(1)} ms with the layout`);
      }
    });
    if (process.env.PANE_SHOT) {
      await run(`open(${JSON.stringify(DEMO)}); pane.problems([{from: [1, 0], to: [1, 5], message: "users has no link to the text above", severity: "warning"}, {from: [16, 0], to: [16, 5], message: "connection must reference valid shape"}]); pane.select([16, 0], [16, 5])`);
      const {data} = await send("Page.captureScreenshot", {clip: {x: 0, y: 0, width: 440, height: 640, scale: 2}});
      writeFileSync(process.env.PANE_SHOT, Buffer.from(data, "base64"));
    }
    assert.deepEqual(errors, []);
  } finally {
    socket?.close();
    browser.kill("SIGKILL");
    await gone;
    rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 100});
  }
});
