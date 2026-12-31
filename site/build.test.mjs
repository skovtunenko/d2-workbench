import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {pathToFileURL} from "node:url";

const TESTS = ["../build/d2-workbench/tests", "../../../build/productivity/d2-workbench/tests"].map((path) => join(import.meta.dirname, path)).find((path) => existsSync(path));
const {open, skip} = await import(pathToFileURL(join(TESTS, "chrome-page.mjs")).href);
const {SKILL} = await import(pathToFileURL(join(TESTS, "skill-path.mjs")).href);

test("an unknown example, one without a sentence, and a missing marker line stop the build and are named", () => {
  const dir = mkdtempSync(join(tmpdir(), "d2-site-test-")), index = join(dir, "index.md");
  try {
    for (const it of ["examples", "references"]) mkdirSync(join(dir, it));
    for (const it of ["cycle", "silent"]) writeFileSync(join(dir, `examples/${it}.d2`), "a\n");
    writeFileSync(join(dir, "references/forms.md"), "| the end starts the next | `layout: cycle` | [cycle](../examples/cycle.d2) |\n");
    for (const [text, says] of [["<!-- examples: cycle, no-such -->", /no example "no-such"/], ["<!-- examples: cycle, silent -->", /no sentence for the example "silent"/], ["Words.", /needs one line "<!-- examples: a, b -->", and it has 0/]]) {
      writeFileSync(index, `# T\n\n${text}\n`);
      const {status, stderr} = spawnSync(process.execPath, [join(import.meta.dirname, "build.mjs"), index, dir, join(dir, "page.html")], {encoding: "utf8"});
      assert.equal(status, 1);
      assert.match(stderr, says);
    }
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test("the website has the strip of works above the editor, and a page that a reader exports does not", {timeout: 120_000, skip}, async () => {
  const dir = mkdtempSync(join(tmpdir(), "d2-site-test-")), file = join(dir, "page.html");
  try {
    const built = spawnSync(process.execPath, [join(import.meta.dirname, "build.mjs"), join(import.meta.dirname, "index.md"), SKILL, file], {encoding: "utf8"});
    assert.equal(built.status, 0, built.stderr);
    const {run, close} = await open(pathToFileURL(file).href, dir, "globalThis.d2Studio && document.querySelector('.works')", "1000,700");
    try {
      assert.deepEqual(await run(`[...document.querySelectorAll(".works a")].map((it) => [it.pathname, it.ariaCurrent])`), [["/fieldcraft/", null], ["/skillflow/", null], ["/d2-workbench/", "page"], ["/unbox-concepts/", null]]);
      for (const mode of ["read", "studio"]) {
        await run(`document.getElementById("mode-${mode}").click()`);
        assert.deepEqual(await run(`(() => { const strip = document.querySelector(".works").getBoundingClientRect(), app = document.getElementById("app").getBoundingClientRect(); return [strip.top, strip.bottom - app.top, app.bottom - innerHeight, document.documentElement.scrollWidth - innerWidth]; })()`), [0, 0, 0, 0], mode);
      }
      for (const out of ["pageNow", "studioNow"]) assert.equal(await run(`d2Studio.${out}().then((html) => /class=.{0,2}works|grid-template:38px/.test(html))`), false, out);
    } finally { await close(); }
  } finally { rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 100}); }
});
