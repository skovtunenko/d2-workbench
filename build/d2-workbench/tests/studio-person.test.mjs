// What a reviewer found wrong on 2026-12-25 while using the studio as a person, in headless Chrome: each case is one defect or one way that was missing.
// Run from the repository root:
//   node --test build/**/d2-workbench/tests/studio-person.test.mjs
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
const {dataFor, dataOf, pageOf} = await import(skillUrl("scripts/lib/page.mjs"));
const {startServer} = await import(skillUrl("scripts/lib/serve.mjs"));

const SET = settingsBlock(), block = (text) => `\`\`\`d2\n${text}\`\`\`\n`;
const STAMPEDE = readFileSync(new URL("cache-stampede.md", import.meta.url), "utf8");
const pageFrom = (markdown, comments = []) => pageOf(dataFor(parseConcept(markdown, "c"), {name: "c", comments}));
const note = (id, diagram, block = "") => ({id, diagram, block, label: block, text: `on ${diagram}`, at: "2026-12-25T00:00:00.000Z"});
const READY = "globalThis.d2Studio && document.querySelector('#pic [data-block]')";
const HELPERS = `globalThis.H = {errors: [], $: (text) => document.querySelector(text), all: (text) => [...document.querySelectorAll(text)], wait: (ms) => new Promise((done) => setTimeout(done, ms)), one: () => d2Studio.doc.diagrams[d2Studio.ui.n],
  async until(ready) { for (let i = 0; i < 250 && !ready(); i++) await H.wait(30); return Boolean(ready()); }, state: () => H.$("#state-text").textContent, keysOf: () => d2Studio.doc.diagrams.map((it) => it.key),
  menu(id, title) { d2Studio.select(id); const button = H.$('#quick [title^="' + title + '"]'); if (!button) return null; if (button.ariaPressed !== "true") button.click(); return H.on(".menu button").length ? H.on(".menu button") : null; },
  on: (text) => H.all("#quick " + text).map((it) => ({name: it.title || it.textContent, on: it.ariaPressed === "true"})), pressed: (id, title) => H.menu(id, title)?.filter((it) => it.on).map((it) => it.name),
  tile: (n, title) => H.all("#film .cell")[n].querySelector('[title="' + title + '"]').click(), toast: () => H.$("#toast").firstChild?.textContent, undo: () => H.$("#toast button").click(),
  /** The page as its reader sees it: the diagrams, the texts, and the notes. */
  page: () => ({keys: H.keysOf(), prose: d2Studio.doc.prose, notes: d2Studio.doc.comments.map((it) => [it.id, it.diagram]), state: H.state()})};
  addEventListener("error", (event) => H.errors.push(event.message)); addEventListener("unhandledrejection", (event) => H.errors.push(String(event.reason?.stack ?? event.reason))); void 0`;

test("the studio as a person uses it", {timeout: 240_000, skip}, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "d2-person-test-")), file = join(dir, "c.html"), url = pathToFileURL(file).href;
  writeFileSync(file, pageFrom(`# T\n\n${block("a\n")}`));
  const page = await open(url, dir, READY, "1440,900"), {run, keys} = page;
  const show = async (html, to = url) => { if (html) writeFileSync(file, html); await run("globalThis.onbeforeunload = null"); await page.go(to); await run(HELPERS); };
  const probe = (name, markdown, check, comments) => t.test(name, async () => { await run("localStorage.clear()"); await show(pageFrom(markdown, comments)); await check(); assert.deepEqual(await run("H.errors"), []); });
  try {
    await probe("the page to read has every board, below its diagram and under its name", STAMPEDE, async () => {
      const read = await run(`(async () => { const page = new DOMParser().parseFromString(await d2Studio.pageNow(), "text/html"), figures = [...page.querySelectorAll("#read > figure")], last = figures.at(-1);
        return {count: figures.length, names: figures.map((it) => it.querySelector("figcaption")?.textContent ?? ""), after: last.previousElementSibling === figures.at(-2), before: last.nextElementSibling.textContent.trim().startsWith("Источники"), alt: last.querySelector("img").alt, svg: decodeURIComponent(last.querySelector("img").src)}; })()`);
      assert.deepEqual([read.count, read.names, read.after, read.before, read.alt], [6, ["", "", "", "", "", "layersapp"], true, true, "Diagram: Где стоит защита, app"]);
      assert.match(read.svg, /singleflight\.Group/);
    });

    const ALL = ["rectangle", "square", "page", "parallelogram", "document", "cylinder", "queue", "package", "step", "callout", "stored-data", "person", "c4-person", "diamond", "oval", "circle", "hexagon", "cloud", "text", "code", "class", "sql-table", "sequence diagram", "hierarchy", "sequence-diagram-checkpoint", "edge-group", "actor-group", "actor"];
    const SEQUENCE = `${SET}layout: sequence\na: A\nb: B\nlone\nheld\nheld.memo\ng: {\n  shape: edge-group\n  a -> b\n  h: {shape: edge-group; b -> a}\n}\nteam: {\n  shape: actor-group\n  m; l\n  sub: {shape: actor-group; k}\n}\na -> b: one\nb.span\na -> b.span\nb.note\nb.again: {shape: actor}\nb.deep\nb.deep.in\nteam.m -> a\n`;
    await probe("in a sequence the menus offer the shapes that D2 takes in that place, and no other one", `# T\n\n${block(SEQUENCE)}`, async () => {
      for (const id of ["a", "lone", "held", "held.memo", "g", "team", "team.m", "team.l", "g.h", "team.sub", "b.span", "b.note", "b.again", "b.deep", "b.deep.in"]) {
        const {offers, takes} = await run(`(async () => { const list = H.menu(${JSON.stringify(id)}, "Shape")?.map((it) => it.name) ?? [], line = {"sequence diagram": "layout: sequence", hierarchy: "layout: hierarchical"}, takes = [];
          for (const name of ${JSON.stringify(ALL)}) if (await d2Studio.d2.compile(H.one().source + ${JSON.stringify(id)} + "." + (line[name] ?? "shape: " + name) + "\\n").then(() => true, () => false)) takes.push(name);
          return {offers: list, takes}; })()`);
        // D2 also takes a table for a span that holds another one, and makes a row of the inner one: the menu does not offer that loss
        assert.deepEqual(offers, id === "b.deep" ? takes.filter((name) => !["class", "sql-table"].includes(name)) : takes, id);
      }
      const made = await run(`(() => { H.$("#add-block").click(); return H.all("#maker-shapes .glyph").map((it) => it.title); })()`);
      const refused = await run(`(async () => { const out = []; for (const name of ${JSON.stringify(made)}) await d2Studio.d2.compile(H.one().source + "new\\nnew.shape: " + name + "\\n").catch(() => out.push(name)); return out; })()`);
      assert.deepEqual([made.length, refused], [25, []], "a new block too");
      assert.equal(await run(`d2Studio.select("a"), Boolean(H.$('#quick [title^="Add a port"]'))`), false, "a sequence takes no port");
    });

    const SHAPES = `${SET}c: C {shape: circle}\ns: S {shape: square}\no: O {shape: oval}\nin: I {layout: hierarchical; x -> y}\np: P {q: Q {shape: port {side: left}}}\nr: R {q: Q {shape: port}}\n`;
    await probe("the menus mark what the text says, also in braces, and Markdown keeps a circle", `# T\n\n${block(SHAPES)}`, async () => {
      assert.deepEqual(await run('[["c", "Shape"], ["s", "Shape"], ["o", "Shape"], ["in", "Shape"], ["p.q", "Side"], ["r.q", "Side"]].map(([id, title]) => H.pressed(id, title))'), [["circle"], ["square"], ["oval"], ["rectangle", "hierarchy"], ["left"], ["auto"]]);
      await run(`d2Studio.select("c"); H.$("#quick .label").click(); H.$('#writer-kind [value="md"]').click(); H.$("#writer").requestSubmit(); H.until(() => H.one().source.includes("c.label"))`);
      assert.match(await run("H.one().source"), /\nc\.shape: circle\n$/);
    });

    await probe("Style shows and changes the direction of the open board", `# T\n\n${block(`${SET}direction: down\na\nlayers: {\n  app: {\n    direction: right\n    x -> y\n    x; y\n  }\n  bare: {z}\n}\n`)}`, async () => {
      const way = (board) => run(`(async () => { ${board === undefined ? "" : `await d2Studio.goBoard(${JSON.stringify(board)});`} return [H.all("#direction [aria-pressed=true]").map((it) => it.value).join(), d2Studio.ui.way]; })()`);
      assert.deepEqual([await way(""), await way("layers.app"), await way("layers.bare")], [["down", "down"], ["right", "right"], ["down", "down"]]);
      await way("layers.app");
      await run(`H.$('#direction [value="up"]').click(); H.until(() => d2Studio.ui.way === "up")`);
      assert.deepEqual([await way(), await way("")], [["up", "up"], ["down", "down"]]);
    });

    const THREE = `# T\n\nIntro.\n\n## One\n\n${block(`${SET}a\n`)}\n## Two\n\nWords.\n\n${block(`${SET}b\n`)}\n## Three\n\n${block(`${SET}c\n`)}\nEnd.\n`, NOTES = [note("1", "One"), note("2", "Two", "b"), note("3", "Three"), note("4", "Two")];
    const HISTORY = `(H.$("#open-history").click(), H.wait(200).then(() => H.all("#history-list .what").map((it) => it.textContent)))`;
    await probe("a diagram is deleted with its notes, and Undo brings back all of it", THREE, async () => {
      const before = await run("H.page()"), away = {keys: ["One", "Three"], prose: [before.prose[0], "\n\n## Two\n\nWords.\n\n## Three\n\n", before.prose[3]], notes: [["1", "One"], ["3", "Three"]], state: "Kept in this browser"};
      assert.equal(before.state, "No changes");
      await run('d2Studio.go(1).then(() => { H.tile(1, "Delete diagram"); return H.until(() => d2Studio.ui.places.has("c")); })');
      assert.deepEqual(await run("H.page()"), away);
      assert.equal(await run("H.toast()"), "“Two” and 2 notes on it are deleted");
      assert.match(await run("d2Studio.reviewNow()"), /The reader deleted 1 diagram: "Two"\./);
      assert.deepEqual(await run('H.$("#toast").replaceChildren(), H.all("#keep-list strong").map((it) => it.textContent)'), ["1 diagram deleted", "Text edited", "2 notes"]);
      await run('H.$("#stage").focus()');
      await keys("<D-z>");
      assert.ok(await run("H.until(() => H.keysOf().length === 3)"));
      assert.deepEqual(await run("H.page()"), before, "the texts, the notes in their order, and no change left");
      await run("d2Studio.redo()");
      assert.deepEqual(await run("H.page()"), away);
      assert.deepEqual(await run(HISTORY), ["The text as it was built", "Deleted “Two”"]);
      await run('H.$("#history").hidePopover()');
      // a reload and a saved copy keep it deleted, and the page still knows the text that it was built with
      await show();
      assert.deepEqual(await run("H.page()"), away);
      const saved = dataOf(await run("d2Studio.studioNow()"));
      assert.deepEqual(saved.gone, [{n: 1, built: `${SET}b\n`}]);
      await show(pageOf(saved));
      assert.deepEqual(await run("H.page()"), {...away, state: "Saved in file"});
      await run('H.$("#state").click(); H.$("#keep-drop").click(); H.$("#keep-row .ask .risk").click(); H.until(() => H.keysOf().length === 3)');
      assert.deepEqual(await run("H.page()"), {...before, state: "Kept in this browser"}, "Discard brings it back too");
    }, NOTES);

    await probe("the text that changed around a deleted diagram stays when it comes back", THREE, async () => {
      const back = async (n, change) => {
        await run(`d2Studio.go(${n}).then(() => H.tile(${n}, "Delete diagram")).then(() => H.wait(300))`);
        await run(`d2Studio.doc.prose[${n}] = d2Studio.doc.prose[${n}]${change}; H.undo(); H.until(() => H.keysOf().length === 3)`);
        const out = await run("[d2Studio.doc.prose, H.keysOf()]");
        await show();
        await run("localStorage.clear()");
        await show();
        return out;
      };
      const [prose] = await run("[d2Studio.doc.prose]"), names = ["One", "Two", "Three"];
      assert.deepEqual(await back(0, '.replace("Words.", "Mine.")'), [prose.with(1, "\n\n## Two\n\nMine.\n\n"), names]);
      assert.deepEqual(await back(1, '.replace("Words.", "Mine.")'), [prose.with(1, "\n\n## Two\n\nMine.\n\n"), names]);
      assert.deepEqual(await back(2, '.replace("End.", "Mine.")'), [prose.with(3, "\n\nMine.\n"), names]);
      assert.deepEqual(await back(0, '.replace("Intro.", "Mine.").replace("Words.", "Mine.")'), [["## One\n\n", "\n\n# T\n\nMine.\n\n## Two\n\nMine.\n\n", ...prose.slice(2)], names], "both parts changed: no word is lost");
    });

    await probe("two diagrams that left in turn come back to their places, whatever the order", THREE, async () => {
      const before = await run("H.page()");
      await run('d2Studio.go(0).then(() => H.tile(1, "Delete diagram")).then(() => H.wait(200)).then(() => d2Studio.go(1)).then(() => H.tile(0, "Delete diagram")).then(() => H.wait(200)).then(() => d2Studio.undo())'); // One leaves last and holds the step of Two
      assert.deepEqual(await run("H.keysOf()"), ["One", "Three"]);
      await run("d2Studio.go(0).then(() => d2Studio.undo())");
      assert.deepEqual(await run("H.page()"), before);
      // the steps are on two diagrams: the first one goes back first
      await run('d2Studio.go(2).then(() => H.tile(0, "Delete diagram")).then(() => H.wait(200)).then(() => d2Studio.act("later")).then(() => d2Studio.go(0)).then(() => H.tile(1, "Delete diagram")).then(() => H.wait(300))');
      assert.deepEqual(await run("H.keysOf()"), ["Two"]);
      await run("d2Studio.undo()");
      assert.deepEqual(await run("H.keysOf()"), ["Two", "Three"]);
      await run("d2Studio.go(1).then(() => d2Studio.jump(0))");
      assert.deepEqual(await run("H.page()"), before);
    }, NOTES);

    await probe("an edit after Undo, and the way back to the later steps, lose no diagram", THREE, async () => {
      await run('d2Studio.go(0).then(() => d2Studio.act("x")).then(() => d2Studio.undo()).then(() => H.tile(1, "Delete diagram")).then(() => H.wait(300))'); // the deletion takes the place of the step "x"
      assert.deepEqual(await run("H.keysOf()"), ["One", "Three"]);
      await run('H.$("#open-history").click(); H.$("#history-back button").click(); H.until(() => H.keysOf().length === 3)');
      assert.deepEqual(await run("H.keysOf()"), ["One", "Two", "Three"]);
      await run('H.wait(200).then(() => H.$("#history-back button").click()); H.until(() => H.keysOf().length === 2)');
      assert.deepEqual(await run("H.keysOf()"), ["One", "Three"]);
    });

    await probe("the only diagram of the page can go and come back, also when the message is gone", `# T\n\n## One\n\n${block(`${SET}a\n`)}`, async () => {
      const before = await run("H.page()");
      await run('H.tile(0, "Delete diagram"); H.wait(300)');
      assert.deepEqual(await run('[H.keysOf(), d2Studio.doc.prose, H.$("#app").dataset.mode]'), [[], ["# T\n"], "read"]);
      await run('H.$("#toast").replaceChildren()');
      await keys("<D-k>");
      await keys("bring back<CR>");
      assert.ok(await run("H.until(() => d2Studio.ui.places.has('a'))"));
      assert.deepEqual(await run("H.page()"), before);
    }, [note("1", "One")]);

    await probe("a deleted diagram stays deleted on a page that is built again, unless the agent changed it", THREE, async () => {
      await run('d2Studio.go(0).then(() => H.tile(1, "Delete diagram")).then(() => H.wait(300))');
      for (const [next, names] of [[THREE.replace("Intro.", "New."), ["One", "Three"]], [THREE.replace("\nb\n", "\nb\nagent\n"), ["One", "Two", "Three"]]]) {
        await show(pageFrom(next, NOTES));
        await run(`H.until(() => H.$("#toast button")).then(() => H.$("#state").click()).then(() => H.wait(100)).then(() => H.$("#older-list button").click()).then(() => H.wait(500))`);
        assert.deepEqual(await run("H.keysOf()"), names);
        assert.deepEqual(await run("d2Studio.doc.diagrams.map((it) => it.source.trim().split('\\n').at(-1))"), names.length === 2 ? ["a", "c"] : ["a", "agent", "c"]);
        if (names.length === 2) assert.match((await run("d2Studio.doc.prose"))[0], /New\./);
      }
    }, NOTES);

    await probe("a diagram gets a new name, and its notes stay with it", THREE, async () => {
      const before = await run("H.page()");
      await run('H.tile(1, "Rename diagram"); H.until(() => !H.$("#inline").hidden && document.activeElement === H.$("#inline"))');
      assert.equal(await run('H.$("#inline").value'), "Two");
      await keys("Queue $&<CR>");
      assert.deepEqual(await run("H.page()"), {...before, keys: ["One", "Queue $&", "Three"], prose: before.prose.with(1, before.prose[1].replace("Two", () => "Queue $&")), notes: [["1", "One"], ["2", "Queue $&"], ["3", "Three"], ["4", "Queue $&"]], state: "Kept in this browser"});
      await run("H.undo()");
      assert.deepEqual(await run("H.page()"), before);
    }, NOTES);
    await probe("a new name leaves the title of the page", `# T\n\n${block(`${SET}a\n`)}`, async () => {
      await run('H.tile(0, "Rename diagram"); H.until(() => document.activeElement === H.$("#inline"))');
      await keys("Cache<CR>");
      assert.deepEqual(await run('[H.keysOf(), d2Studio.doc.prose[0], H.$("#doc-title").textContent]'), [["Cache"], "# T\n\n## Cache\n\n", "T"]);
    });

    const ABOUT = `${SET}cache: Cache\ndb\ncache -> db: reads\ncache -> db: writes\ncache.style.fill: "#FFF4CC"\ncache.shape: cylinder\ncache.label: Store\ncache.part\n(cache -> db)[1].style.animated: true\nbox: {\n  cache\n}\n`, rowOf = (text) => ABOUT.split("\n").indexOf(text);
    await probe("each statement about the selection has its line to the sheet, beside the sheet and under it", `# T\n\n${block(ABOUT)}`, async () => {
      // the first row of the text that a band stands on, for each lead of the selection
      const leads = (id) => run(`d2Studio.select(${JSON.stringify(id)}); H.wait(200).then(() => d2Studio.ui.leads.filter((it) => it.kind === "own").map((it) => H.one().editor.lineAt(it.y)))`), bands = () => run('H.all("#bands .band.own").length'), drawn = () => run('H.all("#leaders path.lead.own").length');
      assert.deepEqual([await leads("cache"), await bands(), await drawn()], [[rowOf("cache: Cache"), rowOf('cache.style.fill: "#FFF4CC"')], 4, 2], "lines that follow one another have one lead");
      assert.deepEqual(await run('H.all("#bands .band.own").map((it) => { const box = it.getBoundingClientRect(); return H.one().editor.lineAt(box.top + box.height / 2); })'), ["cache: Cache", 'cache.style.fill: "#FFF4CC"', "cache.shape: cylinder", "cache.label: Store"].map(rowOf), "each band stands on its line");
      assert.deepEqual([await leads("(cache -> db)[1]"), await bands()], [[rowOf("cache -> db: writes"), rowOf("(cache -> db)[1].style.animated: true")], 2]);
      assert.deepEqual([await leads("(cache -> db)[0]"), await bands()], [[rowOf("cache -> db: reads")], 1]);
      await run('H.$("#turn").click(); H.wait(300)');
      assert.equal((await leads("cache")).length > 0 && await drawn() > 0, true, "the text under the sheet");
      assert.deepEqual(await run('(() => { const edge = H.$("#stage").getBoundingClientRect().bottom; return d2Studio.ui.leads.every((it) => it.y > edge && it.x > 0 && it.x < innerWidth); })()'), true);
      await run('H.$("#turn").click()');
    });

    const STEPS = `${SET}direction: right\na: A\nb: B\na -> b\nsteps: {\n  one: {a.style.stroke-width: 4}\n  two: {b.style.stroke-width: 4}\n}\n`;
    await probe("Play shows the steps in turn and stops at the last one, at a tab, and at Escape", `# T\n\n${block(STEPS)}\n## L\n\n${block(`${SET}a\nlayers: {\n  in: {x}\n}\n`)}`, async () => {
      await run('globalThis.seen = []; new MutationObserver(() => { if (seen.at(-1) !== d2Studio.ui.board) seen.push(d2Studio.ui.board); }).observe(H.$("#boards"), {childList: true, subtree: true})');
      const label = () => run('H.$("#play")?.textContent ?? null'), start = () => run('seen.length = 0; H.$("#play").focus(); H.$("#play").click(); H.until(() => seen.at(-1) === "steps.one")');
      assert.equal(await label(), "Play");
      await start();
      assert.deepEqual([await label(), await run("document.activeElement.id")], ["Stop", "play"], "the key focus stays on the button");
      assert.ok(await run('H.until(() => H.$("#play").textContent === "Play")'));
      assert.deepEqual(await run("seen"), ["", "steps.one", "steps.two"]);
      await start();
      await run('H.$("#stage").focus()');
      await keys("<Esc>");
      assert.deepEqual([await label(), await run("H.wait(2300).then(() => d2Studio.ui.board)")], ["Play", "steps.one"]);
      await start();
      await run('H.$("#boards button").click(); H.wait(2300)');
      assert.deepEqual([await label(), await run("d2Studio.ui.board")], ["Play", ""]);
      await page.send("Emulation.setEmulatedMedia", {features: [{name: "prefers-reduced-motion", value: "reduce"}]});
      await start();
      assert.equal(await run("d2Studio.ui.motion"), false, "a press plays also where the system asks for less motion");
      await page.send("Emulation.setEmulatedMedia", {features: []});
      await run("d2Studio.go(1).then(() => H.wait(2300))");
      assert.deepEqual([await label(), await run("[d2Studio.ui.n, d2Studio.ui.board]")], [null, [1, ""]], "layers are places, not moments");
    });

    await t.test("the page of the local server: the review follows what is not in the file, and a deleted diagram leaves the file", async () => {
      const md = join(dir, "s.md"), text = () => readFileSync(md, "utf8");
      writeFileSync(md, THREE);
      const server = await startServer(md);
      try {
        await show(null, server.url);
        const review = () => run('H.$("#review").disabled');
        assert.equal(await review(), true);
        await run('d2Studio.act("mine"); H.until(() => H.state() === "Saved in s.md" && d2Studio.doc.diagrams[0].built.includes("mine"))');
        assert.equal(await review(), true, "the change is in the file: the review would hold no change");
        await run('H.$("#note-text").value = "why?"; H.$("#composer").requestSubmit(); H.$("#who-skip").click(); H.until(() => H.state() === "Saved in s.md")');
        assert.equal(await review(), false);
        const before = text();
        await run('H.tile(0, "Delete diagram"); H.wait(100).then(() => H.until(() => H.state() === "Saved in s.md"))');
        assert.deepEqual([parseConcept(text(), "s").diagrams.map((it) => it.key), readComments(join(dir, "s.comments.json"))], [["Two", "Three"], []]);
        assert.deepEqual(await run("[d2Studio.doc.gone, d2Studio.doc.comments]"), [[], []], "the file is the page now");
        await run('H.undo(); H.wait(100).then(() => H.until(() => H.state() === "Saved in s.md"))');
        assert.deepEqual([text(), readComments(join(dir, "s.comments.json")).map((it) => it.text)], [before, ["why?"]]);
        assert.deepEqual(await run("H.errors"), []);
      } finally { await server.close(); }
    });
  } finally {
    await page.close();
    rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 100});
  }
});
