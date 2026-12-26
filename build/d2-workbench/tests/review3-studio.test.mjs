// What the third review (2026-12-25) found wrong in the studio, in headless Chrome: each case is one finding, named by its number in the report of Codex or of Gemini.
// Run from the repository root:
//   node --test build/**/d2-workbench/tests/review3-studio.test.mjs
import assert from "node:assert/strict";
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {pathToFileURL} from "node:url";
import {open, skip} from "./chrome-page.mjs";
import {skillUrl} from "./skill-path.mjs";
const {settingsBlock} = await import(skillUrl("assets/page-lib.js"));
const {parseConcept, readComments} = await import(skillUrl("scripts/lib/concept.mjs"));
const {dataFor, pageOf} = await import(skillUrl("scripts/lib/page.mjs"));
const {startServer} = await import(skillUrl("scripts/lib/serve.mjs"));

const SET = settingsBlock(), block = (text) => `\`\`\`d2\n${SET}${text}\n\`\`\`\n`;
const THREE = `# T\n\n## One\n\n${block("a: Alpha")}\n## Two\n\n${block("b: Beta")}\n## Three\n\n${block("c: Gamma")}`;
const STEPS = `# T\n\n## One\n\n${block("a: Alpha\nsteps: {one: {a.label: Second}; two: {a.label: Third}}")}`;
const note = (id, diagram) => ({id, diagram, block: "", label: "", text: `note ${id}`, at: "2026-12-25T00:00:00.000Z"}), NOTES = [note("1", "One"), note("2", "Two"), note("3", "Three")];
const pageFrom = (markdown, comments) => pageOf(dataFor(parseConcept(markdown, "c"), {name: "c", comments}));
const READY = "globalThis.d2Studio && document.querySelector('#pic [data-block]')";
const HELPERS = `globalThis.H = {errors: [], $: (text) => document.querySelector(text), all: (text) => [...document.querySelectorAll(text)], wait: (ms) => new Promise((done) => setTimeout(done, ms)), one: () => d2Studio.doc.diagrams[d2Studio.ui.n],
  async until(ready) { for (let i = 0; i < 250 && !ready(); i++) await H.wait(30); return Boolean(ready()); }, state: () => H.$("#state-text").textContent, toast: () => H.$("#toast").firstChild?.textContent, press: () => H.$("#toast button").click(),
  tile: (n, title) => H.all("#film .cell")[n].querySelector('[title="' + title + ' diagram"]').click(), async del(n) { H.tile(n, "Delete"); await H.wait(300); }, type: (text) => H.one().editor.replace(H.one().source + text + "\\n"),
  last: () => d2Studio.doc.diagrams.map((it) => it.source.trim().split("\\n").at(-1)), page: () => [d2Studio.doc.diagrams.map((it) => it.key), d2Studio.doc.comments.map((it) => it.id + " " + it.diagram)],
  add(name) { H.$("#add-block").click(); H.$("#maker-name").value = name; H.$("#maker").requestSubmit(); }, write(id, text) { d2Studio.select(id); H.$("#quick .label").click(); H.$("#writer-text").value = text; },
  reply(text) { H.$(".note [data-do=reply]").click(); H.$(".edit-note textarea").value = text; }, shown: () => H.all("#read figure img").map((it) => it.alt.replace("Diagram: ", "")), asks: () => H.$("#writer .ask strong")?.textContent};
  addEventListener("error", (event) => H.errors.push(event.message)); addEventListener("unhandledrejection", (event) => H.errors.push(String(event.reason?.stack ?? event.reason))); void 0`;

test("Codex 1: the server takes a text and the comments that depend on it together, or refuses both", async () => {
  const dir = mkdtempSync(join(tmpdir(), "d2-review3-test-")), md = join(dir, "s.md"), json = join(dir, "s.comments.json"), files = () => [readFileSync(md, "utf8"), readComments(json).length];
  writeFileSync(md, THREE);
  writeFileSync(json, JSON.stringify(NOTES));
  const {url, close} = await startServer(md);
  try {
    const data = await (await fetch(`${url}data`)).json(), save = async (more) => (await fetch(`${url}save`, {method: "POST", body: JSON.stringify({rev: data.server, prose: ["# New\n"], sources: [], changes: NOTES.map((from) => ({from, to: null})), ...more})})).status;
    assert.deepEqual([await save({rev: "old-old"}), files()], [409, [THREE, 3]]);
    for (const bad of [{changes: [null]}, {changes: "x"}, {prose: ["```text\nopen\n\n", "\n"], sources: ["a\n"]}]) assert.deepEqual([await save(bad), files()], [400, [THREE, 3]], JSON.stringify(bad));
    assert.deepEqual([await save({}), files()], [200, ["# New\n", 0]]);
  } finally { await close(); rmSync(dir, {recursive: true, force: true}); }
});

test("the findings of the third review", {timeout: 240_000, skip}, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "d2-review3-test-")), file = join(dir, "c.html"), url = pathToFileURL(file).href, md = join(dir, "s.md"), json = join(dir, "s.comments.json");
  writeFileSync(file, pageFrom(THREE, NOTES));
  const page = await open(url, dir, READY, "1480,940"), {run, keys} = page, js = (body) => run(`(async () => { ${body} })()`);
  await page.send("Page.enable");
  await page.send("Page.addScriptToEvaluateOnNewDocument", {source: 'addEventListener("beforeunload", (event) => event.stopImmediatePropagation())'}); // a draft at the end of a case does not hold the next one
  const show = async (to = url) => { await page.go(to); await run(HELPERS); await run("H.wait(350)"); };
  const probe = (name, check, markdown = THREE, comments = NOTES) => t.test(name, async () => { writeFileSync(file, pageFrom(markdown, comments)); await show(); await run("localStorage.clear()"); await show(); await check(); assert.deepEqual(await run("H.errors"), []); });
  const served = (name, check, comments = NOTES) => t.test(name, async () => {
    writeFileSync(md, THREE);
    writeFileSync(json, JSON.stringify(comments));
    const server = await startServer(md);
    try { await show(server.url); await check(); assert.deepEqual(await run("H.errors"), []); } finally { await server.close(); }
  });
  const text = () => readFileSync(md, "utf8"), filed = () => readComments(json).map((it) => `${it.id} ${it.diagram}`), ALL = ["1 One", "2 Two", "3 Three"];
  try {
    await served("Codex 1: a deletion that the file refuses leaves its notes in their file, and one that it takes goes with them", async () => {
      await run('H.tile(1, "Delete")');
      writeFileSync(md, THREE.replace("Beta", "On disk"));
      assert.ok(await run('H.until(() => H.state() === "File changed outside")'));
      await run("H.wait(500)");
      assert.deepEqual([filed(), text().includes("On disk")], [ALL, true]);
      await js('H.$("#state").click(); H.$("#keep-drop").click(); H.$("#keep-row .ask .risk").click(); await H.until(() => H.state() === "Saved in s.md" && H.$("#toast button"));');
      assert.deepEqual([await run("H.page()"), filed()], [[["One", "Two", "Three"], ALL], ALL]);
      await js('await H.del(1); await H.until(() => H.state() === "Saved in s.md");');
      assert.deepEqual([parseConcept(text(), "s").diagrams.map((it) => it.key), filed()], [["One", "Three"], ["1 One", "3 Three"]]);
    });
    await served("Codex 1: a new name that the file refuses stays out of the comments file, and a note that needs no new text goes there", async () => {
      await run('H.tile(0, "Rename")');
      await keys("Renamed<CR>");
      writeFileSync(md, THREE.replace("Gamma", "On disk"));
      assert.ok(await run('H.until(() => H.state() === "File changed outside")'));
      await js('await d2Studio.go(1); H.$("#note-text").value = "free"; H.$("#composer").requestSubmit(); await H.wait(900);');
      assert.deepEqual([filed().slice(0, 3), readComments(json)[3]?.text, text().includes("## One")], [ALL, "free", true]);
      assert.equal(await run("H.state()"), "File changed outside");
    });

    for (const [what, start] of [["Discard all changes", 'await d2Studio.act("old"); H.$("#state").click(); H.$("#keep-drop").click(); H.$("#keep-row .ask .risk").click();'], ["Open them", ""]]) await probe(`Codex 3: Undo of “${what}” asks before it drops a newer edit`, async () => {
      if (!start) { await run('d2Studio.act("old")'); writeFileSync(file, pageFrom(THREE.replace("Gamma", "Agent"), NOTES)); await show(); }
      await js(`${start || 'H.$("#state").click(); await H.wait(100); H.$("#older-list button").click();'} await H.until(() => H.$("#toast button")?.textContent === "Undo"); await H.wait(100); H.type("newer"); await H.wait(500); H.press(); await H.wait(500);`);
      assert.deepEqual(await run('[H.one().source.includes("newer"), H.toast(), H.$("#toast button").textContent]'), [true, "You changed the page after that. “Undo” replaces the later changes.", "Undo anyway"]);
      await js("H.press(); await H.wait(600);");
      assert.deepEqual(await run('[H.one().source.includes("newer"), H.one().source.includes("old")]'), [false, Boolean(start)]);
    });
    await probe("Codex 3: Undo of “Discard all changes” right after it needs no question", async () => {
      await js('await d2Studio.act("old"); H.$("#state").click(); H.$("#keep-drop").click(); H.$("#keep-row .ask .risk").click(); await H.until(() => H.$("#toast button")?.textContent === "Undo"); H.press(); await H.wait(600);');
      assert.equal((await run("H.last()"))[0], "old");
    });

    await probe("Codex 9: Play stops when the card of a block, a name, or a new block opens", async () => {
      for (const [open, value] of [['H.write("a", "my draft")', '#writer-text'], ['H.tile(0, "Rename"); H.$("#inline").value = "my draft"', "#inline"], ['H.$("#add-block").click(); H.$("#maker-name").value = "my draft"', "#maker-name"]]) {
        await js(`await d2Studio.goBoard(""); H.$("#play").click(); await H.wait(400); ${open}; await H.wait(2100);`);
        assert.deepEqual(await run(`[H.$("#play").textContent, d2Studio.ui.board, H.$("${value}").checkVisibility() && H.$("${value}").value]`), ["Play", "", "my draft"], open);
        await run('H.$("#writer").hidden || H.$("#writer-cancel").click(); H.$("#writer .ask .risk")?.click(); H.$("#inline").blur()');
      }
    }, STEPS, []);
    await probe("Codex 19: Play stops at Undo", async () => {
      await js('await d2Studio.act("steps.three: {a.label: Fourth}"); H.$("#play").click(); await H.wait(400); H.$("#undo").click(); await H.wait(2200);');
      assert.deepEqual(await run('[H.$("#play").textContent, d2Studio.ui.board, d2Studio.ui.boards]'), ["Play", "", ["", "steps.one", "steps.two"]]);
    }, STEPS, []);

    await probe("Codex 4: two blocks that are added at once on two diagrams both stay", async () => {
      await js('const real = d2Studio.d2.renderSVG.bind(d2Studio.d2); d2Studio.d2.renderSVG = async (...all) => { await H.wait(700); return real(...all); }; H.add("Added"); await H.wait(150); d2Studio.go(1); await H.wait(200); H.add("Important"); await H.wait(2600);');
      assert.deepEqual([await run("H.last()"), await run("H.toast() ?? null")], [["Added", "Important", "c: Gamma"], null]);
    });
    await probe("Codex 4: a second block with one name is still refused", async () => {
      await js('H.add("a"); await H.until(() => H.toast());');
      assert.deepEqual([await run("H.toast()"), (await run("H.last()"))[0]], ["The diagram already has a block with this name.", "a: Alpha"]);
    });

    await probe("Codex 13: Read and the exported page draw a text that the reader left at once", async () => {
      await js('H.type("added: NEWLABEL"); await d2Studio.go(1); await H.wait(700); H.$("#mode-read").click(); await H.wait(300);');
      assert.deepEqual(await run('[decodeURIComponent(H.$("#read figure img").src).includes("NEWLABEL"), decodeURIComponent(d2Studio.doc.diagrams[0].img.src).includes("NEWLABEL")]'), [true, true]);
      await js("await d2Studio.go(0);");
      assert.equal(await js('H.type("last: LASTLABEL"); return (await d2Studio.pageNow()).includes("LASTLABEL");'), true, "also while the sheet still draws it");
    });
    await probe("Codex 14: after a deletion the sheet shows the last text that draws of the diagram that is open now", async () => {
      await js('await d2Studio.go(1); H.type("oops: {"); await H.wait(500); await d2Studio.go(0); await H.del(0); await H.wait(400);');
      assert.deepEqual(await run("[H.one().key, [...d2Studio.ui.places.keys()]]"), ["Two", ["b"]]);
    });
    await probe("Codex 14: a diagram whose text never drew has an empty sheet, not the picture of another one", async () => {
      await js("await d2Studio.go(1); await H.wait(300);");
      assert.deepEqual(await run('[[...d2Studio.ui.places.keys()], H.all("#pic [data-block]").length, H.$("#banner").hidden, H.$("#banner").textContent.includes("last text")]'), [[], 0, false, false]);
    }, `# T\n\n## One\n\n${block("a")}\n## Two\n\n${block("b: {")}`, []);
    await probe("Codex 15: Connect ends when another diagram or another board opens", async () => {
      for (const away of ["d2Studio.go(1)", 'd2Studio.go(0).then(() => d2Studio.goBoard("steps.one"))']) {
        await js(`await d2Studio.go(0); d2Studio.select("a"); H.$('#quick [title^=Connect]').click(); await ${away}; H.$("#pic [data-block]").focus();`);
        await keys("<CR>");
        await run("H.wait(400)");
        assert.deepEqual([await run("d2Studio.ui.linking"), await run('H.one().source.includes("->")')], [null, false], away);
      }
    }, `${STEPS}\n## Two\n\n${block("b: Beta")}`, []);

    await probe("Codex 6: Undo in Read shows the diagram that came back, and an open text stays under its heading", async () => {
      await js('await H.del(1); H.$("#mode-read").click(); await H.wait(400); H.all("#read .edit")[1].click(); H.$(".editing textarea").value = "## Changed"; H.$("#open-palette").focus();');
      await keys("<D-k>undo<CR>");
      await run("H.wait(500)");
      assert.deepEqual([await run("H.page()"), await run("H.shown()")], [[["One", "Two", "Changed"], ["1 One", "2 Two", "3 Changed"]], ["One", "Two", "Changed"]]);
      assert.equal(await run('H.all("#read .edit")[1].click(), H.$(".editing textarea").value'), "## Two");
    });
    await probe("Codex 6: the Undo of the message does the same in Read", async () => {
      await js('await H.del(1); H.$("#mode-read").click(); await H.wait(400); H.press(); await H.wait(500);');
      assert.deepEqual(await run("H.shown()"), ["One", "Two", "Three"]);
    });
    await probe("Codex 10: Undo of a deletion leaves the open card with its words, and the way to the diagram asks first", async () => {
      await js('await H.del(0); await d2Studio.go(1); H.write("c", "my draft"); H.press(); await H.wait(400);');
      assert.deepEqual(await run('[H.one().key, H.$("#writer").hidden, H.$("#writer-text").value, H.asks() ?? null, H.page()[0]]'), ["Three", false, "my draft", null, ["One", "Two", "Three"]]);
      await js("H.press(); await H.wait(300);");
      assert.deepEqual(await run('[H.one().key, H.$("#writer-text").value, H.asks()]'), ["Three", "my draft", "Discard your changes?"], "“Open it” would close the card");
      await js('H.$("#writer .ask .risk").click(); await d2Studio.go(2); await d2Studio.act("two"); await d2Studio.undo(); await d2Studio.act("new"); await d2Studio.go(0); H.write("a", "my draft"); H.press(); await H.wait(300);');
      assert.deepEqual(await run('[H.one().key, H.$("#writer-text").value, H.asks()]'), ["One", "my draft", "Discard your changes?"], "“Bring it back” of another diagram too");
    });
    await probe("Codex 10: Undo of a new diagram asks about the words in its card and in its notes", async () => {
      await js('H.$(".tile.add").click(); H.$("#gallery-list button").click(); await H.until(() => H.page()[0].length === 4 && H.$("#toast button")); await H.wait(300); await d2Studio.act("fresh"); H.write("fresh", "my draft"); H.press(); await H.wait(200);');
      assert.deepEqual(await run("[H.page()[0].length, H.asks()]"), [4, "Discard your changes?"]);
    });
    await probe("Codex 11: Redo does not delete a diagram that holds a draft", async () => {
      await js('await H.del(1); await d2Studio.undo(); await d2Studio.go(1); H.reply("my draft"); await d2Studio.go(0); await d2Studio.redo(); await H.wait(300);');
      assert.deepEqual(await run("[H.page()[0], H.one().at, H.toast()]"), [["One", "Two", "Three"], 0, "You are still writing in a note on “Two”. Save or cancel it first."]);
      await js('await d2Studio.go(1); H.$(".edit-note .primary").click(); await d2Studio.go(0); await d2Studio.redo(); await H.wait(300);');
      assert.deepEqual(await run("H.page()[0]"), ["One", "Three"]);
      await run("d2Studio.undo()");
      assert.equal(await run("d2Studio.doc.comments[1].replies[0].text"), "my draft");
    });
    await probe("Codex 16: Redo of a deletion that another history made first says so, and each Undo works", async () => {
      await js("await H.del(1); await d2Studio.undo(); await d2Studio.go(2); await H.del(1); await d2Studio.go(0); await d2Studio.redo(); await H.wait(200);");
      assert.deepEqual(await run("[H.page()[0], H.toast()]"), [["One", "Three"], "“Two” is already deleted"]);
      await js("await d2Studio.undo();");
      assert.deepEqual(await run("H.page()[0]"), ["One", "Three"], "this history did not delete it");
      await js("await d2Studio.go(1); await d2Studio.undo();");
      assert.deepEqual(await run("H.page()"), [["One", "Two", "Three"], ALL]);
      await js("await d2Studio.go(0); await d2Studio.redo();");
      assert.deepEqual(await run("H.page()[0]"), ["One", "Three"]);
      await js("await d2Studio.undo();");
      assert.deepEqual(await run("H.page()"), [["One", "Two", "Three"], ALL]);
    });

    await probe("Codex 12: a new name changes the heading and not an example in a code block", async () => {
      await run('H.tile(0, "Rename")');
      await keys("Updated<CR>");
      assert.deepEqual(await run("[H.page()[0], d2Studio.doc.prose[0]]"), [["Updated"], "# T\n\n## Updated\n\n```text\n## One\n```\n\n"]);
    }, `# T\n\n## One\n\n\`\`\`text\n## One\n\`\`\`\n\n${block("a")}`, []);
    await probe("Codex 18: a block whose id is a word of D2 is deleted, joined, and annotated as a block", async () => {
      await js(`d2Studio.select("shape"); H.$("#note-text").value = "why"; H.$("#composer").requestSubmit(); H.$('#quick [title^=Connect]').click(); H.$('[data-block="x"]').focus();`);
      await keys("<CR>");
      await run("H.wait(500)");
      assert.deepEqual([(await run("H.last()"))[0], await run('H.all(".pin").length')], ['"shape" -> x', 1]);
      await js('H.$("#inline").blur(); d2Studio.select("shape"); H.$("#quick .danger").click(); await H.wait(500);');
      assert.deepEqual([(await run("H.last()"))[0], await run("[...d2Studio.ui.places.keys()]")], ['"shape": null', ["x"]]);
    }, `# T\n\n## One\n\n${block('"shape": Server\nx')}`, []);
    await probe("Codex 20: a block with parentheses in its id has the menu and the card of a block", async () => {
      const titles = (id) => run(`d2Studio.select(${JSON.stringify(id)}), H.all("#quick button").map((it) => it.title)`);
      const own = await titles('"API (prod)"'), arrow = await titles('("API (prod)" -> x)[0]');
      assert.deepEqual([own.includes("Shape"), own.includes("Fill"), own.includes("Arrowhead"), arrow.includes("Arrowhead"), arrow.includes("Shape")], [true, true, false, true, false]);
      await run(`d2Studio.select('"API (prod)"'), H.$("#quick .label").click()`);
      assert.deepEqual(await run('[H.$("#writer").hidden, H.$("#inline").hidden]'), [false, true]);
    }, `# T\n\n## One\n\n${block('"API (prod)": Server\nx\n"API (prod)" -> x')}`, []);
    await probe("Codex 7: an arrow that the text cannot tell from its twin takes no change from the mouse, and the page says why", async () => {
      const before = await run("H.one().source"), id = "(a -> b)[0]";
      await run(`d2Studio.ui.places.get(${JSON.stringify(id)}).unsure = true`); // the mark of placesOf in page-lib.js, whose own tests say when it comes
      for (const press of ['H.$("#quick .danger").click()', "H.$('#quick [title=Color]').click()", 'H.$("#quick .label").click()']) {
        await run(`H.$("#toast").replaceChildren(), d2Studio.select(${JSON.stringify(id)}), ${press}, H.wait(300)`);
        assert.deepEqual([await run("H.one().source === " + JSON.stringify(before)), await run('H.$("#inline").hidden'), /cannot tell this one/.test(await run("H.toast()"))], [true, true, true], press);
      }
    }, `# T\n\n## One\n\n${block("a\nb\na -> b")}`, []);
    await probe("Gemini 7: the heading stays for the second diagram under it when the first one is deleted", async () => {
      const before = await run("[H.page(), d2Studio.doc.prose]");
      await run("H.del(0)");
      assert.deepEqual(await run("H.page()"), [["Shared", "Other"], ["2 Shared"]]);
      await run("d2Studio.undo()");
      assert.deepEqual(await run("[H.page(), d2Studio.doc.prose]"), before);
    }, `# T\n\n## Shared\n\n${block("a")}\n${block("b")}\n## Other\n\n${block("c")}`, [note("1", "Shared"), note("2", "Shared (2)")]);
  } finally {
    await page.close();
    rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 100});
  }
});
