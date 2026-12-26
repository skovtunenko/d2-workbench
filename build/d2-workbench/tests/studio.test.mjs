// The text logic of the Markdown editor, then the studio in headless Chrome. Four pages of one name open one after the other in one browser, so they share its storage.
// Each page gets a probe that drives it through globalThis.d2Studio and sends what it saw.
// Run from the repository root; a sandbox that stops Chrome skips all but the text logic:
//   node --test build/**/d2-workbench/tests/studio.test.mjs
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {createServer} from "node:http";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {pathToFileURL} from "node:url";
import {chrome, open, own, skip} from "./chrome-page.mjs";
import {skillUrl} from "./skill-path.mjs";
const {Marked} = await import(skillUrl("scripts/_vendor/marked/marked.esm.js"));
const {BLANK, settingsBlock, settingsOf} = await import(skillUrl("assets/page-lib.js"));
const {parseConcept} = await import(skillUrl("scripts/lib/concept.mjs"));
const {dataFor, pageOf} = await import(skillUrl("scripts/lib/page.mjs"));

const D2 = "a -> b\n", concept = (text, diagram = `## One\n\n\`\`\`d2\n${D2}\`\`\`\n\n`) => `# Title\n\n${text}\n\n${diagram}End.\n`;

// what each page does; `s` is the handle of the studio, `out` goes to the test
const STEPS = [
  // the reader's page: nothing is kept before an edit; a property change leaves the rest of its line; the saved studio remembers the build
  `out.keptAtOpen = slots().length;
  const it = s.doc.diagrams[0], text = async (now) => { await s.act("zz"); it.editor.replace(now); await s.draw(); };
  await text("direction: right; a -> b\\n");
  out.second = [await s.put("direction", "down") !== null, it.source];
  await text("direction: right; a: |md\\n  # hi\\n|\\n");
  await s.put("direction", "down");
  out.other = it.source;
  await text("orders\\nordres -> orders\\n");
  out.strict = {marks: [...it.host.querySelectorAll(".d2e-warning")].map((mark) => mark.textContent), drawn: s.ui.places.has("ordres"), error: !document.getElementById("banner").hidden, source: it.source};
  // the notice of that block on the sheet, and its way out: a line of its own
  out.loose = [!document.getElementById("loose").hidden, s.ui.loose.map((one) => one.id), document.querySelectorAll("#pic .loose").length];
  document.getElementById("loose-keep").click();
  for (let i = 0; i < 100 && s.ui.loose.length; i++) await wait(50);
  out.kept = [it.source, document.getElementById("loose").hidden];
  // a block from the card, then its shape from the menu: one notation, so the second shape takes the place of the first
  await text("a\\n");
  document.getElementById("add-block").click();
  document.getElementById("maker-name").value = "sadf";
  document.querySelector('#maker-shapes [value="page"]').click();
  document.getElementById("maker").requestSubmit();
  for (let i = 0; i < 100 && !s.ui.places.has("sadf"); i++) await wait(50);
  out.made = it.source;
  await s.put("sadf.shape", "circle");
  out.notation = it.source;
  out.history = [document.getElementById("open-history").disabled, document.getElementById("history-count").textContent !== ""];
  // the selected id is marked in the text as a whole word only
  await text("b\\ndb\\nb -> db\\n");
  s.select("b");
  await wait(300);
  out.words = [...it.host.querySelectorAll(".d2e-match")].map((mark) => mark.textContent);
  await text("a.label: Foo {\\n  near: top-center\\n}\\n");
  out.map = [await s.put("a.label", '"Bar"') !== null, s.ui.places.get("a")?.label];
  await s.put("a.label", '"Baz"');
  out.plain = it.source;
  await text(BESIDE);
  await s.put("a.label", '"Plain"');
  out.beside = it.source;
  await text("a.label: |md\\n  # hi\\n|\\nb\\n");
  s.doc.prose[0] = s.doc.prose[0].replace("First.", "Mine.");
  await s.put("a.label", '"Plain"');
  out.block = it.source;
  out.keptAfterEdit = slots().length;
  const data = JSON.parse(new DOMParser().parseFromString(await s.studioNow(), "text/html").querySelector("#data").textContent);
  out.saved = {built: data.diagrams[0].built, source: data.diagrams[0].source, prose: data.prose[0], builtProse: data.built.prose[0], parts: [Object.keys(data), Object.keys(data.built)], comments: data.built.comments};`,
  // the same concept with another text, built again: the page shows the new text and counts no change
  `out.others = slots().length;
  out.now = {prose: s.doc.prose[0], source: s.doc.diagrams[0].source, state: document.getElementById("state-text").textContent};
  // the editor of a piece of text: a tool and its pressed state, undo, the three layouts, the text that stays, the text that asks before it is dropped
  document.getElementById("mode-read").click();
  await wait(400);
  const piece = document.querySelector("#read .prose"), column = piece.clientWidth;
  piece.querySelector(".edit").click();
  const card = piece.querySelector(".md"), area = card.querySelector("textarea"), page = card.querySelector(".view"), tool = (name) => card.querySelector(".tools [value=" + name + "]");
  const layout = (name) => { card.querySelector(".seg [value=" + name + "]").click(); return [card.dataset.view, area.checkVisibility(), page.checkVisibility(), JSON.parse(localStorage.getItem("d2-studio:frame")).editor]; };
  out.opened = [card.dataset.view, document.activeElement === area, card.offsetHeight <= document.getElementById("read").clientHeight];
  area.setSelectionRange(area.value.indexOf("Second"), area.value.indexOf("Second") + 6);
  tool("bold").click();
  out.bold = [area.value, tool("bold").ariaPressed, tool("italic").ariaPressed, page.querySelector("strong")?.textContent];
  tool("bold").click();
  out.unbold = [area.value, tool("bold").ariaPressed];
  document.execCommand("undo");
  out.undone = area.value;
  out.layouts = [layout("write"), layout("preview")];
  out.column = [page.clientWidth - 80, column];
  out.layouts.push(layout("split"));
  area.setSelectionRange(area.value.length, area.value.length);
  tool("block").click();
  out.code = [tool("block").ariaPressed, tool("bold").disabled, card.querySelector("select").checkVisibility()];
  tool("block").click();
  const preview = page.innerHTML;
  card.querySelector(".primary").click();
  out.done = [s.doc.prose[0], piece.querySelector(".md") === null, document.activeElement === piece.querySelector(".edit")];
  out.same = new DOMParser().parseFromString(await s.pageNow(), "text/html").querySelector(".prose").innerHTML === preview;
  const next = document.querySelector("#read .prose");
  next.querySelector(".edit").click();
  next.querySelector("textarea").setRangeText("Gone. ", 0, 0);
  next.querySelector("textarea").dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true}));
  const answers = () => [...next.querySelectorAll(".ask button")];
  out.asked = [next.querySelector(".ask strong")?.textContent, answers().map((button) => button.textContent), document.activeElement === answers()[1], s.doc.prose[0]];
  answers()[1].click();
  out.stayed = [next.querySelector("textarea").value.startsWith("Gone. "), next.querySelector(".ask") === null];
  document.getElementById("top").dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
  out.outside = next.querySelector(".ask strong")?.textContent;
  answers()[0].click();
  out.dropped = [s.doc.prose[0], next.querySelector(".md") === null];
  next.querySelector(".edit").click();
  next.querySelector("textarea").dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true}));
  out.unchanged = next.querySelector(".md") === null;`,
  // a page with no diagram: the first diagram, then Undo
  `const gallery = document.getElementById("gallery");
  out.atStart = gallery.open;
  document.querySelector("#gallery-list button:nth-child(2)").click(); // the first one is the blank sheet
  for (let i = 0; i < 200 && !s.ui.places.size; i++) await wait(50);
  out.drawn = [s.doc.diagrams.length, s.ui.places.size > 0];
  document.getElementById("mode-read").click();
  await wait(400);
  document.querySelector("#toast button").click();
  await wait(400);
  const app = document.getElementById("app");
  out.left = {diagrams: s.doc.diagrams.length, gallery: gallery.open, mode: app.dataset.mode, sheet: document.querySelectorAll("#pic *").length, tiles: document.querySelectorAll("#film .tile:not(.add)").length};
  gallery.close();
  await wait(200);
  out.closed = app.dataset.mode;`,
  // the reader's page once more: its changes are there
  `out.back = {prose: s.doc.prose[0], source: s.doc.diagrams[0].source, state: document.getElementById("state-text").textContent, list: [...document.querySelectorAll("#keep-list strong")].map((it) => it.textContent)};`,
];
// a block string whose closer has more text on its line, then another block string
const BESIDE = "a.label: |md\n  # hi\n| {near: top-center}\nb.label: |md\n  x\n|\nc\n";
const probe = (steps, address, next) => `<script type="module">
const BESIDE = ${JSON.stringify(BESIDE)}, out = {errors: []}, wait = (ms) => new Promise((done) => setTimeout(done, ms)), slots = () => Object.keys(localStorage).filter((key) => key.startsWith("d2-studio:c:"));
addEventListener("error", (event) => out.errors.push(event.message));
addEventListener("unhandledrejection", (event) => out.errors.push(String(event.reason?.message ?? event.reason)));
for (let i = 0; i < 400 && !globalThis.d2Studio; i++) await wait(50);
const s = globalThis.d2Studio;
try {
  if (!s) throw new Error("the studio did not start in 20 s");
  if (s.doc.diagrams.length) await s.draw();
  ${steps}
} catch (error) { out.errors.push(String(error.stack ?? error)); }
await fetch(${JSON.stringify(address)}, {method: "POST", mode: "no-cors", body: JSON.stringify(out)});
${next ? `location.href = ${JSON.stringify(next)};` : ""}
</script>`;

/** Opens the pages one after the other in one Chrome and gives what their probes sent. */
async function drive(make, all) {
  const dir = mkdtempSync(join(tmpdir(), "d2-studio-test-")), answers = [], state = {};
  const server = createServer((request, response) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk)).on("end", () => {
      response.end();
      if (request.method === "POST") answers.push(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      if (answers.length === all.length) state.done();
    });
  });
  try {
    await new Promise((done, fail) => server.once("error", fail).listen(0, "127.0.0.1", done));
    const pages = make(dir);
    pages.forEach((page, n) => {
      const html = readFileSync(page, "utf8"), end = html.lastIndexOf("</body>");
      writeFileSync(page, html.slice(0, end) + probe(all[n], `http://127.0.0.1:${server.address().port}/`, pages[n + 1] && pathToFileURL(pages[n + 1]).href) + html.slice(end));
    });
    const ran = await new Promise((done) => {
      state.done = () => done(true);
      state.browser = spawn(chrome, ["--headless=new", "--disable-gpu", "--disable-extensions", "--no-first-run", `--user-data-dir=${join(dir, "profile")}`, "--window-size=1440,900", pathToFileURL(pages[0]).href], {stdio: "ignore"});
      state.browser.on("error", () => done(false)).on("exit", () => done(false));
      state.timer = setTimeout(() => done(true), 90_000);
    });
    assert.ok(ran || answers.length, "Chrome did not run");
    assert.equal(answers.length, all.length, `the pages gave ${answers.length} of ${all.length} answers in 90 s`);
    assert.deepEqual(answers.flatMap((it) => it.errors), []);
    return answers;
  } finally {
    clearTimeout(state.timer);
    state.browser?.removeAllListeners("exit");
    const gone = state.browser?.exitCode === null && state.browser.pid ? new Promise((done) => state.browser.once("exit", done)) : null;
    state.browser?.kill("SIGKILL");
    await gone;
    server.close();
    server.closeAllConnections?.();
    rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 100});
  }
}
/** One page in a folder of its own, and beside it the page for an artifact. Without the checks of the build: a diagram of a test is short, not strict. */
function build(folder, text) {
  const page = join(folder, "c.html"), files = [], data = dataFor(parseConcept(text, "c"), {name: "c", comments: []});
  mkdirSync(join(folder, "artifact"), {recursive: true});
  writeFileSync(page, pageOf(data));
  for (const [name, part] of [["index.html", pageOf(data, files)], ...files]) writeFileSync(join(folder, "artifact", name), part);
  return page;
}

test("the studio keeps only the reader's changes, and a page that is built again starts clean", {skip}, async () => {
  const answers = await drive((dir) => {
    // the name of a page is the name of its file: one name, three folders
    const pages = [concept("First."), concept("Second."), concept("None.", "")].map((text, n) => build(join(dir, String(n)), text));
    pages.push(join(dir, "c.html")); // the reader's page in a second file: the same page to the browser
    writeFileSync(pages[3], readFileSync(pages[0], "utf8"));
    return pages;
  }, STEPS);
  const [reader, again, empty, back] = answers;

  assert.equal(reader.keptAtOpen, 0, "a page that nobody changed leaves nothing in the browser");
  assert.equal(reader.keptAfterEdit, 1);
  assert.deepEqual(reader.second, [true, "direction: right; a -> b\ndirection: down\n"], "a second statement on the line stays");
  assert.equal(reader.other, "direction: right; a: |md\n  # hi\n|\ndirection: down\n", "a block string that the second statement opens stays");
  assert.deepEqual(reader.strict, {marks: ["o", "ordres"], drawn: true, error: false, source: "orders\nordres -> orders\n"}, "settings that are not there and a block that nobody declared have a warning in the text, and the diagram is drawn and kept");
  assert.deepEqual(reader.map, [true, "Bar"], "a label with a map takes a new label");
  assert.equal(reader.plain, "a.label: Foo {\n  near: top-center\n}\na.label: \"Baz\"\n", "the line of one value is replaced, the map stays");
  assert.deepEqual(reader.loose, [true, ["ordres"], 1], "the block that nobody declared has a notice and a mark on the sheet");
  assert.deepEqual(reader.kept, ["orders\nordres -> orders\nordres\n", true], "Keep the block gives it a line of its own");
  assert.equal(reader.made, "a\nsadf\nsadf.shape: page\n", "a new block is written with the id that D2 gives it");
  assert.equal(reader.notation, "a\nsadf\nsadf.shape: circle\n", "the shape from the menu takes the place of the shape from the card");
  assert.deepEqual(reader.history, [false, true]);
  assert.deepEqual(reader.words, ["b"], "the letters of the id inside another word are not marked");
  assert.equal(reader.beside, `${BESIDE}a.label: "Plain"\n`, "a closer with more text on its line ends the search: the next block string stays");
  assert.equal(reader.block, "b\na.label: \"Plain\"\n", "a block string leaves with all its lines");
  assert.deepEqual(reader.saved, {built: D2, source: reader.block, prose: "# Title\n\nMine.\n\n## One\n\n", builtProse: "# Title\n\nFirst.\n\n## One\n\n", parts: [["name", "title", "lang", "open", "prose", "diagrams", "icons", "comments", "forms", "built"], ["head", "prose", "comments"]], comments: []}, "the page holds no setting that belongs to a diagram");

  assert.equal(again.others, 1, "the pages share the storage of the browser, so the reader's page left its changes there");
  assert.deepEqual(again.now, {prose: "# Title\n\nSecond.\n\n## One\n\n", source: D2, state: "No changes"});
  assert.deepEqual(again.opened, ["split", true, true], "the editor opens on the text and the page, not higher than the window");
  assert.deepEqual(again.bold, ["# Title\n\n**Second**.\n\n## One", "true", "false", "Second"]);
  assert.deepEqual(again.unbold, ["# Title\n\nSecond.\n\n## One", "false"], "the tool that is on takes its mark away");
  assert.equal(again.undone, "# Title\n\n**Second**.\n\n## One", "the browser's own undo takes back the last tool");
  assert.deepEqual(again.layouts, [["write", true, false, "write"], ["preview", false, true, "preview"], ["split", true, true, "split"]]);
  assert.equal(again.column[0], again.column[1], "the preview alone is as wide as the text of the page");
  assert.deepEqual(again.code, ["true", true, true], "in a code block the bar offers its language, and no marks");
  assert.deepEqual(again.done, ["# Title\n\n**Second**.\n\n## One\n\n", true, true], "Done keeps the text and gives the focus back");
  assert.equal(again.same, true, "the saved page holds what the preview showed");
  assert.deepEqual(again.asked, ["Discard your changes?", ["Discard", "Keep editing"], true, again.done[0]], "Esc in a changed text asks first, and the focus is on the answer that loses nothing");
  assert.deepEqual(again.stayed, [true, true]);
  assert.equal(again.outside, "Discard your changes?", "a press outside a changed text asks too");
  assert.deepEqual(again.dropped, [again.done[0], true]);
  assert.equal(again.unchanged, true, "a text that did not change closes at once");

  assert.equal(empty.atStart, true);
  assert.deepEqual(empty.drawn, [1, true]);
  assert.deepEqual(empty.left, {diagrams: 0, gallery: true, mode: "studio", sheet: 0, tiles: 0});
  assert.equal(empty.closed, "read", "a page with no diagram is the text to read");

  assert.deepEqual(back.back, {prose: reader.saved.prose, source: reader.block, state: "Kept in this browser", list: ["1 diagram edited", "Text edited"]});
});

// ---------- the owner's remarks: a small check for each ----------
// the helpers of every step: \`$\` finds one element, \`all\` finds them all, \`until\` waits for a condition
const HELPERS = `const $ = (text) => document.querySelector(text), all = (text) => [...document.querySelectorAll(text)], until = async (ready) => { for (let i = 0; i < 100 && !ready(); i++) await wait(50); return ready(); };
  const key = (on, name, more = {}) => on.dispatchEvent(new KeyboardEvent("keydown", {key: name, bubbles: true, cancelable: true, ...more})), named = (text, scope = document) => [...scope.querySelectorAll("button")].find((button) => button.textContent.trim() === text);
  const it = s.doc.diagrams[0], inside = (box) => { const a = box.getBoundingClientRect(), b = $("#stage").getBoundingClientRect(); return [a.left >= b.left, a.top >= b.top, a.right <= b.right, a.bottom <= b.bottom, a.width > 0]; };`;
const REMARKS = [
  // 1. the history: undo, a new edit, the steps that left, and the press that brings them back
  `${HELPERS}
  await s.act("one"); await s.act("two"); await s.act("three");
  out.steps = it.steps.map((step) => step.what);
  await s.undo(); await s.undo();
  out.undone = [it.source, it.at, all("#history-list .later").length];
  $("#open-history").click();
  await wait(100);
  out.list = [all("#history-list button").length, all("#history-list .later").length, $("#history-list [aria-current]").textContent.includes("one")];
  await s.redo();
  out.redone = it.source;
  await s.undo();
  await s.act("other");
  out.dropped = [it.steps.map((step) => step.what), $("#toast").textContent];
  $("#toast button").click();
  await until(() => it.steps.length === 4);
  out.back = [it.steps.map((step) => step.what), it.at, it.source];
  await s.jump(3);
  out.jumped = it.source;
  // a burst of typing is one step, also when the text does not draw; the step is marked
  for (const text of ["a -> b\\nq", "a -> b\\nq: {", "a -> b\\nq: {{"]) { it.editor.replace(text); await wait(60); }
  await s.draw();
  out.typed = [it.steps.length, it.steps.at(-1).what, Boolean(it.steps.at(-1).bad)];
  await s.undo();
  out.afterTyping = it.source;
  $("#history").hidePopover();
  // 8. five presses on Note leave the toolbar of the selection as it was
  it.editor.replace("direction: right\\na -> b: words on the first arrow\\nb -> c: words on the second arrow\\n");
  await s.draw();
  await wait(400);
  s.select("c"); // at the right edge: there the toolbar had the least room and grew with each press
  await wait(100);
  const size = () => { const {width, height} = $("#quick").getBoundingClientRect(); return [Math.round(width), Math.round(height)]; };
  out.bar = [size()];
  for (let i = 0; i < 5; i++) { all("#quick button").find((button) => (button.title + button.ariaLabel).includes("Note")).click(); await wait(60); }
  await wait(400);
  out.bar.push(size());
  out.barInside = inside($("#quick"));
  // 10. the cards stay on the sheet, also at a block that stands at its left edge
  $("#toggle-notes").click();
  await s.act('a.label: "A block with a long name of many words"');
  await wait(500);
  const block = () => document.querySelector('#pic [data-block="a"]'), edge = $("#stage").getBoundingClientRect(), from = block().getBoundingClientRect();
  // an arrow drawn from the block to an empty place at the left edge of the sheet
  const point = (type, on, x, y) => on.dispatchEvent(new PointerEvent(type, {bubbles: true, pointerId: 1, pointerType: "mouse", clientX: x, clientY: y}));
  point("pointerdown", block(), from.left + 9, from.top + 9); point("pointermove", $("#stage"), edge.left + 6, edge.bottom - 160); point("pointerup", $("#stage"), edge.left + 6, edge.bottom - 160);
  await wait(200);
  out.maker = [!$("#maker").hidden, ...inside($("#maker"))];
  out.scrolled = [$("#stage").scrollLeft, $("#maker").scrollWidth <= $("#maker").clientWidth];
  key($("#maker"), "Escape");
  await wait(100);
  block().dispatchEvent(new MouseEvent("dblclick", {bubbles: true}));
  await wait(200);
  out.writer = [!$("#writer").hidden, ...inside($("#writer"))];
  // 2. the card of a block's text asks before a changed text goes
  const area = () => all("#writer-text, #writer-line").find((field) => field.checkVisibility()) ?? $("#writer-text");
  area().value = "Typed"; area().dispatchEvent(new Event("input", {bubbles: true}));
  key(area(), "Escape");
  out.asked = [$("#writer").hidden, $("#writer .ask strong")?.textContent];
  named("Discard", $("#writer")).click();
  out.discarded = [$("#writer").hidden, it.source.includes("Typed")];`,
  // 3. the state of the page, and the page in a file: a stand-in takes the place of the file that the reader picks
  `${HELPERS}
  out.clean = $("#state-text").textContent;
  await s.act("mine");
  out.kept = [$("#state-text").textContent, all("#keep-list li").map((row) => row.textContent)];
  const written = [], handle = {name: "page.html", createWritable: async () => ({write: async (text) => written.push(text), close: async () => {}})};
  await s.saveTo(handle, true);
  out.saved = [written.length, $("#state-text").textContent.replace(/[0-9]+/g, "0")];
  await s.act("later");
  out.saving = $("#state-text").textContent;
  await until(() => written.length === 2);
  for (let i = 0; i < 40 && written.length < 2; i++) await wait(100);
  const data = JSON.parse(new DOMParser().parseFromString(written.at(-1), "text/html").querySelector("#data").textContent);
  out.auto = [written.length, data.diagrams[0].source, data.diagrams[0].built];
  await s.saveTo({name: "gone.html", createWritable: async () => { throw new Error("no access"); }});
  out.failed = [$("#state-text").textContent, $("#state").title.includes("Save again")];
  $("#keep-drop").click();
  out.sure = $("#keep-row .ask strong").textContent;
  named("Discard all changes", $("#keep-row")).click();
  await until(() => $("#toast button"));
  out.asBuilt = [s.doc.diagrams[0].source, $("#toast button").textContent];
  // 4. the search has the form of a field where the bar has the room
  const words = $("#open-palette span"), field = $("#open-palette").getBoundingClientRect();
  out.search = [words?.textContent, Boolean(words?.checkVisibility()), field.width > 150];
  $("#open-palette").click();
  out.palette = [$("#palette").open, $("#palette input").placeholder];
  $("#palette").close();
  // 5. the export is one menu in two groups, and the arrow keys go through it
  $("#open-export").click();
  await wait(100);
  const items = all("#export [role=menuitem]").filter((item) => item.checkVisibility()), lefts = new Set(all("#export .dl").map((item) => Math.round(item.getBoundingClientRect().left)));
  out.menu = [$("#export").role ?? $("#export").getAttribute("role"), all("#export [role=group]").length, all("#export .out").length, lefts.size, document.activeElement === items[0]];
  key(document.activeElement, "ArrowDown");
  out.down = document.activeElement !== items[0] && items.includes(document.activeElement);
  $("#export").hidePopover();`,
  // 6. a blank diagram; 7. a theme of the reader
  `${HELPERS}
  $("#film .tile.add").click();
  const blank = $("#gallery-list button");
  out.blank = [blank.classList.contains("blank"), blank.textContent.includes("Blank")];
  blank.click();
  await until(() => s.doc.diagrams.length === 2 && !$("#empty").hidden);
  await wait(300);
  const added = s.doc.diagrams[1];
  out.empty = [added.source, $("#empty").checkVisibility(), $("#banner").hidden, s.markdownNow().includes("\`\`\`d2\\n" + added.source + "\`\`\`"), (await s.pageNow()).includes("This diagram is empty")];
  await s.act("first");
  out.started = [added.source, $("#empty").hidden];
  await s.undo();
  out.emptyAgain = [added.source, !$("#empty").hidden];
  await s.go(0);
  $("#style").showPopover();
  await wait(300);
  out.themes = [all("#themes .theme").length, all("#themes .cap").map((cap) => cap.textContent)];
  all("#own-themes button").find((button) => button.textContent.includes("New theme")).click();
  await until(() => $("#theme-editor").open);
  const seed = $("#theme-seeds input[type=color]"), codes = all("#theme-codes input[type=text]");
  out.codes = codes.length;
  seed.value = "#fff7ee"; seed.oninput();
  out.paper = codes[6].value;
  $("#theme-text").value = 'theme-overrides: {B1: "#C0392B"; AA4: "#CDEBC5"; N1: "#BBBBBB"}'; $("#theme-text").oninput();
  out.pasted = [$("#theme-read").textContent, $("#theme-weak").children.length > 0, $("#theme-say").textContent.includes("4.5 : 1")];
  $("#theme-form").requestSubmit();
  await until(() => it.source.includes("theme-overrides") && $("#pic").innerHTML.toUpperCase().includes("#C0392B"));
  $("#style").showPopover();
  await until(() => $("#own-themes [aria-pressed=true]"));
  out.custom = [it.source, it.steps.length, added.source, $("#own-themes [aria-pressed=true]")?.textContent, JSON.parse(localStorage.getItem("d2-studio:themes")).length];
  $('#themes [value="0"]').click();
  await until(() => !it.source.includes("theme-overrides"));
  out.standard = it.source;`,
  // 9. the notes: a name, a reply, a change in place, resolve, and the review
  `${HELPERS}
  const write = (text) => { $("#note-text").value = text; $("#composer").requestSubmit(); }, tool = (id, name) => $('#note-list [data-id="' + id + '"] [data-do=' + name + ']'), field = () => $("#note-list .edit-note textarea");
  s.select("a");
  write("First");
  out.who = !$("#who").hidden;
  $("#who-name").value = "Anna"; $("#who").requestSubmit();
  write("Second");
  const [one, two] = s.doc.comments;
  out.notes = [one.by, two.by, $("#who").hidden, all("#note-list .thread").length, all("#note-list .note").length];
  tool(one.id, "change").click();
  out.inPlace = [field().value, $("#note-text").value];
  field().value = "Changed"; key(field(), "Escape");
  out.asks = $("#note-list .ask strong")?.textContent;
  named("Keep editing", $("#note-list")).click();
  key(field(), "Enter", {metaKey: true});
  out.changed = one.text;
  tool(one.id, "reply").click(); field().value = "Answer"; key(field(), "Enter", {ctrlKey: true});
  out.reply = one.replies.map(({text, by}) => [text, by]);
  tool(two.id, "resolve").click();
  out.resolved = [Boolean(two.resolved), $('#note-list [data-id="' + two.id + '"]').classList.contains("folded"), $('.pin[data-id="' + two.id + '"]').classList.contains("done"), all("#note-filter button").map((button) => button.textContent)];
  const review = s.reviewNow();
  out.review = [review.includes("Changed"), review.includes("Reply from Anna: Answer"), review.includes("Second"), review.includes("1 resolved note is not in this review")];
  tool(one.id, "delete").click();
  const left = s.doc.comments.length;
  $("#toast button").click();
  out.deleted = [left, s.doc.comments.length];
  out.fields = Object.keys(s.doc.comments[0]).sort();`,
];

test("the owner's remarks hold", {skip}, async () => {
  const answers = await drive((dir) => REMARKS.map((_, n) => build(join(dir, String(n)), concept(`Page ${n}.`))), REMARKS);
  const [sheet, page, theme, notes] = answers, inside = [true, true, true, true, true], first = "The text as it was built";

  assert.deepEqual(sheet.steps, [first, "one", "two", "three"], "a step has the line that made it as its name");
  assert.deepEqual(sheet.undone.slice(0, 2), ["a -> b\none\n", 1]);
  assert.deepEqual(sheet.list, [4, 2, true], "the steps after the sheet's one stay in the list");
  assert.equal(sheet.redone, "a -> b\none\ntwo\n");
  assert.deepEqual(sheet.dropped[0], [first, "one", "other"], "a new edit takes the place of the later steps");
  assert.match(sheet.dropped[1], /2 later steps left the history.*Bring them back/);
  assert.deepEqual(sheet.back, [[first, "one", "two", "three"], 1, "a -> b\none\n"], "one press brings them back");
  assert.equal(sheet.jumped, "a -> b\none\ntwo\nthree\n");
  assert.deepEqual(sheet.typed, [5, "q: {{", true], "a burst of typing is one step, and a text that does not draw is marked");
  assert.equal(sheet.afterTyping, sheet.jumped);
  assert.deepEqual(sheet.bar[1], sheet.bar[0], "the toolbar keeps its size after five presses on Note");
  assert.deepEqual(sheet.barInside, inside);
  assert.deepEqual(sheet.maker, [true, ...inside], "the card of a new block stands whole on the sheet");
  assert.deepEqual(sheet.scrolled, [0, true]);
  assert.deepEqual(sheet.writer, [true, ...inside]);
  assert.deepEqual(sheet.asked, [false, "Discard your changes?"]);
  assert.deepEqual(sheet.discarded, [true, false]);

  assert.equal(page.clean, "No changes");
  assert.deepEqual(page.kept, ["Kept in this browser", ["1 diagram editedOne"]]);
  assert.deepEqual(page.saved, [1, "Autosaved 0:0"]);
  assert.equal(page.saving, "Saving…");
  assert.deepEqual(page.auto, [2, "a -> b\nmine\nlater\n", D2], "the page writes itself to the file, and the file remembers the build");
  assert.deepEqual(page.failed, ["Save failed", true]);
  assert.equal(page.sure, "Put the page back as it was built?");
  assert.deepEqual(page.asBuilt, [D2, "Undo"]);
  assert.deepEqual(page.search, ["Search or run a command", true, true]);
  assert.deepEqual(page.palette, [true, "Search or run a command"]);
  assert.deepEqual(page.menu, ["menu", 2, 5, 1, true], "one menu, two groups, the actions in one column");
  assert.equal(page.down, true);

  assert.deepEqual(theme.blank, [true, true]);
  assert.deepEqual(theme.empty, [BLANK, true, true, true, false], "an empty diagram draws, and the page to read leaves it out");
  assert.deepEqual(theme.started, [`${BLANK}first\n`, true]);
  assert.deepEqual(theme.emptyAgain, [BLANK, true]);
  assert.deepEqual(theme.themes, [20, ["Yours0New theme", "Light18", "Dark2"]]);
  assert.equal(theme.codes, 18);
  assert.equal(theme.paper, "#FFF7EE", "a seed fills the codes");
  assert.deepEqual(theme.pasted, ["3 colors of 18 taken. The rest stay as they were.", true, true]);
  const [mine_, ...rest] = theme.custom, colors = settingsOf(mine_)["theme-overrides"];
  assert.deepEqual([Object.keys(colors).length, colors.B1, colors.N7, mine_.endsWith(`}\n${D2}`), mine_.startsWith("vars: {\n  d2-config: {\n    layout-engine: tala\n    theme: 0\n")], [18, "#C0392B", "#FFF7EE", true, true], "the colors are in the block at the top of the open diagram");
  assert.deepEqual(rest, [2, BLANK, "My theme", 1], "one step, the other diagram stays, and the panel shows the theme that the diagram wears");
  assert.equal(theme.standard, `${settingsBlock()}${D2}`, "a theme of D2 takes the whole theme of the reader away");

  assert.equal(notes.who, true, "the name is asked for after the first note");
  assert.deepEqual(notes.notes, ["Anna", "Anna", true, 1, 2], "two notes on one block stand together");
  assert.deepEqual(notes.inPlace, ["First", ""]);
  assert.equal(notes.asks, "Discard your changes?");
  assert.equal(notes.changed, "Changed");
  assert.deepEqual(notes.reply, [["Answer", "Anna"]]);
  assert.deepEqual(notes.resolved, [true, true, true, ["All 2", "Open 1", "Resolved 1"]]);
  assert.deepEqual(notes.review, [true, true, false, true]);
  assert.deepEqual(notes.deleted, [1, 2]);
  assert.deepEqual(notes.fields, ["at", "block", "by", "diagram", "id", "intents", "label", "replies", "text"]);
});

// ---------- the editors, with real keys: the D2 text, the Markdown card, and Vim in both ----------
const BLOCKS = "one -> two\nthree -> four\nfive -> six\n", PROSE = "# Title\n\nFirst line.\n\n```go\nfunc main() {}\n```\n\n## One";
const ON_PAGE = `globalThis.T = {errors: [], area: () => d2Studio.doc.diagrams[d2Studio.ui.n].editor.area, card: () => document.querySelector("#read .md"),
  /** What the test looks at: the text, the blocks on the sheet, the place in the history. */
  now() { const it = d2Studio.doc.diagrams[0]; return [it.source, d2Studio.ui.places.has("three"), it.at, it.steps.length]; }};
  addEventListener("error", (event) => T.errors.push(event.message)); addEventListener("unhandledrejection", (event) => T.errors.push(String(event.reason?.stack ?? event.reason)));`;
const until = async (page, what) => { for (let i = 0; i < 100; i++) { if (await page.run(what)) return true; await new Promise((done) => setTimeout(done, 50)); } return false; };
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

test("the D2 text, the Markdown card, and Vim in both", {timeout: 90_000, skip}, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "d2-studio-keys-")), STARTED = "globalThis.d2Studio && d2Studio.ui.places.size";
  const server = createServer((request, response) => {
    const file = join(dir, "one", "artifact", request.url === "/" ? "index.html" : request.url.slice(1)), there = existsSync(file);
    response.writeHead(there ? 200 : 404, {"content-type": file.endsWith(".js") ? "text/javascript" : "text/html"}).end(there ? readFileSync(file) : "");
  });
  let page;
  try {
    const built = build(join(dir, "one"), `${PROSE}\n\n\`\`\`d2\n${BLOCKS}\`\`\`\n\nEnd.\n`);
    page = await open(pathToFileURL(built).href, dir, STARTED, "1440,900");
    const {run, keys} = page;
    const texts = () => run("T.now()"), focus = (at) => run(`T.area().focus(); T.area().setSelectionRange(${at}, ${at}); new Promise((done) => setTimeout(done, 30))`), mode = () => run('document.getElementById("vim-mode").textContent');
    await run(ON_PAGE);

    await t.test("typing draws the diagram, and undo and redo move along the history", async () => {
      const mod = await run("/Mac|iPhone|iPad/.test(navigator.platform)") ? "D" : "C";
      await focus(BLOCKS.length);
      await keys("seven");
      assert.ok(await until(page, 'd2Studio.ui.places.has("seven")'));
      assert.deepEqual(await texts(), [`${BLOCKS}seven`, true, 1, 2]);
      await keys(`<${mod}-z>`);
      assert.ok(await until(page, '!d2Studio.ui.places.has("seven")'));
      assert.deepEqual(await texts(), [BLOCKS, true, 0, 2], "one step back, and no new step");
      await keys(`<${mod}-S-z>`);
      assert.deepEqual(await texts(), [`${BLOCKS}seven`, true, 1, 2]);
      await keys(`<${mod}-z>`);
      assert.equal(await run("document.activeElement === T.area()"), true);
    });
    await t.test("Vim in the D2 text: a command is a step of the history, and the keys of the sheet wait", async () => {
      await run('document.getElementById("vim").click()');
      assert.deepEqual([await mode(), await run('document.getElementById("vim").ariaPressed'), await run('JSON.parse(localStorage.getItem("d2-studio:frame")).vim')], ["NORMAL", "true", true]);
      await focus(BLOCKS.indexOf("three"));
      await keys("dd");
      assert.ok(await until(page, '!d2Studio.ui.places.has("three")'), "the diagram follows");
      assert.deepEqual(await texts(), ["one -> two\nfive -> six\n", false, 1, 2]);
      await keys("x");
      assert.deepEqual((await texts()).slice(2), [2, 3], "the next command is a step of its own, also at once");
      await keys("uu");
      assert.ok(await until(page, 'd2Studio.ui.places.has("three")'));
      assert.deepEqual(await texts(), [BLOCKS, true, 0, 3], "u goes back in the history of the studio");
      await keys("<C-r>u");
      assert.deepEqual(await texts(), [BLOCKS, true, 0, 3]);
      // b: a block; c: a note; i: the gallery; f, m, +, [: the sheet; Esc: the selection
      await focus(0);
      await run('d2Studio.select("one"); T.area().focus()');
      await keys("<Esc>bfmc<Esc>[]0+-?<CR><Esc><Esc>");
      assert.deepEqual(await run('[document.getElementById("maker").hidden, document.querySelector("dialog[open]")?.id ?? null, document.activeElement === T.area(), JSON.parse(localStorage.getItem("d2-studio:frame")).map]'), [true, null, true, true], "no key of the sheet ran");
      for (let i = 0; i < 9 && (await texts())[2] > 0; i++) await keys("u");
      assert.equal((await texts())[0], BLOCKS);
      await focus(0);
      await keys("yy");
      await keys(":q<CR>");
      assert.deepEqual(await run('[document.getElementById("app").dataset.code, document.activeElement.id]'), ["off", "stage"], ":q hides the text");
      await run('document.getElementById("toggle-code").click()');
      await focus(0);
      await keys("O  x  ->   y<Esc>:w<CR>");
      assert.ok(await until(page, 'd2Studio.doc.diagrams[0].source.startsWith("x -> y\\n")'), ":w formats");
      await focus(0);
      await keys("jyy");
    });
    await t.test("Vim in the Markdown card: one register for the page, and no way out by accident", async () => {
      const card = () => run('[Boolean(T.card()), T.card()?.querySelector(".ask strong")?.textContent ?? null, T.card()?.querySelector(".mode").textContent ?? null]'), prose = () => run("d2Studio.doc.prose[0]");
      const edit = async () => { await run('document.querySelector("#read .prose .edit").click()'); await pause(100); };
      await run('document.getElementById("mode-read").click()');
      await pause(500);
      await edit();
      assert.deepEqual(await card(), [true, null, "NORMAL"]);
      assert.deepEqual(await run('[T.card().querySelector(".view .hljs-keyword").textContent, T.card().querySelector(".write .hljs-keyword").textContent, [...T.card().querySelectorAll(".row kbd")].map((it) => it.textContent)]'), ["func", "func", [":q", ":wq"]], "code has its colors on both sides");
      await keys("ggp");
      assert.equal(await run('T.card().querySelector("textarea").value.split("\\n")[1]'), "one -> two", "yy in the D2 text, p here");
      await keys("<Esc><Esc>");
      assert.deepEqual(await card(), [true, null, "NORMAL"], "Esc leaves the card open");
      await keys("<Tab>");
      assert.equal(await run("T.card().contains(document.activeElement)"), true);
      await run('T.card().querySelector("textarea").focus()');
      // a tool of the bar works in Normal mode too
      await run('T.card().querySelector("textarea").setSelectionRange(8, 11)');
      await run('T.card().querySelector(".tools [value=bold]").click()');
      assert.equal(await run('T.card().querySelector("textarea").value.split("\\n")[1]'), "**one** -> two");
      await keys("<Esc>u");
      await keys(":q<CR>");
      assert.deepEqual(await card(), [true, "Discard your changes?", "NORMAL"], ":q asks");
      await run('T.card().querySelector(".ask .primary").click()');
      assert.equal(await run('document.activeElement === T.card().querySelector("textarea")'), true);
      await keys("ddjddihello <Esc>:wq<CR>");
      assert.deepEqual([await card(), (await prose()).includes("hello ")], [[false, null, null], true], ":wq keeps the text");
      assert.equal(await run('document.activeElement === document.querySelector("#read .prose .edit")'), true, "the focus stays on the page");
      await edit();
      await keys("dd:q!<CR>");
      assert.deepEqual([await card(), (await prose()).includes("hello ")], [[false, null, null], true], ":q! drops the change");
    });
    await t.test("the card of a block: Vim for Markdown and code, plain keys for a name", async () => {
      await run('document.getElementById("mode-studio").click()');
      await pause(400);
      const write = (id) => run(`document.querySelector('#pic [data-block="${id}"]').dispatchEvent(new MouseEvent("dblclick", {bubbles: true})); new Promise((done) => setTimeout(done, 200))`), box = () => run('[!document.getElementById("writer").hidden, document.getElementById("writer-hint").textContent, Boolean(document.querySelector("#writer .ask"))]');
      await write("one");
      await keys("Name<CR>");
      assert.ok(await until(page, 'd2Studio.ui.places.get("one")?.label === "Name"'));
      await write("two");
      await run('document.querySelector("#writer-kind [value=md]").click()');
      await keys("<Esc>ggdGi# Big<Esc><Esc>");
      assert.deepEqual(await box(), [true, "NORMAL · :wq applies · :q cancels", false]);
      await keys(":q<CR>");
      assert.equal((await box())[2], true);
      await run('document.querySelector("#writer .ask .primary").click()');
      await keys(":wq<CR>");
      assert.ok(await until(page, 'd2Studio.doc.diagrams[0].source.includes("two.label: |md\\n  # Big\\n|")'));
      assert.equal((await box())[0], false);
    });
    await t.test("the browser's own undo in one text leaves the other alone", async () => {
      await run('document.getElementById("vim").click()');
      assert.equal(await mode(), "");
      await focus(0);
      await keys("zz");
      const source = (await texts())[0];
      await run('document.getElementById("mode-read").click()');
      await pause(500);
      await run('document.querySelector("#read .prose .edit").click()');
      await pause(100);
      await keys("q");
      for (let i = 0; i < 4; i++) await page.send("Input.dispatchKeyEvent", {type: "rawKeyDown", key: "z", modifiers: 4, commands: ["undo"]});
      assert.equal((await texts())[0], source);
      await keys("<Esc><Esc>");
      if (await run("Boolean(T.card())")) await run('T.card().querySelector(".ask .risk")?.click()');
      await run('document.getElementById("mode-studio").click(); document.getElementById("vim").click()');
      await pause(400);
    });
    await t.test("the card of a block: code keeps its indentation under its colors, Markdown has the editor of the page, and the field grows to a scroll", async () => {
      await run('document.getElementById("vim").click()'); // plain keys
      const field = () => run('(() => { const area = d2Studio.ui.writer.area; return [area.value, document.getElementById("writer").offsetHeight, area.scrollHeight > area.clientHeight + 2]; })()');
      await run(`document.querySelector('#pic [data-block="three"]').dispatchEvent(new MouseEvent("dblclick", {bubbles: true})); new Promise((done) => setTimeout(done, 200))`);
      await run('document.querySelector("#writer-kind [value=code]").click(); Object.assign(document.getElementById("writer-lang"), {value: "go"}).onchange(); document.getElementById("writer-text").select()');
      await keys("if ok {<CR>return 1<CR>}<CR>");
      await run('document.execCommand("insertText", false, "\\tx")');
      await keys("<CR>y");
      const [code, low, scrolls] = await field();
      assert.equal(code, "if ok {\n  return 1\n}\n\tx\n\ty", "Enter keeps the spaces and the tabs of the line, a block opens one step deeper and closes one step back");
      assert.deepEqual(await run('[document.querySelector("#writer-paint .hljs-keyword").textContent, document.querySelector("#writer-paint code").textContent === document.getElementById("writer-text").value, getComputedStyle(document.getElementById("writer-text")).color]'), ["if", true, "rgba(0, 0, 0, 0)"], "the colors of the language stand under the letters");
      await keys("<CR>z".repeat(40));
      const [, high, long] = await field();
      assert.deepEqual([scrolls, high > low, long, await run('(() => { const card = document.getElementById("writer").getBoundingClientRect(), sheet = document.getElementById("stage").getBoundingClientRect(); return card.top >= sheet.top && card.bottom <= sheet.bottom; })()')], [false, true, true, true], "the field grows with its text, then scrolls, and the card stays on the sheet");
      await run('document.getElementById("writer-text").value = "- a"; document.querySelector("#writer-kind [value=md]").click(); d2Studio.ui.writer.area.setSelectionRange(3, 3)');
      await keys("<CR>b<D-b>");
      assert.deepEqual(await run('[d2Studio.ui.writer.area.value, d2Studio.ui.writer.area.closest(".md-pane") !== null, document.querySelectorAll("#writer-tools button").length, document.querySelector("#writer-tools [value=list]").ariaPressed]'), ["- a\n- **b**", true, 15, "true"], "the list goes on, ⌘B is the tool of the bar");
      await keys("<D-CR>");
      assert.ok(await until(page, 'd2Studio.doc.diagrams[0].source.includes("three.label: |md\\n  - a\\n  - **b**\\n|")'));
      assert.deepEqual(await run('[document.getElementById("writer").hidden, document.querySelectorAll(".md-pane").length, T.errors]'), [true, 0, []]);
      await run('document.getElementById("vim").click()');
    });
    await t.test("a saved studio, and the artifact with its files, open with the same editors", async () => {
      const saved = join(dir, "saved.html");
      for (const from of ["file", "http"]) {
        if (from === "http") { await new Promise((done) => server.listen(0, "127.0.0.1", done)); await page.go(`http://127.0.0.1:${server.address().port}/`); await run(ON_PAGE); await run('document.getElementById("vim").click()'); }
        writeFileSync(saved, await run("d2Studio.studioNow()"));
        assert.deepEqual(await run("T.errors"), []);
        await page.go(pathToFileURL(saved).href);
        await run(ON_PAGE);
        if (await mode() !== "NORMAL") await run('document.getElementById("vim").click()');
        const before = await texts();
        await focus(0);
        await keys("Oeight -> nine<Esc>");
        assert.ok(await until(page, 'd2Studio.ui.places.has("eight")'), `${from}: the saved studio draws what is typed`);
        await keys("u");
        assert.equal((await texts())[0], before[0]);
        assert.deepEqual(await run("T.errors"), []);
      }
    });
  } finally {
    await page?.close();
    server.close();
    server.closeAllConnections?.();
    rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 100});
  }
});

// ---------- the findings of the two reviews: one probe for each, with real keys ----------
const TWO = concept("Two diagrams.", `## One\n\n\`\`\`d2\n${D2}\`\`\`\n\n## Two\n\n\`\`\`d2\nc -> d\n\`\`\`\n\n`);
const TOOLS_ON_PAGE = `globalThis.G = {errors: [], wait: (ms) => new Promise((done) => setTimeout(done, ms)), $: (text) => document.querySelector(text), all: (text) => [...document.querySelectorAll(text)],
  async until(ready) { for (let i = 0; i < 100 && !ready(); i++) await G.wait(50); return Boolean(ready()); },
  named: (text, scope = document) => [...scope.querySelectorAll("button")].find((it) => it.textContent.trim() === text), one: () => d2Studio.doc.diagrams[0], toast: () => G.$("#toast").textContent, state: () => G.$("#state-text").textContent,
  slots: () => Object.keys(localStorage).filter((key) => key.startsWith("d2-studio:c:")), file: (name, broken = false) => ({name, createWritable: async () => { if (broken) throw new Error("the disk is gone"); return {write: async () => {}, close: async () => {}}; }}),
  leaves: () => dispatchEvent(new Event("beforeunload", {cancelable: true})), focused: () => document.activeElement.id || document.activeElement.className || document.activeElement.localName,
  async card(id) { G.$('#pic [data-block="' + id + '"]').dispatchEvent(new MouseEvent("dblclick", {bubbles: true})); await G.wait(150); }, asks: (scope) => G.$(scope + " .ask strong")?.textContent ?? null,
  async theme() { G.$("#open-style").click(); await G.until(() => G.named("New theme")); G.named("New theme").click(); return G.until(() => G.$("#theme-editor").open); },
  async discard() { G.$("#state").click(); G.$("#keep-drop").click(); G.named("Discard all changes", G.$("#keep")).click(); return G.until(() => G.toast().startsWith("The page is as it was built")); }};
  addEventListener("error", (event) => G.errors.push(event.message)); addEventListener("unhandledrejection", (event) => G.errors.push(String(event.reason?.stack ?? event.reason))); void 0`;

test("the findings of the reviews stay fixed", {timeout: 180_000, skip}, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "d2-studio-review-"));
  let page;
  try {
    const [full, bare] = [["full", TWO], ["bare", "# Title\n\nOnly text.\n"]].map(([name, text]) => pathToFileURL(build(join(dir, name), text)).href), READY = "globalThis.d2Studio && document.querySelector('#gallery[open], #pic [data-block]')";
    page = await open(full, dir, READY, "1440,900");
    const {run, keys} = page;
    /** The page again, as a reload opens it. The question of the browser about a draft would wait for an answer that no one gives here. */
    await page.send("Page.enable");
    await page.send("Page.addScriptToEvaluateOnNewDocument", {source: 'addEventListener("beforeunload", (event) => { if (globalThis.quiet) event.stopImmediatePropagation(); })'}); // before the listener of the studio
    const reload = async (to = full) => { await run("globalThis.quiet = true"); await page.go(to); await run(TOOLS_ON_PAGE); };
    const probe = (name, body, to) => t.test(name, {timeout: 30_000}, async () => { await page.send("Emulation.clearDeviceMetricsOverride"); await run("localStorage.clear()"); await reload(to); await body(); assert.deepEqual(await run("G.errors"), []); });
    await reload();

    await probe("1. the autosave fails and the page is opened again: the work is there", async () => {
      await run('(async () => { await d2Studio.act("mine"); await d2Studio.saveTo(G.file("mine.html"), true); await d2Studio.act("later"); await d2Studio.saveTo(G.file("mine.html", true)); })()');
      assert.equal(await run("G.state()"), "Save failed");
      await reload();
      assert.deepEqual(await run("[G.one().source, G.state()]"), ["a -> b\nmine\nlater\n", "Kept in this browser"]);
    });
    await probe("2. a page that was saved to another file shows its changes again, and names that file", async () => {
      await run('(async () => { await d2Studio.act("mine"); await d2Studio.saveTo(G.file("other.html"), true); })()');
      assert.equal(await run("G.slots().length"), 1);
      await run('d2Studio.act("later")');
      assert.equal(await run("G.slots().length"), 2, "what the file does not hold yet is kept for the file too");
      await run('d2Studio.saveTo(G.file("other.html"))');
      assert.equal(await run("G.slots().length"), 1);
      await reload();
      assert.deepEqual(await run('[G.one().source, G.state(), /other[.]html/.test(G.$("#keep-where").textContent)]'), ["a -> b\nmine\nlater\n", "Kept in this browser", true]);
    });
    await probe("3. a typed text in the card of a block outlives the keys of the sheet and the search", async () => {
      const now = () => run('[!G.$("#writer").hidden, G.$("#writer-text").value, G.$("#maker").hidden, d2Studio.ui.n, G.one().source]'), stands = [true, "Typed", true, 0, D2];
      await run('G.card("a")');
      await keys("Typed");
      await run('G.$("#stage").focus()');
      await keys("b]<BS>");
      assert.deepEqual(await now(), stands);
      await keys("<Esc>");
      assert.equal(await run('G.asks("#writer")'), "Discard your changes?");
      await run('G.$("#writer .ask .primary").click(); G.$("#stage").focus()');
      await keys("<D-k>");
      await keys("go to two<CR>");
      await pause(300);
      assert.deepEqual([await now(), await run('G.asks("#writer")')], [stands, "Discard your changes?"]);
    });
    await probe("4, 12, 13, 17. the editor of a theme asks each time, warns when the tab closes, and stops at a wrong color", async () => {
      assert.equal(await run("G.theme()"), true);
      await run('G.$("#theme-name").focus()');
      assert.equal(await run("G.leaves()"), true, "nothing changed yet");
      await keys("X");
      const seen = [];
      for (let i = 0; i < 5; i++) { await keys("<Esc>"); seen.push(await run('[G.$("#theme-editor").open, Boolean(G.asks("#theme-editor")), G.focused()]')); }
      assert.deepEqual(seen, [0, 1, 2, 3, 4].map((n) => [true, n % 2 === 0, n % 2 ? "theme-name" : "primary"]));
      await run('G.$("#theme-editor .ask .primary").click()');
      assert.equal(await run("G.leaves()"), false);
      await run('G.$("#theme-seeds input[type=text]").select()');
      await keys("zzz<CR>");
      assert.deepEqual(await run('[G.$("#theme-editor").open, document.activeElement === G.$("#theme-seeds input[type=text]"), document.activeElement.ariaInvalid, G.$("#theme-say").textContent.includes("zzz"), G.one().source.includes("theme-overrides")]'), [true, true, "true", true, false]);
    });
    await probe("5. a tab leaves the changes that another tab kept later", async () => {
      await run('d2Studio.act("mine")');
      await run('localStorage.setItem(G.slots()[0], G.other = localStorage.getItem(G.slots()[0]).replace("mine", "theirs"))'); // as the other tab does it
      const theirs = () => run("localStorage.getItem(G.slots()[0]) === G.other");
      await run('d2Studio.act("more")');
      assert.deepEqual([await theirs(), await run("G.state()")], [true, "Not kept"], "and this tab does not say that its own are kept");
      await run("(async () => { await d2Studio.jump(0); })()");
      assert.equal(await theirs(), true);
      await run('(async () => { await d2Studio.act("saved"); await d2Studio.saveTo(G.file("a.html"), true); })()');
      assert.equal(await theirs(), true);
    });
    await probe("6. the changes of another copy leave this browser only after a question", async () => {
      // a text that is no page is not offered
      await run('localStorage.setItem("d2-studio:c:other", JSON.stringify({prose: ["# T\\n", "\\n"], diagrams: [{key: "T", source: "other"}], comments: []})); localStorage.setItem("d2-studio:c:odd", "{}")');
      await reload();
      assert.match(await run("G.toast()"), /another copy or build of this page/);
      await run('G.$("#toast button").click(); G.wait(100)');
      assert.deepEqual(await run('[G.$("#keep").matches(":popover-open"), G.$("#older-list").children.length, G.slots().length]'), [true, 1, 2]);
      await run('G.$("#older-drop").click(); G.$("#older-row .ask button:last-child").click()');
      assert.equal(await run("G.slots().length"), 2, "no");
      await run('G.$("#older-drop").click(); G.$("#older-row .ask .risk").click()');
      assert.deepEqual(await run('[G.slots(), G.$("#older").hidden]'), [["d2-studio:c:odd"], true]);
      await run("localStorage.clear()");
    });
    await probe("7, 17. an edit that the later steps pushed out waits in the history", async () => {
      await run('(async () => { await d2Studio.act("two"); await d2Studio.act("three"); await d2Studio.jump(1); await d2Studio.act("mine"); G.$("#toast button").click(); await G.until(() => !G.one().source.includes("mine")); G.$("#open-history").click(); await G.wait(100); })()');
      assert.equal(await run('G.$("#history-back").hidden'), false);
      await run('(async () => { G.$("#history-back button").focus(); G.$("#history-back button").click(); await G.until(() => G.one().source.includes("mine")); await G.wait(200); })()');
      assert.deepEqual(await run('[G.one().source, G.$("#history-list").contains(document.activeElement), G.$("#history-back").textContent]'), ["a -> b\ntwo\nmine\n", true, "1 step left when you edited step 1Bring back"]);
    });
    await probe("8. a card whose block left the text writes nothing, and works again when the block is back", async () => {
      await run('(async () => { await d2Studio.act("two"); await d2Studio.jump(0); await d2Studio.act("fresh"); await G.card("fresh"); })()');
      await keys("Typed");
      await run('(async () => { G.$("#toast button").click(); await G.until(() => !d2Studio.ui.places.has("fresh")); })()');
      await run('G.$("#writer").requestSubmit(); G.wait(400)');
      assert.deepEqual(await run('[G.one().source, G.$("#writer").hidden, G.$("#writer-text").value]'), ["a -> b\n", false, "Typed"]);
      await run('(async () => { G.$("#toast button").click(); await G.until(() => d2Studio.ui.places.has("fresh")); G.$("#writer").requestSubmit(); await G.until(() => G.one().source.includes("Typed")); })()');
      assert.equal(await run("G.one().source"), 'a -> b\nfresh\nfresh.label: "Typed"\n');
    });
    await probe("9. a review of a page whose settings alone changed says what changed", async () => {
      await run('(async () => { await d2Studio.useTheme({base: 0, colors: {B1: "#C0392B"}}); await d2Studio.setView({sketch: true, "layout-engine": "elk"}); })()');
      const review = await run("d2Studio.reviewNow()");
      for (const part of ["## One", 'B1: "#C0392B"', "sketch: true", "layout-engine: elk"]) assert.ok(review.includes(part), part);
    });
    await probe("10. a new diagram that is undone takes its notes with it, and leaves the text that was typed meanwhile", async () => {
      await run('document.querySelector(".tile.add").click(); G.$("#gallery-list button").click(); G.until(() => d2Studio.doc.diagrams.length === 3)');
      await run('d2Studio.doc.comments.push({id: "1", diagram: "New diagram", block: "", label: "", text: "x", intents: [], at: new Date().toISOString()}, {id: "2", diagram: "One", block: "", label: "", text: "y", intents: [], at: new Date().toISOString()}); d2Studio.doc.prose[3] = "\\n\\nTyped meanwhile.\\n\\n"; G.$("#toast button").click()');
      assert.deepEqual(await run('[d2Studio.doc.diagrams.length, d2Studio.doc.comments.map((it) => it.id), d2Studio.doc.prose.slice(2)]'), [2, ["2"], ["\n\nEnd.\n\nTyped meanwhile.\n"]]);
    });
    await probe("11, 12, 17. a draft in the notes: nothing folds or drops it, and the tab warns", async () => {
      await run('d2Studio.doc.comments.push(...["1", "2"].map((id) => ({id, diagram: "One", block: "", label: "", text: "note", intents: [], at: new Date().toISOString(), replies: [{id: id + "r", text: "Answer", at: new Date().toISOString()}]}))); if (G.$("#app").dataset.notes === "off") G.$("#toggle-notes").click(); d2Studio.notes()');
      assert.equal(await run("G.leaves()"), true);
      await run('G.$(".note [data-do=change-reply]").click(); G.$(".edit-note textarea").value = "Draft"');
      assert.deepEqual(await run('[G.$(".note:has(.edit-note)")].flatMap((note) => [...note.querySelectorAll(".tools button")].filter((it) => it.checkVisibility()).map((it) => it.textContent))'), []);
      assert.equal(await run("G.leaves()"), false);
      await run('G.$(".edit-note textarea").value = "Answer"; G.named("Cancel", G.$(".edit-note")).click()');
      await run('G.$("#note-text").value = "Not sent"');
      assert.equal(await run("G.leaves()"), false);
      await run('G.$("#note-text").value = ""; const gone = G.$(".note [data-do=delete]"); gone.focus(); gone.click()');
      assert.deepEqual(await run('[d2Studio.doc.comments.length, G.$("#notes").contains(document.activeElement)]'), [1, true]);
      await run('d2Studio.notes(); G.$(".note [data-do=delete]").click()');
      assert.equal(await run("G.focused()"), "note-text");
    });
    await probe("14. a theme that is copied as JSON comes back whole", async () => {
      await run('navigator.clipboard.writeText = async (text) => { G.copied = text; }; G.theme()');
      const paste = (text) => run(`G.$("#theme-text").value = ${text}; G.$("#theme-text").dispatchEvent(new Event("input")); [G.$("#theme-name").value, G.$("#theme-read").textContent]`);
      await run('G.$("#theme-name").value = \'My "best" \\\\ theme\'; G.$("#theme-name").dispatchEvent(new Event("input")); G.$("#theme-json").click(); G.$("#theme-name").value = "Other"');
      assert.deepEqual(await paste("G.copied"), ['My "best" \\ theme', "18 colors of 18 taken."]);
      assert.match((await paste('"B1: currentcolor"'))[1], /^No colors/);
    });
    await probe("15. a page with no diagram: Sketch does not break, and the way back from Discard can be pressed", async () => {
      await run('G.$("#gallery").close(); G.$("#mode-studio").click(); G.$("#open-style").click(); G.$("#sketch").click(); G.wait(100)');
      assert.deepEqual(await run('[G.$("#sketch").checked, G.toast()]'), [false, "These settings belong to a diagram. Add a diagram first."]);
      await run('G.$("#style").hidePopover(); G.$("#film .add").click(); G.$("#gallery-list button").click(); G.until(() => d2Studio.doc.diagrams.length === 1)');
      assert.equal(await run("G.discard()"), true);
      assert.deepEqual(await run('[G.$("#gallery").open, d2Studio.doc.diagrams.length, G.focused()]'), [false, 0, "state"]);
      await run('G.$("#toast button").click(); G.wait(100)');
      assert.equal(await run("d2Studio.doc.diagrams.length"), 1);
    }, bare);
    await probe("16, 17. the state of the page is in the bar at every width, in words when it is bad", async () => {
      await run('d2Studio.act("mine")');
      const at = async (width) => { await page.send("Emulation.setDeviceMetricsOverride", {width, height: 700, deviceScaleFactor: 1, mobile: false}); await pause(100); return run('[G.$("#state").checkVisibility(), G.$("#state-text").checkVisibility(), G.$("#top").scrollWidth <= innerWidth, ...G.all("#top button").filter((it) => it.checkVisibility()).filter((it) => it.getBoundingClientRect().right > innerWidth || it.scrollWidth > it.clientWidth + 1).map((it) => it.id)]'); };
      for (const width of [320, 370, 390, 768]) assert.deepEqual(await at(width), [true, false, true], String(width));
      await run('d2Studio.saveTo(G.file("a.html", true))');
      for (const width of [320, 370, 390, 768, 1440]) assert.deepEqual(await at(width), [true, true, true], `${width}, the save failed`);
      await page.send("Emulation.clearDeviceMetricsOverride");
      await run("G.discard()");
      assert.equal(await run("G.focused()"), "state");
    });
    await probe("18. Format leaves what is typed while it works", async () => {
      await run('const real = d2Studio.d2.format.bind(d2Studio.d2); d2Studio.d2.format = async (text) => { const done = await real(text); await G.wait(400); return done; }; const area = G.one().editor.area; area.focus(); area.setSelectionRange(area.value.length, area.value.length)');
      await keys("k   ->   m<CR>");
      await run('G.$("#format").click(); G.one().editor.area.focus()');
      await keys("typed");
      await pause(700);
      assert.equal(await run("G.one().source"), "a -> b\nk   ->   m\ntyped");
      await run('G.$("#format").click(); G.wait(700)');
      assert.equal(await run("G.one().source"), "a -> b\nk -> m\ntyped\n");
    });
    await probe("19. one command of Vim is one step, with its pauses and with the answers to its questions", async () => {
      await run('G.one().editor.replace("one\\na a a a\\n"); G.$("#vim").click(); G.one().editor.area.focus(); G.one().editor.area.setSelectionRange(0, 0); G.wait(300)');
      const place = () => run("[G.one().source, G.one().at]"), [start, at] = await place();
      await keys("Aabc");
      await pause(2300);
      await keys("def<Esc>");
      assert.deepEqual(await place(), ["oneabcdef\na a a a\n", at + 1]);
      await keys("u");
      assert.deepEqual(await place(), [start, at]);
      await keys("j:s/a/b/gc<CR>");
      await keys("yyyy");
      await pause(50);
      assert.deepEqual(await place(), ["one\nb b b b\n", at + 1]);
      await keys("xx");
      assert.equal((await place())[1], at + 3, "the next commands are steps of their own");
      await keys("3ix<Esc>");
      assert.equal((await place())[1], at + 4, "the text that Esc repeats belongs to its command");
    });
    await probe("20, 22. with Vim, Esc leaves no card, and Ctrl+K in Normal mode writes nothing", async () => {
      await run('(async () => { G.$("#vim").click(); G.$("#mode-read").click(); await G.wait(500); G.$("#read .prose .edit").click(); await G.wait(100); })()');
      const text = () => run('G.$("#read .md textarea")?.value ?? null'), was = await text();
      await run('G.$("#read .md textarea").setSelectionRange(3, 3)');
      await keys("<C-k>");
      assert.equal(await text(), was);
      for (const at of [".view", ".vim", ".tools button"]) { await run(`G.$("#read .md ${at}").focus()`); await keys("<Esc>"); assert.equal(await text(), was, at); }
      await run('G.$("#read .md .vim").click(); G.$("#read .md .view").focus()');
      await keys("<Esc>");
      assert.equal(await text(), null, "without Vim, Esc leaves");
      // the card of a block has the same rule
      await run('(async () => { G.$("#mode-studio").click(); await G.wait(400); G.$("#vim").click(); await G.card("a"); G.$("#writer-kind [value=md]").click(); G.$("#writer-cancel").focus(); })()');
      await keys("<Esc>");
      assert.equal(await run('G.$("#writer").hidden'), false);
    });
    await probe("21. Discard and its way back leave no editor of Vim behind", async () => {
      await run('G.vims = 0; for (const [name, by] of [["addEventListener", 1], ["removeEventListener", -1]]) { const real = document[name].bind(document); document[name] = (type, run, ...rest) => { if (type === "selectionchange" && run.name === "moved") G.vims += by; return real(type, run, ...rest); }; } G.$("#vim").click(); d2Studio.act("mine")');
      assert.equal(await run("G.vims"), 1);
      for (let i = 0; i < 3; i++) await run('(async () => { await G.discard(); await G.wait(100); G.$("#toast button").click(); await G.until(() => d2Studio.doc.diagrams[0].source.includes("mine")); await G.wait(100); })()');
      assert.equal(await run("G.vims"), 1);
      assert.equal(await run('(async () => { G.one().steps[0].text = "a -> b\\0\\n"; await d2Studio.jump(0); return G.one().source; })()'), D2, "the studio has the text as the editor holds it");
    });
  } finally {
    await page?.close();
    rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 100});
  }
});

// ¦ is the cursor, «…» the selection. The text logic of the Markdown editor touches no page, so it runs here without Chrome.
const EDITS = [
  // inline marks: on, off again, the word at the cursor, a sample to type over
  ["bold", "a «word» b", "a **«word»** b"], ["bold", "a **«word»** b", "a «word» b"], ["bold", "a «**word**» b", "a «word» b"], ["bold", "сло¦во", "**сло¦во**"], ["bold", "**сло¦во**", "сло¦во"], ["bold", "a ¦ b", "a **«bold»** b"],
  ["bold", "a **foo**¦ b", "a **foo¦** b"], ["bold", "«a **b** c»", "**«a b c»**"], ["bold", "**a «b** c»", "**«a b c»**"], ["bold", "`a «b» c`", "**«`a b c`»**"], ["bold", "«one\n\n- two\n- three»", "**«one**\n\n- **two**\n- **three»**"],
  ["italic", "***a¦b***", "**a¦b**"], ["strike", "~~a¦~~", "a¦"], ["code", "«a`b»", "`` «a`b» ``"], ["code", "`` a`¦b ``", "a`¦b"],
  ["link", "see «this page» ok", "see [this page](«https://») ok"], ["link", "see [this¦ page](https://a.b) ok", "see this¦ page ok"], ["link", "go https://a.b¦/c now", "go [«link»](https://a.b/c) now"],
  ["paste", "see «this» ok", "see [this](https://x.y/z)¦ ok"], ["paste", "see [«this»](u) ok", null],
  // lines: one kind takes the place of another, numbers go on
  ["h1", "te¦xt", "# te¦xt"], ["h2", "# te¦xt", "## te¦xt"], ["h2", "## te¦xt", "te¦xt"], ["h3", "- te¦xt", "### te¦xt"], ["list", "«a\nb\n\nc»", "- «a\n- b\n\n- c»"], ["list", "- «a\n- b»", "«a\nb»"], ["tasks", "- a¦", "- [ ] a¦"], ["list", "- [x] a¦", "- a¦"],
  ["numbered", "«a\n  b\nc»", "1. «a\n  1. b\n2. c»"], ["numbered", "1. x\n2. y\nz¦", "1. x\n2. y\n3. z¦"], ["quote", "«a\n\nb»", "> «a\n>\n> b»"], ["quote", "> > a¦", "> a¦"], ["list", "> a¦", "> - a¦"],
  // blocks
  ["block", "¦", "```go\n¦\n```"], ["block", "a\n«b\nc»\nd", "a\n```go\n«b\nc»\n```\nd"], ["block", "a\n```go\nx\ny¦\n```\nb", "a\nx\ny¦\nb"], ["block", "«a\n```\nb\n```»", "````go\n«a\n```\nb\n```»\n````"],
  ["table", "a¦\nb\n\nc", "a\nb\n\n| «Column 1» | Column 2 |\n| -------- | -------- |\n|          |          |\n\nc"], ["divider", "a¦\n\nb", "a\n\n---\n\n¦b"], ["divider", "a\n\n--¦-\n\nb", "a\n\n¦b"],
  // Enter goes on with an item, and leaves on an empty one with a line between; a list in a code block is code
  ["enter", "- a¦", "- a\n- ¦"], ["enter", "- ¦a", "- \n- ¦a"], ["enter", "9. a¦", "9. a\n10. ¦"], ["enter", "- [x] a¦", "- [x] a\n- [ ] ¦"], ["enter", "> - a¦", "> - a\n> - ¦"], ["enter", "- a\n- ¦", "- a\n\n¦"], ["enter", "- a\n  - b\n  - ¦", "- a\n  - b\n- ¦"], ["enter", "> a\n> ¦", "> a\n\n¦"],
  ["enter", "plain¦", null], ["enter", "```yaml\n- a¦\n```", null],
  // Tab puts an item under the one above, with what stands under it
  ["tab", "- a\n- b¦\n  - c", "- a\n  - b¦\n    - c"], ["tab", "1. a\n2. b¦\n3. c", "1. a\n   1. b¦\n3. c"], ["tab", "- a\n  - b¦", "- a\n  - b¦"], ["tab", "plain¦", null], ["back", "1. a\n   1. b¦", "1. a\n2. b¦"], ["back", "- a¦", null],
];
const STANDS = [["**a¦b**", "text bold"], ["**ab**¦", "text"], ["# *a **b¦***", "h1 bold italic"], ["> - [ ] ~~a¦~~", "tasks quote strike"], ["«- a\n- b»", "list"], ["«- a\n1. b»", ""], ["a **b\nc¦ d**", "text bold"], ["[a](b¦)", "text link"], ["`a¦`", "text code"], ["```go\n**a¦**\n```", "block go"], ["a\n\n--¦-", "divider"]];

test("the tools and the keys of the Markdown editor", () => {
  const studio = own("studio.js"), start = studio.indexOf("// ---------- Markdown: what the cursor"), end = studio.indexOf("// ---------- the page to read, and");
  assert.ok(start > 0 && end > start, "the text logic stands between its two headings in studio.js");
  const {marksAt, toolEdit, linkEdit, enterEdit, tabEdit} = new Function("markdown", `${studio.slice(start, end)}\nreturn {marksAt, toolEdit, linkEdit, enterEdit, tabEdit};`)(new Marked());
  const read = (text) => { const a = text.search(/[¦«]/), bare = text.slice(0, a) + text.slice(a + 1), b = bare.indexOf("»"); return b < 0 ? [bare, a, a] : [bare.slice(0, b) + bare.slice(b + 1), a, b]; };
  const keys = {enter: enterEdit, tab: tabEdit, back: (...at) => tabEdit(...at, true), paste: (...at) => linkEdit(...at, "https://x.y/z")};
  for (const [name, before, after] of EDITS) {
    const [value, a, b] = read(before), edit = keys[name] ? keys[name](value, a, b) : toolEdit(name, value, a, b, "go"), text = edit && value.slice(0, edit.from) + edit.text + value.slice(edit.to);
    assert.equal(edit && (edit.a === edit.b ? `${text.slice(0, edit.a)}¦${text.slice(edit.a)}` : `${text.slice(0, edit.a)}«${text.slice(edit.a, edit.b)}»${text.slice(edit.b)}`), after, `${name}: ${before}`);
  }
  for (const [before, stands] of STANDS) { const {on, fence} = marksAt(...read(before)); assert.equal([...on, fence?.lang].filter(Boolean).join(" "), stands, before); }
});
