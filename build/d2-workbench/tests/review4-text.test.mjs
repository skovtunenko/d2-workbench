// Sentences of SKILL.md, of the references, and of the flow that a fourth review found false or missing: what a sentence says of the program is asked of the program here.
// Run from the repository root:
//   node --test build/**/d2-workbench/tests/review4-text.test.mjs
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {SKILL, skillUrl} from "./skill-path.mjs";
const {optionsFor, settingsBlock} = await import(skillUrl("assets/page-lib.js"));
const {withD2} = await import(skillUrl("scripts/lib/engine.mjs"));
const {checkDiagrams} = await import(skillUrl("scripts/lib/page.mjs"));

const read = (file) => readFileSync(join(SKILL, file), "utf8"), beside = (file) => new URL(`../${file}`, import.meta.url), flow = readFileSync(beside("flow.kdl"), "utf8");
const SET = settingsBlock();
const between = (text, from, to) => { const start = text.indexOf(from), end = text.indexOf(to, start + from.length); assert.ok(start >= 0 && end > start, `${from} … ${to}`); return text.slice(start, end); };
const folder = () => mkdtempSync(join(tmpdir(), "d2-workbench-test-"));
const run = (...args) => { const {status, stdout, stderr} = spawnSync(process.execPath, [join(SKILL, "scripts/workbench.mjs"), ...args], {encoding: "utf8"}); return {status, out: stdout + stderr}; };
const written = (name, text) => { const file = join(folder(), name); writeFileSync(file, text); return file; };

test("shape: hierarchy is layout: hierarchical, and the table of old notation says what to write", async () => {
  const tree = "a: A\nb: B\nc: C\nd: D\ne: E\na -> b\na -> c\nb -> d\nc -> e\nd -> e\ne -> a\n", inside = (line) => `box: Box {\n${line}${tree}}\n`;
  await withD2(async (d2) => {
    const places = async (text) => (await d2.compile(text, {})).diagram.shapes.map(({id, pos}) => [id, pos.x, pos.y]);
    for (const at of [(line) => line + tree, inside]) {
      assert.deepEqual(await places(SET + at("shape: hierarchy\n")), await places(SET + at("layout: hierarchical\n")));
    }
  });
  assert.match(read("references/convert.md"), /^\| `shape: hierarchy` \| `layout: hierarchical` \| a warning \|$/m);
});

test("export refuses a file without its settings, and Review says which copy gives the picture", () => {
  const file = written("bare.d2", "a: A\nb: B\na -> b\n"), {status, out} = run("export", file, "--format", "svg");
  assert.equal(status, 1);
  assert.match(out, /write layout-engine: tala and a theme/);
  assert.equal(existsSync(file.replace(/\.d2$/, "-svg")), false, "no file is written");
  const review = between(read("SKILL.md"), "## Review\n", "## Animate\n");
  assert.match(review, /When `export` refuses the file, export a copy that has the corrections you propose, as \[Export diagrams\]\(references\/export\.md\) says for a D2 file from elsewhere, and say so/);
  assert.match(between(flow, "step pictures ", "step read-pictures "), /Exit 1, `export` refuses the file: export a copy in the scratch area/);
});

test("an error of D2 hides the undeclared blocks and classes of its diagram, not those of the next one, and the text says so", () => {
  const body = "a: A\na -> bb\na.class: nope\n", bad = "x: {direction: LR}\n", hidden = [/block "bb" is not declared/, /class "nope" is not declared/];
  const whole = run("check", written("a.d2", body)), cut = run("check", written("b.d2", body + bad));
  assert.deepEqual([whole.status, cut.status], [1, 1]);
  assert.match(cut.out, /direction must be one of/);
  assert.match(cut.out, /write layout-engine: tala and a theme/, "the settings block is still checked");
  for (const finding of hidden) { assert.match(whole.out, finding); assert.doesNotMatch(cut.out, finding); }
  const two = run("check", written("c.md", `# T\n\n## One\n\n\`\`\`d2\n${bad}\`\`\`\n\n## Two\n\n\`\`\`d2\n${body}\`\`\`\n`));
  for (const finding of hidden) assert.match(two.out, finding, "the next diagram gets all its checks");
  assert.match(between(read("SKILL.md"), "### 4. Build and look\n", "### 5. Hand over\n"), /An error of D2 itself stops the other checks of that diagram, so the next run can show more/);
  assert.match(between(read("SKILL.md"), "## Review\n", "## Animate\n"), /When D2 refuses a diagram, its other checks do not run, except the one for the settings block: say in the reply that the list for that diagram is not complete/);
  assert.match(between(flow, "step check ", "step report "), /An error of D2 stops the other checks of its diagram/);
});

test("a second export leaves the picture of a board that is gone and the files of other options, and the export reference says what to do", () => {
  const text = (name) => `${SET}a: A\nsteps: {\n  ${name}: {\n    a.style.stroke-width: 4\n  }\n}\n`, file = written("a.d2", text("one")), out = file.replace(/\.d2$/, "-svg");
  assert.equal(run("export", file, "--format", "svg").status, 0);
  writeFileSync(file, text("two"));
  const again = run("export", file, "--format", "svg");
  assert.match(again.out, /: 2 files/);
  assert.deepEqual(readdirSync(out).sort(), ["1-steps-one.svg", "1-steps-two.svg", "1.svg"]);
  assert.doesNotMatch(again.out, /1-steps-one/, "export prints only what it wrote");
  assert.match(run("export", file, "--format", "svg", "--animate", "1500").out, /: 1 file\n/);
  assert.equal(readdirSync(out).length, 3, "the still files stay beside the one that plays");
  assert.match(read("references/export.md"), /`export` prints each file that it writes and leaves the older pictures in the folder: those of a board that you renamed or removed, and those of an export with other options, such as the still files beside one of `--animate`\. Delete each older picture that the reply does not name, or export into a new folder with `-o`/);
});

test("which strip of twelve blocks falls below 9 px depends on the direction and the names, as the layout reference says", async () => {
  const words = "Ask Price Send Sign Plan Build Test Hand Pay File Close Rate".split(" ");
  const strip = (direction, names) => `${SET}direction: ${direction}\n${names.map((name, n) => `s${n}: ${name}\n`).join("")}${names.slice(1).map((_, n) => `s${n} -> s${n + 1}: then do it\n`).join("")}`;
  await withD2(async (d2) => {
    const small = async (...it) => (await checkDiagrams(d2, {diagrams: [{key: "", line: 1, source: strip(...it)}]}, {file: "strip"})).warnings.some((text) => /opens with labels/.test(text));
    const found = [];
    for (const direction of ["right", "down"]) if (!await small(direction, words)) found.push(direction);
    assert.deepEqual(found, ["right"], "the only strip of twelve words without the warning");
    assert.equal(await small("right", words.map((it) => `${it} for the whole job`)), true, "and not with longer names");
    const long = Array.from({length: 8}, () => "Ask the owner for a quote for this job");
    assert.deepEqual([await small("right", long), await small("down", long)], [true, false], "long names have larger labels downward");
  });
  const text = read("references/d2-layout.md");
  assert.match(text, /Downward, the labels are small early/);
  assert.match(text, /`direction: right` keeps them larger: twelve blocks of one word stay just above 9 px, and twelve with longer names do not/);
  assert.match(text, /Blocks of one word have larger labels to the right, and blocks with long names downward/);
  assert.doesNotMatch(text, /only turns the strip|downward they are as small as to the right/);
});

test("a title and a description each make the picture one image for a screen reader, and the text bans both", async () => {
  await withD2(async (d2) => {
    const opening = async (line) => { const text = `${SET.replace("theme: 0\n", `theme: 0\n${line}`)}a: A\n`; return /^[^>]*<svg [^>]*>/.exec(await d2.renderSVG(text, optionsFor(text)))[0]; };
    assert.doesNotMatch(await opening(""), /role="img"/);
    assert.match(await opening("title: T\n"), /role="img" aria-labelledby="[\w-]+-title"/);
    assert.match(await opening("description: D\n"), /role="img" aria-labelledby="[\w-]+-desc"/);
  });
  assert.match(read("references/d2-language.md"), /Leave `title` and `description` out: each one makes the whole picture one image for a screen reader/);
  const sourcesLogNotInPublicRepository = beside("UPSTREAM.md");
  if (existsSync(sourcesLogNotInPublicRepository)) assert.match(readFileSync(sourcesLogNotInPublicRepository, "utf8"), /with a title or a description, D2 sets `role="img"` on the whole picture/);
});

test("Export looks at every picture before the reply, and Animate says what to do without Chrome, in the flow as in the text", () => {
  assert.match(read("SKILL.md"), /inspect every picture and identify the files in the reply/);
  const steps = between(flow, "when export ", "when animate ");
  assert.ok(steps.indexOf("step export ") < steps.indexOf("step read-exported "), "the look comes after the export");
  assert.match(steps, /step read-exported by=llm """[^"]*Read each picture against the checklist/);
  assert.match(between(flow, "when animate ", "when edit-together "), /step draw-boards by=code[\s\S]*Exit 2, no browser that runs: ask to run it outside the sandbox/);
  assert.match(between(read("SKILL.md"), "## Animate\n", "## Export\n"), /When a sandbox blocks Chrome, do as for `look` in \[Build and look\]/);
});

test("a note that no comments file holds gets its answer in the reply, in the text and in the flow", () => {
  const revise = between(read("SKILL.md"), "## Revise\n", "## Review\n");
  assert.match(revise, /A note that no comments file holds, such as one of a pasted review, gets its change or its reason in the reply: write no record for it/);
  assert.match(revise, /Done when every note of the comments file is removed or has an answer there, every other note has its change or its reason in the reply/);
  assert.match(between(flow, "step apply ", "when convert "), /A note that no comments file holds gets its change or its reason in the reply/);
});
