import assert from "node:assert/strict";
import {test} from "node:test";
import {skillUrl} from "./skill-path.mjs";
const lib = await import(skillUrl("assets/page-lib.js"));
const {withD2} = await import(skillUrl("scripts/lib/engine.mjs"));
const {checkDiagrams} = await import(skillUrl("scripts/lib/page.mjs"));
const {parseConcept} = await import(skillUrl("scripts/lib/concept.mjs"));
const {marked} = await import(skillUrl("scripts/_vendor/marked/marked.esm.js"));

const {blocksOf, deleteLine, mergeComments, optionsFor, placesOf, rebase, renameLine, settingsBlock, strayIn} = lib;
const SET = settingsBlock({"layout-engine": "tala", theme: 0, sketch: false}), START = SET.split("\n").length - 1;
const cases = (list) => () => withD2(async (d2) => {
  for (const [text, errors, warnings = []] of list) {
    const source = `${SET}${text}\n`, found = await lib.findingsIn(d2, source, await d2.compile(source, optionsFor(source)));
    for (const [kind, expected] of [["errors", errors], ["warnings", warnings]]) {
      const said = found[kind].map(({from, message}) => `${from[0] - START + 1} ${message}`);
      assert.equal(said.length, expected.length, `${text}\n${kind}: ${said.join("\n") || "none"}`);
      expected.forEach((words, i) => assert.ok(said[i].startsWith(words), `${text}\n${said[i]}\nis not\n${words}`));
    }
  }
});

const reply = (id, text = id) => ({id, text, at: "t"}), note = (id, diagram, ...replies) => ({id, diagram, block: "a", label: "a", text: id, at: "t", ...(replies.length && {replies})});
test("a change of one reply leaves the other replies as the file has them", () => {
  const merged = (from, to, now) => mergeComments([note("n", "", ...now)], [{from: note("n", "", ...from), to: note("n", "", ...to)}])[0].replies?.map((it) => it.text);
  const old = reply("o"), other = reply("o", "edited by another reader");
  assert.deepEqual(merged([old], [old, reply("r")], [other]), ["edited by another reader", "r"], "a new reply");
  assert.deepEqual(merged([old, reply("p")], [old, reply("p", "mine")], [other, reply("p")]), ["edited by another reader", "mine"], "a changed reply");
  assert.deepEqual(merged([old, reply("p")], [old], [other, reply("p"), reply("s")]), ["edited by another reader", "s"], "a deleted reply");
  assert.deepEqual(merged([old], [old, reply("r")], []), ["r"], "a reply that another reader deleted stays deleted");
  assert.deepEqual(merged([old], [reply("o", "mine")], []), ["mine"], "and comes back when this reader changed it");
  assert.equal(merged([old], [], [old]), undefined);
});

const one = (key, source, built = source) => ({key, source, built});
const diagramTextOfEachNote = ({diagrams, comments}) => comments.map((it) => [it.id, diagrams.find(({key}) => key === it.diagram)?.source ?? it.diagram]).sort();
test("on a newer page each note stays with its diagram, also when two diagrams have one name", () => {
  const prose = (...names) => [...names.map((name, n) => `${n ? "\n\n" : ""}## ${name}\n\n`), "\n"], notes = [note("n1", "One"), note("n2", "Two")];
  const was = {prose: prose("One", "Two"), sources: ["a\n", "b\n"], comments: notes}, next = {prose: prose("One", "Two"), diagrams: [one("One", "a\n"), one("Two", "b; agent\n")], comments: notes};
  const renamed = {prose: prose("Two", "Two"), diagrams: [one("Two", "a\n"), one("Two (2)", "b\n")], comments: [note("n1", "Two"), note("n2", "Two (2)")]}, out = rebase(renamed, was, next);
  assert.deepEqual(out.diagrams.map((it) => it.key), ["Two", "Two (2)"]);
  assert.deepEqual(diagramTextOfEachNote(out), [["n1", "a\n"], ["n2", "b; agent\n"]]);
  const mine = {prose: prose("One", "Two", "New"), diagrams: [one("One", "a\n"), one("Two", "b\n"), one("New", "mine\n", null)], comments: [...notes, note("n3", "New")]};
  const theirs = {prose: prose("One", "Two", "New"), diagrams: [one("One", "a\n"), one("Two", "b\n"), one("New", "theirs\n")], comments: [...notes, note("n4", "New")]};
  assert.deepEqual(diagramTextOfEachNote(rebase(mine, was, theirs)), [["n1", "a\n"], ["n2", "b\n"], ["n3", "mine\n"], ["n4", "theirs\n"]]);
  const agentDeletedDiagram = {prose: prose("Two"), diagrams: [one("Two", "b\n")], comments: [note("n2", "Two")]};
  assert.deepEqual(diagramTextOfEachNote(rebase({...renamed, prose: was.prose, diagrams: next.diagrams.map((it) => ({...it, source: it.source.slice(0, 1) + "\n"})), comments: [...notes, note("n5", "One")]}, was, agentDeletedDiagram)), [["n2", "b\n"], ["n5", "One"]]);
  assert.deepEqual(diagramTextOfEachNote(rebase({prose: was.prose, diagrams: [one("One", "a; mine\n", "a\n"), one("Two", "b\n")], comments: [...notes, note("n5", "One")]}, was, agentDeletedDiagram)), [["n2", "b\n"], ["n5", "a; mine\n"]]);
});

const TWINS = "a\nb\na -> b: 1\na -> b: 2\n", DOTS = "x\n\"a.b\"\na: {b}\n\"a.b\" -> x: 1\na.b -> x: 2\na.b -> x: 3\n";
const renameAndDeleteEachSureArrow = async (d2, text, board = "") => {
  const source = `${SET}${text}`, draw = async (line = "") => [...placesOf(await d2.compile(source + line, optionsFor(source)), board)].filter(([, it]) => it.name);
  const before = await draw(), labels = before.map(([, it]) => it.label), names = before.map(([, it]) => (it.unsure ? null : it.name));
  for (const [n, name] of names.entries()) if (name) {
    const full = board ? `${board}.${name}` : name;
    assert.deepEqual((await draw(`${renameLine(full, "new")}\n`)).map(([, it]) => it.label), labels.with(n, "new"), `${text}rename ${full}`);
    assert.deepEqual((await draw(`${deleteLine(full)}\n`)).map(([, it]) => it.label), labels.toSpliced(n, 1), `${text}delete ${full}`);
  }
  return {names, rows: before.map(([, it]) => it.from && it.from[0] - START)};
};
test("an arrow of a glob has a number of its own beside its twins", () => withD2(async (d2) => {
  assert.deepEqual(await renameAndDeleteEachSureArrow(d2, `${TWINS}a* -> b: glob\n(a -> b)[0]: null\n`), {names: ["(a -> b)[1]", "(a -> b)[2]"], rows: [3, undefined]});
  assert.deepEqual((await renameAndDeleteEachSureArrow(d2, `${TWINS}* -> b: glob\na -> b: 3\n(a -> b)[0]: null\n(a -> b)[1]: null\n`)).names, ["(a -> b)[2]", "(a -> b)[3]"]);
  assert.deepEqual((await renameAndDeleteEachSureArrow(d2, "a\nb\na* -> b: glob\na -> b: 1\na1\na1 -> b: 2\n(a1 -> b)[0]: null\n")).names, ["(a -> b)[0]", "(a -> b)[1]", "(a1 -> b)[1]"]);
  assert.deepEqual((await renameAndDeleteEachSureArrow(d2, "a\nb\nb <- a*: glob\na -> b: 1\nb <- a: 2\n(a -> b)[1]: null\n")).names, ["(b <- a)[0]", "(b <- a)[2]"]);
  assert.deepEqual((await renameAndDeleteEachSureArrow(d2, `${TWINS}a* -> b: glob\nscenarios: {\n  s: {\n    (a -> b)[0]: null\n    a -> b: 3\n  }\n}\n`, "scenarios.s")).names, ["(a -> b)[1]", "(a -> b)[2]", "(a -> b)[3]"]);
  assert.deepEqual((await renameAndDeleteEachSureArrow(d2, "b\nx: {\n  a\n  a -> _.b: 1\n  a -> _.b: 2\n}\n* -> b: glob\n(x.a -> b)[0]: null\n")).names, ["(x.a -> b)[1]", "(x -> b)[0]"], "one star stays on its level");
  const unsure = null, {names: [ofBlockInside, ofContainer, ...others]} = await renameAndDeleteEachSureArrow(d2, "a\nb: {c}\nb -> a: 1\n** -> a: glob\nb -> a: 2\n(b -> a)[0]: null\n");
  assert.deepEqual([ofBlockInside, others], ["(b.c -> a)[0]", []], "two stars give no arrow to the container b");
  assert.ok([unsure, "(b -> a)[1]"].includes(ofContainer), `the name of the container's own arrow is right or unsure: ${ofContainer}`);
  assert.deepEqual((await renameAndDeleteEachSureArrow(d2, "a\nb: {c}\nb.c -> a: 1\n** -> a: glob\n(b.c -> a)[0]: null\n")).names, ["(b.c -> a)[1]"], "two stars reach a block in a container");
}));
test("an arrow whose number the text does not tell says so, but only when a line deletes an arrow", () => withD2(async (d2) => {
  const text = "vars: {part: {a -> b: v; a -> b: w}}\na\nb\na -> b: 1\n...${part}\n", {names} = await renameAndDeleteEachSureArrow(d2, `${text}(a -> b)[0]: null\n`);
  assert.deepEqual(names, [null]);
  const source = SET + text, places = placesOf(await d2.compile(source, optionsFor(source)));
  assert.deepEqual([...places].filter(([id]) => id.includes("(")).map(([id, it]) => [it.name === id, it.unsure]), [[true, undefined], [true, undefined]]);
}));
test("a quoted id with a dot and a path have arrows of their own", () => withD2(async (d2) => {
  assert.deepEqual((await renameAndDeleteEachSureArrow(d2, DOTS)).names, ['("a.b" -> x)[0]', "(a.b -> x)[0]", "(a.b -> x)[1]"]);
  assert.deepEqual((await renameAndDeleteEachSureArrow(d2, `${DOTS}(a.b -> x)[0]: null\n`)).names, ['("a.b" -> x)[0]', "(a.b -> x)[1]"]);
  assert.deepEqual((await renameAndDeleteEachSureArrow(d2, `${DOTS}"a.b": null\n`)).names, ["(a.b -> x)[0]", "(a.b -> x)[1]"]);
  for (const id of ['"a (b)".c', `'say "hi"'`, '"it\'s"', '"new\\nline"']) assert.deepEqual((await renameAndDeleteEachSureArrow(d2, `x\n${id}\n${id} -> x: 1\n${id} -> x: 2\n${id} -> x: 3\n(${id} -> x)[0]: null\n`)).rows, [3, 4], id);
  assert.deepEqual((await renameAndDeleteEachSureArrow(d2, '"a (b)": {\n  c; d\n  c -> d: 1\n  c -> d: 2\n  (c -> d)[0]: null\n}\n')).rows, [3]);
}));

const noBlock = (line, id) => `${line} block "${id}" is not declared`;
test("a container that only the key of an arrow names is not declared", cases([
  ["a\nb\ntypo.(_.a -> _.b)", [noBlock(3, "typo")]],
  ["typo.x\ntypo.y\ntypo.(x -> y)", [noBlock(1, "typo")]],
  ["a\nb\nbox: {\n  c; d\n}\nbox.(c -> d)\nbox.(c -> d)[0].style.stroke: red\nbox.(_.a -> _.b)", []],
]));

const icon = (line) => `${line} an icon has a web or file address`, WEB = '"https://example.com/a.svg"', DATA = '"data:image/png;base64,iVBORw0KGgo="';
test("a web address of an icon in the legend is an error at its line", cases([
  [`vars: {\n  d2-legend: "L" {\n    a: A {icon: https://example.com/a.svg}\n    b: B\n    a -> b: {\n      icon: https://example.com/b.svg\n    }\n  }\n}\nx: X`, [icon(3), icon(6)]],
  [`vars: {\n  d2-legend: "L" {\n    a: A {icon: ${DATA}}\n  }\n}\nx: X`, []],
]));
const layerUsesVariableAroundIt = `vars: {pic: ${WEB}}\nlayers: {\n  l: {b: {icon: \${pic}}}\n}`;
const stepUsesVariableOfStepBefore = `x: X {icon: ${DATA}}\nsteps: {\n  1: {vars: {pic: ${WEB}}; b}\n  2: {\n    c: {icon: \${pic}}\n  }\n}`;
const scenarioRedrawsIconOfBaseWithItsOwnValue = `vars: {pic: ${DATA}}\na: {icon: \${pic}}\nscenarios: {\n  s: {vars: {pic: ${WEB}}}\n}`;
test("an icon of a variable has the value of its own board", cases([
  [`vars: {pic: ${WEB}}\na: {icon: \${pic}}\nlayers: {\n  l: {\n    vars: {pic: ${DATA}}\n    b: {icon: \${pic}}\n  }\n}`, [icon(2)]],
  [`vars: {pic: ${DATA}}\na: {icon: \${pic}}\nlayers: {\n  l: {\n    vars: {pic: ${WEB}}\n    b: {icon: \${pic}}\n    layers: {\n      m: {c: {icon: \${pic}}}\n    }\n  }\n}`, [icon(6), icon(8)]],
  [layerUsesVariableAroundIt, [icon(3)]],
  [stepUsesVariableOfStepBefore, [icon(5)]],
  [scenarioRedrawsIconOfBaseWithItsOwnValue, [icon(2)]],
]));

const noClass = (line, name) => `${line} class "${name}" is not declared`;
test("a class has its line and its declaration in capitals too, and on an arrow by its number", cases([
  ["CLASSES: {good: {shape: circle}}\na: A {class: good}", []],
  ["classes: {good: {style.stroke: red}}\na\nb\na -> b\n(a -> b)[0].class: nope", [noClass(5, "nope")]],
  ["classes: {good: {shape: circle}}\na\nb: {CLASS: nope}\nb.Class: nope", [noClass(3, "nope"), noClass(4, "nope")]],
]));

const nothing = (line, text) => `${line} "${text}" deletes nothing`;
test("null of an id that is not there is an error in a variable, on a quoted word of D2, on a board with such a word as its name, and before the block", cases([
  ["vars: {\n  part: {\n    ghost: null\n  }\n}\na: A\n...${part}", [nothing(3, "ghost: null")]],
  ["vars: {all: {part: {ghost: null}}}\na: A\nc: C {\n  ...${all.part}\n}", [nothing(1, "ghost: null")]],
  ["vars: {part: {ghost: null; a.shape: null}}\na: A\nghost\n...${part}", []],
  ["vars: {part: {ghost: null}; n: 1}\nvars.n: null\na: A", []],
  ['a: A\n"shape": null', [nothing(2, '"shape": null')]],
  ['a: A\n"shape": S\n"shape": null\na.shape: null\na.style.fill: null', []],
  ['a: {\n  "label": {\n    x: null\n  }\n}', [nothing(3, "x: null")]],
  ["a: A\nlayers: {\n  Top: {\n    b\n    c: null\n  }\n}", [nothing(5, "c: null")]],
  ["b: null\nb: B", [nothing(1, "b: null")]],
  ["b: A\nb: null\nb: B", []],
  ["x: {\n  c: null\n  c: C\n}", [nothing(2, "c: null")]],
  ['a: {b}\n"a.b": null', [nothing(2, '"a.b": null')]],
]));
const twice = (line, id, first, last) => `${line} block "${id}" has two labels, "${first}" and "${last}"`;
const inList = (line, id) => `${line} "${id}" in this list deletes nothing`;
test("each id of a list has its own finding for null, suspend and a second label", cases([
  ["a; b; c\n[a; b]: null", []],
  ["a; b; c\n[a; b]: suspend", []],
  ["a; b; c\n[a; x]: null", [inList(2, "x")]],
  ["a; b; c\n[x; y]: null", [inList(2, "x"), inList(2, "y")]],
  ["a; b; c\n[\n  a\n  x\n]: null", [inList(4, "x")]],
  ["a; b; c\n[a; x]: suspend", [noBlock(2, "x")]],
  ["a; b; c\n[x; y]: suspend", [noBlock(2, "x"), noBlock(2, "y")]],
  ["p: {a; b}\np: {[a; x]: null}", [inList(2, "x")]],
  ["[a; b]: {shape: circle}\na: null", []],
  ["a; b\n[a; b].shape: null", []],
  ["a: A\nb\n[a; b]: B", [], [twice(3, "a", "A", "B")]],
  ["[a; b]: One\n[a; b].label: Two", []],
  ["a; b\n[a; b].class: nope", [noClass(2, "nope")]],
]));
test("each arrow of a list has a name that renames and deletes it alone", () => withD2(async (d2) => {
  assert.deepEqual(await renameAndDeleteEachSureArrow(d2, "a\nb\nc\nd\n[a; b] -> [c; d]: 1\na -> c: 2\n(b -> d)[0]: null\n"), {names: ["(a -> c)[0]", "(a -> d)[0]", "(b -> c)[0]", "(a -> c)[1]"], rows: [4, 4, 4, 5]});
  assert.deepEqual((await renameAndDeleteEachSureArrow(d2, "a\nb\nc\na -> [b; c] -> a\n(a -> b)[0]: null\n")).names, ["(a -> c)[0]", "(b -> a)[0]", "(c -> a)[0]"]);
}));
test("D2 draws a block that its null stands before", () => withD2(async (d2) => {
  const source = `${SET}b: null\nb: B\n`;
  assert.deepEqual((await d2.compile(source, optionsFor(source))).diagram.shapes.map((it) => it.label), ["B"]);
}));

test("the findings for steps and captions have their line in capitals too", cases([
  ["x: X\nSTEPS: {\n  1: {}\n}", [], ["3 board steps.1 shows the same picture"]],
  ['a: A\n\nAnnotation: "see [bad](nope)"', [], ['3 the caption of the diagram links to "nope"']],
  ['a: A\nSteps: {\n  One: {\n    b: B\n    ANNOTATION: "see [bad](nope)"\n  }\n}\n', [], ['5 the caption of board steps.One links to "nope"']],
]));
test("an arrow on a board in capitals has its number", () => withD2(async (d2) => {
  assert.deepEqual((await renameAndDeleteEachSureArrow(d2, `LAYERS: {\n  l: {\n${TWINS}(a -> b)[0]: null\n  }\n}\n`, "layers.l")).names, ["(a -> b)[1]"]);
}));

const quotedDotIsNoPath = "\"a.b\": A\na.b: B\na: C\nx: X\na -> x: 1\na -> x: 2", labelOfVariableIsUnknown = "vars: {n: 1; n: 2}\nx: X\nx: ${n}";
test("one id with two labels is a warning at the second line", cases([
  ["db: Database\nx\ndb: Postgres", [], [twice(3, "db", "Database", "Postgres")]],
  ["core: {\n  db: Database\n}\nCore.db: Postgres {shape: cylinder}", [], [twice(4, "Core.db", "Database", "Postgres")]],
  ["a: |md\n  one\n|\na: |md\n  two\n|", [], [twice(4, "a", "one", "two")]],
  ["layers: {\n  l: {\n    a: A\n    a: B\n  }\n}", [], [twice(4, "a", "A", "B")]],
  ["db: Database\ndb: Database\ndb\ndb.shape: cylinder\ndb: {tooltip: x}\ndb.label: Postgres\ndb: \"\"", []],
  ["db: Database\nlayers: {l: {db: Postgres}}\nscenarios: {s: {db: MySQL}}\nsteps: {1: {db: Kafka!!!}; 2: {db: Database}}", []],
  ["db: Database\ndb: null\ndb: Postgres", []],
  ["core: {db: Database}\ncore: null\ncore; core.db: Postgres", []],
  [quotedDotIsNoPath, []],
  [labelOfVariableIsUnknown, []],
]));

const slip = (line, id, word) => `${line} \`${id}\` looks like the keyword \`${word}\`: correct it, or quote the id when it is a block`;
const oneReplacedLetterMakesAName = "file: File\nshare: Share\nshame; linc; line; bolt; fond";
const threeLettersTwoSlipsBoardNameAndColumnName = "tpo; shepa\nlayers: {lable: {a}}\nt: {\n  shape: sql-table\n  lable: int\n}";
test("an id with a slip in a word of D2 is a warning", cases([
  ["a: {shpae: circle}", [], [slip(1, "shpae", "shape")]],
  ["a: {\n  lable: L\n  shspe: circle\n  Lnik: x\n}\na.widht: 200", [], [slip(2, "lable", "label"), slip(4, "Lnik", "link"), slip(6, "widht", "width")]],
  ["a\nscenarios: {\n  s: {a.shpae: circle}\n  t: {b: B}\n}", [], [slip(3, "shpae", "shape")]],
  ['a: {"shpae": circle}\n"lable"\nlable.tooltip: x', []],
  [oneReplacedLetterMakesAName, []],
  ["x\nlable\nx -> lable", [], [slip(2, "lable", "label")]],
  ["links; icons; shapes; labels; step; layer; scenario; var; tops; fills; fonts; near_; widths", []],
  [threeLettersTwoSlipsBoardNameAndColumnName, []],
]));

const block = (text, marks = "```") => `${marks}d2\n${text}${marks}\n`;
test("a fence of a code block closes with its own sign and at least its own length", () => {
  const real = `## Real\n\n${block("real\n")}`, found = (text) => blocksOf(text).diagrams.map((it) => it.source.trim());
  const oracle = (text) => marked.lexer(text).filter((it) => it.type === "code" && it.lang === "d2" && it.raw.startsWith("```")).map((it) => it.text.trim());
  for (const [text, sources] of [
    [`\`\`\`markdown\n\`\`\`\`d2\nx -> y\n\`\`\`\`\n\n${real}`, ["real"]],
    [` \`\`\`\`markdown\n${block("fake\n")} \`\`\`\`\n\n${real}`, ["real"]],
    [`~~~~\n~~~\n${block("fake\n")}~~~~\n\n${real}`, ["real"]],
    [`~~~\n${block("fake\n")}\`\`\`\n~~~\n\n${real}`, ["real"]],
    [`\`\`\`sh\nls\n\`\`\`\n\n${block("a\n", "````")}\n${real}`, ["a", "real"]],
    [`- item\n\n  \`\`\`sh\n  ls\n\nEnd\n\n${real}`, ["real"]],
    [`    \`\`\`\n\n${real}`, ["real"]],
    [`\`\`\`sh\n> \`\`\`\n    \`\`\`\n${block("fake\n")}\n${real}`, ["real"]],
  ]) { assert.deepEqual(oracle(text), sources, `Markdown:\n${text}`); assert.deepEqual(found(text), sources, text); }
  const text = `# T\n\n\`\`\`sh\nls\n\`\`\`\n\n${block("a\n", "````")}\nEnd\n\n${real}`, {prose, diagrams} = blocksOf(text);
  assert.equal(diagrams.map((it, n) => `${prose[n]}${block(it.source, n ? "```" : "````").trimEnd()}`).join("") + prose.at(-1), text);
  for (const it of diagrams) assert.ok(text.slice(it.at).startsWith(it.source));
});
test("a diagram that an open code block took has a warning at its line", () => withD2(async (d2) => {
  const text = `# T\n\n${block(`${SET}a\n`)}\n\`\`\`sh\nls\n\n${block("b\n")}`, concept = parseConcept(text, "x");
  assert.equal(concept.diagrams.length, 1);
  const {errors, warnings} = await checkDiagrams(d2, concept, {file: "x"});
  assert.deepEqual([errors, warnings.length], [[], 1]);
  assert.match(warnings[0], new RegExp(`^x:${text.split("\n").lastIndexOf("```d2") + 1}: this D2 block stands inside another code block`));
  assert.deepEqual(strayIn(`\`\`\`\`sh\nls\n\n${block("a\n")}`).map((it) => it.from), [[3, 0]], "a longer fence without an end");
  assert.deepEqual(strayIn(`\`\`\`\`markdown\n${block("a\n")}\`\`\`\`\n~~~\n${block("a\n")}~~~\n`), [], "an example in a longer fence");
}));
