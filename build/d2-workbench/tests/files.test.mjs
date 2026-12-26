// What a command does to files that are there already: a link, permissions, the form of a text, and the files of the user in a folder.
// Run from the repository root:
//   node --test build/**/d2-workbench/tests/files.test.mjs
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {skip} from "./chrome-page.mjs";
import {SKILL, skillUrl} from "./skill-path.mjs";
const {settingsBlock} = await import(skillUrl("assets/page-lib.js"));
const {writeWhole} = await import(skillUrl("scripts/lib/concept.mjs"));
const {startServer} = await import(skillUrl("scripts/lib/serve.mjs"));
const {hasFfmpeg} = await import(skillUrl("scripts/lib/export.mjs"));

const COMMAND = join(SKILL, "scripts/workbench.mjs");
const run = (...args) => { const {status, stdout, stderr} = spawnSync(process.execPath, [COMMAND, ...args], {encoding: "utf8", timeout: 90_000}); return {status, out: stdout + stderr}; };
const done = (...args) => { const {status, out} = run(...args); assert.equal(status, 0, out); return out; };
const D2 = `${settingsBlock({"layout-engine": "tala", theme: 0, sketch: false})}a\n`, MD = `# Title\n\nWords.\n\n## One\n\n\`\`\`d2\n${D2}\`\`\`\n\nEnd.\n`;
const inFolder = async (work) => { const dir = mkdtempSync(join(tmpdir(), "d2-files-test-")); try { return await work(dir, (name, text) => { const path = join(dir, name); writeFileSync(path, text); return path; }); } finally { rmSync(dir, {recursive: true, force: true}); } };
const PICTURES_OF_A_USER = {png: "\x89PNG\r\n\x1a\nmine", pdf: "%PDF-1.4\nmine\n%%EOF\n", gif: "GIF89amine", svg: '<svg data-d2-version="v0.12.0">mine</svg>\n'}, markOf = (format) => format === "svg" ? "\n<!-- made by d2-workbench -->\n" : "\n% made by d2-workbench\n";
const read = (path) => readFileSync(path, "utf8"), modeOf = (path) => statSync(path).mode & 0o777;
async function saved(file, change) {
  const {url, close} = await startServer(file);
  try {
    const data = await (await fetch(`${url}data`)).json(), body = {rev: data.server, prose: data.prose, sources: data.diagrams.map((it) => it.source)};
    change(body);
    const reply = await fetch(`${url}save`, {method: "POST", body: JSON.stringify(body)});
    assert.equal(reply.status, 200, await reply.text());
  } finally { await close(); }
}
const reword = (body) => { body.prose[0] = body.prose[0].replace("Words.", "Changed."); };

test("a save goes to the file that a link names, and keeps the link and the permissions", () => inFolder(async (dir, write) => {
  mkdirSync(join(dir, "real"));
  const real = write("real/c.md", MD), link = join(dir, "c.md");
  chmodSync(real, 0o600);
  symlinkSync("real/c.md", link);
  await saved(link, reword);
  assert.ok(lstatSync(link).isSymbolicLink());
  assert.equal(read(real), MD.replace("Words.", "Changed."));
  assert.equal(modeOf(real), 0o600);
  assert.deepEqual([readdirSync(dir).sort(), readdirSync(join(dir, "real"))], [["c.md", "real"], ["c.md"]], "no part of a file stays");

  writeFileSync(real, MD.replace("\na\n", "\na   ->   b: go; b\n"));
  done("fmt", link);
  assert.ok(lstatSync(link).isSymbolicLink());
  assert.match(read(real), /a -> b: go/);
  assert.equal(modeOf(real), 0o600);
}));

test("a link to a link, a link to a file that is not there yet, and a mode that the umask would cut", () => inFolder((dir) => {
  mkdirSync(join(dir, "real"));
  const [one, two] = ["one", "two"].map((name) => join(dir, name));
  symlinkSync("two", one);
  symlinkSync("real/new", two);
  writeWhole(one, "first");
  assert.equal(read(join(dir, "real", "new")), "first");
  chmodSync(join(dir, "real", "new"), 0o666);
  writeWhole(one, "second");
  assert.deepEqual([read(two), modeOf(two)], ["second", 0o666]);
  assert.ok([one, two].every((path) => lstatSync(path).isSymbolicLink()));
  const loop = join(dir, "loop");
  symlinkSync("loop", loop);
  assert.throws(() => writeWhole(loop, "x"), {code: "ELOOP"});
}));

test("a save and fmt keep the BOM and the line ending of a file: with both endings its first line decides, but only for a save that changes something, and no line gets a second CR", () => inFolder(async (dir, write) => {
  const crlf = (text) => `\uFEFF${text.replaceAll("\n", "\r\n")}`, text = `---\nlang: uk\n---\n\n${MD}`, file = write("c.md", crlf(text));
  await saved(file, reword);
  assert.equal(read(file), crlf(text.replace("Words.", "Changed.")));
  const mixed = [MD.replace("\n", "\r\n"), MD.replace("Words.\n", "Words.\r\n")];
  for (const [n, now] of [MD.replaceAll("\n", "\r\n"), MD].entries()) {
    writeFileSync(file, mixed[n]);
    await saved(file, () => {});
    assert.equal(read(file), mixed[n]);
    await saved(file, reword);
    assert.equal(read(file), now.replace("Words.", "Changed."));
  }
  writeFileSync(file, crlf(MD));
  await saved(file, (body) => { body.sources[0] = `${D2}b\r\nc\n`; });
  assert.equal(read(file), crlf(MD.replace(D2, `${D2}b\nc\n`)));

  const one = write("one.d2", crlf(`${D2}a   ->   b: go; b\n`));
  done("fmt", one);
  assert.match(read(one), /^\uFEFFvars: \{\r\n/);
  assert.doesNotMatch(read(one), /[^\r]\n/);
}));

test("build --artifact writes only into a folder of its own", () => inFolder((dir, write) => {
  const file = write("c.md", MD), folder = join(dir, "site"), page = join(dir, "c.html"), build = () => run("build", file, "--artifact", folder);
  mkdirSync(folder);
  for (const name of ["worker.js", "vim.js"]) write(`site/${name}`, "mine");
  const {status, out} = build();
  assert.equal(status, 1);
  assert.ok(out.includes(`${folder} holds vim.js, which build did not make; name a new or empty folder with --artifact`), out);
  assert.deepEqual(readdirSync(folder).map((name) => read(join(folder, name))), ["mine", "mine"]);
  assert.ok(!existsSync(page), "a refused build writes nothing");

  for (const name of readdirSync(folder)) rmSync(join(folder, name));
  write("site/.DS_Store", "");
  assert.equal(build().status, 0, "an empty folder that a person opened");
  assert.equal(build().status, 0, "the folder of an earlier build");
  write("site/index.html", "<p>mine</p>");
  assert.ok(build().out.includes("holds index.html, which build did not make"), "it names the file that is not of this skill, not a part");
  assert.equal(read(join(folder, "index.html")), "<p>mine</p>");
}));

test("export writes only into a folder of its own, also with pictures of an earlier export in it", () => inFolder((dir, write) => {
  const file = write("c.md", MD.replace(D2, `${D2}layers: {\n  вид: {\n    b\n  }\n}\n`)), folder = join(dir, "pics"), export_ = () => run("export", file, "--format", "svg", "-o", folder);
  mkdirSync(folder);
  for (const [name, make] of [["logo.svg", () => write("pics/logo.svg", '<svg data-d2-version="v0.12.0">')], ["1.svg", () => write("pics/1.svg", "mine")], ["7.svg", () => mkdirSync(join(folder, "7.svg"))]]) {
    make();
    const {status, out} = export_();
    assert.equal(status, 1, name);
    assert.ok(out.includes(`${folder} holds ${name}, which export did not make; name a new or empty folder with -o`), out);
    assert.deepEqual(readdirSync(folder), [name]);
    if (name === "1.svg") assert.equal(read(join(folder, name)), "mine");
    rmSync(join(folder, name), {recursive: true});
  }
  assert.equal(export_().status, 0);
  assert.ok(read(join(folder, "1.svg")).endsWith(`</svg>${markOf("svg")}`), "the mark is a comment after the root element");
  for (const [name, text] of [["9-old-board.svg", read(join(folder, "1.svg"))], ["1.gif", `GIF89a${markOf("gif")}`], [".DS_Store", ""]]) write(`pics/${name}`, text);
  const {status, out} = export_();
  assert.equal(status, 0, out);
  assert.deepEqual(readdirSync(folder).sort(), [".DS_Store", "1.gif", "1-layers-вид.svg", "1.svg", "9-old-board.svg"].sort());
}));

test("an svg, a png, a pdf, and a gif of the user with the name of an exported picture stay, also when it is an exported one that another program changed", () => inFolder((dir, write) => {
  const file = write("c.md", MD), folder = join(dir, "pics");
  mkdirSync(folder);
  for (const [format, picture] of Object.entries(PICTURES_OF_A_USER)) for (const text of [picture, `${picture}${markOf(format)}changed`]) {
    const name = `1.${format}`, path = join(folder, name);
    writeFileSync(path, text, "latin1");
    const {status, out} = run("export", file, "--format", format, ...(format === "gif" ? ["--animate", "500"] : []), "-o", folder);
    assert.ok(readFileSync(path, "latin1") === text, `${name} is as it was: ${out}`);
    assert.equal(status, 1, out);
    assert.ok(out.includes(`${folder} holds ${name}, which export did not make; name a new or empty folder with -o`), out);
    rmSync(path);
  }
}));

test("export writes again into the folder of an earlier export and of look", {timeout: 180_000, skip}, () => inFolder((dir, write) => {
  const file = write("c.md", MD), folder = join(dir, "pics");
  done("build", file);
  done("look", join(dir, "c.html"), "-o", folder);
  for (const format of ["png", "pdf", ...(hasFfmpeg() ? ["gif"] : [])]) for (let time = 0; time < 2; time++) done("export", file, "--format", format, ...(format === "gif" ? ["--animate", "500"] : []), "-o", folder);
}));

test("look writes only into a folder of its own", {timeout: 120_000}, async (t) => inFolder(async (dir, write) => {
  done("build", write("c.md", MD));
  const page = join(dir, "c.html"), folder = join(dir, "pics"), look = () => run("look", page, "-o", folder);
  mkdirSync(folder);
  for (const text of ["mine", PICTURES_OF_A_USER.png]) {
    writeFileSync(join(folder, "1.png"), text, "latin1");
    const {status, out} = look();
    assert.ok(readFileSync(join(folder, "1.png"), "latin1") === text, `1.png is as it was: ${out}`);
    assert.equal(status, 1);
    assert.ok(out.includes(`${folder} holds 1.png, which look did not make; name a new or empty folder with -o`), out);
  }
  rmSync(join(folder, "1.png"));
  await t.test("and again into the folder of an earlier look", {skip}, () => {
    for (const time of ["first", "second"]) { const {status, out} = look(); assert.equal(status, 0, `${time}: ${out}`); }
    assert.deepEqual(readdirSync(folder), ["1.png"]);
  });
}));
