// Vim mode for a plain <textarea>, with the engine of @replit/codemirror-vim-core. vim.js drives an editor of CodeMirror 5; this module gives it
// a small stand-in of that editor over the text field. Only what vim.js needs for the agreed keys is here. The text field stays the text:
// each command of vim.js is one change of it, with one bubbling `input` event, so the host paints as it does for typing.
// Insert mode is the text field's own typing; vim.js reads that typing from the change events, so `.` and macros repeat it.
// The SkillFlow skill has an independent copy of this module, assets/editor/vim-adapter.mjs, by the owner's decision: after a fix here, look whether the other copy needs it.
//
//   const attach = vimAdapter(initVim);   // once for each page: the editors then share registers, macros, and the last search
//   const vim = attach(textarea, {language: "d2", undo, redo, onMode, commands: {w: () => {}, q: (force) => {}}});
//   vim.mode(); vim.detach();
//
// shortcut: the browser's own ⌘Z has one history for the whole page and can undo in the other editor; intercept ⌘Z in the host when that matters

const NAMES = {normal: "NORMAL", insert: "INSERT", replace: "REPLACE", visual: "VISUAL", "visual-line": "VISUAL LINE", "visual-block": "VISUAL BLOCK", "command-line": "COMMAND"};
// the full names of the : commands that have a short one, so that :write works as :w does
const FULL = {w: "write", q: "quit", x: "xit"};
const UNIT = "  "; // one level of indentation, in D2 and in Markdown
// a comment for each language: what opens it, what closes it, and how a commented line looks after its indentation
const COMMENTS = {d2: ["# ", "", /^# ?(.*)$/], markdown: ["<!-- ", " -->", /^<!-- ?(.*?) ?-->\s*$/]};
/** The line break that `o` and Enter give after `line`: its indentation, and in D2 one level more after an open bracket. */
const newLine = (line, language) => "\n" + /^[\t ]*/.exec(line)[0] + (language === "d2" && /[{[]\s*$/.test(line) ? UNIT : "");
// what decides the place of a character: the measuring copy of the text takes these from the text field
const METRICS = ["direction", "font-family", "font-feature-settings", "font-kerning", "font-optical-sizing", "font-size", "font-stretch", "font-style", "font-variant-caps", "font-variant-ligatures", "font-variant-numeric", "font-variation-settings", "font-weight",
  "letter-spacing", "line-break", "line-height", "overflow-wrap", "padding-bottom", "padding-left", "padding-right", "padding-top", "tab-size", "text-align", "text-indent", "text-rendering", "text-transform", "white-space", "word-break", "word-spacing", "-webkit-font-smoothing"];
const STYLE = `:host { all: initial; }
#sheet { position: absolute; left: 0; top: 0; box-sizing: border-box; color: transparent; }
#text { visibility: hidden; } #text > div { min-height: 1lh; }
#cursor, #marks > * { position: absolute; }
#cursor { overflow: hidden; min-width: 1ch; white-space: pre; background: var(--accent, #0d32b2); color: var(--bg, #fff); }
#cursor.away { background: none; color: transparent; outline: 1px solid var(--accent, #0d32b2); outline-offset: -1px; }
#cursor.under { background: linear-gradient(var(--accent, #0d32b2), var(--accent, #0d32b2)) bottom / 100% 3px no-repeat; color: transparent; }
.match { background: color-mix(in srgb, var(--accent, #0d32b2) 26%, transparent); } .sel { background: color-mix(in srgb, var(--accent, #0d32b2) 34%, transparent); } .caret { width: 1.5px; background: var(--accent, #0d32b2); }
#line { position: absolute; inset: auto 0 0; box-sizing: border-box; max-height: 100%; padding: 5px 12px; overflow: auto; font: var(--t2, 13px)/20px var(--mono, ui-monospace, Menlo, monospace); white-space: pre; text-overflow: ellipsis;
  pointer-events: auto; color: var(--ink, #0a0f25); background: var(--panel, var(--bg, #fff)); border-top: 1px solid var(--line, #cfd2dd); }
#line[hidden], #cursor[hidden] { display: none; } #line * { font: inherit !important; } #line :not(input) { color: inherit !important; } #line input { all: unset; flex: 1; min-width: 0; caret-color: var(--accent, #0d32b2); }
@media (forced-colors: active) { #cursor { forced-color-adjust: none; background: Highlight; color: HighlightText; } }`;

class Pos { constructor(line, ch, sticky) { Object.assign(this, {line, ch, sticky}); } }
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
// events of an element, or of the stand-in editor (its _handlers)
const on = (target, type, f) => { if (target.addEventListener) target.addEventListener(type, f); else (target._handlers[type] ??= []).push(f); };
const off = (target, type, f) => { if (target.removeEventListener) target.removeEventListener(type, f); else target._handlers[type] = (target._handlers[type] ?? []).filter((g) => g !== f); };
const signal = (target, type, ...args) => { for (const f of [...(target._handlers?.[type] ?? [])]) f(...args); };
// the place where `before` and `after` start to differ, and the length of their common end
const differ = (before, after) => {
  let start = 0, end = 0;
  const most = Math.min(before.length, after.length);
  while (start < most && before[start] === after[start]) start++;
  while (end < most - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
  return {start, end};
};

/** CodeMirror's reader of one line of text, which vim.js uses to parse : commands and search queries. */
class StringStream {
  constructor(string) { this.string = string; this.pos = this.start = 0; }
  sol() { return this.pos === 0; }
  eol() { return this.pos >= this.string.length; }
  peek() { return this.string.charAt(this.pos) || undefined; }
  next() { if (this.pos < this.string.length) return this.string.charAt(this.pos++); }
  eat(match) {
    const char = this.string.charAt(this.pos);
    if (char && (typeof match === "string" ? char === match : match.test ? match.test(char) : match(char))) { this.pos++; return char; }
  }
  eatWhile(match) { const start = this.pos; while (this.eat(match)); return this.pos > start; }
  eatSpace() { return this.eatWhile(/\s/); }
  skipToEnd() { this.pos = this.string.length; }
  backUp(n) { this.pos -= n; }
  current() { return this.string.slice(this.start, this.pos); }
  match(pattern, consume = true, caseInsensitive = false) {
    if (typeof pattern === "string") {
      const cased = (text) => (caseInsensitive ? text.toLowerCase() : text);
      if (cased(this.string.substr(this.pos, pattern.length)) !== cased(pattern)) return null;
      if (consume) this.pos += pattern.length;
      return true;
    }
    const found = this.string.slice(this.pos).match(pattern);
    if (!found || found.index > 0) return null;
    if (consume) this.pos += found[0].length;
    return found;
  }
}

/** Takes `initVim` of vim.js and gives `attach`. One call for each page: vim.js keeps its registers in what initVim returns. */
export function vimAdapter(initVim) {
  const CM = {
    Pos, StringStream, on, off, signal, isMac: /Mac/.test(navigator.platform),
    isWordChar: (char) => /[\w\p{Alphabetic}\p{Number}_]/u.test(char),
    e_stop: (event) => { event?.stopPropagation?.(); event?.preventDefault?.(); },
    e_preventDefault: (event) => event.preventDefault(), addClass() {}, rmClass() {},
    // each works on the editor whose key runs; `save` is :w of an editor whose host gave no `w`
    commands: {undo: (cm) => cm.history(true), redo: (cm) => cm.history(false), newlineAndIndent: (cm) => cm.newline(), save: (cm) => cm.run("w")},
    // the keys that vim.js replays for `.` after Backspace or Delete in Insert mode
    lookupKey(key, map, handle) { if (key === "Backspace" || key === "Delete") handle((cm) => cm.erase(key === "Delete")); },
  };
  const vimApi = initVim(CM), known = new Set();
  vimApi.map("<CR>", "j^", "visual"); // as Vim: Enter in Visual mode moves down, it does not replace the selection
  return (area, options) => attach(vimApi, known, area, options);
}

function attach(vimApi, known, area, {language = "d2", undo, redo, onMode, commands = {}} = {}) {
  // a : command belongs to the page, so each one asks the editor that it runs in for its own function
  for (const name of Object.keys(commands)) if (!known.has(name)) { known.add(name); vimApi.defineEx(FULL[name] ?? name, name, (cm, {argString = ""}) => cm.run(name, argString)); }

  // ---------- the text and its selection. During an operation of vim.js they are a draft: :%s with 1,000 matches is one change of the text field, not 1,000 ----------
  let draft = null;
  const doc = {
    get value() { return (draft ?? area).value; }, get selectionStart() { return (draft ?? area).selectionStart; }, get selectionEnd() { return (draft ?? area).selectionEnd; }, get selectionDirection() { return (draft ?? area).selectionDirection; },
    setSelectionRange(start, end, way = "none") {
      if (!draft) return area.setSelectionRange(start, end, way);
      const most = draft.value.length;
      Object.assign(draft, {selectionStart: Math.min(start, end, most), selectionEnd: Math.min(end, most), selectionDirection: way});
    },
  };

  // ---------- the text, its lines, and the offset where each line starts; made again only when the text is another one ----------
  let cache = {value: null};
  const text = () => {
    const {value} = doc;
    if (value !== cache.value) { const rows = value.split("\n"), starts = [0]; for (const row of rows) starts.push(starts.at(-1) + row.length + 1); cache = {value, rows, starts}; }
    return cache;
  };
  const lines = () => text().rows;
  const rowOf = (at) => { const {rows, starts} = text(); let low = 0, high = rows.length - 1; while (low < high) { const mid = (low + high + 1) >> 1; if (starts[mid] <= at) low = mid; else high = mid - 1; } return low; };
  // the UTF-16 length of the character after `at` and of the one before it: 2 for a character beyond the BMP, as 😀
  const sizeAfter = (at) => (doc.value.codePointAt(at) > 0xffff ? 2 : 1);
  const sizeBefore = (at) => (at > 1 && doc.value.codePointAt(at - 2) > 0xffff ? 2 : 1);
  const posFromIndex = (offset) => { const at = clamp(offset, 0, doc.value.length), row = rowOf(at); return new Pos(row, at - text().starts[row]); };
  // a line before the first is the start of the text, a line after the last its end, as in CodeMirror: dd on the last line deletes up to there
  const indexFromPos = ({line: at, ch}) => {
    const {rows, starts} = text(), row = clamp(at, 0, rows.length - 1), col = at < 0 ? 0 : at > row ? Infinity : ch ?? Infinity;
    return starts[row] + clamp(col, 0, rows[row].length);
  };

  // ---------- the layer over the text field: the cursor, the marks, the : line, and a hidden copy of the text that tells where a character stands ----------
  const veil = document.createElement("div"), root = veil.attachShadow({mode: "open"});
  // !important, because an editor like OverType resets every element around its text field
  const hold = (styles) => { for (const [name, value] of Object.entries(styles)) veil.style.setProperty(name, value, "important"); };
  hold({position: "absolute", overflow: "clip", "pointer-events": "none", "z-index": "2", margin: "0", padding: "0", border: "0", display: "block"});
  root.innerHTML = `<style>${STYLE}</style><div id="sheet" aria-hidden="true"><div id="text"></div><div id="marks"></div><div id="cursor"></div></div><div id="line" role="status" hidden></div>`;
  const [sheet, copy, marksLayer, cursor, line] = ["sheet", "text", "marks", "cursor", "line"].map((id) => root.getElementById(id));
  // what is typed into the : line is not for the host: its Esc would close the host's editor
  for (const type of ["keydown", "keyup", "keypress", "beforeinput", "input", "paste", "mousedown", "click", "dblclick"]) line.addEventListener(type, (event) => event.stopPropagation());
  area.after(veil);
  let copied = [], height = 20; // the lines in the copy; the height of one line on the screen
  /** Puts the layer over the text field, as wide as its text, with its font. */
  function seat() {
    const style = getComputedStyle(area);
    hold({left: `${area.offsetLeft + area.clientLeft}px`, top: `${area.offsetTop + area.clientTop}px`, width: `${area.clientWidth}px`, height: `${area.clientHeight}px`});
    for (const name of METRICS) sheet.style.setProperty(name, style.getPropertyValue(name));
    sheet.style.width = `${area.clientWidth}px`;
    const probe = copy.appendChild(document.createElement("div"));
    height = probe.getBoundingClientRect().height || height;
    probe.remove();
  }
  /** Brings the copy up to the text: only the lines that changed. */
  function trace() {
    const rows = lines();
    if (rows === copied) return;
    let start = 0, end = 0;
    const most = Math.min(rows.length, copied.length);
    while (start < most && rows[start] === copied[start]) start++;
    while (end < most - start && rows[rows.length - 1 - end] === copied[copied.length - 1 - end]) end++;
    for (let n = copied.length - end - start; n > 0; n--) copy.children[start].remove();
    const fresh = rows.slice(start, rows.length - end).map((row) => { const box = document.createElement("div"); box.textContent = row; return box; });
    if (start < copy.children.length) copy.children[start].before(...fresh); else copy.append(...fresh);
    copied = rows;
  }
  const range = document.createRange();
  /** The boxes of from..to (columns of one line) in px of the whole text, one for each line on the screen. An empty range has a box without width. */
  function boxes(row, from, to) {
    trace();
    const base = sheet.getBoundingClientRect(), box = copy.children[row], size = lines()[row].length, node = box.firstChild;
    const flat = (rect, left = rect.left, width = rect.width) => ({left: left - base.left, width, top: rect.top + rect.height / 2 - height / 2 - base.top});
    if (!size) { const rect = box.getBoundingClientRect(); return [{left: rect.left - base.left, width: 0, top: rect.top - base.top}]; }
    if (from >= size) { range.setStart(node, size - 1); range.setEnd(node, size); const rect = [...range.getClientRects()].at(-1); return [flat(rect, rect.right, 0)]; }
    range.setStart(node, from);
    range.setEnd(node, Math.max(from + 1, Math.min(to, size)));
    const rects = [...range.getClientRects()].map((rect) => flat(rect));
    return from === to ? [{...rects[0], width: 0}] : rects;
  }
  /** The place of a character in px of the whole text. A half of a character beyond the BMP counts as its start. */
  const place = (pos) => { const {line: row, ch} = posFromIndex(indexFromPos(pos)); return boxes(row, ch, ch + 1)[0]; };
  /** The column of a line at `left` px, on the line of the screen that holds `top`. */
  function columnAt(row, left, top) {
    let low = 0, high = lines()[row].length;
    while (low < high) { const mid = (low + high + 1) >> 1, at = boxes(row, mid, mid + 1)[0]; if (at.top + height <= top || (at.top <= top && at.left <= left + 0.5)) low = mid; else high = mid - 1; }
    return low;
  }
  function posAt(left, top) {
    trace();
    const base = sheet.getBoundingClientRect().top;
    let low = 0, high = copy.children.length - 1;
    while (low < high) { const mid = (low + high + 1) >> 1; if (copy.children[mid].getBoundingClientRect().top - base <= top) low = mid; else high = mid - 1; }
    return new Pos(low, columnAt(low, left, top));
  }
  const slide = () => { sheet.style.transform = `translate(${-area.scrollLeft}px, ${-area.scrollTop}px)`; };
  const headOf = () => { const vim = cm.state.vim; return vim?.visualMode && vim.sel.head ? vim.sel.head : cm.getCursor(); };
  /** Scrolls the text field so that a place, the cursor when none is given, stands inside it, clear of the : line. */
  function reveal(pos = headOf()) {
    const {left, top} = place(pos), under = height + (line.hidden ? 0 : line.offsetHeight), wide = height / 2;
    if (top < area.scrollTop) area.scrollTop = top - height / 2;
    else if (top + under > area.scrollTop + area.clientHeight) area.scrollTop = top + under + height / 2 - area.clientHeight;
    if (left < area.scrollLeft) area.scrollLeft = left - wide;
    else if (left + wide > area.scrollLeft + area.clientWidth) area.scrollLeft = left + 2 * wide - area.clientWidth;
    slide();
  }

  // ---------- the state ----------
  // shown: the text at the last change event; chosen: the selection that this module set, so its own selectionchange is no cursor activity; seen: the last selection that vim.js knows;
  // marks: the bookmarks of vim.js (marks, the end of an insert), which move with each change
  // ranges: the ranges of a Visual Block, one for each line; the text field shows the primary one. keyRow: the cursor's line at the last key
  let live = true, shown = doc.value, chosen = null, seen = null, lastEditEnd = 0, ranges = null, keyRow = 0, named = "", putting = false;
  // replaced: the characters that this run of Replace mode typed, the last on top, each with the text it took the place of; Backspace gives
  // that text back. typing: an edit of a key in Replace mode, which `replaced` records. restoring: the edit of that Backspace.
  // overlay: the query of the search matches that vim.js shows
  let replaced = [], typing = false, restoring = false, overlay = null;
  // undo blocks, as Vim's: the change of one command, from its first edit until Vim waits for a key outside Insert mode, with its Insert run.
  // A block is {start, old, now}: at `start` the text `old` became `now`. Every change of the text makes one, so the blocks fit the text on both ways.
  // before: the text at the start of the block that grows now. inKey: a key or a : command of vim.js runs; its edits go into one block.
  let blocks = [], redos = [], before = null, inKey = 0, undoing = false;
  const later = []; // the : commands of the host: they run when vim.js is done, because :q takes the editor away
  const marks = new Set();
  // handles: the line handles of :g, as offsets of line starts; a handle whose line start was deleted has no line (null), as upstream's cm_adapter.ts
  const handles = new Set();
  // exact: the change that this module is making, as vim.js meant it; a diff of the texts cannot tell which of two equal lines went
  let exact = null, closeNote = null;
  // a search query of vim.js as a pattern that finds all its matches
  const everywhere = (query) => new RegExp(query.source, [...new Set(query.flags.replace(/[gy]/g, "") + "gm")].join(""));
  const selectedRows = () => { const from = cm.getCursor("start"), to = cm.getCursor("end"); return [from.line, to.ch || to.line === from.line ? to.line : to.line - 1]; };

  /** Put `insert` in the place of start..end; the change event comes from the input event. */
  function edit(start, end, insert) {
    insert = insert.replace(/\r\n?/g, "\n");
    exact = {start, removed: end - start, added: insert.length};
    put(start, end, insert);
    exact = null;
    select(start + insert.length, start + insert.length);
  }
  function put(start, end, insert) {
    const was = doc.value, wanted = was.slice(0, start) + insert + was.slice(end);
    if (wanted === was || area.readOnly || area.disabled) return;
    if (!cm.curOp) return type(start, end, insert, wanted);
    draft ??= {selectionStart: area.selectionStart, selectionEnd: area.selectionEnd, selectionDirection: area.selectionDirection};
    draft.value = wanted;
    changed();
  }
  // The browser's own typing command keeps the browser's Undo. It needs the focus: a prompt that makes the edit (y of :s///c) gets it back
  function type(start, end, insert, wanted) {
    // Chrome sends the events of this command for each line of the text: the host gets one `input` event for the whole change
    const prompt = root.activeElement, types = ["beforeinput", "input"], still = (event) => { if (event.target === area) event.stopImmediatePropagation(); };
    putting = true;
    for (const name of types) window.addEventListener(name, still, true);
    try {
      area.focus({preventScroll: true});
      area.setSelectionRange(start, end);
      // a host with a history of its own needs none of the browser's
      // shortcut: the browser's command needs 0.7 s for 1,000 changed lines, give a host with such texts its own undo and redo
      if (undo) area.setRangeText(insert, start, end, "end"); else document.execCommand(insert ? "insertText" : "delete", false, insert);
      // a browser that refuses the command, or a text field that has no focus
      if (area.value !== wanted) area.value = wanted;
    } finally { putting = false; for (const name of types) window.removeEventListener(name, still, true); }
    area.dispatchEvent(new Event("input", {bubbles: true}));
    prompt?.focus({preventScroll: true});
  }
  /** The draft goes into the text field: one edit, from the first place that changed to the last. */
  function commit() {
    if (!draft) return;
    const {value, selectionStart, selectionEnd, selectionDirection} = draft, was = area.value;
    let {start, end} = differ(was, value);
    // both halves of a character beyond the BMP go in together
    if (start && /[\ud800-\udbff]/.test(was[start - 1])) start--;
    if (end && /[\udc00-\udfff]/.test(was[was.length - end])) end--;
    draft = null;
    if (value !== was) type(start, was.length - end, value.slice(start, value.length - end), value);
    area.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
    chosen = seen = [area.selectionStart, area.selectionEnd];
  }
  // the cursors after each of `spans` ([from, to, insert], from the first to the last) took its insert, as CodeMirror leaves them
  const cursorsAfter = (spans) => { let shift = 0; return spans.map(([from, to, insert]) => { const at = posFromIndex(from + shift + insert.length); shift += insert.length - (to - from); return {anchor: at, head: at}; }); };
  function select(anchor, head) {
    ranges = null;
    doc.setSelectionRange(Math.min(anchor, head), Math.max(anchor, head), head < anchor ? "backward" : "forward");
    chosen = seen = [doc.selectionStart, doc.selectionEnd];
    if (cm.curOp) cm.curOp.cursorActivity = true; else signal(cm, "cursorActivity", cm);
  }
  /** The open undo block ends. A run that gave the old text back leaves nothing. */
  function seal(now = doc.value) {
    if (before !== null && before !== now) { const {start, end} = differ(before, now); blocks.push({start, old: before.slice(start, before.length - end), now: now.slice(start, now.length - end)}); }
    before = null;
  }
  /** One key or one : command of vim.js: its edits are one undo block, which ends when it leaves Vim outside Insert mode (`end`). */
  function keyed(run, end = true) {
    inKey++;
    try { return run(); } finally { if (!--inKey && end && !cm.state.vim?.insertMode) seal(); }
  }
  /** The : commands that vim.js met during a key. */
  const flush = () => { while (later.length) later.shift()(); };
  /** A text that the host set without an event: a block of its own for Undo, and nothing that `.` repeats. */
  function catchUp() {
    if (doc.value === shown) return;
    seal(shown);
    changed(true);
    seal();
    if (cm.state.vim?.insertMode) signal(cm, "cursorActivity", cm); // what is typed from here is a new record
  }

  const cm = {
    state: {}, marks: {}, curOp: null, options: {}, _handlers: {}, $mid: 0, virtualSelection: null,
    on: (type, f) => on(cm, type, f), off: (type, f) => off(cm, type, f), signal: (type, ...args) => signal(cm, type, ...args),
    // ---- positions and text
    firstLine: () => 0, lastLine: () => lines().length - 1, lineCount: () => lines().length,
    getLine: (row) => lines()[row], getValue: () => doc.value, indexFromPos, posFromIndex,
    clipPos: (pos) => posFromIndex(indexFromPos(pos)),
    getRange: (from, to) => doc.value.slice(indexFromPos(from), indexFromPos(to)),
    getLastEditEnd: () => posFromIndex(lastEditEnd),
    getLineHandle(row) { const handle = {offset: indexFromPos(new Pos(row, 0))}; handles.add(handle); return handle; },
    getLineNumber: ({offset}) => { if (offset == null) return null; const pos = posFromIndex(offset); return pos.ch ? null : pos.line; },
    releaseLineHandles: () => handles.clear(),
    // ---- selection: the text field has one range; a Visual Block keeps its ranges here and shows the primary one
    getCursor(which = "head") {
      const {selectionStart: start, selectionEnd: end, selectionDirection: way} = doc, back = way === "backward";
      return posFromIndex(which === "start" ? start : which === "end" ? end : (which === "anchor") === back ? end : start);
    },
    listSelections: () => ranges ?? [{anchor: cm.getCursor("anchor"), head: cm.getCursor("head")}],
    setSelection: (anchor, head = anchor) => select(indexFromPos(anchor), indexFromPos(head)),
    // the text field shows the primary range of a Visual Block; draw() marks the other lines over the text
    setSelections(list, primary = 0) {
      cm.setSelection(list[primary].anchor, list[primary].head);
      if (list.length > 1) ranges = list.map(({anchor, head}) => ({anchor: cm.clipPos(anchor), head: cm.clipPos(head)}));
    },
    setCursor: (row, ch) => cm.setSelection(typeof row === "number" ? new Pos(row, ch) : row),
    somethingSelected: () => cm.getSelections().some(Boolean),
    getSelection: () => cm.getSelections().join("\n"),
    getSelections: () => cm.listSelections().map(({anchor, head}) => doc.value.slice(...[indexFromPos(anchor), indexFromPos(head)].sort((a, b) => a - b))),
    isInMultiSelectMode: () => false, virtualSelectionMode: () => false, forEachSelection: (command) => command(),
    // ---- edits
    replaceRange: (insert, from, to = from) => edit(indexFromPos(from), indexFromPos(to), insert),
    replaceSelection: (insert) => cm.replaceSelections(cm.listSelections().map(() => insert)),
    // all ranges in one edit; the cursor goes to the end of the first, and a Visual Block keeps a cursor on each line, which c counts for its Insert mode
    replaceSelections(texts) {
      const spans = cm.listSelections().map(({anchor, head}, i) => [...[indexFromPos(anchor), indexFromPos(head)].sort((a, b) => a - b), texts[i] ?? ""]).sort((a, b) => a[0] - b[0]);
      if (spans.length === 1) return edit(...spans[0]);
      const {value} = doc;
      let whole = "", from = spans[0][0];
      for (const [start, end, insert] of spans) { whole += value.slice(from, start) + insert; from = end; }
      put(spans[0][0], from, whole);
      const at = spans[0][0] + spans[0][2].length;
      select(at, at);
      ranges = cursorsAfter(spans);
    },
    indentLine(row, more) {
      const start = indexFromPos(new Pos(row, 0)), lead = /^(\t| {1,2})?/.exec(lines()[row])[0].length;
      if (more ? lines()[row] : lead) edit(start, more ? start : start + lead, more ? UNIT : "");
    },
    indentMore() { const [from, to] = selectedRows(); for (let row = from; row <= to; row++) cm.indentLine(row, true); },
    indentLess() { const [from, to] = selectedRows(); for (let row = from; row <= to; row++) cm.indentLine(row, false); },
    execCommand(name) {
      const {line: row} = cm.getCursor(), [from, to] = selectedRows();
      if (name === "goLineLeft") cm.setCursor(row, 0);
      else if (name === "goLineRight") cm.setCursor(row, Math.max(0, lines()[row].length - 1));
      // shortcut: = leaves the text as it is; a wrong indent changes what a Markdown list or a D2 block string means, so it needs a formatter of the language
      else if (name === "indentAuto") cm.say("= does nothing here");
      // gc: the comment of the language after the indentation, on each line that has text; off when all of them have one
      else if (name === "toggleLineComment") {
        const [open, close, form] = COMMENTS[language], rows = [...Array(to - from + 1).keys()].map((i) => from + i).filter((at) => lines()[at].trim());
        const bare = (at) => form.exec(lines()[at].trimStart()), away = rows.every(bare);
        for (const at of rows) {
          const lead = /^\s*/.exec(lines()[at])[0].length, start = indexFromPos(new Pos(at, lead)), has = bare(at);
          if (away || !has || !close) edit(start, start + lines()[at].length - lead, away ? has[1] : open + lines()[at].slice(lead) + close); // a Markdown comment cannot hold another one
        }
      } else throw new Error(`vim mode: the editor has no command ${name}`);
    },
    toggleOverwrite(value) { cm.state.overwrite = value; replaced = []; },
    getTokenTypeAt: () => "", // shortcut: no token types; vim.js asks only whether a quote starts a string, for i" on a closing quote
    // ---- operations: changes and cursor moves come to vim.js together at the end, as in CodeMirror
    operation(fn) {
      const op = (cm.curOp ??= {$d: 0});
      op.$d++;
      try { return fn(); } finally {
        // the handlers run while the operation is still open, as in CodeMirror: vim.js marks its own operations there (isVimOp)
        // the change handlers are the ones at the first change, as upstream: a handler that vim.js adds later (Insert mode after o) does not get it
        while (op.$d === 1 && (draft || op.change || op.cursorActivity)) {
          commit();
          const {change, changeHandlers, cursorActivity} = op;
          Object.assign(op, {change: null, lastChange: null, changeHandlers: null, cursorActivity: false});
          if (change) for (const f of changeHandlers) f(cm, change);
          if (cursorActivity) { signal(cm, "cursorActivity", cm); if (inKey) reveal(); } // the browser itself follows what is typed and clicked
        }
        if (!--op.$d) { cm.curOp = null; draw(); }
      }
    },
    // ---- bookmarks
    // insertLeft: text typed at the bookmark goes to its left, so the bookmark moves after it (assoc 1); a bookmark in deleted text is gone
    setBookmark(pos, options) {
      const mark = {offset: indexFromPos(pos), assoc: options?.insertLeft ? 1 : -1, find: () => (mark.offset == null ? null : posFromIndex(mark.offset)), clear: () => marks.delete(mark)};
      marks.add(mark);
      return mark;
    },
    // ---- search
    getSearchCursor(query, pos) {
      const pattern = everywhere(query);
      let last = null, start = indexFromPos(pos.ch === undefined ? {line: pos.line, ch: Infinity} : pos);
      const matchAt = (from) => { pattern.lastIndex = from; const found = pattern.exec(doc.value); return found && {from: found.index, to: found.index + found[0].length, match: found}; };
      const found = {
        find(back) {
          if (back) {
            const until = last ? (last.from === last.to ? last.to - 1 : last.from) : start;
            let hit = null;
            for (let next = matchAt(0); next && next.from < until; next = matchAt(next.to > next.from ? next.to : next.to + 1)) hit = next;
            last = hit;
          } else {
            const from = last ? (last.from === last.to ? last.to + 1 : last.to) : start;
            last = from > doc.value.length ? null : matchAt(from);
          }
          return last && last.match;
        },
        findNext: () => found.find(false), findPrevious: () => found.find(true),
        from: () => last && posFromIndex(last.from), to: () => last && posFromIndex(last.to),
        replace(insert) { if (!last) return; edit(last.from, last.to, insert); last = {...last, to: last.from + insert.length}; },
        get match() { return last && last.match; },
      };
      return found;
    },
    // the highlight of search matches: vim.js gives an overlay with its query, and draw() marks the matches over the text
    addOverlay(mode) { overlay = mode?.query ?? null; draw(); },
    removeOverlay() { overlay = null; draw(); },
    // ---- brackets, for % and the bracket text objects
    scanForBracket(pos, dir, style, config) {
      const brackets = config?.bracketRegex ?? /[(){}[\]]/, {value} = doc, pairs = {"(": ")", "[": "]", "{": "}", ")": "(", "]": "[", "}": "{"};
      const stack = [];
      for (let at = indexFromPos(pos) + (dir > 0 ? 0 : -1); at >= 0 && at < value.length; at += dir) {
        const char = value[at];
        if (!brackets.test(char)) continue;
        if ((dir > 0) === ")]}".includes(char)) { if (stack.length && stack.at(-1) === pairs[char]) stack.pop(); else if (!stack.length) return {pos: posFromIndex(at), ch: char}; else return null; } else stack.push(char);
      }
      return null;
    },
    findMatchingBracket(pos) {
      const at = indexFromPos(pos), char = doc.value[at], open = "([{".includes(char);
      if (!char || !"()[]{}".includes(char)) return {to: undefined};
      const found = cm.scanForBracket(posFromIndex(open ? at + 1 : at), open ? 1 : -1, null, {bracketRegex: open ? new RegExp(`[${"\\" + char}${"\\" + {"(": ")", "[": "]", "{": "}"}[char]}]`) : new RegExp(`[${"\\" + char}${"\\" + {")": "(", "]": "[", "}": "{"}[char]}]`)});
      return {to: found?.pos};
    },
    // ---- view: places in px of the whole text, measured on its copy, so wrapped lines count with their real height
    defaultTextHeight: () => height,
    getScrollInfo: () => ({left: area.scrollLeft, top: area.scrollTop, height: area.scrollHeight, width: area.scrollWidth, clientHeight: area.clientHeight, clientWidth: area.clientWidth}),
    scrollTo(x, y) { if (x != null) area.scrollLeft = x; if (y != null) area.scrollTop = y; slide(); },
    scrollIntoView: (pos) => { if (pos && !draft) reveal(pos); }, // the end of the operation brings the cursor into view
    charCoords: (pos) => { const {left, top} = place(pos); return {left, top, bottom: top + height}; },
    coordsChar: ({left, top}) => posAt(left, top),
    findPosV(start, amount, unit, goal) {
      const from = place(start), step = height * (unit === "page" ? Math.max(1, Math.floor(area.clientHeight / height)) : 1);
      const top = from.top + height / 2 + amount * step, last = place(new Pos(lines().length)).top + height;
      const pos = posAt(goal ?? from.left, clamp(top, place(new Pos(0, 0)).top, last - 1));
      if (top > last || top < place(new Pos(0, 0)).top) pos.hitSide = true;
      return pos;
    },
    moveH(increment) { const at = indexFromPos(cm.getCursor()) + increment; select(at, at); },
    // ---- what the page's one CodeMirror object asks of the editor that a key runs in
    /** u and Ctrl+r: the host's own history when it gives one, else the undo blocks. vim.js wants the cursor at the start of the change. */
    history(back) {
      commit(); // the host's history works on the text field
      seal();
      const own = back ? undo : redo, was = doc.value;
      let at = 0;
      undoing = true;
      try {
        if (own) { own(); catchUp(); at = differ(was, doc.value).start; } else {
          const block = (back ? blocks : redos).pop(), [gone, came] = back ? ["now", "old"] : ["old", "now"];
          if (block) { edit(at = block.start, block.start + block[gone].length, block[came]); (back ? redos : blocks).push(block); }
        }
      } finally { undoing = false; }
      if (doc.value !== was) select(at, at); // nothing to undo: the cursor stays
    },
    // o: a new line with the indentation that Enter gives. O: vim.js puts the cursor at the end of the line above,
    // and the new line takes the indentation of the line that O was typed on, as Vim's autoindent does
    newline() {
      const {line: row, ch} = cm.getCursor("start");
      edit(doc.selectionStart, doc.selectionEnd, row < keyRow ? "\n" + /^[\t ]*/.exec(lines()[keyRow])[0] : newLine(lines()[row].slice(0, ch), language));
    },
    erase(forward) {
      const at = doc.selectionStart;
      if (forward) edit(at, Math.min(doc.value.length, at + sizeAfter(at)), "");
      else if (cm.state.overwrite) replaceBack();
      else if (at > 0) edit(at - sizeBefore(at), at, "");
    },
    /** A : command of the host: `force` for `:q!`, and the text after the name. */
    run(name, args = "") { if (commands[name]) later.push(() => commands[name](args.startsWith("!"), args.replace(/^!/, "").trim())); else cm.say(`Not an editor command: ${name}`); },
    say(message) { const note = document.createElement("div"); note.textContent = message; cm.openNotification(note); },
    // ---- the rest of the editor
    getInputField: () => area, getWrapperElement: () => area.parentNode, focus: () => area.focus({preventScroll: true}), blur: () => area.blur(),
    getMode: () => ({name: language}), refresh() {}, setOption(name, value) { cm.options[name] = value; },
    getOption(name) {
      return {firstLineNumber: 1, tabSize: UNIT.length, indentWithTabs: false, indentUnit: UNIT.length, readOnly: area.readOnly || area.disabled, textwidth: cm.options.textwidth}[name] ?? cm.options[name];
    },
    openDialog(template, callback, options = {}) {
      closeNote?.();
      line.replaceChildren(template);
      line.hidden = false;
      const input = line.querySelector("input");
      // a dialog without a field is a message that stays until it is closed: "recording @a"
      if (!input) return () => empty(template);
      show();
      let closed = false;
      // a dialog that closes after its callback opened the next one (the confirmation of :s///c, an error) leaves that one
      const close = (value) => {
        if (typeof value === "string") { input.value = value; return; }
        if (closed) return;
        closed = true;
        // the keys of a prompt (y of :s///c) make one undo block, which ends with the prompt
        if (!cm.state.vim?.insertMode) seal();
        empty(template);
        if (live && !line.querySelector("input")) area.focus({preventScroll: true});
        options.onClose?.(line);
        show();
        draw();
      };
      if (options.value) input.value = options.value;
      if (options.onKeyUp) input.addEventListener("keyup", (event) => options.onKeyUp(event, input.value, close));
      // a : command and a key of its prompt (y of :s///c) are keys of vim.js: their edits are one undo block
      input.addEventListener("keydown", (event) => {
        if (event.isComposing) return;
        if (!keyed(() => options.onKeyDown?.(event, input.value, close), false)) {
          if (event.key === "Enter") keyed(() => callback?.(input.value));
          if (event.key === "Escape" || event.key === "Enter") { event.preventDefault(); event.stopPropagation(); close(); }
        }
        flush();
      });
      input.addEventListener("blur", () => setTimeout(() => { if (root.activeElement !== input) close(); }));
      // the prompt's prefix before the field is not its label: ":" is a command, "/" and "?" a search, any other prompt (y/n of :s///c) names itself
      const prefix = input.parentElement.textContent.trim();
      input.setAttribute("aria-label", prefix === ":" ? "Vim command" : prefix === "/" || prefix === "?" ? "Vim search" : prefix);
      input.focus({preventScroll: true});
      reveal();
      draw();
      return close;
    },
    openNotification(template, {duration = 5000} = {}) {
      closeNote?.();
      line.replaceChildren(template);
      line.hidden = false;
      const timer = duration && setTimeout(() => closeNote?.(), duration);
      closeNote = () => { clearTimeout(timer); closeNote = null; empty(template); };
      return closeNote;
    },
  };
  /** The : line goes, unless it holds something newer than `template`. */
  function empty(template) { if (line.firstChild === template) { line.replaceChildren(); line.hidden = true; } }

  /** The text field changed (typing, an edit of vim.js, Undo, a tool of the host): vim.js and the bookmarks follow. */
  function changed(outside = false) {
    const was = shown, now = doc.value;
    if (was === now) return;
    // a change from outside comes without `exact`: its place is where the two texts start to differ
    const known = exact && was.length - exact.removed + exact.added === now.length;
    const found = known ? exact : ((at) => ({start: at.start, added: now.length - at.end - at.start, removed: was.length - at.end - at.start}))(differ(was, now)), {added, removed} = found;
    // a typed text that starts as the text after it does (Enter with its indentation before a line break) differs at a later place, as another text:
    // the cursor is at the end of what was typed, so the text is the one that ends there, and `.` repeats it as typed
    const typed = doc.selectionEnd - added;
    const start = !known && added && !removed && typed >= 0 && typed < found.start && was.slice(0, typed) + now.slice(typed, typed + added) + was.slice(typed) === now ? typed : found.start;
    shown = now;
    // the undo blocks: a change outside a key of vim.js and outside Insert mode (a tool of the host, the browser's Undo) is a block of its own
    if (!undoing) {
      before ??= was;
      redos = [];
      if (!inKey && !cm.state.vim?.insertMode) seal();
    }
    ranges = null;
    lastEditEnd = start + added;
    // Replace mode remembers each character that its keys type (a character, Enter, Tab, a `.` that repeats R) with the text it took the place of;
    // another change (Undo, a tool of the host) moves the text under the old entries, so they go
    const playing = vimApi.getVimGlobalState_().macroModeState.isPlaying;
    if (restoring) { /* the entry left `replaced` already */ } else if (!cm.state.overwrite || !cm.state.vim?.insertMode || !(typing || playing) || !added) replaced = [];
    else {
      const olds = [...was.slice(start, start + removed)], typed = [...now.slice(start, start + added)];
      let at = start;
      for (const [i, char] of typed.entries()) { replaced.push({start: at, end: at + char.length, old: i === typed.length - 1 ? olds.slice(i).join("") : olds[i] ?? ""}); at += char.length; }
    }
    // a bookmark as CodeMirror 6 maps it (mapPos with TrackDel): gone inside deleted text, at the start of a replaced range, after it at its end
    for (const mark of marks) {
      const at = mark.offset;
      if (at == null || at < start) continue;
      mark.offset = at > start + removed ? at + added - removed : at > start && at < start + removed ? null : at === start + removed && (removed || mark.assoc > 0) ? start + added : start;
    }
    for (const handle of handles) if (handle.offset != null && handle.offset >= start) handle.offset = handle.offset < start + removed ? null : handle.offset + added - removed;
    if (outside) return;
    // the old text that Backspace of Replace mode gives back is a delete for vim.js (CodeMirror's origin of Backspace): `.` repeats the key, not that text
    const change = {from: posFromIndex(start), to: posFromIndex(start + added), text: now.slice(start, start + added).split("\n"), removed: was.slice(start, start + removed).split("\n"), origin: restoring ? "+delete" : undefined};
    cm.operation(() => {
      const op = cm.curOp;
      op.changeHandlers ??= [...(cm._handlers.change ?? [])];
      if (op.lastChange) op.lastChange = op.lastChange.next = change; else op.change = op.lastChange = change;
    });
  }
  /**
   * A change in Insert mode after c, I, or A of a Visual Block: it goes in at each line of the block, one edit for each, from the first line down.
   * `change(from, to, i)` gives [start, end, text] for the range from..to of line i of the block, in offsets of the text before the change.
   */
  function inBlock(change) {
    const spans = ranges.map(({anchor, head}) => [indexFromPos(anchor), indexFromPos(head)].sort((a, b) => a - b)).sort((a, b) => a[0] - b[0]).map(([from, to], i) => change(from, to, i));
    cm.operation(() => {
      let shift = 0;
      for (const [start, end, insert] of spans) {
        if (start !== end || insert) edit(start + shift, end + shift, insert);
        shift += insert.length - (end - start);
      }
      // vim.js counts the lines of the block when the changes come, and records the text of the first change only
      ranges = cursorsAfter(spans);
      const at = indexFromPos(ranges[0].head);
      doc.setSelectionRange(at, at);
      chosen = [at, at];
    });
    // vim.js skips the next changes up to the number of lines; a line that did not change (Backspace at its start) would leave the count
    // above 1, and vim.js would skip the first change of the next Insert run
    vimApi.getVimGlobalState_().macroModeState.lastInsertModeChanges.ignoreCount = 0;
  }
  /** Backspace in Replace mode, as in Vim: a character that this run typed gets its old text back; before those, the cursor moves left in its line. */
  // One operation, so vim.js sees one cursor move with the change; a cursor move without a change would end its record of the Insert run for `.`
  function replaceBack() {
    const at = doc.selectionStart, last = replaced.at(-1);
    cm.operation(() => {
      if (last?.end === at) {
        replaced.pop();
        restoring = true;
        try { edit(last.start, last.end, last.old); } finally { restoring = false; }
        select(last.start, last.start);
      } else if (at > 0 && doc.value[at - 1] !== "\n") {
        vimApi.getVimGlobalState_().macroModeState.lastInsertModeChanges.expectCursorActivityForChange = true; // the move is part of the Backspace that vim.js recorded
        select(at - sizeBefore(at), at - sizeBefore(at));
      }
    });
  }
  /** What stands over the text: the cursor outside Insert mode, the lines of a Visual Block that the text field does not show, a caret on each other line of a block in Insert mode, the matches of the search. */
  function draw() {
    const vim = cm.state.vim;
    if (!live || !vim || !area.clientWidth) return;
    slide();
    const {selectionStart: start, selectionEnd: end, value} = doc, bar = vim.insertMode && !cm.state.overwrite;
    // in Insert mode the caret of the browser shows the place
    if (bar) area.style.setProperty("caret-color", ...caret); else area.style.setProperty("caret-color", "transparent", "important");
    cursor.hidden = bar;
    if (!bar) {
      const {line: row, ch} = cm.clipPos(headOf()), at = boxes(row, ch, ch + 1)[0], char = String.fromCodePoint(lines()[row].codePointAt(ch) ?? 32);
      Object.assign(cursor.style, {left: `${at.left}px`, top: `${at.top}px`, width: `${at.width}px`, height: `${height}px`, lineHeight: `${height}px`});
      cursor.textContent = char === "\t" ? "" : char;
      cursor.className = vim.insertMode ? "under" : document.activeElement === area ? "" : "away";
    }
    const out = [];
    // a range from..to (offsets) as boxes on the screen
    const mark = (from, to, kind) => {
      for (let row = rowOf(from), last = rowOf(to); row <= last; row++) {
        const a = Math.max(0, from - text().starts[row]), b = Math.min(lines()[row].length, to - text().starts[row]);
        if (b > a || from === to) for (const at of boxes(row, a, b)) { const box = document.createElement("div"); box.className = kind; Object.assign(box.style, {left: `${at.left}px`, top: `${at.top}px`, height: `${height}px`}, kind === "caret" ? {} : {width: `${at.width}px`}); out.push(box); }
      }
    };
    for (const {anchor, head} of ranges ?? []) {
      const [a, b] = [indexFromPos(anchor), indexFromPos(head)].sort((x, y) => x - y);
      if ((a !== start || b !== end) && (a !== b || vim.insertMode)) mark(a, b, a === b ? "caret" : "sel");
    }
    if (overlay) for (const found of value.matchAll(everywhere(overlay))) {
      if (out.length > 500) break; // a short pattern in a long text: the first matches are enough to see
      if (found[0]) mark(found.index, found.index + found[0].length, "match");
    }
    if (out.length || marksLayer.firstChild) marksLayer.replaceChildren(...out);
  }
  /** A click or a selection by the mouse or by the host: vim.js takes it, and a selection starts Visual mode. */
  function moved() {
    if (document.activeElement !== area || (chosen && chosen[0] === doc.selectionStart && chosen[1] === doc.selectionEnd)) return;
    catchUp();
    chosen = ranges = null;
    seen = [area.selectionStart, area.selectionEnd];
    replaced = [];
    if (!cm.curOp) signal(cm, "cursorActivity", cm);
    show();
    draw();
  }
  /** The focus comes back. A selection that the host made meanwhile is not Vim's: the cursor goes to its start, or the next x would take all of it. */
  function entered() {
    if (!draft && !putting && (area.selectionStart !== seen[0] || area.selectionEnd !== seen[1])) { area.setSelectionRange(area.selectionStart, area.selectionStart); chosen = null; moved(); }
    draw();
  }
  // Normal mode never types: a character that comes without a key of vim.js (an Option letter, a dead key) does not go in, and ⌥⌫ takes nothing
  // (vim.js can enter Insert mode without a key, after a paste: the guard reads its state, not the last mode shown)
  // It listens in the capture phase and stops the event when it takes it, so the host's own handlers do not change the text
  function guard(event) {
    if (putting) return;
    catchUp();
    const type = event.inputType, take = () => { event.preventDefault(); event.stopImmediatePropagation(); };
    if (!cm.state.vim.insertMode) { if (/^insert(Text|CompositionText|LineBreak|Paragraph)$|^delete(Content|Word|SoftLine|HardLine)/.test(type)) take(); return; }
    // Replace mode: a typed character takes the place of the one under the cursor; a line end stays. Backspace gives the old one back
    const at = doc.selectionStart, next = doc.value[at];
    if (cm.state.overwrite && type === "insertText" && at === doc.selectionEnd) {
      take();
      typing = true;
      try { edit(at, next && next !== "\n" ? at + sizeAfter(at) : at, event.data); } finally { typing = false; }
    } else if (cm.state.overwrite && type === "deleteContentBackward" && at === doc.selectionEnd) {
      take();
      replaceBack();
    // a Visual Block: typing, a paste, Backspace, and Delete go to each line; a paste with one line for each line of the block gives each its own
    // Backspace and Delete stop at the ends of each line, as the block keeps one cursor in each line
    } else if (ranges?.length > 1) {
      if (type === "insertText" || type === "insertFromPaste") {
        // the text field keeps LF only: a pasted CRLF would make the offsets of the next lines wrong
        const typed = (event.data ?? event.dataTransfer?.getData("text/plain") ?? "").replace(/\r\n?/g, "\n"), rows = typed.split("\n");
        take();
        inBlock((from, to, i) => [from, to, rows.length === ranges.length ? rows[i] : typed]);
      } else if (type === "deleteContentBackward") {
        take();
        inBlock((from, to) => [from === to && posFromIndex(from).ch ? from - sizeBefore(from) : from, to, ""]);
      } else if (type === "deleteContentForward") {
        take();
        inBlock((from, to) => [from, from === to && to < doc.value.length && doc.value[to] !== "\n" ? to + sizeAfter(to) : to, ""]);
      }
    }
  }

  function onKey(event) {
    // the keys of the browser and of the host (⌘S, ⌥…), and a key that the host took before this listener (Esc that closes its list of suggestions)
    if (event.isComposing || event.altKey || event.metaKey || event.defaultPrevented) return;
    const take = () => { event.preventDefault(); event.stopImmediatePropagation(); };
    catchUp();
    // Ctrl+[ and Ctrl+C leave Insert mode as Esc does, by the place of the key on a layout without Latin letters. Ctrl+C on a selection copies it where that is the browser's key
    const latin = event.key.charCodeAt(0) > 127 ? {BracketLeft: "[", KeyC: "c"}[event.code] : event.key, leave = event.key === "Escape" || (cm.state.vim.insertMode && event.ctrlKey && !event.shiftKey && (latin === "[" || (latin === "c" && (/Mac/.test(navigator.platform) || area.selectionStart === area.selectionEnd))));
    if (cm.state.vim.insertMode) {
      // Enter and Tab of a Visual Block go in on each line, and in Replace mode they put in a line break or an indentation, as Vim does; the host's own rules would change one line
      const several = ranges?.length > 1;
      if ((several || cm.state.overwrite) && !event.shiftKey && !event.ctrlKey && (event.key === "Enter" || event.key === "Tab")) {
        take();
        const insert = (at) => (event.key === "Tab" ? UNIT : newLine(doc.value.slice(doc.value.lastIndexOf("\n", at - 1) + 1, at), language));
        if (several) return inBlock((from, to) => [from, to, insert(from)]);
        typing = true;
        try { edit(doc.selectionStart, doc.selectionEnd, insert(doc.selectionStart)); } finally { typing = false; }
        return;
      }
      // a cursor key starts a new undo block, as in Vim: the text typed after it is a change of its own
      if (/^(Arrow|Home$|End$|Page)/.test(event.key)) seal();
      if (!leave) return; // the text field types, and the host's rules for Enter and Tab work
    } else if (event.key === "Tab") return event.stopImmediatePropagation(); // Tab in Normal mode leaves the text field
    const key = leave ? "<Esc>" : vimApi.vimKeyFromEvent(event, cm.state.vim);
    if (!key) return;
    keyRow = cm.getCursor().line;
    closeNote?.();
    const handled = keyed(() => cm.operation(() => vimApi.handleKey(cm, key, "user")));
    // a key that vim.js does not know is the host's (Ctrl+S, Ctrl+Enter, F8); a key that would type or delete never does so outside Insert mode, and Esc is Vim's alone
    if (handled || leave || (!cm.state.vim.insertMode && !event.ctrlKey && (event.key.length === 1 || /^(Enter|Backspace|Delete)$/.test(event.key)))) take();
    show();
    flush();
  }

  /** The mode name, for the host. vim.js says a change of the mode in its vim-mode-change event. */
  function mode() {
    const vim = cm.state.vim;
    if (!live || !vim) return "";
    return NAMES[line.querySelector("input") ? "command-line" : vim.insertMode ? (cm.state.overwrite ? "replace" : "insert") : vim.visualMode ? (vim.visualBlock ? "visual-block" : vim.visualLine ? "visual-line" : "visual") : "normal"];
  }
  function show() { const name = mode(); if (name && name !== named) onMode?.(named = name); }
  // a click in Insert mode starts a new undo block, as a cursor key does
  const clicked = () => { if (cm.state.vim?.insertMode) seal(); };

  const caret = [area.style.getPropertyValue("caret-color"), area.style.getPropertyPriority("caret-color")];
  const watch = new ResizeObserver(() => { seat(); draw(); });
  const listeners = [[area, "keydown", onKey, true], [area, "beforeinput", guard, true], [area, "input", () => changed()], [area, "mousedown", clicked], [area, "scroll", slide], [area, "focus", entered], [area, "blur", draw], [document, "selectionchange", moved]];
  for (const [target, ...rest] of listeners) target.addEventListener(...rest);
  seat();
  watch.observe(area);
  cm.on("vim-mode-change", show);
  vimApi.enterVimMode(cm);
  select(doc.selectionStart, doc.selectionStart);
  show();
  draw();

  return {
    /** NORMAL, INSERT, REPLACE, VISUAL, VISUAL LINE, VISUAL BLOCK, COMMAND; "" after detach. */
    mode,
    /** Vim mode off: the text and the cursor stay, and nothing of this module stays on the text field. */
    detach() {
      if (!live) return;
      // the cursor stays where Vim shows it: in Visual mode that is the head of the selection
      const vim = cm.state.vim, at = indexFromPos(headOf());
      // Insert and Visual mode end first, so vim.js removes its own listeners of those modes
      cm.operation(() => { if (vim.insertMode) vimApi.exitInsertMode(cm, true); else if (vim.visualMode) vimApi.exitVisualMode(cm, false); });
      vimApi.leaveVimMode(cm);
      live = false;
      for (const [target, ...rest] of listeners) target.removeEventListener(...rest);
      watch.disconnect();
      closeNote?.();
      if (root.activeElement) area.focus({preventScroll: true}); // an open : line had the focus: without it the next key would be one of the page
      veil.remove();
      area.style.setProperty("caret-color", ...caret);
      doc.setSelectionRange(at, at);
    },
  };
}
