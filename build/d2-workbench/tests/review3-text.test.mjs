// Sentences of SKILL.md and of the references that a review found false: each one is asked of the engine or of the command here.
// Run from the repository root:
//   node --test build/**/d2-workbench/tests/review3-text.test.mjs
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtempSync, readFileSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {SKILL, skillUrl} from "./skill-path.mjs";
const {optionsFor, settingsBlock} = await import(skillUrl("assets/page-lib.js"));
const {withD2} = await import(skillUrl("scripts/lib/engine.mjs"));

const read = (file) => readFileSync(join(SKILL, file), "utf8"), SET = settingsBlock();
const fills = (board) => Object.fromEntries((board.shapes ?? []).map(({id, fill}) => [id, fill]));

test("a glob at the root reaches only the scenarios and steps below it, and *** reaches every board", async () => {
  assert.match(read("references/d2-language.md"), /reaches the `scenarios` and `steps` that stand below it, but not those above it and not `layers`.*`\*\*\*` reaches every board/);
  const boards = "scenarios: {s: {c: C}}\nsteps: {t: {d: D}}\nlayers: {l: {e: E}}\n", red = (glob) => `${glob}: {style.fill: red}\n`;
  await withD2(async (d2) => {
    const of = async (text) => { const {diagram} = await d2.compile(text, {}); return [diagram, diagram.scenarios[0], diagram.steps[0], diagram.layers[0]].map((it) => Object.values(fills(it)).every((fill) => fill === "red")); };
    assert.deepEqual(await of(`a: A\n${boards}${red("**")}`), [true, false, false, false], "below the boards");
    assert.deepEqual(await of(`${red("**")}a: A\n${boards}`), [true, true, true, false], "above the boards");
    assert.deepEqual(await of(`a: A\n${boards}${red("***")}`), [true, true, true, true], "three stars");
  });
});

test("the shape actor is only for an actor of a sequence, and the word list says so", async () => {
  assert.match(read("references/d2-language.md"), /actor-group, actor \(only for an actor of a sequence\)/);
  await withD2(async (d2) => assert.rejects(d2.compile("a: A {shape: actor}\n", {}), /must be a descendant of a sequence-diagram actor/));
});

test("the page draws with a margin of 24 and with tala when a text names no engine, and the text says both", () => {
  assert.deepEqual([optionsFor("a: A\n").pad, optionsFor("a: A\n").layout, optionsFor(`${SET}a: A\n`).layout], [24, "tala", undefined]);
  assert.match(read("SKILL.md"), /gives the same diagram with a wider margin: the page draws with `pad: 24`/);
  assert.match(read("references/d2-layout.md"), /margin of 24 \(`pad: 24`\), where D2 alone takes 100, and with `tala` when a text names no engine/);
  assert.match(read("references/d2-language.md"), /Without it, D2 takes `dagre`, and the studio and the commands of this skill take `tala`/);
});

test("the list of draw.io cells gives the place and the size that the table then asks for", () => {
  const text = read("references/convert.md"), script = /^node -e '\n([\s\S]*?)' diagram\.drawio$/m.exec(text)[1];
  const file = join(mkdtempSync(join(tmpdir(), "d2-workbench-test-")), "a.drawio");
  writeFileSync(file, `<mxfile><diagram name="P"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>
<mxCell id="2" value="Frame" style="swimlane;" vertex="1" parent="1"><mxGeometry x="40" y="20.4" width="300" height="200" as="geometry"/></mxCell>
<mxCell id="3" value="Desk" style="rounded=1;" vertex="1" parent="1"><mxGeometry x="60" y="60" width="120" height="40" as="geometry"/></mxCell>
<mxCell id="4" style="endArrow=classic;" edge="1" parent="1" source="3"><mxGeometry relative="1" as="geometry"/></mxCell>
</root></mxGraphModel></diagram></mxfile>`);
  const out = execFileSync(process.execPath, ["-e", script, file], {encoding: "utf8"}).split("\n");
  assert.deepEqual(out.filter((line) => /^(block [23]|arrow)/.test(line)), ['block 2 in 1 at 40,20 size 300x200 "Frame" swimlane', 'block 3 in 1 at 60,60 size 120x40 "Desk" ', 'arrow 4 in 1 3 -> ? "" endArrow=classic']);
  assert.match(text, /compare `at` and `size` in the list/);
  assert.doesNotMatch(text, /by the coordinates in the file/);
});

test("TALA draws a flow with an arrow back from top to bottom under direction: right, and the layout reference says what to do", async () => {
  const flow = (engine) => `${SET.replace("layout-engine: tala", `layout-engine: ${engine}`)}direction: right\n\nuser: Buyer {shape: oval}\ncart: Cart\npay: "Payment service" {\n  check: "Card\\nvalid?" {shape: diamond}\n  charge: "Charge the card"\n  check -> charge: yes\n}\nreceipt: Receipt {shape: parallelogram}\naudit: "Audit log" {shape: cylinder}\n\nuser -> cart\ncart -> pay.check: checkout\npay.check -> cart: no {style.stroke-dash: 4}\npay.charge -> receipt\n`;
  await withD2(async (d2) => {
    const wide = async (engine) => { const [, , width, height] = /viewBox="([\d. -]+)"/.exec(await d2.renderSVG(flow(engine), optionsFor(flow(engine))))[1].split(" ").map(Number); return width > height; };
    assert.deepEqual([await wide("tala"), await wide("dagre")], [false, true]);
  });
  assert.match(read("references/d2-layout.md"), /TALA may draw a flow that has an arrow back from top to bottom, also under `direction: right`/);
});

test("the table of modes sends a request to the mode that does its work", () => {
  const rows = [...read("SKILL.md").matchAll(/^\| .+ \| \[([\w ]+)\]\(#[\w-]+\) \|$/gm)].map((row) => row[1]);
  assert.deepEqual(rows, ["Help", "Review", "Export", "Animate", "Edit together", "Revise", "Convert", "Author"], "Edit together stands before Revise: work in the browser on a file that exists is not a revision by plan");
  for (const mode of rows) assert.match(read("SKILL.md"), new RegExp(`^## ${mode}$`, "m"), `the mode ${mode} has its section`);
});

test("a strip of twelve short blocks is where the build warns about small labels, as the layout reference says", () => {
  const strip = (count) => `${SET}direction: right\n${Array.from({length: count}, (_, n) => `s${n}: "Step ${n}"\n`).join("")}${Array.from({length: count - 1}, (_, n) => `s${n} -> s${n + 1}: then\n`).join("")}`;
  const check = (count) => { const file = join(mkdtempSync(join(tmpdir(), "d2-workbench-test-")), "strip.d2"); writeFileSync(file, strip(count)); return execFileSync(process.execPath, [join(SKILL, "scripts/workbench.mjs"), "check", file], {encoding: "utf8"}); };
  assert.doesNotMatch(check(8), /warning:/);
  assert.match(check(12), /warning: .*opens with labels [78](\.\d)?px high/);
  assert.match(read("references/d2-layout.md"), /with twelve short blocks they are about half their size, below 9 px, and `build` warns/);
});
