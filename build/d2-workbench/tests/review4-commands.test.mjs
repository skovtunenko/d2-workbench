// What the fourth review found in the commands: options that a command does not take, one file for two outputs, what a failed run leaves, broken comments in export, and the range of a port.
// Run from the repository root:
//   node --test build/**/d2-workbench/tests/review4-commands.test.mjs
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {skip} from "./chrome-page.mjs";
import {SKILL, skillUrl} from "./skill-path.mjs";
const concept = await import(skillUrl("scripts/lib/concept.mjs"));

const COMMAND = join(SKILL, "scripts/workbench.mjs");
const run = (...args) => { const {status, stdout, stderr} = spawnSync(process.execPath, [COMMAND, ...args], {encoding: "utf8", timeout: 60_000}); return {status, out: stdout + stderr}; };
const done = (...args) => { const {status, out} = run(...args); assert.equal(status, 0, out); return out; };
const SET = "vars: {d2-config: {layout-engine: dagre; theme: 0}}\n", GOOD = `${SET}a: Alpha\nb: Beta\na -> b: go\n`, LONG = `${SET}a: Alpha\nlayers: {\n  ${"x".repeat(260)}: {\n    c: Gamma\n  }\n}\n`;
const mdOf = (text) => `# Title\n\nWords.\n\n\`\`\`d2\n${text}\`\`\`\n`;
/** Runs `work` in a folder of its own; `write(name, text)` gives the path of a new file there. */
const inFolder = async (work) => { const dir = mkdtempSync(join(tmpdir(), "d2-review4-test-")); try { return await work(dir, (name, text) => { const path = join(dir, name); writeFileSync(path, text); return path; }); } finally { rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 100}); } };
/** Every path below a folder, with the text of each file: {path: text, or null for a folder}. */
const tree = (dir) => Object.fromEntries(readdirSync(dir, {recursive: true}).sort().map((name) => [name, statSync(join(dir, name)).isDirectory() ? null : readFileSync(join(dir, name), "latin1")]));
/** Runs a command that has to fail with `code` and leave `dir` as it was. Gives what it said. */
const fails = (dir, code, ...args) => {
  const before = tree(dir), {status, out} = run(...args), after = tree(dir), said = `${args.join(" ").slice(0, 300)}: ${out.slice(0, 600)}`;
  assert.equal(status, code, said);
  assert.deepEqual(Object.keys(after), Object.keys(before), `the same files: ${said}`);
  for (const name of Object.keys(before)) assert.ok(after[name] === before[name], `${name} is as it was: ${said}`);
  assert.doesNotMatch(out, /^OK /m);
  return out;
};

test("a command refuses an option that it does not take, and writes nothing", {timeout: 300_000}, () => inFolder((dir, write) => {
  const file = write("c.md", mdOf(GOOD)), loose = write("loose.d2", `${SET}a:   Alpha\n`), page = join(dir, "page.html");
  done("build", file, "-o", page);
  const values = {"-o": ["-o", join(dir, "copy")], "--port": ["--port", "0"], "--artifact": ["--artifact", join(dir, "site")], "--format": ["--format", "svg"], "--animate": ["--animate", "500"], "--single": ["--single"], "--check": ["--check"]};
  const calls = {fmt: [[loose], "--check"], build: [[file], "-o", "--artifact"], check: [[file]], export: [[file, "--format", "svg"], "-o", "--format", "--animate", "--single"], look: [[page], "-o"], unpack: [[page], "-o"], icons: [["aws"]], serve: [[file], "--port"]};
  for (const [command, [args, ...takes]] of Object.entries(calls)) for (const [option, more] of Object.entries(values)) if (!takes.includes(option)) {
    const out = fails(dir, 2, command, ...args, ...more);
    assert.ok(out.includes(option) && out.includes(command) && !out.includes("usage:"), out);
  }
}));

test("-o cannot name a file that --artifact writes", () => inFolder((dir, write) => {
  const file = write("c.md", mdOf(GOOD)), site = join(dir, "site"), refused = (out, artifact = site) => assert.match(fails(dir, 2, "build", file, "-o", out, "--artifact", artifact), /-o .*--artifact/);
  // the folder is not there yet; many systems do not tell the case of a name apart
  for (const name of ["index.html", "d2.js", "INDEX.html"]) refused(join(site, name));
  refused(site);
  mkdirSync(join(dir, "real"));
  symlinkSync(join(dir, "real"), join(dir, "link"), "junction");
  refused(join(dir, "link", "deep", "index.html"), join(dir, "real", "deep"));
  done("build", file, "-o", join(dir, "c.html"), "--artifact", site);
  for (const name of ["index.html", "d2.js"]) refused(join(site, name));
  done("build", file, "-o", join(site, "page.html"), "--artifact", site); // a page beside the parts takes the place of none
}));

test("export that cannot write one of its files leaves none, and keeps those of an earlier run", () => inFolder((dir, write) => {
  const file = write("longboard.md", mdOf(LONG));
  assert.match(fails(dir, 1, "export", file, "--format", "svg"), /ENAMETOOLONG/);
  done("export", write("c.md", mdOf(GOOD)), "--format", "svg", "-o", join(dir, "pics"));
  fails(dir, 1, "export", file, "--format", "svg", "-o", join(dir, "pics"));
}));

test("look that cannot write one of its files leaves none", {timeout: 120_000, skip}, () => inFolder((dir, write) => {
  done("build", write("longboard.md", mdOf(LONG)));
  assert.match(fails(dir, 1, "look", join(dir, "longboard.html")), /ENAMETOOLONG/);
}));

test("build that cannot write a part leaves no page, and keeps the folder of an earlier build", () => inFolder((dir, write) => {
  const file = write("c.md", mdOf(GOOD)), site = join(dir, "site"), part = join(site, "worker.js");
  done("build", file, "-o", join(dir, "first.html"), "--artifact", site);
  rmSync(part);
  mkdirSync(part);
  write("c.md", mdOf(`${GOOD}c: New\n`));
  assert.ok(fails(dir, 1, "build", file, "-o", join(dir, "half.html"), "--artifact", site).includes(part), "the error names the path");
  fails(dir, 1, "build", file, "-o", join(dir, "new", "deep", "half.html"), "--artifact", site);
  fails(dir, 1, "build", file, "-o", join(dir, "first.html"), "--artifact", site);
}));

test("unpack that cannot write the comments leaves no Markdown", () => inFolder((dir, write) => {
  done("build", write("c.md", mdOf(GOOD)));
  // the name of the Markdown file fits, and the longer one of its comments does not
  fails(dir, 1, "unpack", join(dir, "c.html"), "-o", join(dir, "new", `${"x".repeat(245)}.md`));
}));

test("writeAll gives back what it replaced when a later file cannot take its place", () => inFolder((dir, write) => {
  const old = write("old.txt", "old"), before = tree(dir);
  // the last file makes a folder where the one before it goes
  assert.throws(() => concept.writeAll([[old, "new"], [join(dir, "a", "made.txt"), "made"], [join(dir, "x"), "1"], [join(dir, "x", "y"), "2"]]), (error) => Boolean(error.code));
  assert.deepEqual(tree(dir), before);
  concept.writeAll([[old, "new"], [join(dir, "a", "made.txt"), "made"]]);
  assert.deepEqual(tree(dir), {a: null, [join("a", "made.txt")]: "made", "old.txt": "new"});
}));

test("export refuses a broken comments file as build does", () => inFolder((dir, write) => {
  const file = write("c.md", mdOf(GOOD));
  write("c.comments.json", "bad");
  const said = fails(dir, 1, "build", file);
  assert.ok(said.includes("c.comments.json"), said);
  assert.equal(fails(dir, 1, "export", file, "--format", "svg"), said);
}));

test("serve refuses a port out of range as a wrong call", () => inFolder((dir, write) => {
  const file = write("c.md", mdOf(GOOD));
  for (const port of ["65536", "99999", "100000", "x"]) assert.match(fails(dir, 2, "serve", file, "--port", port), /--port .*from 0 to 65535/);
}));
