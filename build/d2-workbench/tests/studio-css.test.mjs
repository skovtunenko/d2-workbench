// The rules at the top of studio.css hold in the studio and in its text panes: text sizes, corners, and colors come from the variables, and no box has a bar of color at one side.
// Run from the repository root:
//   node --test build/**/d2-workbench/tests/studio-css.test.mjs
import assert from "node:assert/strict";
import {test} from "node:test";
import {own} from "./chrome-page.mjs";

/** The style that a text pane carries in its own module. */
const styleIn = (file) => /^const (?:CSS_TEXT|STYLE) = `([\s\S]*?)`;/m.exec(own(file))[1];
/** The values outside the scales, as `selector: value`, and the bars at a side. The value that a variable falls back to is free: a pane can stand on another page. */
function strays(css) {
  const found = [];
  for (let was; was !== css;) { was = css; css = css.replace(/var\((--[\w-]+)\s*,[^()]*\)/g, "var($1)"); }
  for (const [, selector, body] of css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^:root \{[\s\S]*?^\}/m, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) for (const line of body.split(";")) {
    const [, name, value] = /^\s*([\w-]+)\s*:\s*([\s\S]+?)\s*$/.exec(line) ?? [];
    if (!name) continue;
    const length = /(?<![\w-])\d*\.?\d+(px|rem|pt)\b/, size = value.replace(/\/\s*[\w.%()-]+/, ""); // a font shorthand: the line height is free
    if (/^font(-size)?$/.test(name) && length.test(size)) found.push(`${selector.trim()}: ${length.exec(size)[0]}`);
    if (/^border(-[a-z]+)*-radius$/.test(name) && length.test(value.replace(/calc\(var\(--r\d\)[^)]*\)/g, ""))) found.push(`${selector.trim()}: ${value}`);
    if ((/^border-(left|right|inline|inline-start|inline-end)(-width)?$/.test(name) && !/^[01](px)?\b/.test(value)) || (name === "box-shadow" && /inset -?[1-9][\d.]*px 0(px)? 0/.test(value))) found.push(`${selector.trim()}: a bar at its side`);
    for (const [color] of value.matchAll(/#[\da-f]{3,8}\b|\b(?:rgb|hsl|hwb|lab|lch|oklab|oklch|color)a?\([^)]*\)/gi)) found.push(`${selector.trim()}: ${color}`);
  }
  return found;
}

// Each line is a decision. A new value belongs in a variable at the top of studio.css, not here.
const ALLOWED = [
  // the page to read has a larger scale than the bars of the editor
  "#no-script: 18px", "#no-script strong: 26px", "#read: 18px", ".prose h1: 40px", ".prose h2: 26px", ".prose h3: 20px", ".prose pre: 14px", ".prose h1: 30px",
  "#pic > svg: 16px", // D2 measures code at the browser's default size
  "#palette-input: 16px", // the one field of its dialog
  ".switch: 999px", ".badge: 999px", ".count: 999px", ".kind: 999px", // pills
  ".tick: 2px", "#grip::after: 2px", "#map-view: 2px", // lines too thin for a corner of the scale
  ".pin: 50% 50% 50% 4px", ".note .no: 50% 50% 50% 4px", // the drop of a note
  ".seg button[aria-pressed=true]: #0003", // a shadow
  "#glow: #000", "#glow: #000", // a mask, with and without its prefix: its color is not seen
  ".d2e: 14px", // the D2 text has the size of the Markdown text and of code on the page
];

test("text sizes, corners, and colors of the studio come from the variables, and nothing has a bar at its side", () => {
  assert.deepEqual([own("studio.css"), ...["d2-pane.mjs", "md-pane.mjs", "vim-adapter.mjs"].map(styleIn)].flatMap(strays).sort(), ALLOWED.toSorted());
});

test("a bar at one side is found, a line between two panels is not", () => {
  assert.deepEqual(strays(".a { border-left: 3px solid var(--bad); } .b { box-shadow: 0 0 1px var(--hair), inset 2px 0 0 var(--k); } .c { border-inline-start-width: 4px; }"), [".a: a bar at its side", ".b: a bar at its side", ".c: a bar at its side"]);
  assert.deepEqual(strays(".a { border-left: 1px solid var(--hair); border-right: 0; box-shadow: inset 0 2px 0 var(--accent); }"), []);
});

test("a value outside the scales is found, in a shorthand and inside @media too", () => {
  assert.deepEqual(strays(":root {\n  --t0: 11px; --bg: #fff;\n}\n.a { font: 600 10px/1 var(--ui); } /* .b { color: #123; } */\n@media print { .c { border-radius: 5px; color: rgb(1 2 3); } }"), [".a: 10px", ".c: 5px", ".c: rgb(1 2 3)"]);
  assert.deepEqual(strays(".a { font: 600 var(--t0)/16px var(--ui); border-radius: calc(var(--r2) - 3px); background: color-mix(in oklab, var(--ink) 9%, transparent); }"), []);
  assert.deepEqual(strays(".a { font: var(--t2, 13px)/20px var(--mono, Menlo); color: var(--panel, var(--bg, #fff)); }"), []);
});
