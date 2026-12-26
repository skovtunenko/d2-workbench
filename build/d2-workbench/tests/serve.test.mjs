// The studio as a page of the local server, in headless Chrome: what the reader changes reaches the two files, and what changes in the files reaches the page.
// Then the page as a file: what the reader does with the text between the diagrams, and the command `look`.
// Run from the repository root:
//   node --test build/**/d2-workbench/tests/serve.test.mjs
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {pathToFileURL} from "node:url";
import {missing, open, skip} from "./chrome-page.mjs";
import {SKILL, skillUrl} from "./skill-path.mjs";
const {parseConcept, readComments} = await import(skillUrl("scripts/lib/concept.mjs"));
const {BLANK, settingsBlock, settingsOf} = await import(skillUrl("assets/page-lib.js"));
const {dataFor, dataOf, pageOf} = await import(skillUrl("scripts/lib/page.mjs"));
const {startServer} = await import(skillUrl("scripts/lib/serve.mjs"));

const COMMAND = join(SKILL, "scripts/workbench.mjs");
const MD = "---\nlang: en\n---\n\n# Title\n\nWords.\n\n## One\n\n```d2\na; b; a -> b\n```\n\n## Two\n\n```d2\nc\n```\n\nEnd.\n";
const READY = "globalThis.d2Studio && document.querySelector('#pic [data-block]')";
const HELPERS = `globalThis.H = {errors: [], $: (text) => document.querySelector(text), wait: (ms) => new Promise((done) => setTimeout(done, ms)), state: () => H.$("#state-text").textContent,
  named: (text, scope = document) => [...scope.querySelectorAll("button")].find((it) => it.textContent.trim() === text && it.checkVisibility()),
  async type(n, text) { if (d2Studio.ui.n !== n) await d2Studio.go(n); d2Studio.doc.diagrams[n].editor.replace(text); },
  async words(n, change) { H.$("#mode-read").click(); await H.wait(400); const box = document.querySelectorAll("#read .prose")[n]; box.querySelector(".edit").click(); const area = box.querySelector("textarea"); area.value = change(area.value); area.dispatchEvent(new Event("input", {bubbles: true})); box.querySelector(".md .primary").click(); },
  note(text) { if (H.$("#app").dataset.notes === "off") H.$("#toggle-notes").click(); H.$("#note-text").value = text; H.$("#composer").requestSubmit(); if (H.$("#who").checkVisibility()) { H.$("#who-name").value = "Anna"; H.$("#who").requestSubmit(); } }};
  addEventListener("error", (event) => H.errors.push(event.message)); addEventListener("unhandledrejection", (event) => H.errors.push(String(event.reason?.stack ?? event.reason))); void 0`;
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
/** Waits for a condition, here or on the page, and says what did not come. */
const until = async (what, ready) => { for (let i = 0; i < 160; i++) { if (await ready()) return; await pause(50); } assert.fail(`did not come: ${what}`); };

test("browser tests run where they are required", {skip}, () => assert.equal(missing, false));

test("the page of the local server and the two files hold the same", {timeout: 120_000, skip}, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "d2-serve-test-")), file = join(dir, "c.md"), notes = join(dir, "c.comments.json"), text = () => readFileSync(file, "utf8");
  writeFileSync(file, MD);
  const {url, close} = await startServer(file);
  let page;
  try {
    page = await open(url, dir, READY, "1440,900");
    const {run} = page, on = (what) => until(what, () => run(`Boolean(${what})`)), saved = () => on('H.state() === "Saved in c.md"');
    await run(HELPERS);

    await t.test("a page that nobody changed writes nothing and says where it saves", async () => {
      assert.equal(await run("H.state()"), "Saved in c.md");
      assert.equal(await run('H.$("#state").title.includes("c.comments.json")'), true);
      await pause(500);
      assert.deepEqual([text(), existsSync(notes)], [MD, false]);
      // a long name of the file does not push the buttons off the bar
      assert.deepEqual(await run('(() => { const text = H.$("#state-text"), was = text.textContent; text.textContent = was + "-long".repeat(60); const wide = [H.$("#top").scrollWidth <= innerWidth, H.$("#state").getBoundingClientRect().right <= H.$("#open-export").getBoundingClientRect().left]; text.textContent = was; return wide; })()'), [true, true]);
    });
    await t.test("a diagram, also with a block that nobody declared, and its last text that draws", async () => {
      await run('H.type(0, "a; b; a -> b; a -> ghost\\n")');
      await until("the text in the file", () => text() === MD.replace("a; b; a -> b", "a; b; a -> b; a -> ghost"));
      await saved();
      assert.equal(await run('H.$("#loose").hidden'), false, "the block has its warning");
      await run('H.type(0, "a; b; a -> {\\n")');
      await on('H.state() === "Not saved yet"');
      assert.ok(text().includes("a -> ghost"), "the file keeps the last text that draws");
      assert.equal(await run('dispatchEvent(new Event("beforeunload", {cancelable: true}))'), false, "the browser asks before the tab goes");
      // the reader goes on to another diagram: the broken one still waits, and the other one is saved
      await run('H.type(1, "c; d\\n")');
      await until("the second diagram", () => text().includes("c; d\n"));
      assert.ok(text().includes("a -> ghost"));
      await run('H.type(0, "a; b; a -> b\\n")');
      await saved();
      assert.equal(text(), MD.replace("```d2\nc\n", "```d2\nc; d\n"));
    });
    await t.test("notes with replies go to the comments file", async () => {
      await run('d2Studio.select("a"); H.note("Why?")');
      await until("the note", () => existsSync(notes) && readComments(notes)[0]?.by === "Anna");
      await run('H.$("#note-list [data-do=reply]").click(); H.$(".edit-note textarea").value = "Because"; H.named("Reply", H.$(".edit-note")).click()');
      await until("the reply", () => readComments(notes)[0].replies?.[0].text === "Because");
      const [{text: words, block, diagram, replies: [{by}]}] = readComments(notes);
      assert.deepEqual([words, block, diagram, by], ["Why?", "a", "One", "Anna"]);
      await saved();
    });
    await t.test("the text between the diagrams, a new heading with its notes, and a diagram that the reader typed there", async () => {
      await run('H.words(0, (text) => text.replace("Words.", "Mine.").replace("## One", "## First"))');
      await until("the text", () => text().includes("Mine.\n\n## First\n\n```d2\na; b"));
      await until("the note under the new name", () => readComments(notes)[0].diagram === "First");
      await saved();
      await run('H.words(1, () => "Between.\\n\\n```d2\\nx -> y; x; y\\n```\\n\\n## Two")');
      await until("the typed diagram", () => parseConcept(text(), "c").diagrams.length === 3);
      assert.ok(text().includes("```\n\nBetween.\n\n```d2\nx -> y; x; y\n```\n\n## Two\n\n```d2\nc; d\n"), text());
      await saved();
      assert.deepEqual(await run('[d2Studio.doc.diagrams.map((it) => it.key), H.$("#app").dataset.mode, document.querySelectorAll("#read figure").length]'), [["First", "First (2)", "Two"], "read", 3]);
      await run('H.$("#mode-studio").click()');
    });
    await t.test("a diagram that the reader adds, and takes back", async () => {
      const before = text();
      await run('H.$("#film .add").click(); H.$("#gallery-list .blank").click()');
      await until("the new diagram", () => text() === `${before.replace(/\n$/, "")}\n\n## New diagram\n\n\`\`\`d2\n${BLANK}\`\`\`\n`);
      await run('d2Studio.act("first")');
      await until("its text", () => text().endsWith(`${BLANK}first\n\`\`\`\n`));
      await run('H.named("Undo", H.$("#toast")).click()');
      await until("the page without it", () => text() === before);
      await saved();
    });
    await t.test("a change of the files outside appears on the page, and the place of the reader stays", async () => {
      await run("d2Studio.go(2)");
      writeFileSync(file, text().replace("c; d", "c; outside"));
      await on('d2Studio.doc.diagrams[2].source === "c; outside\\n" && d2Studio.ui.places.has("outside")');
      assert.deepEqual(await run("[d2Studio.ui.n, H.state()]"), [2, "Saved in c.md"]);
      // only the comments: the sheet and the history of the diagram stay
      await run('d2Studio.act("later")');
      await until("later", () => text().includes("later"));
      await saved();
      writeFileSync(notes, JSON.stringify(readComments(notes).map((it) => ({...it, answer: "Agreed"}))));
      await on('d2Studio.doc.comments[0].answer === "Agreed"');
      assert.equal(await run("d2Studio.doc.diagrams[2].at"), 1);
      await run("d2Studio.go(0)");
      assert.ok(await run('H.$("#note-list .answer").textContent.includes("Agreed")'));
      // in Read the page stays in Read
      await run('H.$("#mode-read").click()');
      writeFileSync(file, text().replace("Mine.", "Theirs."));
      await on('H.$("#read").textContent.includes("Theirs.")');
      await saved();
      assert.equal(await run('H.$("#app").dataset.mode'), "read");
      await run('H.$("#mode-studio").click()');
    });
    await t.test("a text that the reader still writes stays, and the page shows the file after it", async () => {
      await run('H.$("#note-text").value = "A draft"');
      writeFileSync(file, text().replace("Theirs.", "Again."));
      await on('H.state() === "File changed outside"');
      await pause(700);
      assert.deepEqual(await run('[H.$("#note-text").value, d2Studio.doc.prose[0].includes("Theirs.")]'), ["A draft", true]);
      // the note is saved although the text of the page is old, and then the page takes the file
      await run('H.$("#composer").requestSubmit()');
      await until("the draft", () => readComments(notes).length === 2);
      await on('d2Studio.doc.prose[0].includes("Again.")');
      await saved();
    });
    await t.test("two changes of one text: the file refuses the page's one, and the reader picks", async () => {
      const broken = "a; b; a -> {\n", theirs = () => text().replace("Again.", "Agent.").replace(/(## Two\n\n```d2\n)/, "$1agent\n");
      await run(`H.type(0, ${JSON.stringify(broken)})`);
      await on('H.state() === "Not saved yet"');
      writeFileSync(file, theirs());
      await on('H.state() === "File changed outside"');
      const now = text();
      await run('H.type(0, "a; b; mine\\n")');
      await on('d2Studio.ui.places.has("mine")');
      await pause(900);
      assert.deepEqual([text(), await run("[H.state(), d2Studio.doc.diagrams[0].source]")], [now, ["File changed outside", "a; b; mine\n"]]);
      await run('H.$("#state").click(); H.$("#keep-drop").click(); H.named("Take the file", H.$("#keep")).click()');
      await on('d2Studio.doc.prose[0].includes("Agent.") && !d2Studio.doc.diagrams[0].source.includes("mine")');
      await saved();
      assert.equal(text(), now);
      await on('H.named("Put my changes back", H.$("#toast"))'); // after the new pictures
      await run('H.named("Put my changes back", H.$("#toast")).click()');
      await until("the reader's diagram", () => text().includes("a; b; mine\n"));
      assert.equal(text(), now.replace(/a; b[^\n]*\n/, "a; b; mine\n"), "what the reader did not change stays as the file has it");
      assert.ok(now.includes("Agent.") && now.includes("agent\n"));
      assert.equal(await run("d2Studio.doc.comments[0].answer"), "Agreed", "the notes are not a part of that");
      await saved();
    });
    await t.test("the settings of one diagram, a theme of the reader, and the same for all diagrams go to the texts in the file", async () => {
      const sources = () => parseConcept(text(), "c").diagrams.map((it) => it.source), [one, ...others] = sources();
      await run("d2Studio.go(0)");
      await run("d2Studio.setView({sketch: true, theme: 3})");
      await until("the settings", () => sources()[0] === settingsBlock({"layout-engine": "tala", theme: 3, sketch: true}) + one);
      assert.deepEqual([sources().slice(1), text().startsWith("---\nlang: en\n---\n\n# Title")], [others, true], "the other diagrams and the front matter stay as they are");
      await run('d2Studio.useTheme({base: 3, colors: {N7: "#FFF7EE"}})');
      await until("the colors", () => settingsOf(sources()[0])["theme-overrides"]?.N7 === "#FFF7EE");
      await saved();
      writeFileSync(file, text().replace("Agent.", "Once more."));
      await on('d2Studio.doc.prose[0].includes("Once more.")');
      await run("d2Studio.applyAll()");
      await until("the colors in every diagram", () => sources().every((it) => JSON.stringify(settingsOf(it)) === JSON.stringify({"layout-engine": "tala", theme: "3", sketch: "true", "theme-overrides": {N7: "#FFF7EE"}})));
      await run('d2Studio.useTheme({base: 3, colors: {N7: "#EEF7FF"}})');
      await until("the other colors", () => text().includes("EEF7FF"));
      assert.deepEqual(sources().map((it) => settingsOf(it)["theme-overrides"].N7), ["#EEF7FF", "#FFF7EE", "#FFF7EE"]);
      await saved();
    });
    await t.test("a copy of the page is a page without a server, and nothing is kept in the browser", async () => {
      const copy = dataOf(await run("d2Studio.studioNow()"));
      assert.deepEqual([copy.server, copy.diagrams.every((it) => it.source === it.built)], [undefined, true]);
      assert.equal(await run('Object.keys(localStorage).filter((key) => key.startsWith("d2-studio:c:")).length'), 0);
      assert.deepEqual(await run("H.errors"), []);
    });
    await t.test("a server that is gone: the page says so and keeps the change", async () => {
      await close();
      await run('H.type(0, "a; b; alone\\n")');
      await on('H.state() === "Not saved"');
      assert.equal(await run('dispatchEvent(new Event("beforeunload", {cancelable: true}))'), false);
      assert.match(await run('H.$("#keep-where").textContent'), /does not answer.*only in this tab/);
    });
  } finally {
    await page?.close();
    await close();
    rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 100});
  }
});

test("the page as a file: hostile text, a typed diagram, and its way through the browser and back", {timeout: 60_000, skip}, async () => {
  const dir = mkdtempSync(join(tmpdir(), "d2-file-test-")), file = join(dir, "c.html");
  const hostile = MD.replace("Words.", "<img src=x onerror=\"globalThis.hit = 1\"> <script>globalThis.hit = 1</script> [a](javascript:globalThis.hit=1) ![p](http://x.test/p.png)");
  writeFileSync(file, pageOf(dataFor(parseConcept(hostile, "c"), {name: "c", comments: [{id: "1", diagram: "Two", block: "c", label: "c", text: "</script><img src=x onerror=\"globalThis.hit = 1\">", at: "2026-01-01T00:00:00Z"}]})));
  let page;
  try {
    page = await open(pathToFileURL(file).href, dir, READY, "1440,900");
    const {run} = page;
    await run(HELPERS);
    await run('H.$("#mode-read").click(); H.wait(400)');
    assert.deepEqual(await run('[document.querySelectorAll("#read .prose img, #read .prose script, #note-list img, #read [href^=javascript]").length, globalThis.hit ?? null, H.$("#read").textContent.includes("<img src=x")]'), [0, null, true], "the page shows HTML of the material as text");
    // on paper Read is whole: its last word is not under the first screen
    await page.send("Emulation.setEmulatedMedia", {media: "print"});
    assert.deepEqual(await run('[H.$("#top").checkVisibility(), [...document.querySelectorAll("#read button:not(.frame)")].some((it) => it.checkVisibility()), [...document.querySelectorAll("#read figure img")].filter((it) => it.checkVisibility()).length, document.documentElement.scrollHeight >= H.$("#read").scrollHeight, H.$("#read").scrollHeight === H.$("#read").clientHeight]'), [false, false, 2, true, true]);
    await page.send("Emulation.setEmulatedMedia", {media: ""});
    // a diagram in the middle of the page: the kept changes find their own diagrams again
    await run('H.words(1, () => "```d2\\nx\\n```\\n\\n## Three")');
    await until("three diagrams", () => run("d2Studio.doc.diagrams.length === 3"));
    const now = 'd2Studio.doc.diagrams.map(({key, source, built}) => [key, source, built])', rows = [["One", "a; b; a -> b\n", "a; b; a -> b\n"], ["One (2)", "x\n", null], ["Three", "c\n", "c\n"]];
    assert.deepEqual(await run(now), rows);
    assert.equal(await run("d2Studio.doc.comments[0].diagram"), "Three", "the note goes with the heading");
    await run("globalThis.onbeforeunload = null");
    await page.go(pathToFileURL(file).href);
    await run(HELPERS);
    assert.deepEqual(await run(now), rows);
    // the saved page gives its Markdown back, and the way back to the built page has the old names
    writeFileSync(join(dir, "saved.html"), await run("d2Studio.studioNow()"));
    const back = spawnSync(process.execPath, [COMMAND, "unpack", join(dir, "saved.html")], {encoding: "utf8"});
    assert.equal(back.status, 0, back.stderr);
    assert.equal(readFileSync(join(dir, "saved.md"), "utf8"), hostile.replace("## Two", "```d2\nx\n```\n\n## Three"));
    assert.equal(readComments(join(dir, "saved.comments.json"))[0].diagram, "Three");
    await run('H.$("#state").click(); H.$("#keep-drop").click(); H.named("Discard all changes", H.$("#keep")).click()');
    await until("the page as it was built", () => run('H.state() === "No changes"'));
    assert.deepEqual(await run(now), [["One", "a; b; a -> b\n", "a; b; a -> b\n"], ["Two", "c\n", "c\n"]]);
    assert.deepEqual(await run("H.errors"), []);
  } finally {
    await page?.close();
    rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 100});
  }
});

test("Read that opens before the pictures are drawn gets them", {timeout: 60_000, skip}, async () => {
  const dir = mkdtempSync(join(tmpdir(), "d2-read-test-")), file = join(dir, "c.html");
  writeFileSync(file, pageOf(dataFor(parseConcept(`# T\n${Array.from({length: 12}, (_, n) => `\n## D${n}\n\n\`\`\`d2\n${n === 11 ? "" : `a -> b${n}\n`}\`\`\`\n`).join("")}`, "c"), {name: "c", comments: []})));
  let page;
  try {
    page = await open(pathToFileURL(file).href, dir, READY, "1440,900");
    assert.ok(await page.run('document.querySelector("#mode-read").click(), d2Studio.doc.diagrams.filter((it) => !it.svg).length') > 0, "some pictures are not drawn at this time");
    await until("every picture, and the words for the empty diagram", () => page.run('[...document.querySelectorAll("#read figure img")].filter((it) => it.naturalWidth > 0).length === 11 && document.querySelector("#read figure:last-of-type").textContent.includes("This diagram is empty")'));
    assert.equal(await page.run('document.querySelectorAll("#outline img").length'), 11);
  } finally {
    await page?.close();
    rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 100});
  }
});

test("look writes a PNG of every diagram and board, and names a diagram that does not draw", {timeout: 60_000, skip}, () => {
  const dir = mkdtempSync(join(tmpdir(), "d2-look-test-")), file = join(dir, "c.html"), look = () => spawnSync(process.execPath, [COMMAND, "look", file], {encoding: "utf8"});
  const data = dataFor(parseConcept(`${MD}\n## Boards\n\n\`\`\`d2\na: {link: layers.in side}\nlayers: {\n  in side: {\n    b\n  }\n}\n\`\`\`\n`, "c"), {name: "c", comments: []});
  try {
    writeFileSync(file, pageOf(data));
    const good = look();
    assert.equal(good.status, 0, good.stdout + good.stderr);
    for (const name of ["1", "2", "3", "3-layers-in-side"]) assert.equal(readFileSync(join(dir, "c-png", `${name}.png`)).subarray(1, 4).toString(), "PNG", name);
    data.diagrams[1].source = "c: {\n";
    writeFileSync(file, pageOf(data));
    const bad = look();
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /Two: line 1: /);
    assert.match(bad.stdout, /3-layers-in-side\.png/, "the other diagrams have their pictures");
  } finally { rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 100}); }
});

test("look without a browser that runs exits with 2", () => {
  const dir = mkdtempSync(join(tmpdir(), "d2-look-test-")), file = join(dir, "c.html");
  try {
    writeFileSync(file, pageOf(dataFor(parseConcept(MD, "c"), {name: "c", comments: []})));
    for (const [chrome, says] of [[join(dir, "nothing"), /no Chrome found/], ["/usr/bin/false", /did not run/]]) {
      const {status, stderr} = spawnSync(process.execPath, [COMMAND, "look", file], {encoding: "utf8", env: {...process.env, CHROME_BIN: chrome}});
      assert.equal(status, 2);
      assert.match(stderr, says);
    }
    assert.equal(existsSync(join(dir, "c-png")), false);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});
