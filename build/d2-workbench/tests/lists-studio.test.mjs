// The studio on a text with a list of blocks, `[a; b] -> c`, in headless Chrome: each arrow and block of the list changes alone.
// Run from the repository root:
//   node --test build/**/d2-workbench/tests/lists-studio.test.mjs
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

const TEXT = `${settingsBlock()}[a; b]: {shape: circle}\nc\n[a; b] -> c: asks\n`;
const DRAWN = "[...d2Studio.ui.places].map(([id, it]) => id + '=' + it.label)";

test("a list of blocks is drawn, renamed, recolored, and deleted one part at a time", {timeout: 60_000, skip}, async () => {
  const dir = mkdtempSync(join(tmpdir(), "d2-lists-test-")), file = join(dir, "c.html");
  writeFileSync(file, pageOf(dataFor(parseConcept(`# T\n\n## One\n\n\`\`\`d2\n${TEXT}\`\`\`\n`, "c"), {name: "c", comments: []})));
  const {run, keys, close} = await open(pathToFileURL(file).href, dir, "globalThis.d2Studio && document.querySelector('#pic [data-block]')", "1480,940");
  const pick = (id, button) => run(`d2Studio.select(${JSON.stringify(id)}), document.querySelector('#quick ${button}').click()`);
  const drawn = async (expected) => {
    await run(`(async () => { for (let i = 0; i < 100 && JSON.stringify(${DRAWN}) !== ${JSON.stringify(JSON.stringify(expected))}; i++) await new Promise((done) => setTimeout(done, 50)); })()`);
    assert.deepEqual(await run(DRAWN), expected);
  };
  const last = () => run("d2Studio.doc.diagrams[0].source.trim().split('\\n').at(-1)");
  try {
    await drawn(["a=a", "b=b", "c=c", "(a -> c)[0]=asks", "(b -> c)[0]=asks"]);
    await pick("(b -> c)[0]", ".label");
    await keys("tells<CR>");
    await drawn(["a=a", "b=b", "c=c", "(a -> c)[0]=asks", "(b -> c)[0]=tells"]);
    assert.equal(await last(), '(b -> c)[0].label: "tells"');
    await pick("(b -> c)[0]", "[title=Color]");
    await run("document.querySelector('#quick .menu .ink').click()");
    await run("(async () => { for (let i = 0; i < 100 && !/stroke/.test(d2Studio.doc.diagrams[0].source); i++) await new Promise((done) => setTimeout(done, 50)); })()");
    assert.match(await last(), /^\(b -> c\)\[0\]\.style\.stroke: "#[\da-f]+"$/i);
    await pick("(a -> c)[0]", ".danger");
    await drawn(["a=a", "b=b", "c=c", "(b -> c)[0]=tells"]);
    assert.equal(await last(), "(a -> c)[0]: null");
    await pick("a", ".danger");
    await drawn(["b=b", "c=c", "(b -> c)[0]=tells"]);
    assert.equal(await last(), "a: null");
  } finally { await close(); rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 100}); }
});
