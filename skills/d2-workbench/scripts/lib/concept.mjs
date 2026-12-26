// A concept file: plain Markdown with ```d2 blocks, and the settings of the page between two `---` lines at the top when they are not the usual ones.
import {createHash} from "node:crypto";
import {chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync} from "node:fs";
import {basename, dirname, join, resolve} from "node:path";
import {blocksOf, keysOf, titleIn} from "../../assets/page-lib.js";
export {mergeComments} from "../../assets/page-lib.js";

export class ConceptError extends Error {}

const HEAD = /^---\n([\s\S]*?\n)?---(?:\n|$)/;
// the settings of a page: what a value looks like, and the words of the error
const SETTINGS = {lang: [/^[a-zA-Z]{2,3}(-[a-zA-Z0-9]+)*$/, "lang is a code like en"], open: [/^(read|studio)$/, "open is read or studio, the view that the page opens in"]};
// the look of a page was one for all its diagrams before 2026-12-25; each diagram has its own now, under these names
const LOOK = {theme: "theme", layout: "layout-engine", sketch: "sketch"};

/** The text of a file without its BOM and with "\n" as its line ending, the form that the skill works on. */
export const plain = (raw) => raw.replace(/^\uFEFF/, "").replaceAll("\r\n", "\n");
/** `text` with the BOM of `raw` and the line ending of its first line. */
export const inFormOf = (raw, text) => (raw.startsWith("\uFEFF") ? "\uFEFF" : "") + text.replace(/\r?\n/g, /^[^\n]*\r\n/.test(raw) ? "\r\n" : "\n");

/** {head, settings, misplaced, title, prose, diagrams: [{key, source, line}]}. `head` is the text of the settings; `line` is where a diagram's text starts in the file; `misplaced` are the settings that belong to the diagrams: [{line, message}]. */
export function parseConcept(raw, name) {
  const markdown = plain(raw), settings = {lang: "en", open: "studio"}, misplaced = [], head = HEAD.exec(markdown);
  for (const [n, line] of (head?.[1] ?? "").split("\n").entries()) {
    if (!line.trim()) continue;
    const [, key, value] = /^(\w+):\s*(.*?)\s*$/.exec(line) ?? [];
    if (Object.hasOwn(LOOK, key ?? "")) misplaced.push({line: n + 2, message: `"${line}": each diagram has its own look now. Delete this line, and write "${LOOK[key]}: ${value}" in vars.d2-config at the top of each diagram`});
    else if (!Object.hasOwn(SETTINGS, key ?? "")) throw new ConceptError(`"${line}": the settings of a page are lang and open, such as "lang: uk" and "open: read"`);
    else if (!SETTINGS[key][0].test(value)) throw new ConceptError(`"${line}": ${SETTINGS[key][1]}`);
    else settings[key] = value;
  }
  const start = head?.[0].length ?? 0, {prose, diagrams} = blocksOf(markdown.slice(start)), keys = keysOf(prose);
  return {head: head?.[0] ?? "", settings, misplaced, prose, title: titleIn(prose) ?? name,
    diagrams: diagrams.map(({source, at}, n) => ({key: keys[n], source, line: markdown.slice(0, start + at).split("\n").length}))};
}
/** A concept file of before that day, or its `head`: {view: {theme, layout, sketch}, markdown}, the one look of its page and the text without it. */
export function withoutLook(old) {
  const view = {theme: "0", layout: "", sketch: "false"};
  let gone = false;
  const markdown = old.replace(HEAD, (head) => {
    const rest = head.replace(/^(theme|layout|sketch):[ \t]*(.*?)[ \t]*\n/gm, (_, key, value) => { view[key] = value; return ""; });
    gone = rest !== head && !/\w/.test(rest);
    return gone ? "" : rest;
  });
  return {view, markdown: gone ? markdown.replace(/^\n+/, "") : markdown};
}

export const nameOf = (file) => basename(file).replace(/\.(md|html)$/, "");
export const commentsFile = (file) => file.replace(/\.md$/, "") + ".comments.json";

const texts = (it, needed, more = []) => it !== null && typeof it === "object" && needed.every((key) => typeof it[key] === "string") && more.every((key) => it[key] === undefined || typeof it[key] === "string");
const listOf = (list, fits) => list === undefined || (Array.isArray(list) && list.every(fits));
/** `by` wrote it, `resolved` is the time when it was settled, `answer` is the agent's. */
export const isComment = (it) => texts(it, ["id", "diagram", "block", "label", "text", "at"], ["answer", "by", "resolved"])
  && listOf(it.intents, (kind) => typeof kind === "string") && listOf(it.replies, (reply) => texts(reply, ["id", "text", "at"], ["by"]));

/** The comments of a concept file, or an error that names their file: a broken file is never read as "no comments". */
export function readComments(file) {
  if (!existsSync(file)) return [];
  let list;
  try { list = JSON.parse(readFileSync(file, "utf8")); } catch (error) { throw new ConceptError(`${file}: ${error.message}`); }
  if (!Array.isArray(list) || !list.every(isComment)) throw new ConceptError(`${file}: not a list of comments {id, diagram, block, label, text, at}, with by, resolved, answer, intents, and replies [{id, text, at, by}] when they have them`);
  return list;
}

/** The file that a path names after its links, also when that file is not there yet. */
export function targetOf(path) {
  try { return realpathSync(path); } catch (error) { if (error.code !== "ENOENT") throw error; }
  return lstatSync(path, {throwIfNoEntry: false})?.isSymbolicLink() ? targetOf(resolve(realpathSync(dirname(path)), readlinkSync(path))) : path;
}
/** Writes all the files, [[path, data]], and the folders that they need, or none of them. A reader never sees half of a file. A link stays a link, and a file keeps its permissions. */
export function writeAll(files) {
  const folders = [], all = [];
  const put = ({part, mode, was}, data) => {
    writeFileSync(part, data, {mode}); // from the start: the text of a private file is never open to others
    if (was) chmodSync(part, mode); // the umask can take bits away from a new file
  };
  try {
    for (const [path, data] of files) {
      const missing = [];
      for (let dir = dirname(path); !existsSync(dir); dir = dirname(dir)) missing.push(dir);
      folders.unshift(...missing); // the deepest first, as they have to go again
      if (missing.length) mkdirSync(dirname(path), {recursive: true});
      const file = targetOf(path), old = statSync(file, {throwIfNoEntry: false});
      if (old?.isDirectory()) throw new ConceptError(`${file} is a folder in the place of a file`);
      // a short name of its own: one made from a long name of a file would be too long
      const it = {file, part: join(dirname(file), `.${process.pid}-${all.length}.part`), mode: old ? old.mode & 0o777 : 0o666, was: old && readFileSync(file)};
      all.push(it);
      put(it, data);
    }
    for (const it of all) { renameSync(it.part, it.file); it.placed = true; }
  } catch (error) {
    for (const it of all) {
      rmSync(it.part, {force: true});
      if (it.placed && it.was) { put(it, it.was); renameSync(it.part, it.file); } else if (it.placed) rmSync(it.file, {force: true});
    }
    for (const dir of folders) try { rmdirSync(dir); } catch { /* it was not made, or another program put a file there */ }
    throw error;
  }
}
export const writeWhole = (path, text) => writeAll([[path, text]]);
export const hashOf = (...texts) => createHash("sha256").update(JSON.stringify(texts)).digest("hex").slice(0, 16);
