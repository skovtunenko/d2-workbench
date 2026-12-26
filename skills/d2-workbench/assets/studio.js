// The studio: one D2 diagram on an endless sheet, its text beside it, notes in the margin.
// Every drawing action is one line of D2 at the end of the text, so the text stays the whole truth.
const $ = (id) => document.getElementById(id);
const root = document.documentElement;
// the offline page holds the engine as text; the artifact has it as files beside the page
const offline = Boolean($("engine")), pristine = root.cloneNode(true); // the offline studio that a reader exports starts from the page as it came
const COLORED = ["bash", "c", "go", "java", "javascript", "json", "markdown", "python", "rust", "sql", "typescript", "yaml"]; // the languages that the page can color
const PARTS = {engine: "d2.js", worker: "worker.js", marked: "marked.js", lib: "lib.js", "d2-pane": "d2-pane.js", "md-pane": "md-pane.js", overtype: "overtype.js", "vim-core": "vim.js", "vim-adapter": "vim-adapter.js", hljs: "highlight.js", ...Object.fromEntries(COLORED.map((name) => [`hljs-${name}`, `highlight-${name}.js`]))};
const part = (id) => import($(id) ? URL.createObjectURL(new Blob([$(id).textContent], {type: "text/javascript"})) : new URL(PARTS[id], document.baseURI).href);
const [{D2}, lib, {Marked}, {d2Editor}, {mdPane}, {initVim}, {vimAdapter}, {default: hljs}, ...grammars] = await Promise.all(["engine", "lib", "marked", "d2-pane", "md-pane", "vim-core", "vim-adapter", "hljs", ...COLORED.map((name) => `hljs-${name}`), "overtype"].map(part));
COLORED.forEach((name, n) => hljs.registerLanguage(name, grammars[n].default));
const {OverType} = globalThis; // the library gives itself to the page, not to its importer
// Chrome starts no module worker from a blob: URL on a page opened from disk; it starts one from a data: URL
const d2 = new D2(offline ? {workerURL: "data:text/javascript;charset=utf-8," + encodeURIComponent($("worker").textContent)} : {});
const VERSION = (await d2.version()).replace(/^v/, "");

const doc = JSON.parse($("data").textContent);
doc.icons ??= {}; // the copies of the icons that the diagrams use, {address: data address}
const app = $("app"), stage = $("stage"), world = $("world"), pic = $("pic");
const ui = {n: 0, board: "", sel: null, menu: null, cam: {x: 0, y: 0, z: 1}, auto: true, turn: 0, sheet: "", box: null, ms: 0,
  places: new Map(), shapes: new Map(), objects: new Map(), boards: [""], inks: new Map(), loose: [], field: null, unfolded: new Set(), show: "all", unsigned: [], linking: null, seat: null, back: null, looks: new Map(), inline: null, direct: false, rubber: "", leads: [], shape: "rectangle", way: "down", maker: null, writer: null, lang: "go", intents: new Set(), marks: [], cache: new Map()};
// how this reader keeps the frame: the panels, where the D2 text stands and its size, the lines, the map, what the Markdown editor shows, Vim keys. Kept in this browser for every page.
const frame = {code: true, notes: null, dock: "side", w: 0, h: 0, textLines: true, noteLines: true, map: true, glow: false, editor: "split", vim: false};
try { Object.assign(frame, JSON.parse(localStorage.getItem("d2-studio:frame"))); } catch { /* a browser without storage: the usual frame */ }

const make = (tag, props = {}, ...kids) => { const it = Object.assign(document.createElement(tag), props); it.append(...kids.filter((kid) => kid !== "" && kid !== null && kid !== undefined)); return it; };
const icon = (name) => `<svg class="i" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const clamp = (value, low, high) => Math.max(low, Math.min(value, high));
const still = matchMedia("(prefers-reduced-motion: reduce)"), small = matchMedia("(max-width: 900px)");
ui.motion = !still.matches; // blocks glide to their new places only for a reader who has not asked for less motion
still.addEventListener("change", () => { ui.motion = !still.matches; });
const asImage = (svg) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
const cur = () => doc.diagrams[ui.n];
const MAC = /Mac|iP(hone|ad)/.test(navigator.platform), modOf = (event) => event.metaKey || (!MAC && event.ctrlKey); // the key of the shortcuts: on a Mac, Ctrl belongs to the system and to Vim
const isArrow = (id) => { const at = ui.shapes.get(id); return at ? "src" in at : id.replace(/"(?:\\.|[^"\\])*"/g, "").includes("("); }; // a block can have "(" in its name. The second way is for a note on an arrow that is gone
/** An id of the picture as the text writes it: a block with a word of D2 as its name, such as "shape", needs quotes there, and the picture leaves them out. */
const inText = (id) => id.replace(/"(?:\\.|[^"\\])*"|(?<=^|[.(]| (?:<->|->|<-|--) )\w+(?:-\w+)*(?=$|[.)]| (?:<->|->|<-|--) )/g, (part) => (part[0] === '"' ? part : lib.keyOf(part)));
const noteId = (id) => (ui.board && `${ui.board}.`) + (ui.places.get(id)?.name ?? id); // a note keeps the id of the picture, to find its block there
const fullId = (id) => (ui.board && `${ui.board}.`) + inText(ui.places.get(id)?.name ?? id); // as the text names it from the first board: layers.payments.check. The one way from an id of the picture to the text: the two can count arrows differently
/** The shape of a block as the text names it. The picture has only what D2 draws: "circle" is an oval there, and a group of a sequence a rectangle. */
const shapeOf = (id) => ui.objects.get(id)?.attributes.shape.value || ui.shapes.get(id)?.type;
const labelOf = (id) => (ui.places.get(id)?.label ?? id).replaceAll("\n", " ");
const lookNow = () => { const it = cur(); return lib.lookOf(it?.source ?? "", it?.drawn?.text === it?.source ? it?.drawn?.config : null); };
const drawIn = async (text, options) => lib.withIcons(await d2.renderSVG(text, options), doc.icons);
const pictureOf = (text, board, salt) => drawIn(text, {...lib.optionsFor(text, board), salt});
const noIcon = (path) => (lib.isCopy(doc.icons[lib.iconAddress(path)]) ? null : `this page has no copy of the icon "${path}": the next build adds it when the skill has that icon`);
/** A picture that many places ask for is drawn once. */
const cached = (key, draw) => { if (!ui.cache.has(key)) ui.cache.set(key, draw().then(asImage)); return ui.cache.get(key); };
const escape = (text) => String(text).replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);
// The text between the diagrams, from Markdown to HTML. The HTML that the text holds is shown as text; a link opens only the web, mail, or a place in the page.
const markdown = new Marked({renderer: {
  code: ({text, lang = ""}) => (hljs.getLanguage(lang) ? `<pre><code>${hljs.highlight(text, {language: lang, ignoreIllegals: true}).value}\n</code></pre>\n` : false), // false: as marked writes it
  html: ({text}) => escape(text),
  link(token) {
    const text = this.parser.parseInline(token.tokens);
    return /^(https?:|mailto:|#)/i.test(token.href) ? `<a href="${escape(token.href)}">${text}</a>` : `${text} (${escape(token.href)})`;
  },
  image: ({href, text}) => (/^https?:/i.test(href) ? `<a href="${escape(href)}">${escape(text || href)}</a>` : escape(text || href)),
}});
const titleOf = () => lib.titleIn(doc.prose) ?? doc.name;
const isOpen = (note) => !note.resolved;
const nice = (name) => (name[0].toUpperCase() + name.slice(1)).replaceAll("-", " ");
const many = (count, one, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;
/** The time of a moment, with its day when that is not today. */
const clock = (at) => { const day = new Date(at); return day.toLocaleString("en-GB", {...(day.toDateString() !== new Date().toDateString() && {day: "numeric", month: "short"}), hour: "2-digit", minute: "2-digit"}); };

/** A short message over the page. `action` adds one button to it: {label, run}. */
function say(text, bad = false, action = null) {
  const box = $("toast"), held = action && box.contains(document.activeElement); // one question after another: the focus stays on the answer
  box.replaceChildren(text, action ? make("button", {type: "button", textContent: action.label, onclick: () => { box.className = ""; action.run(); }}) : "");
  box.className = `on${bad ? " bad" : ""}${action ? " act" : ""}`;
  if (held) box.querySelector("button").focus();
  clearTimeout(say.wait);
  say.wait = setTimeout(() => { box.className = ""; }, action ? 8000 : bad ? 6000 : 2600);
}
/** The button of a message that puts an earlier page back: `after` is the page that the message is about. What the reader did since then goes with it, so that is a question first. */
const wayBack = (label, after, run) => ({label, run: () => (snap() === after && !ui.field?.edited() && !cardOpen()?.edited() ? run() : say(`You changed the page after that. “${label}” replaces the later changes.`, false, {label: `${label} anyway`, run}))});
/** A question inside a card, in the place of its row of buttons: no key and no press drops a changed text alone. Esc, or work on in the card, is "no". */
function ask(row, question, {yes, no = "Keep editing", run, back = () => {}}) {
  const open = row.querySelector(":scope > .ask");
  if (open) return open.lastElementChild.focus();
  const card = row.closest("form, dialog, .md, .pop, .note"), shut = () => { card.removeEventListener("focusin", away); row.classList.remove("asking"); box.remove(); };
  const away = (event) => { if (!box.contains(event.target)) shut(); };
  const box = make("div", {className: "ask", role: "alertdialog", ariaLabel: question}, make("strong", {textContent: question}),
    make("button", {type: "button", className: "risk", textContent: yes, onclick: () => { shut(); run(); }}), make("button", {type: "button", className: "primary", textContent: no, onclick: () => { shut(); back(); }}));
  box.onkeydown = (event) => { if (event.key === "Enter" || event.key === " ") event.stopPropagation(); if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); shut(); back(); } };
  row.classList.add("asking");
  row.append(box);
  box.lastElementChild.focus({preventScroll: true});
  card.addEventListener("focusin", away);
}
/** Up, Down, Home and End move the focus through a list of rows; Left and Right move through the buttons of one row. The list is one stop of Tab. */
function rove(host, rowsOf) {
  host.addEventListener("keydown", (event) => {
    const rows = rowsOf().map((row) => (row.matches("button") ? [row] : [...row.querySelectorAll("button")].filter((it) => it.checkVisibility()))).filter((row) => row.length), y = rows.findIndex((row) => row.includes(document.activeElement));
    if (y < 0 || event.metaKey || event.ctrlKey || event.altKey) return;
    const x = rows[y].indexOf(document.activeElement), row = {ArrowDown: rows[(y + 1) % rows.length], ArrowUp: rows.at(y - 1), Home: rows[0], End: rows.at(-1)}[event.key];
    const next = row ? row[Math.max(0, row.length - rows[y].length + x)] : {ArrowRight: rows[y][(x + 1) % rows[y].length], ArrowLeft: rows[y].at(x - 1)}[event.key]; // the last buttons of the rows stand under one another
    if (!next) return;
    event.preventDefault();
    for (const it of rows.flat()) it.tabIndex = it === next ? 0 : -1;
    next.focus();
  });
}

// ---------- what the reader changed stays in this browser ----------
const hash = (text) => { let h = 5381; for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0; return h.toString(36); };
// doc.built and the built of each diagram are what the page was built with: a page that comes back shows by them what its reader changed
// doc.gone: the diagrams of the build that the reader deleted, {n: its number in the build, built: its text}
doc.gone ??= [];
const snap = ({prose, diagrams, comments, gone = []} = doc) => JSON.stringify({prose, diagrams: diagrams.map(({key, source, built}) => ({key, source, ...(built === null && {built})})), comments, ...(gone.length && {gone: gone.map((it) => it.n ?? it)})});
/** The page as its file holds it. A diagram that the reader added has no built text: null. A page in a file of its own has no server. */
const dataNow = () => ({...doc, server: undefined, gone: doc.gone.length ? doc.gone : undefined, diagrams: doc.diagrams.map(({key, source, built}) => ({key, source, built}))});
/** The diagrams that a page was built with, in their order: those that it has, and those that the reader deleted. */
const builtOf = ({diagrams, gone = []}) => { const list = diagrams.filter((it) => it.built !== null); for (const one of gone) list.splice(one.n, 0, one); return list; };
const served = Boolean(doc.server); // the page of the local server: its changes go to the concept file and its comments file, and not to this browser
// the place in this browser belongs to the page as its file holds it: a page that is built again, or saved with its changes, starts from its own text
// the forms and the icons are the skill's, not the page's: a new form leaves the reader's changes where they are
const slotOf = (data) => `d2-studio:${data.name}:${hash(JSON.stringify({...data, forms: null, icons: undefined}))}`;
// where the changes are kept: the place of the page as it was opened, for as long as the page differs from it, and after a save the place of the file too. So the reload of either one shows them.
// clean: the page as that place's file holds it. wrote: what this tab last read or wrote there.
const START = {prose: doc.built.prose, sources: builtOf(doc).map((it) => it.built), comments: doc.built.comments}; // goes with the changes: a later build of the page tells by it what the reader changed
const opened = {key: slotOf(dataNow()), clean: snap(), wrote: null}, SAVED = `d2-studio-saved:${opened.key}`;
let places = served ? [] : [opened], last = null; // last: the file of the last save, {name, at, hash}
if (!served) try {
  const kept = JSON.parse(opened.wrote = localStorage.getItem(opened.key));
  last = JSON.parse(localStorage.getItem(SAVED));
  if (kept) {
    doc.gone = (kept.gone ?? []).map((n) => ({n, built: START.sources[n]}));
    const builts = START.sources.filter((_, n) => !kept.gone?.includes(n)); // the others are all there, in their order
    doc.diagrams = kept.diagrams.map(({key, source, built}) => ({key, source, built: built === null ? null : builts.shift() ?? null}));
    doc.comments = kept.comments;
    doc.prose = kept.prose;
  }
} catch { /* a browser without storage: the page works, and forgets on reload */ }
/** The place of a diagram that the reader adds: the end of the page, under a heading with its name. The page has one piece of text more than diagrams. */
function slot(key) {
  doc.prose[doc.prose.length - 1] = `${doc.prose.at(-1).replace(/\n*$/, "")}\n\n## ${key}\n\n`;
  doc.prose.push("\n");
}
/** What this browser keeps of other copies and builds of this page, the newest first: {key, state}. Their changes are not in this page. */
function older() {
  if (served) return [];
  try {
    return Object.keys(localStorage).filter((key) => key.startsWith(`d2-studio:${doc.name}:`) && !places.some((place) => place.key === key)).flatMap((key) => {
      try { const state = JSON.parse(localStorage.getItem(key)); return [state.prose, state.diagrams, state.comments].every(Array.isArray) && ![opened.clean, snap()].includes(snap(state)) ? [{key, state}] : []; } catch { return []; }
    }).sort((a, b) => (b.state.at ?? 0) - (a.state.at ?? 0));
  } catch { return []; }
}
/** Puts the changes that this browser keeps of another copy on this page. They stay in their place too. */
async function bringOlder({state}) {
  const before = structuredClone(dataNow()), reading = app.dataset.mode === "read";
  $("keep").hidePopover();
  const after = await load(rebased({...state, diagrams: state.diagrams.map((it) => ({...it, built: it.built === null ? null : ""}))}, state.start ?? null, before));
  say("The changes that this browser kept are on this page now", false, wayBack("Undo", after, () => load(before, reading)));
}
/** The reader's changes on another state of the page, as lib.rebase puts them there. A diagram that the reader deleted leaves that page too, unless its text is another one there. */
function rebased(mine, was, next) {
  const gone = (mine.gone ?? []).map((it) => it.n ?? it);
  if (!was || !gone.length) return {...lib.rebase(mine, was, next), gone: next.gone};
  const keys = lib.keysOf(was.prose);
  let from = {...was, diagrams: was.sources.map((source, n) => ({key: keys[n], source, built: null}))}, to = structuredClone(next);
  for (const n of gone.toReversed()) {
    const at = to.diagrams.findIndex((it) => it.key === from.diagrams[n].key && it.source === was.sources[n]);
    from = without(structuredClone(from), n);
    if (at >= 0) to = without(to, at);
  }
  return {...lib.rebase(mine, {...from, sources: from.diagrams.map((it) => it.source)}, to), gone: to.gone};
}
/** Asks in the row of the panel before the kept changes of the other copies go for good. */
$("older-drop").onclick = () => ask($("older-row"), "Delete them? They cannot come back.", {yes: "Delete them", no: "Keep them", back: () => $("older-drop").focus(), run: () => { for (const {key} of older()) localStorage.removeItem(key); showOlder(); say("The kept changes are deleted"); $("keep-save").focus(); }});
function showOlder() {
  const kept = older();
  $("older").hidden = !kept.length;
  $("older-list").replaceChildren(...kept.map((it) => make("li", {}, make("span", {textContent: `${it.state.at ? clock(it.state.at) : "Earlier"}: ${many(it.state.diagrams.length, "diagram")}, ${many(it.state.comments.length, "note")}`}), make("button", {type: "button", textContent: "Open them", onclick: () => bringOlder(it)}))));
}
$("keep").addEventListener("beforetoggle", (event) => { if (event.newState === "open") showOlder(); });
/** Keeps the page in one of its places, or clears the place when the page is as its file holds it. False: another tab has put its own changes there since, and they stay. */
function keepIn(place, now) {
  const clean = now === place.clean;
  if (localStorage.getItem(place.key) !== place.wrote) return clean;
  place.wrote = clean ? null : JSON.stringify({...JSON.parse(now), start: START, at: Date.now()});
  if (clean) localStorage.removeItem(place.key); else localStorage.setItem(place.key, place.wrote);
  return true;
}
const textEdited = () => doc.prose.join("\0") !== doc.built.prose.join("\0");
function changed() {
  // a page that its reader did not change leaves nothing in the browser
  if (served) file.kept = false; else try { const now = snap(); file.taken = places.map((place) => keepIn(place, now)).includes(false); file.kept = !file.taken; } catch { file.kept = file.taken = false; }
  const count = doc.comments.filter(isOpen).length;
  $("notes-count").textContent = count;
  $("notes-count").hidden = !count;
  status();
  autosave();
}
/** True when the review has something to say: a changed diagram, a changed text, or an open note. */
const reviewed = () => doc.diagrams.some((it) => it.source !== it.built) || textEdited() || doc.comments.some(isOpen);
/** What the reader changed against the page as it was built, each part in plain words. */
function changes() {
  const edited = doc.diagrams.filter((it) => it.built !== null && it.source !== it.built), added = doc.diagrams.filter((it) => it.built === null), names = (list) => list.map((it) => it.key || "Diagram").join(", "), keys = lib.keysOf(doc.built.prose);
  const open = doc.comments.filter(isOpen).length, closed = doc.comments.length - open;
  return [edited.length && [`${many(edited.length, "diagram")} edited`, names(edited)], added.length && [`${many(added.length, "new diagram")}`, names(added)], doc.gone.length && [`${many(doc.gone.length, "diagram")} deleted`, names(doc.gone.map(({n}) => ({key: keys[n]})))], textEdited() && ["Text edited", "the words between the diagrams"],
    JSON.stringify(doc.comments) !== JSON.stringify(doc.built.comments) && [many(doc.comments.length, "note"), closed ? `${open} open, ${closed} resolved` : ""]].filter(Boolean);
}

// ---------- the page in a file: one save, then the page writes itself there after each change, as in SkillFlow ----------
// at: the last save. snap: what the file holds. down: the last save was a download, which the reader can still cancel. taken: another tab keeps its changes where this one would.
const AUTOSAVE = 4000, file = {handle: null, at: 0, snap: opened.clean, down: false, error: "", busy: false, kept: true, taken: false, wait: 0, line: Promise.resolve()};
const behind = () => snap() !== file.snap;
/** The state of the page in at most four words, for the bar: [state, words, what it means]. */
function stateNow() {
  const at = file.at && clock(file.at), name = file.handle?.name;
  if (served) return stateServed(`${doc.name}.md`);
  if (file.error) return ["bad", "Save failed", file.error];
  if (file.handle) return behind() || file.busy ? ["busy", "Saving…", `Your changes go to ${name}.`] : ["ok", `Autosaved ${at}`, `The page is in ${name}. It saves itself there 4 seconds after each change, while this tab is open.`];
  if (behind()) {
    if (!file.kept) return ["bad", "Not kept", `${file.taken ? "Another tab keeps its own changes of this page in this browser." : "This browser does not keep the changes."} Save the page to a file before you close it.`];
    return ["own", "Kept in this browser", !last ? "Your changes are only in this browser, on this computer. Save the page to a file to keep it, or to give it to another person."
      : `Last saved to ${last.name}, ${clock(last.at)}. ${last.hash === hash(snap()) ? "That file has these changes too" : "Later changes are only in this browser, on this computer"}.`];
  }
  if (file.at) return ["ok", `Downloaded ${at}`, "The browser downloaded the page. Check that the file is in your downloads. Later changes are not in it until you save again."];
  return changes().length ? ["ok", "Saved in file", "This page came with these changes in its file."] : ["none", "No changes", "The page is as it was built. Your changes will be kept in this browser."];
}
/** The same for a page of the local server. */
function stateServed(name) {
  if (file.error) return ["bad", "Not saved", `${file.error}. Your changes are only in this tab: save a copy of the page to keep them.`];
  if (file.stale) return behind() ? ["bad", "File changed outside", `${name} or its comments changed outside this page. Your changes stay here, only in this tab. Take the file as it is now, or save a copy of the page first.`]
    : ["busy", "File changed outside", `${name} or its comments changed outside this page. The page shows them when you close the text that you have open.`];
  if (!behind()) return ["ok", `Saved in ${name}`, `Every change goes to ${name}, and every note to ${doc.name}.comments.json, on this computer.`];
  if (file.busy || file.wait) return ["busy", "Saving…", `Your changes go to ${name}.`];
  return ["own", "Not saved yet", `A diagram has a text that does not draw. ${name} keeps the last one that draws, until you correct it.`];
}
function status() {
  const [state, words, means] = stateNow(), list = served && !behind() ? [] : changes(), chip = $("state");
  chip.dataset.state = state;
  $("review").disabled = !reviewed();
  chip.title = means;
  chip.ariaLabel = `${words}. Show what changed`;
  $("state-text").textContent = $("keep-title").textContent = words;
  $("keep").dataset.state = state;
  $("keep-where").textContent = means;
  $("keep-list").replaceChildren(...list.map(([what, more]) => make("li", {}, make("strong", {textContent: what}), more ? make("span", {textContent: more}) : "")));
  $("keep-list").hidden = !list.length;
  $("keep-drop").disabled = !list.length;
  $("keep-drop").textContent = served ? "Take the file as it is…" : "Discard all changes…";
  $("keep-save").textContent = $("export-save").textContent = served ? "Save a copy…" : file.handle ? "Save as…" : "Save…";
  $("keep-save").classList.toggle("primary", state === "bad" || (state === "own" && !served));
}
/** The name of the page's own file, or a new one for a page that has none, as in an artifact. */
const fileName = () => { try { return /[^/]+\.html?$/i.exec(decodeURIComponent(location.pathname))[0]; } catch { return `${doc.name}-studio.html`; } };
const picks = () => Boolean(globalThis.showSaveFilePicker) && isSecureContext && !downloads && !served;
/** The reader's save: a file to pick, and from then on autosave. Without the browser's file picker the page is downloaded. */
async function saveFile() {
  let handle = null;
  if (picks()) {
    try { handle = await showSaveFilePicker({suggestedName: file.handle?.name ?? fileName(), types: [{description: "HTML page", accept: {"text/html": [".html"]}}]}); } catch (error) { if (error.name === "AbortError") return; /* a frame of another site has no picker */ }
  }
  return handle ? saveTo(handle, true) : download();
}
async function download() {
  const now = snap(), at = Date.now();
  if (await save(fileName(), await studioNow()) && !served) Object.assign(file, {snap: now, at, down: true, error: ""});
  status();
}
/** Writes the page to the file. The writes wait for one another, so an older page never lands over a newer one. */
function saveTo(handle, first = false) {
  clearTimeout(file.wait);
  return (file.line = file.line.then(async () => {
    const now = snap(), key = slotOf(dataNow()), at = Date.now();
    file.busy = true;
    status();
    try {
      const page = await studioNow(), out = await handle.createWritable();
      await out.write(page);
      await out.close();
      // the file holds the changes now, so its former place is empty and what comes next is kept for the file as it is now. The place of the page as it was opened stays
      last = {name: handle.name, at, hash: hash(now)};
      try { for (const place of places.slice(1)) keepIn(place, place.clean); localStorage.setItem(SAVED, JSON.stringify(last)); } catch { /* nothing was kept there */ }
      places = key === opened.key ? [opened] : [opened, {key, clean: now, wrote: null}];
      Object.assign(file, {handle, snap: now, at, down: false, error: ""});
      if (first) say(`Saved to ${handle.name}. From now on the page saves itself there.`);
    } catch (error) {
      Object.assign(file, {handle: null, error: `The page was not written to ${handle.name}: ${error.message ?? error}. Save again to pick a file. Until then your changes are ${file.kept ? "in this browser" : "only in this tab"}.`});
      say(`Not saved to ${handle.name}. Press “Save failed” in the bar.`, true);
    }
    file.busy = false;
    changed();
  }));
}
function autosave() {
  clearTimeout(file.wait);
  file.wait = 0;
  if (served && behind()) file.wait = setTimeout(push, 300);
  if (file.handle && behind()) file.wait = setTimeout(() => saveTo(file.handle), AUTOSAVE);
}
document.addEventListener("visibilitychange", () => { if (!document.hidden || !behind()) return; if (served) push(); else if (file.handle) saveTo(file.handle); }); // a tab that goes away may not come back in 4 seconds

// ---------- the page of the local server: the two files hold the page ----------
async function post(path, body) {
  const answer = await fetch(path, {method: "POST", headers: {"content-type": "application/json"}, body: JSON.stringify({rev: doc.server, ...body})}).catch(() => null), result = await answer?.json().catch(() => null);
  if (!answer?.ok) throw Object.assign(new Error(result?.error ?? "The local server does not answer"), {status: answer?.status});
  doc.server = result.rev;
  if (Object.keys(result.icons ?? {}).every((it) => lib.isCopy(doc.icons[it]))) return;
  Object.assign(doc.icons, result.icons);
  for (const it of doc.diagrams) it.svgOf = null; // each picture is drawn once more, with its new icons
  draw().then(thumbs);
}
/** Sends what the files do not hold yet. A text that does not draw stays in the page: the file keeps the last one that does. The sends wait for one another. */
function push() {
  clearTimeout(file.wait);
  file.wait = 0;
  return (file.line = file.line.then(async () => {
    const now = structuredClone({prose: doc.prose, comments: doc.comments}), rows = [...doc.diagrams], names = lib.keysOf(doc.built.prose), steady = new Set(builtOf(doc).filter((it, n) => it.key === names[n]).map((it) => it.key)), sent = rows.map(({key, source}) => ({key, source})), state = snap();
    file.busy = true;
    status();
    try {
      const good = rows.map((it) => it.good), kept = rows.map((it) => it.built);
      for (const [n, it] of sent.entries()) if (it.source !== kept[n] && it.source !== good[n]) it.source = await d2.compile(it.source, lib.optionsFor(it.source)).then(() => it.source, () => good[n] ?? kept[n] ?? "");
      const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), {built} = doc, known = new Map(built.comments.map((it) => [it.id, it])), mine_ = new Map(now.comments.map((it) => [it.id, it]));
      const notes = [...new Set([...known.keys(), ...mine_.keys()])].map((id) => ({from: known.get(id) ?? null, to: mine_.get(id) ?? null})).filter(({from, to}) => !same(from, to));
      // the notes first: a text that the file refuses keeps no note from its file. But a note whose diagram is new, renamed or deleted goes with the text, or not at all
      const fresh = !same([now.prose, sent.map((it) => it.source)], [built.prose, kept]), tied = fresh ? notes.filter(({from, to}) => [from, to].some((it) => it && !steady.has(it.diagram))) : [], free = notes.filter((it) => !tied.includes(it));
      if (free.length) {
        await post("comment", {changes: free});
        built.comments = [...built.comments.filter((it) => !free.some(({from}) => from?.id === it.id)), ...free.flatMap(({to}) => to ?? [])];
      }
      if (fresh) {
        await post("save", {prose: now.prose, sources: sent.map((it) => it.source), changes: tied});
        built.prose = now.prose;
        rows.forEach((it, n) => { it.built = sent[n].source; });
        doc.gone = rows.flatMap((it, n) => (doc.gone.includes(it.mark) ? [it.mark = {n, built: it.built}] : [])); // only what left while the file was written: the file has no other deleted diagram
      }
      built.comments = now.comments;
      Object.assign(file, {snap: snap({...now, diagrams: sent}), at: Date.now(), error: ""});
    } catch (error) { if (error.status === 409) Object.assign(file, {stale: true, error: ""}); else file.error = String(error.message ?? error); }
    file.busy = false;
    if (snap() !== state && !file.error) changed(); else status();
  }));
}
const drafting = () => Boolean(cardOpen() || ui.field || ui.inline || !$("who").hidden || $("note-text").value.trim() || ui.theme);
/** Puts the files as they are now on the page. What the reader has not saved or still writes stays, unless `force`. */
async function refresh(force = false) {
  const answer = await fetch("data").catch(() => null), next = await answer?.json().catch(() => null);
  if (!answer?.ok || !next) throw new Error(next?.error ?? "The local server does not answer");
  if (!force && (behind() || drafting())) return;
  const {scrollTop} = $("read"), textStays = !force && doc.server.split("-")[0] === next.server.split("-")[0];
  const take = () => { Object.assign(doc, {built: next.built, server: next.server, lang: next.lang, open: next.open, icons: next.icons}); Object.assign(file, {stale: false, error: "", snap: snap(next)}); };
  if (textStays) { take(); doc.comments = next.comments; notes(); return changed(); } // only notes came: the sheet and the history stay
  // in one step, or an edit between the two would go over the new file. The old view stays on the screen until the new one is drawn
  const show = () => { take(); return load(next); };
  if (document.startViewTransition && ui.motion) await document.startViewTransition(show).updateCallbackDone; else await show();
  $("read").scrollTop = scrollTop;
  return snap(next);
}
if (served) {
  let turn = false;
  const look = async () => {
    if (turn || !file.stale || behind() || file.busy || drafting()) return;
    turn = true;
    try { await refresh(); } catch (error) { file.error = String(error.message ?? error); status(); }
    turn = false;
  };
  new EventSource("events").onmessage = async ({data}) => { await file.line; if (data === doc.server) return; file.stale = true; status(); look(); };
  setInterval(look, 500); // the reader closes the open text, or the last change reaches the file
}
// what only this tab has: changes that no place keeps, and each text that the reader is still writing
addEventListener("beforeunload", (event) => { if ((!file.kept && behind()) || cardOpen()?.edited() || ui.field?.edited() || $("note-text").value.trim() || ui.theme?.()) event.preventDefault(); });
/** A diagram leaves the page, with its editor. */
const retire = (it) => { it.unvim?.(); if (it.editor) { measured.unobserve(it.editor.body); measured.unobserve(it.editor.area); it.editor.destroy(); } it.host.remove(); };
/** Puts another state of the page in the place of this one: {prose, diagrams, comments}. Gives its snap. */
async function load(state, reading = app.dataset.mode === "read") {
  const {n} = ui;
  editing?.(false); closeInline(); closeWriter(); closeMaker();
  doc.diagrams.forEach(retire);
  Object.assign(doc, structuredClone({prose: state.prose, comments: state.comments}), {gone: structuredClone(state.gone ?? []), diagrams: state.diagrams.map((it) => init({...it}))});
  Object.assign(ui, {field: null, n: 0, last: null});
  doc.title = $("doc-title").textContent = titleOf();
  film();
  changed();
  const now = snap(); // the reader can go on while the pictures are drawn
  if (!doc.diagrams.length) return bareSheet(false), now;
  await go(Math.min(n, doc.diagrams.length - 1));
  await thumbs();
  if (reading) mode("read");
  return now;
}
$("keep-save").onclick = () => { $("keep").hidePopover(); saveFile().catch((error) => say(`Not saved: ${error.message ?? error}`, true)); };
const takeFile = async () => {
  await file.line;
  const mine = structuredClone(dataNow()), was = {...mine.built, sources: builtOf(mine).map((it) => it.built)};
  $("keep").hidePopover();
  const after = await refresh(true);
  say("The page shows the file as it is now", false, wayBack("Put my changes back", after, () => load(rebased(mine, was, dataNow())))); // only the parts that the reader changed: the rest stays as the file has it
  $("state").focus();
};
$("keep-drop").onclick = () => served ? ask($("keep-row"), "Drop your unsaved changes?", {yes: "Take the file", no: "Keep them", back: () => $("keep-drop").focus(), run: () => takeFile().catch((error) => say(`Not read: ${error.message ?? error}`, true))}) : ask($("keep-row"), "Put the page back as it was built?", {yes: "Discard all changes", no: "Keep them", back: () => $("keep-drop").focus(), run: async () => {
  const was = structuredClone(dataNow()), reading = app.dataset.mode === "read";
  $("keep").hidePopover();
  const keys = lib.keysOf(doc.built.prose); // a heading that the reader changed gave its diagram a new name
  const after = await load({...doc.built, diagrams: builtOf(was).map(({built}, n) => ({key: keys[n], source: built, built}))});
  say("The page is as it was built", false, wayBack("Undo", after, () => load(was, reading)));
  $("state").focus();
}});

// ---------- the camera ----------
function setCam(next, glide = false) {
  Object.assign(ui.cam, next);
  const {x, y, z} = ui.cam;
  let grid = 24 * z;
  while (grid < 16) grid *= 2;
  world.style.transition = glide && ui.motion ? "transform .32s cubic-bezier(.2,.8,.2,1)" : "none";
  world.style.transform = `translate(${x}px,${y}px) scale(${z})`;
  stage.style.setProperty("--grid", `${grid}px`);
  stage.style.setProperty("--gx", `${x}px`);
  stage.style.setProperty("--gy", `${y}px`);
  $("zoom").textContent = `${Math.round(z * 100)}%`;
  if (glide) follow(); else place();
  mapNow();
}
/** The marks follow a block while it moves. */
function follow(ms = 400) {
  const end = performance.now() + ms, tick = () => { place(); if (performance.now() < end) requestAnimationFrame(tick); };
  tick();
}
function fit(glide = true) {
  const box = ui.box, w = stage.clientWidth, h = stage.clientHeight, top = 60, bottom = 76, side = 44;
  if (!w) return;
  if (!box) { ui.auto = true; return setCam({z: 1, x: w / 2, y: h / 2}, glide); } // an empty diagram
  const z = clamp(Math.min((w - 2 * side) / box.width, (h - top - bottom) / box.height, 1.25), .05, 4);
  ui.auto = true;
  setCam({z, x: (w - box.width * z) / 2 - box.x * z, y: top + (h - top - bottom - box.height * z) / 2 - box.y * z}, glide);
}
function zoomAt(factor, x = stage.clientWidth / 2, y = stage.clientHeight / 2, glide = false) {
  const z = clamp(ui.cam.z * factor, .1, 4), by = z / ui.cam.z;
  ui.auto = false;
  setCam({z, x: x - (x - ui.cam.x) * by, y: y - (y - ui.cam.y) * by}, glide);
}

/** The map: the whole diagram, small, with the part that the sheet shows. A press or a drag on it moves the sheet there. */
function mapNow() {
  const box = ui.box, map = $("map");
  map.hidden = !frame.map || !box || app.dataset.mode === "read";
  if (map.hidden) return;
  const k = Math.min(176 / box.width, 132 / box.height), {x, y, z} = ui.cam;
  ui.mapK = k;
  $("map-pic").style.cssText = `width:${box.width * k}px;height:${box.height * k}px`;
  $("map-view").style.cssText = `left:${(-x / z - box.x) * k}px;top:${(-y / z - box.y) * k}px;width:${stage.clientWidth / z * k}px;height:${stage.clientHeight / z * k}px`;
}
$("map").onpointerdown = (event) => {
  event.preventDefault();
  const jump = (now) => {
    const r = $("map-pic").getBoundingClientRect(), {z} = ui.cam;
    ui.auto = false;
    setCam({x: stage.clientWidth / 2 - (ui.box.x + (now.clientX - r.left) / ui.mapK) * z, y: stage.clientHeight / 2 - (ui.box.y + (now.clientY - r.top) / ui.mapK) * z});
  };
  const stop = () => { for (const name of ["pointermove", "pointerup", "pointercancel"]) removeEventListener(name, name === "pointermove" ? jump : stop); };
  jump(event);
  addEventListener("pointermove", jump);
  addEventListener("pointerup", stop);
  addEventListener("pointercancel", stop);
};

// ---------- marks over the sheet: the corner marks, the toolbar of the selection, the pins, and their lines to the margin ----------
const groupOf = (id) => [...pic.querySelectorAll("[data-block]")].find((group) => group.dataset.block === id);
/** Puts a card over the sheet at what it belongs to: under it, or over it where that side has the room, and always whole inside the sheet that the reader sees.
    `near` is a rectangle on the screen. `over` is the least room over the sheet's top edge that lets the card stand above first. */
function seat(box, near, {over = 0, gap = 12} = {}) {
  const r = stage.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight, under = near.bottom - r.top + gap, above = near.top - r.top - h - gap;
  const high = over ? above >= over : under + h > r.height - 8 && above >= 8;
  box.style.left = `${clamp(near.left - r.left + near.width / 2 - w / 2, 8, Math.max(8, r.width - w - 8))}px`;
  box.style.top = `${clamp(high ? above : under, 8, Math.max(8, r.height - h - 8))}px`;
}
/** The middle of an arrow, on the screen. */
function midOf(id) {
  const group = groupOf(id), path = group?.querySelector("path.connection") ?? group?.querySelector("path");
  if (!path) return null;
  const at = path.getPointAtLength(path.getTotalLength() / 2), m = path.getScreenCTM();
  return {x: m.a * at.x + m.c * at.y + m.e, y: m.b * at.x + m.d * at.y + m.f};
}
function place() {
  const r = stage.getBoundingClientRect(), halo = $("halo"), bar = $("quick"), cards = $("note-list"), pane = cards.getBoundingClientRect();
  const boxOf = (id) => { const b = groupOf(id)?.getBoundingClientRect(); return b && {x: b.left - r.left, y: b.top - r.top, w: b.width, h: b.height}; };
  const sel = ui.sel && boxOf(ui.sel);
  halo.hidden = !sel || isArrow(ui.sel);
  if (!halo.hidden) halo.style.cssText = `left:${sel.x - 7}px;top:${sel.y - 7}px;width:${sel.w + 14}px;height:${sel.h + 14}px`;
  if (sel && !bar.hidden) seat(bar, groupOf(ui.sel).getBoundingClientRect(), {over: 52, gap: 16});
  ui.seat?.(); // the open card stays with its block, and on the sheet when a panel takes room from it
  const lines = [];
  for (const pin of stage.querySelectorAll(".pin")) {
    const b = boxOf(pin.dataset.block);
    pin.hidden = !b;
    if (!b) continue;
    const arrow = isArrow(pin.dataset.block), x = b.x + (arrow ? b.w / 2 : b.w) - 18 * pin.dataset.nth, y = b.y + (arrow ? b.h / 2 : 0);
    pin.style.left = `${x}px`;
    pin.style.top = `${y}px`;
    const card = frame.noteLines ? cards.querySelector(`[data-id="${CSS.escape(pin.dataset.id)}"]`)?.getBoundingClientRect() : null;
    if (!card?.width || card.top + 20 < pane.top || card.top + 20 > pane.bottom || x < 0 || x > r.width || y < 0 || y > r.height) continue;
    const x1 = r.left + x + 11, y1 = r.top + y, x2 = card.left, y2 = card.top + 20, mid = (x1 + x2) / 2;
    lines.push(`<path class="${pin.classList.contains("on") ? "on" : ""}" d="M${x1} ${y1}C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}"/>`);
  }
  // from each marked line of the D2 text to its part on the sheet: the selection, and more quietly what it joins
  if (frame.textLines) for (const {id, kind, x: x1, y: y1} of ui.leads) {
    const up = frame.dock === "bottom", b = boxOf(id), to = !b ? null : isArrow(id) ? midOf(id) : up ? {x: r.left + b.x + b.w / 2, y: r.top + b.y + b.h + 9} : {x: r.left + b.x - 9, y: r.top + b.y + b.h / 2};
    if (!to || (up ? to.y + 12 > y1 || to.x < r.left : to.x - 12 < x1) || to.x > r.right || to.y < r.top || to.y > r.bottom) continue;
    const mid = up ? (y1 + to.y) / 2 : (x1 + to.x) / 2;
    lines.push(`<path class="lead ${kind}" d="M${x1} ${y1}C${up ? `${x1} ${mid} ${to.x} ${mid}` : `${mid} ${y1} ${mid} ${to.y}`} ${to.x} ${to.y}"/><circle class="lead ${kind}" cx="${x1}" cy="${y1}" r="${kind === "own" ? 3.5 : 2.5}"/>${isArrow(id) ? `<circle class="lead ${kind}" cx="${to.x}" cy="${to.y}" r="2.5"/>` : ""}`);
  }
  $("leaders").innerHTML = lines.join("") + ui.rubber;
}

// ---------- the selection in the D2 text: its lines, more quietly the lines of what it joins, and a line from each to its part on the sheet ----------
const ends = (arrow) => [ui.shapes.get(arrow)?.src, ui.shapes.get(arrow)?.dst];
/** What the selection joins: the two ends of an arrow, or the arrows of a block. */
const kinOf = (sel) => (!sel ? [] : isArrow(sel) ? ends(sel).filter((id) => ui.places.has(id)) : [...ui.places.keys()].filter((id) => isArrow(id) && ends(id).includes(sel)));
/** The lines of the text that set something on a part, from 0: its own line, its shape, a style, a label. The lines about what stands inside a block are not its own.
    shortcut: a glob is no line of a part, and an arrow is known by its two ends, its sign and its number: ask the engine for the places of an arrow when it gives them. */
function linesOn(id) {
  const {name = "", from, to} = ui.places.get(id) ?? {}, own = [], text = cur().source.split("\n");
  for (let line = from?.[0] ?? 0; line <= (to?.[0] ?? -1); line++) own.push(line);
  const rows = (block, arrow) => (ui.objects.get(block)?.references ?? []).filter(({key, key_path_index: at, map_key_edge_index: edge}) => edge >= 0 === arrow && (arrow || !ui.places.has([id, wordOf(key.path[at + 1])].join("."))) && !key.path.some((part) => wordOf(part)?.includes("*"))).map(({key}) => lib.placeOf(key.range).from[0]);
  if (!isArrow(id)) return new Set([...own, ...rows(id, false)]);
  const [src, dst] = ends(id), theirs = new Set(rows(dst, true)), [, sign, n] = / (<->|->|<-|--) .*\[(\d+)\]$/.exec(name) ?? [], signs = {"->": ["->", "<-"], "<-": ["->", "<-"]}[sign] ?? [sign];
  return new Set([...own, ...rows(src, true).filter((line) => theirs.has(line) && signs.some((it) => text[line].includes(` ${it} `)) && text[line].includes(`)[${n}]`))]);
}
const wordOf = (part) => part && Object.values(part)[0].value?.map?.((piece) => piece.string ?? "").join("");
function bands() {
  const box = $("bands"), it = cur(), marks = new Map(), sel = ui.sel, kin = kinOf(sel);
  ui.leads = [];
  for (const group of pic.querySelectorAll("[data-block]")) group.classList.toggle("kin", kin.includes(group.dataset.block)); // what the selection joins glows on the sheet too
  if (sel && app.dataset.code === "on" && it.editor) {
    for (const id of kin) for (let {from, to} = ui.places.get(id), line = from?.[0] ?? 1; line <= (to?.[0] ?? 0); line++) marks.set(line, ["near", id]);
    for (const line of linesOn(sel)) marks.set(line, ["own", sel]);
  }
  box.style.bottom = it.editor ? `${Math.max(0, it.host.getBoundingClientRect().bottom - it.editor.area.getBoundingClientRect().bottom)}px` : ""; // the words of a problem stand under the text: no mark goes over them
  const edge = box.getBoundingClientRect(), total = it.source.split("\n").length;
  box.classList.toggle("long", Boolean(it.editor?.overflows)); // the ticks at the edge are for a text that does not fit
  let last = null;
  box.replaceChildren(...[...marks].sort(([a], [b]) => a - b).flatMap(([line, [kind, id]]) => {
    const row = it.editor.lineBox(line), tick = make("i", {className: `tick ${kind}`}), band = make("i", {className: `band ${kind}`});
    tick.style.top = `${(line + .5) / total * 100}%`; // where the line is in the whole text
    if (!row || row.bottom <= edge.top || row.top >= edge.bottom) return [tick];
    band.style.cssText = `top:${row.top - edge.top}px;height:${row.height}px`;
    if (last?.id !== id || last.line !== line - 1) ui.leads.push({id, kind, x: frame.dock === "side" ? edge.right : endOf(line), y: clamp(row.top + row.height / 2, edge.top + 4, edge.bottom - 4)}); // lines that follow one another have one lead
    last = {id, line};
    return [tick, band];
  }));
  place();
}
/** Where the words of a line end, on the screen: under the sheet the text has room there, and a lead goes up from it. */
function endOf(line) {
  const words = document.createRange();
  words.selectNodeContents(cur().host.querySelectorAll(".d2e-line")[line]);
  return words.getBoundingClientRect().right + 14;
}
$("sources").addEventListener("scroll", bands, true); // a scroll does not bubble: the listener takes it on its way down

// ---------- drawing the text ----------
/** Where each block stood, to move it from there to its new place. */
const centers = () => new Map([...pic.querySelectorAll("[data-block]")].filter((group) => !isArrow(group.dataset.block)).map((group) => { const b = group.getBBox(); return [group.dataset.block, [b.x + b.width / 2, b.y + b.height / 2]]; }));
function morph(before) {
  if (!ui.motion) return;
  for (const group of pic.querySelectorAll("[data-block]")) {
    const id = group.dataset.block, was = before.get(id);
    if (isArrow(id) || !was) { group.animate([{opacity: 0}, {opacity: 1}], {duration: 240, delay: before.size ? 160 : 0, easing: "ease-out", fill: "backwards"}); continue; }
    const b = group.getBBox(), dx = was[0] - b.x - b.width / 2, dy = was[1] - b.y - b.height / 2;
    if (Math.abs(dx) + Math.abs(dy) > .5) group.animate([{transform: `translate(${dx}px,${dy}px)`}, {transform: "none"}], {duration: 360, easing: "cubic-bezier(.2,.8,.2,1)"});
  }
}
/** The notice of a block that only an arrow or a style names: what happened, and the two ways out. */
function loose() {
  const [first] = ui.loose, more = ui.loose.length - 1;
  $("loose").hidden = !first;
  if (first) $("loose-text").textContent = `“${labelOf(first.id)}” is not declared: only an arrow or a style names it. A typo makes such a block.${more ? ` ${more} more after it.` : ""}`;
}
$("loose-keep").onclick = () => act(fullId(ui.loose[0].id));
$("loose-show").onclick = () => { showCode(true); select(ui.loose[0].id); };
/** The object of the graph behind each block of the picture: its attributes, and the places of the text that name it. Both lists have one order, and the graph has more. */
function objectsOf(graph, {shapes = []}) {
  let from = 0;
  return new Map(shapes.map(({id}) => { const at = graph.objects.findIndex((it, n) => n >= from && `.${id}`.endsWith(`.${it.id}`)); if (at >= 0) from = at + 1; return [id, graph.objects[at]]; }));
}
/** Whether the sheet shows the open diagram and its open board, with this text or an earlier one. */
const onSheet = () => ui.sheet.it === cur() && ui.sheet.board === ui.board;
function paint(svg, compiled, colors) {
  const fresh = !onSheet(), before = fresh ? new Map() : centers();
  ui.sheet = {it: cur(), board: ui.board};
  pic.innerHTML = svg;
  const outer = pic.firstElementChild, box = (outer.querySelector("svg") ?? outer).viewBox.baseVal;
  // the sheet has the coordinates of D2: a block that D2 leaves in its place stays in its place on the screen
  outer.style.cssText = `left:${box.x}px;top:${box.y}px;width:${box.width}px;height:${box.height}px`;
  ui.places = lib.placesOf(compiled, ui.board);
  ui.box = ui.places.size ? {x: box.x, y: box.y, width: box.width, height: box.height} : null;
  $("empty").hidden = Boolean(ui.box);
  $("empty").firstElementChild.textContent = `This ${lib.frontOf(compiled) === null ? "diagram" : "board"} is empty`;
  const {graph, diagram: board = {}} = lib.boardIn(compiled, ui.board) ?? {};
  ui.objects = objectsOf(graph, board);
  ui.way = graph?.root.attributes.direction.value || "down";
  ui.sequence = board.root?.sequenceRole === "container";
  ui.shapes = new Map([...(board.shapes ?? []), ...(board.connections ?? [])].map((it) => [it.id, it]));
  ui.boards = lib.boardsOf(compiled.diagram);
  ui.inks = new Map([...svg.matchAll(/\.fill-([A-Z]+\d)\{fill:(#\w{6})/g)].map((found) => [found[1], found[2].toUpperCase()])); // the colors of the theme by their names in D2
  for (const group of outer.querySelectorAll("g[class]")) {
    const id = lib.idFromClass(group.classList[0]);
    if (id === null || !ui.places.has(id)) continue;
    group.dataset.block = id;
    group.setAttribute("tabindex", "0");
    group.setAttribute("role", "button");
    group.setAttribute("aria-label", `${ui.places.get(id).label}: select`);
  }
  // a block that no line declares, on this board: marked on the sheet and named over it, with the two ways out
  ui.loose = lib.undeclaredIn(compiled).filter((it) => it.board === ui.board && ui.places.has(it.id));
  for (const {id} of ui.loose) groupOf(id)?.classList.add("loose");
  loose();
  setMarks();
  $("map-pic").src = asImage(svg);
  // a picture holds only the colors that it uses, and the page needs the others too: a small picture on a dark theme would leave dark words on it
  if (app.dataset.mode !== "read") root.style.cssText = lib.paletteOf(colors);
  morph(before);
  if (!ui.places.has(ui.linking)) ui.linking = null;
  if (!ui.places.has(ui.sel)) ui.sel = null; else groupOf(ui.sel).classList.add("sel");
  if (ui.writer && !ui.places.has(ui.writer.id) && !writerEdited()) closeWriter(); // its block left the text; a card with the reader's words stays: they are applied when the block is back
  boards(); pins(); quick(); target();
  $("code-info").textContent = `D2 ${VERSION} · ${ui.ms} ms`;
  if (ui.auto) fit(!fresh);
  bands();
  mapNow();
  follow();
}
/** Draws the text of the diagram. A text with an error leaves the last good picture and says where the error is. */
async function draw() {
  if (!cur()) return null; // a page with no diagram
  const it = cur(), turn = ++ui.turn, text = it.source, started = performance.now();
  const both = (source) => { const map = d2.compile(source, lib.optionsFor(source)); return Promise.all([pictureOf(source, ui.board, "s"), map, map.then(({diagram: {config}}) => { it.drawn = {text: source, config}; return colorsOf(lib.lookOf(source, config)); })]); };
  const mark = (bad) => { const now = it.steps[it.at]; if (now.text === text && Boolean(now.bad) !== bad) { now.bad = bad; time(); } }; // the history says which of its texts do not draw
  let out;
  try { out = await both(text); } catch (error) {
    if (turn !== ui.turn) return null; // a later edit is already on its way: null says that this text was not refused
    // a board that the text no longer has: back to the first one
    if (ui.board) { const map = await d2.compile(text, lib.optionsFor(text)).catch(() => null); if (map && !lib.boardsOf(map.diagram).includes(ui.board)) { Object.assign(ui, {board: "", linking: null}); return draw(); } }
    const list = lib.problemsOf(error), first = list[0];
    mark(true);
    it.problems = list;
    it.editor?.problems(list);
    $("banner").textContent = `${first.from ? `Line ${first.from[0] + 1}: ` : ""}${first.message}.${it.good === undefined ? "" : " The sheet shows the last text that draws."}`;
    $("banner").hidden = false;
    // the last good text stays in the picture. The sheet can still show another diagram: then this one's is drawn, or an empty sheet when it has none
    if (!onSheet()) { out = await both(it.good ?? lib.BLANK).catch(() => null); if (out && turn === ui.turn) paint(...out); }
    return turn === ui.turn ? false : null;
  }
  const found = await lib.findingsIn(d2, text, out[1], noIcon);
  if (turn !== ui.turn) return null; // a later edit is already on its way
  ui.ms = Math.round(performance.now() - started);
  it.good = text;
  it.problems = [...lib.unsetIn(text), ...found.errors, ...found.warnings]; // warnings: the text draws, and only the build refuses it
  it.editor?.problems(it.problems);
  $("banner").hidden = true;
  mark(false);
  const front = lib.frontOf(out[1]) ?? "";
  if (ui.board !== front) pictureOf(text, front, "t").then((svg) => thumb(it, svg, text, front), () => {}); else thumb(it, out[0], text, front);
  paint(...out);
  time();
  return true;
}
/** A picture with nothing on it: the diagram has no block yet. */
const bareSvg = (svg) => !/<g\b/.test(svg);
/** Keeps the small picture of a diagram, that of its board `front`. `text` is the text that it is about: the picture is an earlier one when that text does not draw. */
function thumb(it, svg, text, front) {
  const late = svg !== it.svg && it.shown?.isConnected; // Read opened before this text was drawn
  Object.assign(it, {svg, svgOf: text, front});
  it.img.src = asImage(svg);
  it.img.hidden = bareSvg(svg);
  if (late) { it.shown.replaceWith(shownOf(it)); outline(); }
}
/** Draws the small picture of a diagram anew when its text is a later one: the sheet draws only the open diagram, and the reader can leave a text before it is drawn. */
async function shoot(it) {
  const text = it.source;
  if (it.svgOf === text) return;
  for (const one of new Set([text, it.good ?? text])) {
    let svg = await pictureOf(one, "", "t").catch(() => null), front = "";
    if (svg && bareSvg(svg)) { front = lib.frontOf(await d2.compile(one, lib.optionsFor(one))) ?? ""; if (front) svg = await pictureOf(one, front, "t"); }
    if (it.source !== text) return; // a later edit is already on its way
    if (svg) { it.good = one; return thumb(it, svg, text, front); }
  }
}
async function thumbs() {
  for (const it of doc.diagrams) if (it !== cur()) await shoot(it);
}

// ---------- Vim keys: one switch for every text of the page ----------
const attachVim = vimAdapter(initVim), vims = new Set(); // one engine: what `y` takes in one text, `p` puts into another
/** Vim on a text field, for as long as the switch is on. `show(mode)` gets the name of its mode, "" without Vim. Gives the way to end it with the field. */
function vimFor(area, options, show) {
  let vim = null;
  const set = (on) => { if (on === Boolean(vim)) return; if (on) vim = attachVim(area, {...options, onMode: show}); else { vim.detach(); vim = null; show(""); } };
  vims.add(set);
  set(frame.vim);
  return () => { set(false); vims.delete(set); };
}
function setVim(on) { lay({vim: on}); for (const set of vims) set(on); }

// ---------- the text editor of each diagram ----------
const measured = new ResizeObserver(() => { if (cur()) bands(); }); // the editor measures its lines after it shows them: the marks follow. An editor that leaves with the last diagram has nothing to mark
function editorOf(it) {
  if (it.editor) return it.editor;
  it.editor = d2Editor(it.host, it.source, (text) => {
    it.source = text;
    changed();
    clearTimeout(ui.wait);
    if (ui.direct) return;
    typed(it);
    ui.wait = setTimeout(draw, 160);
  }, {hljs, undo, redo});
  it.editor.problems(it.problems ?? []); // an editor that opens after the drawing
  for (const part of [it.editor.body, it.editor.area]) measured.observe(part);
  const away = () => { showCode(false); stage.focus({preventScroll: true}); };
  it.unvim = vimFor(it.editor.area, {language: "d2", undo, redo, commands: {w: format, q: away, wq: () => { format(); away(); }}}, (mode) => { it.vim = mode; settle(it); if (it === cur()) $("vim-mode").textContent = mode; });
  return it.editor;
}
/** One drawing action: a line of D2 at the end of the text. Gives the ids that the line made, or null when D2 does not take the line.
    With `key`, the line sets one property: the earlier line that sets the same property leaves the text, so the text does not grow with every change.
    A line that holds more than that one value stays: a second statement after ";", a map in braces, a comment. The new line after it wins. */
async function act(line, key = null) {
  const {source} = cur(), old = key === null ? null : lib.lineOf(source, key);
  return change(line.split("\n")[0], (editor) => {
    if (!old) return editor.append(line);
    const rest = (source.slice(0, old.from) + source.slice(old.to)).replace(/\n*$/, "");
    editor.replace(`${rest && `${rest}\n`}${line}\n`);
  });
}
/** One change of the open text as one step of its history, `what`. Gives the ids that it made, or null when D2 does not take the new text: then the text stays as it was. undefined: a later text took over before this one was drawn, on this diagram or on another one, so the change stays and nothing is known about it. */
async function change(what, run) {
  const it = cur(), editor = editorOf(it), before = new Set(ui.places.keys()), {steps, at, was} = it;
  clearTimeout(ui.wait);
  ui.direct = true;
  run(editor);
  ui.direct = false;
  step(it, {what, drawn: true});
  // the way back of an action that must leave no trace: the steps stand as they were before it
  const back = ui.back = () => { Object.assign(it, {steps, at, was}); return jump(at, it); };
  const drawn = await draw();
  if (drawn) return [...ui.places.keys()].filter((id) => !before.has(id));
  if (drawn === null) return undefined;
  const why = it.problems?.[0]?.message ?? "D2 does not take this change";
  await back();
  say(`Not drawn: ${why}`, true);
  return null;
}
const put = (path, value) => act(`${path}: ${value}`, path);
async function format() {
  const it = cur(), sent = it.source, text = await d2.format(sent).catch(() => null);
  if (!doc.diagrams.includes(it)) return;
  if (it.source !== sent) return say("The text changed while Format worked, so it stays as you typed it. Format it again."); // never over a newer text
  if (text === null) return say("Format works on a text that draws.", true);
  if (text === it.source) return say("The text is already formatted");
  putText(it, text);
  step(it, {what: "Format"});
  return draw();
}
/** The part of the diagram that a line of the text belongs to: of all parts that hold the line, the one with the fewest lines. */
function atLine(line) {
  let best = null, least = Infinity;
  for (const [id, at] of ui.places) {
    const size = at.from && at.to ? at.to[0] - at.from[0] : -1;
    if (size >= 0 && at.from[0] <= line && line <= at.to[0] && size < least) { best = id; least = size; }
  }
  return best;
}
const light = (id) => { for (const group of pic.querySelectorAll("[data-block]")) group.classList.toggle("hot", id !== null && group.dataset.block === id); };
// the cursor in the text selects the part of its line on the sheet; the mouse over a line lights it
function peek() {
  const id = atLine(cur().editor.cursorLine());
  if (id !== ui.sel) select(id, false); else bands();
}
$("sources").addEventListener("keyup", peek);
$("sources").addEventListener("pointerup", peek);
$("sources").addEventListener("pointermove", (event) => light(atLine(cur().editor.lineAt(event.clientY))));
$("sources").addEventListener("pointerleave", () => light(null));

// ---------- the selection and its toolbar ----------
// every shape of D2 0.12 that a block can have; the last ones are special: text, code, a class, a table. A port has a button of its own.
// `image` is not here: it needs the address of a picture, and the page takes no file and no network.
const SHAPES = ["rectangle", "square", "page", "parallelogram", "document", "cylinder", "queue", "package", "step", "callout", "stored-data", "person", "c4-person", "diamond", "oval", "circle", "hexagon", "cloud",
  "text", "code", "class", "sql-table"];
// a diagram inside a block is a layout of that block, and a sequence has shapes of its own: D2 refuses those in any other place
const INSIDE = {"layout: sequence": "sequence diagram", "layout: hierarchical": "hierarchy"}, GROUPS = ["edge-group", "actor-group"], CHECKPOINT = "sequence-diagram-checkpoint";
/** The shapes that D2 takes for a block of the sheet. In a sequence that depends on where the block stands and on its messages. */
function shapesFor(id) {
  const role = ui.shapes.get(id)?.sequenceRole, inside = (end) => end.startsWith(`${id}.`);
  if (!role || role === "container") return [...SHAPES, ...Object.keys(INSIDE)];
  const parent = id.slice(0, Math.max(0, id.length - (ui.objects.get(id)?.id.length ?? 0) - 1)), nested = ui.shapes.get(parent)?.sequenceRole === "group", groups = nested && shapeOf(parent) === "actor-group" ? ["actor-group"] : GROUPS; // only an edge group holds an edge group
  if (role === "group") {
    const held = [...ui.shapes].filter(([it, {sequenceRole}]) => sequenceRole === "group" && inside(it)).map(([it]) => shapeOf(it));
    return held.includes("edge-group") ? ["edge-group"] : held.length ? groups : [...SHAPES, ...groups];
  }
  const full = [...ui.places.keys()].some((it) => !isArrow(it) && inside(it)), talks = [...ui.shapes.values()].some((it) => it.sequenceRole === "message" && [it.src, it.dst].some((end) => end === id || inside(end)));
  if (role === "actor") return [...SHAPES, ...(talks ? [] : [...(full || nested ? [] : [CHECKPOINT]), ...groups])];
  return talks || full ? [] : [...SHAPES, "actor"]; // on a lifeline: a note, an event, the actor once more. A span that has a message takes no shape
}
const shapeName = (shape) => INSIDE[shape] ?? shape;
/** The line that gives a block its shape: [what it sets, its value]. */
const shapeLine = (key, shape) => (INSIDE[shape] ? [`${key}.layout`, shape.slice("layout: ".length)] : [`${key}.shape`, shape]);
/** The picture of a shape. D2 itself draws it, in the theme of the diagram. */
function glyph(shape) {
  const img = make("img", {alt: ""}), {theme, sketch, colors} = lookNow();
  const drawing = {text: "x: Text {shape: text}", code: 'x: "a = 1" {shape: code}', class: 'x: C {"+id": int; shape: class}', "sql-table": "x: T {id: int; shape: sql-table}", "layout: sequence": 'x: "" {layout: sequence; a -> b}', "layout: hierarchical": 'x: "" {layout: hierarchical; a -> b; a -> c}',
    "sequence-diagram-checkpoint": 'layout: sequence; a: ""; b: ""; a -> b; x: "" {shape: sequence-diagram-checkpoint}; b -> a', "edge-group": 'layout: sequence; a: ""; b: ""; x: "" {shape: edge-group; a -> b}',
    "actor-group": 'layout: sequence; x: "" {shape: actor-group; a: ""; b: ""}; x.a -> x.b', actor: 'layout: sequence; a: ""; b: ""; a -> b; b.x: "" {shape: actor}'}[shape] ?? `x: "" {shape: ${shape}}`; // a special shape shows what it holds
  cached(`shape:${shape}|${JSON.stringify([theme, sketch, colors])}`, () => d2.renderSVG(drawing, {layout: drawing.includes("layout:") ? "tala" : "dagre", themeID: theme, sketch, ...(colors && {themeOverrides: colors}), pad: 6, noXMLTag: true, salt: `g${shape.replace(": ", "-")}`})).then((src) => { img.src = src; }, () => {});
  return img;
}
// highlighter colors for a fill and for a line, on a light and on a dark theme
const MARKERS = {fill: {light: ["#FFF4CC", "#DFF5E1", "#FDE2E2", "#E0ECFF", "#EDE4FF", "#FFE8CC"], dark: ["#5C4B00", "#0F4A2A", "#5A1F1F", "#1E3A6E", "#3D2A6E", "#5A3510"]},
  stroke: {light: ["#C77700", "#0A7A4B", "#B3261E", "#0D32B2", "#6B3FA0", "#676C7E"], dark: ["#FFD166", "#7FDCAB", "#FFB4AB", "#9DB7FF", "#CDB4FF", "#C2C6D6"]}};
const HEADS = ["triangle", "arrow", "diamond", "circle", "box", "cross", "cf-one", "cf-many", "cf-one-required", "cf-many-required", "none"];
const idAt = (target) => { for (let group = target?.closest?.("[data-block]"); group; group = group.parentNode.closest?.("[data-block]")) if (ui.places.has(group.dataset.block)) return group.dataset.block; return null; };
const blockAt = (target) => { const id = idAt(target); return id && !isArrow(id) ? id : null; };
function select(id, show = true) {
  const next = id && ui.places.has(id) ? id : null;
  if (next !== ui.sel) ui.menu = null;
  ui.sel = next;
  for (const group of pic.querySelectorAll(".sel")) group.classList.remove("sel");
  const at = next && ui.places.get(next);
  if (next) groupOf(next)?.classList.add("sel");
  // the editor takes the focus to show the line; the sheet takes it back, so that the keys act on the block
  if (show && at?.from && cur().editor && app.dataset.code === "on") { cur().editor.select(at.from, at.to); stage.focus({preventScroll: true}); }
  target(); quick(); lights(); bands();
}
function quick() {
  const bar = $("quick"), id = ui.sel, at = id && ui.places.get(id), held = [...bar.querySelectorAll("button")].indexOf(document.activeElement);
  const hold = () => { if (held >= 0) bar.querySelectorAll("button")[held]?.focus({preventScroll: true}); }; // the bar is built anew: the key focus stays on its button
  bar.hidden = !at || !$("inline").hidden || !$("maker").hidden || !$("writer").hidden;
  if (bar.hidden) return;
  const it = ui.shapes.get(id) ?? {}, arrow = isArrow(id), key = fullId(id), link = groupOf(id)?.closest("a"), port = it.portMarker !== undefined, shapes = arrow || port ? [] : shapesFor(id);
  const tool = (label, html, run, more = {}) => make("button", {type: "button", title: label, ariaLabel: label, innerHTML: html, onclick: run, ...more});
  const menu = (name, label, html) => tool(label, html, () => { if (unsure(id)) return; ui.menu = ui.menu === name ? null : name; quick(); place(); }, {ariaPressed: String(ui.menu === name)});
  const chip = (label, on, name, value) => make("button", {type: "button", textContent: label, ariaPressed: String(Boolean(on)), onclick: () => put(`${key}.${name}`, value)});
  const ink = make("i", {className: "swatch"}), color = menu("ink", arrow ? "Color" : "Fill", "");
  ink.style.background = ui.inks.get(arrow ? it.stroke : it.fill) ?? (arrow ? it.stroke : it.fill) ?? "transparent";
  color.append(ink);
  const row = make("div", {className: "row"}, make("button", {type: "button", className: "label", title: arrow ? "Rename (Enter)" : "Change what it says: words, Markdown, code, a formula (Enter)", onclick: () => rename(id)}, make("span", {textContent: labelOf(id)})));
  // the buttons stand in two groups, how it looks and what to do with it: on a narrow sheet the row breaks between them, never inside
  const looks = make("div", {className: "group"}), acts = make("div", {className: "group"});
  row.append(looks, acts);
  if (port) looks.append(menu("side", "Side of the block where the port stands", icon("side")), menu("mark", "Mark of the port", icon("port")));
  else if (!arrow && shapes.length) looks.append(menu("shape", "Shape", icon("shape")));
  looks.append(color, menu("line", "Line", icon("line")));
  if (arrow) looks.append(menu("head", "Arrowhead", icon("arrow")));
  if (!arrow) acts.append(tool("Connect to another block", icon("arrow"), () => { ui.linking = id; say("Choose the target block: click it, or Tab to it and press Enter. Esc cancels."); }));
  if (["rectangle", "square", "diamond"].includes(it.type) && !port && !(it.sequenceRole && it.sequenceRole !== "container")) acts.append(tool("Add a port: a named point on the edge, where arrows land", icon("port"), () => addPort(id)));
  if (link) acts.append(tool("Open its board", icon("layers"), () => openLink(link)));
  acts.append(tool("Note (C)", icon("note"), compose), tool("Delete (⌫)", icon("trash"), () => remove(id), {className: "danger"}));
  bar.replaceChildren(row);
  if (!ui.menu) return hold();
  const more = make("div", {className: "menu", role: "group", ariaLabel: {shape: "Shape", ink: "Color", line: "Line", head: "Arrowhead", side: "Side of the port", mark: "Mark of the port"}[ui.menu]});
  const {layout, port: {side} = {}} = ui.objects.get(id)?.attributes ?? {};
  if (ui.menu === "shape") for (const shape of shapes) {
    const on = shape === (INSIDE[shape] ? `layout: ${layout?.value}` : shapeOf(id)), [what, value] = shapeLine(key, shape);
    more.append(make("button", {type: "button", className: "glyph", title: shapeName(shape), ariaLabel: shapeName(shape), ariaPressed: String(on), onclick: () => put(what, on && INSIDE[shape] ? "null" : value)}, glyph(shape))); // a layout goes away as it came: the block keeps its shape
  }
  if (ui.menu === "ink") for (const hex of new Set([...MARKERS[arrow ? "stroke" : "fill"][root.style.colorScheme === "dark" ? "dark" : "light"], ...ui.inks.values()])) {
    const dot = make("button", {type: "button", className: "ink", title: hex, ariaLabel: hex, onclick: () => put(`${key}.style.${arrow ? "stroke" : "fill"}`, `"${hex}"`)});
    dot.style.background = hex;
    more.append(dot);
  }
  if (ui.menu === "line") more.append(chip("Dashed", it.strokeDash > 0, "style.stroke-dash", it.strokeDash > 0 ? 0 : 4), chip("Bold", it.strokeWidth >= 4, "style.stroke-width", it.strokeWidth >= 4 ? 2 : 4),
    ...(arrow ? [chip("Animated", it.animated, "style.animated", !it.animated)] : [chip("Many", it.multiple, "style.multiple", !it.multiple), chip("Shadow", it.shadow, "style.shadow", !it.shadow), chip("3D", it["3d"], "style.3d", !it["3d"])]));
  if (ui.menu === "side") for (const name of ["auto", "left", "right", "top", "bottom"]) more.append(chip(name, (side || "auto") === name, "shape.side", name));
  if (ui.menu === "mark") for (const name of ["square", "tab", "none"]) more.append(chip(name, it.portMarker === name, "shape.icon", name));
  if (ui.menu === "head") for (const head of HEADS) more.append(chip(head, it.dstArrow === head, "target-arrowhead.shape", head));
  bar.append(more);
  hold();
}

// ---------- drawing with the mouse ----------
function inline(near, value, placeholder, done) {
  stopPlay(); // the next board would close the field
  const box = $("inline");
  Object.assign(box, {hidden: false, value, placeholder, ariaLabel: placeholder});
  ui.inline = done;
  box.onblur = () => { if (box.value.trim() === value.trim()) closeInline(); else applyInline(); }; // a press beside the field applies a changed text, as Enter does
  box.style.width = `${clamp(near.width, 180, 320)}px`;
  const mid = near.top + near.height / 2;
  ui.seat = () => seat(box, {left: near.left, width: near.width, top: mid, bottom: mid}, {gap: -20}); // over the middle of the label
  ui.seat();
  quick();
  box.focus();
  box.select();
}
let pressing = null; // a press of the mouse that has not reached its target: what waits for it
addEventListener("mousedown", () => { pressing ??= []; }, true); // a drag or a menu of the system can end a press without "mouseup": what waits then runs after the next one
const pressOver = () => { const waits = pressing ?? []; pressing = null; for (const run of waits) run(); };
addEventListener("mouseup", () => setTimeout(pressOver), true); // after the click
/** Runs what builds the buttons of the page anew: during a press only after it, or the pressed button would be gone before its click. */
const afterPress = (run) => (pressing ? void pressing.push(run) : run());
function applyInline() {
  if ($("inline").hidden) return; // Escape closed it: the focus leaves after that
  const text = $("inline").value.trim(), done = ui.inline;
  closeInline();
  if (text) done(text);
}
function closeInline() {
  if ($("inline").hidden) return;
  $("inline").hidden = true;
  ui.inline = ui.seat = null;
  quick(); place();
  stage.focus({preventScroll: true});
}
$("inline").onkeydown = (event) => {
  event.stopPropagation();
  if (event.key === "Escape") closeInline();
  if (event.key !== "Enter" || event.shiftKey) return;
  event.preventDefault();
  pressOver(); // Enter waits for no press
  applyInline();
};
/** Says why an arrow takes no change from the mouse, when the text cannot tell it from another one. */
const unsure = (id) => Boolean(ui.places.get(id)?.unsure) && (say("The text has more than one arrow between these blocks and cannot tell this one from the others. Change it in the D2 text.", true), true);
function rename(id) {
  const at = ui.places.get(id);
  if (!at || unsure(id)) return;
  if (!isArrow(id)) return write(id);
  inline(groupOf(id).getBoundingClientRect(), ui.shapes.get(id)?.label ?? "", isArrow(id) ? "Label the arrow, or Esc" : "Label", (text) => act(lib.renameLine(fullId(id), text), `${fullId(id)}.label`));
}
// ---------- what a block says: plain words, Markdown, code in a language, or a formula ----------
// the languages that the menu offers; D2 colors more, and the menu keeps the language that a block already has
const LANGS = ["go", "python", "javascript", "typescript", "json", "yaml", "sql", "bash", "rust", "java", "kotlin", "swift", "c", "cpp", "csharp", "ruby", "php", "html", "css", "xml", "toml", "dockerfile", "hcl", "protobuf", "graphql", "diff", "d2", "text"];
const KINDS = [["text", "Text", "Plain words"], ["md", "Markdown", "Headings, lists, bold, tables"], ["code", "Code", "Code in the colors of its language"], ["latex", "LaTeX", "A formula"]];
const kindOf = (it) => (it?.language === "markdown" ? "md" : it?.language === "latex" ? "latex" : it?.language || it?.type === "code" ? "code" : "text");
/** What a block says, as D2 text. Markdown, code and formulas go in a block string, closed by a mark that the text does not hold. */
function labelText(kind, text, lang) {
  if (kind === "text") return lib.quoted(text);
  const [open, close] = [["|", "|"], ["||", "||"], ["|||", "|||"]].find(([, end]) => !text.includes(end)) ?? ["|`", "`|"];
  return `${open}${kind === "code" ? lang : kind}\n${text.split("\n").map((line) => line && `  ${line}`).join("\n")}\n${close}`;
}
/** What Enter types in code after the text `line` of its line: the line break and the indentation of that line, spaces or tabs as they are, one step deeper after a sign that opens a block. */
const newLine = (line) => { const pad = /^[ \t]*/.exec(line)[0]; return `\n${pad}${/[{[(:]\s*$/.test(line) ? (pad.includes("\t") ? "\t" : "  ") : ""}`; };
let endVim = () => {}; // of the card: Vim for Markdown, code and formulas. A name of plain words is typed and applied with Enter, so Vim leaves it alone
/** The card under a block, where the reader writes what the block says. A draft {kind, text, lang} fills the card with a text that is not in the diagram yet. */
function write(id, draft = null) {
  const it = ui.shapes.get(id) ?? {}, box = $("writer"), plain = $("writer-text"), rich = $("writer-md"), paper = $("writer-paint").firstChild, was = kindOf(it), lang = draft?.lang ?? (was === "code" ? (it.language === "golang" ? "go" : it.language || "text") : ui.lang);
  stopPlay(); // the next board would close the card
  closeInline(); closeMaker();
  if (ui.sel !== id) select(id);
  ui.writer?.pane?.destroy(); // the card goes from one block to another
  ui.writer = {id, kind: was, was: it, text: it.label ?? "", lang, area: plain, pane: null, keys: null, mode: ""};
  $("writer-row").querySelector(".ask .primary")?.click(); // a question that an earlier text left open
  /** The field is as high as its text, up to the room of the sheet; a longer text scrolls in it. */
  const grow = () => {
    const {area} = ui.writer, shell = area === plain ? plain : rich;
    area.style.setProperty("height", "0", "important"); // OverType sets the height of its field with !important too
    const high = area.scrollHeight + 2;
    area.style.removeProperty("height");
    shell.style.height = `${Math.min(high, 420, stage.clientHeight - 16 - (box.offsetHeight - shell.offsetHeight))}px`; // the buttons of the card stay on the sheet
    ui.seat();
  };
  // shortcut: the whole code is colored again at each key, color only the changed lines as the D2 text does when blocks hold code of hundreds of lines
  const paint = () => {
    const name = $("writer-lang").value, colors = ui.writer.kind === "code" && hljs.getLanguage(name);
    $("writer-field").classList.toggle("painted", Boolean(colors));
    paper.innerHTML = colors ? hljs.highlight(plain.value, {language: name, ignoreIllegals: true}).value : "";
  };
  plain.onscroll = () => { paper.style.translate = `${-plain.scrollLeft}px ${-plain.scrollTop}px`; }; // the colors stay under their letters
  ui.seat = () => { const block = groupOf(id); if (block) seat(box, block.getBoundingClientRect()); };
  const pick = (kind) => {
    const text = ui.writer.area.value; // the words go with the reader from one kind to another
    endVim(); // before its text field leaves
    endVim = () => {};
    ui.writer.pane?.destroy();
    $("writer-tools").replaceChildren();
    ui.writer.kind = box.dataset.kind = kind;
    Object.assign(ui.writer, {area: plain, pane: null, keys: null});
    if (kind === "md") {
      // Markdown has the editor of the page: its colors and its tools. The diagram is its preview
      const pane = mdPane(rich, text, {OverType, hljs, change: grow}), {tools, keys} = markdownTools(pane.textarea);
      pane.textarea.setAttribute("aria-describedby", "writer-hint");
      $("writer-tools").append(tools);
      Object.assign(ui.writer, {area: pane.textarea, pane, keys});
    } else plain.value = text;
    const {area} = ui.writer;
    press($("writer-kind"), kind);
    $("writer-lang").hidden = kind !== "code";
    const hint = (mode) => { if (ui.writer) ui.writer.mode = mode; $("writer-hint").textContent = kind === "text" ? "↵ applies · ⇧↵ new line" : mode ? `${mode} · :wq applies · :q cancels` : "⌘↵ applies · Esc cancels · ⇧Tab leaves"; };
    hint("");
    paint();
    grow();
    area.focus();
    const apply = () => box.requestSubmit();
    // shortcut: gc writes "# " in every language here, give the adapter the comment signs of the languages when readers edit much code in this card
    endVim = kind === "text" ? () => {} : vimFor(area, {language: kind === "md" ? "markdown" : "d2", commands: {w: apply, wq: apply, x: apply, q: (force) => (force ? closeWriter() : leaveWriter())}}, hint);
  };
  $("writer-lang").replaceChildren(...[...new Set([...LANGS, lang])].map((name) => make("option", {value: name, textContent: name})));
  $("writer-lang").value = lang;
  segment($("writer-kind"), KINDS, pick);
  // D2 keeps a label that its own line made Markdown or code as such; a label that this card wrote goes with its line
  if (was !== "text" && !lib.lineOf(cur().source, `${fullId(id)}.label`)) Object.assign($("writer-kind").querySelector("[value=text]"), {disabled: true, title: "D2 keeps Markdown and code as they are: pick Markdown for plain words"});
  $("writer-lang").onchange = paint;
  plain.value = draft?.text ?? ui.writer.text;
  plain.oninput = () => { paint(); grow(); };
  box.hidden = false;
  pick(draft?.kind ?? was);
  if (was === "text" && !draft) plain.select(); // a name is typed anew; code and Markdown are changed in place
  quick();
}
function closeWriter() {
  if ($("writer").hidden) return;
  endVim();
  endVim = () => {};
  ui.writer?.pane?.destroy();
  $("writer-tools").replaceChildren();
  $("writer").hidden = true;
  ui.writer = ui.seat = null;
  quick(); place();
  stage.focus({preventScroll: true});
}
const escapes = () => !frame.vim || ui.writer?.kind === "text" || Boolean(ui.maker); // with Vim, Esc is a key of Vim and leaves no card; a name of plain words has no Vim
const writerEdited = () => ui.writer.area.value !== ui.writer.text || ui.writer.kind !== kindOf(ui.writer.was) || (ui.writer.kind === "code" && $("writer-lang").value !== ui.writer.lang);
/** Closes the card when nothing changed; a changed text makes the card ask first. */
const leaveWriter = () => (writerEdited() ? ask($("writer-row"), "Discard your changes?", {yes: "Discard", run: closeWriter, back: () => ui.writer.area.focus()}) : closeWriter());
/** True when the card holds words that nobody applied yet: it asks about them, and what would close it waits. */
const held = () => { const card = editing ? null : cardOpen(); return Boolean(card?.edited()) && (card.leave(), true); };
$("writer-cancel").onclick = leaveWriter;
$("writer").onkeydown = (event) => {
  event.stopPropagation(); // the keys of the sheet wait while the card is open
  const {area, kind, keys, mode} = ui.writer ?? {};
  if (event.isComposing) return; // Enter that takes a candidate of an input method is not Enter of the card
  if (event.key === "Escape") return escapes() && leaveWriter();
  if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && kind !== "text") { event.preventDefault(); return $("writer").requestSubmit(); }
  if (kind === "md") return keys(event, modOf(event) && !(event.ctrlKey && event.target === area && /^(NORMAL|VISUAL)/.test(mode))); // Ctrl is a key of Vim there
  if (event.target !== area) return;
  if (event.key === "Enter" && kind === "text" && !event.shiftKey) { event.preventDefault(); return $("writer").requestSubmit(); }
  if (kind === "text" || event.metaKey || event.ctrlKey) return;
  const line = area.value.slice(area.value.lastIndexOf("\n", area.selectionStart - 1) + 1, area.selectionStart), step = /(?:\t| {1,2})$/.exec(line)?.[0];
  if (/^[}\])]$/.test(event.key) && step && !line.trim()) { event.preventDefault(); return typeIn(area, event.key, area.selectionStart - step.length); } // a sign that closes a block stands one step back
  if (event.shiftKey || (event.key !== "Enter" && event.key !== "Tab")) return;
  event.preventDefault();
  typeIn(area, event.key === "Tab" ? "  " : newLine(line));
};
$("writer").onsubmit = async (event) => {
  event.preventDefault();
  if (!ui.writer) return;
  const {id, kind, was, area} = ui.writer, text = area.value.replace(/\s+$/, ""), key = fullId(id), lang = $("writer-lang").value;
  if (!text.trim()) { $("writer-hint").textContent = "Write the text, or press Esc"; return area.focus(); }
  if (!ui.places.has(id)) { $("writer-hint").textContent = "Not applied: the block is gone. Bring it back, or copy your words"; return area.focus(); }
  closeWriter();
  if (kind === "code") ui.lang = lang;
  // a block of plain words keeps its shape when its words become Markdown or a formula; D2 would make it bare text. Code takes the shape of code.
  const keep = (kind === "md" || kind === "latex") && kindOf(was) === "text" && was.type && was.type !== "text" ? `\n${key}.shape: ${shapeOf(id)}` : "";
  // D2 did not take the text: the card comes back with what the reader wrote
  if (await act(`${key}.label: ${labelText(kind, text, lang)}${keep}`, `${key}.label`) === null && ui.places.has(id)) write(id, {kind, text, lang});
};
/** A port: a named point on the edge of a block, where arrows land (D2 0.12). */
function addPort(id) {
  inline(groupOf(id).getBoundingClientRect(), "", "Name the port", async (text) => {
    const made = await act(`${fullId(id)}.${lib.keyOf(text)}: {shape: port}`), port = made?.find((it) => !isArrow(it));
    if (made && !port) { await ui.back(); say("The block already has a part with this name.", true); } else if (port) select(port);
  });
}
/** True when the point lies against the flow of the diagram from a block: a new block there stands before that block, so the arrow turns. */
function against(src, x, y) {
  const b = groupOf(src).getBoundingClientRect(), dx = x - b.left - b.width / 2, dy = y - b.top - b.height / 2;
  return {right: dx < 0 && -dx > Math.abs(dy), left: dx > 0 && dx > Math.abs(dy), down: dy < 0 && -dy > Math.abs(dx), up: dy > 0 && dy > Math.abs(dx)}[ui.way];
}
/** The card of a new block: its name, its shape, and for a block drawn from another block the way of the arrow. */
function newBlock(point = null, src = null) {
  const r = stage.getBoundingClientRect(), x = point?.x ?? r.left + r.width / 2, y = point?.y ?? r.top + r.height / 2, box = $("maker"), name = $("maker-name");
  stopPlay(); // the block is for the board that the reader sees
  closeInline(); closeWriter();
  ui.maker = {src, flip: Boolean(src && point && against(src, x, y))};
  box.querySelector(".ask .primary")?.click(); // a question that an earlier name left open
  const pick = (shape) => { ui.shape = shape; press($("maker-shapes"), shape); $("maker-shape").textContent = shapeName(shape).replaceAll("-", " "); name.focus(); };
  const shapes = [...SHAPES, ...(!ui.sequence ? Object.keys(INSIDE) : src ? [] : [CHECKPOINT, ...GROUPS])]; // a group and a checkpoint take no message
  if (!shapes.includes(ui.shape)) ui.shape = "rectangle";
  $("maker-shapes").replaceChildren(...shapes.map((shape) => make("button", {type: "button", className: "glyph", value: shape, title: shapeName(shape), ariaLabel: shapeName(shape), onclick: () => pick(shape)}, glyph(shape))));
  $("maker-way").hidden = !src;
  if (src) {
    const turn = (flip) => { ui.maker.flip = Boolean(flip); press($("maker-way"), flip); name.focus(); };
    segment($("maker-way"), [["", `${labelOf(src)} → new`, "The arrow goes to the new block"], ["1", `new → ${labelOf(src)}`, "The arrow comes from the new block: the new block stands before this one"]], turn);
    press($("maker-way"), ui.maker.flip ? "1" : "");
  }
  box.hidden = false;
  name.value = "";
  pick(ui.shape);
  ui.seat = () => seat(box, {left: x, width: 0, top: y, bottom: y}, {gap: -22}); // its field is at the point of the press
  ui.seat();
  quick();
}
function closeMaker() {
  if ($("maker").hidden) return;
  $("maker").hidden = true;
  ui.maker = ui.seat = null;
  quick(); place();
}
const makerEdited = () => Boolean($("maker-name").value.trim());
const dropMaker = () => { closeMaker(); stage.focus({preventScroll: true}); };
/** Closes the card when it has no name yet; a typed name makes it ask first. */
const leaveMaker = () => (makerEdited() ? ask($("maker").querySelector(".row"), "Discard your changes?", {yes: "Discard", run: dropMaker, back: () => $("maker-name").focus()}) : dropMaker());
$("maker").onkeydown = (event) => {
  event.stopPropagation(); // the keys of the sheet wait while the card is open
  if (event.key === "Escape" && !event.isComposing) leaveMaker();
};
$("maker").onsubmit = async (event) => {
  event.preventDefault();
  const label = $("maker-name").value.trim(), {src, flip} = ui.maker, name = lib.keyOf(label); // the id as D2 writes it: the lines of the menus use that form too
  if (!label) return $("maker-name").focus();
  const shape = ui.shape === "rectangle" ? "" : shapeLine(`${ui.board && `${ui.board}.`}${name}`, ui.shape).join(": ");
  dropMaker();
  // one step of the text: the block, because the build refuses a block that only an arrow or a shape creates; the arrow when it comes from another block; the shape when it is not a rectangle
  const made = await act([lib.addLine(ui.board, label), src && lib.connectLine(ui.board, ...(flip ? [name, inText(src)] : [inText(src), name])), shape].filter(Boolean).join("\n"));
  if (made === undefined) return; // the reader is at another change by now
  const block = made?.find((id) => !isArrow(id));
  if (made && !block && !src) { await ui.back(); say("The diagram already has a block with this name.", true); } else select(block ?? made?.[0]);
  if (block && ui.shapes.get(block)?.type === "code") write(block, {lang: ui.lang}); // a block of code: the reader writes the code next, in the language of the last one
};
/** The card that holds a text of the reader: {box, edited, leave}. `leave` closes it when nothing changed, and asks when something did. */
const cardOpen = () => (!$("writer").hidden ? {box: $("writer"), edited: writerEdited, leave: leaveWriter} : !$("maker").hidden ? {box: $("maker"), edited: makerEdited, leave: leaveMaker} : editing ? {box: $("read").querySelector(".md"), edited: editing.edited, leave: () => editing("ask")} : null);
let pressedIn = false; // a selection that is drawn out of the card with the mouse is not a press beside it
for (const name of ["pointerdown", "mousedown", "click", "dblclick"]) addEventListener(name, (event) => {
  const card = cardOpen(), at = event.target, bar = at === $("read") && event.offsetX >= at.clientWidth; // the scroll bar of the page
  if (!card || bar || at.closest?.("dialog, .pop, #toast")) return;
  const inside = card.box.contains(at);
  if (name === "pointerdown") pressedIn = inside;
  if (inside || (pressedIn && name === "click")) { if (name === "click") pressedIn = false; return; }
  if (!card.edited()) { if (name === (editing ? "click" : "pointerdown")) card.leave(); return; } // the page is drawn anew without its editor: only after the press has reached its target
  event.preventDefault();
  event.stopImmediatePropagation(); // the press does nothing else: the reader answers first
  if (name !== "mousedown") card.leave();
}, true);
async function connect(src, dst) {
  if (src === dst) return;
  const arrow = (await act(lib.connectLine(ui.board, inText(src), inText(dst))))?.find(isArrow);
  if (!arrow) return;
  select(arrow);
  rename(arrow);
}
async function remove(id) {
  if (unsure(id)) return;
  if (await act(lib.deleteLine(fullId(id)))) select(null);
}
function openLink(link) {
  const href = link.getAttribute("href");
  // D2 links a board as "root.layers.name"
  if (/^root(\.|$)/.test(href)) goBoard(href.slice(5)); else say(href);
}

// one finger or a drag of the sheet moves it; a drag from a block draws an arrow; two fingers zoom
const touches = new Map();
let move = null;
stage.addEventListener("pointerdown", (event) => {
  if (event.target.closest(".ui") || event.button) return;
  touches.set(event.pointerId, event);
  if (touches.size === 2) { const [a, b] = [...touches.values()]; move = {kind: "pinch", gap: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)}; return; }
  const src = event.pointerType === "touch" ? null : blockAt(event.target);
  move = {kind: src ? "link" : "pan", src, x: event.clientX, y: event.clientY, cam: {...ui.cam}, moved: false};
});
addEventListener("pointermove", (event) => {
  if (!touches.has(event.pointerId) || !move) return;
  touches.set(event.pointerId, event);
  const r = stage.getBoundingClientRect();
  if (move.kind === "pinch") {
    const [a, b] = [...touches.values()], gap = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    zoomAt(gap / move.gap, (a.clientX + b.clientX) / 2 - r.left, (a.clientY + b.clientY) / 2 - r.top);
    move.gap = gap;
    return;
  }
  const dx = event.clientX - move.x, dy = event.clientY - move.y;
  if (!move.moved && Math.hypot(dx, dy) < 5) return;
  move.moved = true;
  if (move.kind === "pan") { ui.auto = false; stage.classList.add("panning"); setCam({x: move.cam.x + dx, y: move.cam.y + dy}); return; }
  const from = groupOf(move.src).getBoundingClientRect(), over = blockAt(document.elementFromPoint(event.clientX, event.clientY));
  for (const group of pic.querySelectorAll(".drop")) group.classList.remove("drop");
  if (over && over !== move.src) groupOf(over).classList.add("drop");
  // the line says what its end will write
  const says = over && over !== move.src ? `${labelOf(move.src)} → ${labelOf(over)}` : against(move.src, event.clientX, event.clientY) ? `new → ${labelOf(move.src)}` : `${labelOf(move.src)} → new`;
  ui.rubber = `<path class="rubber" d="M${from.left + from.width / 2} ${from.top + from.height / 2}L${event.clientX} ${event.clientY}"/><text class="rubber" x="${event.clientX + 14}" y="${event.clientY + 22}">${escape(says)}</text>`;
  place();
});
function release(event) {
  if (!touches.delete(event.pointerId)) return;
  const done = move;
  if (done?.kind === "pinch") { if (!touches.size) move = null; return; }
  move = null;
  ui.rubber = "";
  stage.classList.remove("panning");
  for (const group of pic.querySelectorAll(".drop")) group.classList.remove("drop");
  place();
  if (!done || event.type === "pointercancel") return;
  if (!done.moved) return tap(event.target);
  if (done.kind !== "link") return;
  const under = document.elementFromPoint(event.clientX, event.clientY), dst = blockAt(under);
  if (!under || !stage.contains(under) || under.closest(".ui")) return;
  if (dst) connect(done.src, dst); else if (!idAt(under)) newBlock({x: event.clientX, y: event.clientY}, done.src);
}
addEventListener("pointerup", release);
addEventListener("pointercancel", release);
function tap(target) {
  if (ui.linking) { const src = ui.linking, dst = blockAt(target); ui.linking = null; if (dst) connect(src, dst); return; }
  // D2 draws the icon of a link beside its block, not inside it: the icon opens the link of the block whose corner is nearest. The icon of a tooltip has a title.
  const badge = target.closest?.(".appendix-icon");
  if (badge && !badge.querySelector("title")) {
    const at = badge.getBoundingClientRect(), far = (link) => { const b = link.getBoundingClientRect(); return Math.hypot(b.right - at.left - at.width / 2, b.top - at.top - at.height / 2); };
    const link = [...pic.querySelectorAll("a")].sort((a, b) => far(a) - far(b))[0];
    if (link) return openLink(link);
  }
  select(idAt(target));
}
pic.addEventListener("click", (event) => { if (event.target.closest("a")) event.preventDefault(); });
pic.ondragstart = (event) => event.preventDefault(); // the browser would drag the link of a linked block
stage.ondblclick = (event) => {
  if (event.target.closest(".ui")) return;
  const id = idAt(event.target);
  if (id) rename(id); else newBlock({x: event.clientX, y: event.clientY});
};
stage.addEventListener("wheel", (event) => {
  if (event.target.closest(".ui")) return;
  event.preventDefault();
  const r = stage.getBoundingClientRect();
  if (event.ctrlKey || event.metaKey) return zoomAt(Math.exp(-event.deltaY * .01), event.clientX - r.left, event.clientY - r.top);
  ui.auto = false;
  setCam({x: ui.cam.x - event.deltaX, y: ui.cam.y - event.deltaY});
}, {passive: false});
new ResizeObserver(() => { if (ui.auto) fit(false); else { place(); mapNow(); } }).observe(stage);

// ---------- boards, diagrams, and the reading view ----------
function boards() {
  const nav = $("boards"), held = [...nav.children].indexOf(document.activeElement);
  nav.hidden = ui.boards.length < 2;
  const next = make("nav", {}, ...ui.boards.map((board) => {
    const [kind, name = "Overview"] = lib.titleOf(board);
    return make("button", {type: "button", ariaPressed: String(board === ui.board), onclick: () => { ui.play = null; goBoard(board); }}, kind ? make("span", {className: "cap", textContent: kind}) : "", make("span", {textContent: name}));
  }), ...(framesNow().length ? [make("button", {type: "button", id: "play", title: "Show the boards one after another (Esc stops)", textContent: ui.play ? "Stop" : "Play", onclick: () => (ui.play ? stopPlay() : playBoards())})] : []));
  if (next.innerHTML === nav.innerHTML) return; // a drawing during a press on a tab leaves that tab, or its click would be lost
  nav.replaceChildren(...next.children);
  if (held >= 0) nav.children[held]?.focus({preventScroll: true}); // the tabs are built anew: the key focus stays on its button
}
// ---------- the player: the steps or the scenarios of a diagram, each for the same time ----------
const BEAT = 1800;
/** What Play shows: the steps and the scenarios beside the open board or in it, after the board that they start from. */
function framesNow() {
  const parent = (board) => board.replace(/(^|\.)\w+\.("(?:\\.|[^"\\])*"|[^.]*)$/s, "");
  for (const base of [ui.board, parent(ui.board)]) {
    const list = ui.boards.filter((board) => /^(steps|scenarios)$/.test(lib.titleOf(board)[0]) && parent(board) === base);
    if (list.length) return [base, ...list];
  }
  return [];
}
function stopPlay() { if (ui.play) { ui.play = null; boards(); } }
/** A reader who asks for less motion pressed the button too: the boards change for this reader without a fade. */
async function playBoards() {
  const own = ui.play = {}, frames = framesNow();
  for (const board of frames) {
    const drawn = await goBoard(board);
    if (ui.play !== own) return;
    if (!drawn || board === frames.at(-1)) return stopPlay();
    await new Promise((done) => setTimeout(done, BEAT));
    if (ui.play !== own) return;
  }
}
function goBoard(board) {
  closeInline(); closeWriter();
  Object.assign(ui, {board, sel: null, menu: null, linking: null, auto: true});
  return draw();
}
function init(it) {
  // the texts of the diagram in their order, and the place of the one on the sheet
  it.steps = [{text: it.built ?? it.source, what: it.built === null ? "The first text" : "The text as it was built"}];
  if (it.steps[0].text !== it.source) it.steps.push({text: it.source, what: "Your changes from before"});
  it.at = it.steps.length - 1;
  it.host = make("div", {className: "src", hidden: true});
  $("sources").append(it.host);
  return it;
}
function film() {
  $("film").replaceChildren(...doc.diagrams.map((it, n) => {
    it.img = make("img", {alt: "", hidden: !it.svg || bareSvg(it.svg), src: it.svg ? asImage(it.svg) : ""});
    it.tile = make("button", {type: "button", className: "tile", title: it.key, ariaCurrent: String(n === ui.n), onclick: () => go(n)}, make("span", {className: "thumb"}, it.img),
      make("span", {className: "name"}, make("span", {className: "no", textContent: n + 1}), make("span", {textContent: it.key || "Diagram"})));
    const act = (label, name, run) => make("button", {type: "button", className: "icon", title: label, ariaLabel: `${label}: ${it.key || n + 1}`, tabIndex: n === ui.n ? 0 : -1, innerHTML: icon(name), onclick: () => run(it)});
    return make("div", {className: "cell"}, it.tile, make("div", {className: "acts"}, act("Rename diagram", "pen", nameDiagram), act("Delete diagram", "trash", deleteDiagram)));
  }), make("button", {type: "button", className: "tile add", title: "New diagram: blank, or from a form (I)", onclick: gallery}, make("span", {className: "thumb", innerHTML: icon("plus")}), make("span", {className: "name", textContent: "New diagram"})));
}
function go(n, board = "") {
  const left = cur();
  ui.play = null;
  closeInline(); closeWriter();
  Object.assign(ui, {n, board, sel: null, menu: null, linking: null, auto: true});
  doc.diagrams.forEach((it, at) => {
    it.tile.ariaCurrent = String(at === n);
    it.host.hidden = at !== n;
    for (const button of it.tile.nextElementSibling.children) button.tabIndex = at === n ? 0 : -1; // the keys reach the buttons of the open diagram
  });
  if (app.dataset.code === "on") editorOf(cur());
  cur().tile.scrollIntoView({block: "nearest", inline: "nearest"});
  mode("studio");
  const drawn = draw();
  if (left?.svg && left !== cur()) shoot(left);
  return drawn;
}
/** The colors of the page around the pictures: in the studio those of the open diagram, in the text to read those of the first one. */
const paletteFor = async (it) => lib.paletteOf(await colorsOf(lib.lookOf(it.good ?? it.source)));
async function tint() {
  const which = () => (app.dataset.mode === "read" ? doc.diagrams[0] : cur()), it = which(), css = it && await paletteFor(it).catch(() => ""); // a theme that D2 does not know: the colors of before stay
  if (css && it === which()) root.style.cssText = css;
}
function mode(name) {
  if (name === "read") stopPlay();
  if (name !== "read") editing?.(true); // a text that the reader leaves open is kept
  app.dataset.mode = name;
  $("leaders").style.display = name === "read" ? "none" : "";
  $("mode-read").ariaPressed = String(name === "read");
  $("mode-studio").ariaPressed = String(name !== "read");
  tint();
  closeMaker(); closeWriter();
  lay();
  notes();
  if (name === "read") read(); else requestAnimationFrame(() => (ui.auto ? fit(false) : place()));
}
/** The picture of the page grows into the sheet of the studio, where the browser can do that. */
function open(n, picture) {
  const {front} = doc.diagrams[n]; // the board of that picture
  if (!document.startViewTransition || !ui.motion) return go(n, front);
  picture.style.viewTransitionName = "sheet";
  document.startViewTransition(async () => { picture.style.viewTransitionName = ""; await go(n, front); pic.firstElementChild.style.viewTransitionName = "sheet"; })
    .finished.finally(() => { if (pic.firstElementChild) pic.firstElementChild.style.viewTransitionName = ""; });
}
// ---------- Markdown: what the cursor stands in, and the edit that a tool or a key makes ----------
// Nothing here touches the page. Each edit is {from, to, text, a, b}: `text` takes the place of from..to, then a..b is selected. null: nothing to do.
const LINE = /^((?: {0,3}> ?)*)(\s*)(?:(#{1,6})(?:\s+|$)|([-*+]|(\d{1,9})[.)])(?: +|$)(?:(\[[ xX]\])(?: +|$))?)?/;
const FENCE = /^(?: {0,3}> ?)*\s*(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/, RULE = /^(?: {0,3}> ?)* {0,3}([-*_])(?: *\1){2,} *$/;
const SIGNS = {bold: ["**", "bold"], italic: ["*", "italic"], strike: ["~~", "struck out"], code: ["`", "code"]};
/** The lines of a Markdown text: where each stands, its quote marks and indentation, its kind, and where its words start after the mark. The lines of a code block share one `fence`. */
function linesOf(value) {
  let at = 0, fence = null;
  return value.split("\n").map((text) => {
    const from = at, [all, quote, indent, hash, bullet, number, box] = LINE.exec(text), ticks = FENCE.exec(text);
    const row = {from, to: from + text.length, text, quote, indent, words: from + all.length, kind: "text", fence};
    at = row.to + 1;
    if (fence) {
      if (ticks?.[1].startsWith(fence.ticks) && !ticks[2]) { fence.close = row; fence = null; }
    } else if (ticks) fence = row.fence = {open: row, close: null, ticks: ticks[1], lang: ticks[2]};
    if (row.fence) return Object.assign(row, {kind: "code"});
    if (RULE.test(text)) return Object.assign(row, {kind: "divider"});
    const rest = text.slice(all.length);
    row.kind = hash ? `h${hash.length}` : box ? "tasks" : number ? "numbered" : bullet ? "list" : !rest.trim() ? "blank" : rest[0] === "|" ? "table" : "text";
    return Object.assign(row, {bullet, number: number && +number});
  });
}
/** The first and the last line of a selection. A selection that ends at the start of a line leaves that line out; a code block counts whole. */
function touched(rows, a, b) {
  const at = (point) => rows.findLastIndex((row) => row.from <= point);
  let lo = at(a), hi = at(b);
  if (hi > lo && rows[hi].from === b) hi--;
  while (rows[lo].fence && rows[lo - 1]?.fence === rows[lo].fence) lo--;
  while (rows[hi].fence && rows[hi + 1]?.fence === rows[hi].fence) hi++;
  return [lo, hi];
}
/** The marks inside a run of words, as the renderer of the page reads them: from..to with the marks, `open` and `close` are the lengths of the marks. */
function spansOf(value, from, to) {
  const found = [], names = {strong: "bold", em: "italic", del: "strike", codespan: "code", link: "link"};
  const walk = (tokens, at) => {
    for (const {type, raw, text, tokens: inside} of tokens) {
      const name = type === "link" && raw[0] !== "[" ? "address" : names[type]; // a line break and an escaped letter have no name
      if (name) {
        const tail = raw.lastIndexOf("]("), open = name === "link" ? 1 : (raw.length - text.length) / 2, close = name === "link" ? raw.length - (tail < 0 ? 1 + text.length : tail) : open;
        found.push({name, from: at, to: at + raw.length, open, close});
        if (name !== "address" && inside) walk(inside, at + open);
      }
      at += raw.length;
    }
  };
  walk(markdown.Lexer.lexInline(value.slice(from, to), markdown.defaults), from);
  return found;
}
/** The selection cut into the runs that the renderer reads apart: a paragraph, an item, a heading, a line of a table. */
function runsOf(value, a, b) {
  const runs = [];
  let open = null;
  for (const row of linesOf(value)) {
    if (row.kind === "text" && !row.quote && open) { open.to = row.to; continue; }
    open = null;
    if (row.kind === "code" || row.kind === "divider") continue;
    runs.push({start: row.from, from: row.words, to: row.to});
    if (!/^(h\d|blank|table)$/.test(row.kind)) open = runs.at(-1);
  }
  return runs.filter((run) => run.start <= b && run.to >= a).flatMap((run) => {
    let x = Math.max(a, run.from), y = Math.max(x, Math.min(b, run.to));
    if (a !== b) {
      while (x < y && /\s/.test(value[x])) x++;
      while (x < y && /\s/.test(value[y - 1])) y--;
      if (x === y) return [];
    }
    return [{a: x, b: y, spans: spansOf(value, run.from, run.to)}];
  });
}
const markOf = ({a, b, spans}, name) => spans.findLast((span) => span.name === name && (a === b ? span.from < a && a < span.to : span.from <= a && b <= span.to));
/** What the selection stands in: the names of the tools that are on, and the code block that holds it. */
function marksAt(value, a, b) {
  const rows = linesOf(value), [lo, hi] = touched(rows, a, b), {fence} = rows[lo];
  if (fence && fence === rows[hi].fence) return {on: new Set(["block"]), fence};
  const some = rows.slice(lo, hi + 1).filter((row) => lo === hi || !["code", "blank", "divider"].includes(row.kind)), runs = runsOf(value, a, b), on = new Set();
  if (some.length && some.every((row) => row.kind === some[0].kind)) on.add(some[0].kind);
  if (rows.slice(lo, hi + 1).every((row) => row.quote)) on.add("quote");
  for (const name of [...Object.keys(SIGNS), "link"]) if (runs.length && runs.every((run) => markOf(run, name))) on.add(name);
  return {on, fence: null};
}
/** One edit from small ones {at, cut, put}; the selection moves with the text. A point that stands at a change with `push` goes after what it puts. */
function weave(value, changes, a, b) {
  if (!changes.length) return null;
  const from = Math.min(...changes.map((it) => it.at)), move = (point) => changes.reduce((sum, it) => sum + (it.at < point || (it.at === point && it.push) ? it.put.length - Math.min(it.cut, point - it.at) : 0), point);
  let text = "", at = from;
  for (const it of changes.toSorted((one, two) => one.at - two.at)) { text += value.slice(at, it.at) + it.put; at = it.at + it.cut; }
  return {from, to: at, text, a: move(a), b: move(b)};
}
const bare = (span) => [{at: span.from, cut: span.open, put: ""}, {at: span.to - span.close, cut: span.close, put: ""}];
/** The words that a mark goes on: the selection or the word at the cursor. A mark that the selection would cut in two goes in whole; `inner` are the marks of the same name inside. */
function widen(value, {a, b, spans}, name) {
  const word = /[\p{L}\p{N}_]/u;
  if (a === b) { while (a > 0 && word.test(value[a - 1])) a--; while (word.test(value[b] ?? "")) b++; }
  for (let more = true; more;) {
    more = false;
    for (const span of spans) {
      const same = span.name === name, apart = same ? span.from > b || span.to < a : span.from >= b || span.to <= a, whole = span.from >= a && span.to <= b;
      const within = !same && !["code", "address"].includes(span.name) && a >= span.from + span.open && b <= span.to - span.close;
      if (!apart && !whole && !within) { a = Math.min(a, span.from); b = Math.max(b, span.to); more = true; }
    }
  }
  return {a, b, inner: spans.filter((span) => span.name === name && span.from >= a && span.to <= b)};
}
/** Bold, italic, strikethrough, inline code: on, or off where the whole selection has the mark. */
function markEdit(value, a, b, name) {
  const runs = runsOf(value, a, b), [sign, sample] = SIGNS[name];
  if (!runs.length) return null;
  if (a === b) a = b = runs[0].a; // a cursor in the mark of its line goes to the words
  if (runs.every((run) => markOf(run, name))) return weave(value, runs.flatMap((run) => bare(markOf(run, name))), a, b);
  const wide = runs.map((run) => widen(value, run, name));
  if (wide[0].a === wide.at(-1).b) return {from: a, to: a, text: sign + sample + sign, a: a + sign.length, b: a + sign.length + sample.length};
  return weave(value, wide.flatMap(({a: x, b: y, inner}) => {
    // code that holds backticks needs a longer mark
    const inside = name === "code" ? [...value.slice(x, y).matchAll(/`+/g)].filter(({0: run, index}) => !inner.some((span) => x + index === span.from || x + index + run.length === span.to)).map(([run]) => run.length) : [];
    const mark = sign.repeat(1 + Math.max(0, ...inside)), gap = inside.length ? " " : "";
    return [{at: x, cut: 0, put: mark + gap, push: true}, ...inner.flatMap(bare), {at: y, cut: 0, put: gap + mark}];
  }), a === b ? a : wide[0].a, a === b ? a : wide.at(-1).b);
}
const ADDRESS = /^(https?:\/\/|mailto:)\S+$/i;
/** A link from the selection or the word at the cursor, its address selected to type over; on a link, its words alone. With a `url`, as a paste gives it, the link is complete. */
function linkEdit(value, a, b, url = "") {
  const runs = runsOf(value, a, b), run = runs[0], on = run && markOf(run, "link");
  if (!run || (url && (runs.length > 1 || on))) return null;
  if (on) return weave(value, bare(on), a, b);
  const {a: x, b: y, inner} = widen(value, run, "link"), words = value.slice(x, y);
  if (ADDRESS.test(words)) return url ? null : {from: x, to: y, text: `[link](${words})`, a: x + 1, b: x + 5};
  if (!words) return {from: x, to: x, text: "[link](https://)", a: x + 7, b: x + 15};
  const edit = weave(value, [{at: x, cut: 0, put: "[", push: true}, ...inner.flatMap(bare), {at: y, cut: 0, put: `](${url || "https://"})`}], x, y);
  return url ? {...edit, a: edit.b + url.length + 3, b: edit.b + url.length + 3} : {...edit, a: edit.b + 2, b: edit.b + 10};
}
/** The number of an item at this indentation after the items above line n. */
function numberAt(rows, n, width) {
  const above = rows.slice(0, n).findLast((row) => row.kind !== "blank" && row.indent.length <= width);
  return above?.indent.length === width && above.number !== undefined ? above.number + 1 : 1;
}
/** A heading, an item or a quote on each line of the selection, or its mark off where every line has it. One kind of line takes the place of another. */
function lineEdit(value, a, b, kind) {
  const rows = linesOf(value), [lo, hi] = touched(rows, a, b), some = rows.slice(lo, hi + 1), on = marksAt(value, a, b).on.has(kind), last = [];
  if (kind === "quote") return weave(value, some.map((row) => ({at: row.from, cut: on ? /^ {0,3}> ?/.exec(row.text)[0].length : 0, put: on ? "" : row.text || lo === hi ? "> " : ">", push: true})), a, b);
  return weave(value, some.flatMap((row, n) => {
    if (["code", "divider"].includes(row.kind) || (row.kind === "blank" && lo !== hi)) return [];
    const width = row.indent.length, flat = on || kind[0] === "h", at = row.from + row.quote.length + (flat ? 0 : width); // a heading and plain text lose their indentation
    last[width] = last[width] + 1 || numberAt(rows, lo + n, width);
    last.length = width + 1;
    return [{at, cut: row.words - at, put: on ? "" : {list: "- ", tasks: "- [ ] ", numbered: `${last[width]}. `}[kind] ?? `${"#".repeat(kind[1])} `, push: true}];
  }), a, b);
}
/** The lines of the selection as a code block; in a code block, its lines without the fence. */
function fenceEdit(value, a, b, lang) {
  const rows = linesOf(value), [lo, hi] = touched(rows, a, b), {fence} = marksAt(value, a, b), {from, quote} = rows[lo], {to} = rows[hi];
  if (fence) {
    const {open, close} = fence, first = {at: open.from, cut: Math.min(open.text.length + 1, value.length - open.from), put: ""};
    if (close?.from === open.to + 1) return {from: open.from, to: close.to, text: "", a: open.from, b: open.from};
    return weave(value, close ? [first, {at: close.from - 1, cut: close.text.length + 1, put: ""}] : [first], a, b);
  }
  const ticks = "`".repeat(Math.max(3, ...[...value.slice(from, to).matchAll(/`{3,}/g)].map(([run]) => run.length + 1)));
  return weave(value, [{at: from, cut: 0, put: `${quote}${ticks}${lang}\n`, push: true}, {at: to, cut: 0, put: `\n${quote}${ticks}`}], a, b);
}
/** The name of the language at the start of a code block. */
function langEdit(value, a, b, {open, ticks}, lang) {
  const at = open.text.indexOf(ticks) + ticks.length;
  return weave(value, [{at: open.from + at, cut: /^\s*\S*/.exec(open.text.slice(at))[0].length, put: lang}], a, b);
}
/** A table or a divider after the paragraph, list or table that holds the cursor, with an empty line on each side: under words, "---" would make them a heading. */
function blockEdit(value, a, b, name) {
  const rows = linesOf(value), text = name === "table" ? "| Column 1 | Column 2 |\n| -------- | -------- |\n|          |          |" : "---";
  let n = rows.findLastIndex((row) => row.from <= b);
  if (name === "divider" && rows[n].kind === "divider") return {from: rows[n].from, to: rows[n].to + /^\n{0,2}/.exec(value.slice(rows[n].to))[0].length, text: "", a: rows[n].from, b: rows[n].from};
  const free = rows[n].kind === "blank";
  while (!free && rows[n + 1] && rows[n + 1].kind !== "blank") n++;
  const from = free ? rows[n].from : rows[n].to, {to} = rows[n], before = value.slice(0, from), head = before.trim() ? "\n".repeat(Math.max(0, 2 - /\n*$/.exec(before)[0].length)) : "";
  const start = from + head.length, next = start + text.length + 2;
  return {from, to, text: head + text + "\n".repeat(Math.max(0, 2 - /^\n*/.exec(value.slice(to))[0].length)), ...(name === "table" ? {a: start + 2, b: start + 10} : {a: next, b: next})};
}
/** Enter in an item or a quote starts the next one. On an empty item it moves out a level, and at the edge it leaves an empty line and goes on under it: without that line the next words still belong to the item. */
function enterEdit(value, a, b) {
  const rows = linesOf(value), n = rows.findLastIndex((row) => row.from <= a), row = rows[n];
  if (a !== b || a < row.words || row.fence || !(row.bullet || row.quote)) return null;
  const put = (from, to, text) => ({from, to, text, a: from + text.length, b: from + text.length});
  if (value.slice(row.words, row.to).trim()) {
    const mark = row.bullet ? value.slice(row.from + row.quote.length + row.indent.length, row.words).replace(/^\d+/, (it) => +it + 1).replace(/\[x\]/i, "[ ]") : "";
    return put(a, a, `\n${row.quote}${row.indent}${mark}`);
  }
  if (row.bullet && row.indent) return tabEdit(value, a, b, true);
  const rest = row.bullet ? row.quote : row.quote.replace(/ {0,3}> ?$/, "");
  return put(row.from, row.to, (n && rows[n - 1].kind !== "blank" ? `${rest.trimEnd()}\n` : "") + rest);
}
/** Tab puts an item under the item above it, Shift+Tab takes it out again; what stands under the item goes with it. null outside a list, and for Shift+Tab at the edge: there the key leaves the text. */
function tabEdit(value, a, b, back) {
  const rows = linesOf(value), [lo, last] = touched(rows, a, b), {bullet, quote, indent: {length: width}} = rows[lo];
  if (!bullet || (back && !width)) return null;
  const above = rows.slice(0, lo).findLast((row) => row.bullet && row.quote === quote && (back ? row.indent.length < width : row.indent.length <= width));
  const to = back ? above?.indent.length ?? 0 : Math.max(width, above ? above.indent.length + above.bullet.length + 1 : 0), step = to - width; // "1. " needs three spaces under it, "- " two
  let hi = last, number = numberAt(rows, lo, to);
  while (rows[hi + 1] && rows[hi + 1].kind !== "blank" && rows[hi + 1].indent.length > rows[last].indent.length) hi++;
  if (!step) return {from: a, to: a, text: "", a, b};
  return weave(value, rows.slice(lo, hi + 1).filter((row) => row.kind !== "blank").flatMap((row) => {
    const at = row.from + row.quote.length, own = row.number !== undefined && row.indent.length === width;
    return [{at, cut: step < 0 ? Math.min(-step, row.indent.length) : 0, put: " ".repeat(Math.max(0, step)), push: true}, ...(own ? [{at: at + width, cut: row.bullet.length - 1, put: String(number++), push: true}] : [])];
  }), a, b);
}
/** The edit of a tool of the bar. `lang` is the language of a new code block. */
const toolEdit = (name, value, a, b, lang) => (SIGNS[name] ? markEdit(value, a, b, name) : name === "link" ? linkEdit(value, a, b) : name === "block" ? fenceEdit(value, a, b, lang) : name === "table" || name === "divider" ? blockEdit(value, a, b, name) : lineEdit(value, a, b, name));

// ---------- the page to read, and the editor of its text ----------
/** Typing into a text box as the reader would, so that the browser keeps its undo. */
function typeIn(area, text, from = area.selectionStart, to = area.selectionEnd) {
  const before = area.value;
  area.focus();
  area.setSelectionRange(from, to);
  if (text || from !== to) document.execCommand(text ? "insertText" : "delete", false, text);
  if (area.value === before) area.setRangeText(text, from, to, "end"); // the browser did not type it, or Vim in Normal mode refused it
  area.dispatchEvent(new Event("input"));
}
/** Makes an edit in a text box. False when there is nothing to do. */
function play(area, edit) {
  if (!edit) return false;
  typeIn(area, edit.text, edit.from, edit.to);
  area.setSelectionRange(edit.a, edit.b);
  return true;
}
/** Enter and Tab in a list or a quote. False when the key is not for it. */
const listKey = (area, event) => play(area, event.key === "Enter" ? enterEdit(area.value, area.selectionStart, area.selectionEnd) : tabEdit(area.value, area.selectionStart, area.selectionEnd, event.shiftKey));
// the tools of the bar in their groups: [name, what it does, its keys with ⌘]
const TOOLS = {
  Text: [["bold", "Bold", "B"], ["italic", "Italic", "I"], ["strike", "Strikethrough", "⇧X"], ["code", "Inline code", "E"], ["link", "Link", "K"]],
  Structure: [["h1", "Heading 1", "⌥1"], ["h2", "Heading 2", "⌥2"], ["h3", "Heading 3", "⌥3"], ["list", "Bullet list", "⇧8"], ["numbered", "Numbered list", "⇧7"], ["tasks", "Task list", "⇧9"], ["quote", "Quote", "⇧."]],
  Insert: [["block", "Code block", "⇧E"], ["table", "Table"], ["divider", "Divider"]],
};
/** The keys of a shortcut as the tools name them. The place of the key counts where it does not type a Latin letter or a digit: under a Russian layout, or with ⇧ or ⌥. */
const chordOf = (event) => (event.altKey ? "⌥" : "") + (event.shiftKey ? "⇧" : "") + (/^[a-z0-9]$/i.test(event.key) ? event.key.toUpperCase() : event.code.replace(/^(Key|Digit)/, "").replace("Period", "."));
const PAIRS = {"`": "`", "*": "*", "_": "_", "(": ")", "[": "]", '"': '"'}; // typed over a selection, they go around it
const VIEWS = [["write", "Write", "Only the text"], ["split", "Split", "The text, and the page beside it"], ["preview", "Preview", "Only the page as it will look"]];
const VIM_SAYS = "Vim keys in every text of the page. :wq keeps the text, :q leaves it";
/** The bar of tools over a Markdown text field `area`, and the keys that go with them. `away()` is true while the text is out of sight. Gives the bar, `look()` that shows in it what the cursor stands in, and `keys(event, mod)` for a key of the text. */
function markdownTools(area, away = () => false) {
  const use = (name) => { if (!tools.querySelector(`[value=${name}]`).disabled) play(area, toolEdit(name, area.value, area.selectionStart, area.selectionEnd, ui.lang)); look(); };
  const groups = Object.entries(TOOLS).map(([group, list]) => make("div", {className: "group", role: "group", ariaLabel: group}, ...list.map(([value, label, keys]) =>
    make("button", {type: "button", className: "icon", value, title: keys ? `${label} (⌘${keys})` : label, ariaLabel: label, tabIndex: -1, innerHTML: icon(`md-${value}`), onclick: () => use(value)}))));
  const lang = make("select", {title: "Language of the code", ariaLabel: "Language of the code", tabIndex: -1, hidden: true});
  groups[2].append(lang);
  const tools = make("div", {className: "tools", role: "toolbar", ariaLabel: "Format the text"}, groups[0], make("span", {className: "sep"}), groups[1], make("span", {className: "sep"}), groups[2]);
  // the tools show what the cursor stands in; in a code block a mark would be plain text, so there the bar offers its language instead
  const stops = () => [...tools.querySelectorAll("button:enabled, select")].filter((it) => !it.hidden);
  const look = () => {
    const {on, fence} = marksAt(area.value, area.selectionStart, area.selectionEnd);
    for (const it of tools.querySelectorAll("button")) {
      if (it.value !== "table") it.ariaPressed = String(on.has(it.value));
      it.disabled = Boolean(fence) && it.value !== "block";
      it.hidden = Boolean(fence) && ["table", "divider"].includes(it.value);
    }
    lang.hidden = !fence;
    if (fence && document.activeElement !== lang) {
      // a D2 block in the text becomes a diagram of its own, so the list does not offer it
      lang.replaceChildren(...[...new Set([...LANGS.filter((name) => name !== "d2"), fence.lang || "text"])].map((name) => make("option", {value: name, textContent: name})));
      lang.value = fence.lang || "text";
    }
    const all = stops();
    if (!all.some((it) => !it.tabIndex)) all[0].tabIndex = 0;
    for (const it of tools.querySelectorAll("button, select")) if (!all.includes(it)) it.tabIndex = -1;
  };
  lang.onchange = () => { const {fence} = marksAt(area.value, area.selectionStart, area.selectionEnd); ui.lang = lang.value; if (fence) play(area, langEdit(area.value, area.selectionStart, area.selectionEnd, fence, lang.value)); };
  // the bar is one stop of Tab; the arrow keys move inside it
  tools.onkeydown = (event) => {
    const all = stops(), at = all.indexOf(document.activeElement), to = {ArrowRight: (at + 1) % all.length, ArrowLeft: at - 1, Home: 0, End: -1}[event.key];
    if (to === undefined || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    for (const it of all) it.tabIndex = -1;
    all.at(to).tabIndex = 0;
    all.at(to).focus();
  };
  tools.onmousedown = (event) => { if (event.target !== lang) event.preventDefault(); }; // a click on a tool leaves the cursor in the text

  for (const name of ["selectionchange", "keyup", "click"]) area.addEventListener(name, look);
  area.onpaste = (event) => {
    const url = event.clipboardData.getData("text/plain").trim();
    if (ADDRESS.test(url) && area.selectionStart !== area.selectionEnd && play(area, linkEdit(area.value, area.selectionStart, area.selectionEnd, /[()]/.test(url) ? `<${url}>` : url))) event.preventDefault();
  };
  /** A key of the text: with `mod` the shortcut of a tool, else a pair around the selection, Tab and Enter in a list or in code. */
  const keys = (event, mod) => {
    const {selectionStart: a, selectionEnd: b, value} = area;
    if (mod) {
      const tool = !event.getModifierState("AltGraph") && !away() && Object.values(TOOLS).flat().find(([, , chord]) => chord === chordOf(event));
      if (tool) { event.preventDefault(); event.stopPropagation(); use(tool[0]); } // ⌘K is a link here, not the search
      return;
    }
    if (event.target !== area || event.altKey || event.ctrlKey) return;
    if (PAIRS[event.key] && a !== b) { event.preventDefault(); play(area, {from: a, to: b, text: event.key + value.slice(a, b) + PAIRS[event.key], a: a + 1, b: b + 1}); }
    if (event.key === "Tab" && !event.shiftKey && a === b && marksAt(value, a, b).fence) { event.preventDefault(); return typeIn(area, "  "); }
    if ((event.key === "Tab" || (event.key === "Enter" && !event.shiftKey)) && listKey(area, event)) event.preventDefault();
  };
  look();
  return {tools, look, keys};
}
/** The editor of one piece of Markdown: its tools over the text, the page beside it, the way out under it. It fills `box`; `done(how)` is asked to close it: true keeps the text, "ask" drops a text that did not change and else puts the question in the card. */
function markdownEditor(box, text, done) {
  const floor = box.offsetHeight; // the editor is not lower than the text whose place it takes: the page under it stays where it is
  const view = make("div", {className: "view", role: "region", ariaLabel: "Preview", tabIndex: 0, lang: doc.lang}), field = make("div", {className: "write", lang: doc.lang}), panes = make("div", {className: "panes"}, field, view);
  const views = make("div", {className: "seg", role: "group", ariaLabel: "What the editor shows"}), count = make("span", {className: "dim", title: "Counted in the text as the page shows it"});
  const way = (label, keys, title, how, className = "") => make("button", {type: "button", className, title, onclick: () => done(how)}, label, keys);
  const top = make("div", {className: "top"}, views);
  const [escKey, doneKey] = ["", ""].map(() => make("kbd", {ariaHidden: "true"})), mode = make("span", {className: "mode", role: "status"});
  const vimKeys = make("button", {type: "button", className: "vim", title: VIM_SAYS, textContent: "Vim", ariaPressed: String(frame.vim), onclick: () => setVim(!frame.vim), onmousedown: (event) => event.preventDefault()}); // the cursor stays in the text
  const card = make("div", {className: "md float", lang: "en"}, top, panes,
    make("div", {className: "row"}, vimKeys, mode, count, way("Cancel", escKey, "Close without the change", "ask"), way("Done", doneKey, "Keep the text (⌘↵)", true, "primary")));
  box.className = "prose editing";
  box.replaceChildren(card);
  const pane = mdPane(field, text, {OverType, hljs, change: () => shown()}), area = pane.textarea, {tools, look, keys} = markdownTools(area, () => card.dataset.view === "preview");
  top.append(tools);

  /** The size of the editor: as high as its text, and never higher than the window, so that the tools and the way out stay in sight. */
  const seat = () => {
    const narrow = $("read").clientWidth < 700, was = panes.style.height;
    card.dataset.view = narrow && frame.editor === "split" ? "write" : frame.editor;
    card.classList.toggle("narrow", narrow);
    views.querySelector("[value=split]").hidden = narrow; // two columns need the room
    press(views, card.dataset.view);
    const room = Math.max(160, $("read").clientHeight - 32 - card.offsetHeight + panes.offsetHeight), low = Math.min(room, Math.max(200, floor - card.offsetHeight + panes.offsetHeight));
    for (const side of [area, view]) side.style.setProperty("height", "0", "important"); // OverType sets the height of its field with !important too
    const high = Math.max(area.scrollHeight, view.scrollHeight) + 1; // a part of a pixel would bring a scroll bar
    for (const side of [area, view]) side.style.removeProperty("height");
    panes.style.height = `${clamp(high, low, room)}px`;
    if (panes.style.height !== was) card.scrollIntoView({block: "nearest"});
  };
  // shortcut: the two sides keep in step by the share of their height, match them block by block when long pieces with large tables drift apart
  let answer = null; // the side that moves because the other one moved
  const step = (from, to) => {
    if (answer === from) { answer = null; return; }
    const room = from.scrollHeight - from.clientHeight, was = to.scrollTop;
    to.scrollTop = room > 0 ? from.scrollTop / room * (to.scrollHeight - to.clientHeight) : 0;
    if (to.scrollTop !== was) answer = to;
  };
  area.onscroll = () => step(area, view);
  view.onscroll = () => step(view, area);
  view.onclick = (event) => { const link = event.target.closest("a"); if (link) link.target = "_blank"; }; // a link opens beside the page: the text is not kept yet
  /** The page beside the text, its count of words, and the tools, after each change of the text. */
  const shown = () => {
    view.innerHTML = markdown.parse(area.value);
    const said = view.textContent.trim(), words = said.match(/\S*[\p{L}\p{N}]\S*/gu)?.length ?? 0, letters = [...said.replace(/\s+/g, " ")].length;
    count.textContent = `${words} ${words === 1 ? "word" : "words"} · ${letters} ${letters === 1 ? "character" : "characters"}`;
    seat();
    look();
    answer = null;
    step(area, view);
  };
  card.onkeydown = (event) => {
    if (event.isComposing) return; // Enter that takes a candidate of an input method is not Enter of the text
    const waits = event.ctrlKey && event.target === area && /^(NORMAL|VISUAL)/.test(mode.textContent); // Ctrl is a key of Vim there
    if (event.key === "Escape") { event.stopPropagation(); return escapes() && done("ask"); }
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); return done(true); }
    keys(event, modOf(event) && !waits);
  };
  const start = () => (card.dataset.view === "preview" ? view : area).focus({preventScroll: true}); // the keys of the editor work from either side
  segment(views, VIEWS, (name) => { lay({editor: name}); seat(); start(); });
  const watch = new ResizeObserver(seat);
  watch.observe($("read"));
  shown();
  start();
  const keep = () => done(true), noVim = vimFor(area, {language: "markdown", commands: {w: keep, wq: keep, x: keep, q: (force) => done(force ? false : "ask")}}, (name) => { mode.textContent = name; });
  const signs = () => { [escKey.textContent, doneKey.textContent] = frame.vim ? [":q", ":wq"] : ["Esc", "⌘↵"]; };
  vims.add(signs);
  signs();
  return {area, close: () => { watch.disconnect(); noVim(); vims.delete(signs); pane.destroy(); }, question: () => ask(card.lastElementChild, "Discard your changes?", {yes: "Discard", run: () => done(false), back: start})};
}
let editing = null; // closes the text that the reader has open: true keeps it, false drops it, "ask" drops it only when it did not change. editing.edited() tells whether it did
/** The heading over a diagram is its name: a page with another heading, and the notes of its diagram. */
const renamed = (data) => { lib.rename(data); return data; };
/** The picture of a diagram in Read. One that is not drawn yet has its place, and `thumb` fills it. */
function shownOf(it) {
  if (!it.svg || bareSvg(it.svg)) return (it.shown = make("span", {className: "dim", textContent: it.svg ? "This diagram is empty" : "Not drawn yet"}));
  return (it.shown = pictureIn(it.svg, it.key));
}
function pictureIn(svg, name) {
  const img = make("img", {alt: `Diagram: ${name}`, src: asImage(svg)});
  img.style.maxWidth = `min(100%, ${/viewBox="0 0 (\d+)/.exec(svg)?.[1] ?? 800}px)`; // not larger than D2 drew it
  return img;
}
/** A text of the page without the empty lines around it. The spaces of its first line stay: they can make it a block of code. */
const trimmed = (text) => text.replace(/^(?:[ \t]*\n)+/, "").trimEnd();
/** The page: the text between the diagrams, which the reader changes as Markdown beside its preview, and each diagram as a picture that opens the studio. */
function read() {
  editing?.(true);
  const figure = (it, n) => {
    const count = doc.comments.filter((note) => note.diagram === it.key && isOpen(note)).length, picture = shownOf(it);
    return make("figure", {}, make("button", {type: "button", className: "frame", title: "Open in the studio", onclick: () => open(n, it.shown)}, picture,
      make("span", {className: "cap"}, make("span", {textContent: "Open in the studio"}), count ? make("span", {textContent: many(count, "note")}) : "", it.source === it.built ? "" : make("span", {textContent: "Edited"}))));
  };
  const piece = (n) => {
    const box = make("section", {className: "prose"});
    const show = () => {
      const text = trimmed(doc.prose[n]);
      box.className = `prose${text ? "" : " blank"}`;
      box.innerHTML = markdown.parse(text); // the renderer shows the HTML of the text as text
      for (const pre of box.querySelectorAll("pre")) {
        const code = pre.textContent.replace(/\n$/, ""), beside = make("div", {className: "snippet"});
        pre.replaceWith(beside);
        beside.append(pre, make("button", {type: "button", className: "copy", textContent: "Copy", ariaLabel: `Copy the code: ${code.split("\n")[0]}`, onclick: () => copy(code, "Code")}));
      }
      box.append(make("button", {type: "button", className: "edit", innerHTML: `${icon(text ? "pen" : "plus")}<span>${text ? "Edit text" : "Add text"}</span>`, onclick: () => edit()}));
    };
    const edit = () => {
      editing?.(true); // one text is open at a time
      const edited = () => trimmed(area.value) !== trimmed(doc.prose[n]);
      const done = (how) => {
        if (how === "ask" && edited()) return question();
        const keep = how === true, text = lib.closed(trimmed(area.value)), inside = box.contains(document.activeElement);
        editing = null;
        close();
        try {
          if (keep && text !== trimmed(doc.prose[n])) {
            const last = n === doc.diagrams.length, before = n ? "\n\n" : /^\n*/.exec(doc.prose[0])[0]; // a diagram needs an empty line before and after it
            const now = text ? `${before}${text}${last ? "\n" : "\n\n"}` : last ? "\n" : before, fresh = lib.blocksOf(now), names = doc.diagrams.map((it) => it.key).join("\0");
            // a D2 block that the reader typed is a diagram of the page, as in the concept file
            if (fresh.diagrams.length) return load(renamed({...dataNow(), prose: doc.prose.toSpliced(n, 1, ...fresh.prose), diagrams: dataNow().diagrams.toSpliced(n, 0, ...fresh.diagrams.map(({source}) => ({source, built: null})))}), true);
            doc.prose[n] = now;
            if (renamed(doc).diagrams.map((it) => it.key).join("\0") !== names) { film(); notes(); }
            doc.title = titleOf();
            $("doc-title").textContent = doc.title;
            changed();
          }
        } catch (error) { say(`The text was not kept: ${error.message ?? error}`, true); }
        show();
        outline();
        if (inside) box.querySelector(".edit").focus({preventScroll: true});
      };
      const {area, close, question} = markdownEditor(box, trimmed(doc.prose[n]), done);
      editing = Object.assign(done, {edited});
    };
    box.ondblclick = (event) => { if (!box.classList.contains("editing") && !event.target.closest("a, button")) edit(); };
    show();
    return box;
  };
  $("read").replaceChildren(...doc.prose.flatMap((_, n) => [piece(n), doc.diagrams[n] ? figure(doc.diagrams[n], n) : ""]).filter(Boolean), $("made").content.cloneNode(true));
  $("read").querySelector(".made button").onclick = () => $("licenses").showModal();
  outline();
}
/** The outline of the page: its headings and its diagrams. A click goes there, and the place of the reader is marked. */
function outline() {
  ui.marks = [...$("read").querySelectorAll(".prose:not(.editing) :is(h1, h2, h3), :scope > figure")];
  $("outline").replaceChildren(...ui.marks.map((mark) => {
    const picture = mark.localName === "figure" && mark.querySelector("img");
    return make("button", {type: "button", className: picture ? "fig" : mark.localName, title: picture ? picture.alt : "", onclick: () => mark.scrollIntoView({block: picture ? "center" : "start", behavior: ui.motion ? "smooth" : "auto"})},
      picture ? make("img", {alt: picture.alt, src: picture.src}) : make("span", {textContent: mark.localName === "figure" ? "An empty diagram" : mark.textContent}));
  }));
  spy();
}
function spy() {
  const top = $("read").getBoundingClientRect().top + 120;
  let at = 0;
  ui.marks.forEach((mark, n) => { if (mark.getBoundingClientRect().top <= top) at = n; });
  [...$("outline").querySelectorAll("button")].forEach((row, n) => { row.ariaCurrent = String(n === at); });
}
$("read").addEventListener("scroll", spy, {passive: true});
const press = (host, value) => { for (const button of host.querySelectorAll("button")) button.ariaPressed = String(button.value === String(value)); };
/** A row of choices, one of them on. Each choice: [value, label, what it does]. */
function segment(host, choices, pick) {
  host.replaceChildren(...choices.map(([value, label, title = label]) => make("button", {type: "button", value, textContent: label, title, ariaLabel: title === label || /^\W+$/.test(label) ? title : `${label}: ${title}`, onclick: () => pick(value)})));
}
/** The panel shows the settings of the open diagram. */
function setMarks() {
  const {layout, sketch} = lookNow();
  press($("themes"), themeKey());
  press($("layout"), layout);
  press($("direction"), ui.way);
  $("sketch").checked = sketch;
  $("style-name").textContent = cur()?.key || "Diagram";
  $("apply-all").hidden = doc.diagrams.length < 2;
}
/** Other settings of the open diagram, in the block at the top of its text: {"layout-engine", theme, sketch, "theme-overrides", direction}. One step of its history. */
async function setView(settings) {
  const it = cur();
  if (!it) return say("These settings belong to a diagram. Add a diagram first."), setMarks();
  const text = lib.withSettings(it.source, settings), what = Object.entries(settings).flatMap(([key, value]) => (value === null ? [] : typeof value === "object" ? "colors of its own" : `${key}: ${value}`)).join(", ");
  const made = text === it.source ? [] : await change(what, (editor) => editor.replace(text));
  setMarks(); // also after a refusal: the switch goes back
  return made;
}
/** Gives the settings of the open diagram to every diagram. It is one step on each of them, tied by `all`: the way back on one takes it back on all. */
async function applyAll() {
  const from = cur(), {layout, theme, sketch, colors} = lookNow(), rows = doc.diagrams.map((it) => ({it, before: it.source, text: it === from ? it.source : lib.withSettings(it.source, {"layout-engine": layout, theme, sketch, "theme-overrides": colors})}));
  if (rows.every(({before, text}) => before === text)) return say("Every diagram has these settings already");
  const refused = [];
  await Promise.all(rows.map(async (row) => { row.why = await d2.compile(row.text, lib.optionsFor(row.text)).then(() => "", (error) => lib.problemsOf(error)[0].message); }));
  if (rows.some(({it, before}) => !doc.diagrams.includes(it) || it.source !== before)) return say("A diagram changed meanwhile, so nothing was applied. Press it again.");
  const all = newId();
  for (const {it, before, text, why} of rows) {
    if (why) { refused.push(`“${it.key || "Diagram"}”`); refused.why ??= why; continue; }
    if (text === before && it !== from) continue;
    putText(it, text);
    step(it, {what: "Settings for all diagrams", drawn: true, all});
    it.good = text;
  }
  changed();
  await draw();
  await thumbs();
  say(refused.length ? `${refused.join(", ")} ${refused.length === 1 ? "keeps its" : "keep their"} settings: ${refused.why}` : "Every diagram has these settings now", refused.length > 0, {label: "Undo", run: () => { if (from.steps[from.at].all === all) jump(from.at - 1, from); }});
}
// the background of the sheet is this reader's choice, kept in this browser for every page
const BACKS = [["dots", "Dots"], ["grid", "Grid"], ["none", "None"]];
function setBack(name, keep = false) {
  root.dataset.back = name;
  press($("back"), name);
  if (keep) try { localStorage.setItem("d2-studio:sheet", name); } catch { /* kept for this visit only */ }
}
/** The themes of the panel: the reader's own and the twenty of D2, each drawn by D2 itself. They are drawn when the reader first opens the list. */
const themePicture = (options, salt) => d2.renderSVG(`direction: right\na: "" {b: ""; c: "" {shape: cylinder}; b -> c}`, {layout: "dagre", ...options, pad: 10, noXMLTag: true, salt}).then(asImage);
/** The colors of a diagram as one text to compare, or "" when it does not have all eighteen: then they are a part over the theme of D2. */
const allColors = (colors) => (colors && ALL_CODES.every((code) => colors[code]) ? ALL_CODES.map((code) => hexOf(colors[code])).join() : "");
const themeKey = ({theme, colors} = lookNow()) => { const own = allColors(colors); return own ? `own-${ownThemes().find((it) => allColors(it.colors) === own)?.id ?? "here"}` : theme; };
function themes() {
  const host = $("themes");
  const tile = (value, name, options, run) => {
    const img = make("img", {alt: ""}), key = JSON.stringify(options);
    if (!ui.looks.has(key)) ui.looks.set(key, themePicture(options, `th${value}`));
    ui.looks.get(key).then((src) => { img.src = src; }, () => {});
    return make("button", {type: "button", className: "theme", value, onclick: run}, img, make("span", {textContent: name}));
  };
  const cap = (group, count, more = "") => make("div", {className: "cap"}, make("span", {textContent: group}), make("b", {className: "count", textContent: count}), more);
  if (!host.children.length) host.append(make("section", {id: "own-themes", role: "group", ariaLabel: "Your themes"}), ...Object.entries(lib.THEMES).map(([group, names]) =>
    make("section", {role: "group", ariaLabel: `${group} themes`}, cap(group, Object.keys(names).length), ...Object.entries(names).map(([id, name]) => tile(id, name, {themeID: +id}, () => wear(+id))))));
  const own = ownThemes(), look = lookNow(), foreign = themeKey(look) === "own-here";
  $("own-themes").replaceChildren(cap("Yours", own.length + (foreign ? 1 : 0), make("button", {type: "button", innerHTML: `${icon("plus")}<span>New theme</span>`, onclick: () => editTheme()})),
    ...own.map((it) => make("div", {className: "own"}, tile(`own-${it.id}`, it.name, {themeID: it.base, themeOverrides: it.colors}, () => useTheme(it)),
      make("button", {type: "button", className: "icon", title: `Change “${it.name}”`, ariaLabel: `Change “${it.name}”`, innerHTML: icon("pen"), onclick: () => editTheme(it)}))),
    foreign ? tile("own-here", "Colors of this diagram", {themeID: look.theme, themeOverrides: look.colors}, () => {}) : "",
    own.length || foreign ? "" : make("p", {className: "dim", textContent: "Start from the theme in use, or paste one."}));
  press(host, themeKey());
}

// ---------- a theme of the reader ----------
// D2 names the colors of a theme by codes: [code, what it colors]
const CODES = {
  Neutral: [["N1", "Text, headers of tables"], ["N2", "Labels of arrows"], ["N3", "Quiet text in Markdown"], ["N4", "Diamonds"], ["N5", "Hexagons, queues"], ["N6", "Code in Markdown"], ["N7", "The sheet"]],
  Base: [["B1", "Outlines, arrows"], ["B2", "Links, names of columns"], ["B3", "People"], ["B4", "Outer groups"], ["B5", "Inner groups"], ["B6", "Blocks"]],
  Accent: [["AA2", "Types of columns"], ["AA4", "Cylinders, packages"], ["AA5", "Accent A, light"], ["AB4", "Pages, documents, steps"], ["AB5", "Accent B, light"]],
};
const ALL_CODES = Object.values(CODES).flat().map(([code]) => code);
const SEEDS = [["paper", "Paper"], ["ink", "Ink"], ["primary", "Primary"], ["a", "Accent A"], ["b", "Accent B"]];
// a diagram that shows every code that the engine draws: it gives the colors of a theme, and it is the example in the editor
const EXAMPLE = 'grid-columns: 3\ngrid-gap: 56\nuser: User {shape: person}\nshop: Shop {\n  grid-columns: 1\n  cart: Cart\n  pay: Payment {\n    grid-rows: 1\n    check: Check {shape: hexagon}\n    card: Card\n  }\n}\nok: Paid? {shape: diamond}\nmemo: |md\n  **Rule:** pay `once`\n|\ndb: Orders {shape: cylinder}\nbill: Bill {shape: page}\nrow: orders {\n  shape: sql-table\n  id: int {constraint: primary-key}\n  sum: decimal\n}\nuser -> shop: order\nshop -> ok\nok -> bill: yes\nshop -> db: save {style.stroke-dash: 4}\ndb -> row\n';
const bytes = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255), linear = (c) => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
const LMS = [[.4122214708, .5363325363, .0514459929], [.2119034982, .6806995451, .1073969566], [.0883024619, .2817188376, .6299787005]], LAB = [[.2104542553, .793617785, -.0040720468], [1.9779984951, -2.428592205, .4505937099], [.0259040371, .7827717662, -.808675766]];
const UNLAB = [[1, .3963377774, .2158037573], [1, -.1055613458, -.0638541728], [1, -.0894841775, -1.291485548]], UNLMS = [[4.0767416621, -3.3077115913, .2309699292], [-1.2684380046, 2.6097574011, -.3413193965], [-.0041960863, -.7034186147, 1.707614701]];
const times = (rows, [x, y, z]) => rows.map(([a, b, c]) => a * x + b * y + c * z);
const toLab = (hex) => times(LAB, times(LMS, bytes(hex).map(linear)).map(Math.cbrt));
const toHex = (color) => `#${times(UNLMS, times(UNLAB, color).map((c) => c ** 3)).map((c) => Math.round(clamp(c <= .0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - .055, 0, 1) * 255).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
/** `part` of the way from one color to another in OKLab, as color-mix does it. A part over 1 goes on past the second color. */
const mix = (from, to, part) => { const a = toLab(from), b = toLab(to); return toHex(a.map((c, n) => c + (b[n] - c) * part)); };
const contrast = (one, two) => { const [a, b] = [one, two].map((hex) => bytes(hex).map(linear)).map(([r, g, bl]) => .2126 * r + .7152 * g + .0722 * bl); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05); };
/** A color as #RRGGBB, or null: D2 takes the names of CSS too, and the browser knows them. */
function hexOf(text) {
  const pen = hexOf.pen ??= document.createElement("canvas").getContext("2d"), [one, two] = ["#000000", "#ffffff"].map((base) => { pen.fillStyle = base; pen.fillStyle = text; return pen.fillStyle; });
  return one === two && one[0] === "#" && !/^currentcolor$/i.test(text) ? one.toUpperCase() : null; // currentcolor is the color of the words around it, which a canvas does not have
}
/** The eighteen colors from five: the tints are steps from a color to the paper. The words on the arrows get as quiet as WCAG AA lets them. */
function fillCodes({paper, ink, primary, a, b}) {
  let quiet = .4;
  while (quiet > 0 && contrast(mix(ink, paper, quiet), paper) < 4.6) quiet -= .02;
  const to = (color, part) => mix(color, paper, part);
  return {N1: ink, N2: to(ink, quiet), N3: to(ink, .6), N4: to(ink, .8), N5: to(ink, .87), N6: to(ink, .94), N7: paper, B1: primary, B2: primary, B3: to(primary, .82), B4: to(primary, .87), B5: to(primary, .92), B6: to(primary, .96),
    AA2: a, AA4: to(a, .86), AA5: to(a, .93), AB4: to(b, .84), AB5: to(b, .92)};
}
/** The five colors that a theme stands on. The second accent has only its tints in D2, so it is the tint without its paper. */
const seedsOf = (colors) => ({paper: colors.N7, ink: colors.N1, primary: colors.B1, a: colors.AA2, b: colors.AB4 === colors.N7 ? colors.B2 : mix(colors.N7, colors.AB4, 3)});
const bases = new Map();
/** The colors of a theme by their codes. The engine gives them only in a picture, so the example is drawn once for each theme; a code that no picture shows is a step from the others. */
function colorsOf({theme, colors}) {
  if (!bases.has(theme)) bases.set(theme, d2.renderSVG(EXAMPLE, {layout: "dagre", themeID: theme, noXMLTag: true, salt: "c"}).then((svg) => {
    const found = Object.fromEntries([...svg.matchAll(/\.[a-z-]+-([A-Z]+\d)\{[a-z-]+:(#\w{6})/g)].map(([, code, hex]) => [code, hex.toUpperCase()]));
    for (const [code, name] of [["N3", "fg-subtle"], ["N6", "canvas-subtle"]]) found[code] ??= new RegExp(`--color-${name}: ?(#\\w{6})`).exec(svg)?.[1].toUpperCase();
    const known = {N1: "#0A0F25", N7: "#FFFFFF", B1: "#0D32B2", ...found}, full = {...fillCodes(seedsOf({B2: known.B1, AA2: known.B1, AB4: known.N7, ...known})), ...Object.fromEntries(Object.entries(known).filter(([, hex]) => hex))};
    if (found.AA4 && !found.AA5) full.AA5 = mix(full.AA4, full.N7, .5);
    if (found.AB4 && !found.AB5) full.AB5 = mix(full.AB4, full.N7, .5);
    return Object.fromEntries(ALL_CODES.map((code) => [code, full[code]]));
  }));
  return bases.get(theme).then((base) => ({...base, ...Object.fromEntries(Object.entries(colors ?? {}).map(([code, value]) => [code, hexOf(value) ?? base[code]]))}));
}
// the words that D2 puts on a fill: [code of the words, code of the fill, what they are]
const PAIRS_ON = [...["N7", "B6", "B5", "B4", "B3", "N4", "N5", "AA4", "AB4"].map((fill) => ["N1", fill, "Text"]), ["N2", "N7", "Labels of arrows"], ["N7", "N1", "Header of a table"], ["B2", "N7", "Names of columns"], ["AA2", "N7", "Types of columns"]];
const weakOf = (colors) => PAIRS_ON.map(([ink, fill, what]) => ({ink, fill, what, ratio: contrast(colors[ink], colors[fill])})).filter((it) => it.ratio < 4.5);
/** The codes that a pasted text sets: a `theme-overrides` block of D2, or JSON. The dark set counts only when it is the only one. */
function readTheme(text) {
  const at = /(?<!dark-)theme-overrides/.exec(text) ?? /dark-theme-overrides/.exec(text), part = at ? /[^{]*\{[^}]*/.exec(text.slice(at.index))?.[0] ?? "" : text, colors = {};
  for (const [, code, value] of part.matchAll(/\b(N[1-7]|B[1-6]|AA[245]|AB[45])\b["']?\s*:\s*["']?(#[0-9a-f]+|[a-z]+)/gi)) { const hex = hexOf(value); if (hex) colors[code.toUpperCase()] = hex; }
  let name = "";
  try { name = JSON.parse(/["']name["']\s*:\s*("(?:[^"\\]|\\.)*")/.exec(text)[1]).slice(0, 60); } catch { /* the text has no name */ }
  return {colors, name};
}
let ownList = [];
const ownThemes = () => { try { ownList = JSON.parse(localStorage.getItem("d2-studio:themes")) ?? []; } catch { /* a browser without storage: the themes of this visit */ } return ownList; };
function keepThemes(list) {
  ownList = list;
  try { localStorage.setItem("d2-studio:themes", JSON.stringify(list)); } catch { say("This browser does not keep the theme. The page keeps it when you save the page to a file.", true); }
}
const useTheme = ({base, colors}) => setView({theme: base, "theme-overrides": colors});
/** A theme of D2 for the open diagram. A whole theme of the reader leaves its text; a few colors of its own stay over the new theme. */
const wear = (theme) => setView({theme, ...(allColors(lookNow().colors) && {"theme-overrides": null})});
/** The editor of a theme: five colors that fill the rest, every code by itself, a picture, and the words that are hard to read. */
async function editTheme(own = null) {
  const box = $("theme-editor"), look = lookNow(), base = own?.base ?? look.theme, colors = {...await colorsOf(own ? {theme: base, colors: own.colors} : look)}, seeds = own?.seeds ?? seedsOf(colors), names = new Set(ownThemes().map((it) => it.name));
  let name = own?.name ?? "My theme";
  for (let n = 2; !own && names.has(name); n++) name = `My theme ${n}`;
  const draft = {id: own?.id ?? newId(), name, base, colors, seeds: {...seeds}}, start = JSON.stringify(draft);
  $("style").hidePopover();
  $("theme-title").textContent = own ? "Change the theme" : "New theme";
  $("theme-name").value = name;
  $("theme-text").value = $("theme-read").textContent = "";
  $("theme-paste").open = false;
  $("theme-delete").hidden = !ownThemes().some((it) => it.id === draft.id);
  $("theme-row").querySelector(".ask .primary")?.click();
  let turn = 0, sample = true;
  /** One color: the browser's own picker, and its code to type or paste. */
  const well = (label, read, write, code = "") => {
    const color = make("input", {type: "color", ariaLabel: `${label}: pick`}), text = make("input", {type: "text", spellcheck: false, maxLength: 24, ariaLabel: `${label}: color code`});
    const el = make("div", {className: `well${code ? " code" : ""}`}, color, make("span", {className: "name"}, code ? make("b", {textContent: code}) : "", make("span", {textContent: code ? label.slice(code.length + 1) : label, title: label})), text);
    color.oninput = () => { write(color.value.toUpperCase()); show(); };
    text.onchange = () => { const hex = hexOf(text.value.trim().replace(/^(?=[0-9a-f]{3}([0-9a-f]{3})?$)/i, "#")); text.ariaInvalid = String(!hex); if (hex) { write(hex); show(); } else { $("theme-say").textContent = `“${text.value}” is not a color. Write it as #0D32B2, or as a CSS name.`; $("theme-say").classList.add("bad"); } };
    return {el, code, sync: () => { color.value = read().toLowerCase(); if (document.activeElement !== text || hexOf(text.value)) { text.value = read(); text.ariaInvalid = "false"; } }};
  };
  const wells = [...SEEDS.map(([key, label]) => well(label, () => draft.seeds[key], (hex) => { draft.seeds[key] = hex; Object.assign(colors, fillCodes(draft.seeds)); })),
    ...Object.values(CODES).flat().map(([code, what]) => well(`${code} ${what}`, () => colors[code], (hex) => { colors[code] = hex; const seed = {N7: "paper", N1: "ink", B1: "primary", AA2: "a"}[code]; if (seed) draft.seeds[seed] = hex; }, code))];
  $("theme-seeds").replaceChildren(...wells.slice(0, SEEDS.length).map((it) => it.el));
  let from = SEEDS.length;
  $("theme-codes").replaceChildren(...Object.entries(CODES).map(([group, list]) => make("section", {role: "group", ariaLabel: group}, make("h3", {className: "cap", textContent: group}), ...wells.slice(from, from += list.length).map((it) => it.el))));
  const picture = async () => {
    const mine_ = ++turn, own_ = !sample && doc.diagrams.length ? cur().good ?? cur().source : EXAMPLE;
    const svg = await drawIn(own_, {...lib.optionsFor(own_), ...(sample && {layout: "dagre", sketch: look.sketch}), themeID: base, themeOverrides: colors, pad: 16, salt: "te"}).catch(() => null);
    if (svg && mine_ === turn) $("theme-picture").src = asImage(svg);
  };
  const show = () => {
    const weak = weakOf(colors);
    for (const it of wells) { it.sync(); it.el.classList.toggle("weak", weak.some((pair) => it.code === pair.ink || it.code === pair.fill)); }
    $("theme-view").style.background = colors.N7;
    $("theme-say").textContent = weak.length ? `${many(weak.length, "pair")} of colors ${weak.length === 1 ? "is" : "are"} hard to read. WCAG AA asks for 4.5 : 1.` : "Every text is easy to read: WCAG AA, 4.5 : 1 or more.";
    $("theme-say").classList.toggle("bad", weak.length > 0);
    $("theme-weak").replaceChildren(...weak.map(({ink, fill, what, ratio}) => {
      const chip = make("b", {textContent: "Aa", ariaHidden: "true"});
      chip.style.cssText = `color:${colors[ink]};background:${colors[fill]}`;
      return make("li", {}, chip, make("span", {textContent: `${what}: ${ink} on ${fill}`}), make("span", {className: "ratio", textContent: `${(Math.floor(ratio * 10) / 10).toFixed(1)} : 1`}));
    }));
    clearTimeout(ui.themeWait);
    ui.themeWait = setTimeout(picture, 90);
  };
  segment($("theme-show"), [["example", "Example", "A diagram that shows every color"], ["page", "This diagram", "The open diagram in these colors"]], (which) => { sample = which === "example"; press($("theme-show"), which); picture(); });
  press($("theme-show"), "example");
  $("theme-text").oninput = () => {
    const found = readTheme($("theme-text").value), count = Object.keys(found.colors).length;
    $("theme-read").textContent = !$("theme-text").value.trim() ? "" : count ? `${many(count, "color")} of ${ALL_CODES.length} taken${count < ALL_CODES.length ? ". The rest stay as they were" : ""}.` : 'No colors in this text. It needs codes with values, such as B1: "#0D32B2".';
    if (!count) return;
    Object.assign(colors, found.colors);
    if (found.name) draft.name = $("theme-name").value = found.name;
    draft.seeds = seedsOf(colors);
    show();
  };
  $("theme-name").oninput = () => { draft.name = $("theme-name").value.trim(); };
  const edited = () => JSON.stringify(draft) !== start, shut = () => { ui.theme = null; box.close(); };
  ui.theme = edited;
  const leave = () => { const at = document.activeElement; return edited() ? ask($("theme-row"), "Discard your changes?", {yes: "Discard", run: shut, back: () => (at !== box && box.contains(at) ? at : $("theme-name")).focus()}) : shut(); };
  box.onkeydown = (event) => { if (event.key === "Escape" && !event.isComposing) { event.preventDefault(); leave(); } }; // here and not in `cancel`: Chrome lets a page stop that event once, and then closes the dialog
  box.oncancel = (event) => { event.preventDefault(); leave(); };
  box.onclick = (event) => { if (event.target === box) leave(); };
  $("theme-close").onclick = $("theme-cancel").onclick = leave;
  $("theme-d2").onclick = () => copy(lib.settingsBlock({"theme-overrides": colors}), "Theme as D2");
  $("theme-json").onclick = () => copy(`${JSON.stringify({name: draft.name, "theme-overrides": colors}, null, 2)}\n`, "Theme as JSON");
  $("theme-delete").onclick = () => {
    const list = ownThemes();
    keepThemes(list.filter((it) => it.id !== draft.id));
    shut();
    say(`“${own.name}” deleted${doc.diagrams.some((it) => allColors(lib.lookOf(it.source).colors) === allColors(own.colors)) ? ". A diagram that wears it keeps its colors" : ""}`, false, {label: "Undo", run: () => keepThemes(list)});
  };
  $("theme-form").onsubmit = (event) => {
    event.preventDefault();
    const wrong = box.querySelector("input[aria-invalid=true]");
    if (wrong) return wrong.focus(); // the line under the picture says what is wrong
    draft.name ||= name;
    const list = ownThemes(), at = list.findIndex((it) => it.id === draft.id);
    keepThemes(at < 0 ? [...list, draft] : list.with(at, draft));
    shut();
    useTheme(draft).then((made) => { if (made) say(`This diagram wears “${draft.name}”. The theme is in Style, under Yours.`); });
  };
  show();
  box.showModal();
}
function addDiagram(form) {
  editing?.(true); // a text that the reader has open is kept first: the new diagram changes the last piece of the page
  const keys = new Set(doc.diagrams.map((it) => it.key)), title = form === BLANK ? "New diagram" : nice(form.name);
  let key = title;
  for (let n = 2; keys.has(key); n++) key = `${title} (${n})`;
  const tail = doc.prose.at(-1), it = init({key, source: form.source, built: null});
  slot(key);
  const made = doc.prose.at(-2), heading = `\n\n## ${key}\n\n`;
  doc.diagrams.push(it);
  film();
  changed();
  go(doc.diagrams.length - 1);
  say(`“${key}” is a new diagram at the end of the page`, false, {label: "Undo", run: () => {
    if (doc.diagrams.at(-1) !== it || held() || (ui.field?.note.diagram === it.key && !shutField())) return; // the words that the reader still writes are answered first
    editing?.(true);
    closeInline(); closeWriter(); closeMaker();
    doc.diagrams.pop();
    retire(it);
    doc.comments = doc.comments.filter((note) => note.diagram !== key);
    // the heading goes; what the reader wrote meanwhile before and after the diagram becomes the last piece of the page
    const after = doc.prose.pop(), before = doc.prose.pop(), first = doc.prose.length ? "\n\n" : ""; // a diagram needs an empty line after it
    doc.prose.push(before === made && !after.trim() ? tail : `${first}${[before.endsWith(heading) ? before.slice(0, -heading.length) : before, after].map((text) => text.trim()).filter(Boolean).join("\n\n")}\n`);
    film();
    changed();
    if (doc.diagrams.length) go(doc.diagrams.length - 1); else bareSheet();
  }});
}
// ---------- a diagram leaves the page, and takes a new name ----------
const HEAD = /^(#{2,6})[ \t]+(.+?)\s*#*$/; // the title of the page is no name of one diagram
/** A piece of the page with the empty lines that it needs around it: `lead` stands before the first piece, and the last one ends the page. */
const pieceOf = (text, lead, last) => (text ? `${lead}${text}${last ? "\n" : "\n\n"}` : last ? "\n" : lead);
const leadAt = (prose, n) => (n ? "\n\n" : /^\n*/.exec(prose[0])[0]);
/** The text over a diagram without the heading that goes with the diagram: the last line, when nothing after the diagram belongs under it. `last`: no other diagram follows, which would belong under it too. */
function headless(before, after, last) {
  const text = trimmed(before), rest = trimmed(after), own = HEAD.exec(text.slice(text.lastIndexOf("\n") + 1)), next = /^(#{1,6})\s/.exec(rest);
  return own && ((!rest && last) || (next && next[1].length <= own[1].length)) ? text.slice(0, text.lastIndexOf("\n") + 1).trimEnd() : text;
}
/** The page without its diagram n and the notes on it. The two texts around it become one. */
function without({prose, diagrams, comments, gone = []}, n) {
  const it = diagrams[n], [before, after] = prose.slice(n, n + 2), text = [headless(before, after, n === diagrams.length - 1), trimmed(after)].filter(Boolean).join("\n\n");
  const page = {prose: prose.toSpliced(n, 2, pieceOf(text, leadAt(prose, n), n === diagrams.length - 1)), diagrams: diagrams.toSpliced(n, 1), comments: comments.filter((note) => note.diagram !== it.key), gone};
  if (it.built !== null) page.gone = [...gone, it.mark = {n: builtOf({diagrams, gone}).indexOf(it), built: it.built}].sort((a, b) => a.n - b.n);
  return renamed(page);
}
/** Takes the diagram `cut.it` off the page, and writes into `cut` what putBack needs. */
function takeOut(cut) {
  const n = doc.diagrams.indexOf(cut.it);
  Object.assign(cut, {n, order: doc.diagrams, texts: doc.prose.slice(n, n + 2), notes: doc.comments.flatMap((note, at) => (note.diagram === cut.it.key ? [{note, at}] : []))});
  Object.assign(doc, without(doc, n));
  Object.assign(cut, {text: doc.prose[n], out: true});
  retire(cut.it);
}
/** Puts a deleted diagram back in its place, with its notes and its history. What the reader wrote meanwhile in the text around it stays.
    shortcut: when both parts of that text changed, the diagram stands under its heading before the text, or after it: keep the place of the diagram in the text when that is seen. */
function putBack(cut) {
  const {it, n, order, texts, text, notes: held} = cut;
  cut.out = false;
  const on = (one) => doc.diagrams.includes(one), later = order.slice(n + 1).find(on), sooner = order.slice(0, n).findLast(on), at = later ? doc.diagrams.indexOf(later) : sooner ? doc.diagrams.indexOf(sooner) + 1 : 0;
  const head = headless(...texts, n === order.length - 1), title = trimmed(texts[0]).slice(head.length).trim(), tail = trimmed(texts[1]), now = trimmed(doc.prose[at]), rest = now.slice(head.length);
  const [before, after] = now.startsWith(head) && /^(\n|$)/.test(head ? rest : "") ? [trimmed(texts[0]), trimmed(rest)] : tail && now.endsWith(tail) ? [[now.slice(0, -tail.length).trimEnd(), title].filter(Boolean).join("\n\n"), tail] : title ? [title, now] : [now, ""];
  doc.prose.splice(at, 1, ...(doc.prose[at] === text ? texts : [pieceOf(before, leadAt(doc.prose, at), false), pieceOf(after, "\n\n", at === doc.diagrams.length)]));
  doc.diagrams.splice(at, 0, it);
  it.built = doc.gone.includes(it.mark) ? it.mark.built : null; // the file can be saved without it meanwhile: then it is a new diagram there
  doc.gone = doc.gone.filter((one) => one !== it.mark);
  Object.assign(it, {key: "\0", editor: null, unvim: null, vim: "", host: make("div", {className: "src", hidden: true})}); // the name of now can belong to another diagram until all have their names
  $("sources").append(it.host);
  renamed(doc);
  for (const {note, at} of held) { note.diagram = it.key; doc.comments.splice(at, 0, note); }
}
/** The page after a diagram left or came back: the sheet keeps the diagram that it shows. */
function restrip(shown) {
  ui.n = Math.max(0, doc.diagrams.indexOf(shown));
  doc.title = $("doc-title").textContent = titleOf();
  film(); notes(); changed();
  if (app.dataset.mode === "read") read();
}
/** The way from one line of steps to another one passes steps that deleted a diagram: back over such a step it comes back, and forward it leaves again. False: nothing was done, because a diagram that would leave holds a draft of the reader.
    Two histories can hold a deletion of one diagram: only the one that took it off the page brings it back. */
function pass(from, to) {
  const cuts = (line) => line.filter((one) => one.cut), back = cuts(from).filter((one) => !to.includes(one) && one.cut.out), again = cuts(to).filter((one) => !from.includes(one)), on = again.filter(({cut}) => doc.diagrams.includes(cut.it)), shown = cur();
  if (on.some(({cut}) => cut.it.key === ui.field?.note.diagram) && !shutField()) return false;
  if (!back.length && !on.length) { if (again.length) say(`“${again[0].cut.it.key || "Diagram"}” is already deleted`); return; }
  for (const {cut} of back.toReversed()) putBack(cut);
  for (const {cut} of on) takeOut(cut);
  restrip(shown);
  const {it} = (back[0] ?? on[0]).cut, name = `“${it.key || "Diagram"}”`;
  say(back.length ? `${name} is back on the page` : `${name} is deleted again`, false, back.length ? {label: "Open it", run: () => doc.diagrams.includes(it) && !held() && go(doc.diagrams.indexOf(it))} : null);
}
/** Deletes a diagram with its notes. It is one step in the history of the diagram that the sheet shows then, so Undo there brings it back. */
async function deleteDiagram(it) {
  if (ui.field?.note.diagram === it.key && !shutField()) return;
  closeInline(); closeWriter(); closeMaker();
  const was = cur(), key = it.key || "Diagram", cut = {it};
  takeOut(cut);
  const count = cut.notes.length, shown = it === was ? doc.diagrams[cut.n] ?? doc.diagrams.at(-1) : was, says = `“${key}” ${count ? `and ${many(count, "note")} on it are` : "is"} deleted`;
  restrip(shown);
  if (!shown) { // no diagram is left to hold the step
    ui.last = cut;
    bareSheet(false);
    return say(says, false, {label: "Undo", run: bringLast});
  }
  step(shown, {what: `Deleted “${key}”`, drawn: true, cut});
  if (it === was) await go(ui.n);
  shown.tile.focus({preventScroll: true});
  say(says, false, {label: "Undo", run: async () => {
    const at = shown.steps.findIndex((one) => one.cut === cut);
    if (at < 1 || at !== shown.at) return say(`Later steps stand on it. In the history of “${shown.key || "Diagram"}”, press the step before the deletion.`);
    await jump(at - 1, shown);
    if (it === was && !cardOpen()?.edited()) go(doc.diagrams.indexOf(it)); // over a card with the reader's words it comes back to its place, and the sheet stays
  }});
}
/** Brings back the diagram that was the only one of the page. */
function bringLast() {
  editing?.(true); // before the texts move
  if (!ui.last) return;
  putBack(ui.last);
  const {it} = ui.last;
  ui.last = null;
  restrip(it);
  return go(ui.n);
}
/** Asks for a new name of a diagram, at its tile. The name is the heading over the diagram: a diagram that shares its heading, or has only the title of the page, gets one of its own. */
async function nameDiagram(it) {
  if (it !== cur()) await go(doc.diagrams.indexOf(it));
  inline(it.tile.getBoundingClientRect(), it.key, "Name of the diagram", (text) => afterPress(() => {
    const n = doc.diagrams.indexOf(it), name = text.replace(/\s+/g, " "), was = doc.prose[n], rows = was.split("\n"), own = lib.keysOf([was, ""])[0], at = rows.findLastIndex((row, at) => own && HEAD.test(row) && lib.keysOf([rows.with(at, "## \0").join("\n"), ""])[0] === "\0"); // the line that gives the name: the same words in a code block give none
    const write = (now) => { doc.prose[doc.diagrams.indexOf(it)] = now; renamed(doc); restrip(cur()); setMarks(); };
    if (n < 0 || name === it.key) return;
    write(at < 0 ? pieceOf([trimmed(was), `## ${name}`].filter(Boolean).join("\n\n"), leadAt(doc.prose, n), false) : rows.with(at, rows[at].replace(own, () => name)).join("\n"));
    const now = doc.prose[n];
    say(`The diagram is “${it.key}” now`, false, {label: "Undo", run: () => { editing?.(true); if (doc.prose[doc.diagrams.indexOf(it)] === now) write(was); }});
  }));
}
/** The page has no diagram again: an empty sheet and the forms to pick from, or the text to read when a message with a way back must stay in reach. */
function bareSheet(pick = true) {
  ui.turn++; // a picture that is still on its way is not for this sheet
  clearTimeout(ui.wait);
  Object.assign(ui, {n: 0, board: "", sel: null, menu: null, sheet: "", box: null, places: new Map(), shapes: new Map(), objects: new Map(), boards: [""], leads: [], loose: []});
  loose();
  for (const mark of stage.querySelectorAll(".pin")) mark.remove();
  for (const part of [pic, $("bands"), $("note-list")]) part.replaceChildren();
  $("banner").hidden = $("empty").hidden = $("open-history").disabled = true;
  $("history-count").textContent = "";
  boards(); quick(); mapNow(); place();
  mode(pick ? "studio" : "read");
  if (pick) gallery();
}
const BLANK = {name: "Blank", says: "an empty sheet with its settings: draw on it, or type D2", source: lib.BLANK};
function gallery() {
  $("gallery-list").replaceChildren(make("button", {type: "button", className: "form blank", autofocus: true, onclick: () => { $("gallery").close(); addDiagram(BLANK); }}, make("span", {className: "sheet", innerHTML: icon("plus")}), make("strong", {textContent: BLANK.name}), make("small", {textContent: BLANK.says})), ...doc.forms.map((form, n) => {
    const img = make("img", {alt: ""});
    cached(`form:${form.name}`, () => pictureOf(form.source, "", `f${n}`)).then((src) => { img.src = src; }, () => {});
    return make("button", {type: "button", className: "form", onclick: () => { $("gallery").close(); addDiagram(form); }}, img, make("strong", {textContent: nice(form.name)}), make("small", {textContent: form.says}));
  }));
  $("gallery").showModal();
}

// ---------- the history of a diagram: one line of steps, and the place in it that is on the sheet ----------
const BURST = 2000; // edits of the text that are less than this apart are one step
/** What a text changed against the one before it: its first changed line, and how many lines came and left. */
function diffOf(before, after) {
  const a = before.split("\n"), b = after.split("\n");
  let from = 0, end = 0;
  while (from < a.length && from < b.length && a[from] === b[from]) from++;
  while (end < a.length - from && end < b.length - from && a.at(-1 - end) === b.at(-1 - end)) end++;
  const [left, came] = [a, b].map((lines) => lines.slice(from, lines.length - end).map((line) => line.trim()).filter(Boolean));
  return {what: came[0] ?? left[0] ?? "Empty lines", plus: came.length, minus: left.length};
}
/** The text of now becomes the step after the one on the sheet. The steps after that one leave the list: a message and the list itself bring them back. */
function step(it, named = {}) {
  stopPlay(); // a reader who changes the text looks at one board
  const later = it.steps.length - 1 - it.at;
  if (later) it.was = {steps: it.steps, at: it.at};
  it.steps = [...it.steps.slice(0, it.at + 1), {text: it.source, at: Date.now(), ...diffOf(it.steps[it.at].text, it.source), ...named}];
  it.at++;
  it.burst = false;
  if (later) say(`${many(later, "later step")} left the history`, false, {label: later === 1 ? "Bring it back" : "Bring them back", run: () => bringBack(it)});
  time();
}
/** With Vim a step is one command, with the words typed in it and the answers to its questions, whatever time it takes: it ends with the key that leaves Vim in Normal mode, after all that this key changes. */
const settle = (it) => { if (!/^(INSERT|REPLACE|COMMAND)$/.test(it.vim)) queueMicrotask(() => { it.burst = false; }); };
/** An edit in the text: it joins the step before it when that one is a moment old, or the same command of Vim. */
function typed(it) {
  const last = it.steps[it.at], now = Date.now();
  if (it.vim) settle(it);
  if (it.burst && (it.vim || now - last.at < BURST)) {
    Object.assign(last, {text: it.source, at: now, ...diffOf(it.steps[it.at - 1].text, it.source)});
    if (last.text === it.steps[it.at - 1].text) { it.steps.pop(); it.at--; it.burst = false; } // the burst ends where it began
    time();
  } else if (it.source !== last.text) { step(it); it.burst = true; }
}
/** The steps that left come back with the place that was on the sheet, and the edit that took their place leaves in turn: neither is lost. */
async function bringBack(it) {
  const now = {steps: it.steps, at: it.at, edit: !it.was?.edit}, n = doc.diagrams.indexOf(it);
  if (!it.was || n < 0) return;
  if (it !== cur()) { if (held()) return; await go(n); }
  const {steps, at, edit} = it.was;
  if (pass(it.steps.slice(0, it.at + 1), steps.slice(0, at + 1)) === false) return;
  Object.assign(it, {steps, at, was: now});
  if (edit) say("Your edit is back, and the later steps left the history", false, {label: "Bring them back", run: () => bringBack(it)});
  else say("The later steps are back, and your edit left the history", false, {label: "Take the edit again", run: () => bringBack(it)});
  return jump(at, it);
}
function putText(it, text) {
  if (it !== cur() && !it.editor) { it.source = text; return; }
  ui.direct = true;
  editorOf(it).replace(text);
  ui.direct = false;
  it.source = it.editor.area.value; // the text as the editor holds it: it drops U+0000, and says no change when nothing else is new
}
/** On the way to step n, `it` can pass steps that stand on every diagram. The other diagrams pass them too, each one that has no later edit over it. */
function together(it, n) {
  const back = n < it.at, passed = it.steps.slice(Math.min(n, it.at) + 1, Math.max(n, it.at) + 1).filter((one) => one.all);
  let moved = false;
  for (const {all} of back ? passed.reverse() : passed) for (const other of doc.diagrams) {
    if (other === it || other.steps[back ? other.at : other.at + 1]?.all !== all) continue;
    Object.assign(other, {at: other.at + (back ? -1 : 1), burst: false});
    putText(other, other.steps[other.at].text);
    if (!other.steps[other.at].bad) other.good = other.source;
    moved = true;
  }
  return moved;
}
/** Puts a step of the history on the sheet. */
function jump(n, it = cur()) {
  if (!it?.steps[n]) return;
  stopPlay(); // the next board of Play can leave with a step
  editing?.(true); // a text that is open in Read is kept under its own diagram, before the diagrams move
  if (!doc.diagrams.includes(it) || pass(it.steps.slice(0, it.at + 1), it.steps.slice(0, n + 1)) === false) return; // a D2 block typed in that text starts the histories anew
  clearTimeout(ui.wait);
  const others = together(it, n);
  Object.assign(it, {at: n, burst: false});
  putText(it, it.steps[n].text);
  time();
  if (!others) return draw();
  changed();
  return draw().then(async (drawn) => { await thumbs(); return drawn; });
}
const undo = () => doc.diagrams.length && jump(cur().at - 1), redo = () => doc.diagrams.length && jump(cur().at + 1);
/** The dock and the open list show where the sheet stands in the history. */
function time() {
  const it = cur();
  if (!it) return;
  $("undo").ariaDisabled = String(!it.at);
  $("redo").ariaDisabled = String(it.at === it.steps.length - 1);
  $("open-history").disabled = it.steps.length < 2 && !it.was;
  $("history-count").textContent = it.steps.length > 1 ? it.steps.length - 1 : "";
  if ($("history").matches(":popover-open")) listSteps();
}
function listSteps() {
  const it = cur(), host = $("history-list"), held = host.contains(document.activeElement), last = it.steps.length - 1;
  $("history-place").textContent = it.at === last ? "The sheet shows the last step" : `The sheet shows step ${it.at} of ${last}. A new edit takes the place of the steps after it.`;
  host.replaceChildren(...it.steps.map((one, n) => {
    const row = make("button", {type: "button", className: n > it.at ? "later" : "", tabIndex: n === it.at ? 0 : -1, title: one.text === "" ? "An empty text" : one.what, onclick: () => jump(n)}, make("span", {className: "no", textContent: n}),
      make("span", {className: one.plus === undefined || one.what === "Format" ? "what words" : "what", textContent: one.what}),
      one.bad ? make("span", {className: "bad", textContent: "does not draw"}) : "",
      one.plus === undefined || (one.drawn && one.plus + one.minus < 2) ? "" : make("span", {className: "count2"}, one.plus ? make("ins", {textContent: `+${one.plus}`}) : "", one.minus ? make("del", {textContent: `−${one.minus}`}) : ""),
      one.at ? make("time", {textContent: clock(one.at)}) : "");
    if (n === it.at) row.setAttribute("aria-current", "step");
    return make("li", {}, row);
  }));
  const gone = it.was?.steps.filter((one) => !it.steps.includes(one)).length;
  $("history-back").hidden = !gone;
  if (gone) $("history-back").querySelector("span").textContent = it.was.edit ? "Your edit left when the later steps came back" : `${many(gone, "step")} left when you edited step ${it.was.at}`;
  const now = host.querySelector("[aria-current]");
  if (held) now.focus({preventScroll: true});
  now.scrollIntoView({block: "nearest"});
}
$("history").addEventListener("toggle", (event) => { if (event.newState === "open") { listSteps(); $("history-list").querySelector("[aria-current]").focus(); } });
$("history-back").querySelector("button").onclick = async () => { await bringBack(cur()); $("history-list").querySelector("[aria-current]").focus(); };
rove($("history-list"), () => [...$("history-list").querySelectorAll("button")]);

// ---------- notes in the margin ----------
// A note is {id, diagram, block, label, text, at} as in the comments file of the skill (isComment in scripts/lib/concept.mjs), and it can have intents, by (who wrote it),
// resolved (the time when it was), replies [{id, text, at, by}], and the answer of the agent.
const newId = () => [...crypto.getRandomValues(new Uint8Array(6))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
const mine = () => doc.comments.filter((note) => note.diagram === cur()?.key);
const now_ = () => new Date().toISOString();
/** The board of a note and the block on it by its id in the picture, "" for an arrow that is gone: another one can have its number there now. */
function whereOf(note) {
  const at = lib.whereIn(ui.boards, note.block), {name} = ui.places.get(at.id) ?? {}, group = (id) => id.replace(/\[\d+\]$/, "");
  if (at.board !== ui.board || !isArrow(at.id) || name === at.id) return at;
  const now = [...ui.places].find(([, it]) => it.name === at.id)?.[0];
  return {...at, id: now ?? (name && group(name) === group(at.id) ? "" : at.id)};
}
// what a note asks for, as in SkillFlow, the gravest first: [name, sign, what it means]. A note has words, kinds, or both.
const INTENTS = [["Wrong", "✕", "it does not say what is true"], ["Confusing", "?", "a reader will not understand it"], ["Missing", "+", "something is not on the diagram"], ["Simplify", "↘", "it says more than it needs"], ["Remove", "−", "the diagram is better without it"]];
const kindsOf = (note) => INTENTS.filter(([name]) => note.intents?.includes(name));
const kindChip = ([name, sign]) => { const chip = make("span", {className: "kind", textContent: `${sign} ${name}`}); chip.dataset.kind = name.toLowerCase(); return chip; };
/** The kinds as buttons over a set of names: a press turns one on or off. */
function kindRow(host, chosen) {
  const show = () => { for (const button of host.children) button.ariaPressed = String(chosen.has(button.value)); };
  host.replaceChildren(...INTENTS.map(([name, sign, means], n) => {
    const button = make("button", {type: "button", value: name, title: `${name}: ${means} (⌥${n + 1})`, onclick: () => { if (!chosen.delete(name)) chosen.add(name); show(); }}, make("i", {textContent: sign, ariaHidden: "true"}), make("span", {textContent: name}));
    button.dataset.kind = name.toLowerCase();
    return button;
  }));
  show();
}
/** The keys of a field for a note: ⌘↵ keeps it, ⌥1–5 turn a kind on. */
function noteKeys(event, keep, kinds) {
  if (event.isComposing) return;
  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); keep(); }
  if (kinds && event.altKey && !event.ctrlKey && /^Digit[1-5]$/.test(event.code)) { event.preventDefault(); kinds.children[event.code[5] - 1].click(); }
}
const namesOf = (chosen) => INTENTS.map(([name]) => name).filter((name) => chosen.has(name)); // in their own order, so that two notes compare
kindRow($("intents"), ui.intents);

// the name of the writer: asked for once, after the first note, and kept in this browser for every page. An empty name is an answer too.
let me = null;
try { me = localStorage.getItem("d2-studio:name"); } catch { /* asked for on each visit */ }
const signed = (it) => { if (me) it.by = me; else if (me === null) ui.unsigned.push(it); return it; };
function whoNow(open = false) {
  $("who").hidden = !open;
  $("who-now").hidden = open || me === null;
  $("who-now").textContent = me ? `Signed “${me}”` : "Add your name";
  if (open) { $("who-name").value = me ?? ""; place(); } // the notes move down, and the lines to them follow
}
function setName(name) {
  me = name;
  try { localStorage.setItem("d2-studio:name", name); } catch { /* kept for this visit */ }
  if (name) for (const it of ui.unsigned) it.by = name; // what the reader wrote before the question
  ui.unsigned = [];
  whoNow();
  notes(); changed();
  $("note-text").focus();
}
$("who").onsubmit = (event) => { event.preventDefault(); setName($("who-name").value.trim()); };
$("who-skip").onclick = () => setName("");
$("who").onkeydown = (event) => { if (event.key === "Escape") { event.stopPropagation(); setName(me ?? ""); } };
$("who-now").onclick = () => { whoNow(true); $("who-name").focus(); };
whoNow();

function pins() {
  const seen = new Map();
  for (const pin of stage.querySelectorAll(".pin")) pin.remove();
  mine().forEach((note, i) => {
    const at = whereOf(note);
    if (!note.block || at.board !== ui.board || !ui.places.has(at.id) || (!isOpen(note) && ui.show === "open")) return;
    const says = [`Note ${i + 1}${isOpen(note) ? "" : ", resolved"}`, kindsOf(note).map(([name]) => name).join(", "), note.text].filter(Boolean).join(": ");
    const pin = make("button", {type: "button", className: `pin ui${isOpen(note) ? "" : " done"}`, textContent: isOpen(note) ? i + 1 : "✓", title: says, ariaLabel: says, onclick: () => { showNotes(true); ui.unfolded.add(note.id); if (ui.show !== "all" && (ui.show === "open") !== isOpen(note)) ui.show = "all"; notes(); visit(note); }});
    Object.assign(pin.dataset, {block: at.id, id: note.id, nth: seen.get(at.id) ?? 0, kind: kindsOf(note)[0]?.[0].toLowerCase() ?? ""});
    seen.set(at.id, +pin.dataset.nth + 1);
    $("marks").append(pin);
  });
}
function lights(hover = null) {
  for (const note of mine()) {
    const at = whereOf(note), on = note.id === hover || (Boolean(ui.sel) && at.board === ui.board && at.id === ui.sel);
    $("note-list").querySelector(`[data-id="${CSS.escape(note.id)}"]`)?.classList.toggle("on", on);
    stage.querySelector(`.pin[data-id="${CSS.escape(note.id)}"]`)?.classList.toggle("on", on);
  }
  place();
}
function target() { $("note-target").textContent = ui.sel ? `Note on “${labelOf(ui.sel)}”` : "Note on the whole diagram"; }
async function visit(note) {
  const {board} = whereOf(note);
  if (board !== ui.board) await goBoard(board);
  select(note.block ? whereOf(note).id : null); // the arrows of its board are known only now
  lights(note.id);
  $("note-list").querySelector(`[data-id="${CSS.escape(note.id)}"]`)?.scrollIntoView({block: "nearest"});
}
/** Opens a field in the card of a note: to change the note or one of its replies in place, or to add a reply. The list keeps the field while it is drawn anew. */
function openField(note, {reply = null, fresh = false} = {}) {
  if (ui.field && !shutField()) return; // the field that is open asks first
  const was = fresh ? {text: ""} : reply ?? note, chosen = new Set(note.intents), withKinds = !fresh && !reply;
  const area = make("textarea", {value: was.text, rows: 2, ariaLabel: fresh ? "Your reply" : reply ? "Change the reply" : "Change the note", placeholder: fresh ? "Write a reply" : ""});
  const kinds = withKinds ? make("div", {className: "intents", role: "group", ariaLabel: "What kind of note"}) : null;
  const edited = () => area.value.trim() !== was.text.trim() || (withKinds && namesOf(chosen).join() !== namesOf(new Set(note.intents)).join());
  const close = () => { ui.field = null; notes(); $("note-list").querySelector(`[data-id="${CSS.escape(note.id)}"] [data-do=${fresh ? "reply" : "change"}]`)?.focus({preventScroll: true}); };
  const keep = () => {
    const text = area.value.trim();
    if (!text && !(withKinds && chosen.size)) return area.focus();
    if (fresh) (note.replies ??= []).push(signed({id: newId(), text, at: now_()}));
    else if (edited()) { Object.assign(was, {text, at: now_()}); if (withKinds) note.intents = namesOf(chosen); }
    close();
    changed();
  };
  const row = make("div", {className: "row"}, make("span", {className: "dim", textContent: "⌘↵ saves"}), make("button", {type: "button", textContent: "Cancel", onclick: () => shutField()}), make("button", {type: "button", className: "primary", textContent: fresh ? "Reply" : "Save", onclick: keep}));
  const el = make("div", {className: "field edit-note"}, area, kinds ?? "", row);
  if (kinds) kindRow(kinds, chosen);
  el.onkeydown = (event) => {
    if (event.key === "Escape" && !event.isComposing) { event.preventDefault(); event.stopPropagation(); return shutField(); }
    noteKeys(event, keep, kinds);
  };
  ui.field = {note, reply, fresh, el, close, edited, question: () => ask(row, "Discard your changes?", {yes: "Discard", run: close, back: () => area.focus()})};
  ui.unfolded.add(note.id);
  notes();
  area.focus();
  area.setSelectionRange(area.value.length, area.value.length);
}
/** Closes the open field when nothing changed in it, and says whether it did; a changed text makes the field ask first. */
function shutField() {
  if (ui.field.edited() && ui.field.el.isConnected) { ui.field.question(); return false; }
  if (ui.field.edited()) { say(`You are still writing in a note on “${ui.field.note.diagram}”. Save or cancel it first.`, true); return false; }
  ui.field.close();
  return true;
}
function resolve(note, on) {
  if (ui.field?.note === note && !shutField()) return; // a draft in this note is answered first
  if (on) note.resolved = now_(); else delete note.resolved;
  ui.unfolded.delete(note.id);
  notes(); changed();
  const card = $("note-list").querySelector(`[data-id="${CSS.escape(note.id)}"]`);
  if (card) card.querySelector("[data-do=resolve]")?.focus({preventScroll: true}); else say(on ? "Note resolved" : "Note open again", false, {label: "Undo", run: () => resolve(note, !on)});
}
/** Takes one thing out of a list of notes or replies, with a way back. */
function drop(list, it, what) {
  const at = list.indexOf(it), cards = () => [...$("note-list").querySelectorAll(".note")], nth = cards().findIndex((card) => card.contains(document.activeElement));
  if (ui.field && (ui.field.note === it || ui.field.reply === it)) ui.field = null;
  list.splice(at, 1);
  notes(); changed();
  // the button that was pressed is gone: the focus goes to the note that is there now, or to the field of a new note
  const next = cards().at(Math.min(nth, cards().length - 1))?.querySelector(".no") ?? $("note-text");
  (next.checkVisibility() ? next : $("toggle-notes")).focus({preventScroll: true});
  say(`${what} deleted`, false, {label: "Undo", run: () => { list.splice(at, 0, it); notes(); changed(); }});
}
const byLine = ({by, at}) => make("span", {className: "by"}, by ? make("b", {textContent: by}) : "", make("time", {textContent: clock(at)}));
/** One note with its kinds, its words, its replies and its buttons. A resolved note is one quiet line until the reader opens it. */
function noteCard(note, nth, reading, show) {
  const open = isOpen(note), {field} = ui, act_ = (name, label, run, more = {}) => { const button = make("button", {type: "button", textContent: label, onclick: run, ...more}); button.dataset.do = name; return button; };
  const no = make("button", {type: "button", className: "no", textContent: open ? nth : "✓", title: reading ? "Open its diagram" : "Show on the sheet", ariaLabel: `Note ${nth}${open ? "" : ", resolved"}: ${reading ? "open its diagram" : "show on the sheet"}`, onclick: show});
  const words = [kindsOf(note).map(([name]) => name).join(", "), note.text.replace(/\s+/g, " ")].filter(Boolean).join(" · "), folded = !open && !ui.unfolded.has(note.id);
  const kids = folded
    ? [act_("unfold", "", () => { ui.unfolded.add(note.id); notes(); }, {className: "line", title: "Show the note", ariaExpanded: "false"}), act_("resolve", "Reopen", () => resolve(note, false))]
    : [make("div", {className: "head"}, ...kindsOf(note).map(kindChip), byLine(note)),
      field?.note === note && !field.reply && !field.fresh ? field.el : note.text ? make("p", {textContent: note.text}) : "",
      note.answer ? make("p", {className: "answer", textContent: `Agent: ${note.answer}`}) : "",
      note.replies?.length ? make("ul", {className: "replies", ariaLabel: "Replies"}, ...note.replies.map((reply) => make("li", {}, byLine(reply), field?.reply === reply ? field.el : make("p", {textContent: reply.text}),
        make("span", {className: "tools"}, act_("change-reply", "Change", () => openField(note, {reply}), {ariaLabel: "Change the reply"}), act_("delete-reply", "Delete", () => drop(note.replies, reply, "Reply"), {ariaLabel: "Delete the reply"}))))) : "",
      field?.note === note && field.fresh ? field.el : "",
      make("div", {className: "tools"}, act_("reply", "Reply", () => openField(note, {fresh: true})), act_("resolve", open ? "Resolve" : "Reopen", () => resolve(note, open)), act_("change", "Change", () => openField(note)), act_("delete", "Delete", () => drop(doc.comments, note, "Note")),
        open ? "" : act_("fold", "Fold", () => { ui.unfolded.delete(note.id); notes(); }))];
  if (folded) kids[0].append(make("span", {textContent: words}));
  const card = make("li", {className: `note${open ? "" : " done"}${folded ? " folded" : ""}${reading || whereOf(note).board === ui.board ? "" : " away"}`, onmouseenter: () => reading || lights(note.id), onmouseleave: () => reading || lights()}, no, make("div", {}, ...kids));
  Object.assign(card.dataset, {id: note.id, kind: kindsOf(note)[0]?.[0].toLowerCase() ?? ""});
  return card;
}
/** The notes of this diagram; in Read, the notes of the whole page under the names of their diagrams. The notes on one block stand together under its name. */
function notes() {
  const reading = app.dataset.mode === "read", order = new Map(doc.diagrams.map((it, n) => [it.key, n]));
  const all = reading ? [...doc.comments].sort((a, b) => (order.get(a.diagram) ?? Infinity) - (order.get(b.diagram) ?? Infinity)) : mine(), open = all.filter(isOpen).length;
  if (all.length === open || !open) ui.show = "all"; // one kind of notes needs no filter
  const list = all.filter((note) => ui.show === "all" || (ui.show === "open") === isOpen(note));
  $("notes-info").textContent = all.length ? `${all.length} on ${reading ? "the page" : "this diagram"}` : "";
  $("note-filter").hidden = all.length === open || !open;
  segment($("note-filter"), [["all", `All ${all.length}`, "Every note"], ["open", `Open ${open}`, "Notes that wait for an answer"], ["done", `Resolved ${all.length - open}`, "Notes that are settled"]], (name) => { ui.show = name; notes(); $("note-filter").querySelector(`[value=${name}]`).focus(); });
  press($("note-filter"), ui.show);
  const groups = new Map();
  for (const note of list) { const key = JSON.stringify([note.diagram, note.block]); groups.set(key, [...groups.get(key) ?? [], note]); }
  let last = null;
  $("note-list").replaceChildren(...[...groups.values()].flatMap((some) => {
    const [first] = some, name = (first.label || "The whole diagram").replaceAll("\n", " ");
    const cards = some.map((note) => noteCard(note, doc.comments.filter((it) => it.diagram === note.diagram).indexOf(note) + 1, reading, async () => {
      if (reading && !order.has(note.diagram)) return say("The diagram of this note is no longer on the page.", true);
      if (reading) await go(order.get(note.diagram));
      return visit(note);
    }));
    const head = reading && first.diagram !== last ? make("li", {className: "page cap", textContent: first.diagram || "Diagram without a heading"}) : "";
    last = first.diagram;
    return [head, make("li", {className: "thread"}, make("strong", {textContent: name}), make("ol", {ariaLabel: `Notes on ${name}`}, ...cards))].filter(Boolean);
  }));
  if (!reading) { pins(); target(); lights(); }
}
function compose() {
  showNotes(true);
  $("note-text").focus();
}
$("composer").onsubmit = (event) => {
  event.preventDefault();
  const text = $("note-text").value.trim(), intents = namesOf(ui.intents);
  if (!text && !intents.length) return $("note-text").focus();
  doc.comments.push(signed({id: newId(), diagram: cur().key, block: ui.sel ? noteId(ui.sel) : "", label: ui.sel ? labelOf(ui.sel) : "", text, intents, at: now_()}));
  ui.intents.clear();
  kindRow($("intents"), ui.intents);
  $("note-text").value = "";
  if (ui.show === "done") ui.show = "all";
  notes();
  changed();
  if (me === null) whoNow(true);
};
$("note-text").onkeydown = (event) => noteKeys(event, () => $("composer").requestSubmit(), $("intents"));
$("note-list").addEventListener("scroll", place);

// ---------- what the reader takes away ----------
async function copy(text, what) {
  try { await navigator.clipboard.writeText(text); say(/[.]$/.test(what) ? what : `${what} copied`); } catch { say("The browser did not allow the copy.", true); }
}
// the review tells the agent about the diagrams and the notes; a reader who changed the text between them sends the whole page too
// a resolved note asks for nothing: the review says how many there are and leaves them out
function reviewNow() {
  const left = doc.comments.filter((note) => !isOpen(note)).length, keys = lib.keysOf(doc.built.prose), from = ({by}) => (by ? `${by}: ` : "");
  const words = (note) => [from(note) + [kindsOf(note).length ? `[${kindsOf(note).map(([name]) => name).join(", ")}]` : "", note.text].filter(Boolean).join(" "), ...(note.replies ?? []).map((reply) => `Reply${reply.by ? ` from ${reply.by}` : ""}: ${reply.text}`)].join("\n\n");
  return lib.reviewText({title: doc.title, name: doc.name, diagrams: doc.diagrams, comments: doc.comments.filter(isOpen).map((note) => ({...note, text: words(note)}))})
    + (doc.gone.length ? `\nThe reader deleted ${many(doc.gone.length, "diagram")}: ${doc.gone.map(({n}) => `"${keys[n]}"`).join(", ")}.\n` : "")
    + (left ? `\n${many(left, "resolved note is", "resolved notes are")} not in this review.\n` : "")
    + (textEdited() ? `\n\n## The text of the page changed\n\nThe whole page as Markdown, with the reader's text and diagrams:\n\n${markdownNow()}` : "");
}
const review = () => { const left = doc.comments.filter((note) => !isOpen(note)).length; return copy(reviewNow(), left ? `Review copied, without ${many(left, "resolved note")}.` : "Review for the agent"); };
/** The page as a concept file. */
const markdownNow = () => lib.conceptText(doc);
const svgNow = () => drawIn(cur().good ?? cur().source, lib.optionsFor(cur().good ?? cur().source, ui.board));
/** For the skill's `look` command: a PNG of every board, {pictures: [{n, key, board, png}], errors}. */
async function pictures() {
  const list = [], errors = [];
  for (const [n, {key, source}] of doc.diagrams.entries()) try {
    for (const board of lib.boardsOf((await d2.compile(source, lib.optionsFor(source))).diagram)) {
      const picture = new DOMParser().parseFromString(await pictureOf(source, board, `p${n}`), "image/svg+xml").documentElement, {width, height} = picture.viewBox.baseVal, scale = Math.min(2, 8000 / Math.max(width, height));
      const canvas = make("canvas", {width: width * scale, height: height * scale}), image = new Image();
      picture.setAttribute("width", canvas.width);
      picture.setAttribute("height", canvas.height);
      image.src = asImage(new XMLSerializer().serializeToString(picture));
      await image.decode();
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      list.push({n, key, board, png: canvas.toDataURL("image/png").split(",")[1]});
    }
  } catch (error) { errors.push(...lib.problemsOf(error).map(({from, message}) => `${key || `diagram ${n + 1}`}: ${from ? `line ${from[0] + 1}: ` : ""}${message}`)); }
  return {pictures: list, errors};
}
/** What `head` says about the page to a browser, a search engine, and a link preview, from the text as it is now. */
function describe(head) {
  const summary = lib.summaryOf(doc, markdown);
  head.querySelector("title").textContent = doc.title;
  for (const meta of head.querySelectorAll("meta[property=\"og:title\"]")) meta.content = doc.title;
  for (const meta of head.querySelectorAll("meta[name=description], meta[property=\"og:description\"]")) meta.content = summary;
  return head;
}
/** The page to read: its text and its pictures in one small file, with no engine and no editor. */
async function pageNow() {
  await Promise.all(doc.diagrams.map(shoot));
  read();
  const main = $("read").cloneNode(true), palette = doc.diagrams.length ? await paletteFor(doc.diagrams[0]).catch(() => "") : "";
  main.hidden = false;
  main.className = "still";
  // the page to read has no tabs: every other board stands below its diagram, under its name
  await Promise.all([...main.querySelectorAll(":scope > figure")].map(async (figure, n) => {
    const it = doc.diagrams[n], text = it.good ?? it.source, compiled = await d2.compile(text, lib.optionsFor(text)).catch(() => null); // a text that never drew has no picture here either
    if (it.front) figure.querySelector("img").remove(); // its picture is that of a later board, which stands below
    if (compiled) figure.after(...(await Promise.all(lib.boardsOf(compiled.diagram).filter(Boolean).map(async (board) => {
      const [kind, name] = lib.titleOf(board), svg = await pictureOf(text, board, "t");
      return bareSvg(svg) ? "" : make("figure", {}, make("div", {className: "frame"}, pictureIn(svg, `${it.key}, ${name}`)), make("figcaption", {}, make("span", {className: "cap", textContent: kind}), make("span", {textContent: name})));
    }))).filter(Boolean));
  }));
  for (const frame of main.querySelectorAll(".frame")) if (!frame.querySelector("img")) frame.closest("figure").remove(); // a diagram with nothing on it
  for (const frame of main.querySelectorAll(".frame")) frame.replaceWith(make("div", {className: "frame"}, frame.querySelector("img")));
  for (const extra of main.querySelectorAll(".edit, .blank, .copy")) extra.remove();
  // it holds none of the libraries, but each picture carries a part of a font of the engine, and its icons
  const held = main.querySelector(".frame") ? `Fonts in the pictures: Source Sans Pro, Source Code Pro, Fuzzy Bubbles (SIL Open Font License 1.1)${Object.values(doc.icons).some((copy) => main.innerHTML.includes(encodeURIComponent(copy))) ? ". Icons: icons.d2lang.com" : ""}` : "";
  main.querySelector(".made button").replaceWith(held && make("span", {textContent: held}));
  return `<!DOCTYPE html>\n<html lang="${escape(doc.lang)}" data-back="${root.dataset.back}" style="${escape(palette)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">`
    + [...describe(pristine.querySelector("head").cloneNode(true)).querySelectorAll("title, meta[name=description], meta[property], meta[name=generator]")].map((it) => it.outerHTML).join("")
    + `<meta http-equiv="Content-Security-Policy" content="${PICTURES}"><style>${$("css").textContent}\nhtml, body { height: auto; } body { overflow: auto; }</style></head><body>${main.outerHTML}</body></html>\n`;
}
const PICTURES = "img-src data: blob:"; // as in studio.html: a picture never comes from the network
/** This studio with the reader's changes, as one file that holds the engine. */
async function studioNow() {
  const page = pristine.cloneNode(true);
  // what the host of an artifact added to the page stays behind
  for (const extra of page.querySelectorAll("script:not(#data, #main, [type='text/plain']), style:not(#css), link:not([rel=icon]), meta[http-equiv]:not([content='img-src data: blob:']), base")) extra.remove();
  describe(page.querySelector("head"));
  page.querySelector("#data").textContent = JSON.stringify(dataNow()).replaceAll("<", "\\u003c");
  // the artifact has its parts as files beside it; the offline page holds them as text
  for (const [id, file] of Object.entries(PARTS)) if (!page.querySelector(`#${id}`)) {
    const answer = await fetch(new URL(file, document.baseURI));
    if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
    page.querySelector("body").append(make("script", {type: "text/plain", id, textContent: await answer.text()}), "\n");
  }
  return `<!DOCTYPE html>\n${page.outerHTML}\n`;
}
// a Claude artifact saves a file through the platform, which asks the reader; any other page saves it itself
let downloads = null;
if (globalThis.claude?.use) {
  root.dataset.save = "off";
  globalThis.claude.use("downloads").then((it) => { downloads = it; if (it) root.dataset.save = "on"; }, () => {});
}
async function save(filename, text) {
  const data = new Blob([text], {type: filename.endsWith(".html") ? "text/html" : "text/plain"});
  try {
    if (downloads) { await downloads.save({filename, data}); say(`${filename} saved`); return true; }
    const link = make("a", {href: URL.createObjectURL(data), download: filename});
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    return true;
  } catch (error) { if (error.code !== "declined") say(`Not saved: ${error.message ?? error}`, true); return false; }
}
const OUT = {
  "md-copy": ["Copy the page as Markdown", () => copy(markdownNow(), "Markdown")],
  md: ["Download the page as Markdown", () => save(`${doc.name}.md`, markdownNow())],
  page: ["Download the offline page, to read", async () => save(`${doc.name}.html`, await pageNow())],
  studio: ["Save the page to a file, to go on editing", saveFile],
  d2: ["Copy this diagram as D2", () => copy(cur().source, "D2")],
  "d2-file": ["Download this diagram as D2", () => save(`${doc.name}-${ui.n + 1}.d2`, cur().source)],
  svg: ["Copy this diagram as SVG", async () => copy(await svgNow(), "SVG")],
  "svg-file": ["Download this diagram as SVG", async () => save(`${doc.name}-${ui.n + 1}.svg`, await svgNow())],
};
const take = (name) => Promise.resolve(OUT[name][1]()).catch((error) => say(`Not exported: ${error.message ?? error}`, true));
$("export").onclick = (event) => { const name = event.target.closest("[data-out]")?.dataset.out; if (name) { $("export").hidePopover(); take(name); } };
// a menu: the focus goes to its first action, the arrows move through the rows and their actions, Tab leaves
rove($("export"), () => [...$("export").querySelectorAll(".out")].filter((row) => row.checkVisibility()));
$("export").addEventListener("keydown", (event) => { if (event.key === "Tab") $("export").hidePopover(); });
$("export").addEventListener("toggle", (event) => {
  if (event.newState !== "open") return;
  const size = (text) => { const kb = new Blob([text]).size / 1024; return kb < 1 ? "under 1 KB" : kb < 1000 ? `${Math.round(kb)} KB` : `${(kb / 1024).toFixed(1)} MB`; }, it = cur();
  $("export-md").textContent = size(markdownNow());
  $("export-diagram").hidden = !it;
  $("export-name").textContent = it?.key ?? "";
  $("export-svg").textContent = it?.svg ? size(it.svg) : "";
  $("export-d2").textContent = it ? size(it.source) : "";
  $("export-where").textContent = file.handle ? `It saves itself to ${file.handle.name}.` : picks() ? "Pick the file once: the page saves itself there." : "";
  const stops = [...$("export").querySelectorAll("button")].filter((button) => button.checkVisibility());
  stops.forEach((button, n) => { button.tabIndex = n ? -1 : 0; });
  stops[0]?.focus();
});
$("keep").addEventListener("toggle", (event) => { if (event.newState === "open") $("keep-save").focus(); });

// ---------- every action by name ----------
function commands() {
  const list = [], add = (group, name, run, hint = "") => list.push({group, name, run, hint}), reading = app.dataset.mode === "read";
  const some = doc.diagrams.length > 0; // a page with no diagram has the text to read and the forms: the rest needs a diagram
  add("Draw", "New diagram: blank, or from a form", gallery, "I");
  add("Draw", "Blank diagram", () => addDiagram(BLANK));
  if (some) {
    add("Draw", "Add a block", () => newBlock(), "B");
    add("Draw", "Note on the selection", compose, "C");
    add("Draw", "Undo", undo, "⌘Z");
    add("Draw", "Redo", redo, "⇧⌘Z");
    add("Draw", "Format the D2 text", format);
    add("View", "Fit the diagram", () => fit(), "F");
  }
  add("View", reading ? "Open the studio" : "Read the page", () => (reading ? $("mode-studio").click() : mode("read")));
  add("View", reading ? "Show or hide the outline" : "Show or hide the D2 text", () => showCode(!frame.code), "⌘\\");
  add("View", "Show or hide the notes", () => showNotes(!frame.notes), "⌘.");
  add("View", frame.dock === "bottom" ? "Put the D2 text beside the sheet" : "Put the D2 text under the sheet", () => lay({dock: frame.dock === "bottom" ? "side" : "bottom", code: true}));
  add("View", "Show or hide the map", () => lay({map: !frame.map}), "M");
  add("View", `Lines from the text to the sheet: turn ${frame.textLines ? "off" : "on"}`, () => lay({textLines: !frame.textLines}));
  add("View", `Lines from the notes to the sheet: turn ${frame.noteLines ? "off" : "on"}`, () => lay({noteLines: !frame.noteLines}));
  add("View", `Vim keys: turn ${frame.vim ? "off" : "on"}`, () => setVim(!frame.vim));
  add("View", "Gestures and keys", () => $("help").showModal(), "?");
  add("View", "Licenses", () => $("licenses").showModal());
  doc.diagrams.forEach((it, n) => add("Go to", it.key || `Diagram ${n + 1}`, () => go(n)));
  for (const board of ui.boards) if (board) add("Board", board, () => goBoard(board));
  if (some && !reading && framesNow().length) add("Board", "Play the boards one after another", playBoards);
  if (ui.last) add("Draw", `Bring back “${ui.last.it.key || "Diagram"}”`, bringLast);
  if (some && !reading) { // the settings of the open diagram
    const {sketch} = lookNow(), open = cur();
    add("This diagram", "Rename diagram", () => nameDiagram(open));
    add("This diagram", "Delete diagram", () => deleteDiagram(open));
    add("This diagram", `Sketch: turn ${sketch ? "off" : "on"}`, () => setView({sketch: !sketch}));
    if (doc.diagrams.length > 1) add("This diagram", "Apply its theme, layout, sketch, and colors to all diagrams", applyAll);
    for (const [group, names] of Object.entries(lib.THEMES)) for (const [id, name] of Object.entries(names)) add(`${group} theme`, name, () => wear(+id));
    for (const own of ownThemes()) add("Your theme", own.name, () => useTheme(own));
    add("Your theme", "New theme", () => editTheme());
    for (const [value, name] of LAYOUTS) add("Layout", name, () => setView({"layout-engine": value}));
    for (const [value, , name] of DIRECTIONS) add("Direction", name, () => turn(value));
  }
  for (const [value, name] of BACKS) add("Background", name, () => setBack(value, true));
  for (const form of doc.forms) add("Form", `${nice(form.name)}: ${form.says}`, () => addDiagram(form));
  for (const [name, [label]] of Object.entries(OUT)) if (root.dataset.save !== "off" || label.startsWith("Copy")) add("Export", label, () => take(name));
  if (reviewed()) add("Export", "Copy the review for the agent", review);
  if (some && !reading) for (const [id, {label}] of ui.places) if (!isArrow(id)) add("Block", label.replaceAll("\n", " "), () => select(id));
  return list;
}
function listCommands() {
  const words = $("palette-input").value.toLowerCase().split(/\s+/).filter(Boolean);
  const found = commands().filter((it) => words.every((word) => `${it.group} ${it.name}`.toLowerCase().includes(word)));
  ui.found = found;
  $("palette-list").replaceChildren(...found.map((it, n) => make("li", {id: `cmd-${n}`, role: "option", ariaSelected: String(n === 0), onclick: () => run(n)},
    make("span", {textContent: it.name}), make("span", {className: "cap", textContent: it.group}), it.hint ? make("kbd", {textContent: it.hint}) : "")));
  $("palette-input").setAttribute("aria-activedescendant", found.length ? "cmd-0" : "");
}
function run(n) {
  const it = ui.found[n];
  $("palette").close();
  if (held()) return; // the card with the reader's words asks first; the text of the page is kept by itself
  it?.run();
}
function palette() {
  if ($("palette").open) return $("palette").close();
  $("palette-input").value = "";
  listCommands();
  $("palette").showModal();
}
$("palette-input").oninput = listCommands;
$("palette-input").onkeydown = (event) => {
  const rows = [...$("palette-list").children], at = rows.findIndex((row) => row.ariaSelected === "true"), step = {ArrowDown: 1, ArrowUp: -1}[event.key];
  if (event.key === "Enter") { event.preventDefault(); return run(at); }
  if (!step || !rows.length) return;
  event.preventDefault();
  const next = (at + step + rows.length) % rows.length;
  rows.forEach((row, n) => { row.ariaSelected = String(n === next); });
  $("palette-input").setAttribute("aria-activedescendant", rows[next].id);
  rows[next].scrollIntoView({block: "nearest"});
};

// ---------- the frame ----------
/** Sets the frame and keeps it: which panels show, where the D2 text stands and how large it is, the lines, the map. */
function lay(part = {}) {
  Object.assign(frame, part);
  const reading = app.dataset.mode === "read", flag = (on) => (on ? "on" : "off");
  Object.assign(app.dataset, {code: flag(frame.code), notes: flag(frame.notes), dock: frame.dock});
  app.style.setProperty("--code-w", frame.w ? `${frame.w}px` : "");
  app.style.setProperty("--code-h", frame.h ? `${frame.h}px` : "");
  for (const [id, on] of [["toggle-code", frame.code], ["toggle-notes", frame.notes], ["turn", frame.dock === "bottom"], ["text-lines", frame.textLines], ["note-lines", frame.noteLines], ["toggle-map", frame.map]]) $(id).ariaPressed = String(Boolean(on));
  for (const button of document.querySelectorAll(".vim")) button.ariaPressed = String(frame.vim);
  $("vim-mode").textContent = cur()?.vim ?? "";
  $("glow-on").checked = frame.glow;
  if (!frame.glow) $("glow").classList.remove("on");
  // the same two buttons in both views: the left one is the D2 text of a diagram or the outline of the page, the right one the notes
  $("toggle-code").title = reading ? "Outline of the page (⌘\\)" : "D2 text (⌘\\)";
  $("toggle-code").ariaLabel = reading ? "Show or hide the outline" : "Show or hide the D2 text";
  $("toggle-notes").title = reading ? "Every note of the page (⌘.)" : "Notes on this diagram (⌘.)";
  if (!small.matches) try { localStorage.setItem("d2-studio:frame", JSON.stringify(frame)); } catch { /* kept for this visit only */ }
  if (!doc.diagrams.length) return;
  if (frame.code && !reading) editorOf(cur());
  requestAnimationFrame(() => { if (cur()) bands(); mapNow(); }); // the last diagram can go away before this frame
}
function showCode(on) { lay({code: on, ...(on && small.matches && {notes: false})}); }
function showNotes(on) { lay({notes: on, ...(on && small.matches && {code: false})}); }
// the edge of the D2 text: a drag sets its size, a double-click gives the usual size back, the arrow keys move it
const sizeOf = (x, y) => { const box = $("code").getBoundingClientRect(); return frame.dock === "bottom" ? {h: Math.round(clamp(box.bottom - y, 120, innerHeight - 220))} : {w: Math.round(clamp(x - box.left, 240, innerWidth - 480))}; };
$("grip").onpointerdown = (event) => {
  event.preventDefault();
  const drag = (now) => { const size = sizeOf(now.clientX, now.clientY); Object.assign(frame, size); app.style.setProperty(size.h ? "--code-h" : "--code-w", `${size.h ?? size.w}px`); };
  const stop = () => { removeEventListener("pointermove", drag); removeEventListener("pointerup", stop); removeEventListener("pointercancel", stop); app.classList.remove("sizing"); lay(); };
  app.classList.add("sizing");
  addEventListener("pointermove", drag);
  addEventListener("pointerup", stop);
  addEventListener("pointercancel", stop);
};
$("grip").ondblclick = () => lay({w: 0, h: 0});
$("grip").onkeydown = (event) => {
  const step = {ArrowLeft: -24, ArrowRight: 24, ArrowUp: 24, ArrowDown: -24}[event.key], box = $("code").getBoundingClientRect();
  if (!step) return;
  event.preventDefault();
  lay(frame.dock === "bottom" ? sizeOf(0, box.bottom - box.height - step) : sizeOf(box.right + step, 0));
};
$("toggle-code").onclick = $("hide-code").onclick = () => showCode(!frame.code);
$("toggle-notes").onclick = $("hide-notes").onclick = () => showNotes(!frame.notes);
$("turn").onclick = () => lay({dock: frame.dock === "bottom" ? "side" : "bottom"});
$("text-lines").onclick = () => lay({textLines: !frame.textLines});
$("note-lines").onclick = () => lay({noteLines: !frame.noteLines});
$("toggle-map").onclick = () => lay({map: !frame.map});
/** One view fades into the other, where the browser can do that. */
const swap = (run) => (document.startViewTransition && ui.motion ? document.startViewTransition(run) : run());
$("mode-read").onclick = () => swap(() => mode("read"));
$("mode-studio").onclick = () => (doc.diagrams.length ? swap(() => mode("studio")) : gallery());
$("open-palette").onclick = () => palette();
$("open-help").onclick = () => $("help").showModal();
$("help-close").onclick = () => $("help").close();
$("licenses-close").onclick = () => $("licenses").close();
$("license-rows").onclick = (event) => {
  const button = event.target.closest("button"), row = button && $(button.getAttribute("aria-controls"));
  if (row) { row.hidden = !row.hidden; button.ariaExpanded = String(!row.hidden); }
};
$("gallery-close").onclick = () => $("gallery").close();
// a page with no diagram has no sheet to draw on: it is the text to read, or the forms to pick from
$("gallery").addEventListener("close", () => { if (!doc.diagrams.length) mode("read"); });
$("review").onclick = review;
$("format").onclick = format;
$("vim").title = VIM_SAYS;
$("vim").onclick = () => setVim(!frame.vim);
$("vim").onmousedown = (event) => event.preventDefault(); // the cursor stays in the text
$("fit").onclick = () => fit();
$("zoom-in").onclick = () => zoomAt(1.25, undefined, undefined, true);
$("zoom-out").onclick = () => zoomAt(.8, undefined, undefined, true);
$("add-block").onclick = () => newBlock();

$("add-note").onclick = compose;
$("empty-add").onclick = () => newBlock();
$("undo").onclick = undo;
$("redo").onclick = redo;
$("banner").onclick = () => { const first = cur().problems?.[0]; showCode(true); if (first?.from) editorOf(cur()).select(first.from, first.to); };
$("sketch").onchange = (event) => setView({sketch: event.target.checked});
const LAYOUTS = [["tala", "TALA"], ["elk", "ELK"], ["dagre", "dagre"]], DIRECTIONS = [["down", "↓", "Down"], ["right", "→", "Right"], ["up", "↑", "Up"], ["left", "←", "Left"]];
const turn = (way) => (ui.board ? put(`${ui.board}.direction`, way) : setView({direction: way}));
segment($("layout"), LAYOUTS, (layout) => setView({"layout-engine": layout}));
segment($("direction"), DIRECTIONS, turn);
$("apply-all").onclick = () => applyAll();
segment($("back"), BACKS, (name) => setBack(name, true));
/** A list that opens from a button stands at the button, whole inside the window: under it, or over it when the button is low. */
function anchor(list, button) {
  list.addEventListener("beforetoggle", (event) => {
    if (event.newState !== "open") return;
    const r = button.getBoundingClientRect(), low = r.top > innerHeight / 2, right = r.left + r.width / 2 > innerWidth / 2, w = Math.min(parseFloat(getComputedStyle(list).width), innerWidth - 16); // a closed list has no box, only the width from its style
    list.style.cssText = `${low ? `bottom:${innerHeight - r.top + 8}px` : `top:${r.bottom + 8}px`};left:${clamp(right ? r.right - w : r.left, 8, innerWidth - w - 8)}px;max-height:${(low ? r.top : innerHeight - r.bottom) - 16}px`;
  });
}
anchor($("style"), $("open-style"));
anchor($("export"), $("open-export"));
anchor($("history"), $("open-history"));
anchor($("keep"), $("state"));
$("style").addEventListener("toggle", (event) => { if (event.newState === "open") themes(); });
// the pattern of the sheet is brighter near the mouse, for a reader who turns that on in Style
$("glow-on").onchange = (event) => lay({glow: event.target.checked});
stage.addEventListener("pointermove", (event) => {
  if (event.pointerType !== "mouse" || !frame.glow) return;
  const r = stage.getBoundingClientRect();
  $("glow").style.setProperty("--mx", `${event.clientX - r.left}px`);
  $("glow").style.setProperty("--my", `${event.clientY - r.top}px`);
  $("glow").classList.add("on");
}, {passive: true});
stage.addEventListener("pointerleave", () => $("glow").classList.remove("on"));
for (const box of document.querySelectorAll("dialog:not(#theme-editor)")) box.onclick = (event) => { if (event.target === box) box.close(); }; // a click beside the dialog closes it

addEventListener("keydown", (event) => {
  const typing = event.target.closest?.("input, textarea, select"), mod = modOf(event), key = event.key.toLowerCase(), card = cardOpen();
  if (mod && key === "k") { event.preventDefault(); return palette(); }
  if (document.querySelector("dialog[open]")) return;
  if (mod && key === "\\") { event.preventDefault(); return showCode(!frame.code); }
  if (mod && key === ".") { event.preventDefault(); return showNotes(!frame.notes); }
  if (card) { if (key === "escape" && escapes() && !document.querySelector(":popover-open")) card.leave(); return; } // the focus is beside an open card: the keys of the sheet wait
  if (key === "escape") {
    if (ui.play) stopPlay(); else if (ui.linking) ui.linking = null; else if (ui.menu) { ui.menu = null; quick(); place(); } else if (ui.sel && !typing) select(null);
    return;
  }
  if (typing || event.altKey || (event.ctrlKey && !mod) || app.dataset.mode === "read") return;
  if (mod && key === "z") { event.preventDefault(); return event.shiftKey ? redo() : undo(); }
  if (mod || document.querySelector(":popover-open")) return;
  // a key on a button is for the button; a key that deletes acts only from the sheet
  if ((key === "enter" || key === " ") && event.target.closest("button")) return;
  if ((key === "delete" || key === "backspace") && event.target !== document.body && !stage.contains(event.target)) return;
  const focused = idAt(document.activeElement), act_ = {
    delete: () => ui.sel && remove(ui.sel), backspace: () => ui.sel && remove(ui.sel),
    enter: () => (ui.linking && focused ? tap(groupOf(focused)) : focused && focused !== ui.sel ? select(focused) : ui.sel && rename(ui.sel)), f2: () => ui.sel && rename(ui.sel),
    b: () => newBlock(), i: gallery, c: compose, m: () => lay({map: !frame.map}), f: () => fit(), 0: () => fit(), "+": () => zoomAt(1.25, undefined, undefined, true), "=": () => zoomAt(1.25, undefined, undefined, true), "-": () => zoomAt(.8, undefined, undefined, true),
    "?": () => $("help").showModal(), "[": () => go((ui.n - 1 + doc.diagrams.length) % doc.diagrams.length), "]": () => go((ui.n + 1) % doc.diagrams.length),
  }[key];
  if (!act_) return;
  event.preventDefault();
  act_();
});

// ---------- start ----------
let back = null;
try { back = localStorage.getItem("d2-studio:sheet"); } catch { /* storage blocked: a plain sheet */ }
setBack(BACKS.some(([name]) => name === back) ? back : "none"); // a plain sheet, until the reader picks a pattern
doc.title = titleOf();
$("doc-title").textContent = doc.title;
doc.diagrams.forEach(init);
film();
if (small.matches) Object.assign(frame, {code: false, notes: false});
frame.notes ??= doc.comments.length > 0 && innerWidth > 1180; // the sheet has the room until there is a note to read
lay();
changed();
/** For a check from outside: the state of the studio and its main actions. */
globalThis.d2Studio = Object.freeze({ui, doc, d2, act, put, undo, redo, jump, select, go, goBoard, draw, setView, useTheme, applyAll, notes, markdownNow, reviewNow, pageNow, studioNow, saveTo, pictures});
if (doc.diagrams.length) {
  const drawn = go(0);
  if (doc.open === "read") mode("read"); // before the first picture: the studio does not flash up
  await drawn;
  thumbs();
} else gallery();
if (opened.clean === snap() && older().length) say("This browser keeps your changes of another copy or build of this page. They are not in this page.", false, {label: "Show them", run: () => $("keep").showPopover({source: $("state")})});
