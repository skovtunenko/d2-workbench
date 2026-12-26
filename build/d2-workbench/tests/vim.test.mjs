// The Vim mode on a plain text field and on the text field of OverType, in headless Chrome with real keys (the DevTools protocol over a pipe).
// Run from the repository root, outside a sandbox that stops Chrome:
//   node --test build/**/d2-workbench/tests/vim.test.mjs
import assert from "node:assert/strict";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {after, before, test} from "node:test";
import {pathToFileURL} from "node:url";
import {open, own, skip} from "./chrome-page.mjs";

const PARTS = {vim: "vendor/codemirror-vim-core/vim.js", adapter: "vim-adapter.mjs", overtype: "vendor/overtype/overtype.min.js", pane: "md-pane.mjs"};
// the page loads each module as the studio does: a text in the page, then import() of a blob
const PAGE = `<!DOCTYPE html><meta charset="utf-8"><style>:root { --bg: #fff; --ink: #0a0f25; --soft: #676c7e; --line: #cfd2dd; --accent: #0d32b2; --string: #0a6b45; --mono: Menlo, monospace; }
* { box-sizing: border-box; } body { margin: 20px; display: grid; grid-template-columns: 460px 460px; gap: 20px; } #a { width: 460px; height: 200px; padding: 12px 16px; font: 13px/20px var(--mono); } #box { height: 200px; border: 1px solid var(--line); }</style>
<textarea id="a"></textarea><div id="box"></div>
${Object.entries(PARTS).map(([id, file]) => `<script type="text/plain" id="${id}">${own(file)}</script>`).join("\n")}
<script type="module">
const load = (id) => import(URL.createObjectURL(new Blob([document.getElementById(id).textContent], {type: "text/javascript"})));
const [{initVim}, {vimAdapter}, , {mdPane}] = await Promise.all(["vim", "adapter", "overtype", "pane"].map(load));
const T = globalThis.T = {log: [], modes: [], host: [], attach: vimAdapter(initVim), a: document.getElementById("a"), errors: []};
addEventListener("error", (event) => T.errors.push(event.message));
T.pane = mdPane(document.getElementById("box"), "", {OverType: globalThis.OverType});
T.b = T.pane.textarea;
const commands = Object.fromEntries(["w", "q", "wq"].map((name) => [name, (force) => T.log.push(name + (force ? "!" : ""))]));
T.on = (more = {}) => { T.va?.detach(); T.vb?.detach(); T.va = T.attach(T.a, {language: "d2", onMode: (name) => T.modes.push(name), commands, ...more}); T.vb = T.attach(T.b, {language: "markdown", commands}); };
document.addEventListener("keydown", (event) => T.host.push(event.key)); // what reaches the host
T.root = (area) => area.nextElementSibling.shadowRoot;
T.on();
T.ready = true;
</script>`;

let page, folder;
before(async () => {
  if (skip) return;
  folder = mkdtempSync(join(tmpdir(), "d2-vim-test-"));
  writeFileSync(join(folder, "page.html"), PAGE);
  page = await open(pathToFileURL(join(folder, "page.html")).href, folder, "globalThis.T?.ready");
  assert.equal(await page.run("T.ready"), true, "the page loaded its modules");
});
after(async () => { await page?.close(); if (folder) rmSync(folder, {recursive: true, force: true, maxRetries: 5}); });

const start = (area, text, at = 0) => page.run(`T.log.length = T.host.length = T.modes.length = 0; T.${area}.focus(); T.${area}.value = ${JSON.stringify(text)}; T.${area}.dispatchEvent(new Event("input", {bubbles: true})); T.${area}.setSelectionRange(${at}, ${at}); new Promise((done) => setTimeout(done, 20))`);
const TEXT = "alpha beta gamma\n  two (b c) end\n\nlast line";
/** Each case: [name, text at the start, keys, text after them, cursor after them (when it matters), offset at the start]. */
async function cases(t, area, list) {
  for (const [name, text, keys, want, cursor, at = 0] of list) await t.test(`${area === "a" ? "plain" : "OverType"}: ${name}`, async () => {
    await page.keys("<Esc><Esc>");
    await start(area, text, at);
    await page.keys(keys);
    const [value, place, painted] = await page.run(`[T.${area}.value, T.${area}.selectionStart, T.b.nextElementSibling && document.querySelector(".overtype-preview").textContent]`);
    assert.equal(value, want);
    if (cursor !== undefined) assert.equal(place, cursor, "the cursor");
    if (area === "b") for (const word of want.match(/\w+/g) ?? []) assert.ok(painted.includes(word), `OverType shows ${word}`);
  });
}

const BOTH = [
  ["w b e", TEXT, "wwbe", TEXT, 9], ["j and k keep the column", TEXT, "4ljk", TEXT, 4], ["$ and 0", TEXT, "$0", TEXT, 0], ["^ goes to the first word", TEXT, "j^", TEXT, 19],
  ["G and gg", TEXT, "Ggg", TEXT, 0], ["G goes to the last line", TEXT, "G", TEXT, 34], ["f and ;", TEXT, "fa;", TEXT, 9], ["% on a bracket", TEXT, "jf(%", TEXT, 27], ["} goes to the empty line", TEXT, "}", TEXT, 33],
  ["x", "abc", "x", "bc", 0], ["dd", "one\ntwo\nthree", "dd", "two\nthree", 0], ["dd on the last line", "one\ntwo", "jdd", "one", 0], ["3dd", "1\n2\n3\n4", "3dd", "4"],
  ["dw and .", "one two three", "dw.", "three"], ["cw with typing", "one two", "cwsix<Esc>", "six two", 2], ["ci(", "f(a, b)", "ci(x<Esc>", "f(x)", 2, 3], ["yyp", "one\ntwo", "yyp", "one\none\ntwo", 4], ["o", "one\ntwo", "onew<Esc>", "one\nnew\ntwo"],
  ["O takes the indentation of its line", "a\n  one", "jOnew<Esc>", "a\n  new\n  one"], ["A and I", "b", "Ac<Esc>Ia<Esc>", "abc"], ["J", "one\ntwo", "J", "one two"], ["~", "abc", "~", "Abc"], [">> and <<", "one", ">>.<<", "  one"],
  ["r", "abc", "rX", "Xbc"], ["R with Backspace", "abcd", "RXY<BS><Esc>", "Xbcd"], ["a Visual Block", "abc\ndef", "<C-v>jIX<Esc>", "Xabc\nXdef"], ["V and d", "1\n2\n3", "Vjd", "3"],
  ["u takes back a whole Insert run", "one", "Atwo three<Esc>u", "one"], ["Ctrl+r puts it back", "one", "Atwo<Esc>u<C-r>", "onetwo"], ["u, u, Ctrl+r", "one two three", "dwdwuu<C-r>", "two three", 0],
  ["Enter in Visual mode moves down", "one\ntwo\nthree", "v<CR>", "one\ntwo\nthree"], ["Enter in Visual mode, then d", "one\ntwo\nthree", "V<CR>d", "three"], ["Backspace and Delete in Normal mode", "abc", "ll<BS><Del>", "ac"],
  ["/ and n", "ab cd ab cd ab", "/ab<CR>n", "ab cd ab cd ab", 12], ["? goes back", "ab cd ab", "$?cd<CR>", "ab cd ab", 3], [":s with a range", "a1\na2\na3", ":1,2s/a/b/<CR>", "b1\nb2\na3"], [":%s", "a a\na", ":%s/a/b/g<CR>", "b b\nb"], [":%s is one undo step", "a a\na", ":%s/a/b/g<CR>u", "a a\na"], [":g", "a1\nb\na2", ":g/a/d<CR>", "b"],
  ["a macro", "1\n2\n3", "qqAx<Esc>jq2@q", "1x\n2x\n3x"], ["a mark", "one\ntwo\nthree\nfour", "jmajd'a", "one\nfour"], ["a character beyond the BMP", "😀a", "x", "a"], ["a tab and U+00A0 stay", "a\u00a0\tb\nc", "jx", "a\u00a0\tb\n"],
];
test("Vim's keys on a plain text field and on OverType's", {skip}, async (t) => {
  await cases(t, "a", [...BOTH, ["o after an open bracket goes one level in", "a: {\n}", "ox<Esc>", "a: {\n  x\n}"], ["gc in D2", "a\n  b\n\nc", "Vjgc", "# a\n  # b\n\nc"], ["gc takes it off", "# a\n  # b", "Vjgc", "a\n  b"], ["gcc and u", "a -> b", "gccu", "a -> b"]]);
  await cases(t, "b", [...BOTH, ["gc in Markdown", "- a\n  - b", "Vjgc", "<!-- - a -->\n  <!-- - b -->"], ["gc takes it off", "<!-- a -->", "gcc", "a"], ["gc on a half with a comment", "<!-- a -->\nb", "Vjgc", "<!-- a -->\n<!-- b -->"]]);
});

test("two editors share the registers, and each has its own undo and its own mode", {skip}, async () => {
  await page.keys("<Esc><Esc>");
  await start("b", "x");
  await start("a", "one\ntwo");
  await page.keys("yydd");
  await page.run("T.b.focus()");
  await page.keys("p");
  assert.equal(await page.run("T.b.value"), "x\none");
  await page.run("T.a.focus()");
  await page.keys("u");
  assert.deepEqual(await page.run("[T.a.value, T.b.value]"), ["one\ntwo", "x\none"], "u in one editor leaves the other");
  await page.keys("i");
  assert.deepEqual(await page.run("[T.va.mode(), T.vb.mode()]"), ["INSERT", "NORMAL"]);
  await page.keys("<Esc>");
});

test("the host's undo and redo take the place of the own ones", {skip}, async () => {
  await page.run("T.on({undo: () => { T.log.push('undo'); T.a.value = 'one\\nTWO'; T.a.dispatchEvent(new Event('input', {bubbles: true})); }, redo: () => T.log.push('redo')})");
  await start("a", "one\ntwo");
  await page.keys("xu<C-r>");
  assert.deepEqual(await page.run("[T.log, T.a.value, T.a.selectionStart]"), [["undo", "redo"], "one\nTWO", 0]);
  await page.run("T.on()");
});

test(": commands reach the host, and Esc and the : line stay inside", {skip}, async () => {
  await start("a", "one");
  await page.keys(":w<CR>:q<CR>:q!<CR>:wq<CR>:write<CR>");
  assert.deepEqual(await page.run("T.log"), ["w", "q", "q!", "wq", "w"]);
  assert.deepEqual(await page.run("T.host"), [], "no key of the : line and no : reaches the host");
  await page.keys("i<Esc><Esc>/x<Esc>v<Esc>dd");
  assert.deepEqual(await page.run("[T.host, T.a.value, document.activeElement === T.a]"), [[], "", true]);
  await page.keys(":nothing<CR>");
  assert.match(await page.run("T.root(T.a).getElementById('line').textContent"), /Not an editor command/);
  assert.deepEqual(await page.run("T.errors"), []);
});

test("the keys of Insert mode, ⌘ and unknown keys are the host's; Normal mode types nothing", {skip}, async () => {
  await start("b", "- a");
  await page.keys("A<CR><Tab>");
  assert.deepEqual(await page.run("[T.host, T.b.value]"), [["Enter", "Tab"], "- a\n"], "Enter types a line break, and OverType adds no list mark");
  await page.run("T.b.focus()");
  await page.keys("<Esc>");
  await start("a", "abc");
  await page.send("Input.dispatchKeyEvent", {type: "keyDown", key: "∂", text: "∂", modifiers: 1});
  await page.keys("Zz<Esc>");
  assert.equal(await page.run("T.a.value"), "abc");
  // a key that the host took first stays the host's
  await page.run("addEventListener('keydown', (event) => { if (event.key === 'Escape' && !T.first) { event.preventDefault(); T.first = true; } }, true)");
  await page.keys("i<Esc>");
  assert.equal(await page.run("T.va.mode()"), "INSERT");
  await page.keys("<Esc>");
});

test("onMode names each mode once", {skip}, async () => {
  await start("a", "abc\nabc");
  await page.keys("iX<Esc>v<Esc>V<Esc><C-v><Esc>R<Esc>:<Esc>");
  assert.deepEqual(await page.run("T.modes"), ["INSERT", "NORMAL", "VISUAL", "NORMAL", "VISUAL LINE", "NORMAL", "VISUAL BLOCK", "NORMAL", "REPLACE", "NORMAL", "COMMAND", "NORMAL"]);
});

test("a change of the host or of the mouse is one that u and Visual mode know", {skip}, async () => {
  await start("a", "one two");
  await page.run("T.a.setSelectionRange(0, 3); T.a.focus(); document.execCommand('insertText', false, 'six')");
  await page.keys("x");
  await page.keys("uu");
  assert.equal(await page.run("T.a.value"), "one two");
  await page.run("T.a.setSelectionRange(4, 7); new Promise((done) => setTimeout(done, 20))");
  assert.equal(await page.run("T.va.mode()"), "VISUAL");
  await page.keys("d");
  assert.equal(await page.run("T.a.value"), "one ");
});

// where the cursor of the layer stands, against a mirror that the test makes from the text field's own metrics
const LONG = `${"word ".repeat(60)}\n${"x".repeat(90)}\n\tb\n\nend`;
test("the drawn cursor stands on its character, on wrapped lines and after a scroll", {skip}, async () => {
  for (const area of ["a", "b"]) {
    await start(area, LONG);
    for (const [keys, offset] of [["", 0], ["30w", 150], ["j0", 301], ["$", 390], ["j$", 393], ["j", 395], ["G$", 398]]) {
      await page.keys(keys);
      const [at, cursor, inside] = await page.run(`(() => {
        const area = T.${area}, cursor = T.root(area).getElementById("cursor").getBoundingClientRect(), box = area.getBoundingClientRect(), css = getComputedStyle(area), copy = document.createElement("div"), here = area.selectionStart;
        copy.style.cssText = "position:absolute;visibility:hidden;white-space:pre-wrap;overflow-wrap:break-word;font-family:" + css.fontFamily + ";font-size:" + css.fontSize + ";line-height:" + css.lineHeight + ";tab-size:" + css.tabSize + ";padding:" + css.padding + ";width:" + area.clientWidth + "px";
        const mark = document.createElement("span"); mark.textContent = area.value[here] === "\\n" || here === area.value.length ? "" : area.value[here];
        copy.append(area.value.slice(0, here), mark, area.value.slice(here + 1)); document.body.append(copy);
        const from = copy.getBoundingClientRect(), to = mark.getBoundingClientRect(), high = parseFloat(css.lineHeight);
        const want = [to.left - from.left + area.clientLeft + box.left - area.scrollLeft, to.top + to.height / 2 - from.top + area.clientTop + box.top - area.scrollTop]; copy.remove();
        return [here, [cursor.left - want[0], cursor.top + high / 2 - want[1]], cursor.top >= box.top - 1 && cursor.bottom <= box.bottom + 1]; })()`);
      assert.equal(at, offset);
      assert.ok(Math.abs(cursor[0]) < 1 && Math.abs(cursor[1]) < 1, `${area} after ${keys}: ${cursor} px away`);
      assert.ok(inside, `${area} after ${keys}: the cursor is in view`);
    }
  }
});

test("zt puts a line under wrapped lines at the top, gj goes to the next line of the screen, and H finds it", {skip}, async () => {
  await start("a", `${LONG}\n${"line\n".repeat(40)}`);
  await page.keys("jzt");
  const top = await page.run("T.root(T.a).getElementById('cursor').getBoundingClientRect().top - T.a.getBoundingClientRect().top - T.a.clientTop");
  assert.ok(Math.abs(top) < 1, `the line stands ${top} px under the edge`);
  await page.keys("gg3wgj");
  const [at, row] = await page.run("[T.a.selectionStart, T.a.value.slice(0, T.a.selectionStart).split('\\n').length]");
  assert.ok(at > 15 && row === 1, `gj stays in the same line of the text: ${at}`);
  await page.keys("jztH");
  assert.equal(await page.run("T.a.value.slice(0, T.a.selectionStart).split('\\n').length"), 2);
});

test("a detached editor is a plain text field again, and a second attach works", {skip}, async () => {
  await start("a", "abc");
  await page.keys("v");
  await page.run("T.va.detach(); T.va.detach()");
  assert.deepEqual(await page.run("[T.va.mode(), T.a.nextElementSibling.id, T.a.style.caretColor]"), ["", "box", ""]);
  await page.keys("x<CR>");
  assert.equal(await page.run("T.a.value"), "x\nabc");
  await page.run("T.on()");
  await page.keys("dd");
  assert.equal(await page.run("T.a.value"), "x");
});

test("Vim goes off while its : line is open: the text gets the focus", {skip}, async () => {
  await start("a", "abc");
  await page.keys(":s");
  await page.run("T.va.detach()");
  assert.equal(await page.run("document.activeElement === T.a"), true);
  await page.run("T.on()");
});

test("a selection that the host made while the focus was away is a cursor when it comes back", {skip}, async () => {
  // as the studio does when a block is clicked: the selection, then the focus goes at once
  const away = "T.a.focus(); T.a.setSelectionRange(8, 13); T.a.blur(); new Promise((done) => setTimeout(done, 30))", back = "T.a.focus(); new Promise((done) => setTimeout(done, 30))";
  for (const [before, keys, want] of [["", "x", "one two\nhree four"], ["i", "z<Esc>", "one two\nzthree four"], ["v", "x", "one two\nhree four"]]) {
    await start("a", "one two\nthree four");
    await page.keys(before);
    await page.run(away);
    await page.run(back);
    assert.equal(await page.run("T.va.mode()"), before === "i" ? "INSERT" : "NORMAL");
    await page.keys(keys);
    assert.equal(await page.run("T.a.value"), want, `after ${before || "Normal mode"}`);
  }
  // a selection of Vim itself stays
  await start("a", "one two");
  await page.keys("ve");
  await page.run("T.a.blur(); new Promise((done) => setTimeout(done, 30))");
  await page.run(back);
  await page.keys("d");
  assert.equal(await page.run("T.a.value"), " two");
});

// Repeat the whole operation from the same state so one runner pause cannot fail the budget.
async function measure(label, budget, sample) {
  const times = [];
  for (let i = 0; i < 3; i++) times.push(await sample());
  const median = times.sort((a, b) => a - b)[1];
  const report = label + ": " + times.map(ms => ms.toFixed(1)).join(", ") + " ms (limit " + budget + " ms)";
  assert.ok(median < budget, report);
  console.log(report);
}

test("one command is one change of the text field, however many places it changes", {skip}, async () => {
  const text = Array.from({length: 1000}, (_, n) => `a${n}: label`).join("\n");
  await page.run("T.count = 0; T.a.addEventListener('input', () => T.count++)");
  for (const [keys, want] of [[":%s/label/😀/<CR>", text.replaceAll("label", "😀")], [":%s/a/b/<CR>", text.replace(/^a/gm, "b")], [":g/5/d<CR>", text.split("\n").filter((line) => !line.includes("5")).join("\n")], ["VGgc", text.replace(/^/gm, "# ")], ["VG>", text.replace(/^/gm, "  ")]]) {
    // Chrome's native undoable edit dominates this timing. Actions reached 1.69 s for 1,000 lines.
    await measure(keys, process.env.GITHUB_ACTIONS === "true" ? 2250 : 1500, async () => {
      await start("a", text);
      await page.run("T.count = 0");
      const from = performance.now();
      await page.keys(keys);
      const took = performance.now() - from;
      assert.deepEqual(await page.run("[T.count, T.a.value]"), [1, want], keys);
      await page.keys("<Esc>u");
      assert.equal(await page.run("T.a.value"), text, `u after ${keys}`);
      return took;
    });
  }
  // a host with its own history, as the D2 text
  await page.run("T.on({undo() {}, redo() {}})");
  await measure("host substitution", 300, async () => {
    await start("a", text);
    await page.keys(":%s/label/x/");
    await page.run("T.count = 0");
    const took = await page.run("(() => { const from = performance.now(); T.root(T.a).querySelector('input').dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true})); return performance.now() - from; })()");
    assert.deepEqual(await page.run("[T.count, T.a.value]"), [1, text.replaceAll("label", "x")]);
    return took;
  });
  await page.run("T.on()");
  // a half of a character that both texts share does not go in alone
  await start("a", "😀 b");
  await page.keys(":s/😀/😁/<CR>");
  assert.equal(await page.run("T.a.value"), "😁 b");
  // the browser's own Undo still takes back a command
  await start("a", "one\ntwo");
  await page.keys("dd");
  await page.send("Input.dispatchKeyEvent", {type: "rawKeyDown", key: "z", modifiers: 4, commands: ["undo"]});
  assert.equal(await page.run("T.a.value"), "one\ntwo");
});

test("Ctrl+[ and Ctrl+C leave Insert mode, also on a layout without Latin letters", {skip}, async () => {
  await start("a", "abc");
  await page.keys("ix<C-[>");
  assert.deepEqual(await page.run("[T.va.mode(), T.a.value]"), ["NORMAL", "xabc"]);
  await page.keys("iy<C-c>");
  assert.deepEqual(await page.run("[T.va.mode(), T.a.value]"), ["NORMAL", "yxabc"]);
  await page.keys("i");
  await page.send("Input.dispatchKeyEvent", {type: "rawKeyDown", key: "х", code: "BracketLeft", modifiers: 2});
  assert.equal(await page.run("T.va.mode()"), "NORMAL");
  await page.keys("i<C-s>");
  assert.equal(await page.run("T.va.mode()"), "INSERT", "another Ctrl key is the host's");
  await page.keys("<Esc>");
});

test("a text that the host adds during Insert mode is not what . repeats", {skip}, async () => {
  for (const keys of ["b<Esc>", "<Esc>"]) {
    await start("a", "one\ntwo");
    await page.keys("Aa");
    await page.run("T.a.setRangeText('\\nnew block', T.a.value.length, T.a.value.length); new Promise((done) => setTimeout(done, 20))");
    await page.keys(keys);
    const typed = keys === "<Esc>" ? "a" : "ab";
    assert.equal(await page.run("T.a.value"), `one${typed}\ntwo\nnew block`);
    await page.keys("j.");
    assert.match(await page.run("T.a.value"), /^onea?b?\ntwo(a|b|ab)\nnew block$/);
  }
  await page.keys("u");
  assert.equal(await page.run("T.a.value"), "onea\ntwo\nnew block");
});

test("a line break that the host types with its indentation before a line break is what . repeats, as typed", {skip}, async () => {
  await page.keys("<Esc><Esc>");
  await start("a", "a: {\n}\nb: {\n}\n");
  await page.keys("A");
  // as the D2 text does on Enter after `{`: the typed text starts as the text after it does
  await page.run("document.execCommand('insertText', false, '\\n  ')");
  await page.keys("x<Esc>jj.");
  assert.equal(await page.run("T.a.value"), "a: {\n  x\n}\nb: {\n  x\n}\n");
});

test("median key time at 2,000 lines", {skip}, async () => {
  // A failed :%s test can leave 501 search highlights to redraw on every key.
  await page.run("T.on()");
  const text = "a -> b: some label here\n".repeat(2000);
  for (const key of ["k", "x", "u", "w"]) {
    await measure(key, 60, async () => {
      await start("a", text);
      await page.keys("Gj10k");
      assert.equal(await page.run("T.root(T.a).querySelectorAll('.match').length"), 0);
      if (key === "u") await page.keys("xxxxxxxxxx");
      return page.run(`(() => {
        const from = performance.now();
        for (let i = 0; i < 10; i++) T.a.dispatchEvent(new KeyboardEvent("keydown", {key: ${JSON.stringify(key)}, bubbles: true, cancelable: true}));
        return (performance.now() - from) / 10;
      })()`);
    });
  }
});
