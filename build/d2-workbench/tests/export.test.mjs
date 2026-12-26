// The command `export`: SVG from the engine alone; PNG, PDF, and GIF from headless Chrome.
// Run from the repository root:
//   node --test build/**/d2-workbench/tests/export.test.mjs
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {pathToFileURL} from "node:url";
import {chrome, open, skip} from "./chrome-page.mjs";
import {SKILL, skillUrl} from "./skill-path.mjs";
const {hasFfmpeg, namer} = await import(skillUrl("scripts/lib/export.mjs"));

const COMMAND = join(SKILL, "scripts/workbench.mjs");
const runWith = (env, ...args) => { const {status, stdout, stderr} = spawnSync(process.execPath, [COMMAND, ...args], {encoding: "utf8", env: {...process.env, ...env}, timeout: 90_000}); return {status, out: stdout + stderr}; };
const run = (...args) => runWith({}, ...args);
const done = (...args) => { const {status, out} = run(...args); assert.equal(status, 0, out); return out; };
const HEAD = "vars: {\n  d2-config: {\n    layout-engine: tala\n    theme: 0\n    sketch: false\n  }\n}\ndirection: right\n"; // 8 lines
const PLAIN = `${HEAD}a: Alpha\nb: Beta\na -> b: go\n`, TYPO = `${HEAD}orders\nshop\norders -> shpo\n`;
const BOARDS = `${HEAD}a: Alpha {\n  link: layers.inner\n}\nlayers: {\n  inner: {\n    c: Gamma\n  }\n}\nsteps: {\n  one: {\n    b: Beta\n  }\n}\n`;
const MD = `# Title\n\n## Plain\n\n\`\`\`d2\n${PLAIN}\`\`\`\n\n## Boards\n\n\`\`\`d2\n${BOARDS}\`\`\`\n`;
/** Runs `work` in a folder of its own; `write(name, text)` gives the path of a new file there. */
const inFolder = (work) => { const dir = mkdtempSync(join(tmpdir(), "d2-export-test-")); try { return work(dir, (name, text) => { const path = join(dir, name); writeFileSync(path, text); return path; }); } finally { rmSync(dir, {recursive: true, force: true}); } };
/** A folder of its own for `work`, which ends later. */
const inFolderLater = async (work) => { const dir = mkdtempSync(join(tmpdir(), "d2-export-test-")); try { return await work(dir, (name, text) => { const path = join(dir, name); writeFileSync(path, text); return path; }); } finally { rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 100}); } };
const sizeOf = (svg) => /viewBox="0 0 (\d+) (\d+)"/.exec(svg).slice(1).map(Number);

test("svg: one file for each diagram and each board, without a browser", () => inFolder((dir, write) => {
  const file = write("c.md", MD), none = {CHROME_BIN: join(dir, "none")}, {status, out} = runWith(none, "export", file, "--format", "svg");
  assert.equal(status, 0, out);
  const read = (name) => readFileSync(join(dir, "c-svg", name), "utf8");
  assert.deepEqual(readdirSync(join(dir, "c-svg")).sort(), ["1.svg", "2-layers-inner.svg", "2-steps-one.svg", "2.svg"]);
  for (const [name, label] of [["1.svg", "Beta"], ["2.svg", "Alpha"], ["2-layers-inner.svg", "Gamma"], ["2-steps-one.svg", "Beta"]]) assert.ok(read(name).startsWith("<svg") && read(name).includes(`>${label}<`), name);
  assert.match(read("2.svg"), /<a href="2-layers-inner\.svg"/, "a link to a board opens the file of that board");
  done("export", write("one.d2", PLAIN), "--format", "svg", "-o", join(dir, "deep", "out"));
  assert.deepEqual(readdirSync(join(dir, "deep", "out")), ["1.svg"]);
}));

test("svg --animate: a diagram with boards becomes one picture that plays them", () => inFolder((dir, write) => {
  done("export", write("c.md", MD), "--format", "svg", "--animate", "700", "-o", join(dir, "out"));
  assert.deepEqual(readdirSync(join(dir, "out")).sort(), ["1.svg", "2.svg"]);
  const [still, plays] = ["1.svg", "2.svg"].map((name) => readFileSync(join(dir, "out", name), "utf8"));
  assert.ok(["Alpha", "Beta", "Gamma"].every((label) => plays.includes(`>${label}<`)));
  assert.match(plays, /animation: d2Transition-[\w-]+ 2100ms/, "three boards of 700 ms");
  assert.doesNotMatch(still, /d2Transition/);
  done("export", write("dark.d2", BOARDS.replace("theme: 0", "theme: 200")), "--format", "svg", "--animate", "700");
  assert.match(readFileSync(join(dir, "dark-svg", "1.svg"), "utf8"), /^<svg style="background: #1E1E2E" /, "the frame around a smaller board has the color of the theme");
  // an interval in the text of a diagram does not make each board of it play alone
  done("export", write("own.d2", BOARDS.replace("    theme: 0\n", "    theme: 0\n    animate-interval: 900ms\n")), "--format", "svg");
  for (const name of readdirSync(join(dir, "own-svg"))) assert.doesNotMatch(readFileSync(join(dir, "own-svg", name), "utf8"), /d2Transition/, name);
}));

test("svg --animate: a link to a board stops the round and shows that board", {timeout: 60_000, skip}, () => inFolderLater(async (dir, write) => {
  done("export", write("one.d2", `${HEAD}a: Alpha {link: layers.inner}\nlayers: {\n  inner: {\n    c: Gamma {link: _}\n  }\n}\n`), "--format", "svg", "--animate", "100");
  const page = await open(pathToFileURL(join(dir, "one-svg", "1.svg")).href, dir, 'document.querySelector("svg")');
  try {
    // a machine that asks for less motion stands still, and there nothing proves that the click stopped the round
    await page.send("Emulation.setEmulatedMedia", {features: [{name: "prefers-reduced-motion", value: "no-preference"}]});
    const seen = (before) => page.run(`(async () => { ${before}; const seen = new Set(); for (let i = 0; i < 10; i++) { await new Promise((done) => setTimeout(done, 50)); seen.add([...document.querySelectorAll("[id^=d2-frame]")].filter((it) => getComputedStyle(it).opacity === "1").map((it) => /Alpha|Gamma/.exec(it.textContent)[0]).join()); } return [...seen].sort(); })()`);
    const click = (label) => seen(`[...document.querySelectorAll("a")].find((it) => it.textContent.includes("${label}")).dispatchEvent(new MouseEvent("click", {bubbles: true, cancelable: true}))`);
    assert.deepEqual([await seen(""), await click("Alpha"), await click("Gamma")], [["Alpha", "Gamma"], ["Gamma"], ["Alpha"]]);
  } finally { await page.close(); }
}));

test("a page gives the reader's texts", () => inFolder((dir, write) => {
  done("build", write("c.md", MD));
  const page = join(dir, "c.html"), html = readFileSync(page, "utf8");
  // the reader may draw a block that nobody declared
  const reader = write("reader.html", html.replace('"source":"' + JSON.stringify(PLAIN).slice(1), '"source":"' + JSON.stringify(PLAIN.replace("Beta", "Delta") + "b -> extra\n").slice(1)));
  assert.notEqual(readFileSync(reader, "utf8"), html);
  done("export", reader, "--format", "svg");
  const svg = readFileSync(join(dir, "reader-svg", "1.svg"), "utf8");
  assert.ok(svg.includes(">Delta<") && svg.includes(">extra<"));
  assert.equal(run("export", write("other.html", "<p>x"), "--format", "svg").status, 2);
}));

test("a file with an error or a wrong command writes nothing", () => inFolder((dir, write) => {
  const typo = write("typo.d2", TYPO), good = write("good.d2", PLAIN);
  const {status, out} = run("export", typo, "--format", "svg");
  assert.equal(status, 1);
  assert.ok(out.includes(`${typo}:11: block "shpo" is not declared`), out);
  for (const args of [[], ["--format", "bmp"], ["--format", "png", "--animate", "500"], ["--format", "gif"], ["--format", "svg", "--animate", "0"], ["--format", "svg", "--animate", "2s"], ["--format", "png", "--single"], ["--format", "svg", "-o", good]]) assert.equal(run("export", good, ...args).status, 2, args.join(" "));
  assert.equal(readFileSync(good, "utf8"), PLAIN);
  assert.deepEqual(readdirSync(dir).sort(), ["good.d2", "typo.d2"]);
}));

test("a link to a board with signs in its name opens the file of that board, whose name ends without a dash", () => inFolder((dir, write) => {
  const names = ["q. z", "it's", "<x> & y", "a (b)"], source = `${HEAD}${names.map((name, n) => `b${n}: B${n} {link: layers."${name}"}`).join("\n")}\nlayers: {\n${names.map((name) => `  "${name}": {c}`).join("\n")}\n}\n`;
  done("export", write("one.d2", source), "--format", "svg");
  const files = ["1-layers-q-z.svg", "1-layers-it-s.svg", "1-layers-x-y.svg", "1-layers-a-b.svg"], svg = readFileSync(join(dir, "one-svg", "1.svg"), "utf8");
  assert.deepEqual(readdirSync(join(dir, "one-svg")).sort(), ["1.svg", ...files].sort());
  assert.deepEqual([...new Set([...svg.matchAll(/ href="([^"]*)"/g)].map((it) => it[1]))], files);
}));

test("boards whose names differ only in signs or in case have files of their own", () => {
  const nameOf = namer();
  assert.deepEqual([[0, ""], [0, "layers.a b"], [0, "layers.a-b"], [0, "layers.A b"], [1, "layers.a b"]].map((it) => nameOf(...it)), ["1", "1-layers-a-b", "1-layers-a-b-2", "1-layers-A-b-3", "2-layers-a-b"]);
});

test("no browser that runs: exit code 2, also when a signal ends it", {skip: process.platform === "win32" && "needs a shell"}, () => inFolder((dir, write) => {
  const file = write("one.d2", PLAIN), page = join(dir, "one.html"), dies = join(dir, "dies");
  done("build", file);
  writeFileSync(dies, "#!/bin/sh\nkill -9 $$\n", {mode: 0o755});
  for (const CHROME_BIN of [join(dir, "none"), dies]) for (const args of [["export", file, "--format", "png"], ["export", file, "--format", "pdf"], ["look", page]]) {
    const {status, out} = runWith({CHROME_BIN}, ...args);
    assert.equal(status, 2, `${args[0]}: ${out}`);
  }
  assert.ok(!existsSync(join(dir, "one-png")) && !existsSync(join(dir, "one-pdf")));
}));

test("png and pdf: as large as the diagram, with its background", {timeout: 120_000, skip}, () => inFolder((dir, write) => {
  const file = write("c.md", MD);
  for (const format of ["svg", "png", "pdf"]) done("export", file, "--format", format);
  for (const name of ["1", "2", "2-layers-inner", "2-steps-one"]) {
    const read = (format) => readFileSync(join(dir, `c-${format}`, `${name}.${format}`)), [width, height] = sizeOf(read("svg").toString()), png = read("png"), pdf = read("pdf").toString("latin1");
    assert.deepEqual([png.toString("latin1", 1, 4), png.readUInt32BE(16), png.readUInt32BE(20)], ["PNG", 2 * width, 2 * height], name);
    assert.ok(pdf.startsWith("%PDF-"));
    const box = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(pdf).slice(1).map(Number);
    [width, height].forEach((side, i) => assert.ok(Math.abs(box[i] - side * 0.75) < 1, `${name}: ${box} for ${width}x${height}`));
    assert.equal(pdf.match(/\/Type \/Page\b/g).length, 1, "one page");
  }
}));

test("pdf --single: one file with a page for each diagram and board, in their order, each as large as its picture and whole", {timeout: 120_000, skip}, () => inFolder((dir, write) => {
  // the last picture is wider than the pages before it
  const text = (color) => `${MD}\n## Wide\n\n\`\`\`d2\n${HEAD}${Array.from({length: 8}, (_, n) => `b${n}: "Block number ${n}"`).join("\n")}\nb0 -> b1 -> b2 -> b3 -> b4 -> b5 -> b6 -> b7\nb7.style.fill: ${color}\n\`\`\`\n`;
  const pdfOf = (color, ...more) => { done("export", write(`${color}.md`, text(color)), "--format", "pdf", "--single", "-o", join(dir, color), ...more); return readFileSync(join(dir, color, "all.pdf"), "latin1").replace(/\(D:\d[^)]*\)/g, ""); };
  const [red, blue] = ["red", "blue"].map((color) => pdfOf(color));
  done("export", join(dir, "red.md"), "--format", "svg");
  const sizes = ["1", "2", "2-layers-inner", "2-steps-one", "3"].map((name) => sizeOf(readFileSync(join(dir, "red-svg", `${name}.svg`), "utf8"))), boxes = [...red.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((it) => it.slice(1).map(Number));
  assert.equal(red.match(/\/Type \/Page\b/g).length, sizes.length);
  sizes.forEach((size, n) => size.forEach((side, i) => assert.ok(Math.abs(boxes[n][i] - side * 0.75) < 1, `page ${n + 1}: ${boxes[n]} for ${size}`)));
  assert.ok(sizes[4][0] > 2 * sizes[0][0]);
  assert.notEqual(red, blue, "the last block of the wide page is in the file");
  pdfOf("red"); // a second run writes over its own file
  assert.deepEqual(readdirSync(join(dir, "red")), ["all.pdf"]);
}));

test("a picture wider than the window of the browser is whole", {timeout: 120_000, skip}, () => inFolder((dir, write) => {
  const row = (color) => `${HEAD}${Array.from({length: 12}, (_, n) => `b${n}: "Block number ${n}"`).join("\n")}\n${Array.from({length: 12}, (_, n) => `b${n}`).join(" -> ")}\nb11.style.fill: ${color}\n`;
  const [red, blue] = ["red", "blue"].map((color) => { done("export", write(`${color}.d2`, row(color)), "--format", "png"); return readFileSync(join(dir, `${color}-png`, "1.png")); });
  assert.ok(red.readUInt32BE(16) > 4000, "a wide picture");
  assert.ok(!red.equals(blue), "the last block is in the picture");
}));

test("a machine in dark mode gives the same picture", {timeout: 120_000, skip: skip || (process.platform === "win32" && "needs a shell")}, () => inFolder((dir, write) => {
  const file = write("one.d2", PLAIN.replace("theme: 0", "theme: 0\n    dark-theme: 200")), dark = write("dark", `#!/bin/sh\nexec "${chrome}" --blink-settings=preferredColorScheme=0 "$@"\n`);
  chmodSync(dark, 0o755);
  const [one, two] = [{}, {CHROME_BIN: dark}].map((env, n) => { const {status, out} = runWith(env, "export", file, "--format", "png", "-o", join(dir, `${n}`)); assert.equal(status, 0, out); return readFileSync(join(dir, `${n}`, "1.png")); });
  assert.ok(one.equals(two));
}));

test("gif: one file that shows the boards in turn", {timeout: 120_000, skip: skip || (!hasFfmpeg() && "no ffmpeg found")}, () => inFolder((dir, write) => {
  done("export", write("one.d2", BOARDS), "--format", "gif", "--animate", "500");
  const frames = join(dir, "%d.png"), gif = join(dir, "one-gif", "1.gif");
  assert.equal(spawnSync("ffmpeg", ["-v", "error", "-i", gif, "-vf", "select='eq(n,2)+eq(n,7)+eq(n,12)'", "-fps_mode", "passthrough", frames]).status, 0);
  const pictures = [1, 2, 3].map((n) => readFileSync(join(dir, `${n}.png`)).toString("base64"));
  assert.equal(new Set(pictures).size, 3, "three boards, three pictures");
}));

test("gif without ffmpeg: exit code 2", {skip}, () => inFolder((dir, write) => {
  const {status, out} = runWith({PATH: dir}, "export", write("one.d2", BOARDS), "--format", "gif", "--animate", "500");
  assert.equal(status, 2, out);
  assert.match(out, /no ffmpeg found/);
}));
