// The commands `check` and `fmt`, and a .d2 file as input of `build`.
// Run from the repository root:
//   node --test build/**/d2-workbench/tests/check.test.mjs
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {SKILL, skillUrl} from "./skill-path.mjs";
const {dataOf} = await import(skillUrl("scripts/lib/page.mjs"));

const COMMAND = join(SKILL, "scripts/workbench.mjs");
const run = (...args) => { const {status, stdout, stderr} = spawnSync(process.execPath, [COMMAND, ...args], {encoding: "utf8"}); return {status, out: stdout + stderr}; };
const HEAD = "vars: {\n  d2-config: {\n    layout-engine: tala\n    theme: 0\n    sketch: false\n  }\n}\ndirection: right\n"; // 8 lines
const GOOD = `${HEAD}a\nb\na -> b: go\n`, LOOSE = `${HEAD}a\nb\na->b:   go\n`, BROKEN = `${HEAD}a\na -> {\n`, TYPO = `${HEAD}orders\nshop\norders -> shpo\n`;
const md = (...texts) => `# Title\n\nSome  *odd*   prose.  \n${texts.map((text, n) => `\n## Part ${n + 1}\n\n\`\`\`d2\n${text}\`\`\`\n`).join("")}\n\tThe end`;
/** Runs `work` in a folder of its own; `write(name, text)` gives the path of a new file there. */
const inFolder = (work) => { const dir = mkdtempSync(join(tmpdir(), "d2-check-test-")); try { return work(dir, (name, text) => { const path = join(dir, name); writeFileSync(path, text); return path; }); } finally { rmSync(dir, {recursive: true, force: true}); } };

test("check takes a Markdown file and a D2 file, and writes nothing", () => inFolder((dir, write) => {
  for (const [file, count] of [[write("c.md", md(GOOD, GOOD)), "2 diagrams"], [write("one.d2", GOOD), "1 diagram"]]) {
    const {status, out} = run("check", file);
    assert.equal(status, 0, out);
    assert.ok(out.includes(`OK ${file}: ${count}\n`), out);
  }
  assert.deepEqual(readdirSync(dir).sort(), ["c.md", "one.d2"]);
  assert.equal(run("check", write("empty.md", "# Only words\n")).status, 1);
  assert.equal(run("check", write("c.txt", GOOD)).status, 2);
}));

test("an error of check names the line of the file", () => inFolder((dir, write) => {
  const at = (file, line, words) => { const {status, out} = run("check", file); assert.equal(status, 1, out); assert.ok(out.includes(`${file}:${line}: `), out); assert.match(out, words); };
  at(write("broken.d2", BROKEN), 10, /must be terminated/);
  at(write("typo.d2", TYPO), 11, /block "shpo" is not declared/);
  at(write("windows.d2", `\uFEFF${TYPO.replaceAll("\n", "\r\n")}`), 11, /block "shpo" is not declared/);
  at(write("typo.md", md(TYPO)), 18, /block "shpo" is not declared/);
}));

test("the warning of an old name comes once, with the line of the file", () => inFolder((dir, write) => {
  const file = write("old.md", md(`${HEAD}t: {shape: sql_table}\n`)), {status, out} = run("check", file);
  assert.equal(status, 0, out);
  assert.deepEqual(out.split("\n").filter((line) => line.includes("sql_table")).map((line) => line.split(" shape ")[0]), [`warning: ${file}:16:`]);
}));

test("build makes a page of a D2 file, under the name of the file", () => inFolder((dir, write) => {
  const file = write("order flow.d2", GOOD), {status, out} = run("build", file);
  assert.equal(status, 0, out);
  const {title, name, diagrams, comments} = dataOf(readFileSync(join(dir, "order flow.html"), "utf8"));
  assert.deepEqual([title, name, diagrams.map((it) => it.source), comments], ["order flow", "order flow", [GOOD], []]);
  assert.equal(readFileSync(file, "utf8"), GOOD);
  assert.equal(run("build", file, "-o", file).status, 2);
  assert.equal(run("build", write("typo.d2", TYPO)).status, 1);
  assert.equal(run("serve", file).status, 2, "serve takes only Markdown");
}));

test("fmt formats the D2 texts and leaves every other byte", () => inFolder((dir, write) => {
  const file = write("c.md", md(LOOSE, GOOD, LOOSE)), read = () => readFileSync(file, "utf8");
  const dry = run("fmt", file, "--check");
  assert.equal(dry.status, 1);
  assert.ok(dry.out.includes(`${file}:8: diagram "Part 1"`) && !dry.out.includes("Part 2") && dry.out.includes("Part 3"), dry.out);
  assert.equal(read(), md(LOOSE, GOOD, LOOSE), "--check writes nothing");
  assert.equal(run("fmt", file).status, 0);
  assert.equal(read(), md(GOOD, GOOD, GOOD));
  assert.equal(run("fmt", file, "--check").status, 0);
  // the line breaks and the mark at the start of a file of Windows stay
  const windows = (text) => `\uFEFF${text.replaceAll("\n", "\r\n")}`, other = write("w.md", windows(md(LOOSE)));
  assert.equal(run("fmt", other).status, 0);
  assert.equal(readFileSync(other, "utf8"), windows(md(GOOD)));
}));

test("fmt of a D2 file, also without a line break at its end", () => inFolder((dir, write) => {
  for (const text of [LOOSE, LOOSE.trimEnd(), GOOD.trimEnd(), `${LOOSE}\n\n`]) {
    const file = write("one.d2", text), {status, out} = run("fmt", file);
    assert.equal(status, 0, out);
    assert.equal(readFileSync(file, "utf8"), GOOD);
  }
}));

test("fmt writes nothing when one text does not compile", () => inFolder((dir, write) => {
  // the formatter alone takes the second one: only the compiler knows the styles
  for (const [bad, line] of [[BROKEN, 33], [`${HEAD}a\na.style.nope: 3\n`, 33]]) {
    const file = write("c.md", md(LOOSE, bad)), {status, out} = run("fmt", file);
    assert.equal(status, 1, out);
    assert.ok(out.includes(`${file}:${line}: `), out);
    assert.equal(readFileSync(file, "utf8"), md(LOOSE, bad));
  }
}));
