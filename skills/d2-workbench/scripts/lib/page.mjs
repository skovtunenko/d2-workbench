// Concept file -> the studio: one HTML page with the D2 engine, the editors, and the comments inside.
import {existsSync, readdirSync, readFileSync} from "node:fs";
import {boardsOf, findingsIn, iconAddress, isCopy, optionsFor, problemsOf, settingsOf, strayIn, summaryOf, swallowedIn, unsetIn, withSettings} from "../../assets/page-lib.js";
import {Marked} from "../_vendor/marked/marked.esm.js";
import {parseConcept, withoutLook} from "./concept.mjs";
import {iconsFor, noIcon} from "./d2-icons.mjs";
import {spriteOf} from "./icons.mjs";

const at = (file) => new URL(`../../${file}`, import.meta.url), own = (file) => readFileSync(at(file), "utf8");
const escape = (text) => String(text).replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

// the part of a 1440x900 window that a diagram may take
const STAGE = {width: 1070, height: 650}, LABEL_PX = 16, MIN_READABLE_PX = 9;
function tooSmall(svg) {
  const [width, height] = /viewBox="[-\d.]+ [-\d.]+ ([\d.]+) ([\d.]+)"/.exec(svg).slice(1).map(Number);
  const px = LABEL_PX * Math.min(STAGE.width / width, STAGE.height / height, 1);
  return px < MIN_READABLE_PX ? `opens with labels ${px.toFixed(1)}px high: fold it on a grid map with two rows, shorten labels, move a part to its own board, or try another layout engine; a new direction leaves it a strip` : null;
}

/** {errors, warnings} of all diagrams and boards, each with its place in `file`. `concept` is what parseConcept gives, and `icons` are those that a page brings with it. */
export async function checkDiagrams(d2, {diagrams, misplaced = [], head = "", prose = []}, {file, icons = {}}) {
  const lacks = (path) => { const copy = icons[iconAddress(path)], why = isCopy(copy) ? null : noIcon(path); return why && copy ? `the copy of the icon "${path}" in the page is not usable, and ${why}` : why; };
  const errors = misplaced.map(({line, message}) => `${file}:${line}: ${message}`), warnings = [];
  for (const [n, text] of prose.entries()) {
    const start = n ? diagrams[n - 1].line + diagrams[n - 1].source.split("\n").length - 1 : head.split("\n").length;
    warnings.push(...strayIn(text).map(({from: [row], message}) => `${file}:${start + row}: ${message}`));
  }
  for (const {source, line, key} of diagrams) {
    const where = ({from, message}) => `${file}:${line + (from?.[0] ?? 0)}: ${message}${key ? ` (diagram "${key}")` : ""}`;
    for (const it of unsetIn(source)) errors.push(`${where(it)}\n${it.add}`);
    try {
      const result = await d2.compile(source, optionsFor(source));
      for (const board of boardsOf(result.diagram)) {
        const svg = await d2.renderSVG(source, optionsFor(source, board));
        const small = tooSmall(svg);
        if (small) warnings.push(where({message: `${board ? `board ${board} ` : ""}${small}`}));
      }
      const found = await findingsIn(d2, source, result, lacks);
      errors.push(...found.errors.map(where));
      // a message of D2 can name a second place, "at 10:1", by its line in the diagram
      warnings.push(...found.warnings.map((it) => where({...it, message: it.message.replace(/ at (\d+):\d+ /, (_, row) => ` on line ${line + Number(row) - 1} `)})));
    } catch (error) { errors.push(...[...swallowedIn(source), ...problemsOf(error), {message: "the other checks of this diagram did not run: correct the error of D2, then run check again"}].map(where)); }
  }
  return {errors, warnings};
}

/** What the page holds. `built` is what it starts with, so that a later build sees what the reader changed; `server` is the state of the files for a page of the local server; `icons` are the copies of the icons that the diagrams use. */
export function dataFor({head, settings: {lang, open}, title, prose, diagrams}, {name, comments, server, icons = {}}) {
  // the forms of references/forms.md, each with the sentence that it proves and its example
  const says = new Map([...own("references/forms.md").matchAll(/^\| ([^|*]+?) \| [^|]+ \| \[([\w-]+)\]/gm)].map(([, sentence, form]) => [form, sentence]));
  const forms = readdirSync(at("examples/")).filter((it) => it.endsWith(".d2")).sort().map((it) => ({name: it.slice(0, -3), says: says.get(it.slice(0, -3)) ?? "one block has an inside of its own", source: own(`examples/${it}`)}));
  return {name, title, lang, open, prose, diagrams: diagrams.map(({key, source}) => ({key, source, built: source})), icons, comments, forms, built: {head, prose, comments}, ...(server && {server})};
}

/** What the license files of the engine do not say. MPL-2.0 (3.2) and EPL-2.0 (3.1) ask whoever passes on compiled code to say where its source is; and the notices of D2 leave out three fonts that the engine holds. */
const aboutEngine = ({repository, commit}) => `The D2 engine is here in compiled form. Its source code is available under the Mozilla Public License 2.0:
${repository}/tree/${commit}
The source code of elk-go, a part of the engine, is available under the Eclipse Public License 2.0, in the version that go.mod of D2 names:
https://github.com/d2lang/elk-go

The engine holds these fonts too, under the SIL Open Font License 1.1. The notices below have its text, under Noto Color Emoji.
Source Sans Pro: Copyright 2010-2018 Adobe Systems Incorporated (http://www.adobe.com/), with Reserved Font Name "Source".
Source Code Pro: Copyright 2010-2020 Adobe Systems Incorporated (http://www.adobe.com/), with Reserved Font Name "Source".
Fuzzy Bubbles: Copyright 2005 The Fuzzy Bubbles Project Authors (https://github.com/googlefonts/fuzzy-bubbles)`;

const HOME = "https://github.com/skovtunenko/d2-workbench";
/** The rows of the license list: the skill, then each vendored library as its PIN.json names it, then the icons of D2 when `icons` asks for them, each with a hidden row that holds its full text. The page goes to other people, and the licenses go with it. */
function licenseRows(version, icons) {
  const folders = readdirSync(at("scripts/_vendor/"), {withFileTypes: true}).filter((it) => it.isDirectory() && !it.name.startsWith(".")).map((it) => it.name).sort((a, b) => (b === "d2") - (a === "d2") || a.localeCompare(b));
  const libraries = folders.map((folder) => {
    const pin = JSON.parse(own(`scripts/_vendor/${folder}/PIN.json`)), texts = Object.keys(pin.files).filter((file) => /^(LICENSE|THIRD_PARTY_NOTICES)(\.\w+)?$/.test(file)).sort().map((file) => own(`scripts/_vendor/${folder}/${file}`).trim());
    return {id: folder, name: pin.name, version: pin.release ?? pin.version, license: pin.license, where: pin.source.repository, source: `${pin.source.repository}/tree/${pin.source.commit}`, text: [...(folder === "d2" ? [aboutEngine(pin.source)] : []), ...texts].join("\n\n")};
  });
  const pin = icons && existsSync(at("scripts/_icons/PIN.json")) && JSON.parse(own("scripts/_icons/PIN.json")); // a copy of the skill can be without the set
  const pictures = pin ? [{id: "icons", name: "Icons of D2", version: pin.downloaded.slice(0, 10), license: "Notice", where: pin.source, source: pin.source, text: own("scripts/_icons/NOTICE.md").trim()}] : [];
  return [{id: "skill", name: "D2 Workbench", version, license: "MIT", where: HOME, source: HOME, text: own("LICENSE").trim()}, ...libraries, ...pictures].map((it) => `<tr><th scope="row">${escape(it.name)} <a href="${escape(it.source)}">${escape(it.where.replace("https://", "")).replaceAll("/", "/<wbr>")}</a></th><td>${escape(it.version)}</td><td><button type="button" aria-expanded="false" aria-controls="license-${it.id}" aria-label="${escape(`${it.license}, full text for ${it.name}`)}">${escape(it.license)}<svg class="i" aria-hidden="true"><use href="#i-down"/></svg></button></td></tr>
<tr id="license-${it.id}" hidden><td colspan="3"><pre tabindex="0" role="region" aria-label="${escape(`License of ${it.name}`)}">${escape(it.text)}</pre></td></tr>`).join("\n");
}

/** The page of `data`. With `files`, the page for a Claude artifact: its parts are files beside it, and `files` gets them as [name, text]. */
export function pageOf(data, files = null) {
  const vendor = (name, file) => own(`scripts/_vendor/${name}/${file}`);
  // [id of a part in the page, its file beside the page, its text], as PARTS of studio.js names them
  const parts = [["engine", "d2.js", vendor("d2", "index.js")], ["worker", "worker.js", vendor("d2", "worker.js")], ["marked", "marked.js", vendor("marked", "marked.esm.js")], ["lib", "lib.js", own("assets/page-lib.js")],
    ["d2-pane", "d2-pane.js", own("assets/d2-pane.mjs")], ["md-pane", "md-pane.js", own("assets/md-pane.mjs")], ["overtype", "overtype.js", vendor("overtype", "overtype.min.js")],
    ["vim-core", "vim.js", vendor("codemirror-vim-core", "vim.js")], ["vim-adapter", "vim-adapter.js", own("assets/vim-adapter.mjs")], ["hljs", "highlight.js", vendor("highlightjs", "es/core.min.js")],
    ...readdirSync(at("scripts/_vendor/highlightjs/es/languages/")).sort().map((file) => [file.split(".")[0], file]).map(([name, file]) => [`hljs-${name}`, `highlight-${name}.js`, own(`scripts/_vendor/highlightjs/es/languages/${file}`)])];
  const app = own("assets/studio.js");
  // a part is the text of a script element: the text must not end the element, and "<!--" followed by "<script" would hide the end of it
  for (const [key, , text] of [...parts, ["app", "", app]]) if (/<\/script|<!--[\s\S]*<script/i.test(text)) throw new Error(`${key}: its text would end the script element of the page`);
  files?.push(...parts.map(([, file, text]) => [file, text]));
  const version = /^  version: "([^"]+)"/m.exec(own("SKILL.md"))[1];
  // a page of the local server can get its first icon later, with a save
  const fill = {lang: data.lang, title: escape(data.title), summary: escape(summaryOf(data, new Marked())), version, home: HOME, d2: JSON.parse(own("scripts/_vendor/d2/PIN.json")).release, licenses: licenseRows(version, data.server || Object.keys(data.icons ?? {}).length > 0), open: data.open, css: own("assets/studio.css"), app, sprite: spriteOf(),
    data: JSON.stringify(data).replaceAll("<", "\\u003c"), parts: files ? "" : parts.map(([id, , text]) => `<script type="text/plain" id="${id}">${text}</script>`).join("\n")};
  return own("assets/studio.html").replace(/\{\{(\w+)\}\}/g, (_, key) => fill[key]);
}

/** {html, errors, warnings}: the page of a concept, and what is wrong with its diagrams. */
export const renderPage = async (d2, concept, {file, ...more}) => ({...await checkDiagrams(d2, concept, {file}), html: pageOf(dataFor(concept, {...more, icons: await iconsFor(d2, concept.diagrams)}))});

/** A page of before 2026-12-25 had one theme, layout, and sketch for all diagrams, in `view`. Each diagram gets them in its own text, as D2 drew it. */
function withOwnLooks({view, markdown, ...data}) {
  const old = markdown === undefined ? null : withoutLook(markdown), page = old && parseConcept(old.markdown, data.name), was = data.built?.view ?? old?.view ?? view;
  const wear = (source, {theme, layout, sketch, custom} = {}) => {
    const own = settingsOf(source), colors = Object.entries(custom?.colors ?? {}).filter(([code, hex]) => /^(N[1-7]|B[1-6]|A[AB][245])$/.test(code) && /^#[0-9a-f]{3,8}$/i.test(hex));
    return withSettings(source, {"layout-engine": layout || own["layout-engine"] || "tala", theme: theme ?? 0, sketch: sketch ?? false, ...(colors.length && {"theme-overrides": {...own["theme-overrides"], ...Object.fromEntries(colors)}})});
  };
  const diagrams = data.diagrams.map((it) => ({...it, source: wear(it.source, view ?? was), ...(typeof it.built === "string" && {built: wear(it.built, was)})}));
  if (page) return {...data, lang: page.settings.lang, prose: page.prose, diagrams, built: data.built && {head: page.head, prose: page.prose, comments: data.built.comments}};
  const head = withoutLook(data.built?.head ?? "").markdown, trim = (prose) => (head || !data.built?.head ? prose : prose.map((text, n) => (n ? text : text.replace(/^\n+/, ""))));
  return {...data, prose: trim(data.prose), diagrams, built: data.built && {head, prose: trim(data.built.prose), comments: data.built.comments}};
}
/** The data of a page that this skill made, or null. The data of an earlier version gets the form of now, without `built` when the page had none. */
export function dataOf(html) {
  const text = /<script type="application\/json" id="data">([\s\S]*?)<\/script>/.exec(html)?.[1];
  try {
    const data = JSON.parse(text);
    if (![data.diagrams, data.comments].every(Array.isArray) || !(Array.isArray(data.prose) || typeof data.markdown === "string")) return null;
    return typeof data.markdown === "string" || data.view ? withOwnLooks(data) : data;
  } catch { return null; }

}
