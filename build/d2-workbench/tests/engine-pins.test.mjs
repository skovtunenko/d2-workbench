// Behavior of the D2 engine that an update of the engine must decide again. A failure here is no defect: the message names the step to do.
import assert from "node:assert/strict";
import {test} from "node:test";
import {skillUrl} from "./skill-path.mjs";
const {withD2} = await import(skillUrl("scripts/lib/engine.mjs"));

test("`[a; b]` is no list of blocks yet", () => withD2(async (d2) => {
  const todo = `D2 ${await d2.version()} reads \`[a; b]\` in a new way: decide again how the skill treats it: \`undeclaredIn\` in assets/page-lib.js and its cases in workbench.test.mjs, \`tokenize\` in assets/d2-pane.mjs, the references, and then this test`;
  const {diagram} = await d2.compile("[a; b]: {shape: circle}").catch((error) => assert.fail(`${todo}\n${error.message}`));
  assert.deepEqual(diagram.shapes.map(({label}) => label), ["[a", "b]"], todo);
}));
