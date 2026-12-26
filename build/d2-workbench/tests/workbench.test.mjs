import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {request} from "node:http";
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
const SET = settingsBlock(); // the seven lines that each diagram starts with
const mdOf = (one, two) => `---\nlang: uk\n---\n\n# Title\n\nText.\n\n## One\n\n\`\`\`d2\n${one}\`\`\`\n\n## Two\n\n\`\`\`d2\n${two}\`\`\`\n\nEnd.\n`;
const MD = mdOf(`${SET}a; b; a -> b: go\n`, `${SET}c\n`);
// two blocks that nobody declared: "ordres" and "core.bd"
const TYPO = "orders\ncore: {\n  db\n}\nordres -> core.db\norders -> core.bd\n";
const comment = (more) => ({id: "1", diagram: "One", block: "a", label: "a", text: "why?", at: "2026-01-01T00:00:00Z", ...more});

test("the language guide and the vendored README name the version of the engine", () => withD2(async (d2) => {
  const version = (await d2.version()).replace(/^v/, ""), read = (path) => readFileSync(join(SKILL, path), "utf8");
  assert.equal(read("references/d2-language.md").split("\n")[0], `# D2 guide (D2 v${version})`);
  assert.ok(read("scripts/_vendor/README.md").includes(`${await d2.jsVersion()}, which holds D2 ${version} `));
}));

test("a concept file gives its settings, title, and diagrams with their lines", () => {
  const {head, settings, misplaced, title, prose, diagrams} = parseConcept(MD, "x");
  assert.equal(head, "---\nlang: uk\n---\n");
  assert.deepEqual([settings, misplaced], [{lang: "uk", open: "studio"}, []]);
  assert.equal(title, "Title");
  assert.equal(prose.length, 3);
  assert.deepEqual(diagrams, [{key: "One", source: `${SET}a; b; a -> b: go\n`, line: 12}, {key: "Two", source: `${SET}c\n`, line: 25}]);
  assert.deepEqual(parseConcept("## A\n```d2\nx\n```\n```d2\ny\n```\n", "x").diagrams.map((it) => it.key), ["A", "A (2)"]);
  assert.throws(() => parseConcept("---\nlang: 5\n---\n", "x"), /lang is a code/);
  assert.throws(() => parseConcept("---\ncolor: 1\n---\n", "x"), /the settings of a page are lang and open/);
});

/** The page of a concept file, as the build makes it. */
const page = (markdown, comments = []) => dataFor(parseConcept(markdown, "x"), {name: "x", comments});

test("a page gives its concept file back, and what the reader changed changes only its own place", () => {
  const demo = readFileSync(new URL("cache-stampede.md", import.meta.url), "utf8");
  for (const text of [MD, demo, "---\nlang:  en\nsketch:  false\n---\n\n\n# T\n", "# No end of line", "```d2\n```\n", "```d2\na\n\n```\n\n\n"]) assert.equal(conceptText(page(text)), text);
  const change = (part) => { const data = page(MD); part(data); return conceptText(data); };
  assert.equal(change((it) => { it.diagrams[0].source = "a"; }), mdOf("a\n", `${SET}c\n`));
  assert.equal(change((it) => { it.prose.splice(1, 1); it.diagrams.shift(); }), MD.replace(/```d2\n[\s\S]*?```\n\n## Two\n\n/, ""), "a diagram that left takes its block with it");
  // a text with a fence of its own gets a longer one around it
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

// each: [name, text, what changes, the text after it]
const SETTING = [
  ["a text without the block gets it at its top, with what it sets in other places", "vars.d2-config.theme-id: 200\nvars.d2-config.pad: 9\na -> b\n", {"layout-engine": "elk"}, "vars: {\n  d2-config: {\n    layout-engine: elk\n    theme: 200\n    sketch: false\n    pad: 9\n  }\n}\na -> b\n"],
  ["the colors that an earlier studio put at the end go into the block", 'a\n\nvars: {\n  d2-config: {\n    theme-overrides: {\n      N7: "#112233"\n    }\n  }\n}\n', {theme: 1}, 'vars: {\n  d2-config: {\n    layout-engine: tala\n    theme: 1\n    sketch: false\n    theme-overrides: {\n      N7: "#112233"\n    }\n  }\n}\na\n'],
  ["the comments and the other keys stay", "# why\nvars: {\n  x: 1\n  d2-config: {\n    layout-engine: elk # keeps the order\n    pad: 5\n  }\n}\na: ${x}\n", {"layout-engine": "tala", theme: 200}, "# why\nvars: {\n  x: 1\n  d2-config: {\n    layout-engine: tala # keeps the order\n    pad: 5\n    theme: 200\n  }\n}\na: ${x}\n"],
  ["a block in one line stays in one line", "vars: {d2-config: {layout-engine: elk; pad: 5}}\na\n", {theme: 3, "theme-overrides": {N7: "#fff"}}, 'vars: {d2-config: {layout-engine: elk; pad: 5; theme: 3; theme-overrides: {N7: "#fff"}}}\na\n'],
  ["a key that stands twice stands once", "vars: {\n  d2-config: {\n    theme: 1\n    theme: 3\n  }\n}\nvars: {d2-config: {theme: 4}}\na\n", {theme: 5}, "vars: {\n  d2-config: {\n    theme: 5\n  }\n}\na\n"],
  ["null takes a key away, with its braces when they are empty", "vars: {\n  d2-config: {\n    theme-overrides: {\n      N7: red\n    }\n    theme: 1\n  }\n}\nvars.d2-config.theme-overrides.B1: blue\na\n", {"theme-overrides": null}, "vars: {\n  d2-config: {\n    theme: 1\n  }\n}\na\n"],
  ["the direction has a line of its own after the block", `${SET}a -> b\n`, {direction: "right"}, `${SET}direction: right\na -> b\n`],
  ["the direction changes in its place", "a -> b\ndirection: right # as people read\nc.direction: up\n", {direction: "left"}, "a -> b\ndirection: left # as people read\nc.direction: up\n"],
  // a brace, a sign, or the word itself inside a string or a comment is not a setting
  ["strings and comments", 'a: |md\n  } # d2-config: {theme: 7}\n|\nb: ||`js { |`|\nc: it\'s # }\nd: "vars: {" # {\n', {theme: 3}, `${SET.replace("theme: 0", "theme: 3")}a: |md\n  } # d2-config: {theme: 7}\n|\nb: ||\`js { |\`|\nc: it's # }\nd: "vars: {" # {\n`],
];
test("a setting changes only its own place in the block at the top, and D2 obeys it", () => withD2(async (d2) => {
  for (const [name, text, settings, expected] of SETTING) {
    const now = withSettings(text, settings);
    assert.equal(now, expected, name);
    assert.equal(withSettings(now, settings), now, `${name}: the same setting again changes nothing`);
    const {renderOptions} = await d2.compile(now, optionsFor(now)), look = lookOf(now);
    assert.deepEqual([renderOptions.themeID, renderOptions.sketch], [look.theme, look.sketch], name);
  }
  assert.deepEqual(lookOf('vars: {\n  d2-config: {\n    layout-engine: elk\n    theme: "Dark Mauve"\n    sketch: true\n    theme-overrides: {n7: red}\n  }\n}\ndirection: up\n'), {theme: 200, layout: "elk", sketch: true, colors: {N7: "red"}, direction: "up"});
  assert.deepEqual(lookOf(""), {theme: 0, layout: "tala", sketch: false, colors: null, direction: "down"});
  assert.equal(BLANK, `${SET}direction: down\n`);
  assert.match(settingsBlock({"theme-overrides": {N7: "#FFF7EE", "x}; y": "#000000"}}), /^vars: \{\n  d2-config: \{\n    theme-overrides: \{\n      N7: "#FFF7EE"\n    \}\n  \}\n\}\n$/, "a name that is not a code does not reach the text");
}));

test("the page passes only the options that a diagram does not set itself", () => withD2(async (d2) => {
  const own = (keys) => `vars: {\n  d2-config: {\n    ${keys}\n  }\n}\na -> b\n`, box = async (text) => /viewBox="([^"]+)"/.exec(await d2.renderSVG(text, optionsFor(text)))[1].split(" ").map(Number);
  assert.deepEqual(optionsFor(own("pad: 100; layout-engine: elk"), "layers.x"), {noXMLTag: true, target: "layers.x"});
  assert.deepEqual(optionsFor("# layout-engine: elk"), {layout: "tala", pad: 24, noXMLTag: true, target: ""});
  const [, , narrow] = await box(own("theme: 0")), [, , wide] = await box(own("pad: 100"));
  assert.equal(wide - narrow, 2 * (100 - 24));
  const dark = own("theme: 200; sketch: true"), svg = await d2.renderSVG(dark, optionsFor(dark));
  assert.match(svg, /fill-N7\{fill:#1E1E2E/i);
  assert.notEqual(svg, await d2.renderSVG(own("theme: 200"), optionsFor(own("theme: 200"))));
}));

test("a diagram without its layout engine or its theme gets one finding at the line of its block", () => {
  const found = (text) => unsetIn(text).map(({from, severity, message, add}) => [from[0], severity, message, add]);
  assert.deepEqual(found(SET), []);
  assert.deepEqual(found("vars.d2-config.layout-engine: elk\nvars.d2-config.theme-id: 1\na\n"), [], "in any form that D2 takes");
  assert.deepEqual(found("a\n"), [[0, "warning", "the diagram does not set layout-engine and theme: write them in vars.d2-config at the top of its text", SET.trimEnd()]]);
  assert.deepEqual(found("# why\nvars: {\n  d2-config: {\n    layout-engine: elk\n  }\n}\n"), [[2, "warning", "the diagram does not set theme: write it in vars.d2-config at the top of its text", "theme: 0"]]);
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
  const draw = async (label) => (await d2.compile(`${addLine("", label)}\n`, {layout: "dagre"})).diagram.shapes;
  // the menus name a block by D2's id: a first line in another notation would stay beside the later one
  for (const label of ["sadf", "New block", "Привет мир", "a-b", "a - b", "12 monkeys", "a_b", "a.b", "x:y", "k8s (prod)", "A->B", "a;b", "a{b", "It's", "50%", "a/b", "a,b", "a+b", "a=b", "why?", "$x", "стоп!"]) {
    assert.deepEqual((await draw(label)).map((it) => [it.id, it.label]), [[keyOf(label), label]], label);
  }
  assert.deepEqual(["sadf", "New block", "a-b", "a.b"].map(keyOf), ["sadf", "New block", "a-b", '"a.b"']);
  // D2's own words are a block only in quotes
  const guide = readFileSync(join(SKILL, "references/d2-language.md"), "utf8"), own = /### Reserved words\n([^.]+)\./.exec(guide)[1].split(", ");
  assert.ok(own.length > 45 && own.includes("grid-map"), "the list of the guide is read");
  for (const word of [...own, "Shape", "_", "null"]) {
    assert.equal(keyOf(word), `"${word}"`, word);
    assert.deepEqual((await draw(word)).map((it) => it.label), [word], word);
  }
  // no other word of D2's own texts is reserved: a new version of D2 can bring one
  // when the folder upstream/ is absent, the guide is the only text
  const upstream = new URL("../upstream/", import.meta.url), texts = (existsSync(upstream) ? readdirSync(upstream) : []).map((file) => readFileSync(new URL(file, upstream), "utf8"));
  for (const word of new Set(`${guide}${texts.join("\n")}`.toLowerCase().match(/(?<![\w-])[a-z\d]+(?:-[a-z\d]+)*(?![\w-])/g))) if (word.length < 40) assert.deepEqual(await draw(word).then((list) => list.map((it) => it.label), (error) => error.message), [word], word);
}));

test("an engine error names its line", () => withD2(async (d2) => {
  const error = await d2.compile("a\nb: {\n").catch((it) => it);
  assert.equal(problemsOf(error)[0].from[0], 1);
}));

test("a block that only an arrow or a style creates gives one error with its line", () => withD2(async (d2) => {
  const errorsOf = async (source) => (await checkDiagrams(d2, {diagrams: [{key: "", source: `${source}\n${SET}`, line: 2}]}, {file: "x.md"})).errors.map((it) => /^x\.md:(\d+): block "(.*)" is not declared/.exec(it)?.slice(1).join(" ") ?? it);
  for (const [source, expected] of [
    ["api\ndb\nordres -> db", ["4 ordres"]],
    ["db\ncore: {\n  api -> db\n  api\n}", ["4 core.db"]],
    ["db\ncore: {\n  api -> _.db\n  api\n}", []],
    ["orders\nordres.style.fill: red", ["3 ordres"]],
    ["a -> x\na\nscenarios: {\n  s: {\n    a -> bb\n  }\n}", ["2 x", "6 bb"]],
    ["a\nlayers: {\n  p: {b}\n}\n" + addLine("layers.p", "New") + "\n" + connectLine("layers.p", "b", "New"), []],
    // the messages of a sequence declare the spans of its actors and the end of a lifeline, in the old form too
    ["layout: sequence\na\nb\na -> b.t1: ask\nb.t1 -> a: answer\na -> mary\na -> b.delete", ["7 mary"]],
    ["shape: sequence_diagram\na\nb\na.t1 -> b.t1\na.t1.t2 -> b\na -> mary.t1", ["7 mary"]],
    ["layers: {\n  p: {\n    s: {\n      shape: sequence_diagram\n      a; b\n      a.t1 -> b.t1\n    }\n  }\n}", []],
    ["layout: grid\nlayout.map: |\n  a b\n|\na -> b", []],
    ["a\ncore.db: DB\na -> core.db\nb.shape: circle", ["3 core", "5 b"]],
    ["a -> x\na\nsteps: {\n  s: {\n    a -> bb\n  }\n}", ["2 x", "6 bb"]],
    // the graph of a sequence holds more than its picture: a checkpoint, a note over two actors, the start and the end of a lifeline
    ["layout: sequence\na: A\nb: B\na -> b: x\nmid: {shape: sequence-diagram-checkpoint}\nb -> cc: y", ["7 cc"]],
    ["layout: sequence\na: A\nb: B\na -> b.create: x\nb -> a.delete: y\nmid: M {shape: sequence-diagram-checkpoint}\nb -> cc: z", ["8 cc"]],
    // D2 after 0.12.0 also declares blocks with `[a; b]`: add that form here when the engine has it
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
test("the build refuses a diagram without its settings, and settings in the front matter", () => {
  const dir = folder(), file = join(dir, "c.md");
  const said = (text) => { writeFileSync(file, text); const {status, out} = run("build", file); assert.equal(status, 1, text); assert.ok(!existsSync(join(dir, "c.html"))); return out.replaceAll(file, "c.md").replace(/^ERROR: failed to copy trust settings.*\n/gm, ""); }; // macOS says this in a sandbox
  assert.equal(said(mdOf(`${SET}a\n`, "c\n")), `c.md:25: the diagram does not set layout-engine and theme: write them in vars.d2-config at the top of its text (diagram "Two")\n${SET}`);
  assert.equal(said(mdOf(`${SET.replace("    theme: 0\n", "")}a\n`, `${SET}c\n`)), 'c.md:13: the diagram does not set theme: write it in vars.d2-config at the top of its text (diagram "One")\ntheme: 0\n');
  assert.equal(said(MD.replace("lang: uk", "lang: uk\ntheme: 200\nlayout: elk\nsketch: true")), [["3", "theme: 200", "theme: 200"], ["4", "layout: elk", "layout-engine: elk"], ["5", "sketch: true", "sketch: true"]]
    .map(([line, old, now]) => `c.md:${line}: "${old}": each diagram has its own look now. Delete this line, and write "${now}" in vars.d2-config at the top of each diagram\n`).join(""));
  // a layout that only TALA has, under another engine
  assert.match(said(mdOf(`${SET.replace("tala", "elk")}layout: hierarchical\na -> b\n`, `${SET}c\n`)), /c\.md:12: layout: hierarchical requires TALA/);
});

test("build, unpack, and their refusals", () => {
  const dir = folder(), file = join(dir, "c.md"), page = join(dir, "c.html"), notes = join(dir, "c.comments.json");
  writeFileSync(file, MD.replace("go", "go {"));
  const broken = run("build", file);
  assert.equal(broken.status, 1);
  assert.match(broken.out, /c\.md:19: .*\(diagram "One"\)/);
  assert.ok(!existsSync(page), "a failed build writes no page");
  writeFileSync(file, MD.replace("\nc\n", `\n${TYPO}`));
  const typo = run("build", file);
  assert.equal(typo.status, 1);
  assert.deepEqual([...typo.out.matchAll(/^.*c\.md:(\d+): block "(.+?)" is not declared.* \(diagram "Two"\)$/gm)].map((it) => [it[1], it[2]]), [["36", "ordres"], ["37", "core.bd"]]);
  assert.ok(!existsSync(page), "a block that is not declared stops the page too");
  writeFileSync(file, MD);
  writeFileSync(notes, JSON.stringify([comment()]));
  assert.equal(run("build", file).status, 0);
  assert.doesNotMatch(readFileSync(page, "utf8").replace(/<script[\s\S]*?<\/script>|<a href="[^"]*"/g, ""), /(?:src|href)="(?:https?:)?\/\//);

  // each part that the reader can change stops the build over the page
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
  // a page of an earlier version has no `built`: only the ids of its comments count
  const earlier = (it) => { it.markdown = MD; it.view = {theme: 0, layout: "", sketch: false}; delete it.prose; delete it.built; delete it.lang; };
  assert.equal(buildOver(earlier).status, 0);
  writeFileSync(notes, "[]");
  assert.match(buildOver(earlier).out, /holds comments or edits/);
  // an applied comment leaves its file, and the page that still shows it has no change of the reader
  assert.equal(buildOver(() => {}).status, 0);
  // with no comments file at all, the page may hold the only copy of its comments
  rmSync(notes);
  assert.match(buildOver(() => {}).out, /holds comments or edits .* then delete it or name another file with -o/);
  writeFileSync(notes, "[]");

  // the reader's copy: one more comment and another text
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

  // a page of an earlier version: one theme, layout, and sketch for all its diagrams, and the unpacked file gives each diagram its own
  const store = (name, data) => { writeFileSync(join(dir, name), `<script type="application/json" id="data">${JSON.stringify(data)}</script>`); return join(dir, name); };
  const unpacked = (from, name) => { const out = run("unpack", from, "-o", join(dir, name)); assert.equal(out.status, 0, out.out); const built = run("build", join(dir, name), "-o", join(dir, `${name}.html`)); assert.equal(built.status, 0, `the unpacked file builds: ${built.out}`); return [readFileSync(join(dir, name), "utf8"), out.out]; };
  const was = "---\ntheme: 200\n---\n\n", bodyOf = (settings) => mdOf(`${settingsBlock(settings)}a; b; a -> b: old\n`, `${settingsBlock(settings)}c\n`).replace("---\nlang: uk\n---\n\n", ""), plainMD = mdOf("a; b; a -> b: go\n", "c\n").replace("---\nlang: uk\n---\n\n", was);
  const rows = [{key: "One", source: "a; b; a -> b: old\n", built: "a; b; a -> b: go\n"}, {key: "Two", source: "c\n", built: "c\n"}], usual = {theme: 0, layout: "", sketch: false};
  // before the studio: its Markdown is whole, its texts are beside it
  const older = {name: "c", server: false, markdown: plainMD, view: usual, diagrams: rows, comments: [comment()], built: {view: {...usual, theme: 200}, comments: []}};
  assert.match(run("build", file, "-o", store("old.html", older)).out, /holds comments or edits/);
  const [text, says] = unpacked(join(dir, "old.html"), "older.md");
  assert.equal(text, bodyOf(undefined));
  assert.match(says, /the reader changed "One", "Two"/, "the reader took the theme of the page away: that is a change of each diagram");
  // the first studio: `view` for the page, and the reader's own theme in it
  const studio = {name: "c", title: "Title", lang: "en", view: {theme: 3, layout: "elk", sketch: true, custom: {id: "x", name: "Mine", colors: {N7: "#FFF7EE", "x}; y": "#000000", N1: "red\"; z"}}}, prose: page_(plainMD).prose, diagrams: rows, comments: [], forms: [], built: {view: {...usual, theme: 200}, prose: page_(plainMD).prose, comments: [], head: "---\ntheme: 200\n---\n"}};
  const [mine] = unpacked(store("studio.html", studio), "studio.md");
  assert.equal(mine, bodyOf({"layout-engine": "elk", theme: 3, sketch: true, "theme-overrides": {N7: "#FFF7EE"}}));
  // the same page that nobody changed: the build may write over it, and a language stays in the front matter
  const calm = {...studio, lang: "uk", view: studio.built.view, diagrams: rows.map((it) => ({...it, source: it.built})), built: {...studio.built, head: "---\ntheme: 200\nlang: uk\n---\n"}};
  const [quiet, nothing] = unpacked(store("calm.html", calm), "calm.md");
  assert.equal(quiet, mdOf(`${settingsBlock({"layout-engine": "tala", theme: 200, sketch: false})}a; b; a -> b: go\n`, `${settingsBlock({"layout-engine": "tala", theme: 200, sketch: false})}c\n`));
  assert.match(nothing, /the reader changed nothing/);
  assert.equal(run("build", file, "-o", join(dir, "calm.html")).status, 0);
  // a diagram that named its own engine kept it, for as long as the page named none
  const elk = {...calm, diagrams: [rows[1], rows[1]].map((it) => ({...it, source: "vars: {d2-config: {layout-engine: elk; pad: 9}}\nc\n", built: "vars: {d2-config: {layout-engine: elk; pad: 9}}\nc\n"}))};
  assert.match(unpacked(store("elk.html", elk), "elk.md")[0], /vars: \{d2-config: \{layout-engine: elk; pad: 9; theme: 200; sketch: false\}\}\nc\n/);

  // the page for a Claude artifact: the same data, and every part that the page asks for is a file beside it
  const folderOf = join(dir, "artifact");
  assert.equal(run("build", file, "-o", join(dir, "new.html"), "--artifact", folderOf).status, 0);
  const index = readFileSync(join(folderOf, "index.html"), "utf8"), wanted = [...html.matchAll(/<script type="text\/plain" id="([\w-]+)"/g)].length;
  assert.deepEqual(dataOf(index), dataOf(readFileSync(join(dir, "new.html"), "utf8")));
  assert.doesNotMatch(index, /<script type="text\/plain"/);
  assert.equal(readdirSync(folderOf).length, wanted + 1);
  assert.equal(run("build", file, "-o", join(dir, "new.html"), "--artifact", folderOf).status, 0, "a folder of an earlier build is written again");
  writeFileSync(join(folderOf, "index.html"), "<p>mine</p>");
  assert.equal(run("build", file, "-o", join(dir, "new.html"), "--artifact", folderOf).status, 1);

  writeFileSync(join(dir, "own.html"), "<p>mine</p>");
  assert.equal(run("build", file, "-o", join(dir, "own.html")).status, 1);
  assert.equal(readFileSync(join(dir, "own.html"), "utf8"), "<p>mine</p>");
  assert.equal(run("draw", file).status, 2);
  assert.equal(run("build", join(dir, "no.md")).status, 2);
});

test("the local server saves texts and comments and refuses the rest", async () => {
  const dir = folder(), file = join(dir, "c.md"), notes = join(dir, "c.comments.json"), {url, close} = await startServer((writeFileSync(file, MD), file));
  // node:http, because fetch sets the Host header itself
  const call = (path, body, headers = {}) => new Promise((done, fail) => {
    const it = request(new URL(path, url), {method: body === undefined ? "GET" : "POST", headers}, (answer) => {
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
    /** Sends the page with a change, as the page itself does. */
    const send = async (more, rev = page.server) => { const answer = await call("save", {rev, prose: page.prose, sources: page.diagrams.map((it) => it.source), ...more}); if (answer.status === 200) page.server = answer.json().rev; return answer.status; };
    assert.equal(await send({}), 200);
    assert.equal(text(), MD, "a page that did not change leaves the file as it is");
    assert.equal(await send({sources: ["a; b; a -> b: stop", "c\n"], view: {theme: 3}}), 200, "a block that sets nothing stops only the build, and the settings of a page that is no more have no effect");
    const saved = text();
    assert.equal(saved, mdOf("a; b; a -> b: stop\n", "c\n"));
    assert.equal(page.server, (await data()).server);
    page = await data();
    // the text between the diagrams, and a diagram more and less; a block that nobody declared stops only the build
    assert.equal(await send({prose: ["\n# New\n\n", "\n\nEnd.\n\n## Two\n\n", "\n\n## Three\n\n", "\n"], sources: ["a\n", TYPO, ""]}), 200);
    assert.equal(text(), `---\nlang: uk\n---\n\n# New\n\n\`\`\`d2\na\n\`\`\`\n\nEnd.\n\n## Two\n\n\`\`\`d2\n${TYPO}\`\`\`\n\n## Three\n\n\`\`\`d2\n\`\`\`\n`);
    assert.equal(await send({}), 200);
    assert.equal(text(), saved);
    // stale text, a wrong list, a text that swallows the next diagram, a body that is not JSON or too large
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
    // the agent answers in the file, then the reader replies on a page that has not seen it: both stay, and the page learns that it is behind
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

test("the local server opens a file with settings in its front matter, says where they go now, and keeps them", async () => {
  const dir = folder(), file = join(dir, "c.md"), said = [], {warn} = console;
  writeFileSync(file, "---\ntheme: 200\n---\n# T\n");
  console.warn = (text) => said.push(text);
  const {url, close} = await startServer(file).finally(() => { console.warn = warn; });
  try {
    assert.deepEqual(said.map((it) => it.replace(file, "c.md")), ['warning: c.md:2: "theme: 200": each diagram has its own look now. Delete this line, and write "theme: 200" in vars.d2-config at the top of each diagram']);
    const {server: rev} = await (await fetch(`${url}data`)).json();
    assert.equal((await fetch(`${url}save`, {method: "POST", body: JSON.stringify({rev, prose: ["# U\n"], sources: []})})).status, 200);
    assert.equal(readFileSync(file, "utf8"), "---\ntheme: 200\n---\n# U\n");
  } finally { await close(); }
});

test("the review quotes each comment and shows each changed diagram", () => {
  const text = reviewText({title: "T", name: "c", diagrams: [{key: "One", source: "x\n", built: "a\n"}, {key: "Two", source: "c\n", built: "c\n"}],
    comments: [comment({text: "line 1\n# line 2"}), comment({id: "2", diagram: "Gone", block: "", text: "lost"})]});
  assert.match(text, /On `a` \("a"\):\n\n> line 1\n> # line 2\n\nThe reader changed this diagram to:\n\n```d2\nx\n```/);
  assert.match(text, /## Gone \(this diagram is no longer on the page\)\n\nOn the whole diagram:\n\n> lost/);
  assert.doesNotMatch(text, /## Two/);
});
