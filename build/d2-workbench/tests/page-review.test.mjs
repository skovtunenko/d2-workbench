// What a review of 2026-12-25 found wrong on the page, in headless Chrome: each case is one defect, and it goes through the buttons and the keys of the reader where there are some.
// Run from the repository root:
//   node --test build/**/d2-workbench/tests/page-review.test.mjs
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

const SET = settingsBlock({"layout-engine": "dagre", theme: 0, sketch: false}), block = (text) => `\`\`\`d2\n${text}\`\`\`\n`;
const pageFrom = (markdown, comments = []) => pageOf(dataFor(parseConcept(markdown, "c"), {name: "c", comments}));
const READY = "globalThis.d2Studio && document.querySelector('#pic [data-block]')";
const HELPERS = `globalThis.H = {errors: [], blocked: [], $: (text) => document.querySelector(text), wait: (ms) => new Promise((done) => setTimeout(done, ms)), one: () => d2Studio.doc.diagrams[d2Studio.ui.n],
  async until(ready) { for (let i = 0; i < 200 && !ready(); i++) await H.wait(30); return Boolean(ready()); }, named: (text, scope = document) => [...scope.querySelectorAll("button")].find((it) => it.textContent.trim() === text && it.checkVisibility()),
  drawn: () => H.until(() => H.one().good === H.one().source), arrows: () => [...d2Studio.ui.places].filter(([id]) => id.includes("(")).map(([, it]) => it.label), arrow: (label) => [...d2Studio.ui.places].find(([id, it]) => id.includes("(") && it.label === label)[0],
  /** Opens a text of Read, changes it, and saves it. */
  async words(n, change) { H.$("#mode-read").click(); await H.wait(300); const box = document.querySelectorAll("#read .prose")[n]; box.querySelector(".edit").click(); const area = box.querySelector("textarea"), was = area.value; area.value = change(was); area.dispatchEvent(new Event("input", {bubbles: true})); box.querySelector(".md .primary").click(); await H.wait(300); return was; }};
  addEventListener("error", (event) => H.errors.push(event.message)); addEventListener("unhandledrejection", (event) => H.errors.push(String(event.reason?.stack ?? event.reason))); addEventListener("securitypolicyviolation", (event) => H.blocked.push(event.blockedURI)); void 0`;

test("what the review of the page found stays fixed", {timeout: 180_000, skip}, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "d2-review-test-")), file = join(dir, "c.html"), url = pathToFileURL(file).href;
  writeFileSync(file, pageFrom(`# T\n\n${block("a\n")}`));
  const page = await open(url, dir, READY, "1440,900"), {run, keys} = page;
  const show = async (html) => { writeFileSync(file, html); await run("globalThis.onbeforeunload = null"); await page.go(url); await run(HELPERS); };
  /** One defect on a page of its own. */
  const probe = (name, markdown, check, comments) => t.test(name, async () => { await run("localStorage.clear()"); await show(pageFrom(markdown, comments)); await check(); assert.deepEqual(await run("H.errors"), []); });
  try {
    await probe("the actions on an arrow act on it also after one of its twins is gone", `# T\n\n## One\n\n${block(`${SET}a\nb\na -> b: first\na -> b: second\na -> b: third\na -> b: fourth\n`)}`, async () => {
      const pick = (label) => run(`(() => { d2Studio.select(H.arrow(${JSON.stringify(label)})); H.$("#stage").focus(); })()`), arrows = () => run("H.arrows()");
      await pick("third");
      await run(`(async () => { if (H.$("#app").dataset.notes === "off") H.$("#toggle-notes").click(); H.$("#note-text").value = "of the third"; H.$("#composer").requestSubmit(); H.$("#who-skip").click(); })()`);
      await pick("first");
      await keys("<Del>");
      assert.ok(await run('H.until(() => H.arrows().length === 3)'));
      assert.deepEqual(await arrows(), ["second", "third", "fourth"]);
      const noted = () => run(`(() => { const pin = H.$("#marks .pin"); return pin && d2Studio.ui.places.get(pin.dataset.block).label; })()`);
      assert.equal(await noted(), "third", "the note stays with its arrow");
      await pick("fourth");
      await keys("<Del>");
      assert.ok(await run('H.until(() => H.arrows().length === 2)'));
      assert.deepEqual(await arrows(), ["second", "third"]);
      await pick("second");
      await keys("<CR>");
      await run('H.$("#inline").value = "renamed"');
      await keys("<CR>");
      assert.ok(await run('H.until(() => H.arrows().includes("renamed"))'));
      assert.deepEqual(await arrows(), ["renamed", "third"]);
      await pick("third");
      await run(`H.$('#quick [title="Color"]').click(); H.$("#quick .ink").click()`);
      await run("H.drawn()");
      assert.match(await run("H.one().source.trim().split('\\n').at(-1)"), /^\(a -> b\)\[2\]\.style\.stroke: "#/);
      await run("H.$('#marks .pin').click(); H.wait(100)");
      assert.equal(await run("d2Studio.ui.places.get(d2Studio.ui.sel).label"), "third");
      await run("H.$('#stage').focus()");
      await keys("<Del>");
      assert.ok(await run('H.until(() => H.arrows().length === 1)'));
      assert.equal(await run("d2Studio.ui.places.size > 0 && H.$('#marks .pin')"), null, "the note of a deleted arrow goes to no other one");
    });

    const FIRST = `# T\n\n## One\n\n${block(`${SET}a\n`)}\n## Two\n\n${block(`${SET}b\n`)}\nEnd.\n`, SECOND = FIRST.replace("# T", "# T2").replace("\nb\n", "\nb\nagent\n");
    await probe("a page that is built again opens the changes that the browser keeps of the earlier one", FIRST, async () => {
      await run(`d2Studio.act('a.label: "mine"')`);
      await run('H.$("#note-text").value = "my note"; H.$("#composer").requestSubmit()');
      await run("H.words(2, () => 'My end.')");
      const kept = () => run("Object.keys(localStorage).filter((key) => key.startsWith('d2-studio:c:')).length");
      assert.equal(await kept(), 1);
      await show(pageFrom(SECOND));
      assert.match(await run("H.$('#toast').textContent"), /keeps your changes of another copy or build/);
      assert.equal(await run("H.$('#state-text').textContent"), "No changes");
      const mine = () => run("[d2Studio.doc.diagrams.map((it) => it.source.split('\\n').slice(7).join('|')), d2Studio.doc.comments.map((it) => it.text), d2Studio.doc.title, d2Studio.doc.prose.at(-1).trim(), H.$('#state-text').textContent]");
      const before = await mine();
      // the message goes, and the panel has the same offer
      await run("H.$('#toast').className = ''; H.$('#state').click(); H.wait(100)");
      assert.match(await run("H.$('#older-list').textContent"), /2 diagrams, 1 note/);
      await run("H.named('Open them', H.$('#older')).click(); H.until(() => d2Studio.doc.comments.length)");
      assert.deepEqual(await mine(), [['a|a.label: "mine"|', "b|agent|"], ["my note"], "T2", "My end.", "Kept in this browser"], "the reader's changes and what the agent changed since");
      await run("H.until(() => H.named('Undo', H.$('#toast')))");
      await run("H.named('Undo', H.$('#toast')).click(); H.until(() => !d2Studio.doc.comments.length)");
      assert.deepEqual(await mine(), before);
      assert.equal(await kept(), 1, "they stay in the browser until the reader deletes them");
    });

    await probe("a code block that the reader does not close takes no diagram", `# T\n\n## One\n\n${block(`${SET}a\n`)}\n## Two\n\n${block(`${SET}b\n`)}`, async () => {
      await run('d2Studio.select("a"); H.$("#note-text").value = "on One"; H.$("#composer").requestSubmit()');
      await run("H.words(0, (text) => text + '\\n\\n~~~~sh\\n# install it\\nls')");
      const back = parseConcept(await run("d2Studio.markdownNow()"), "c");
      assert.deepEqual([back.diagrams.map((it) => it.key), back.prose[0]], [["One", "Two"], "# T\n\n## One\n\n~~~~sh\n# install it\nls\n~~~~\n\n"]);
      assert.deepEqual(await run("d2Studio.doc.comments.map((it) => it.diagram)"), ["One"]);
    });

    await probe("the spaces at the start of a text stay, so its block of code is still one", `# T\n\n${block("a\n")}\n    code\n    more\n\nEnd.\n`, async () => {
      assert.equal(await run("H.words(1, (text) => text + '\\nMore.')"), "    code\n    more\n\nEnd.");
      assert.deepEqual(await run("[d2Studio.doc.prose[1], document.querySelectorAll('#read .prose')[1].querySelector('pre')?.textContent]"), ["\n\n    code\n    more\n\nEnd.\nMore.\n", "code\nmore\n"]);
    });

    const HELD = `${SET}a\nn: |md\na.style.fill: red\n|\nlayers: {\n  l: {\na.style.fill: red\n  }\n}\n`;
    await probe("a property of the mouse takes no line out of a string or of another board", `# T\n\n${block(HELD)}`, async () => {
      await run(`d2Studio.put("a.style.fill", '"#FFF4CC"')`);
      await run(`d2Studio.put("a.style.fill", '"#DFF5E1"')`);
      assert.equal(await run("H.one().source"), `${HELD}a.style.fill: "#DFF5E1"\n`);
    });

    await probe("a picture with an address is an error in the editor, and nothing goes to the network", `# T\n\n${block(`${SET}a: {icon: https://example.com/a.png}\n`)}`, async () => {
      await run("H.drawn(); H.wait(300)");
      assert.deepEqual(await run("H.one().problems.map((it) => it.message)"), ["an icon has a web or file address: leave the icon out"]);
      await run("(async () => { d2Studio.act('b.icon: https://example.com/b.png'); await H.until(() => H.blocked.length); })()");
      assert.match((await run("H.blocked"))[0], /example\.com/, "the browser refuses the request");
      const rule = '<meta http-equiv="Content-Security-Policy" content="img-src data: blob:">';
      for (const out of ["studioNow", "pageNow"]) assert.equal((await run(`d2Studio.${out}()`)).split(rule).length, 2, out);
    });

    const VARS = 'vars: {\n  t: 3\n  d2-config: {\n    layout-engine: dagre\n    theme: ${t}\n    sketch: false\n  }\n}\na\n';
    await probe("Apply to all gives the values that D2 used, and leaves the open diagram as it is", `# T\n\n## One\n\n${block(VARS)}\n## Two\n\n${block(`${SET}b\n`)}`, async () => {
      assert.equal(await run("H.$('#open-style').click(), H.until(() => H.$('#themes [aria-pressed=true]')).then(() => H.$('#themes [aria-pressed=true]').value)"), "3");
      await run("d2Studio.applyAll()");
      assert.deepEqual(await run("d2Studio.doc.diagrams.map((it) => it.source)"), [VARS, `${settingsBlock({"layout-engine": "dagre", theme: 3, sketch: false})}b\n`]);
      await run("H.named('Undo', H.$('#toast')).click(); H.until(() => d2Studio.doc.diagrams[1].source.includes('theme: 0'))");
      assert.deepEqual(await run("d2Studio.doc.diagrams.map((it) => it.source)"), [VARS, `${SET}b\n`]);
    });

    await probe("a note with a quotation mark in its id stops nothing", `# T\n\n${block(`${SET}a\n`)}`, async () => {
      assert.equal(await run("H.$('#marks .pin').dataset.id"), 'x"]\\y');
      await run("H.$('#note-list [data-do=reply]').click()");
      await run("H.named('Cancel', H.$('#note-list')).click(); H.$('#note-list [data-do=resolve]').click(); H.wait(100)");
      assert.equal(await run("Boolean(d2Studio.doc.comments[0].resolved)"), true);
    }, [{id: 'x"]\\y', diagram: "T", block: "a", label: "a", text: "Why?", at: "2026-12-25T00:00:00.000Z"}]);
  } finally {
    await page.close();
    rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 100});
  }
});
