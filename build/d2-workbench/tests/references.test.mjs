// What the references tell the agent, asked of the engine: each D2 snippet, the table of mistakes, the moving picture, and the links between the files.
// A snippet that shows a mistake on purpose starts with ```d2 wrong: <words of the error>.
// Run from the repository root:
//   node --test build/**/d2-workbench/tests/references.test.mjs
import assert from "node:assert/strict";
import {existsSync, readdirSync, readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {test} from "node:test";
import {SKILL, skillUrl} from "./skill-path.mjs";
const {optionsFor, settingsBlock, settingsOf, withSettings} = await import(skillUrl("assets/page-lib.js"));
const {withD2} = await import(skillUrl("scripts/lib/engine.mjs"));
const {drawAll} = await import(skillUrl("scripts/lib/export.mjs"));
const {checkDiagrams} = await import(skillUrl("scripts/lib/page.mjs"));

const SET = settingsBlock();
const FILES = readdirSync(join(SKILL, "references")).filter((name) => name.endsWith(".md")).map((name) => `references/${name}`), read = (file) => readFileSync(join(SKILL, file), "utf8");

/** What is wrong with the snippets of a text, and how many it has. A fragment without settings stands under the usual ones. */
async function snippetsIn(d2, text, file) {
  const wrong = [], blocks = [...text.matchAll(/^```d2(?: wrong: (.+))?\n([\s\S]*?)^```$/gm)];
  assert.equal(blocks.length, text.match(/^ *`{3,}d2\b/gm)?.length ?? 0, `${file}: the test reads every snippet`);
  for (const {1: mistake, 2: body, index} of blocks) {
    const set = settingsOf(body)["layout-engine"] ? "" : SET, line = text.slice(0, index).split("\n").length + 1 - set.split("\n").length + 1;
    const {errors, warnings} = await checkDiagrams(d2, {diagrams: [{key: "", line, source: set + body}]}, {file});
    if (!mistake) wrong.push(...errors, ...warnings);
    else if (!errors.some((it) => it.includes(mistake))) wrong.push(`${file}:${line}: the snippet has no error "${mistake}"${errors.map((it) => `\n${it}`).join("")}`);
  }
  return {wrong, count: blocks.length};
}

test("every D2 snippet of the references compiles without an error or a warning", () => withD2(async (d2) => {
  let count = 0;
  for (const file of FILES) { const found = await snippetsIn(d2, read(file), file); assert.deepEqual(found.wrong, []); count += found.count; }
  assert.ok(count > 25, `${count} snippets`);
}));

test("the test of the snippets sees a broken one, and a marked mistake that is none", () => withD2(async (d2) => {
  const snippet = (body, mark = "") => `Text\n\n\`\`\`d2${mark}\n${body}\n\`\`\`\n`, says = async (...them) => (await snippetsIn(d2, snippet(...them), "x")).wrong.map((it) => it.split(" (")[0]);
  assert.deepEqual(await says("a\na -> b"), ['x:5: block "b" is not declared: correct its id, or give it a line of its own']);
  assert.deepEqual(await says(`${SET}a.nope.style: 3`), [`x:${3 + SET.split("\n").length}: "style" expected to be set to a map of key-values, or contain an additional keyword like "style.opacity: 0.4"`, "x:4: the other checks of this diagram did not run: correct the error of D2, then run check again"]);
  assert.deepEqual(await says("a\na -> b", ' wrong: block "b" is not declared'), []);
  assert.match((await says("a", " wrong: not declared"))[0], /the snippet has no error "not declared"/);
}));

test("the table of mistakes says what the engine does, and the right forms compile", () => withD2(async (d2) => {
  const guide = read("references/d2-language.md"), rows = [...guide.slice(guide.indexOf("## Mistakes to avoid"), guide.indexOf("## Word lists")).matchAll(/^\| (`.+?) \| (.+?) \| (.+?) \|$/gm)];
  assert.ok(rows.length > 12, `${rows.length} rows`);
  // the last form names an arrow that the row before it draws
  const fails = (text) => d2.compile(`${SET}a -> b\n${text}\n`, {}).then(() => false, () => true), codes = (cell) => [...cell.matchAll(/`([^`]+)`/g)].map((it) => it[1]);
  for (const [, wrote, happens, right] of rows) {
    for (const text of codes(wrote)) assert.equal(await fails(text), /\berror\b|does not compile|takes a variable/.test(happens), `${text}: ${happens}`);
    for (const text of codes(right)) assert.equal(await fails(text), false, text);
  }
}));

test("a moving picture is what animation.md says", () => withD2(async (d2) => {
  const part = read("references/animation.md").split("## A moving picture")[1], source = /^```d2\n([\s\S]*?)^```$/m.exec(part)[1], still = withSettings(source, {"animate-duration": null});
  const plain = (svg) => svg.replace(/d2-\d+/g, "ID"), play = async (text) => (await drawAll(d2, [{key: "", source: text, line: 1}], {file: "x", animate: 1500})).pictures[0].svg;
  const roundOf = (svg) => Number(/animation: d2Transition-[\w-]+ (\d+)ms/.exec(svg)[1]), places = (svg) => new Set([...svg.matchAll(/<text x="([\d.]+)"[^>]*>GET</g)].map((it) => it[1])).size;
  const [jumps, travels, quiet] = [await play(still), await play(source), await play(withSettings(source, {"animate-progress": "false"}))];
  assert.deepEqual([roundOf(jumps), roundOf(travels), places(jumps)], [3000, 3000, 2], "two boards, each for the interval");
  assert.ok(places(travels) > 10, "the text travels along the arrow");
  assert.match(jumps, /@media\(prefers-reduced-motion:reduce\)\{[^}]*\banimation-play-state:paused/, "less motion: it stands still");
  assert.deepEqual([/d2Progress/.test(travels), /d2Progress/.test(quiet)], [true, false]);
  assert.ok(roundOf(await play(still.replace("  delivered: {\n", "  delivered: {\n    annotation: The server has got the request and starts to look for the page now\n"))) > 3000, "a caption gets the time to read it");
  const page = async (text) => plain(await d2.renderSVG(text, optionsFor(text, "steps.delivered")));
  assert.equal(await page(withSettings(source, {"animate-progress": "false"})), await page(still), "both keys change nothing on the page");
  assert.match(await page(withSettings(still, {"animate-interval": "1500ms"})), /d2Progress/, "and the interval puts a bar there");
}));

test("each link of the skill leads to a file and a heading that exist", () => {
  const headings = (text) => [...text.replace(/^(`{3,})[\s\S]*?^\1`*$/gm, "").matchAll(/^#+ (.+)$/gm)].map(([, it]) => it.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu, "").replaceAll(" ", "-"));
  for (const from of ["SKILL.md", ...FILES]) {
    const text = read(from);
    for (const [link, path, hash] of text.replace(/^(`{3,})[\s\S]*?^\1`*$|`[^`\n]*`/gm, "").matchAll(/\]\((?!https?:)([^)#]*)(?:#([^)]+))?\)/g)) {
      const file = path ? join(dirname(from), path) : from;
      assert.ok(existsSync(join(SKILL, file)), `${from}: ${link}`);
      if (hash) assert.ok(headings(read(file)).includes(hash), `${from}: ${link}`);
    }
  }
});

test("what the references say about a file without settings, one block that fills its cells, and a filter with ! is what the engine does", () => withD2(async (d2) => {
  const drawn = async (text) => (await d2.compile(text, {})).diagram, places = ({shapes, connections}) => [shapes.map((it) => [it.id, it.pos, it.width, it.height, it.fill]), connections.map((it) => it.route)];
  const bare = "direction: right\nweb: Web\napi: API {shape: cylinder}\nlog: Log\nweb -> api: asks\nweb -> log\n";
  assert.deepEqual(places(await drawn(SET.replace("tala", "dagre") + bare)), places(await drawn(bare)), "convert.md: D2 takes dagre and theme 0 by itself");
  assert.notDeepEqual(places(await drawn(SET + bare)), places(await drawn(bare)));
  const heights = async (more) => Object.fromEntries((await drawn(`${SET}layout: grid {gap: 64}\nlayout.map: |\n  one  few\n  two  few\n|\n*.width: fit\n*.height: fit\none: One\ntwo: Two\nfew: Few${more}\n`)).shapes.map((it) => [it.id, it.height]));
  const [fit, fills] = [await heights(""), await heights(" {height: null}")];
  assert.equal(fit.few, fit.one);
  assert.deepEqual([fills.one, fills.few], [fit.one, fit.one + fit.two + 64], "d2-layout.md: null takes the property back");
  await assert.rejects(heights(" {height: fill}"), /non-integer height/);
  const glob = "*: {\n  !&class: kept\n  style.opacity: 0.5\n}\n", blocks = "a: A\nb: B {class: kept}\n", opacity = async (body) => (await drawn(`${SET}classes: {kept: {style.bold: true}}\n${body}`)).shapes.map((it) => it.opacity);
  assert.deepEqual([await opacity(blocks + glob), await opacity(glob + blocks)], [[0.5, 1], [0.5, 0.5]], "d2-language.md: a filter with ! stands below the blocks");
}));

test("four statements that a review found false stay true: grid padding, the label of an arrowhead, ports, icons", async () => {
  const errorsOf = (d2, body) => checkDiagrams(d2, {diagrams: [{key: "", line: 1, source: SET + body}]}, {file: "claim"}).then(({errors}) => errors.join("\n"));
  const port = "p: P {shape: port {side: left}}";
  await withD2(async (d2) => {
    assert.match(await errorsOf(d2, "layout: grid {columns: 2; padding: 10}\na: A\nb: B\n"), /layout\.padding requires a named grid/);
    assert.equal(await errorsOf(d2, "box: Box {\n  layout: grid {columns: 2; padding: 10}\n  a: A\n  b: B\n}\n"), "");
    for (const inside of ["", "layout: grid {columns: 1}\n", "shape: diamond\n", "shape: square\n"]) assert.equal(await errorsOf(d2, `box: Box {\n${inside}${port}\n}\nx: X\nx -> box.p\n`), "", inside);
    for (const shape of ["hexagon", "oval", "cylinder", "circle"]) assert.match(await errorsOf(d2, `box: Box {\nshape: ${shape}\nlayout: hierarchical\n${port}\n}\nx: X\nx -> box.p\n`), new RegExp(`shape "${shape}" cannot have ports`));
    assert.equal(await errorsOf(d2, 'a: A {icon: "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4="}\n'), "");
    assert.match(await errorsOf(d2, 'a: A {icon: "https://example.com/a.svg"}\n'), /web or file address/);
    const arrow = `${SET}a: A\nb: B\na -> b: t {source-arrowhead: "one"; target-arrowhead: "many"}\n`, svg = await d2.render((await d2.compile(arrow, {options: optionsFor(arrow)})).diagram, optionsFor(arrow));
    assert.ok(svg.includes(">one<") && svg.includes(">many<"), "the label of an arrowhead shows on an end without an arrow");
  });
});
