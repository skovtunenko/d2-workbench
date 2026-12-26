// The D2 text editor of the studio: a transparent <textarea> over a highlighted copy of its text. It has no import: the page loads it
// from a blob, and what it needs from outside comes in as arguments. Pure text logic first, then the pane.

// The word list is that of the official grammar, https://github.com/d2lang/d2-vscode, plus the words of D2 0.12.
const STYLES = ["3d", "animated", "bold", "border-radius", "double-border", "fill", "fill-pattern", "filled", "font", "font-color", "font-size", "italic", "multiple", "opacity", "shadow", "stroke", "stroke-dash", "stroke-width", "text-transform", "underline"];
const KEYS = ["annotation", "class", "classes", "constraint", "direction", "height", "horizontal-gap", "icon", "label", "layers", "layout", "left", "link", "near", "scenarios", "shape", "source-arrowhead", "steps", "style", "target-arrowhead", "tooltip", "top", "vars", "vertical-gap", "width"];
const WORDS = new Set([...STYLES, ...KEYS, "columns", "rows"]);
const sticky = (source) => new RegExp(source, "my");
const SPACE = sticky("[^\\S\\n]+"), BLOCK = sticky("(\\|+)([^\\w\\s|]*)([\\w+#-]*)(?=\\s|$)"), QUOTED = sticky(`"(?:[^"\\\\\\n]|\\\\.)*"?|'(?:[^'\\n]|'')*'?`), VARIABLE = sticky("\\$\\{[^}\\n]*\\}?|\\.{0,3}@[^\\s;{}]+"),
  ARROW = sticky("<->|<-+|-+>|--+"), HEX = sticky("#(?:[\\da-fA-F]{8}|[\\da-fA-F]{6}|[\\da-fA-F]{3,4})(?![\\w-])"), ATOM = sticky("(?:true|false|null|-?\\d+(?:\\.\\d+)?)(?=[^\\S\\n]*(?:[;}#]|$))"), VALUE = sticky("[^\\s;{}[\\]]+"), NAME = sticky(`(?:[^\\s:;.{}[\\]()"'<-]|-(?![->]))+`);

export function tokenize(text) {
  const out = [], end = text.length;
  let at = 0, afterColon = false, atLineStart = true;
  const match = (regex) => { regex.lastIndex = at; return regex.exec(text)?.[0].length ?? 0; };
  const add = (kind, to) => { out.push({kind, from: at, to}); at = to; };
  while (at < end) {
    const char = text[at];
    if (char === "\n") { at++; afterColon = false; atLineStart = true; continue; }
    let size = match(SPACE);
    if (size) { at += size; continue; }
    const first = atLineStart, before = out.at(-1);
    atLineStart = false;
    if (char === "#") {
      const rightAfterColon = afterColon && before.kind === "punctuation" && text[before.from] === ":";
      if (rightAfterColon && (size = match(HEX))) { add("atom", at + size); continue; }
      const stop = text.indexOf("\n", at);
      add("comment", stop < 0 ? end : stop);
    } else if (first && text.startsWith('"""', at)) {
      const stop = text.indexOf('"""', at + 3);
      add("comment", stop < 0 ? end : stop + 3);
    } else if (char === "|" && (size = match(BLOCK))) {
      const [, bars, sign, lang] = /^(\|+)([^\w\s|]*)(.*)$/.exec(text.slice(at, at + size)), closingMark = `${(bars + sign).slice(1)}|`, from = at + size, stop = text.indexOf(closingMark, from), to = stop < 0 ? end : stop;
      add("string", stop < 0 ? end : stop + closingMark.length);
      Object.assign(out.at(-1), {lang, inside: {from, to}});
    } else if ((char === '"' || char === "'") && (size = match(QUOTED))) add("string", at + size);
    else if ((char === "$" || char === "." || char === "@") && (size = match(VARIABLE))) add("variableName.special", at + size);
    else if (!afterColon && (char === "<" || char === "-") && (size = match(ARROW))) add("operator", at + size);
    else if ("{};[]".includes(char) || (!afterColon && "()".includes(char))) { afterColon = false; add("bracket", at + 1); }
    else if (char === ":") { afterColon = true; add("punctuation", at + 1); }
    else if (char === ".") add("punctuation", at + 1);
    else if (afterColon) {
      if (before.kind === "text" || before.kind === "value") before.to = at += match(VALUE) || 1;
      else if ((size = match(ATOM))) add("atom", at + size);
      else add(out.at(-2)?.kind === "keyword" ? "value" : "text", at + (match(VALUE) || 1));
    }
    else if ((size = match(NAME))) add(WORDS.has(text.slice(at, at + size).toLowerCase()) ? "keyword" : "propertyName", at + size);
    else at++;
  }
  return out;
}

export function differ(old, next) {
  const least = Math.min(old.length, next.length);
  let from = 0, back = 0;
  while (from < least && old.charCodeAt(from) === next.charCodeAt(from)) from++;
  while (back < least - from && old.charCodeAt(old.length - 1 - back) === next.charCodeAt(next.length - 1 - back)) back++;
  return {from, old: old.length - back, next: next.length - back};
}
export function firstChange(old, next) {
  const all = differ(old, next), start = old.lastIndexOf("\n", all.from - 1) + 1, was = old.slice(start, all.old).split("\n"), now = next.slice(start, all.next).split("\n");
  for (let sum = 1; sum < Math.min(was.length + now.length, 400); sum++) for (let i = Math.max(0, sum - now.length + 1); i <= sum && i < was.length; i++) {
    const j = sum - i;
    const bothHaveLine = was[i] === now[j] && was[i].trim();
    if (!bothHaveLine) continue;
    const a = was.slice(0, i).map((line) => `${line}\n`).join(""), b = now.slice(0, j).map((line) => `${line}\n`).join(""), place = differ(a, b);
    if (a !== b) return start + place.next;
  }
  return all.next;
}
const WORDY = "\\p{L}\\p{N}_", EDGE = new RegExp(`^[${WORDY}"'](?:.*[${WORDY}"'])?$`, "u");
export function sameWords(text, from, to) {
  const word = text.slice(from, to);
  if (word.length > 200 || !EDGE.test(word)) return [];
  const all = [...text.matchAll(new RegExp(`(?<![${WORDY}]|[${WORDY}]-)${word.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&")}(?![${WORDY}]|-[${WORDY}])`, "gu"))].map(({index}) => index);
  return all.includes(from) ? all.filter((at) => at !== from).map((at) => ({from: at, to: at + word.length, cls: "d2e-match"})) : [];
}

const SHAPES = ["rectangle", "square", "page", "parallelogram", "document", "cylinder", "queue", "package", "step", "callout", "stored-data", "person", "c4-person", "diamond", "oval", "circle", "hexagon", "cloud", "text", "code", "class", "sql-table", "image", "port", "sequence-diagram-checkpoint", "edge-group", "actor-group", "actor"];
const HEADS = ["triangle", "arrow", "diamond", "circle", "box", "cross", "cf-one", "cf-many", "cf-one-required", "cf-many-required", "none"];
const NEAR = ["top-left", "top-center", "top-right", "center-left", "center-right", "bottom-left", "bottom-center", "bottom-right"];
const AROUND = [...NEAR, "center-center", ...["outside", "border"].flatMap((place) => [["top", "bottom"], ["left", "right"]].flatMap((sides, n) => sides.flatMap((side) => (n ? ["top", "center", "bottom"] : ["left", "center", "right"]).map((end) => `${place}-${side}-${end}`))))];
const VALUES = {direction: ["right", "down", "left", "up"], layout: ["auto", "hierarchical", "orthogonal", "grid", "cycle", "sequence"], "fill-pattern": ["none", "dots", "lines", "grain", "paper"], "text-transform": ["none", "uppercase", "lowercase", "capitalize"], font: ["default", "mono"], constraint: ["primary-key", "foreign-key", "unique"],
  ...Object.fromEntries(["3d", "animated", "bold", "double-border", "filled", "italic", "multiple", "shadow", "underline"].map((key) => [key, ["true", "false"]]))};
export function hints(text, tokens, at) {
  const word = /[^\s:;.{}[\]()"'<>|#]*$/.exec(text.slice(Math.max(0, at - 80), at))[0], from = at - word.length;
  if (tokens.some((it) => it.from < at && at <= it.to && (it.kind === "string" || it.kind === "comment"))) return null;
  const enclosingPaths = [], ids = new Set();
  let statementPath = [], last = 0, value = false, arrow = false, name = null;
  const begin = () => { statementPath = []; value = arrow = false; };
  const named = () => { if (name && !(name.from <= from && from <= name.to)) ids.add(text.slice(name.from, name.to)); name = null; };
  tokens.forEach((it) => {
    const gap = text.slice(last, it.from), part = text.slice(it.from, it.to), before = it.from < from;
    const isNextWordOfName = name && it.kind === "propertyName" && /^ +$/.test(gap);
    if (isNextWordOfName) name.to = it.to;
    else { named(); if (it.kind === "propertyName" && part !== "_") name = {from: it.from, to: it.to}; }
    if (!before) return;
    if (gap.includes("\n")) begin();
    last = it.to;
    if (part === "{") { enclosingPaths.push(statementPath); begin(); } else if (part === "}") { enclosingPaths.pop(); begin(); } else if (part === ";") begin(); else if (part === ":") value = true;
    else if (it.kind === "operator") { statementPath = []; arrow = true; } else if (!value && /^(?:keyword|propertyName|string)$/.test(it.kind)) statementPath.push(part);
  });
  named();
  if (text.slice(last, from).includes("\n")) begin();
  const scope = [...enclosingPaths.flat(), ...statementPath], key = statementPath.at(-1), headed = scope.some((it) => it.endsWith("-arrowhead"));
  let list, sure = true;
  if (value) {
    if (!/:\s*$/.test(text.slice(last - 1, from))) return null;
    list = key === "shape" ? (headed ? HEADS : SHAPES) : key === "near" ? (scope.includes("label") || scope.includes("icon") ? AROUND : [...NEAR, ...ids]) : VALUES[key];
  } else if (text[from - 1] === ".") { sure = key === "style"; list = sure ? STYLES : [...ids, ...KEYS]; }
  else if (!statementPath.length && !arrow && enclosingPaths.at(-1)?.at(-1) === "style") list = STYLES;
  else { sure = false; list = arrow ? [...ids] : [...ids, ...KEYS]; }
  if (!list || (!sure && word.length < (text[from - 1] === "." ? 1 : 2))) return null;
  const low = word.toLowerCase(), fits = [...new Set(list)].filter((it) => it !== word && it.toLowerCase().startsWith(low));
  return fits.length ? {from, list: fits, sure: sure && word !== "" && !list.includes(word)} : null;
}

const OPENING = {"}": "{", "]": "[", ")": "("};
export function pairAt(text, tokens, at) {
  const near = [at - 1, at].filter((place) => /[{}[\]()]/.test(text[place] ?? "")), open = [], pairs = [];
  if (!near.length) return [];
  for (const {kind, from} of tokens) {
    if (kind !== "bracket") continue;
    if ("{[(".includes(text[from])) open.push(from);
    else if (open.length && text[open.at(-1)] === OPENING[text[from]]) pairs.push([open.pop(), from]);
  }
  const own = near.flatMap((place) => pairs.filter((pair) => pair.includes(place)))[0] ?? [];
  return own.map((from) => ({from, to: from + 1, cls: "d2e-pair"}));
}

const SHAPE_ICONS = {cylinder: "database", queue: "database", "stored-data": "database", person: "user", "c4-person": "user", circle: "circle", oval: "circle", diamond: "diamond", hexagon: "hexagon", cloud: "cloud", page: "page", document: "page", package: "package", text: "type", code: "md-code", class: "md-table", "sql-table": "md-table", image: "image", callout: "note"};
const SETTING_ICONS = {vars: "adjust", classes: "theme", layers: "layers", scenarios: "layers", steps: "layers"};
const nameOf = (part) => part.replace(/^(["'])(.*)\1$/s, "$2");
function statementsOf(text, tokens) {
  const all = [], parents = [];
  let own = null, last = 0, listDepth = 0;
  for (const {kind, from, to, lang, inside} of tokens) {
    const part = text.slice(from, to), sign = kind === "bracket" ? part : "";
    if (!listDepth && text.slice(last, from).includes("\n")) own = null;
    last = to;
    if (kind === "comment") continue;
    if (sign === "]") { listDepth = Math.max(0, listDepth - 1); continue; }
    if (listDepth) { if (sign === "[") listDepth++; continue; }
    if (sign === ";" || sign === "}") { if (sign === "}") parents.pop(); own = null; continue; }
    if (!own) all.push(own = {from, parent: parents.at(-1) ?? null, words: [], startsWithList: sign === "[", isArrow: false, hasValue: false, value: "", lang: null, shape: "", className: "", isGroup: false});
    if (sign === "{") { parents.push(own); own = null; } else if (sign === "[") listDepth++;
    else if (kind === "operator") own.isArrow = true;
    else if (part === ":") own.hasValue = true;
    else if (own.hasValue) { own.value ||= nameOf(part); if (inside) own.lang = lang || "md"; }
    else if (kind !== "bracket" && kind !== "punctuation") own.words.push({kind, name: nameOf(part)});
  }
  return all;
}
export function statementIcons(text, tokens) {
  const all = statementsOf(text, tokens), shapeOfClass = new Map();
  const settingOf = ({words}) => words.find(({kind}) => kind === "keyword")?.name.toLowerCase(), isBoards = (it) => it !== null && SETTING_ICONS[settingOf(it)] === "layers";
  const drawsInside = (it) => it === null || (!it.isArrow && (!settingOf(it) || isBoards(it)) && drawsInside(it.parent));
  const isBlock = (it) => !settingOf(it) && !it.isArrow && (it.startsWithList || (it.words.length > 0 && it.words.every(({kind, name}) => kind !== "variableName.special" && !/^[*&!]/.test(name)))) && !isBoards(it.parent);
  for (const it of all) {
    if (!it.parent) continue;
    const setting = it.words.length === 1 ? settingOf(it) : "";
    if (setting === "shape") it.parent.shape = it.value.toLowerCase().replace("_", "-"); else if (setting === "class") it.parent.className = it.value;
    if (it.isArrow || isBlock(it)) it.parent.isGroup = true;
  }
  for (const it of all) if (it.parent && settingOf(it.parent) === "classes") shapeOfClass.set(it.words[0]?.name, it.shape);
  return all.filter((it) => drawsInside(it.parent)).flatMap((it) => {
    const setting = it.words[0]?.kind === "keyword" ? SETTING_ICONS[settingOf(it)] : null, shape = it.shape || shapeOfClass.get(it.className);
    const icon = setting ?? (isBoards(it.parent) ? "layers" : settingOf(it) ? null : it.isArrow ? "arrow" : !isBlock(it) ? null
      : SHAPE_ICONS[shape] ?? (it.lang ? (/^(?:md|markdown|latex|tex)$/.test(it.lang) ? "type" : "md-code") : it.isGroup ? "group" : "block"));
    return icon ? [{from: it.from, icon}] : [];
  });
}

const COLOR = {propertyName: "d2e-name", keyword: "d2e-key", operator: "d2e-op", string: "d2e-str", text: "d2e-str", value: "d2e-val", "variableName.special": "d2e-val", atom: "d2e-num", comment: "d2e-com", punctuation: "d2e-soft", bracket: "d2e-soft"};
const PAIRS = {"(": ")", "[": "]", "{": "}", '"': '"', "'": "'"}, ESCAPES = {"&": "&amp;", "<": "&lt;", ">": "&gt;"};
const escapeHtml = (text) => text.replace(/[&<>]/g, (char) => ESCAPES[char]);
const CSS_TEXT = `
.d2e { position: relative; display: flex; flex-direction: column; height: 100%; font: 14px/1.5 ui-monospace, "SF Mono", Menlo, Consolas, monospace; color: var(--ink); --d2e-icons: 0px; --d2e-ruler: 14px; --d2e-pad: calc(var(--d2e-digits, 2) * 1ch + 30px + var(--d2e-icons)); }
.d2e.icons { --d2e-icons: 20px; }
.d2e:focus-within { outline: 2px solid var(--accent); outline-offset: -2px; }
.d2e-view { position: relative; flex: 1; min-height: 0; }
.d2e-layer, .d2e textarea { position: absolute; inset: 0 var(--d2e-ruler) 0 0; box-sizing: border-box; width: calc(100% - var(--d2e-ruler)); height: 100%; margin: 0; border: 0; scrollbar-width: none; }
.d2e-layer { overflow: hidden; pointer-events: none; user-select: none; }
.d2e-lines { padding: 4px 0; }
.d2e textarea { display: block; min-height: 0; max-height: none; padding: 4px 10px 4px var(--d2e-pad); resize: none; overflow: hidden auto; background: transparent; outline: none; border-radius: 0; box-shadow: none; color: transparent; caret-color: var(--ink); font: inherit; }
.d2e textarea::selection { background: color-mix(in srgb, var(--accent) 25%, transparent); color: transparent; }
.d2e-line, .d2e textarea { white-space: pre-wrap; overflow-wrap: break-word; word-break: normal; tab-size: 4; font-variant-ligatures: none; font-kerning: none; letter-spacing: 0; word-spacing: 0; text-indent: 0; text-align: left; }
.d2e-line { position: relative; min-height: 1.5em; padding: 0 10px 0 var(--d2e-pad); }
.d2e-line::before { content: attr(data-n); position: absolute; left: 0; width: calc(var(--d2e-pad) - 12px - var(--d2e-icons)); text-align: right; color: var(--soft); }
.d2e-line.on { background: color-mix(in srgb, var(--accent) 9%, transparent); }
.d2e-line.on::before { color: var(--ink); font-weight: 600; }
.d2e-line.error::after, .d2e-line.warning::after { content: "●"; position: absolute; left: 5px; top: 0; font-size: var(--t0); line-height: 1.9; color: var(--bad); }
.d2e-line.warning:not(.error)::after { content: "▲"; color: var(--warn); }
.d2e :is(.d2e-name, .d2e-deep0, .hljs-keyword, .hljs-section) { color: var(--code-name); }
.d2e :is(.d2e-key, .d2e-deep1, .hljs-attr, .hljs-attribute, .hljs-bullet, .hljs-link) { color: var(--code-key); }
.d2e :is(.d2e-val, .hljs-built_in, .hljs-type, .hljs-symbol, .hljs-variable) { color: var(--code-value); }
.d2e :is(.d2e-str, .hljs-string, .hljs-regexp, .hljs-code, .hljs-char) { color: var(--code-text); }
.d2e :is(.d2e-num, .d2e-op, .d2e-deep2, .hljs-literal, .hljs-number) { color: var(--code-number); }
.d2e :is(.d2e-soft, .d2e-com, .hljs-comment, .hljs-quote, .hljs-meta) { color: var(--soft); } .d2e :is(.d2e-com, .hljs-comment) { font-style: italic; }
.d2e-name { -webkit-text-stroke: .3px currentColor; } .d2e :is(.d2e-op, .d2e-deep0, .d2e-deep1, .d2e-deep2) { -webkit-text-stroke: .5px currentColor; }
.d2e :is(.hljs-title, .hljs-strong, .hljs-section) { -webkit-text-stroke: .4px currentColor; }
.d2e-error, .d2e-warning { text-decoration: underline wavy var(--bad) 1px; text-underline-offset: 3px; text-decoration-skip-ink: none; } .d2e-warning { text-decoration-color: var(--warn); }
.d2e-match { border-radius: calc(var(--r1) - 3px); background: color-mix(in srgb, var(--accent) 14%, transparent); box-shadow: 0 0 0 1px color-mix(in srgb, var(--accent) 40%, transparent); }
.d2e-pair { border-radius: calc(var(--r1) - 3px); background: color-mix(in srgb, var(--accent) 14%, transparent); box-shadow: 0 0 0 1px var(--accent); }
.d2e-icon { position: absolute; left: calc(var(--d2e-pad) - 25px); top: 0; display: grid; place-items: center; width: 16px; height: 1.5em; color: var(--code-name); } .d2e-icon svg { width: 14px; height: 14px; }
.d2e-icon[data-icon=arrow] { color: var(--code-number); } .d2e-icon:is([data-icon=adjust], [data-icon=theme], [data-icon=layers]) { color: var(--code-key); } .d2e-icon:is([data-icon=type], [data-icon=md-code]) { color: var(--code-text); }
.d2e-ruler { position: absolute; inset: 0 0 0 auto; width: var(--d2e-ruler); cursor: pointer; touch-action: none; }
.d2e-ruler b { position: absolute; left: 0; right: 0; min-height: 8px; background: color-mix(in srgb, var(--ink) 9%, transparent); }
.d2e-ruler i { position: absolute; left: 3px; right: 3px; height: 5px; margin-top: -2px; border-radius: calc(var(--r1) - 3px); background: var(--bad); box-shadow: 0 0 0 1px var(--bg); } .d2e-ruler i.warning { background: var(--warn); }
.d2e-ruler i::before { content: ""; position: absolute; inset: -4px -3px; }
@media (hover: hover) { .d2e-ruler i:hover { scale: 1.25 1.5; } }
@media (forced-colors: active) { .d2e-ruler :is(b, i) { forced-color-adjust: none; } .d2e-ruler b { background: GrayText; opacity: .4; } }
.d2e-say { flex: none; max-height: 40%; overflow: auto; font: var(--t1)/1.45 var(--ui); background: var(--bg); }
.d2e-say p { position: relative; margin: 0; padding: 6px 12px 6px 28px; border-top: 1px solid var(--line); overflow-wrap: anywhere; }
.d2e-say p::before { content: "●" / ""; position: absolute; left: 12px; font-family: var(--mono); color: var(--bad); } .d2e-say p.warning::before { content: "▲" / ""; color: var(--warn); }
.d2e-list { position: absolute; z-index: 2; box-sizing: border-box; min-width: 160px; max-width: calc(100% - 8px); max-height: min(212px, 100%); margin: 0; padding: 4px; overflow: auto; list-style: none; font-size: var(--t2); background: var(--bg); border: 1px solid var(--line); border-radius: var(--r3); box-shadow: var(--float); }
.d2e-list[hidden] { display: none; }
.d2e-list li { padding: 2px 8px; border-radius: var(--r1); cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .d2e-list li:hover { background: color-mix(in srgb, var(--accent) 9%, transparent); }
.d2e-list li[aria-selected=true] { background: var(--accent); color: var(--bg); }`;

const binarySearchLast = (count, test) => { let low = -1, high = count; while (high - low > 1) { const mid = (low + high) >> 1; if (test(mid)) low = mid; else high = mid; } return low; };
function htmlOfLayers(text, from, to, layers, depth = 0) {
  if (depth === layers.length) return escapeHtml(text.slice(from, to));
  let html = "", at = from;
  for (const it of layers[depth]) {
    const a = Math.max(at, it.from), b = Math.min(to, it.to);
    if (a >= b) continue;
    html += `${a > at ? htmlOfLayers(text, at, a, layers, depth + 1) : ""}<span class="${it.cls}">${htmlOfLayers(text, a, b, layers, depth + 1)}</span>`;
    at = b;
  }
  return at < to ? html + htmlOfLayers(text, at, to, layers, depth + 1) : html;
}
function rangesLineByLine(sortedDisjointRanges) {
  let at = 0;
  return (from, to) => {
    while (at < sortedDisjointRanges.length && sortedDisjointRanges[at].to <= from) at++;
    let end = at;
    while (end < sortedDisjointRanges.length && sortedDisjointRanges[end].from < to) end++;
    return sortedDisjointRanges.slice(at, end);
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
export function d2Editor(parent, text, change, {hljs = null, icon = null, undo = null, redo = null} = {}) {
  const make = (tag, props) => Object.assign(document.createElement(tag), props), mac = /Mac|iPhone|iPad/.test(navigator.platform);
  if (!document.getElementById("d2e-css")) document.head.prepend(make("style", {id: "d2e-css", textContent: CSS_TEXT})); // first, so that the page can override it
  const ended = new AbortController(), on = (target, type, run, capture = false) => target.addEventListener(type, run, {capture, signal: ended.signal}), bare = (text) => text.replaceAll("\0", "");
  const root = make("div", {className: icon ? "d2e icons" : "d2e"}), ruler = make("div", {className: "d2e-ruler"}), partInView = make("b"), view = make("div", {className: "d2e-view"}), layer = make("div", {className: "d2e-layer"}), body = make("div", {className: "d2e-lines"}), said = make("div", {className: "d2e-say"}), list = make("ul", {className: "d2e-list", hidden: true, id: `d2e-list-${Math.random().toString(36).slice(2)}`});
  const area = make("textarea", {spellcheck: false, autocomplete: "off", autocapitalize: "off", wrap: "soft"});
  for (const [name, value] of Object.entries({"aria-label": "D2 text", "aria-description": "Escape, then Tab, leaves the text", "aria-autocomplete": "list", "aria-controls": list.id, autocorrect: "off"})) area.setAttribute(name, value);
  layer.setAttribute("aria-hidden", "true"); ruler.setAttribute("aria-hidden", "true"); said.setAttribute("role", "status"); list.setAttribute("role", "listbox"); list.setAttribute("aria-label", "Suggestions");
  layer.append(body); ruler.append(partInView); view.append(layer, area, ruler, list); root.append(view, said); parent.append(root);

  const rows = [], drawnHtml = [], state = {text: null, lineStarts: [], tokens: [], colors: [], icons: new Map(), problems: [], hits: [], blocks: new Map(), row: null, line: -1, over: -1, leaving: false, typing: false, autoClosed: [], hint: null, chosen: -1};
  const lineOf = (at) => binarySearchLast(state.lineStarts.length, (n) => state.lineStarts[n] <= at), endOf = (line) => (state.lineStarts[line + 1] ?? state.text.length + 1) - 1;
  const at = ([line, column]) => { const own = Math.min(line, rows.length - 1); return Math.min(state.lineStarts[own] + column, endOf(own)); };
  const head = () => (area.selectionDirection === "backward" ? area.selectionStart : area.selectionEnd);
  function follow() {
    if (layer.scrollTop !== area.scrollTop) layer.scrollTop = area.scrollTop;
    const {scrollTop, scrollHeight, clientHeight} = area;
    partInView.hidden = !overflows();
    Object.assign(partInView.style, {top: `${scrollTop / scrollHeight * 100}%`, height: `${clientHeight / scrollHeight * 100}%`});
    const {top, bottom} = area.getBoundingClientRect(), first = Math.max(0, binarySearchLast(rows.length, (n) => rows[n].getBoundingClientRect().top <= top));
    let end = first;
    while (end < rows.length && rows[end].getBoundingClientRect().top < bottom) end++;
    for (let n = first; n < end; n++) if (rows[n].dataset.n !== String(n + 1)) rows[n].dataset.n = n + 1;
  }

  const overflows = () => area.scrollHeight > area.clientHeight + 1;
  const middleOfLine = (line) => (rows[line].offsetTop + rows[line].offsetHeight / 2) / layer.scrollHeight;
  const hitsAtCursor = () => (area.selectionStart === area.selectionEnd ? pairAt(state.text, state.tokens, area.selectionEnd) : sameWords(state.text, area.selectionStart, area.selectionEnd));
  function drawRuler() {
    ruler.replaceChildren(partInView, ...state.problems.map((it, n) => { const mark = make("i", {className: it.severity, title: it.message}); mark.dataset.problem = n; mark.style.top = `${middleOfLine(lineOf(it.from)) * 100}%`; return mark; }));
  }
  function iconsOf(tokens) {
    const icons = new Map();
    if (icon) for (const it of statementIcons(state.text, tokens)) { const line = lineOf(it.from); if (!icons.has(line)) icons.set(line, `<i class="d2e-icon" data-icon="${it.icon}">${icon(it.icon)}</i>`); }
    return icons;
  }
  function colorsOf(tokens) {
    const blocks = new Map(), out = [];
    let depth = 0;
    for (const {kind, from, to, lang, inside} of tokens) {
      const sign = kind === "bracket" ? state.text[from] : ";", opens = "{[(".includes(sign), closes = "}])".includes(sign);
      if (closes) depth = Math.max(0, depth - 1);
      const cls = opens || closes ? `d2e-deep${depth % 3}` : COLOR[kind];
      if (opens) depth++;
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
  function draw() {
    const layers = ["error", "warning"].map((kind) => state.problems.filter((it) => it.severity === kind).map(({from, to}) => ({from, to, cls: `d2e-${kind}`})).sort((a, b) => a.from - b.from)).concat([state.hits, state.colors]).filter((it) => it.length).map(rangesLineByLine);
    const {lineStarts} = state;
    for (let n = 0; n < rows.length; n++) {
      const from = lineStarts[n], to = endOf(n), html = (state.icons.get(n) ?? "") + htmlOfLayers(state.text, from, to, layers.map((it) => it(from, to)));
      if (html !== drawnHtml[n]) { drawnHtml[n] = html; rows[n].innerHTML = html; }
    }
  }
  function take() {
    if (area.value.includes("\0")) {
      const [a, b] = [area.selectionStart, area.selectionEnd].map((place) => bare(area.value.slice(0, place)).length);
      area.value = bare(area.value);
      area.setSelectionRange(a, b);
    }
    const next = area.value, old = state.text;
    if (next === old) return false;
    const edit = differ(old ?? "", next), shift = next.length - (old ?? "").length, first = old === null ? -1 : lineOf(edit.from), lineStarts = [0];
    for (let n = next.indexOf("\n"); n >= 0; n = next.indexOf("\n", n + 1)) lineStarts.push(n + 1);
    const tail = (place) => (place >= edit.old ? place + shift : Math.min(place, edit.from)), left = (place) => (place <= edit.from ? place : tail(place));
    state.problems = state.problems.map((it) => ({...it, from: tail(it.from), to: Math.max(left(it.to), tail(it.from))})).filter((it) => it.from < it.to || it.empty);
    state.autoClosed = state.autoClosed.filter((place) => place < edit.from || place >= edit.old).map(tail).filter((place) => ")]}\"'".includes(next[place] ?? "?"));
    Object.assign(state, {text: next, lineStarts, tokens: tokenize(next)});
    state.colors = colorsOf(state.tokens);
    state.icons = iconsOf(state.tokens);
    const grow = lineStarts.length - rows.length;
    if (grow > 0) {
      const fresh = Array.from({length: grow}, () => make("div", {className: "d2e-line"})), place = rows[first + 1] ?? null;
      for (const row of fresh) body.insertBefore(row, place);
      rows.splice(first + 1, 0, ...fresh); drawnHtml.splice(first + 1, 0, ...fresh.map(() => ""));
    } else if (grow < 0) { for (const row of rows.splice(first + 1, -grow)) row.remove(); drawnHtml.splice(first + 1, -grow); }
    if (grow) root.style.setProperty("--d2e-digits", Math.max(2, String(rows.length).length));
    state.hits = hitsAtCursor();
    draw();
    markProblemLines();
    followCursor();
    follow();
    return true;
  }
  function followCursor() {
    const hits = hitsAtCursor(), line = lineOf(head()), row = rows[line];
    if (hits.length !== state.hits.length || hits.some((it, n) => it.from !== state.hits[n].from || it.to !== state.hits[n].to)) { state.hits = hits; draw(); }
    if (row !== state.row) { state.row?.classList.remove("on"); row.classList.add("on"); state.row = row; }
    state.line = line;
    showProblemsOfLine();
  }
  function markProblemLines() {
    for (const row of body.querySelectorAll(":scope > .error, :scope > .warning")) row.classList.remove("error", "warning");
    for (const {from, severity} of state.problems) rows[lineOf(from)].classList.add(severity);
    area.setAttribute("aria-invalid", String(state.problems.some((it) => it.severity === "error")));
    drawRuler();
  }
  function showProblemsOfLine() {
    const line = state.over < 0 ? state.line : state.over, own = state.problems.filter((it) => lineOf(it.from) <= line && line <= lineOf(it.to)).map((it) => [it.severity, `${it.severity === "error" ? "Error" : "Warning"}, line ${lineOf(it.from) + 1}: ${it.message}`]);
    if (own.map(([, words]) => words).join("\n") === [...said.children].map((it) => it.textContent).join("\n")) return;
    said.replaceChildren(...own.map(([className, textContent]) => make("p", {className, textContent})));
    if (state.over < 0 && document.activeElement === area) reveal(head()); // the words take some rows of the text away
  }

  function characterBox(offset) {
    const line = lineOf(offset), row = rows[line], own = offset - state.lineStarts[line], length = endOf(line) - state.lineStarts[line], from = Math.max(0, Math.min(own, length - 1)), box = row.getBoundingClientRect();
    if (!length) { const left = box.left + parseFloat(getComputedStyle(row).paddingLeft); return new DOMRect(left, box.top, 0, box.height); }
    const texts = document.createTreeWalker(row, NodeFilter.SHOW_TEXT), range = document.createRange();
    let node = texts.nextNode(), before = 0;
    while (before + node.length <= from) { before += node.length; node = texts.nextNode(); }
    range.setStart(node, from - before); range.setEnd(node, from - before + 1);
    const char = [...range.getClientRects()].at(-1) ?? box;
    return own < length ? char : new DOMRect(char.right, char.top, 0, char.height);
  }
  function reveal(offset, middle = false) {
    follow();
    const place = characterBox(offset), box = area.getBoundingClientRect();
    if (middle) area.scrollTop += place.top - box.top - (box.height - place.height) / 2;
    else if (place.top < box.top + 4) area.scrollTop -= box.top + 4 - place.top; else if (place.bottom > box.bottom - 4) area.scrollTop += place.bottom - box.bottom + 4;
    follow();
  }

  function show(from, to) {
    area.focus({preventScroll: true});
    area.setSelectionRange(from, to);
    hide(); followCursor(); reveal(from, true);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) rows[lineOf(from)].animate([{backgroundColor: "color-mix(in srgb, var(--accent) 30%, transparent)"}, {}], {duration: 1200, easing: "ease-out"});
  }
  function nextProblem(step = 1) {
    const all = state.problems.toSorted((a, b) => a.from - b.from), cursor = area.selectionStart, next = step > 0 ? all.find((it) => it.from > cursor) ?? all[0] : all.findLast((it) => it.from < cursor) ?? all.at(-1);
    if (next) show(next.from, next.to);
  }

  /** One edit of the pane, as if typed: the same event, so that every listener of the textarea sees it. */
  function edit(from, to, put, a, b = a) {
    area.setRangeText(put, from, to, "end");
    area.setSelectionRange(a, b);
    area.dispatchEvent(new Event("input", {bubbles: true}));
    reveal(b);
  }
  function editSelectedLines(plan) {
    const a = area.selectionStart, b = area.selectionEnd, way = area.selectionDirection, first = lineOf(a), last = Math.max(first, lineOf(b) - (b > a && state.lineStarts[lineOf(b)] === b ? 1 : 0)), lines = state.text.slice(state.lineStarts[first], endOf(last)).split("\n"), steps = plan(lines);
    let from = a, to = b;
    const out = lines.map((line, n) => {
      const step = steps[n];
      if (!step) return line;
      const {column, cut = 0, put = ""} = step, place = state.lineStarts[first + n] + column;
      const moved = (offset, old, stay) => (old < place || (stay && old === place) ? offset : offset + put.length - Math.min(cut, old - place));
      from = moved(from, a, a < b); to = moved(to, b, false);
      return line.slice(0, column) + put + line.slice(column + cut);
    });
    if (!steps.some(Boolean)) return;
    edit(state.lineStarts[first], endOf(last), out.join("\n"), from, to);
    if (a < b) area.setSelectionRange(from, to, way);
  }
  const indent = (back) => editSelectedLines((lines) => lines.map((line) => (back ? (/^(?:\t| {1,2})/.test(line) ? {column: 0, cut: /^(?:\t| {1,2})/.exec(line)[0].length} : null) : line.trim() || lines.length === 1 ? {column: 0, put: "  "} : null)));
  const comment = () => editSelectedLines((lines) => {
    const full = lines.filter((line) => line.trim()), of = full.length ? full : lines, off = of.every((line) => /^\s*#/.test(line)), column = Math.min(...of.map((line) => /^\s*/.exec(line)[0].length));
    return lines.map((line) => (!of.includes(line) ? null : off ? {column: line.indexOf("#"), cut: /# ?/.exec(line)[0].length} : {column, put: "# "}));
  });
  function newLine() {
    const a = area.selectionStart, b = area.selectionEnd, before = state.text.slice(state.lineStarts[lineOf(a)], a), space = /^[^\S\n]*/.exec(before)[0], opens = /\{\s*$/.test(before), put = `\n${space}${opens ? "  " : ""}`;
    edit(a, b, opens && state.text[b] === "}" ? `${put}\n${space}` : put, a + put.length);
  }

  // beforeinput also sees a phone keyboard, which sends no key name; a text that an IME composes goes by untouched
  on(area, "beforeinput", (event) => {
    if (event.defaultPrevented) return;
    const {inputType: type, data: key} = event, a = area.selectionStart, b = area.selectionEnd, next = state.text[b] ?? "";
    if (type === "historyUndo" || type === "historyRedo") {
      event.preventDefault();
      if (document.activeElement === area) (type === "historyUndo" ? undo : redo)?.();
      return;
    }
    if (event.isComposing) return;
    if (type === "deleteContentBackward" && a === b && state.autoClosed.includes(b) && PAIRS[state.text[a - 1]] === next) { event.preventDefault(); return edit(a - 1, a + 1, "", a - 1); }
    if (type !== "insertText" || key?.length !== 1) return;
    const typesOverClosingSign = a === b && next === key && state.autoClosed.includes(b);
    if (typesOverClosingSign) { event.preventDefault(); state.autoClosed = state.autoClosed.filter((place) => place !== b); area.setSelectionRange(b + 1, b + 1); return followCursor(); }
    if (key === "}" && a === b) {
      const line = lineOf(a), step = /^\s*?(\t| {1,2})$/.exec(state.text.slice(state.lineStarts[line], a))?.[1];
      if (step && !state.text.slice(a, endOf(line)).trim()) { event.preventDefault(); return edit(a - step.length, a, "}", a - step.length + 1); }
    }
    const close = PAIRS[key];
    if (!close) return;
    if (a < b) { event.preventDefault(); return edit(a, b, key + state.text.slice(a, b) + close, a + 1, b + 1); }
    const isApostrophe = key === close && /[\p{L}\p{N}_"'\\]/u.test(state.text[a - 1] ?? "");
    if (!/^[\s)\]};:,]?$/.test(next) || isApostrophe) return;
    event.preventDefault();
    edit(a, a, key + close, a + 1);
    state.autoClosed.push(a + 1);
  });
  on(area, "keydown", (event) => {
    // after Escape the next Tab moves the focus, so the keyboard can leave the text; an Escape that closes the list does not count
    const leaving = state.leaving && event.key === "Tab";
    if (event.key !== "Shift") state.leaving = event.key === "Escape" && list.hidden;
    const vimTookKey = event.defaultPrevented;
    if (vimTookKey) return hide();
    if (event.isComposing || listTookKey(event)) return;
    state.typing = !event.metaKey && !event.ctrlKey && /^(.|Backspace|Unidentified)$/su.test(event.key); // an edit that Vim makes in Normal mode comes without a key here, and opens no list
    const mod = mac ? event.metaKey : event.ctrlKey, key = event.key.charCodeAt(0) > 127 ? event.code.replace("Key", "").toLowerCase() : event.key.toLowerCase(); // on a Cyrillic layout the key has no Latin name
    if (mod && !event.altKey && (key === "z" || (key === "y" && !mac))) { event.preventDefault(); return void (key === "y" || event.shiftKey ? redo : undo)?.(); }
    if (mod && !event.altKey && key === "/") { event.preventDefault(); return comment(); }
    const step = event.key === "F8" && !event.altKey ? (event.shiftKey ? -1 : 1) : event.altKey && !event.shiftKey ? {Period: 1, Comma: -1}[event.code] : 0;
    if (step && !event.metaKey && !event.ctrlKey) { event.preventDefault(); return nextProblem(step); }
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
  const scrollWithRuler = (event) => { const {top, height} = ruler.getBoundingClientRect(); area.scrollTop = (event.clientY - top) / height * area.scrollHeight - area.clientHeight / 2; };
  on(ruler, "pointerdown", (event) => {
    event.preventDefault();
    const mark = event.target.closest("i");
    if (mark) { const {from, to} = state.problems[mark.dataset.problem]; return show(from, to); }
    ruler.setPointerCapture(event.pointerId);
    scrollWithRuler(event);
  });
  on(ruler, "pointermove", (event) => { if (ruler.hasPointerCapture(event.pointerId)) scrollWithRuler(event); });
  const size = new ResizeObserver(() => { follow(); drawRuler(); });
  size.observe(area); // a pane that comes into view, or grows, shows more lines
  on(area, "scroll", () => { follow(); if (state.hint && area.scrollTop !== state.hint.top) hide(); }); // the scroll that typing itself made leaves the list open
  on(document, "selectionchange", () => {
    if (area.value !== state.text) return; // a text that has no input event yet: the event brings both
    if (state.hint && (area.selectionStart !== area.selectionEnd || area.selectionEnd !== state.hint.at)) hide();
    followCursor();
  });
  on(area, "pointermove", (event) => { const over = lineAt(event.clientY); if (over !== state.over) { state.over = state.problems.some((it) => lineOf(it.from) <= over && over <= lineOf(it.to)) ? over : -1; showProblemsOfLine(); } });
  on(root, "pointerleave", () => { state.over = -1; showProblemsOfLine(); }); // the words under the text can come under the mouse: they stay then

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
    const word = characterBox(hint.from), box = view.getBoundingClientRect(), under = box.bottom - word.bottom, high = list.offsetHeight;
    list.style.left = `${Math.max(4, Math.min(word.left - box.left - 12, box.width - list.offsetWidth - 4))}px`;
    list.style.top = `${under >= high + 4 || under >= word.top - box.top ? word.bottom - box.top + 2 : Math.max(0, word.top - box.top - high - 2)}px`;
    choose(hint.sure ? 0 : -1);
  }
  function accept(n) { const {from, at: to, list: words} = state.hint, word = words[n]; hide(); edit(from, to, word, from + word.length); }
  function listTookKey(event) {
    if (list.hidden || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return false;
    const count = list.children.length, {key} = event;
    if (key === "ArrowDown") choose((state.chosen + 1) % count); else if (key === "ArrowUp") choose((Math.max(state.chosen, 0) - 1 + count) % count);
    else if (key === "Tab" || (key === "Enter" && state.chosen >= 0)) accept(Math.max(0, state.chosen)); else if (key === "Escape") { hide(); event.stopPropagation(); } else { if (key === "Enter") hide(); return false; }
    event.preventDefault();
    return true;
  }
  on(list, "pointerdown", (event) => { event.preventDefault(); const n = [...list.children].indexOf(event.target.closest("li")); if (n >= 0) accept(n); }); // the text keeps the focus
  on(area, "blur", hide);

  function lineAt(clientY) { follow(); const n = binarySearchLast(rows.length, (it) => rows[it].getBoundingClientRect().top <= clientY); return n >= 0 && clientY < rows[n].getBoundingClientRect().bottom ? n : -1; }

  area.value = text;
  area.setSelectionRange(0, 0);
  take();

  return Object.freeze({
    /** The textarea, for Vim and for the focus; the box around the lines, which grows with the text: observe its size. */
    area, body,
    append(line) {
      const end = state.text.length, a = area.selectionStart, b = area.selectionEnd, way = area.selectionDirection;
      area.setRangeText(`${end && !state.text.endsWith("\n") ? "\n" : ""}${line}\n`, end, end);
      area.setSelectionRange(a, b, way);
      hide(); take(); change(state.text);
    },
    undo: () => undo?.(), redo: () => redo?.(),
    destroy() { ended.abort(); size.disconnect(); root.remove(); },
    problems(items) {
      state.problems = items.filter((it) => it.from).map(({from, to, message, severity = "error"}) => {
        const a = at(from), b = Math.max(a, at(to ?? from)), line = lineOf(a);
        return {severity: severity === "error" ? "error" : "warning", message, from: a === b && a === endOf(line) && a > state.lineStarts[line] ? a - 1 : a, to: a === b ? Math.min(a + 1, endOf(line)) : b, empty: state.lineStarts[line] === endOf(line)};
      });
      draw(); markProblemLines(); showProblemsOfLine();
    },
    select(from, to) { const a = at(from); show(a, Math.max(a, at(to))); },
    nextProblem, middleOfLine,
    replace(next) {
      const old = state.text, top = area.scrollTop;
      area.value = bare(next);
      if (area.value === old) return;
      const place = firstChange(old, area.value);
      area.setSelectionRange(place, place);
      hide(); state.autoClosed = []; take();
      area.scrollTop = top; follow();
      if (document.activeElement === area) reveal(place);
      change(state.text);
    },
    cursorLine: () => lineOf(head()),
    lineAt,
    lineBox(line) { follow(); const box = rows[line]?.getBoundingClientRect(); return box?.height ? box : null; },
    get overflows() { return overflows(); },
    get suggesting() { return !list.hidden; },
  });
}
