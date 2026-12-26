// What the page and the scripts share, without a browser: the number of an arrow in the text, the lines that do nothing, the fences of a concept file, and a reader's changes on a newer page.
// Each case is a defect that a review found on 2026-12-25.
// Run from the repository root:
//   node --test build/**/d2-workbench/tests/page-lib.test.mjs
import assert from "node:assert/strict";
import {test} from "node:test";
import {skillUrl} from "./skill-path.mjs";
const lib = await import(skillUrl("assets/page-lib.js"));
const {withD2} = await import(skillUrl("scripts/lib/engine.mjs"));

const {deleteLine, optionsFor, placesOf, renameLine, settingsBlock} = lib, SET = settingsBlock({"layout-engine": "dagre", theme: 0, sketch: false});

const TWINS = "a\nb\na -> b: 1\na -> b: 2\na -> b: 3\n", TABLES = "u: {\n  shape: sql-table\n  id: int\n  n: int\n}\nt: {\n  shape: sql-table\n  uid: int\n  \"a.b\": int\n}\nt.uid -> u.id: 1\nt.\"a.b\" -> u.n: 2\n";
// [text, the board]: on each board, every arrow is renamed and deleted by the name that the page has for it
const ARROWS = [
  [TWINS], [`${TWINS}(a -> b)[0]: null\n`], [`${TWINS}(a -> b)[1]: null\n`], [`${TWINS}(a -> b)[0]: null\na -> b: 4\n`], [`${TWINS}(a -> b)[2]: null\na -> b: 4\n`],
  [`${TWINS}(a -> b)[0]: null\n(a -> b)[1]: null\n`], [`${TWINS}(a -> b)[*]: null\na -> b: 4\n`], [`${TWINS}(* -> *)[*]: null\na -> b: 4\n`], [`${TWINS}*: null\na\nb\na -> b: 4\n`],
  [`${TWINS}(a -> b)[0]: suspend\n`], [`${TWINS}(a -> b)[*]: suspend\n(a -> b)[1]: unsuspend\n(a -> b)[2]: unsuspend\n`],
  ["a\nb\n(a -> b)[0]: null\na -> b: 1\na -> b: 2\n"], [`${TWINS}a: null\na\na -> b: 4\na -> b: 5\n`],
  // "b <- a" counts with "a -> b", and D2 does not see the case of an id
  ["a\nb\na -> b: 1\nb <- a: 2\nA -> B: 3\nb -> a: 4\n(a -> b)[0]: null\n"], ["a\nb\na -- b: 1\nb -- a: 2\na <-> b: 3\nb <-> a: 4\n(b -- a)[0]: null\n(a <-> b)[0]: null\n"],
  ["a\nb\na -> b -> a -> b: 1\n(a -> b)[0]: null\n"],
  // one arrow named from its container and from outside
  ["x: {\n  a; b\n  a -> b: 1\n  a -> b: 2\n  (a -> b)[0]: null\n}\nx.a -> x.b: 3\n(x.a -> x.b)[2]: null\nx.a -> x.b: 4\nx: {\n  _.x.a -> b: 5\n}\n"],
  // the picture does not name the columns of a table, and a line without them finds no arrow
  [TABLES], [`${TABLES}(t.uid -> u.id)[0]: null\n`], [`db: {\n${TABLES}}\n`],
  ["layout: sequence\na\nb\ng: {\n  shape: edge-group\n  a -> b: 1\n  a -> b: 2\n}\na -> b: 3\na.t -> b: 4\na.t -> b: 5\ng.(a -> b)[0]: null\n(a.t -> b)[0]: null\n"],
  // a scenario or a step has the arrows that its base has at that line
  [`${TWINS}(a -> b)[0]: null\nscenarios: {\n  s: {\n    a -> b: 4\n    (a -> b)[1]: null\n  }\n}\na -> b: 5\n`, "scenarios.s"], [`${TWINS}scenarios: {\n  s: {\n    c\n  }\n}\n(a -> b)[0]: null\n`, "scenarios.s"],
  [`${TWINS}steps: {\n  s: {\n    c\n  }\n  t: {\n    (a -> b)[0]: null\n  }\n  u: {\n    d\n  }\n}\nsteps.s.(a -> b)[1]: null\n`, "steps.u"], [`${TWINS}(a -> b)[0]: null\nlayers: {\n  l: {\n${TWINS}(a -> b)[1]: null\n  }\n}\n`, "layers.l"],
];
test("the name that the page has for an arrow is the arrow that D2 finds, also after one of its twins is gone", () => withD2(async (d2) => {
  for (const [text, board = ""] of ARROWS) {
    const source = `${SET}${text}`, draw = async (line = "") => { const made = await d2.compile(source + line, optionsFor(source)).catch((error) => assert.fail(`${text}${line}\n${error.message}`)); assert.deepEqual((await lib.findingsIn(d2, source + line, made)).errors.filter((it) => line && it.from[0] >= source.split("\n").length - 1), [], `${text}${line}`); return [...placesOf(made, board)].filter(([id]) => id.includes("(")); };
    const before = await draw(), labels = before.map(([, it]) => it.label);
    assert.ok(labels.length, text);
    for (const [n, [, {name, label, from}]] of before.entries()) {
      const full = board ? `${board}.${name}` : name;
      assert.deepEqual((await draw(`${renameLine(full, "new")}\n`)).map(([, it]) => it.label), labels.with(n, "new"), `${text}rename ${full}`);
      assert.deepEqual((await draw(`${deleteLine(full)}\n`)).map(([, it]) => it.label), labels.toSpliced(n, 1), `${text}delete ${full}`);
      assert.match(source.split("\n")[from[0]], new RegExp(`: ${label}$`), `${text}${name}: its line`);
    }
  }
}));

const errorsOf = async (d2, source) => (await lib.findingsIn(d2, source, await d2.compile(source, optionsFor(source)))).errors.map((it) => `${it.from?.[0]}: ${it.message}`);
test("a line that deletes nothing is an error at its place, and a line that deletes something is not", () => withD2(async (d2) => {
  const text = "vars: {n: 1}\na\nb\na -> b\n";
  for (const [line, says] of [
    ["ab: null", '"ab: null" deletes nothing'], ["(aa -> bb)[1]: null", '"(aa -> bb)[1]: null" deletes nothing'], ["(a -> b)[1]: null", "deletes nothing"], ["ab: suspend", "ab"],
    ["ab: null; c", "deletes nothing"], ["scenarios: {s: {ab: null}}", "deletes nothing"],
    ["a: null", null], ["(a -> b)[0]: null", null], ["a.shape: null", null], ["a.style.fill: null", null], ["vars.n: null", null], ["*: null", null], ["(a -> b)[*]: null", null], ["scenarios: {s: {a: null}}", null], ["scenarios: {s: {(a -> b)[0]: null}}", null],
  ]) {
    const found = await errorsOf(d2, `${SET}${text}${line}\n`);
    if (says) { assert.equal(found.length, 1, line); assert.ok(found[0].startsWith(`${`${SET}${text}`.split("\n").length - 1}: `) && found[0].includes(says), `${line}: ${found}`); } else assert.deepEqual(found, [], line);
  }
  // no line names the block of a variable or the arrow of a glob, and the line that deletes it does something
  for (const made of ["vars: {x: {port: P}}\na: {...${x}}\na.port: null\n", "a\nb\nc\n* -> c\n(a -> c)[0]: null\n"]) assert.deepEqual(await errorsOf(d2, `${SET}${made}`), [], made);
}));

test("a picture with an address is an error at its line, and a picture in the text is not", () => withD2(async (d2) => {
  const icon = "an icon has a web or file address: leave the icon out", at = SET.split("\n").length - 1;
  assert.deepEqual(await errorsOf(d2, `${SET}a\nb: {icon: https://example.com/a.png}\nc: {icon: ./a.png}\na -> b: {icon: https://example.com/a.png}\nd: {icon: "data:image/png;base64,iVBORw0KGgo="}\n`), [1, 2, 3].map((n) => `${at + n}: ${icon}`));
  assert.deepEqual(await errorsOf(d2, `${SET}a\nscenarios: {s: {b: {icon: https://example.com/a.png}}}\n`), [`${at + 1}: ${icon}`]);
  // the mark of a port is no picture, and an icon of a variable or with a place of its own has its line
  const web = "https://example.com/a.png";
  for (const [text, ...rows] of [
    [`box: Box {\n  p: P {shape: port {icon: tab}}\n  q: Q {shape: port}\n  q.shape.icon: none\n}\nb: {icon: ${web}}`, 5], [`box: Box {\n  p: P {shape: port {icon: square}}\n}`], ["a: {icon: tab}", 0],
    [`vars: {\n  pic: "${web}"\n}\nb: {icon: \${pic}}`, 3], [`vars: {all: {pic: "${web}"}}\na\nb\na -> b: {icon: \${all.pic}}`, 3], [`vars: {pic: "${web}"}\nlayers: {\n  l: {\n    b: {icon: \${pic}}\n  }\n}`, 3],
    [`vars: {ok: "data:image/png;base64,iVBORw0KGgo="; pic: "${web}"}\na: {icon: \${ok}}\nb: {icon: \${pic}}\nc: {icon: {near: top-left}}`, 2], [`a\nb: {icon: ${web} {near: top-left}}`, 1],
  ]) assert.deepEqual(await errorsOf(d2, `${settingsBlock()}${text}\n`), rows.map((n) => `${at + n}: ${icon}`), text);
}));

test("every finding has a place: the editor shows none without it", () => withD2(async (d2) => {
  const source = `${SET}vars: {name: aa}\nclasses: {a}\nx: {class: ${"${name}"}}\n`, {errors} = await lib.findingsIn(d2, source, await d2.compile(source, optionsFor(source)));
  assert.deepEqual(errors.map(({from, to}) => [from, to]), [[[0, 0], [0, 0]]]);
}));

const block = (text) => `\`\`\`d2\n${text}\`\`\`\n`;
test("the name of a diagram is its own, and a comment in a code block is no heading", () => {
  const names = (text) => lib.keysOf(lib.blocksOf(text).prose);
  assert.deepEqual(names(`## A\n\n${block("a\n")}\n${block("b\n")}\n## A (2)\n\n${block("c\n")}\n${block("d\n")}`), ["A", "A (2)", "A (2) (2)", "A (2) (3)"]);
  assert.deepEqual(names(`## Real\n\n\`\`\`sh\n# install it\n\`\`\`\n\n${block("a\n")}\n- step\n\n  ~~~sh\n  # two\n# three\n\n## Next\n\n${block("b\n")}`), ["Real", "Next"]);
  assert.equal(lib.titleIn(["```sh\n# install it\n```\n\n# Title #\n"]), "Title");
  // the notes go with the name
  const page = {prose: ["## A\n", "\n", "\n## B (2)\n", "\n", "\n"], diagrams: [{key: "A"}, {key: "A (2)"}, {key: "A (2)x"}, {key: "z"}], comments: [{diagram: "A (2)"}]};
  lib.rename(page);
  assert.deepEqual(page.diagrams.map((it) => it.key), ["A", "A (2)", "B (2)", "B (2) (2)"]);
});

test("a diagram in an example, a fence that is left open, and a D2 block that is no diagram", () => {
  const example = `\`\`\`\`markdown\n${block("a -> b\n")}\`\`\`\`\n`;
  assert.deepEqual(lib.blocksOf(`${example}\n${block("c\n")}`).diagrams.map((it) => it.source), ["c\n"]);
  assert.deepEqual(lib.strayIn(example), []);
  assert.deepEqual(lib.strayIn("x\n\n```d2 title=x\na\n```\n~~~d2\na\n~~~\n- item\n\n  ```d2\n  a\n  ```\n```D2\na\n```\n```d2x\n```\n").map((it) => it.from[0]), [2, 5, 10, 13]);
  // the fence of the first diagram is not closed: it takes the second one
  const [first, ...rest] = lib.blocksOf(`## One\n\n\`\`\`d2\na\n\n## Two\n\n${block("b\n")}`).diagrams;
  assert.equal(rest.length, 0);
  assert.deepEqual(lib.swallowedIn(first.source).map((it) => it.from), [[4, 0]]);
  assert.deepEqual(lib.swallowedIn("a: |md\n  x\n```sh\nls\n```\n|\n"), [], "a block string may hold a whole code block");
  for (const [text, whole] of [["```sh\nls", "```sh\nls\n```"], ["~~~~\nx\n", "~~~~\nx\n~~~~"], ["```sh\nls\n```", "```sh\nls\n```"], ["- a\n\n  ```sh\n  ls\n\nEnd", "- a\n\n  ```sh\n  ls\n\nEnd"]]) assert.equal(lib.closed(text), whole);
});

test("the line of a property is a statement of the text, and never a line inside a string or of another board", () => {
  const of = (text) => { const it = lib.lineOf(text, "a.label"); return it && [text.slice(it.from, it.to), it.value]; };
  assert.deepEqual(of('a\na.label: "x"\nb\n'), ['a.label: "x"\n', '"x"']);
  assert.deepEqual([of("a.label:x\n"), of("a.label : x\nb"), of("a.label: x\na.label:y\n")], [["a.label:x\n", "x"], ["a.label : x\n", "x"], ["a.label:y\n", "y"]], "the spaces around the colon are free");
  assert.deepEqual(of("a.label: |md\n  # x\n|\nb\n")?.[0], "a.label: |md\n  # x\n|\n");
  for (const text of ["n: |md\na.label: x\n|\n", "layers: {\n  l: {\na.label: x\n  }\n}\n", "a.label: x; b\n", "b; a.label: x\n", "a.label: x {shape: oval}\n", "a.label: x # why\n", "a.labels: x\n", "a.labels:x\n", "a: {label: x}\n"]) assert.equal(of(text), null, text);
});

test("the settings in quotes are settings, and a value of a variable is what D2 makes of it", () => withD2(async (d2) => {
  const quoted = 'vars: {\n  "d2-config": {\n    "layout-engine": dagre\n    "theme": 3\n  }\n}\na\n';
  assert.deepEqual([lib.lookOf(quoted).theme, lib.lookOf(quoted).layout, lib.settingsOf(lib.withSettings(quoted, {theme: 4})).theme], [3, "dagre", "4"]);
  assert.equal((await d2.compile(lib.withSettings(quoted, {theme: 4}), optionsFor(quoted))).diagram.config.themeID, 4);
  const text = 'vars: {\n  t: 3\n  c: "#EEFFEE"\n  d2-config: {\n    layout-engine: dagre\n    theme: ${t}\n    theme-overrides: {\n      N7: ${c}\n    }\n  }\n}\na\n', {theme, layout, colors} = lib.lookOf(text, (await d2.compile(text, optionsFor(text))).diagram.config);
  assert.deepEqual([theme, layout, colors], [3, "dagre", {N7: "#EEFFEE"}]);
}));

test("a reader's changes go on a newer page, and the rest of that page stays", () => {
  const note = (id, more) => ({id, diagram: "One", block: "a", label: "a", text: id, at: "t", ...more}), one = (key, source, built = source) => ({key, source, built});
  const was = {prose: ["# T\n\n## One\n\n", "\n\n## Two\n\n", "\n\nEnd.\n"], sources: ["a\n", "b\n"], comments: [note("n1"), note("n2")]};
  const mine = {prose: ["# T\n\n## One\n\n", "\n\n## Two\n\n", "\n\nMy end.\n\n## Mine\n\n", "\n"], diagrams: [one("One", "a; mine\n", "a\n"), one("Two", "b\n"), one("Mine", "new\n", null)], comments: [note("n1", {replies: ["r"]}), note("n3")]};
  const next = {prose: ["# T2\n\n## One\n\n", "\n\n## Zero\n\n", "\n\n## Two\n\n", "\n\nEnd.\n"], diagrams: [one("One", "a\n"), one("Zero", "z\n"), one("Two", "b; agent\n")], comments: [note("n1", {answer: "yes"}), note("n2"), note("n4")]};
  const out = lib.rebase(mine, was, next);
  assert.deepEqual(out.prose, ["# T2\n\n## One\n\n", "\n\n## Zero\n\n", "\n\n## Two\n\n", "\n\nMy end.\n\n## Mine\n\n", "\n"]);
  assert.deepEqual(out.diagrams, [one("One", "a; mine\n", "a\n"), one("Zero", "z\n"), one("Two", "b; agent\n"), one("Mine", "new\n", null)]);
  assert.deepEqual(out.comments, [note("n1", {answer: "yes", replies: ["r"]}), note("n4"), note("n3")]);
  // the agent took the diagram of an edit away: the edit is a diagram of its own, with its notes
  const gone = lib.rebase(mine, was, {prose: ["# T\n\n## Two\n\n", "\n"], diagrams: [one("Two", "b\n")], comments: []});
  assert.deepEqual(gone.diagrams.map((it) => [it.key, it.source]).sort(), [["Mine", "new\n"], ["One", "a; mine\n"], ["Two", "b\n"]]);
  assert.equal(gone.prose.length, 4);
  // an older version of the page kept no start: every part is the reader's
  assert.deepEqual(lib.rebase(mine, null, next).diagrams.map((it) => it.source), ["a; mine\n", "z\n", "b\n", "new\n"]);
});

test("a diagram that the reader added stands after the text that the agent changed meanwhile", () => {
  const one = (key, source, built = source) => ({key, source, built}), head = "# T\n\n## One\n\n", old = "\n\n## Sources\n\n- Old\n", added = [one("Mine", "x\n", null), one("More", "y\n", null)];
  const was = {prose: [head, old], sources: ["a\n"], comments: []}, next = (last) => ({prose: [head, last], diagrams: [one("One", "a\n")], comments: []});
  const mine = (last) => ({prose: [head, `${last.trimEnd()}\n\n## Mine\n\n`, "\n\n## More\n\n", "\n"], diagrams: [one("One", "a\n"), ...added], comments: []}), out = (reader, agent) => lib.rebase(mine(reader), was, next(agent));
  assert.deepEqual(out(old, `${old}- New\n`).prose, [head, "\n\n## Sources\n\n- Old\n- New\n\n## Mine\n\n", "\n\n## More\n\n", "\n"]);
  assert.deepEqual(out(old, `${old}- New\n`).diagrams, [one("One", "a\n"), ...added]);
  assert.deepEqual(out(old, "\n").prose[1], "\n\n## Mine\n\n", "what the agent deleted stays deleted");
  assert.deepEqual(out(old, old), mine(old));
  // both changed that text: it is the reader's
  for (const text of ["\n\n## Sources\n\n- Older\n", `${old}- Mine\n`]) assert.deepEqual(out(text, `${old}- New\n`).prose, mine(text).prose);
  // a page that ends with a diagram, and the agent wrote its first text after it
  assert.equal(lib.rebase(mine("\n"), {...was, prose: [head, "\n"]}, next("\n\nEnd.\n")).prose[1], "\n\nEnd.\n\n## Mine\n\n");
  // the agent added a diagram: the new ones of the reader stand after it
  const later = lib.rebase(mine(old), was, {prose: [head, "\n\n## Two\n\n", old], diagrams: [one("One", "a\n"), one("Two", "b\n")], comments: []});
  assert.deepEqual([later.diagrams.map((it) => it.key), later.prose.length], [["One", "Two", "Mine", "More"], 5]);
});

test("two replies to one note, of the reader and of the agent, both stay", () => {
  const reply = (id, text = id) => ({id, text, at: "t"}), note = (...replies) => ({id: "n", diagram: "", block: "a", label: "a", text: "why", at: "t", ...(replies.length && {replies})});
  const page = (one) => ({prose: ["", "\n"], diagrams: [{key: "", source: "a\n", built: "a\n"}], comments: [one]}), was = (one) => ({prose: ["", "\n"], sources: ["a\n"], comments: [one]});
  const replies = (from, reader, agent) => lib.rebase(page(reader), from && was(from), page(agent)).comments[0].replies.map((it) => it.text);
  assert.deepEqual(replies(note(), note(reply("r")), note(reply("s"))), ["r", "s"]);
  assert.deepEqual(replies(note(reply("o")), note(reply("o"), reply("r")), note(reply("o"), reply("s"))), ["o", "r", "s"]);
  assert.deepEqual(replies(note(reply("o"), reply("p")), note(reply("p", "new")), note(reply("o"), reply("p"), reply("s"))), ["new", "s"], "a reply that the reader deleted or changed");
  assert.deepEqual(replies(null, note(reply("r")), note(reply("s"))), ["r", "s"], "a page that kept no start");
});
