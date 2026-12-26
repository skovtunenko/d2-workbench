// What the third review found in the commands: files that a failed or repeated command leaves, wrong calls, warnings of a page, and the view that a page opens in.
// Run from the repository root:
//   node --test build/**/d2-workbench/tests/review3-commands.test.mjs
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {chrome, skip} from "./chrome-page.mjs";
import {SKILL, skillUrl} from "./skill-path.mjs";
const {settingsBlock} = await import(skillUrl("assets/page-lib.js"));
const {hasFfmpeg} = await import(skillUrl("scripts/lib/export.mjs"));
const {dataOf} = await import(skillUrl("scripts/lib/page.mjs"));
const {startServer} = await import(skillUrl("scripts/lib/serve.mjs"));

const COMMAND = join(SKILL, "scripts/workbench.mjs");
const runWith = (env, ...args) => { const {status, stdout, stderr} = spawnSync(process.execPath, [COMMAND, ...args], {encoding: "utf8", env: {...process.env, ...env}, timeout: 90_000}); return {status, out: stdout + stderr}; };
const run = (...args) => runWith({}, ...args);
const done = (...args) => { const {status, out} = run(...args); assert.equal(status, 0, out); return out; };
const SET = settingsBlock(), GOOD = `${SET}a: Alpha\nb: Beta\na -> b: go\n`; // SET has 7 lines
const BOARDS = `${SET}a: Alpha {link: layers.inner}\nlayers: {\n  inner: {\n    c: Gamma\n  }\n}\n`;
const mdOf = (...texts) => `# Title\n\nWords.\n${texts.map((text, n) => `\n## Part ${n + 1}\n\n\`\`\`d2\n${text}\`\`\`\n`).join("")}\nEnd.\n`;
/** Runs `work` in a folder of its own; `write(name, text)` gives the path of a new file there. */
const inFolder = async (work) => { const dir = mkdtempSync(join(tmpdir(), "d2-review3-test-")); try { return await work(dir, (name, text) => { const path = join(dir, name); writeFileSync(path, text); return path; }); } finally { rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 100}); } };
const read = (path) => readFileSync(path, "utf8"), modeOf = (html) => /data-mode="(\w+)"/.exec(html)[1];
/** The text of a built page after `change` of its data, as its reader saves it. */
const changed = (html, change) => { const data = dataOf(html); change(data); return html.replace(/(id="data">)[\s\S]*?(<\/script>)/, (_, open, close) => open + JSON.stringify(data).replaceAll("<", "\\u003c") + close); };
/** The data of a page whose reader deleted diagram `n`, as deleteDiagram of studio.js leaves it. */
const without = (n) => (data) => { const [{built}] = data.diagrams.splice(n, 1); data.prose.splice(n, 2, data.prose[n].replace(/## .*\n\n$/, "") + data.prose[n + 1].trimStart()); data.gone = [{n, built}]; };
const needsShell = process.platform === "win32" && "needs a shell";

test("gif: arrows move also on a machine that asks for less motion", {timeout: 120_000, skip: skip || needsShell || (!hasFfmpeg() && "no ffmpeg found")}, () => inFolder((dir, write) => {
  const calm = write("calm", `#!/bin/sh\nexec "${chrome}" --force-prefers-reduced-motion "$@"\n`), file = write("one.d2", `${SET}a\nb\na -> b: {style.animated: true}\n`);
  chmodSync(calm, 0o755);
  const {status, out} = runWith({CHROME_BIN: calm}, "export", file, "--format", "gif", "--animate", "400");
  assert.equal(status, 0, out);
  assert.equal(spawnSync("ffmpeg", ["-v", "error", "-i", join(dir, "one-gif", "1.gif"), "-fps_mode", "passthrough", join(dir, "%d.png")]).status, 0);
  const frames = readdirSync(dir).filter((name) => name.endsWith(".png")).map((name) => readFileSync(join(dir, name)).toString("base64"));
  assert.ok(new Set(frames).size > 1, `${frames.length} frames, all the same`);
}));

test("svg --animate writes again into its own folder", () => inFolder((dir, write) => {
  const file = write("c.md", mdOf(GOOD, BOARDS));
  for (let i = 0; i < 2; i++) done("export", file, "--format", "svg", "--animate", "700");
  assert.deepEqual(readdirSync(join(dir, "c-svg")).sort(), ["1.svg", "2.svg"]);
}));

test("export of a page or a file without a diagram is an error in every format", () => inFolder((dir, write) => {
  done("build", write("c.md", mdOf(GOOD)));
  const page = write("none.html", changed(read(join(dir, "c.html")), without(0))), file = write("words.md", "# Only words\n");
  for (const from of [page, file]) for (const args of [["svg"], ["png"], ["pdf"], ["pdf", "--single"], ["gif", "--animate", "500"]]) {
    const {status, out} = run("export", from, "--format", ...args, "-o", join(dir, "out"));
    assert.deepEqual([status, out], [1, `${from}: no diagram to export\n`], args.join(" "));
    assert.ok(!existsSync(join(dir, "out")));
  }
}));

test("a link opens the file of its board, however D2 quotes the name", () => inFolder((dir, write) => {
  const names = [`'say "hi"'`, `'it''s "x"'`, "shape", "'null'", '"a.b"', "two words"];
  done("export", write("one.d2", `${SET}${names.map((name, n) => `b${n}: {link: layers.${name}}`).join("\n")}\ndeep: {link: layers.shape.layers.'in "it"'}\nlayers: {\n${names.map((name) => `  ${name}: {c${name === "shape" ? `; layers: {'in "it"': {d: {link: _}}}` : ""}}`).join("\n")}\n}\n`), "--format", "svg");
  const linksOf = (name) => [...new Set([...read(join(dir, "one-svg", name)).matchAll(/ href="([^"]*)"/g)].map((it) => decodeURIComponent(it[1])))];
  const files = ["1-layers-say-hi.svg", "1-layers-it-s-x.svg", "1-layers-shape.svg", "1-layers-null.svg", "1-layers-a-b.svg", "1-layers-two-words.svg", "1-layers-shape-layers-in-it.svg"];
  assert.deepEqual(linksOf("1.svg"), files);
  assert.deepEqual(linksOf("1-layers-shape-layers-in-it.svg"), ["1-layers-shape.svg"]);
  assert.deepEqual(readdirSync(join(dir, "one-svg")).sort(), ["1.svg", ...files].sort());
}));

test("a command that fails makes no folder", () => inFolder((dir, write) => {
  const good = write("good.md", mdOf(GOOD)), words = write("words.md", "# Only words\n"), typo = write("typo.md", mdOf(`${GOOD}a -> oops\n`)), html = write("not.html", "<p>x");
  for (const [code, ...args] of [[1, "build", words], [1, "build", typo], [1, "build", typo, "--artifact", join(dir, "new", "site")], [2, "export", good, "--format", "bmp"], [1, "export", typo, "--format", "svg"], [2, "look", html], [2, "unpack", html]]) {
    const {status, out} = run(...args, "-o", join(dir, "new", "deep", "out"));
    assert.equal(status, code, out);
    assert.ok(!existsSync(join(dir, "new")), args.join(" "));
  }
  done("build", good, "-o", join(dir, "new", "a", "page.html"));
  done("unpack", join(dir, "new", "a", "page.html"), "-o", join(dir, "new", "b", "back.md"));
  assert.equal(read(join(dir, "new", "b", "back.md")), read(good));
}));

test("build with an artifact folder that it cannot write leaves no page", {skip: needsShell || (process.getuid?.() === 0 && "root writes everywhere")}, () => inFolder((dir, write) => {
  const file = write("c.md", mdOf(GOOD)), locked = join(dir, "locked");
  mkdirSync(locked, {mode: 0o555});
  for (const artifact of [locked, join(locked, "deep", "site")]) {
    const {status, out} = run("build", file, "--artifact", artifact);
    assert.equal(status, 1, out);
    assert.ok(out.includes(locked) && !out.includes("OK "), out);
    assert.ok(!existsSync(join(dir, "c.html")));
  }
}));

test("a folder in the place of a file, and a file in the place of a folder, are wrong calls that name the path", () => inFolder((dir, write) => {
  const file = write("c.md", mdOf(GOOD)), text = write("mine.txt", "mine"), folder = join(dir, "folder"), page = join(dir, "c.html");
  done("build", file);
  for (const name of ["", "x.md", "x.d2", "x.html"]) mkdirSync(join(folder, name), {recursive: true});
  const wrong = (says, ...args) => { const {status, out} = run(...args); assert.equal(status, 2, `${args.join(" ")}: ${out}`); for (const words of says) assert.ok(out.includes(words), out); assert.doesNotMatch(out, /EISDIR|ENOTDIR|EEXIST/); };
  for (const [command, name, takes, ...more] of [["build", "x.md", ".d2"], ["check", "x.d2", ".md"], ["fmt", "x.md", ".d2"], ["serve", "x.md", ".md"], ["export", "x.html", ".html", "--format", "svg"], ["export", "x.md", ".html", "--format", "svg"], ["look", "x.html", ".html"], ["unpack", "x.html", ".html"], ["look", "", ".html"]]) wrong([`${join(folder, name)} is a folder`, `${command} takes `, takes], command, join(folder, name), ...more);
  for (const [option, ...args] of [["-o", "look", page], ["-o", "export", file, "--format", "svg"], ["--artifact", "build", file]]) for (const to of [text, join(text, "deep", "out")]) wrong([`${text} is a file`, option], ...args, option, to);
  for (const args of [["build", file], ["unpack", page]]) {
    wrong([`${folder} is a folder`, "-o"], ...args, "-o", folder);
    wrong([`${text} is a file`, "-o"], ...args, "-o", join(text, "deep", "out"));
  }
  wrong([`${text}`, "look takes a page that build wrote"], "look", text);
  wrong([`${text}`, ".md", ".d2", ".html"], "export", text, "--format", "svg");
  mkdirSync(join(dir, "site", "index.html"), {recursive: true});
  const {status, out} = run("build", file, "--artifact", join(dir, "site"));
  assert.deepEqual([status, out.includes("holds index.html, which build did not make")], [1, true], out);
  assert.equal(read(text), "mine");
}));

test("export of a page warns of what build refuses, and stops only at what D2 refuses", () => inFolder((dir, write) => {
  done("build", write("c.md", mdOf(GOOD, GOOD)));
  const html = read(join(dir, "c.html")), saved = (name, ...sources) => write(name, changed(html, (data) => sources.forEach((source, n) => { data.diagrams[n].source = source; })));
  const sketch = saved("sketch.html", `${GOOD}b -> extra\n`, "x\n"), {status, out} = run("export", sketch, "--format", "svg");
  assert.equal(status, 0, out);
  assert.match(out, /^warning: .*sketch\.html \(unpacked\):18: block "extra" is not declared.*\(diagram "Part 1"\)$/m);
  assert.match(out, /^warning: .*the diagram does not set layout-engine and theme.*\(diagram "Part 2"\)$/m);
  assert.deepEqual(readdirSync(join(dir, "sketch-svg")).sort(), ["1.svg", "2.svg"]);
  assert.doesNotMatch(done("export", join(dir, "c.html"), "--format", "svg"), /warning/);

  const broken = run("export", saved("broken.html", `${GOOD}b -> extra\n`, `${SET}a: {\n`), "--format", "svg");
  assert.equal(broken.status, 1, broken.out);
  assert.match(broken.out, /^warning: .*"extra" is not declared/m);
  assert.equal(broken.out.match(/must be terminated/g).length, 1, "an error of D2 is no warning too");
  assert.ok(!existsSync(join(dir, "broken-svg")));
}));

test("--help says what export, look, unpack, and exit code 1 do", () => {
  const help = done("--help").replace(/\s+/g, " ");
  assert.match(help, /export <file \| page\.html> [^<]*(<folder>\] )?write each diagram and each board as a file, or with --animate one file for each diagram/);
  assert.match(help, /look <page\.html> .*?write each diagram and each board as a PNG/);
  assert.match(help, /unpack <page\.html> .*?it writes over no file/);
  assert.match(help, /1 the files have an error, nothing is written, but look keeps the pictures of the diagrams that drew;/);
});

test("look keeps the pictures of the diagrams that drew, and makes no folder without one", {timeout: 120_000, skip}, () => inFolder((dir, write) => {
  done("build", write("c.md", mdOf(GOOD, GOOD)));
  const html = read(join(dir, "c.html")), look = (name, count) => run("look", write(name, changed(html, (data) => { for (const it of data.diagrams.slice(-count)) it.source = `${SET}a: {\n`; })));
  assert.equal(look("one.html", 1).status, 1);
  assert.deepEqual(readdirSync(join(dir, "one-png")), ["1.png"]);
  assert.equal(look("all.html", 2).status, 1);
  assert.ok(!existsSync(join(dir, "all-png")));
}));

test("a built page opens in Read, a served one in Studio, and the concept file decides over both", () => inFolder(async (dir, write) => {
  const heads = {none: "", lang: "---\nlang: uk\n---\n\n", read: "---\nopen: read\n---\n\n", studio: "---\nlang: uk\nopen: studio\n---\n\n"}, seen = {};
  for (const [name, head] of Object.entries(heads)) {
    const file = write(`${name}.md`, head + mdOf(GOOD)), page = join(dir, `${name}.html`), site = join(dir, `${name}-site`);
    done("build", file, "--artifact", site);
    const {url, close} = await startServer(file);
    try { seen[name] = [modeOf(read(page)), dataOf(read(page)).open, modeOf(read(join(site, "index.html"))), modeOf(await (await fetch(url)).text())]; } finally { await close(); }
    done("unpack", page, "-o", join(dir, "back", `${name}.md`));
    assert.equal(read(join(dir, "back", `${name}.md`)), read(file), "unpack gives the settings as they were written");
  }
  assert.deepEqual(seen, {none: ["read", "read", "read", "studio"], lang: ["read", "read", "read", "studio"], read: ["read", "read", "read", "read"], studio: ["studio", "studio", "studio", "studio"]});
  done("build", write("one.d2", GOOD));
  assert.equal(modeOf(read(join(dir, "one.html"))), "read");
}));

test("look and export give the same pictures of a page that opens in Read and in Studio", {timeout: 180_000, skip}, () => inFolder((dir, write) => {
  for (const view of ["read", "studio"]) {
    done("build", write(`${view}.md`, `---\nopen: ${view}\n---\n\n${mdOf(GOOD, BOARDS)}`));
    done("look", join(dir, `${view}.html`), "-o", join(dir, view, "look"));
    for (const format of ["svg", "png"]) done("export", join(dir, `${view}.html`), "--format", format, "-o", join(dir, view, format));
  }
  for (const [kind, format] of [["look", "png"], ["svg", "svg"], ["png", "png"]]) {
    assert.deepEqual(readdirSync(join(dir, "read", kind)).sort(), [`1.${format}`, `2-layers-inner.${format}`, `2.${format}`]);
    for (const name of readdirSync(join(dir, "read", kind))) assert.ok(readFileSync(join(dir, "read", kind, name)).equals(readFileSync(join(dir, "studio", kind, name))), `${kind}/${name}`);
  }
}));

test("unpack names each diagram that the reader deleted, and a renamed one is not deleted", () => inFolder((dir, write) => {
  done("build", write("c.md", mdOf(GOOD, BOARDS, GOOD)));
  const html = read(join(dir, "c.html")), unpack = (name, change) => done("unpack", write(name, changed(html, change)), "-o", join(dir, `${name}.md`));
  const renamed = (data) => { data.prose[0] = data.prose[0].replace("Part 1", "New name"); };
  const out = unpack("deleted.html", (data) => { without(1)(data); renamed(data); });
  assert.match(out, /comments\ndeleted by the reader: "Part 2"\n$/);
  assert.match(unpack("two.html", (data) => { const [one, two] = data.diagrams; data.diagrams.splice(0, 2); data.prose.splice(0, 3, "# Title\n\nWords.\n\n## Part 3\n\n"); data.gone = [{n: 0, built: one.built}, {n: 1, built: two.built}]; }), /\ndeleted by the reader: "Part 1"\ndeleted by the reader: "Part 2"\n$/);
  assert.doesNotMatch(unpack("renamed.html", renamed), /deleted/);
}));
