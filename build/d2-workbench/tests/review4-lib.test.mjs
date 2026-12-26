// What the page and the scripts share, without a browser: the defects that the fourth review found on 2026-12-26.
// Run from the repository root:
//   node --test build/**/d2-workbench/tests/review4-lib.test.mjs
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {after, test} from "node:test";
import {pathToFileURL} from "node:url";
import {SKILL, skillUrl} from "./skill-path.mjs";
const lib = await import(skillUrl("assets/page-lib.js"));
const {withD2} = await import(skillUrl("scripts/lib/engine.mjs"));

const {optionsFor, settingsBlock} = lib, SET = settingsBlock({"layout-engine": "dagre", theme: 0, sketch: false}), START = SET.split("\n").length - 1;
/** Compares the errors of each text, each as "<line of the text, from 1> <its first words>". */
const cases = (list) => () => withD2(async (d2) => {
  for (const [text, errors] of list) {
    const source = `${SET}${text}\n`, found = (await lib.findingsIn(d2, source, await d2.compile(source, optionsFor(source)))).errors.map(({from, message}) => `${from[0] - START + 1} ${message}`);
    assert.equal(found.length, errors.length, `${text}\nerrors: ${found.join("\n") || "none"}`);
    errors.forEach((words, i) => assert.ok(found[i].startsWith(words), `${text}\n${found[i]}\nis not\n${words}`));
  }
});

const noClass = (line, name) => `${line} class "${name}" is not declared`, ALL = "vars: {all: {a: {shape: circle}}}\n";
test("1: a class name is checked also when a variable defines the classes", cases([
  [`${ALL}classes: \${all}\nx: {class: typo}\ny: {class: a}`, [noClass(3, "typo")]],
  [`${ALL}classes: {...\${all}; own}\nx: {class: typo}\ny: {class: [a; own]}`, [noClass(3, "typo")]],
  // a variable that takes its classes from another one, and a class that a later line deletes
  ["vars: {base: {a: {shape: circle}}; all: {...${base}; b: {shape: oval}}}\nclasses: {...${all}}\nclasses.b: null\nx: {class: a}\ny: {class: b}", [noClass(5, "b")]],
  // each board has its own classes beside those of its base
  [`${ALL}classes: \${all}\nx: {class: a}\nlayers: {\n  l: {\n    vars: {all: {c: {shape: oval}}}\n    classes: \${all}\n    y: {class: [a; c]}\n    z: {class: typo}\n  }\n}\nw: {class: c}`, [noClass(12, "c"), noClass(9, "typo")]],
]));

const nothing = (line, text) => `${line} "${text}" deletes nothing`;
test("2: the second deletion of a block is an error, as that of an arrow", cases([
  ["a\na: null\na: null\nb", [nothing(3, "a: null")]],
  ["a\nb\na -> b\n(a -> b)[0]: null\n(a -> b)[0]: null", [nothing(5, "(a -> b)[0]: null")]],
  // a block goes with the blocks in it, and a glob deletes too
  ["a: {c}\na: null\na\na.c: null\nb", [nothing(4, "a.c: null")]],
  ["a\nb\n*: null\na: null\nc", [nothing(4, "a: null")]],
  // a line between the two makes the block again: its own, or that of an arrow
  ["a\na: null\na: A\na: null\nb", []],
  ["a\nb\na: null\na.c\na: null", []],
  // a board deletes a block of its base once, and the base keeps it
  ["a\nb\nscenarios: {\n  s: {\n    a: null\n    a: null\n  }\n  t: {a: null}\n}", [nothing(6, "a: null")]],
  // a suspend works on the block of all lines, and its message is not about a deletion
  ["a\nb\na: suspend\na: null", []],
]));

// ---------- the icons ----------
const HOME = mkdtempSync(join(tmpdir(), "d2-review4-test-")), ICON = "https://icons.d2lang.com/dev%2Fpostgresql.svg", COPY = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString("base64")}`;
after(() => rmSync(HOME, {recursive: true, force: true, maxRetries: 5, retryDelay: 100}));
test("3: an export warns about an icon whose copy in the page is not usable, and names it", async () => {
  // a copy of the skill without the set of icons: the page alone brings them
  const skill = join(HOME, "skill");
  cpSync(SKILL, skill, {recursive: true, filter: (path) => !path.endsWith("_icons")});
  const {dataFor, pageOf} = await import(pathToFileURL(join(skill, "scripts/lib/page.mjs")).href), {parseConcept} = await import(pathToFileURL(join(skill, "scripts/lib/concept.mjs")).href);
  const concept = parseConcept(`# T\n\n\`\`\`d2\n${SET}a: {icon: ${ICON}}\n\`\`\`\n`, "c");
  const exported = (copy) => {
    const file = join(HOME, "c.html");
    writeFileSync(file, pageOf(dataFor(concept, {name: "c", comments: [], icons: {[ICON]: copy}})));
    const {status, stdout, stderr} = spawnSync(process.execPath, [join(skill, "scripts/workbench.mjs"), "export", file, "--format", "svg"], {encoding: "utf8", timeout: 90_000});
    return [status, /^.*icon.*$/m.exec(stdout + stderr)?.[0] ?? "", readFileSync(join(HOME, "c-svg/1.svg"), "utf8").includes("https://icons.")];
  };
  assert.deepEqual(exported(COPY), [0, "", false]);
  for (const bad of ["missing", "https://example.com/a.svg", "data:image/png;base64,iVBORw0KGgo="]) {
    const [status, said, web] = exported(bad);
    assert.deepEqual([status, web], [0, true], bad);
    assert.match(said, /warning.*"dev\/postgresql\.svg"/, bad);
  }
});

test("4: the board that stands for a diagram is the first one with a block", () => withD2(async (d2) => {
  for (const [text, board] of [["a\nlayers: {l: {b}}", ""], ["layers: {l: {b}}", "layers.l"], ["steps: {1: {}; 2: {b}}", "steps.2"], ["scenarios: {s: {b}}", "scenarios.s"], ["layers: {l: {layers: {m: {b}}}}", "layers.l.layers.m"], ["layers: {l: {}}", null], ["direction: down", null]]) {
    const source = `${SET}${text}\n`;
    assert.equal(lib.frontOf(await d2.compile(source, optionsFor(source))), board, text);
  }
}));
