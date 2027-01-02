import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {request as requestWithOwnHostHeader} from "node:http";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {SKILL, skillUrl} from "./skill-path.mjs";
const {addLine, BLANK, boardsOf, conceptText, connectLine, deleteLine, idFromClass, keyOf, lookOf, optionsFor, placesOf, problemsOf, rename, renameLine, reviewText, settingsBlock, settingsOf, undeclaredIn, unsetIn, withSettings} = await import(skillUrl("assets/page-lib.js"));
const {isComment, mergeComments, parseConcept, readComments} = await import(skillUrl("scripts/lib/concept.mjs"));
const {withD2} = await import(skillUrl("scripts/lib/engine.mjs"));
const {checkDiagrams, dataFor, dataOf, renderPage} = await import(skillUrl("scripts/lib/page.mjs"));
const {startServer} = await import(skillUrl("scripts/lib/serve.mjs"));

const folder = () => mkdtempSync(join(tmpdir(), "d2-workbench-test-"));
const run = (...args) => {
  const {status, stdout, stderr} = spawnSync(process.execPath, [join(SKILL, "scripts/workbench.mjs"), ...args], {encoding: "utf8"});
  return {status, out: stdout + stderr};
};
const SET = settingsBlock();
const mdOf = (one, two) => `---\nlang: uk\n---\n\n# Title\n\nText.\n\n## One\n\n\`\`\`d2\n${one}\`\`\`\n\n## Two\n\n\`\`\`d2\n${two}\`\`\`\n\nEnd.\n`;
const MD = mdOf(`${SET}a; b; a -> b: go\n`, `${SET}c\n`);
const TWO_UNDECLARED_BLOCKS = "orders\ncore: {\n  db\n}\nordres -> core.db\norders -> core.bd\n";
const comment = (more) => ({id: "1", diagram: "One", block: "a", label: "a", text: "why?", at: "2026-01-01T00:00:00Z", ...more});

test("the language guide and the vendored README name the version of the engine", () => withD2(async (d2) => {
  const version = (await d2.version()).replace(/^v/, ""), read = (path) => readFileSync(join(SKILL, path), "utf8");
  assert.equal(read("references/d2-language.md").split("\n")[0], `# D2 guide (D2 v${version})`);
  assert.ok(read("scripts/_vendor/README.md").includes(`${await d2.jsVersion()}, which holds D2 ${version} `));
}));

test("a concept file gives its settings, title, and diagrams with their lines", () => {
  const {head, settings, title, prose, diagrams} = parseConcept(MD, "x");
  assert.equal(head, "---\nlang: uk\n---\n");
  assert.deepEqual(settings, {lang: "uk", open: "studio"});
  assert.equal(title, "Title");
  assert.equal(prose.length, 3);
  assert.deepEqual(diagrams, [{key: "One", source: `${SET}a; b; a -> b: go\n`, line: 12}, {key: "Two", source: `${SET}c\n`, line: 25}]);
  assert.deepEqual(parseConcept("## A\n```d2\nx\n```\n```d2\ny\n```\n", "x").diagrams.map((it) => it.key), ["A", "A (2)"]);
  assert.throws(() => parseConcept("---\nlang: 5\n---\n", "x"), /lang is a code/);
  assert.throws(() => parseConcept("---\ncolor: 1\n---\n", "x"), /the settings of a page are lang and open/);
});

const page = (markdown, comments = []) => dataFor(parseConcept(markdown, "x"), {name: "x", comments});

test("a page gives its concept file back, and what the reader changed changes only its own place", () => {
  const demo = readFileSync(new URL("cache-stampede.md", import.meta.url), "utf8");
  for (const text of [MD, demo, "---\nlang:  en\nopen:  read\n---\n\n\n# T\n", "# No end of line", "```d2\n```\n", "```d2\na\n\n```\n\n\n"]) assert.equal(conceptText(page(text)), text);
  const change = (part) => { const data = page(MD); part(data); return conceptText(data); };
  assert.equal(change((it) => { it.diagrams[0].source = "a"; }), mdOf("a\n", `${SET}c\n`));
  assert.equal(change((it) => { it.prose.splice(1, 1); it.diagrams.shift(); }), MD.replace(/```d2\n[\s\S]*?```\n\n## Two\n\n/, ""), "a diagram that left takes its block with it");
  const text = "a: |md\n  ```\n  x\n  ```\n|\n```\n";
  assert.deepEqual(parseConcept(change((it) => { it.diagrams[0].source = text; }), "x").diagrams.map((it) => it.source), [text, `${SET}c\n`]);
});

test("the heading is the name of its diagram, and a new heading takes the comments along", () => {
  const data = page(MD, [comment(), comment({id: "2", diagram: "Two"}), comment({id: "3", diagram: "Gone"})]);
  data.prose[0] = data.prose[0].replace("## One", "## Two");
  rename(data);
  assert.deepEqual(data.diagrams.map((it) => it.key), ["Two", "Two (2)"]);
  assert.deepEqual(data.comments.map((it) => it.diagram), ["Two", "Two (2)", "Gone"]);
});

const SETTING = [
  ["a text without the block gets it at its top, with what it sets in other places", "vars.d2-config.theme: 200\nvars.d2-config.pad: 9\na -> b\n", {sketch: true}, "vars: {\n  d2-config: {\n    layout-engine: tala\n    theme: 200\n    sketch: true\n    pad: 9\n  }\n}\na -> b\n"],
  ["the comments and the other keys stay", "# why\nvars: {\n  x: 1\n  d2-config: {\n    layout-engine: tala # keeps the order\n    pad: 5\n  }\n}\na: ${x}\n", {theme: 200}, "# why\nvars: {\n  x: 1\n  d2-config: {\n    layout-engine: tala # keeps the order\n    pad: 5\n    theme: 200\n  }\n}\na: ${x}\n"],
  ["a block in one line stays in one line", "vars: {d2-config: {layout-engine: tala; pad: 5}}\na\n", {theme: 3, "theme-overrides": {N7: "#fff"}}, 'vars: {d2-config: {layout-engine: tala; pad: 5; theme: 3; theme-overrides: {N7: "#fff"}}}\na\n'],
  ["a key that stands twice stands once", "vars: {\n  d2-config: {\n    theme: 1\n    theme: 3\n  }\n}\nvars: {d2-config: {theme: 4}}\na\n", {theme: 5}, "vars: {\n  d2-config: {\n    theme: 5\n  }\n}\na\n"],
  ["an old key gives its place to the present one", "vars: {\n  d2-config: {\n    layout-engine: tala\n    theme-id: 1 # ours\n    dark-theme-id: 201\n  }\n}\na\n", {theme: 5}, "vars: {\n  d2-config: {\n    layout-engine: tala\n    theme: 5 # ours\n    dark-theme-id: 201\n  }\n}\na\n"],
  ["an old and a present key turn into one", "vars: {\n  d2-config: {\n    theme: 1\n    theme-id: 3\n  }\n}\na\n", {theme: 5}, "vars: {\n  d2-config: {\n    theme: 5\n  }\n}\na\n"],
  ["old keys outside a block come into it under their present names", "vars.d2-config.theme-id: 200\nvars.d2-config.dark-theme-id: 201\na\n", {sketch: true}, "vars: {\n  d2-config: {\n    layout-engine: tala\n    theme: 200\n    sketch: true\n    dark-theme: 201\n  }\n}\na\n"],
  ["null takes a key away, with its braces when they are empty", "vars: {\n  d2-config: {\n    theme-overrides: {\n      N7: red\n    }\n    theme: 1\n  }\n}\nvars.d2-config.theme-overrides.B1: blue\na\n", {"theme-overrides": null}, "vars: {\n  d2-config: {\n    theme: 1\n  }\n}\na\n"],
  ["the direction has a line of its own after the block", `${SET}a -> b\n`, {direction: "right"}, `${SET}direction: right\na -> b\n`],
  ["the direction changes in its place", "a -> b\ndirection: right # as people read\nc.direction: up\n", {direction: "left"}, "a -> b\ndirection: left # as people read\nc.direction: up\n"],
  ["a brace, a sign, or the word itself inside a string or a comment is not a setting", 'a: |md\n  } # d2-config: {theme: 7}\n|\nb: ||`js { |`|\nc: it\'s # }\nd: "vars: {" # {\n', {theme: 3}, `${SET.replace("theme: 0", "theme: 3")}a: |md\n  } # d2-config: {theme: 7}\n|\nb: ||\`js { |\`|\nc: it's # }\nd: "vars: {" # {\n`],
];
test("a setting changes only its own place in the block at the top, and D2 obeys it", () => withD2(async (d2) => {
  for (const [name, text, settings, expected] of SETTING) {
    const now = withSettings(text, settings);
    assert.equal(now, expected, name);
    assert.equal(withSettings(now, settings), now, `${name}: the same setting again changes nothing`);
    const {renderOptions} = await d2.compile(now, optionsFor(now)), look = lookOf(now);
    assert.deepEqual([renderOptions.themeID, renderOptions.sketch], [look.theme, look.sketch], name);
  }
  assert.deepEqual(lookOf('vars: {\n  d2-config: {\n    layout-engine: tala\n    theme: "Dark Mauve"\n    sketch: true\n    theme-overrides: {n7: red}\n  }\n}\ndirection: up\n'), {theme: 200, sketch: true, colors: {N7: "red"}, direction: "up"});
  assert.deepEqual(lookOf(""), {theme: 0, sketch: false, colors: null, direction: "down"});
  assert.equal(BLANK, `${SET}direction: down\n`);
  assert.match(settingsBlock({"theme-overrides": {N7: "#FFF7EE", "x}; y": "#000000"}}), /^vars: \{\n  d2-config: \{\n    theme-overrides: \{\n      N7: "#FFF7EE"\n    \}\n  \}\n\}\n$/, "a name that is not a code does not reach the text");
}));

test("the page passes only the options that a diagram does not set itself", () => withD2(async (d2) => {
  const own = (keys) => `vars: {\n  d2-config: {\n    ${keys}\n  }\n}\na -> b\n`, box = async (text) => /viewBox="([^"]+)"/.exec(await d2.renderSVG(text, optionsFor(text)))[1].split(" ").map(Number);
  assert.deepEqual(optionsFor(own("pad: 100"), "layers.x"), {layout: "tala", noXMLTag: true, target: "layers.x"});
  assert.deepEqual(optionsFor("# pad: 9"), {layout: "tala", pad: 24, noXMLTag: true, target: ""});
  const [, , narrow] = await box(own("theme: 0")), [, , wide] = await box(own("pad: 100"));
  assert.equal(wide - narrow, 2 * (100 - 24));
  const dark = own("theme: 200; sketch: true"), svg = await d2.renderSVG(dark, optionsFor(dark));
  assert.match(svg, /fill-N7\{fill:#1E1E2E/i);
  assert.notEqual(svg, await d2.renderSVG(own("theme: 200"), optionsFor(own("theme: 200"))));
}));

test("theme-id and dark-theme-id are theme and dark-theme, and the present name wins in either order", () => withD2(async (d2) => {
  for (const [keys, expected] of [
    ["theme-id: 200; dark-theme-id: 201", [200, 201]],
    ["theme: 5; theme-id: 200", [5, null]],
    ["theme-id: 200; theme: 5", [5, null]],
    ['theme: "Dark Mauve"; dark-theme: "Dark Flagship Terrastruct"; theme-id: 5; dark-theme-id: 200', [200, 201]],
  ]) {
    const text = `vars: {d2-config: {layout-engine: tala; ${keys}}}\na\n`, {renderOptions, diagram} = await d2.compile(text, optionsFor(text));
    assert.deepEqual([renderOptions.themeID, renderOptions.darkThemeID], expected, keys);
    assert.deepEqual([lookOf(text).theme, lookOf(text, diagram.config).theme], [expected[0], expected[0]], keys);
  }
  const paper = async (keys) => { const text = `vars: {d2-config: {layout-engine: tala; ${keys}}}\na\n`; return /fill-N7\{fill:(#\w+)/.exec(await d2.renderSVG(text, optionsFor(text)))[1]; };
  assert.deepEqual([await paper("theme-id: 200"), await paper("theme: 200; theme-id: 5"), await paper("theme: 5; theme-id: 200")], ["#1E1E2E", "#1E1E2E", "#FFFFFF"]);
}));

test("a diagram without its layout engine or its theme gets one finding at the line of its block", () => {
  const found = (text) => unsetIn(text).map(({from, severity, message, add}) => [from[0], severity, message, add]);
  assert.deepEqual(found(SET), []);
  assert.deepEqual(found("vars.d2-config.layout-engine: tala\nvars.d2-config.theme: 1\na\n"), [], "in any form that D2 takes");
  assert.deepEqual(found("a\n"), [[0, "warning", "write layout-engine: tala and a theme in vars.d2-config at the top of the diagram", SET.trimEnd()]]);
  assert.deepEqual(found("# why\nvars: {\n  d2-config: {\n    layout-engine: tala\n  }\n}\n"), [[2, "warning", "write a theme in vars.d2-config at the top of the diagram", "theme: 0"]]);
  for (const engine of ["elk", "dagre", '"elk"']) assert.deepEqual(found(`vars.d2-config.layout-engine: ${engine}\nvars.d2-config.theme-id: 1\na\n`), [], engine);
  for (const engine of ["foo", "ELK"]) assert.equal(found(`vars.d2-config.layout-engine: ${engine}\nvars.d2-config.theme: 1\na\n`)[0][2], "write layout-engine: tala in vars.d2-config at the top of the diagram", engine);
  assert.match(found("a\nvars.d2-config.theme: 200\n")[0][3], /layout-engine: tala\n    theme: 200\n/, "the block to paste keeps what the text sets");
});

test("a comment has a writer, a state, and replies, and two hands on one comment lose nothing", () => {
  const reply = (id, more) => ({id, text: "yes", at: "2026-01-01T00:00:00Z", ...more}), full = comment({by: "Anna", resolved: "2026-01-02T00:00:00Z", intents: ["Wrong"], replies: [reply("r1", {by: "Ben"}), reply("r2")], answer: "no"});
  assert.ok(isComment(full) && isComment(comment()));
  for (const bad of [{by: 1}, {resolved: true}, {replies: {}}, {replies: [{id: "r"}]}, {replies: [reply("r", {by: 2})]}, {intents: [1]}, {text: undefined}]) assert.ok(!isComment({...full, ...bad}), JSON.stringify(bad));
  const from = comment({resolved: "x", replies: [reply("r1")]}), file = {...from, answer: "agent", replies: [reply("r1"), reply("r3")]}, to = {...from, replies: [reply("r1"), reply("r2")]};
  delete to.resolved;
  assert.deepEqual(mergeComments([file], [{from, to}]), [{...comment({replies: [reply("r1"), reply("r2"), reply("r3")]}), answer: "agent"}], "the answer and the reply that came meanwhile stay, the open state is the reader's");
  assert.deepEqual(mergeComments([file], [{from, to: null}]), []);
  assert.deepEqual(mergeComments([], [{from, to}]), [to], "a comment that the reader changed comes back");
  assert.deepEqual(mergeComments([to], [{from, to}]), [to], "a change that is sent again changes nothing");
});

test("every example compiles and all its blocks and arrows have a place in the text", () => withD2(async (d2) => {
  for (const file of readdirSync(join(SKILL, "examples")).filter((name) => name.endsWith(".d2"))) {
    const source = readFileSync(join(SKILL, "examples", file), "utf8");
    const result = await d2.compile(source, optionsFor(source));
    assert.deepEqual(unsetIn(source), [], `${file} starts with its settings`);
    assert.deepEqual((await d2.validate(source)).diagnostics, [], file);
    for (const board of boardsOf(result.diagram)) {
      const places = placesOf(result, board), svg = await d2.renderSVG(source, optionsFor(source, board));
      const drawn = [...svg.matchAll(/<g class="([^" ]+)/g)].map((it) => idFromClass(it[1])).filter(Boolean);
      for (const [id, place] of places) assert.ok(drawn.includes(id) && place.from, `${file} ${board} ${id}`);
    }
  }
}));

test("each drawing action is one line that changes only its own block or arrow", () => withD2(async (d2) => {
  const label = 'a "q" \\ ${v} $5 #\nb; c';
  const places = async (source, board) => {
    const result = await d2.compile(source, optionsFor(source));
    assert.deepEqual(undeclaredIn(result), [], "the build takes what the reader drew");
    return placesOf(result, board);
  };
  for (const [file, board] of [["structure", ""], ["conversation", ""], ["cycle", ""], ["states", ""], ["boards", ""], ["boards", "layers.payments"]]) {
    const source = readFileSync(join(SKILL, "examples", `${file}.d2`), "utf8"), before = await places(source, board);
    const draw = (line) => places(`${source}${line}\n`, board), added = (after) => [...after.keys()].filter((id) => !before.has(id));
    for (const id of before.keys()) {
      const full = board ? `${board}.${id}` : id, renamed = await draw(renameLine(full, label));
      assert.deepEqual([...renamed].filter(([it, place]) => place.label !== before.get(it)?.label), [[id, {...before.get(id), label}]], `${file} ${id}`);
      const left = await draw(deleteLine(full));
      assert.ok(left.size < before.size && added(left).length === 0, `${file} ${id}`);
    }
    const [src, dst] = [...before.keys()].filter((id) => !id.includes("("));
    assert.equal(added(await draw(addLine(board, label))).length, 1, file);
    assert.equal(added(await draw(addLine(board, label, src))).length, 2, `${file}: a new block and the arrow to it`);
    assert.deepEqual(added(await draw(connectLine(board, dst, src))).length, 1, file);
  }
}));

test("a new block is written with the id that D2 itself gives it", () => withD2(async (d2) => {
  const draw = async (label) => (await d2.compile(`${addLine("", label)}\n`, {layout: "tala"})).diagram.shapes;
  for (const label of ["sadf", "New block", "Привет мир", "a-b", "a - b", "12 monkeys", "a_b", "a.b", "x:y", "k8s (prod)", "A->B", "a;b", "a{b", "It's", "50%", "a/b", "a,b", "a+b", "a=b", "why?", "$x", "стоп!"]) {
    assert.deepEqual((await draw(label)).map((it) => [it.id, it.label]), [[keyOf(label), label]], label);
  }
  assert.deepEqual(["sadf", "New block", "a-b", "a.b"].map(keyOf), ["sadf", "New block", "a-b", '"a.b"']);
  const guide = readFileSync(join(SKILL, "references/d2-language.md"), "utf8"), reservedWords = /### Reserved words\n([^.]+)\./.exec(guide)[1].split(", ");
  assert.ok(reservedWords.length > 40 && reservedWords.includes("text-transform"), "the list of the guide is read");
  for (const word of [...reservedWords, "Shape", "_", "null"]) {
    assert.equal(keyOf(word), `"${word}"`, word);
    assert.deepEqual((await draw(word)).map((it) => it.label), [word], word);
  }
  const upstream = new URL("../upstream/", import.meta.url), texts = (existsSync(upstream) ? readdirSync(upstream) : []).map((file) => readFileSync(new URL(file, upstream), "utf8"));
  const wordsThatNewD2VersionCouldReserve = new Set(`${guide}${texts.join("\n")}`.toLowerCase().match(/(?<![\w-])[a-z\d]+(?:-[a-z\d]+)*(?![\w-])/g));
  for (const word of wordsThatNewD2VersionCouldReserve) if (word.length < 40) assert.deepEqual(await draw(word).then((list) => list.map((it) => it.label), (error) => error.message), [word], word);
}));

test("an engine error names its line", () => withD2(async (d2) => {
  const error = await d2.compile("a\nb: {\n").catch((it) => it);
  assert.equal(problemsOf(error)[0].from[0], 1);
}));

test("a block that only an arrow or a style creates gives one error with its line", () => withD2(async (d2) => {
  const errorsOf = async (source) => (await checkDiagrams(d2, {diagrams: [{key: "", source: `${source}\n${SET}`, line: 2}]}, {file: "x.md"})).errors.map((it) => /^x\.md:(\d+): block "(.*)" is not declared/.exec(it)?.slice(1).join(" ") ?? it);
  const checkpointIsInGraphMoreOftenThanInPicture = "layout: sequence\na: A\nb: B\na -> b: x\nmid: {shape: sequence-diagram-checkpoint}\nb -> cc: y";
  const lifelineStartIsOnlyInGraph = "layout: sequence\na: A\nb: B\na -> b.create: x\nb -> a.delete: y\nmid: M {shape: sequence-diagram-checkpoint}\nb -> cc: z";
  const noteOverTwoActorsIsTwiceInGraph = "layout: sequence\na: A\nb: B\na -> b: x\na.memo: Hi {shape: page}\nb.memo: {shape: page}\nb -> cc: y";
  for (const [source, expected] of [
    ["api\ndb\nordres -> db", ["4 ordres"]],
    ["db\ncore: {\n  api -> db\n  api\n}", ["4 core.db"]],
    ["db\ncore: {\n  api -> _.db\n  api\n}", []],
    ["orders\nordres.style.fill: red", ["3 ordres"]],
    ["a -> x\na\nscenarios: {\n  s: {\n    a -> bb\n  }\n}", ["2 x", "6 bb"]],
    ["a\nlayers: {\n  p: {b}\n}\n" + addLine("layers.p", "New") + "\n" + connectLine("layers.p", "b", "New"), []],
    ["layout: sequence\na\nb\na -> b.t1: ask\nb.t1 -> a: answer\na -> mary\na -> b.delete", ["7 mary"]],
    ["layout: sequence\na\nb\na.t1 -> b.t1\na.t1.t2 -> b\na -> mary.t1", ["7 mary"]],
    ["layers: {\n  p: {\n    s: {\n      layout: sequence\n      a; b\n      a.t1 -> b.t1\n    }\n  }\n}", []],
    ["layout: grid\nlayout.map: |\n  a b\n|\na -> b", []],
    ["a\ncore.db: DB\na -> core.db\nb.shape: circle", ["3 core", "5 b"]],
    ["a -> x\na\nsteps: {\n  s: {\n    a -> bb\n  }\n}", ["2 x", "6 bb"]],
    [checkpointIsInGraphMoreOftenThanInPicture, ["7 cc"]],
    [lifelineStartIsOnlyInGraph, ["8 cc"]],
    [noteOverTwoActorsIsTwiceInGraph, ["8 cc"]],
    ["[a; b]: {shape: circle}\nc\n[a; b] -> c", []],
    ["c\n[a; b] -> c", ["3 a", "3 b"]],
    ["a; orders\na -> [orders; ordres]", ["3 ordres"]],
    ["core: {[api; db]}\ncore.api -> [core.db; core.bd]", ["3 core.bd"]],
    ["a\n[a; bb].style.fill: red", ["3 bb"]],
    ["a; b\n[a; b]: suspend\nscenarios: {s: {[a; b]: unsuspend}}", []],
  ]) assert.deepEqual(await errorsOf(source), expected, source);
  for (const file of readdirSync(join(SKILL, "examples")).filter((name) => name.endsWith(".d2"))) {
    assert.deepEqual(await errorsOf(readFileSync(join(SKILL, "examples", file), "utf8")), [], file);
  }
}));

test("the page holds the material as text, and takes no picture from a network", () => withD2(async (d2) => {
  const comments = [comment({text: "</script><!-- {{title}}"})], hostile = `# <img src=x onerror=alert(1)>\n\n<script>alert(1)</script>\n\n\`\`\`d2\n${SET}a\n\`\`\`\n`;
  const {html, errors} = await renderPage(d2, parseConcept(hostile, "x"), {file: "x.md", name: "x", comments});
  assert.deepEqual(errors, []);
  assert.doesNotMatch(html, /<img src=x|<script>alert/);
  assert.deepEqual([dataOf(html).comments, dataOf(html).prose[0]], [comments, hostile.split("```")[0]]);
  const forms = dataOf(html).forms;
  assert.equal(forms.length, readdirSync(join(SKILL, "examples")).filter((name) => name.endsWith(".d2")).length);
  assert.equal(forms.find((it) => it.name === "stack").says, "each level stands on the one below");
  const remote = await checkDiagrams(d2, parseConcept(`\`\`\`d2\n${SET}a: {icon: https://x.test/i.svg}\n\`\`\`\n`, "x"), {file: "x.md"});
  assert.match(remote.errors[0], /x\.md:9: an icon/);
  const wide = await checkDiagrams(d2, {diagrams: [{key: "", line: 1, source: `${SET}direction: right\n${Array.from({length: 30}, (_, n) => `b${n}: a block with a long name`).join("\n")}\n${Array.from({length: 29}, (_, n) => `b${n} -> b${n + 1}`).join("\n")}\n`}]}, {file: "x.d2"});
  assert.deepEqual([wide.errors, wide.warnings.length], [[], 1]);
  assert.match(wide.warnings[0], /^x\.d2:1: opens with labels/, "a check needs no page");
}));

const page_ = (markdown) => { const at = markdown.indexOf("\n# "); return page(markdown.slice(at)); };
test("the build refuses a diagram without its settings, settings in the front matter, and an unknown engine", () => {
  const dir = folder(), file = join(dir, "c.md");
  const lineOfMacosInSandbox = /^ERROR: failed to copy trust settings.*\n/gm;
  const said = (text) => { writeFileSync(file, text); const {status, out} = run("build", file); assert.equal(status, 1, text); assert.ok(!existsSync(join(dir, "c.html"))); return out.replaceAll(file, "c.md").replace(lineOfMacosInSandbox, ""); };
  assert.equal(said(mdOf(`${SET}a\n`, "c\n")), `c.md:25: write layout-engine: tala and a theme in vars.d2-config at the top of the diagram (diagram "Two")\n${SET}`);
  assert.equal(said(mdOf(`${SET.replace("    theme: 0\n", "")}a\n`, `${SET}c\n`)), 'c.md:13: write a theme in vars.d2-config at the top of the diagram (diagram "One")\ntheme: 0\n');
  assert.match(said(MD.replace("lang: uk", "lang: uk\ntheme: 200")), /"theme: 200": the settings of a page are lang and open/);
  assert.match(said(mdOf(`${SET.replace("tala", "foo")}a\n`, `${SET}c\n`)), /c\.md:13: write layout-engine: tala in vars\.d2-config/);
  assert.match(said(mdOf(`${SET.replace("tala", "elk").replace("    theme: 0\n", "")}a\n`, `${SET}c\n`)), /^c\.md:13: write a theme in vars\.d2-config/m);
});

test("the build draws a diagram that names elk, dagre, theme-id, or dark-theme-id, and warns at its line", () => {
  const TREE = "a -> b; a -> c; b -> d; c -> d; d -> a\n";
  const leaving = (engine) => `14: D2 1.0 will remove the "${engine}" engine. Set "layout-engine: tala" and review the rendering. (diagram "One")`;
  for (const [was, now, warnings] of [
    ["layout-engine: tala", "layout-engine: elk", [leaving("elk")]],
    ["layout-engine: tala", "layout-engine: dagre", [leaving("dagre")]],
    ["theme: 0", "theme-id: 200", ['15: config key "theme-id" is deprecated and will be removed in D2 1.0. Use "theme" instead. (diagram "One")']],
    ["theme: 0", "theme: 0\n    dark-theme-id: 200", ['16: config key "dark-theme-id" is deprecated and will be removed in D2 1.0. Use "dark-theme" instead. (diagram "One")']],
    ["theme: 0", "theme: 200\n    theme-id: 5", ['16: config key "theme-id" is deprecated and will be removed in D2 1.0. Use "theme" instead. (diagram "One")']],
  ]) {
    const file = join(folder(), "c.md");
    writeFileSync(file, mdOf(`${SET.replace(was, now)}direction: right\na; b; c; d\n${TREE}`, `${SET}c\n`));
    const {status, out} = run("build", file);
    assert.equal(status, 0, out);
    assert.deepEqual([...out.matchAll(/^warning: .*c\.md:(.*)$/gm)].map((it) => it[1]), warnings);
    assert.match(readFileSync(file.replace(".md", ".html"), "utf8"), /^<!DOCTYPE html>/i);
  }
});

test("a diagram that names elk or dagre has the picture that TALA draws", () => withD2(async (d2) => {
  const withoutHash = (svg) => svg.replaceAll(/d2-(\d+) d2-svg/.exec(svg)[1], "hash");
  const drawn = async (engine) => { const text = `${SET.replace("tala", engine)}a -> b; a -> c; b -> d; c -> d; d -> a\n`; return withoutHash(await d2.renderSVG(text, optionsFor(text))); }, tala = await drawn("tala");
  for (const engine of ["elk", "dagre"]) assert.equal(await drawn(engine), tala, engine);
}));

test("build, unpack, and their refusals", () => {
  const dir = folder(), file = join(dir, "c.md"), page = join(dir, "c.html"), notes = join(dir, "c.comments.json");
  writeFileSync(file, MD.replace("go", "go {"));
  const broken = run("build", file);
  assert.equal(broken.status, 1);
  assert.match(broken.out, /c\.md:19: .*\(diagram "One"\)/);
  assert.ok(!existsSync(page), "a failed build writes no page");
  writeFileSync(file, MD.replace("\nc\n", `\n${TWO_UNDECLARED_BLOCKS}`));
  const typo = run("build", file);
  assert.equal(typo.status, 1);
  assert.deepEqual([...typo.out.matchAll(/^.*c\.md:(\d+): block "(.+?)" is not declared.* \(diagram "Two"\)$/gm)].map((it) => [it[1], it[2]]), [["36", "ordres"], ["37", "core.bd"]]);
  assert.ok(!existsSync(page), "a block that is not declared stops the page too");
  writeFileSync(file, MD);
  writeFileSync(notes, JSON.stringify([comment()]));
  assert.equal(run("build", file).status, 0);
  assert.doesNotMatch(readFileSync(page, "utf8").replace(/<script[\s\S]*?<\/script>|<a href="[^"]*"/g, ""), /(?:src|href)="(?:https?:)?\/\//);

  const html = readFileSync(page, "utf8");
  const buildOver = (change) => {
    const data = dataOf(html);
    change(data);
    writeFileSync(page, html.replace(/(id="data">)[\s\S]*?(<\/script>)/, (_, a, b) => a + JSON.stringify(data).replaceAll("<", "\\u003c") + b));
    return run("build", file);
  };
  for (const change of [
    (it) => { it.comments[0].text = "why not?"; },
    (it) => { it.comments.pop(); },
    (it) => { it.diagrams[1].source = withSettings(it.diagrams[1].source, {theme: 200}); },
    (it) => Object.assign(it, {prose: ["new"], built: {...it.built, prose: ["old"]}}),
    (it) => { it.diagrams[0].source = "a\n"; },
  ]) assert.match(buildOver(change).out, /holds comments or edits/, String(change));
  const everyCommentApplied = "[]", noChangeOfReader = () => {};
  writeFileSync(notes, everyCommentApplied);
  assert.equal(buildOver(noChangeOfReader).status, 0);
  const leaveOnlyCopyOfCommentsInPage = () => rmSync(notes);
  leaveOnlyCopyOfCommentsInPage();
  assert.match(buildOver(noChangeOfReader).out, /holds comments or edits .* then delete it or name another file with -o/);
  writeFileSync(notes, "[]");

  assert.match(buildOver((it) => {
    it.comments.push(comment({id: "2", text: "new"}));
    it.diagrams[0].source = it.diagrams[0].source.replace("go", "stop");
    it.prose[1] = it.prose[1].replace("## Two", "## Three");
    it.diagrams.push({key: "New", source: "", built: null});
    it.prose.splice(2, 1, "\n\nEnd.\n\n## New\n\n", "\n");
  }).out, /holds comments or edits/);
  assert.match(run("unpack", page).out, /c\.md exists/);
  const back = run("unpack", page, "-o", join(dir, "back.md"));
  assert.equal(back.status, 0, back.out);
  assert.match(back.out, /the reader changed "One"; added "New"; changed the text between the diagrams/);
  assert.equal(readFileSync(join(dir, "back.md"), "utf8"), `${MD.replace("go", "stop").replace("## Two", "## Three")}\n## New\n\n\`\`\`d2\n\`\`\`\n`);
  assert.deepEqual(readComments(join(dir, "back.comments.json")).map((it) => it.text), ["why?", "new"]);

  const artifactFolder = join(dir, "artifact");
  assert.equal(run("build", file, "-o", join(dir, "new.html"), "--artifact", artifactFolder).status, 0);
  const index = readFileSync(join(artifactFolder, "index.html"), "utf8"), wanted = [...html.matchAll(/<script type="text\/plain" id="([\w-]+)"/g)].length;
  assert.deepEqual(dataOf(index), dataOf(readFileSync(join(dir, "new.html"), "utf8")));
  assert.doesNotMatch(index, /<script type="text\/plain"/);
  assert.equal(readdirSync(artifactFolder).length, wanted + 1);
  assert.equal(run("build", file, "-o", join(dir, "new.html"), "--artifact", artifactFolder).status, 0, "a folder of an earlier build is written again");
  writeFileSync(join(artifactFolder, "index.html"), "<p>mine</p>");
  assert.equal(run("build", file, "-o", join(dir, "new.html"), "--artifact", artifactFolder).status, 1);

  writeFileSync(join(dir, "own.html"), "<p>mine</p>");
  assert.equal(run("build", file, "-o", join(dir, "own.html")).status, 1);
  assert.equal(readFileSync(join(dir, "own.html"), "utf8"), "<p>mine</p>");
  assert.equal(run("draw", file).status, 2);
  assert.equal(run("build", join(dir, "no.md")).status, 2);
});

test("the local server saves texts and comments and refuses the rest", async () => {
  const dir = folder(), file = join(dir, "c.md"), notes = join(dir, "c.comments.json"), {url, close} = await startServer((writeFileSync(file, MD), file));
  const call = (path, body, headers = {}) => new Promise((done, fail) => {
    const it = requestWithOwnHostHeader(new URL(path, url), {method: body === undefined ? "GET" : "POST", headers}, (answer) => {
      const chunks = [];
      answer.on("data", (chunk) => chunks.push(chunk)).on("end", () => { const text = Buffer.concat(chunks).toString("utf8"); done({status: answer.statusCode, text, json: () => JSON.parse(text)}); });
    });
    it.on("error", fail).end(body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body));
  });
  const text = () => readFileSync(file, "utf8"), data = async () => (await call("data")).json();
  try {
    const first = await call("");
    assert.equal(first.status, 200);
    assert.equal(new URL(url).hostname, "127.0.0.1");
    assert.match(url, /\/[0-9a-f]{32}\/$/);
    for (const [path, headers] of [["/"], ["/c.md"], ["%2e%2e/c.md"], ["", {host: "evil.test"}], ["data", {host: "evil.test"}]]) assert.equal((await call(path, undefined, headers)).status, 403, path);
    for (const path of ["c.md", "c.comments.json", "save"]) assert.equal((await call(path)).status, 404, path);
    let page = await data();
    assert.deepEqual(dataOf(first.text), page, "the page and its data are one");
    const send = async (more, rev = page.server) => { const answer = await call("save", {rev, prose: page.prose, sources: page.diagrams.map((it) => it.source), ...more}); if (answer.status === 200) page.server = answer.json().rev; return answer.status; };
    assert.equal(await send({}), 200);
    assert.equal(text(), MD, "a page that did not change leaves the file as it is");
    assert.equal(await send({sources: ["a; b; a -> b: stop", "c\n"]}), 200, "a block that sets nothing stops only the build");
    const saved = text();
    assert.equal(saved, mdOf("a; b; a -> b: stop\n", "c\n"));
    assert.equal(page.server, (await data()).server);
    page = await data();
    assert.equal(await send({prose: ["\n# New\n\n", "\n\nEnd.\n\n## Two\n\n", "\n\n## Three\n\n", "\n"], sources: ["a\n", TWO_UNDECLARED_BLOCKS, ""]}), 200);
    assert.equal(text(), `---\nlang: uk\n---\n\n# New\n\n\`\`\`d2\na\n\`\`\`\n\nEnd.\n\n## Two\n\n\`\`\`d2\n${TWO_UNDECLARED_BLOCKS}\`\`\`\n\n## Three\n\n\`\`\`d2\n\`\`\`\n`);
    assert.equal(await send({}), 200);
    assert.equal(text(), saved);
    writeFileSync(file, saved.replace("End.", "Mine."));
    assert.equal(await send({sources: ["x", "y"]}), 409);
    assert.equal(text(), saved.replace("End.", "Mine."), "the change from outside stays");
    page = await data();
    for (const bad of [{sources: []}, {prose: null}, {sources: [1, 2]}, {prose: ["```d2\nopen\n\n", ...page.prose.slice(1)]}]) assert.equal(await send(bad), 400, JSON.stringify(bad));
    assert.equal((await call("save", "{")).status, 400);
    assert.equal((await call("save", JSON.stringify({pad: "x".repeat(4 * 1024 * 1024)}))).status, 413);
    assert.equal(text(), saved.replace("End.", "Mine."));

    const say = async (changes, rev = page.server) => { const answer = await call("comment", {rev, changes}); return [answer.status, answer.status === 200 && answer.json().rev]; };
    const one = comment({by: "Anna"}), reply = {id: "r", text: "yes", at: one.at};
    const [status, rev] = await say([{from: null, to: one}, {from: null, to: comment({id: "2"})}]);
    assert.deepEqual([status, rev], [200, (await data()).server]);
    writeFileSync(notes, JSON.stringify([{...one, answer: "done"}, comment({id: "2"})]));
    const [, behind] = await say([{from: one, to: {...one, replies: [reply]}}, {from: comment({id: "2"}), to: null}], rev);
    assert.equal(behind, rev);
    assert.deepEqual(readComments(notes), [{...one, answer: "done", replies: [reply]}]);
    for (const bad of [undefined, [null], [{from: null, to: null}], [{from: null, to: {id: 3}}], [{from: null, to: comment({replies: [1]})}]]) assert.equal((await say(bad))[0], 400, JSON.stringify(bad));
    writeFileSync(notes, "[broken");
    assert.equal((await say([{from: null, to: one}]))[0], 400);
    assert.equal(readFileSync(notes, "utf8"), "[broken");
  } finally { await close(); }
});

test("the review quotes each comment and shows each changed diagram", () => {
  const text = reviewText({title: "T", name: "c", diagrams: [{key: "One", source: "x\n", built: "a\n"}, {key: "Two", source: "c\n", built: "c\n"}],
    comments: [comment({text: "line 1\n# line 2"}), comment({id: "2", diagram: "Gone", block: "", text: "lost"})]});
  assert.match(text, /On `a` \("a"\):\n\n> line 1\n> # line 2\n\nThe reader changed this diagram to:\n\n```d2\nx\n```/);
  assert.match(text, /## Gone \(this diagram is no longer on the page\)\n\nOn the whole diagram:\n\n> lost/);
  assert.doesNotMatch(text, /## Two/);
});
