// What stops the build of the website. The skill here is a small folder of its own: nothing is drawn.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";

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
