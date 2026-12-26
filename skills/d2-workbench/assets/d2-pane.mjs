// The D2 text editor of the studio: a transparent <textarea> over a highlighted copy of its text. It has no import: the page loads it
// from a blob, and what it needs from outside comes in as arguments. Pure text logic first, then the pane.

// ---------- the colors of D2 ----------
// The word list is that of the official grammar, https://github.com/d2lang/d2-vscode, plus the words of D2 0.12.
const STYLES = ["3d", "animated", "bold", "border-radius", "double-border", "fill", "fill-pattern", "filled", "font", "font-color", "font-size", "italic", "multiple", "opacity", "shadow", "stroke", "stroke-dash", "stroke-width", "text-transform", "underline"];
const KEYS = ["annotation", "class", "classes", "constraint", "direction", "elk-layer-constraint", "grid-columns", "grid-gap", "grid-map", "grid-rows", "height", "horizontal-gap", "icon", "label", "layers", "layout", "left", "link", "near", "scenarios", "shape", "source-arrowhead", "steps", "style", "target-arrowhead", "tooltip", "top", "vars", "vertical-gap", "width"];
const WORDS = new Set([...STYLES, ...KEYS, "columns", "rows"]);
const sticky = (source) => new RegExp(source, "my");
const SPACE = sticky("[^\\S\\n]+"), BLOCK = sticky("(\\|+)([^\\w\\s|]*)([\\w+#-]*)(?=\\s|$)"), QUOTED = sticky(`"(?:[^"\\\\\\n]|\\\\.)*"?|'(?:[^'\\n]|'')*'?`), VARIABLE = sticky("\\$\\{[^}\\n]*\\}?|\\.{0,3}@[^\\s;{}]+"),
  ARROW = sticky("<->|<-+|-+>|--+"), HEX = sticky("#(?:[\\da-fA-F]{8}|[\\da-fA-F]{6}|[\\da-fA-F]{3,4})(?![\\w-])"), ATOM = sticky("(?:true|false|null|-?\\d+(?:\\.\\d+)?)(?=[^\\S\\n]*(?:[;}#]|$))"), VALUE = sticky("[^\\s;{}[\\]]+"), NAME = sticky(`(?:[^\\s:;.{}[\\]()"'<-]|-(?![->]))+`);

/** The tokens of a D2 text, in order: {kind, from, to}. Text with no token has no color.
    A block string (|md ...|, |`ts ...`|) is one token of the kind "string" with `lang` and `inside`, the range between its two marks. */
export function tokenize(text) {
  const out = [], end = text.length;
  let at = 0, value = false, fresh = true; // value: after ":" on this line; fresh: nothing but spaces since the line began
  const match = (regex) => { regex.lastIndex = at; return regex.exec(text)?.[0].length ?? 0; };
  const add = (kind, to) => { out.push({kind, from: at, to}); at = to; };
  while (at < end) {
    const char = text[at];
    if (char === "\n") { at++; value = false; fresh = true; continue; }
    let size = match(SPACE);
    if (size) { at += size; continue; }
    const first = fresh, before = out.at(-1);
    fresh = false;
    if (char === "#") {
      // right after the colon this is a color, not a comment
      if (value && before.kind === "punctuation" && text[before.from] === ":" && (size = match(HEX))) { add("atom", at + size); continue; }
      const stop = text.indexOf("\n", at);
      add("comment", stop < 0 ? end : stop);
    } else if (first && text.startsWith('"""', at)) {
      const stop = text.indexOf('"""', at + 3);
      add("comment", stop < 0 ? end : stop + 3);
    } else if (char === "|" && (size = match(BLOCK))) { // it runs to its own closing mark: the same signs, and | at the end
      const [, bars, sign, lang] = /^(\|+)([^\w\s|]*)(.*)$/.exec(text.slice(at, at + size)), close = `${(bars + sign).slice(1)}|`, from = at + size, stop = text.indexOf(close, from), to = stop < 0 ? end : stop;
      add("string", stop < 0 ? end : stop + close.length);
      Object.assign(out.at(-1), {lang, inside: {from, to}});
    } else if ((char === '"' || char === "'") && (size = match(QUOTED))) add("string", at + size);
    else if ((char === "$" || char === "." || char === "@") && (size = match(VARIABLE))) add("variableName.special", at + size);
    else if (!value && (char === "<" || char === "-") && (size = match(ARROW))) add("operator", at + size);
    else if ("{};[]()".includes(char)) { value = false; add("bracket", at + 1); }
    else if (char === ":") { value = true; add("punctuation", at + 1); }
    else if (char === ".") add("punctuation", at + 1);
    else if (value) { if ((size = match(ATOM))) add("atom", at + size); else at += match(VALUE) || 1; }
    else if ((size = match(NAME))) add(WORDS.has(text.slice(at, at + size).toLowerCase()) ? "keyword" : "propertyName", at + size);
    else at++;
  }
  return out;
}

/** Where two texts differ, by their common ends: old.slice(from, old) became next.slice(from, next). */
export function differ(old, next) {
  const least = Math.min(old.length, next.length);
  let from = 0, back = 0;
  while (from < least && old.charCodeAt(from) === next.charCodeAt(from)) from++;
  while (back < least - from && old.charCodeAt(old.length - 1 - back) === next.charCodeAt(next.length - 1 - back)) back++;
  return {from, old: old.length - back, next: next.length - back};
}
/** The end in `next` of the first stretch that differs. Format changes many places: the cursor belongs to the first of them. */
export function firstChange(old, next) {
  const all = differ(old, next), start = old.lastIndexOf("\n", all.from - 1) + 1, was = old.slice(start, all.old).split("\n"), now = next.slice(start, all.next).split("\n");
  // the two texts meet again at the first line that both have
  for (let sum = 1; sum < Math.min(was.length + now.length, 400); sum++) for (let i = Math.max(0, sum - now.length + 1); i <= sum && i < was.length; i++) {
    const j = sum - i;
    if (was[i] !== now[j] || !was[i].trim()) continue;
    const a = was.slice(0, i).map((line) => `${line}\n`).join(""), b = now.slice(0, j).map((line) => `${line}\n`).join(""), place = differ(a, b);
    if (a !== b) return start + place.next;
  }
  return all.next;
}
const WORDY = "\\p{L}\\p{N}_", EDGE = new RegExp(`^[${WORDY}"'](?:.*[${WORDY}"'])?$`, "u");
/** The other places of the selected word. "b" is not in "db", and not in "a-b": a dash inside a name is part of the name, a dash of an arrow is not. */
export function sameWords(text, from, to) {
  const word = text.slice(from, to);
  if (word.length > 200 || !EDGE.test(word)) return [];
  const all = [...text.matchAll(new RegExp(`(?<![${WORDY}]|[${WORDY}]-)${word.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&")}(?![${WORDY}]|-[${WORDY}])`, "gu"))].map(({index}) => index);
  return all.includes(from) ? all.filter((at) => at !== from).map((at) => ({from: at, to: at + word.length, cls: "d2e-match"})) : [];
}

// ---------- what fits at the cursor ----------
const SHAPES = ["rectangle", "square", "page", "parallelogram", "document", "cylinder", "queue", "package", "step", "callout", "stored-data", "person", "c4-person", "diamond", "oval", "circle", "hexagon", "cloud", "text", "code", "class", "sql-table", "image", "port", "sequence-diagram-checkpoint", "edge-group", "actor-group", "actor"];
const HEADS = ["triangle", "arrow", "diamond", "circle", "box", "cross", "cf-one", "cf-many", "cf-one-required", "cf-many-required", "none"];
const NEAR = ["top-left", "top-center", "top-right", "center-left", "center-right", "bottom-left", "bottom-center", "bottom-right"];
const AROUND = [...NEAR, "center-center", ...["outside", "border"].flatMap((place) => [["top", "bottom"], ["left", "right"]].flatMap((sides, n) => sides.flatMap((side) => (n ? ["top", "center", "bottom"] : ["left", "center", "right"]).map((end) => `${place}-${side}-${end}`))))];
const VALUES = {direction: ["right", "down", "left", "up"], layout: ["auto", "hierarchical", "orthogonal", "grid", "cycle", "sequence"], "fill-pattern": ["none", "dots", "lines", "grain", "paper"], "text-transform": ["none", "uppercase", "lowercase", "capitalize"], font: ["default", "mono"], constraint: ["primary-key", "foreign-key", "unique"],
  ...Object.fromEntries(["3d", "animated", "bold", "double-border", "filled", "italic", "multiple", "shadow", "underline"].map((key) => [key, ["true", "false"]]))};
/** {from, list, sure} for the word that ends at `at`, or null. `sure`: the place takes only words of the list, so the first one can stand ready. */
export function hints(text, tokens, at) {
  const word = /[^\s:;.{}[\]()"'<>|#]*$/.exec(text.slice(Math.max(0, at - 80), at))[0], from = at - word.length;
  if (tokens.some((it) => it.from < at && at <= it.to && (it.kind === "string" || it.kind === "comment"))) return null;
  // the names on the way to the cursor: of the braces around it, then of its own statement
  const stack = [], ids = new Set();
  let path = [], last = 0, value = false, arrow = false, name = null;
  const begin = () => { path = []; value = arrow = false; };
  const named = () => { if (name && !(name.from <= from && from <= name.to)) ids.add(text.slice(name.from, name.to)); name = null; };
  tokens.forEach((it) => {
    const gap = text.slice(last, it.from), part = text.slice(it.from, it.to), before = it.from < from;
    if (name && it.kind === "propertyName" && /^ +$/.test(gap)) name.to = it.to; // a name of two words
    else { named(); if (it.kind === "propertyName" && part !== "_") name = {from: it.from, to: it.to}; }
    if (!before) return;
    if (gap.includes("\n")) begin();
    last = it.to;
    if (part === "{") { stack.push(path); begin(); } else if (part === "}") { stack.pop(); begin(); } else if (part === ";") begin(); else if (part === ":") value = true;
    else if (it.kind === "operator") { path = []; arrow = true; } else if (!value && /^(?:keyword|propertyName|string)$/.test(it.kind)) path.push(part);
  });
  named();
  if (text.slice(last, from).includes("\n")) begin();
  const scope = [...stack.flat(), ...path], key = path.at(-1), headed = scope.some((it) => it.endsWith("-arrowhead"));
  let list, sure = true;
  if (value) {
    if (!/:\s*$/.test(text.slice(last - 1, from))) return null;
    list = key === "shape" ? (headed ? HEADS : SHAPES) : key === "near" ? (scope.includes("label") || scope.includes("icon") ? AROUND : [...NEAR, ...ids]) : VALUES[key];
  } else if (text[from - 1] === ".") { sure = key === "style"; list = sure ? STYLES : [...ids, ...KEYS]; }
  else if (!path.length && !arrow && stack.at(-1)?.at(-1) === "style") list = STYLES;
  else { sure = false; list = arrow ? [...ids] : [...ids, ...KEYS]; }
  if (!list || (!sure && word.length < (text[from - 1] === "." ? 1 : 2))) return null;
  const low = word.toLowerCase(), fits = [...new Set(list)].filter((it) => it !== word && it.toLowerCase().startsWith(low));
  return fits.length ? {from, list: fits, sure: sure && word !== "" && !list.includes(word)} : null;
}

// ---------- the pane ----------
const COLOR = {keyword: "d2e-key", operator: "d2e-op", string: "d2e-str", comment: "d2e-soft", punctuation: "d2e-soft", bracket: "d2e-soft", atom: "d2e-key", "variableName.special": "d2e-key"};
const PAIRS = {"(": ")", "[": "]", "{": "}", '"': '"', "'": "'"}, ESCAPES = {"&": "&amp;", "<": "&lt;", ">": "&gt;"};
const escapeHtml = (text) => text.replace(/[&<>]/g, (char) => ESCAPES[char]);
// the layer and the textarea have one font, one padding, one way to wrap. A bold letter can be wider in some fonts: weight is a stroke here
const CSS_TEXT = `
.d2e { position: relative; display: flex; flex-direction: column; height: 100%; font: 14px/1.5 ui-monospace, "SF Mono", Menlo, Consolas, monospace; color: var(--ink); --d2e-pad: calc(var(--d2e-digits, 2) * 1ch + 30px); }
.d2e:focus-within { outline: 2px solid var(--accent); outline-offset: -2px; }
.d2e-view { position: relative; flex: 1; min-height: 0; }
.d2e-layer, .d2e textarea { position: absolute; inset: 0; box-sizing: border-box; width: 100%; height: 100%; margin: 0; border: 0; scrollbar-gutter: stable; }
.d2e-layer { overflow: hidden; pointer-events: none; user-select: none; }
.d2e-lines { padding: 4px 0; }
.d2e textarea { display: block; min-height: 0; max-height: none; padding: 4px 10px 4px var(--d2e-pad); resize: none; overflow: hidden auto; background: transparent; outline: none; border-radius: 0; box-shadow: none; color: transparent; caret-color: var(--ink); font: inherit; }
.d2e textarea::selection { background: color-mix(in srgb, var(--accent) 25%, transparent); color: transparent; }
.d2e-line, .d2e textarea { white-space: pre-wrap; overflow-wrap: break-word; word-break: normal; tab-size: 4; font-variant-ligatures: none; font-kerning: none; letter-spacing: 0; word-spacing: 0; text-indent: 0; text-align: left; }
.d2e-line { position: relative; min-height: 1.5em; padding: 0 10px 0 var(--d2e-pad); }
.d2e-line::before { content: attr(data-n); position: absolute; left: 0; width: calc(var(--d2e-pad) - 12px); text-align: right; color: var(--soft); }
.d2e-line.on { background: color-mix(in srgb, var(--accent) 9%, transparent); }
.d2e-line.on::before { color: var(--accent); }
.d2e-line.error::after, .d2e-line.warning::after { content: "●"; position: absolute; left: 5px; top: 0; font-size: var(--t0); line-height: 1.9; color: var(--bad); }
.d2e-line.warning:not(.error)::after { content: "▲"; color: var(--warn); }
.d2e-key { color: var(--accent); } .d2e-op { color: var(--accent); -webkit-text-stroke: .5px currentColor; } .d2e-str { color: var(--string); } .d2e-soft { color: var(--soft); }
.d2e :is(.hljs-keyword, .hljs-built_in, .hljs-type, .hljs-literal, .hljs-number, .hljs-attr, .hljs-attribute, .hljs-bullet, .hljs-link, .hljs-symbol, .hljs-variable, .hljs-section) { color: var(--accent); }
.d2e :is(.hljs-string, .hljs-regexp, .hljs-code, .hljs-char) { color: var(--string); } .d2e :is(.hljs-comment, .hljs-quote, .hljs-meta) { color: var(--soft); }
.d2e :is(.hljs-title, .hljs-strong, .hljs-section) { -webkit-text-stroke: .4px currentColor; }
.d2e-error, .d2e-warning { text-decoration: underline wavy var(--bad) 1px; text-underline-offset: 3px; text-decoration-skip-ink: none; } .d2e-warning { text-decoration-color: var(--warn); }
.d2e-match { border-radius: calc(var(--r1) - 3px); background: color-mix(in srgb, var(--accent) 14%, transparent); box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 40%, transparent); }
.d2e-say { flex: none; max-height: 40%; overflow: auto; font: var(--t1)/1.45 var(--ui); background: var(--bg); }
.d2e-say p { position: relative; margin: 0; padding: 6px 12px 6px 28px; border-top: 1px solid var(--line); overflow-wrap: anywhere; }
.d2e-say p::before { content: "●" / ""; position: absolute; left: 12px; font-family: var(--mono); color: var(--bad); } .d2e-say p.warning::before { content: "▲" / ""; color: var(--warn); }
.d2e-list { position: absolute; z-index: 2; box-sizing: border-box; min-width: 160px; max-width: calc(100% - 8px); max-height: min(212px, 100%); margin: 0; padding: 4px; overflow: auto; list-style: none; font-size: var(--t2); background: var(--bg); border: 1px solid var(--line); border-radius: var(--r3); box-shadow: var(--float); }
.d2e-list[hidden] { display: none; }
.d2e-list li { padding: 2px 8px; border-radius: var(--r1); cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .d2e-list li:hover { background: color-mix(in srgb, var(--accent) 9%, transparent); }
.d2e-list li[aria-selected=true] { background: var(--accent); color: var(--bg); }`;

/** The greatest n below `count` for which `test(n)` holds, when it holds for 0..n and for no later one; -1 for none. */
const lastOf = (count, test) => { let low = -1, high = count; while (high - low > 1) { const mid = (low + high) >> 1; if (test(mid)) low = mid; else high = mid; } return low; };
/** The HTML of text.slice(from, to): each layer is a list of ranges {from, to, cls} in order; an earlier layer goes around a later one. */
function nest(text, from, to, layers, depth = 0) {
  if (depth === layers.length) return escapeHtml(text.slice(from, to));
  let html = "", at = from;
  for (const it of layers[depth]) {
    const a = Math.max(at, it.from), b = Math.min(to, it.to);
    if (a >= b) continue;
    html += `${a > at ? nest(text, at, a, layers, depth + 1) : ""}<span class="${it.cls}">${nest(text, a, b, layers, depth + 1)}</span>`;
    at = b;
  }
  return at < to ? html + nest(text, at, to, layers, depth + 1) : html;
}
/** The ranges of a list, in order and without overlap, that touch a line; the lines are asked for from the first to the last. */
function along(list) {
  let at = 0;
  return (from, to) => {
    while (at < list.length && list[at].to <= from) at++;
    let end = at;
    while (end < list.length && list[end].from < to) end++;
    return list.slice(at, end);
  };
}
/** highlight.js gives HTML; the layer needs ranges, so that a span never goes over a line end. A range has the class of the innermost span. */
function rangesOf(html) {
  const out = [], open = [];
  let at = 0;
  for (const [, cls, tag, entity, plain] of html.matchAll(/<span class="([^"]*)">|(<\/span>)|(&(?:#x?[\da-f]+|\w+);)|([^<&]+)/gi)) {
    if (cls !== undefined) open.push(cls); else if (tag) open.pop();
    else { const size = entity ? 1 : plain.length; if (open.length) out.push({from: at, to: at + size, cls: open.at(-1)}); at += size; }
  }
  return {out, size: at};
}

/** A D2 text editor in `parent`. `change(text)` runs after each edit, also after append and replace. Lines and columns count from 0, as D2 counts them.
    `hljs` colors the block strings, and may be missing. The pane keeps no history: `undo` and `redo` of the owner answer with replace(text). */
export function d2Editor(parent, text, change, {hljs = null, undo = null, redo = null} = {}) {
  const make = (tag, props) => Object.assign(document.createElement(tag), props), mac = /Mac|iPhone|iPad/.test(navigator.platform);
  if (!document.getElementById("d2e-css")) document.head.prepend(make("style", {id: "d2e-css", textContent: CSS_TEXT})); // first, so that the page can override it
  const ended = new AbortController(), on = (target, type, run, capture = false) => target.addEventListener(type, run, {capture, signal: ended.signal}), bare = (text) => text.replaceAll("\0", "");
  const root = make("div", {className: "d2e"}), view = make("div", {className: "d2e-view"}), layer = make("div", {className: "d2e-layer"}), body = make("div", {className: "d2e-lines"}), said = make("div", {className: "d2e-say"}), list = make("ul", {className: "d2e-list", hidden: true, id: `d2e-list-${Math.random().toString(36).slice(2)}`});
  const area = make("textarea", {spellcheck: false, autocomplete: "off", autocapitalize: "off", wrap: "soft"});
  for (const [name, value] of Object.entries({"aria-label": "D2 text", "aria-description": "Escape, then Tab, leaves the text", "aria-autocomplete": "list", "aria-controls": list.id, autocorrect: "off"})) area.setAttribute(name, value);
  layer.setAttribute("aria-hidden", "true"); said.setAttribute("role", "status"); list.setAttribute("role", "listbox"); list.setAttribute("aria-label", "Suggestions");
  layer.append(body); view.append(layer, area, list); root.append(view, said); parent.append(root);

  // rows: the element of each line, drawn: its HTML; starts: the offset of each line; pairs: the closing signs that the pane wrote
  const rows = [], drawn = [], state = {text: null, starts: [], tokens: [], colors: [], problems: [], hits: [], blocks: new Map(), row: null, line: -1, over: -1, leaving: false, typing: false, pairs: [], hint: null, chosen: -1};
  const lineOf = (at) => lastOf(state.starts.length, (n) => state.starts[n] <= at), endOf = (line) => (state.starts[line + 1] ?? state.text.length + 1) - 1;
  const at = ([line, column]) => { const own = Math.min(line, rows.length - 1); return Math.min(state.starts[own] + column, endOf(own)); };
  const head = () => (area.selectionDirection === "backward" ? area.selectionStart : area.selectionEnd);
  /** The layer goes where the textarea is. Only the lines in view get their numbers: a new line at the top of a long text does not draw every number again. */
  function follow() {
    if (layer.scrollTop !== area.scrollTop) layer.scrollTop = area.scrollTop;
    const {top, bottom} = area.getBoundingClientRect(), first = Math.max(0, lastOf(rows.length, (n) => rows[n].getBoundingClientRect().top <= top));
    let end = first;
    while (end < rows.length && rows[end].getBoundingClientRect().top < bottom) end++;
    for (let n = first; n < end; n++) if (rows[n].dataset.n !== String(n + 1)) rows[n].dataset.n = n + 1;
  }

  // ---------- the layer ----------
  /** The colors of the text: a block string of a known language has the colors of that language between its marks. */
  function colorsOf(tokens) {
    const blocks = new Map(), out = [];
    for (const {kind, from, to, lang, inside} of tokens) {
      const cls = COLOR[kind];
      if (!cls) continue;
      if (!inside || !lang || !hljs?.getLanguage(lang)) { out.push({from, to, cls}); continue; }
      const code = state.text.slice(inside.from, inside.to), key = `${lang}\n${code}`;
      let own = blocks.get(key) ?? state.blocks.get(key);
      // a language that gives back another text would move the letters: its block keeps one color
      if (!own) { const {out: ranges, size} = rangesOf(hljs.highlight(code, {language: lang, ignoreIllegals: true}).value); own = size === code.length ? ranges : [{from: 0, to: code.length, cls}]; }
      blocks.set(key, own);
      out.push({from, to: inside.from, cls}, ...own.map((it) => ({from: inside.from + it.from, to: inside.from + it.to, cls: it.cls})), {from: inside.to, to, cls});
    }
    state.blocks = blocks; // only the blocks of this text stay
    return out;
  }
  /** Draw the lines whose HTML is not on the page yet. */
  function draw() {
    const layers = ["error", "warning"].map((kind) => state.problems.filter((it) => it.severity === kind).map(({from, to}) => ({from, to, cls: `d2e-${kind}`})).sort((a, b) => a.from - b.from)).concat([state.hits, state.colors]).filter((it) => it.length).map(along);
    const {starts} = state;
    for (let n = 0; n < rows.length; n++) {
      const from = starts[n], to = endOf(n), html = nest(state.text, from, to, layers.map((it) => it(from, to)));
      if (html !== drawn[n]) { drawn[n] = html; rows[n].innerHTML = html; }
    }
  }
  /** Take the text of the textarea, whoever changed it. False when it is the same text. */
  function take() {
    if (area.value.includes("\0")) { // the HTML parser drops U+0000, and the letters after it would stand at other places than in the textarea
      const [a, b] = [area.selectionStart, area.selectionEnd].map((place) => bare(area.value.slice(0, place)).length);
      area.value = bare(area.value);
      area.setSelectionRange(a, b);
    }
    const next = area.value, old = state.text;
    if (next === old) return false;
    const edit = differ(old ?? "", next), shift = next.length - (old ?? "").length, first = old === null ? -1 : lineOf(edit.from), starts = [0];
    for (let n = next.indexOf("\n"); n >= 0; n = next.indexOf("\n", n + 1)) starts.push(n + 1);
    // the problems and the closing signs keep their places until the next check
    const tail = (place) => (place >= edit.old ? place + shift : Math.min(place, edit.from)), left = (place) => (place <= edit.from ? place : tail(place));
    state.problems = state.problems.map((it) => ({...it, from: tail(it.from), to: Math.max(left(it.to), tail(it.from))})).filter((it) => it.from < it.to || it.empty);
    state.pairs = state.pairs.filter((place) => place < edit.from || place >= edit.old).map(tail).filter((place) => ")]}\"'".includes(next[place] ?? "?"));
    Object.assign(state, {text: next, starts, tokens: tokenize(next)});
    state.colors = colorsOf(state.tokens);
    // the rows after the edit stay with their lines: a new line is one new row, not a new text for each row under it
    const grow = starts.length - rows.length;
    if (grow > 0) {
      const fresh = Array.from({length: grow}, () => make("div", {className: "d2e-line"})), place = rows[first + 1] ?? null;
      for (const row of fresh) body.insertBefore(row, place);
      rows.splice(first + 1, 0, ...fresh); drawn.splice(first + 1, 0, ...fresh.map(() => ""));
    } else if (grow < 0) { for (const row of rows.splice(first + 1, -grow)) row.remove(); drawn.splice(first + 1, -grow); }
    if (grow) root.style.setProperty("--d2e-digits", Math.max(2, String(rows.length).length));
    state.hits = sameWords(next, area.selectionStart, area.selectionEnd);
    draw();
    flag();
    current();
    follow();
    return true;
  }
  /** What follows the cursor: its line, the other places of the selected word, the problem of its line. */
  function current() {
    const hits = area.selectionStart === area.selectionEnd ? [] : sameWords(state.text, area.selectionStart, area.selectionEnd), line = lineOf(head()), row = rows[line];
    if (hits.length !== state.hits.length || hits.some((it, n) => it.from !== state.hits[n].from || it.to !== state.hits[n].to)) { state.hits = hits; draw(); }
    if (row !== state.row) { state.row?.classList.remove("on"); row.classList.add("on"); state.row = row; }
    state.line = line;
    tell();
  }
  /** The signs of the problems beside the numbers. */
  function flag() {
    for (const row of body.querySelectorAll(":scope > .error, :scope > .warning")) row.classList.remove("error", "warning");
    for (const {from, severity} of state.problems) rows[lineOf(from)].classList.add(severity);
    area.setAttribute("aria-invalid", String(state.problems.some((it) => it.severity === "error")));
  }
  /** The problems of the line under the mouse, or else of the cursor's line, in words under the text. */
  function tell() {
    const line = state.over < 0 ? state.line : state.over, own = state.problems.filter((it) => lineOf(it.from) <= line && line <= lineOf(it.to)).map((it) => [it.severity, `${it.severity === "error" ? "Error" : "Warning"}, line ${lineOf(it.from) + 1}: ${it.message}`]);
    if (own.map(([, words]) => words).join("\n") === [...said.children].map((it) => it.textContent).join("\n")) return;
    said.replaceChildren(...own.map(([className, textContent]) => make("p", {className, textContent})));
    if (state.over < 0 && document.activeElement === area) reveal(head()); // the words take some rows of the text away
  }

  // ---------- places on the screen ----------
  /** The box of the character at an offset; at the end of a line, a box with no width after its last character. */
  function placeOf(offset) {
    const line = lineOf(offset), row = rows[line], own = offset - state.starts[line], length = endOf(line) - state.starts[line], from = Math.max(0, Math.min(own, length - 1)), box = row.getBoundingClientRect();
    if (!length) { const left = box.left + parseFloat(getComputedStyle(row).paddingLeft); return new DOMRect(left, box.top, 0, box.height); }
    const texts = document.createTreeWalker(row, NodeFilter.SHOW_TEXT), range = document.createRange();
    let node = texts.nextNode(), before = 0;
    while (before + node.length <= from) { before += node.length; node = texts.nextNode(); }
    range.setStart(node, from - before); range.setEnd(node, from - before + 1);
    const char = [...range.getClientRects()].at(-1) ?? box;
    return own < length ? char : new DOMRect(char.right, char.top, 0, char.height);
  }
  /** Bring an offset into view: only as far as needed, or to the middle. */
  function reveal(offset, middle = false) {
    follow();
    const place = placeOf(offset), box = area.getBoundingClientRect();
    if (middle) area.scrollTop += place.top - box.top - (box.height - place.height) / 2;
    else if (place.top < box.top + 4) area.scrollTop -= box.top + 4 - place.top; else if (place.bottom > box.bottom - 4) area.scrollTop += place.bottom - box.bottom + 4;
    follow();
  }

  // ---------- the keys ----------
  /** One edit of the pane, as if typed: the same event, so that every listener of the textarea sees it. */
  function edit(from, to, put, a, b = a) {
    area.setRangeText(put, from, to, "end");
    area.setSelectionRange(a, b);
    area.dispatchEvent(new Event("input", {bubbles: true}));
    reveal(b);
  }
  /** An edit at one place of each selected line. `plan(line)` gives {column, cut, put} or null; the selection stays on its words. */
  function eachLine(plan) {
    const a = area.selectionStart, b = area.selectionEnd, way = area.selectionDirection, first = lineOf(a), last = Math.max(first, lineOf(b) - (b > a && state.starts[lineOf(b)] === b ? 1 : 0)), lines = state.text.slice(state.starts[first], endOf(last)).split("\n"), steps = plan(lines);
    let from = a, to = b;
    const out = lines.map((line, n) => {
      const step = steps[n];
      if (!step) return line;
      const {column, cut = 0, put = ""} = step, place = state.starts[first + n] + column;
      const moved = (offset, old, stay) => (old < place || (stay && old === place) ? offset : offset + put.length - Math.min(cut, old - place));
      from = moved(from, a, a < b); to = moved(to, b, false);
      return line.slice(0, column) + put + line.slice(column + cut);
    });
    if (!steps.some(Boolean)) return;
    edit(state.starts[first], endOf(last), out.join("\n"), from, to);
    if (a < b) area.setSelectionRange(from, to, way);
  }
  const indent = (back) => eachLine((lines) => lines.map((line) => (back ? (/^(?:\t| {1,2})/.test(line) ? {column: 0, cut: /^(?:\t| {1,2})/.exec(line)[0].length} : null) : line.trim() || lines.length === 1 ? {column: 0, put: "  "} : null)));
  const comment = () => eachLine((lines) => {
    const full = lines.filter((line) => line.trim()), of = full.length ? full : lines, off = of.every((line) => /^\s*#/.test(line)), column = Math.min(...of.map((line) => /^\s*/.exec(line)[0].length));
    return lines.map((line) => (!of.includes(line) ? null : off ? {column: line.indexOf("#"), cut: /# ?/.exec(line)[0].length} : {column, put: "# "}));
  });
  function newLine() {
    const a = area.selectionStart, b = area.selectionEnd, before = state.text.slice(state.starts[lineOf(a)], a), space = /^[^\S\n]*/.exec(before)[0], opens = /\{\s*$/.test(before), put = `\n${space}${opens ? "  " : ""}`;
    edit(a, b, opens && state.text[b] === "}" ? `${put}\n${space}` : put, a + put.length);
  }

  // beforeinput also sees a phone keyboard, which sends no key name; a text that an IME composes goes by untouched
  on(area, "beforeinput", (event) => {
    if (event.defaultPrevented) return;
    const {inputType: type, data: key} = event, a = area.selectionStart, b = area.selectionEnd, next = state.text[b] ?? "";
    if (type === "historyUndo" || type === "historyRedo") {
      event.preventDefault();
      if (document.activeElement === area) (type === "historyUndo" ? undo : redo)?.(); // the browser has one history for the whole page: ⌘Z in another text can arrive here when that text has nothing left to undo
      return;
    }
    if (event.isComposing) return;
    if (type === "deleteContentBackward" && a === b && state.pairs.includes(b) && PAIRS[state.text[a - 1]] === next) { event.preventDefault(); return edit(a - 1, a + 1, "", a - 1); }
    if (type !== "insertText" || key?.length !== 1) return;
    if (a === b && next === key && state.pairs.includes(b)) { event.preventDefault(); state.pairs = state.pairs.filter((place) => place !== b); area.setSelectionRange(b + 1, b + 1); return current(); } // typed over
    if (key === "}" && a === b) {
      const line = lineOf(a), step = /^\s*?(\t| {1,2})$/.exec(state.text.slice(state.starts[line], a))?.[1];
      if (step && !state.text.slice(a, endOf(line)).trim()) { event.preventDefault(); return edit(a - step.length, a, "}", a - step.length + 1); }
    }
    const close = PAIRS[key];
    if (!close) return;
    if (a < b) { event.preventDefault(); return edit(a, b, key + state.text.slice(a, b) + close, a + 1, b + 1); }
    if (!/^[\s)\]};:,]?$/.test(next) || (key === close && /[\p{L}\p{N}_"'\\]/u.test(state.text[a - 1] ?? ""))) return; // the ' of "don't" stands alone
    event.preventDefault();
    edit(a, a, key + close, a + 1);
    state.pairs.push(a + 1);
  });
  on(area, "keydown", (event) => {
    // after Escape the next Tab moves the focus, so the keyboard can leave the text; an Escape that closes the list does not count
    const leaving = state.leaving && event.key === "Tab";
    if (event.key !== "Shift") state.leaving = event.key === "Escape" && list.hidden;
    if (event.defaultPrevented) return hide(); // Vim took the key
    if (event.isComposing || listKey(event)) return;
    state.typing = !event.metaKey && !event.ctrlKey && /^(.|Backspace|Unidentified)$/su.test(event.key); // an edit that Vim makes in Normal mode comes without a key here, and opens no list
    const mod = mac ? event.metaKey : event.ctrlKey, key = event.key.charCodeAt(0) > 127 ? event.code.replace("Key", "").toLowerCase() : event.key.toLowerCase(); // on a Cyrillic layout the key has no Latin name
    if (mod && !event.altKey && (key === "z" || (key === "y" && !mac))) { event.preventDefault(); return void (key === "y" || event.shiftKey ? redo : undo)?.(); }
    if (mod && !event.altKey && key === "/") { event.preventDefault(); return comment(); }
    if (leaving || event.metaKey || event.ctrlKey || event.altKey) return;
    if (key === "tab") { event.preventDefault(); indent(event.shiftKey); } else if (key === "enter") { event.preventDefault(); newLine(); }
  });
  on(root, "keydown", (event) => { if (event.key === "Escape" || (event.ctrlKey && event.key !== "Control")) setTimeout(hide); }, true); // also when Vim takes the key: Ctrl+[ is its Esc
  on(area, "input", (event) => {
    const {typing} = state;
    state.typing = false;
    if (!take()) return;
    change(state.text);
    if (!typing) hide(); else if (event.inputType === "insertText" || (event.inputType === "deleteContentBackward" && !list.hidden)) offer(); else hide();
  });
  const size = new ResizeObserver(follow);
  size.observe(area); // a pane that comes into view, or grows, shows more lines
  on(area, "scroll", () => { follow(); if (state.hint && area.scrollTop !== state.hint.top) hide(); }); // the scroll that typing itself made leaves the list open
  on(document, "selectionchange", () => {
    if (area.value !== state.text) return; // a text that has no input event yet: the event brings both
    if (state.hint && (area.selectionStart !== area.selectionEnd || area.selectionEnd !== state.hint.at)) hide();
    current();
  });
  on(area, "pointermove", (event) => { const over = lineAt(event.clientY); if (over !== state.over) { state.over = state.problems.some((it) => lineOf(it.from) <= over && over <= lineOf(it.to)) ? over : -1; tell(); } });
  on(root, "pointerleave", () => { state.over = -1; tell(); }); // the words under the text can come under the mouse: they stay then

  // ---------- the list of what fits at the cursor ----------
  function hide() { state.hint = null; list.hidden = true; area.removeAttribute("aria-activedescendant"); }
  function choose(n) {
    state.chosen = n;
    [...list.children].forEach((it, own) => it.setAttribute("aria-selected", String(own === n)));
    if (n < 0) return area.removeAttribute("aria-activedescendant");
    area.setAttribute("aria-activedescendant", list.children[n].id);
    list.children[n].scrollIntoView({block: "nearest"});
  }
  function offer() {
    const place = area.selectionEnd, hint = area.selectionStart === place ? hints(state.text, state.tokens, place) : null;
    if (!hint) return hide();
    state.hint = {...hint, at: place};
    list.replaceChildren(...hint.list.map((word, n) => { const it = make("li", {textContent: word, id: `${list.id}-${n}`}); it.setAttribute("role", "option"); return it; }));
    list.hidden = false;
    reveal(place);
    state.hint.top = area.scrollTop;
    const word = placeOf(hint.from), box = view.getBoundingClientRect(), under = box.bottom - word.bottom, high = list.offsetHeight;
    list.style.left = `${Math.max(4, Math.min(word.left - box.left - 12, box.width - list.offsetWidth - 4))}px`;
    list.style.top = `${under >= high + 4 || under >= word.top - box.top ? word.bottom - box.top + 2 : Math.max(0, word.top - box.top - high - 2)}px`;
    choose(hint.sure ? 0 : -1); // where a new name can stand, nothing is chosen: Enter ends the line there
  }
  function accept(n) { const {from, at: to, list: words} = state.hint, word = words[n]; hide(); edit(from, to, word, from + word.length); }
  /** True when the key was for the list. */
  function listKey(event) {
    if (list.hidden || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return false;
    const count = list.children.length, {key} = event;
    if (key === "ArrowDown") choose((state.chosen + 1) % count); else if (key === "ArrowUp") choose((Math.max(state.chosen, 0) - 1 + count) % count);
    else if (key === "Tab" || (key === "Enter" && state.chosen >= 0)) accept(Math.max(0, state.chosen)); else if (key === "Escape") { hide(); event.stopPropagation(); } else { if (key === "Enter") hide(); return false; }
    event.preventDefault();
    return true;
  }
  on(list, "pointerdown", (event) => { event.preventDefault(); const n = [...list.children].indexOf(event.target.closest("li")); if (n >= 0) accept(n); }); // the text keeps the focus
  on(area, "blur", hide);

  /** The line at a height of the window, -1 beside the lines. */
  function lineAt(y) { follow(); const n = lastOf(rows.length, (it) => rows[it].getBoundingClientRect().top <= y); return n >= 0 && y < rows[n].getBoundingClientRect().bottom ? n : -1; }

  area.value = text;
  area.setSelectionRange(0, 0);
  take();

  return Object.freeze({
    /** The textarea, for Vim and for the focus; the box around the lines, which grows with the text: observe its size. */
    area, body,
    /** A new last line. The cursor stays. */
    append(line) {
      const end = state.text.length, a = area.selectionStart, b = area.selectionEnd, way = area.selectionDirection;
      area.setRangeText(`${end && !state.text.endsWith("\n") ? "\n" : ""}${line}\n`, end, end);
      area.setSelectionRange(a, b, way);
      hide(); take(); change(state.text);
    },
    undo: () => undo?.(), redo: () => redo?.(),
    /** The pane leaves the page, and no listener of it stays. */
    destroy() { ended.abort(); size.disconnect(); root.remove(); },
    /** [{from: [line, column], to, message, severity}], severity "error" (when missing) or "warning". An item with no place is left out. */
    problems(items) {
      state.problems = items.filter((it) => it.from).map(({from, to, message, severity = "error"}) => {
        const a = at(from), b = Math.max(a, at(to ?? from)), line = lineOf(a);
        // a place with no width gets one character, so that the eye finds it
        return {severity: severity === "error" ? "error" : "warning", message, from: a === b && a === endOf(line) && a > state.starts[line] ? a - 1 : a, to: a === b ? Math.min(a + 1, endOf(line)) : b, empty: state.starts[line] === endOf(line)};
      });
      draw(); flag(); tell();
    },
    /** Select a range, take the focus, and bring the start of the range to the middle. */
    select(from, to) { const a = at(from); area.focus({preventScroll: true}); area.setSelectionRange(a, Math.max(a, at(to))); hide(); current(); reveal(a, true); },
    /** The whole text anew. The cursor goes to the end of the first stretch that changed; the same text changes nothing. */
    replace(next) {
      const old = state.text, top = area.scrollTop;
      area.value = bare(next);
      if (area.value === old) return;
      const place = firstChange(old, area.value);
      area.setSelectionRange(place, place);
      hide(); state.pairs = []; take();
      area.scrollTop = top; follow();
      if (document.activeElement === area) reveal(place);
      change(state.text);
    },
    /** The line of the cursor, or of the moving end of the selection. */
    cursorLine: () => lineOf(head()),
    lineAt,
    /** The box of a line in the window, all its wrapped rows; null for a line that is not there or not shown. */
    lineBox(line) { follow(); const box = rows[line]?.getBoundingClientRect(); return box?.height ? box : null; },
    /** True when the text is higher than its pane. */
    get overflows() { return area.scrollHeight > area.clientHeight + 1; },
    /** True while the list of suggestions is open: Escape, Tab, Enter and the arrows are its keys. */
    get suggesting() { return !list.hidden; },
  });
}
