// The concept file as the scripts read it.
import assert from "node:assert/strict";
import test from "node:test";
import {skillUrl} from "./skill-path.mjs";
const {parseConcept} = await import(skillUrl("scripts/lib/concept.mjs"));

const DIAGRAM = "## One\n\n```d2\nvars: {\n  d2-config: {\n    layout-engine: tala\n    theme: 0\n  }\n}\na: A\n```\n";

test("the title of a page is its first heading, never a comment line of a code block", () => {
  assert.equal(parseConcept(`# Real title\n\n\`\`\`sh\n# install it\n\`\`\`\n\n${DIAGRAM}`, "file-name").title, "Real title");
  assert.equal(parseConcept(`\`\`\`sh\n# not a title\n\`\`\`\n\n${DIAGRAM}`, "file-name").title, "file-name");
});
