// The rules at the top of studio.css hold in the studio and in its text panes: text sizes, corners, and colors come from the variables, and no box has a bar of color at one side.
// Run from the repository root:
//   node --test build/**/d2-workbench/tests/studio-css.test.mjs
import assert from "node:assert/strict";
import {test} from "node:test";
import {own} from "./chrome-page.mjs";

const styleOfPane = (file) => /^const (?:CSS_TEXT|STYLE) = `([\s\S]*?)`;/m.exec(own(file))[1];
function withoutFallbacksForPaneOnAnotherPage(css) {
  for (let was; was !== css;) { was = css; css = css.replace(/var\((--[\w-]+)\s*,[^()]*\)/g, "var($1)"); }
  return css;
}
function valuesOutsideScalesAndSideBars(css) {
  const found = [];
  for (const [, selector, body] of withoutFallbacksForPaneOnAnotherPage(css).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^:root \{[\s\S]*?^\}/m, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) for (const line of body.split(";")) {
    const [, name, value] = /^\s*([\w-]+)\s*:\s*([\s\S]+?)\s*$/.exec(line) ?? [];
    if (!name) continue;
    const length = /(?<![\w-])\d*\.?\d+(px|rem|pt)\b/, withoutLineHeight = value.replace(/\/\s*[\w.%()-]+/, "");
    if (/^font(-size)?$/.test(name) && length.test(withoutLineHeight)) found.push(`${selector.trim()}: ${length.exec(withoutLineHeight)[0]}`);
    if (/^border(-[a-z]+)*-radius$/.test(name) && length.test(value.replace(/calc\(var\(--r\d\)[^)]*\)/g, ""))) found.push(`${selector.trim()}: ${value}`);
    if ((/^border-(left|right|inline|inline-start|inline-end)(-width)?$/.test(name) && !/^[01](px)?\b/.test(value)) || (name === "box-shadow" && /inset -?[1-9][\d.]*px 0(px)? 0/.test(value))) found.push(`${selector.trim()}: a bar at its side`);
    for (const [color] of value.matchAll(/#[\da-f]{3,8}\b|\b(?:rgb|hsl|hwb|lab|lch|oklab|oklch|color)a?\([^)]*\)/gi)) found.push(`${selector.trim()}: ${color}`);
  }
  return found;
}

// Each line is a decision. A new value belongs in a variable at the top of studio.css, not here.
const DECIDED_EXCEPTIONS = Object.values({
  pageToReadHasLargerScaleThanEditorBars: ["#no-script: 18px", "#no-script strong: 26px", "#read: 18px", ".prose h1: 40px", ".prose h2: 26px", ".prose h3: 20px", ".prose pre: 14px", ".prose h1: 30px"],
  codeAtBrowserDefaultSizeAsD2MeasuresIt: ["#pic > svg: 16px"],
  onlyFieldOfItsDialog: ["#palette-input: 16px"],
  pills: [".switch: 999px", ".badge: 999px", ".count: 999px", ".kind: 999px"],
  linesTooThinForCornerOfScale: [".tick: 2px", "#grip::after: 2px", "#map-view: 2px"],
  dropOfNote: [".pin: 50% 50% 50% 4px", ".note .no: 50% 50% 50% 4px"],
  shadow: [".seg button[aria-pressed=true]: #0003"],
  unseenColorOfMaskWithAndWithoutPrefix: ["#glow: #000", "#glow: #000"],
  d2TextAsLargeAsMarkdownTextAndPageCode: [".d2e: 14px"],
}).flat();

test("text sizes, corners, and colors of the studio come from the variables, and nothing has a bar at its side", () => {
  assert.deepEqual([own("studio.css"), ...["d2-pane.mjs", "md-pane.mjs", "vim-adapter.mjs"].map(styleOfPane)].flatMap(valuesOutsideScalesAndSideBars).sort(), DECIDED_EXCEPTIONS.toSorted());
});

test("a bar at one side is found, a line between two panels is not", () => {
  assert.deepEqual(valuesOutsideScalesAndSideBars(".a { border-left: 3px solid var(--bad); } .b { box-shadow: 0 0 1px var(--hair), inset 2px 0 0 var(--k); } .c { border-inline-start-width: 4px; }"), [".a: a bar at its side", ".b: a bar at its side", ".c: a bar at its side"]);
  assert.deepEqual(valuesOutsideScalesAndSideBars(".a { border-left: 1px solid var(--hair); border-right: 0; box-shadow: inset 0 2px 0 var(--accent); }"), []);
});

test("a value outside the scales is found, in a shorthand and inside @media too", () => {
  assert.deepEqual(valuesOutsideScalesAndSideBars(":root {\n  --t0: 11px; --bg: #fff;\n}\n.a { font: 600 10px/1 var(--ui); } /* .b { color: #123; } */\n@media print { .c { border-radius: 5px; color: rgb(1 2 3); } }"), [".a: 10px", ".c: 5px", ".c: rgb(1 2 3)"]);
  assert.deepEqual(valuesOutsideScalesAndSideBars(".a { font: 600 var(--t0)/16px var(--ui); border-radius: calc(var(--r2) - 3px); background: color-mix(in oklab, var(--ink) 9%, transparent); }"), []);
  assert.deepEqual(valuesOutsideScalesAndSideBars(".a { font: var(--t2, 13px)/20px var(--mono, Menlo); color: var(--panel, var(--bg, #fff)); }"), []);
});
