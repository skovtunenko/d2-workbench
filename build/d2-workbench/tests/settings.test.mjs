// The settings of a diagram in the studio, in headless Chrome: each diagram has its own, at the top of its text, and the panel changes only the open one.
// Run from the repository root:
//   node --test build/**/d2-workbench/tests/settings.test.mjs
import assert from "node:assert/strict";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {pathToFileURL} from "node:url";
import {open, skip} from "./chrome-page.mjs";
import {skillUrl} from "./skill-path.mjs";
const {BLANK, settingsBlock, settingsOf} = await import(skillUrl("assets/page-lib.js"));
const {parseConcept} = await import(skillUrl("scripts/lib/concept.mjs"));
const {dataFor, pageOf} = await import(skillUrl("scripts/lib/page.mjs"));

const SET = settingsBlock(), set = (settings) => settingsBlock({"layout-engine": "tala", theme: 0, sketch: false, ...settings});
const pageOfTexts = (texts) => pageOf(dataFor(parseConcept(`# T\n${texts.map((text, n) => `\n## D${n}\n\n\`\`\`d2\n${text}\`\`\`\n`).join("")}`, "c"), {name: "c", comments: []}));
const READY = "globalThis.d2Studio && document.querySelector('#pic [data-block]')";
const HELPERS = `globalThis.H = {errors: [], $: (text) => document.querySelector(text), all: (text) => [...document.querySelectorAll(text)], wait: (ms) => new Promise((done) => setTimeout(done, ms)),
  async until(ready) { for (let i = 0; i < 200 && !ready(); i++) await H.wait(30); return Boolean(ready()); }, texts: () => d2Studio.doc.diagrams.map((it) => it.source), steps: () => d2Studio.doc.diagrams.map((it) => it.at), toast: () => H.$("#toast").textContent,
  /** Presses a button of the panel, and waits until the text of the open diagram or the message says that it is done. */
  async press(selector) { const it = d2Studio.doc.diagrams[d2Studio.ui.n], was = it.source; H.$("#toast").replaceChildren(); H.$(selector).click(); await H.until(() => (it.source !== was && it.good === it.source) || H.toast()); await H.wait(60); },
  bg: () => document.documentElement.style.getPropertyValue("--bg").toLowerCase()};
  addEventListener("error", (event) => H.errors.push(event.message)); addEventListener("unhandledrejection", (event) => H.errors.push(String(event.reason?.stack ?? event.reason))); void 0`;

/** One page with these diagrams; `probe(name, run)` is a test on it that starts from the page as it was built. */
async function withTexts(t, texts, probes) {
  const dir = mkdtempSync(join(tmpdir(), "d2-settings-test-")), file = join(dir, "c.html");
  writeFileSync(file, pageOfTexts(texts));
  let page;
  try {
    page = await open(pathToFileURL(file).href, dir, READY, "1440,900");
    const {run} = page;
    for (const [name, probe] of probes) await t.test(name, async () => {
      await run("localStorage.clear(); globalThis.onbeforeunload = null");
      await page.go(pathToFileURL(file).href);
      await run(HELPERS);
      await probe(run, page);
      assert.deepEqual(await run("H.errors"), []);
    });
  } finally {
    await page?.close();
    rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 100});
  }
}

const ONE = `${SET}a -> b\n`, OWN = "# why\nvars: {\n  d2-config: {\n    layout-engine: tala # reads best\n    theme: 0\n    pad: 60\n  }\n}\nc -> d\n", TREE = `${SET}layout: hierarchical\nr -> s; r -> t\n`;
test("each diagram has its own settings", {timeout: 180_000, skip}, (t) => withTexts(t, [ONE, OWN, TREE], [
  ["the layout of the open diagram changes only its text and its picture, as one step", async (run) => {
    const svg = "d2Studio.doc.diagrams.map((it) => it.svg)";
    await run("H.until(() => d2Studio.doc.diagrams.every((it) => it.svg))");
    await run("d2Studio.go(1)");
    const before = await run(svg);
    await run(`H.press('#layout [value="elk"]')`);
    const now = OWN.replace("tala", "elk");
    assert.deepEqual(await run("[H.texts(), H.steps()]"), [[ONE, now, TREE], [0, 1, 0]], "the comments, pad, and the other diagrams stay");
    const after = await run(svg);
    assert.deepEqual([after[0] === before[0], after[1] === before[1], after[2] === before[2]], [true, false, true]);
    assert.deepEqual(await run(`[d2Studio.doc.diagrams[1].steps[1].what, H.$('#layout [aria-pressed="true"]').value, H.$("#style-name").textContent]`), ["layout-engine: elk", "elk", "D1"]);
    await run("d2Studio.go(0)");
    assert.equal(await run(`H.$('#layout [aria-pressed="true"]').value`), "tala", "the panel shows the settings of the open diagram");
    await run("d2Studio.go(1).then(() => d2Studio.undo())");
    assert.deepEqual(await run("H.texts()"), [ONE, OWN, TREE]);
  }],
  ["theme, sketch, and direction go to their places, and nothing goes to the end of the text", async (run) => {
    await run(`H.press('#direction [value="right"]')`);
    await run('H.press("#sketch")');
    await run('H.$("#open-style").click(); H.until(() => H.$(\'#themes [value="200"]\'))');
    await run(`H.press('#themes [value="200"]')`);
    assert.deepEqual(await run("[H.texts(), H.steps(), H.$('#themes [aria-pressed=true]').value, H.$('#sketch').checked]"), [[`${set({theme: 200, sketch: true})}direction: right\na -> b\n`, OWN, TREE], [3, 0, 0], "200", true]);
    // a value that stands in the text already is no step
    await run(`H.$('#themes [value="200"]').click(); H.wait(200)`);
    assert.deepEqual(await run("H.steps()"), [3, 0, 0]);
  }],
  ["a text without the block gets it at its top, and a warning until then", async (run) => {
    await run('d2Studio.doc.diagrams[0].editor.replace("a -> b\\n"); H.until(() => d2Studio.doc.diagrams[0].good === "a -> b\\n")');
    assert.deepEqual(await run('[d2Studio.doc.diagrams[0].problems.map((it) => [it.from[0], it.severity, it.message]).slice(0, 1), H.$("#banner").hidden, d2Studio.doc.diagrams[0].good, H.$("#sources .warning") !== null]'),
      [[[0, "warning", "the diagram does not set layout-engine and theme: write them in vars.d2-config at the top of its text"]], true, "a -> b\n", true], "it is drawn and kept");
    await run(`H.press('#layout [value="dagre"]')`);
    assert.equal(await run("H.texts()[0]"), `${set({"layout-engine": "dagre"})}a -> b\n`);
  }],
  ["a layout that D2 refuses changes nothing and says why", async (run) => {
    await run("d2Studio.go(2)");
    for (const engine of ["elk", "dagre"]) {
      await run(`H.press('#layout [value="${engine}"]')`);
      await run("H.until(() => H.toast())");
      assert.match(await run("H.toast()"), new RegExp(`^Not drawn: layout: hierarchical requires TALA, but "${engine}" was selected`));
      assert.deepEqual(await run(`[H.texts()[2], d2Studio.doc.diagrams[2].steps.length, H.$('#layout [aria-pressed="true"]').value, H.$("#banner").hidden, d2Studio.ui.places.has("r")]`), [TREE, 1, "tala", true, true]);
    }
  }],
  ["a new diagram starts with its settings written out: the blank one and every form", async (run) => {
    await run('H.$("#film .add").click(); H.$("#gallery-list .blank").click(); H.until(() => d2Studio.doc.diagrams.length === 4)');
    await run("H.until(() => d2Studio.doc.diagrams[3].good !== undefined)");
    assert.deepEqual(await run("[H.texts()[3], d2Studio.doc.diagrams[3].problems, d2Studio.doc.diagrams[3].key]"), [BLANK, [], "New diagram"]);
    for (const {name, source} of await run("d2Studio.doc.forms")) assert.deepEqual([Boolean(settingsOf(source)["layout-engine"]), Boolean(settingsOf(source).theme), /^(#.*\n)*vars: \{\n  d2-config: \{\n/.test(source)], [true, true, true], name);
  }],
  ["Apply to all diagrams is one step on every diagram, and one Undo and one Redo", async (run) => {
    await run(`H.press('#direction [value="up"]')`);
    await run("d2Studio.setView({theme: 200, sketch: true, 'theme-overrides': {B1: '#C0392B'}})");
    const from = await run("H.texts()"), look = {theme: "200", sketch: "true", "theme-overrides": {B1: "#C0392B"}, "layout-engine": "tala"};
    await run('H.$("#toast").replaceChildren(); H.$("#apply-all").click(); H.until(() => H.toast())');
    const all = await run("H.texts()");
    assert.equal(all[0], from[0]);
    for (const text of all) { const {pad, ...own} = settingsOf(text); assert.deepEqual(own, look); }
    assert.deepEqual([settingsOf(all[1]).pad, all[1].includes("# reads best"), all[1].includes("direction"), await run("H.steps()")], ["60", true, false, [3, 1, 1]], "the other keys, the comments, and the direction are the diagram's own");
    assert.match(await run("d2Studio.doc.diagrams[1].svg"), /#1E1E2E/i, "the thumbnails follow");
    await run("d2Studio.undo()");
    assert.deepEqual(await run("[H.texts(), H.steps()]"), [from, [2, 0, 0]]);
    await run("d2Studio.redo()");
    assert.deepEqual(await run("H.texts()"), all);
    // from another diagram too; a diagram with a later edit keeps its text
    await run("d2Studio.go(1).then(() => d2Studio.act('later')).then(() => d2Studio.go(2)).then(() => d2Studio.undo())");
    assert.deepEqual(await run("H.texts()"), [from[0], `${all[1]}later\n`, from[2]]);
    await run('H.$("#toast").replaceChildren(); d2Studio.go(1).then(() => { H.$("#apply-all").click(); return H.until(() => H.named?.("Undo") ?? H.$("#toast button")); })');
    await run('H.$("#toast button").click(); H.wait(300)');
    assert.deepEqual(await run("H.texts()"), [from[0], `${all[1]}later\n`, from[2]], "the button of the message is the same Undo");
  }],
  ["Apply to all diagrams names a diagram that D2 refuses, and it keeps its own settings", async (run) => {
    await run(`H.press('#layout [value="elk"]')`);
    await run('H.$("#toast").replaceChildren(); H.$("#apply-all").click(); H.until(() => H.toast())');
    assert.match(await run("H.toast()"), /^“D2” keeps its settings: layout: hierarchical requires TALA/);
    assert.deepEqual((await run("H.texts()")).map((text) => settingsOf(text)["layout-engine"]), ["elk", "elk", "tala"]);
  }],
  ["the page has the colors of the open diagram in the studio, and of the first one in Read and in the page to read", async (run) => {
    await run("d2Studio.go(1).then(() => d2Studio.setView({theme: 200}))");
    const dark = await run("H.bg()");
    await run('H.$("#mode-read").click(); H.until(() => H.bg() === "#ffffff")');
    assert.deepEqual([dark, await run("H.bg()")], ["#1e1e2e", "#ffffff"]);
    assert.match(await run("d2Studio.pageNow()"), /<html [^>]*style="[^"]*--bg:#FFFFFF/i);
    await run('H.$("#mode-studio").click(); H.until(() => H.bg() !== "#ffffff")');
    assert.equal(await run("H.bg()"), dark);
    await run("d2Studio.go(0)");
    assert.equal(await run("H.bg()"), "#ffffff");
  }],
  ["a diagram's own pad is obeyed", async (run) => {
    const width = async () => run('Number(H.$("#pic svg").getAttribute("viewBox")?.split(" ")[2] ?? H.$("#pic svg svg").getAttribute("viewBox").split(" ")[2])');
    await run("d2Studio.go(1)");
    const sixty = await width();
    await run('d2Studio.doc.diagrams[1].editor.replace(d2Studio.doc.diagrams[1].source.replace("pad: 60", "pad: 10")); H.until(() => d2Studio.doc.diagrams[1].good.includes("pad: 10")).then(() => H.wait(100))');
    assert.equal(sixty - await width(), 100);
  }],
  ["the last good picture of a diagram that does not draw is its own", async (run) => {
    await run('d2Studio.go(1).then(() => { d2Studio.doc.diagrams[1].editor.replace("c -> {\\n"); return H.until(() => !H.$("#banner").hidden); }).then(() => d2Studio.go(0)).then(() => d2Studio.go(1))');
    assert.deepEqual(await run('[H.$("#banner").hidden, [...d2Studio.ui.places.keys()]]'), [false, ["c", "d", "(c -> d)[0]"]]);
  }],
  ["the colors of a whole theme leave with a theme of D2, a few colors of the diagram stay", async (run) => {
    await run('d2Studio.setView({"theme-overrides": {B1: "#C0392B"}}).then(() => H.$("#open-style").click()); H.until(() => H.$(\'#themes [value="1"]\'))');
    await run(`H.press('#themes [value="1"]')`);
    assert.equal(await run("H.texts()[0]"), `${set({theme: 1, "theme-overrides": {B1: "#C0392B"}})}a -> b\n`);
    // all eighteen, from a page of another person: a theme that this browser does not know
    const whole = Object.fromEntries("N1 N2 N3 N4 N5 N6 N7 B1 B2 B3 B4 B5 B6 AA2 AA4 AA5 AB4 AB5".split(" ").map((code, n) => [code, code === "N7" ? "#FFFFFF" : `#1010${(16 + n).toString(16)}`]));
    await run(`H.$("#style").hidePopover(); d2Studio.setView({"theme-overrides": ${JSON.stringify(whole)}}).then(() => { H.$("#open-style").click(); return H.until(() => H.$("#own-themes [aria-pressed=true]")); })`);
    assert.equal(await run('H.$("#own-themes [aria-pressed=true]").textContent'), "Colors of this diagram");
    await run(`H.press('#themes [value="3"]')`);
    assert.equal(await run("H.texts()[0]"), `${set({theme: 3})}a -> b\n`);
  }],
  ["the settings of a diagram are not in Read, where no diagram is open", async (run, {keys}) => {
    const found = async () => { await keys("<D-k>"); await keys("sketch: turn"); const list = await run('H.all("#palette-list li").map((it) => it.textContent)'); await keys("<Esc>"); return list; };
    assert.equal((await found()).length, 1);
    await run('H.$("#mode-read").click(); H.wait(200)');
    assert.equal((await found()).length, 0);
  }],
]));

test("the menu has every shape of D2 that works without a file", {timeout: 120_000, skip}, (t) => withTexts(t, [`${SET}a: A\n`, `${SET}layout: sequence\na: A\nb: B\na -> b: x\nb -> a: y\nm: M\n`], [
  ["on a block, and as a layout inside it", async (run) => {
    const titles = (scope) => run(`H.all("${scope} .glyph").map((it) => it.title)`), menu = () => run('d2Studio.select("a"); H.$(\'#quick [title="Shape"]\')?.ariaPressed === "true" || H.$(\'#quick [title="Shape"]\').click()');
    await menu();
    const names = await titles("#quick");
    assert.deepEqual(names, ["rectangle", "square", "page", "parallelogram", "document", "cylinder", "queue", "package", "step", "callout", "stored-data", "person", "c4-person", "diamond", "oval", "circle", "hexagon", "cloud", "text", "code", "class", "sql-table", "sequence diagram", "hierarchy"]);
    assert.ok(await run('H.until(() => H.all("#quick .glyph img").every((it) => it.naturalWidth > 0))'), "D2 draws each one");
    for (const name of names.slice(1, 22)) {
      await menu();
      await run(`H.press('#quick [title="${name}"]')`);
      assert.equal(await run("H.texts()[0]"), `${SET}a: A\na.shape: ${name}\n`);
      assert.deepEqual(await run('d2Studio.d2.validate(H.texts()[0]).then((it) => it.diagnostics)'), [], `${name} is a name of now`);
    }
    await menu();
    await run(`H.press('#quick [title="cloud"]')`);
    await menu();
    await run(`H.press('#quick [title="sequence diagram"]')`);
    assert.equal(await run("H.texts()[0]"), `${SET}a: A\na.shape: cloud\na.layout: sequence\n`);
    await menu();
    assert.equal(await run('H.$(\'#quick [title="sequence diagram"]\').ariaPressed'), "true");
    await run(`H.press('#quick [title="sequence diagram"]')`);
    assert.equal(await run("H.texts()[0]"), `${SET}a: A\na.shape: cloud\na.layout: null\n`, "a second press takes the layout away");
  }],
  ["in a sequence, its own shapes too", async (run) => {
    await run('d2Studio.go(1).then(() => { d2Studio.select("m"); H.$(\'#quick [title="Shape"]\').click(); })');
    assert.deepEqual(await run('H.all("#quick .glyph").slice(-3).map((it) => it.title)'), ["sequence-diagram-checkpoint", "edge-group", "actor-group"]);
    assert.ok(await run('H.until(() => H.all("#quick .glyph img").every((it) => it.naturalWidth > 0))'));
    await run(`H.press('#quick [title="sequence-diagram-checkpoint"]')`);
    assert.match(await run("H.texts()[1]"), /m: M\nm\.shape: sequence-diagram-checkpoint\n$/);
    await run('H.$("#add-block").click(); H.$(\'#maker-shapes [value="edge-group"]\').click(); H.$("#maker-name").value = "Retry"; H.$("#maker").requestSubmit(); H.until(() => d2Studio.ui.places.has("Retry"))');
    assert.match(await run("H.texts()[1]"), /Retry\nRetry\.shape: edge-group\n$/);
    // the shape of the last block does not go to a place that refuses it
    await run('d2Studio.go(0).then(() => H.$("#add-block").click())');
    assert.deepEqual(await run('[H.all("#maker-shapes .glyph").length, H.$("#maker-shapes [aria-pressed=true]").value]'), [24, "rectangle"]);
  }],
]));
