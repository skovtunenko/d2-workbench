// The checks of a diagram that compiles: the mistakes that D2 draws without a word. Each check has a text that passes and a text that fails.
// Run from the repository root:
//   node --test build/**/d2-workbench/tests/checks.test.mjs
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {pathToFileURL} from "node:url";
import {open, skip} from "./chrome-page.mjs";
import {SKILL, skillUrl} from "./skill-path.mjs";
const {addLine, boardIn, boardsOf, optionsFor, placesOf, settingsBlock, titleOf, whereIn} = await import(skillUrl("assets/page-lib.js"));
const {parseConcept} = await import(skillUrl("scripts/lib/concept.mjs"));
const {withD2} = await import(skillUrl("scripts/lib/engine.mjs"));
const {checkDiagrams, dataFor, pageOf} = await import(skillUrl("scripts/lib/page.mjs"));

const SET = settingsBlock();
/** What the build says about a text, [errors, warnings], each as "<line> <message>". The settings stand at the end, so the lines count from the first one of `source`. */
const saysOf = (d2) => async (source, settings = SET) => {
  const {errors, warnings} = await checkDiagrams(d2, {diagrams: [{key: "", line: 1, source: `${source}\n${settings}`}]}, {file: "x"});
  return [errors, warnings].map((list) => list.map((it) => it.replace(/^x:(\d+): /, "$1 ")));
};
/** Runs [text, errors, warnings] for each case: a list of patterns, one for each message. */
const cases = (list) => () => withD2(async (d2) => {
  const says = saysOf(d2);
  for (const [source, errors, warnings = [], settings] of list) {
    const said = await says(source, settings);
    for (const [n, expected] of [errors, warnings].entries()) {
      assert.equal(said[n].length, expected.length, `${source}\n${said[n].join("\n") || "said nothing"}`);
      expected.forEach((words, i) => assert.ok(said[n][i].startsWith(words), `${source}\n${said[n][i]}\nis not\n${words}`));
    }
  }
});

test("the examples and the fixture have no error and no warning", () => withD2(async (d2) => {
  const folder = join(SKILL, "examples"), files = readdirSync(folder).filter((name) => name.endsWith(".d2"));
  assert.ok(files.length >= 27);
  for (const file of files) assert.deepEqual(await checkDiagrams(d2, {diagrams: [{key: "", line: 1, source: readFileSync(join(folder, file), "utf8")}]}, {file}), {errors: [], warnings: []}, file);
  const fixture = readFileSync(new URL("cache-stampede.md", import.meta.url), "utf8");
  assert.deepEqual(await checkDiagrams(d2, parseConcept(fixture, "x"), {file: "x"}), {errors: [], warnings: []});
}));

const noClass = (line, name) => `${line} class "${name}" is not declared: correct its name, or declare it in classes`;
test("a class that nobody declared is an error at its line", cases([
  ["classes: {service: {shape: circle}}\nx\nx.class: service", []],
  ["classes: {service: {shape: circle}}\nx\nx.class: servce", [noClass(3, "servce")]],
  ["classes.a.shape: circle\nclasses: {b; C}\nx: {\n  class: [a; b; bb]\n}\ny: {class: c}\nx -> y: {class: ab}", [noClass(4, "bb"), noClass(7, "ab")]],
  ["classes: {a}\nclasses.a: null\nx: {class: a}", [noClass(3, "a")]],
  ["classes: {a}\nx; y\n*.class: aa", [noClass(3, "aa")]],
  ["classes: {\n  # a remark\n  a: {shape: circle}\n}\nx: {class: aa}", [noClass(5, "aa")]],
  ["classes: {}\nx: {class: aa}", [noClass(2, "aa")]],
  // a filter asks for a class and gives none; an empty class is none
  ["classes: {a}\nx: {class: a}\ny: {class: \"\"}\nz: {class: null}\n**: {\n  &class: a\n  style.opacity: 0.5\n}", []],
  // a class of the base holds in its scenarios, layers, and steps; a class of one board holds there and in the steps after it
  ["classes: {a}\nx: X\nlayers: {l: {b: {class: a}}}\nscenarios: {\n  s: {classes.own.shape: circle; x.class: own}\n  t: {x.class: own}\n}", [noClass(6, "own")]],
  ["x: X {width: 90; height: 90}\nsteps: {\n  s: {classes.own.style.opacity: 0.5; x.class: own}\n  t: {x.class: own; x.style.bold: false}\n}", []],
  ["x: X {width: 90; height: 90}\nsteps: {\n  s: {x.class: own; x.style.opacity: 0.5}\n  t: {x.style.opacity: 1}\n}", [noClass(3, "own")]],
  // classes can come from a variable, and a class whose name comes from one has no line of its own
  ["vars: {all: {a: {shape: circle}}}\nclasses: ${all}\nx: {class: a}", []],
  ["vars: {all: {a: {shape: circle}}}\nclasses: {\n  ...${all}\n}\nx: {class: a}", []],
  ["vars: {name: aa}\nclasses: {a}\nx: {class: ${name}}", [noClass(1, "aa")]],
]));

test("a glob without a match and a style that the next line replaces are warnings", cases([
  ["a\na*.style.fill: red\na.style.stroke: blue", []],
  ["a\nzz*.style.fill: red", [], ['2 The selector "zz*" did not match any shapes']],
  ["a\na.style.fill: red\na.style.fill: blue", [], ["2 The next assignment on line 3 replaces red with blue."]],
]));
test("a warning that names a second place counts its line in the file", () => withD2(async (d2) => {
  const {warnings} = await checkDiagrams(d2, {diagrams: [{key: "", line: 21, source: `${SET}a\na.style.fill: red\na.style.fill: blue\n`}]}, {file: "c.md"});
  assert.deepEqual(warnings, ["c.md:29: The next assignment on line 30 replaces red with blue. Remove the earlier assignment."]);
}));

const TALK = "layout: sequence\na: A\nb: B\na -> b: ask\n", oneMore = (line, id) => `${line} D2 draws "${id}" as one more actor: write "shape: edge-group" in it`;
test("a group of messages without its shape is a warning, and a real actor is not", cases([
  [`${TALK}again: retry {\n  shape: edge-group\n  a -> b: ask\n}`, []],
  [`${TALK}again: retry {\n  a -> b: ask\n}`, [], [oneMore(5, "again")]],
  [`${TALK}again: retry {\n  a.t -> a.t: waits\n}`, [], [oneMore(5, "again")]],
  [`${TALK}all: all {\n  shape: edge-group\n  part: part {\n    a.t -> b: ask\n  }\n}`, [], [oneMore(7, "part")]],
  [`${TALK}all: all {\n  shape: edge-group {branched: true}\n  part: part {\n    a -> b: ask\n  }\n}`, []],
  ["s: S {\n  layout: sequence\n  a; b\n  a -> b\n  g: G {\n    a -> b\n  }\n}", [], [oneMore(5, "s.g")]],
  ["layout: sequence\nours: {\n  shape: actor-group\n  a; b\n}\nours.a -> ours.b\ng: G {\n  ours.a -> ours.b\n}", [], [oneMore(7, "g")]],
  // actors: with spans that talk to each other, with nothing to do, and with spans that have the names of the others
  [`${TALK}c: C {\n  t1 -> t2: thinks\n}\nd: D`, []],
  [`${TALK}c: C\nc.a -> c.b: compares\nc -> a: tells`, []],
  // the old shape takes such a group for what it is
  ["shape: sequence_diagram\na\nb\na -> b\ng: G {\n  a -> b\n}", [], ["1 shape \"sequence_diagram\" uses the legacy"]],
]));

const noBlock = (line, id) => `${line} block "${id}" is not declared: correct its id, or give it a line of its own`;
test("suspend and unsuspend of an id that nobody declared are errors", cases([
  ["a\nb\nscenarios: {\n  s: {\n    **: suspend\n    a: unsuspend\n  }\n}", []],
  ["a\nb\nscenarios: {\n  s: {\n    **: suspend\n    aa: unsuspend\n  }\n}", [noBlock(6, "aa")]],
  ["a\nb\nscenarios: {\n  s: {\n    bb: suspend\n  }\n}", [noBlock(5, "bb")]],
  ["a: suspend\na\nb\nscenarios: {s: {a: unsuspend}}", []],
  ["core: {db; api}\nx\ncore: {\n  db: suspend\n  _.x: suspend\n  dbb: suspend\n}", [noBlock(6, "core.dbb")]],
  ["a\nb\na -> b\nscenarios: {s: {(a -> b)[0]: suspend}}", []],
]));
const nothing = (line, id) => `${line} "${id}: null" deletes nothing: correct the id, or delete this line`;
test("a layer starts empty, and a scenario and a step have the blocks of their base: null and suspend of any other id are errors", cases([
  ["a: A\nlayers: {\n  sub: {\n    b: B\n    a: null\n    a: suspend\n  }\n}", [nothing(5, "a"), noBlock(6, "a")]],
  ["a: A\nlayers: {\n  l: {b: B}\n  m: {\n    c: C\n    b: null\n  }\n}\nb: null", [nothing(6, "b"), nothing(9, "b")]],
  ["a: A\nlayers: {Sub: {b: B; c: C}}\nlayers.sub.b: null", []],
  ["a: A\nz: Z\nscenarios: {\n  s: {b: B; a: null}\n  t: {\n    a: suspend\n    b: null\n  }\n}", [nothing(7, "b")]],
  // a step has the blocks of the steps before it, and not those of the later ones
  ["a: A\nz: Z\nsteps: {\n  1: {\n    b: B\n    c: null\n  }\n  2: {c: C}\n  3: {b: null; a: suspend}\n}", [nothing(6, "c")]],
  ["a: A\nlayers: {\n  l: {\n    b: B; c: C\n    scenarios: {\n      s: {\n        b: null\n        a: null\n      }\n    }\n  }\n}", [nothing(8, "a")]],
  // a line that repeats another one does nothing, and its id is still right
  ["a: A\nb: B\nscenarios: {s: {**: suspend; a: suspend}}", []],
  ["a: A\nz: Z\nsteps: {\n  1: {b: B}\n  2: {b: suspend; b: suspend; a: suspend; a: suspend}\n}", []],
]));
test("a block of another board is not declared by it", cases([
  ["a: A\nlayers: {\n  sub: {\n    b: B\n    b -> a\n  }\n}", [noBlock(5, "a")]],
  ["a: A\nscenarios: {\n  s: {b: B; b -> a; a.style.bold: true}\n  t: {\n    c: C\n    c -> b\n  }\n}", [noBlock(6, "b")]],
]));

const RIGHT = "direction: right\nweb: Web\napi: API\nold cache: Cache {style.stroke-width: 2}\nweb -> api: asks\napi -> old cache: reads\n";
const step = (text) => `${RIGHT}steps: {\n  one: {${text}}\n}`, noLink = (id, at = "board steps.one") => `8 the caption of ${at} links to "${id}", and no block there has this id`;
test("a link of a caption to no block is a warning", cases([
  [step('annotation: "1. [Web](web) asks [the cache](<old cache>), see [the site](https://example.com) and `a[i](x)`"'), []],
  [step('annotation: "[Web](wbe) asks"'), [], [noLink("wbe")]],
  [step('annotation: "[the cache](old cache) and [it](<oldcache>)"'), [], [noLink("old cache"), noLink("oldcache")]],
  [step('annotation: "[the arrow]((web -> api)[0])"'), [], [noLink("(web -> api)[0]")]],
  ['a\nannotation: "[A](aa)"\nb', [], ['2 the caption of the diagram links to "aa"']],
]));
test("a step with the picture of the one before is a warning", cases([
  [`${RIGHT}steps: {\n  one: {web.style.stroke-width: 4}\n  two: {web.style.stroke-width: 1}\n}`, []],
  [`${RIGHT}steps: {\n  one: {annotation: first}\n  two: {annotation: second}\n}`, []],
  [`${RIGHT}steps: {\n  one: {web.style.stroke-width: 4}\n  two: {web.style.stroke-width: 4}\n}`, [], ["9 board steps.two shows the same picture as the one before it"]],
  [`${RIGHT}steps: {\n  one: {}\n}`, [], ["8 board steps.one shows the same picture"]],
  // a variant is no moment: only steps tell a story
  [`${RIGHT}scenarios: {\n  one: {}\n}`, []],
]));
const ELK = SET.replace("tala", "elk");
test("a step that moves the blocks is a warning, and a step that moves them a little is not", cases([
  [`${RIGHT}steps: {\n  one: {web.style.stroke-width: 6; (web -> api)[0].style.stroke-width: 6; api.style.font-size: 20}\n}`, []],
  [`${RIGHT}steps: {\n  one: {api.style.multiple: true; (web -> api)[0]: gets}\n}`, [], [], ELK],
  [`${RIGHT}steps: {\n  one: {(web -> api)[0]: asks for everything at once}\n}`, [], ['8 board steps.one moves a block, "web" by ']],
  [`${RIGHT}steps: {\n  one: {(web -> api)[0]: asks for everything at once}\n}`, [], ['8 board steps.one moves 2 blocks, "api" by '], ELK],
  [`${RIGHT}scenarios: {\n  one: {(web -> api)[0]: asks for everything at once}\n}`, []],
]));

const NAMES = ["q. z", "Крок 1: старт", "a#b", "it's", "a (b)", "a -> b", "(c)", "@x", "x.y.z", "plain name"];
test("a board draws under any name", () => withD2(async (d2) => {
  const source = `${SET}a: A {link: layers."q. z"}\nlayers: {\n${NAMES.map((name) => `  "${name}": {b: B; c: C; b -> c; steps: {"1. go": {b.style.stroke-width: 4}}}`).join("\n")}\n}\n`;
  const {errors, warnings} = await checkDiagrams(d2, {diagrams: [{key: "", line: 1, source}]}, {file: "x"});
  assert.deepEqual([errors, warnings], [[], []]);
  const compiled = await d2.compile(source, optionsFor(source)), boards = boardsOf(compiled.diagram);
  assert.equal(boards.length, 1 + 2 * NAMES.length);
  assert.deepEqual(boards.slice(0, 3), ["", 'layers."q. z"', 'layers."q. z".steps."1. go"']);
  assert.deepEqual(boards.map((board) => titleOf(board)), [[undefined, undefined], ...NAMES.flatMap((name) => [["layers", name], ["steps", "1. go"]])]);
  assert.equal(`root.${boards[1]}`, compiled.diagram.shapes[0].link, "the path is the one of D2's links");
  // a new block of the reader lands on its board
  const more = source + boards.slice(1).map((board, n) => `${addLine(board, `New ${n}`)}\n`).join(""), after = await d2.compile(more, optionsFor(more));
  for (const [n, board] of boards.slice(1).entries()) {
    assert.deepEqual([...placesOf(compiled, board).keys()], ["b", "c", "(b -> c)[0]"], board);
    assert.ok(placesOf(after, board).has(`New ${n}`), board);
  }
  assert.equal(boardIn(compiled, "layers.none"), undefined);
}));

test("a note finds its block on a board with signs in its name, also in the old form without quotes", () => {
  const boards = ["", "layers.a", 'layers."a (b)"', 'layers."a (b)".steps."it\'s"', 'layers."a.b"', 'layers."say \\"x\\""'];
  for (const [block, board, id] of [
    ["c", "", "c"], ["layers.a.c.d", "layers.a", "c.d"], ["layers.none.c", "", "layers.none.c"],
    ['layers."a (b)".c', boards[2], "c"], ['layers."a (b)".steps."it\'s".(c -> d)[0]', boards[3], "(c -> d)[0]"],
    ["layers.a (b).c", boards[2], "c"], ["layers.a (b).steps.it's.(c -> d)[0]", boards[3], "(c -> d)[0]"], ['layers.say "x".c', boards[5], "c"],
    // no older page could draw the board "a.b": this is the block b.c on the board a
    ["layers.a.b.c", "layers.a", "b.c"], ['layers."a.b".c', boards[4], "c"],
  ]) assert.deepEqual(whereIn(boards, block), {board, id}, block);
});

test("a D2 block that is no diagram has a warning, and a diagram that took the next one has an error, each at its line of the file", () => withD2(async (d2) => {
  const diagram = `\`\`\`d2\n${SET}a\n\`\`\`\n`, says = async (text) => { const concept = parseConcept(text, "x"), {errors, warnings} = await checkDiagrams(d2, concept, {file: "x"}), lines = text.split("\n"); return [errors, warnings].map((list) => list.map((it) => [lines[/^x:(\d+)/.exec(it)[1] - 1], it.split(": ")[1].split(":")[0]])); };
  const stray = "this D2 block is not a diagram", more = "another code block starts here, inside this diagram";
  assert.deepEqual(await says(`---\nlang: uk\n---\n\n# T\n\n\`\`\`D2\nx\n\`\`\`\n\n${diagram}\n- it\n\n  \`\`\`d2\n  b\n  \`\`\`\n\n${diagram}\n~~~d2\nc\n~~~\n\n\`\`\`d2 title=x\nd\n\`\`\`\n`), [[], [["```D2", stray], ["  ```d2", stray], ["~~~d2", stray], ["```d2 title=x", stray]]]);
  assert.deepEqual(await says(`# T\n\n\`\`\`d2\n${SET}a\n\n## Two\n\n${diagram}`), [[["```d2", more]], []]);
  // also when D2 does not take the text that came of it
  assert.deepEqual((await says(`# T\n\n\`\`\`d2\n${SET}a: {\n\n${diagram}`))[0][0], ["```d2", more]);
}));

test("a strip with small labels: the warning names the fold before a new direction", () => withD2(async (d2) => {
  const blocks = Array.from({length: 30}, (_, n) => `b${n}: a block with a long name`), [, [small, ...more]] = await saysOf(d2)(`direction: right\n${blocks.join("\n")}\n${blocks.slice(1).map((_, n) => `b${n} -> b${n + 1}`).join("\n")}`);
  assert.deepEqual(more, []);
  assert.match(small, /^1 opens with labels [\d.]+px high: fold it .*; a new direction leaves it a strip$/);
}));

test("build and check stop at an error and go on after a warning", () => {
  const dir = mkdtempSync(join(tmpdir(), "d2-checks-test-")), file = join(dir, "c.md");
  const run = (command, source) => { writeFileSync(file, `# T\n\n\`\`\`d2\n${SET}${source}\n\`\`\`\n`); const {status, stdout, stderr} = spawnSync(process.execPath, [join(SKILL, "scripts/workbench.mjs"), command, file], {encoding: "utf8"}); return [status, (stdout + stderr).replaceAll(file, "c.md")]; };
  try {
    for (const command of ["check", "build"]) {
      const [bad, words] = run(command, "x: {class: servce}");
      assert.equal(bad, 1, words);
      assert.ok(words.includes('c.md:11: class "servce" is not declared: correct its name, or declare it in classes (diagram "T")'), words);
      assert.ok(!existsSync(join(dir, "c.html")));
    }
    const [good, words] = run("build", "x\nzz*.style.opacity: 1");
    assert.equal(good, 0, words);
    assert.ok(words.includes('warning: c.md:12: The selector "zz*" did not match'), words);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test("the studio shows the findings as warnings, and opens a board under any name", {timeout: 60_000, skip}, async () => {
  const dir = mkdtempSync(join(tmpdir(), "d2-checks-test-")), file = join(dir, "c.html"), source = `${SET}a: A {class: servce; link: layers."q. z"}\nzz*.style.opacity: 1\nbb: suspend\nlayers: {"q. z": {b: B}; "a (b)": {c: C}}\n`;
  writeFileSync(file, pageOf(dataFor(parseConcept(`# T\n\n\`\`\`d2\n${source}\`\`\`\n`, "c"), {name: "c", comments: [{id: "n1", diagram: "T", block: "layers.a (b).c", label: "C", text: "From an older page", at: "2026-12-24T10:00:00.000Z"}]})));
  let page;
  try {
    page = await open(pathToFileURL(file).href, dir, "globalThis.d2Studio && document.querySelector('#pic [data-block]')", "1440,900");
    const {run} = page, until = (what) => run(`(async () => { for (let i = 0; i < 200 && !(${what}); i++) await new Promise((done) => setTimeout(done, 30)); return Boolean(${what}); })()`);
    assert.deepEqual((await run("d2Studio.doc.diagrams[0].problems.map((it) => [it.from[0], it.severity, it.message])")).map(([line, severity, message]) => [line, severity, message.split(/:| did/)[0]]),
      [[9, "warning", 'block "bb" is not declared'], [7, "warning", 'class "servce" is not declared'], [8, "warning", 'The selector "zz*"']]);
    assert.equal(await run('document.querySelector("#banner").hidden'), true, "the text draws");
    assert.deepEqual(await run('[...document.querySelectorAll("#boards button")].map((it) => [...it.children].map((one) => one.textContent))'), [["Overview"], ["layers", "q. z"], ["layers", "a (b)"]]);
    await run('document.querySelectorAll("#boards button")[1].click()');
    assert.ok(await until("d2Studio.ui.board && d2Studio.ui.places.has('b')"));
    assert.equal(await run("d2Studio.ui.board"), 'layers."q. z"');
    assert.equal(await run('document.querySelector("#banner").hidden'), true);
    await run('document.querySelectorAll("#boards button")[2].click()');
    assert.ok(await until("document.querySelector('.pin[data-id=n1]')?.dataset.block === 'c'"), "a note of an older page has its pin on the block");
    await run("d2Studio.select('c')");
    assert.ok(await until("document.querySelector('.pin[data-id=n1].on')"), "and the block lights it");
  } finally {
    await page?.close();
    rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 100});
  }
});
