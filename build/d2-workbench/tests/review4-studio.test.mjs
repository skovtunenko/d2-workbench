// What the fourth review (2026-12-26) found wrong in the studio, in headless Chrome with a real mouse and real keys: each case has the number of its finding.
// Run from the repository root:
//   node --test build/**/d2-workbench/tests/review4-studio.test.mjs
import assert from "node:assert/strict";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {pathToFileURL} from "node:url";
import {open, skip} from "./chrome-page.mjs";
import {skillUrl} from "./skill-path.mjs";
const {settingsBlock} = await import(skillUrl("assets/page-lib.js"));
const {parseConcept} = await import(skillUrl("scripts/lib/concept.mjs"));
const {dataFor, pageOf} = await import(skillUrl("scripts/lib/page.mjs"));

const SET = settingsBlock({"layout-engine": "dagre", theme: 0, sketch: false}), block = (text) => `\`\`\`d2\n${SET}${text}\n\`\`\`\n`;
const pageFrom = (markdown) => pageOf(dataFor(parseConcept(markdown, "c"), {name: "c", comments: []}));
const TWO = `# T\n\n## One\n\n${block("a: Alpha\nb: Beta\na -> b\nlayers: {inner: {c: Gamma}}")}\n## Two\n\n${block("d: Delta")}`, ARROW = "(a -> b)[0]";
const HELPERS = `globalThis.H = {errors: [], $: (text) => document.querySelector(text), all: (text) => [...document.querySelectorAll(text)], wait: (ms) => new Promise((done) => setTimeout(done, ms)), one: () => d2Studio.doc.diagrams[d2Studio.ui.n],
  async until(ready) { for (let i = 0; i < 250 && !ready(); i++) await H.wait(30); return Boolean(ready()); }, last: () => H.one().source.trim().split("\\n").at(-1), keys: () => d2Studio.doc.diagrams.map((it) => it.key), asks: () => H.$("#maker .ask strong")?.textContent ?? null, focused: () => document.activeElement.id || document.activeElement.className,
  middle(text) { const {left, top, width, height} = H.$(text).getBoundingClientRect(); return [left + width / 2, top + height / 2]; }, maker: () => [H.$("#maker").hidden, H.$("#maker-name").value]};
  addEventListener("error", (event) => H.errors.push(event.message)); addEventListener("unhandledrejection", (event) => H.errors.push(String(event.reason?.stack ?? event.reason))); void 0`;

test("the findings of the fourth review", {timeout: 240_000, skip}, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "d2-review4-test-")), file = join(dir, "c.html"), url = pathToFileURL(file).href;
  writeFileSync(file, pageFrom(TWO));
  const page = await open(url, dir, "globalThis.d2Studio", "1480,940"), {run, keys, still} = page;
  await page.send("Page.enable");
  await page.send("Page.addScriptToEvaluateOnNewDocument", {source: 'addEventListener("beforeunload", (event) => event.stopImmediatePropagation())'}); // a draft at the end of a case does not hold the next one
  const show = async () => { await page.go(url); await run(HELPERS); await run("H.until(() => d2Studio.doc.diagrams.every((it) => it.svg)).then(() => H.wait(350))"); };
  const probe = (name, check, markdown = TWO) => t.test(name, async () => { writeFileSync(file, pageFrom(markdown)); await show(); await run("localStorage.clear()"); await show(); await run('H.$("#mode-studio").click(), H.wait(300)'); await check(); assert.deepEqual(await run("H.errors"), []); });
  /** A press of the mouse as a hand makes it: the button is down for 150 ms. */
  const press = async ([x, y]) => { for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) { await page.send("Input.dispatchMouseEvent", {type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: 1}); if (type === "mousePressed") await run("H.wait(150)"); } await run("H.wait(400)"); };
  const on = async (text) => { await still(); await press(await run(`H.middle(${JSON.stringify(text)})`)); };
  /** The same press, with a record of what the page saw of it: on Linux a press was lost in the fade to the studio (2026-12-26), and this told why. */
  const traced = async (text) => {
    await run(`(() => {
      const began = performance.now(), it = H.$(${JSON.stringify(text)}), seen = [], types = ["mousedown", "mouseup", "click"];
      const box = (at) => { const {x, y, width, height} = at.getBoundingClientRect(); return [x, y, width, height].map(Math.round); }, state = () => ({n: d2Studio.ui.n, board: d2Studio.ui.board, inlineHidden: H.$("#inline").hidden, viewTransition: Boolean(document.activeViewTransition)});
      const nameOf = (at) => at && [at.localName, at.id && "#" + at.id, at.getAttribute?.("class") && "." + at.getAttribute("class")].filter(Boolean).join("") + (at.title || at.localName === "button" ? " " + JSON.stringify(at.title || at.textContent) : "");
      const see = (event) => { const near = event.target.closest?.(".cell, #boards button"); seen.push({type: event.type, ms: Math.round(performance.now() - began), at: [event.clientX, event.clientY], target: nameOf(event.target), in: near ? nameOf(near.querySelector(".tile") ?? near) : null, ...state()}); };
      const before = box(it);
      for (const type of types) addEventListener(type, see, true);
      H.traced = () => {
        for (const type of types) removeEventListener(type, see, true);
        const now = H.$(${JSON.stringify(text)});
        return ["the press on " + nameOf(it), ...seen.map((one) => JSON.stringify(one)), JSON.stringify({before, after: now && box(now), sameElement: now === it, ...state()})].join("\\n");
      };
    })()`);
    await on(text);
    return run("H.traced()");
  };
  /** A point of the sheet with nothing on it. */
  const sheet = async () => { await still(); await press(await run(`(() => { const box = H.$("#stage").getBoundingClientRect(); for (let y = box.bottom - 120; y > box.top + 60; y -= 20) for (let x = box.left + 20; x < box.right - 20; x += 20) { const at = document.elementFromPoint(x, y); if (H.$("#stage").contains(at) && !at.closest(".ui, [data-block], button")) return [x, y]; } })()`)); };
  try {
    for (const [kind, text] of [["layers", "layers: { inner: { a: Alpha; b: Beta; a -> b } }"], ["steps", "steps: { first: { a: Alpha } }"], ["scenarios", "scenarios: { night: { a: Alpha } }"]]) await probe(`4: Read shows a diagram that has only ${kind}`, async () => {
      assert.deepEqual(await run('[H.$("#empty strong").textContent, H.all("#film .thumb img")[0].hidden]'), ["This board is empty", false]);
      await run('H.$("#mode-read").click(), H.wait(300)');
      assert.deepEqual(await run('[H.$("#read figure").textContent.includes("This diagram is empty"), decodeURIComponent(H.$("#read figure img")?.src ?? "").includes("Alpha")]'), [false, true]);
      const still = await run('d2Studio.pageNow().then((html) => [...new DOMParser().parseFromString(html, "text/html").querySelectorAll("figure")].map((it) => it.querySelector("figcaption")?.textContent ?? ""))');
      assert.equal(still.length, 1, "the page to read shows the board once, under its name");
      assert.ok(still[0].startsWith(kind), still[0]);
      await on("#read figure .frame");
      assert.ok(await run('H.until(() => H.$("#pic [data-block]"))'), "the studio opens at the board of the picture");
    }, `# T\n\n## One\n\n${block(text)}`);
    await probe("4: a diagram with nothing on any board is empty", async () => {
      assert.equal(await run('H.$("#empty strong").textContent'), "This diagram is empty");
      await run('H.$("#mode-read").click(), H.wait(300)');
      assert.equal(await run('H.$("#read figure").textContent.includes("This diagram is empty")'), true);
    }, `# T\n\n## One\n\n${block("layers: {inner: {}}")}`);

    const label = async (typed) => { await run(`d2Studio.select(${JSON.stringify(ARROW)}), H.$("#quick .label").click()`); await keys(typed); };
    await probe("5: a press on the sheet applies the label of an arrow", async () => {
      await label("typed-label");
      await sheet();
      assert.deepEqual(await run('[H.last(), H.$("#inline").hidden, H.focused()]'), [`${ARROW}.label: "typed-label"`, true, "stage"]);
    });
    await probe("5: Escape drops the label, and a press that changed nothing writes nothing", async () => {
      const before = await run("H.one().source");
      await label("typed-label<Esc>");
      await run("H.wait(300)");
      assert.deepEqual(await run('[H.one().source, H.$("#inline").hidden, H.focused()]'), [before, true, "stage"]);
      await label("");
      await sheet();
      assert.deepEqual(await run('[H.one().source, H.$("#inline").hidden]'), [before, true]);
    });
    await probe("5: the press also does its own work: another diagram, another board", async () => {
      await label("first");
      const tile = await traced("#film .cell:nth-child(2) .tile");
      assert.deepEqual(await run('[d2Studio.ui.n, d2Studio.doc.diagrams.map((it) => /label: "first"/.test(it.source))]'), [1, [true, false]], tile);
      await run("d2Studio.go(0)");
      await label("second");
      const tab = await traced("#boards button:nth-child(2)");
      assert.deepEqual(await run('[d2Studio.ui.board, H.last()]'), ["layers.inner", `${ARROW}.label: "second"`], tab);
    });
    await probe("5: a press beside the name of a diagram applies it, and Escape drops it", async () => {
      const rename = async (typed) => { await run(`H.$('#film [title="Rename diagram"]').click(), H.until(() => document.activeElement === H.$("#inline"))`); await keys(typed); };
      await rename("Dropped<Esc>");
      assert.deepEqual(await run("H.keys()"), ["One", "Two"]);
      await rename("Renamed");
      await sheet();
      assert.deepEqual(await run("[H.keys(), d2Studio.doc.prose[0].trim().split('\\n').at(-1)]"), [["Renamed", "Two"], "## Renamed"]);
      await rename("Again");
      await on("#film .cell:nth-child(2) .tile");
      assert.deepEqual(await run("[H.keys(), d2Studio.ui.n]"), [["Again", "Two"], 1], "the press on another diagram opens it too");
    });

    await probe("6: the card of a new block asks before it drops a typed name", async () => {
      const before = await run("H.one().source");
      await on("#add-block");
      await keys("Draft");
      await sheet();
      assert.deepEqual(await run("[...H.maker(), H.asks(), H.focused()]"), [false, "Draft", "Discard your changes?", "primary"]);
      await keys("<Esc>");
      assert.deepEqual(await run("[...H.maker(), H.asks(), H.focused()]"), [false, "Draft", null, "maker-name"], "Esc in the question goes on with the name");
      await keys("<Esc>");
      assert.equal(await run("H.asks()"), "Discard your changes?", "Esc in the card asks too");
      await on("#maker .ask .risk");
      assert.deepEqual(await run('[H.$("#maker").hidden, H.focused(), H.one().source]'), [true, "stage", before]);
      await on("#add-block");
      assert.deepEqual(await run("[...H.maker(), H.asks(), H.focused()]"), [false, "", null, "maker-name"], "the next card starts without the question");
      await sheet();
      assert.equal(await run('H.$("#maker").hidden'), true, "an empty card closes at once");
    });
    await probe("6: the name outlives the keys of the sheet and the search, and is added after the question", async () => {
      await on("#add-block");
      await keys("Draft");
      await run('H.$("#stage").focus()');
      await keys("b]");
      assert.deepEqual(await run("[...H.maker(), d2Studio.ui.n]"), [false, "Draft", 0]);
      await keys("<D-k>");
      await keys("go to two<CR>");
      await run("H.wait(300)");
      assert.deepEqual(await run("[...H.maker(), d2Studio.ui.n, H.asks()]"), [false, "Draft", 0, "Discard your changes?"]);
      await on("#maker .ask .primary");
      await keys("<CR>");
      assert.ok(await run('H.until(() => d2Studio.ui.places.has("Draft"))'));
      assert.deepEqual(await run('[H.$("#maker").hidden, H.last()]'), [true, "Draft"]);
    });
  } finally {
    await page.close();
    rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 100});
  }
});
