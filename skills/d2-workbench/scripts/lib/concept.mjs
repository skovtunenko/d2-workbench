// A concept file: plain Markdown with ```d2 blocks, and the settings of the page between two `---` lines at the top when they are not the usual ones.
import {createHash} from "node:crypto";
import {chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync} from "node:fs";
import {basename, dirname, join, resolve} from "node:path";
import {blocksOf, keysOf, titleIn} from "../../assets/page-lib.js";
export {mergeComments} from "../../assets/page-lib.js";

export class ConceptError extends Error {}

const HEAD = /^---\n([\s\S]*?\n)?---(?:\n|$)/;
const SETTINGS = {lang: [/^[a-zA-Z]{2,3}(-[a-zA-Z0-9]+)*$/, "lang is a code like en"], open: [/^(read|studio)$/, "open is read or studio, the view that the page opens in"]};

export const plain = (raw) => raw.replace(/^\uFEFF/, "").replaceAll("\r\n", "\n");
export const inFormOf = (raw, text) => (raw.startsWith("\uFEFF") ? "\uFEFF" : "") + text.replace(/\r?\n/g, /^[^\n]*\r\n/.test(raw) ? "\r\n" : "\n");

export function parseConcept(raw, name) {
  const markdown = plain(raw), settings = {lang: "en", open: "studio"}, head = HEAD.exec(markdown);
  for (const line of (head?.[1] ?? "").split("\n")) {
    if (!line.trim()) continue;
    const [, key, value] = /^(\w+):\s*(.*?)\s*$/.exec(line) ?? [];
    if (!Object.hasOwn(SETTINGS, key ?? "")) throw new ConceptError(`"${line}": the settings of a page are lang and open, such as "lang: uk" and "open: read"`);
    else if (!SETTINGS[key][0].test(value)) throw new ConceptError(`"${line}": ${SETTINGS[key][1]}`);
    else settings[key] = value;
  }
  const start = head?.[0].length ?? 0, {prose, diagrams} = blocksOf(markdown.slice(start)), keys = keysOf(prose);
  return {head: head?.[0] ?? "", settings, prose, title: titleIn(prose) ?? name,
    diagrams: diagrams.map(({source, at}, n) => ({key: keys[n], source, line: markdown.slice(0, start + at).split("\n").length}))};
}

export const nameOf = (file) => basename(file).replace(/\.(md|html)$/, "");
export const commentsFile = (file) => file.replace(/\.md$/, "") + ".comments.json";

const texts = (it, needed, more = []) => it !== null && typeof it === "object" && needed.every((key) => typeof it[key] === "string") && more.every((key) => it[key] === undefined || typeof it[key] === "string");
const listOf = (list, fits) => list === undefined || (Array.isArray(list) && list.every(fits));
/** `by` wrote it, `resolved` is the time when it was settled, `answer` is the agent's. */
export const isComment = (it) => texts(it, ["id", "diagram", "block", "label", "text", "at"], ["answer", "by", "resolved"])
  && listOf(it.intents, (kind) => typeof kind === "string") && listOf(it.replies, (reply) => texts(reply, ["id", "text", "at"], ["by"]));

export function readComments(file) {
  if (!existsSync(file)) return [];
  let list;
  try { list = JSON.parse(readFileSync(file, "utf8")); } catch (error) { throw new ConceptError(`${file}: ${error.message}`); }
  if (!Array.isArray(list) || !list.every(isComment)) throw new ConceptError(`${file}: not a list of comments {id, diagram, block, label, text, at}, with by, resolved, answer, intents, and replies [{id, text, at, by}] when they have them`);
  return list;
}

export function fileBehindLinks(path) {
  try { return realpathSync(path); } catch (error) { if (error.code !== "ENOENT") throw error; }
  return lstatSync(path, {throwIfNoEntry: false})?.isSymbolicLink() ? fileBehindLinks(resolve(realpathSync(dirname(path)), readlinkSync(path))) : path;
}
/** Writes all the files, [[path, data]], and the folders that they need, or none of them. A reader never sees half of a file. A link stays a link, and a file keeps its permissions. */
export function writeAll(files) {
  const foldersDeepestFirst = [], all = [];
  const put = ({part, mode, was}, data) => {
    writeFileSync(part, data, {mode}); // from the start: the text of a private file is never open to others
    if (was) chmodSync(part, mode);
  };
  try {
    for (const [path, data] of files) {
      const missing = [];
      for (let dir = dirname(path); !existsSync(dir); dir = dirname(dir)) missing.push(dir);
      foldersDeepestFirst.unshift(...missing);
      if (missing.length) mkdirSync(dirname(path), {recursive: true});
      const file = fileBehindLinks(path), old = statSync(file, {throwIfNoEntry: false});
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
    for (const dir of foldersDeepestFirst) try { rmdirSync(dir); } catch { /* it was not made, or another program put a file there */ }
    throw error;
  }
}
export const writeWhole = (path, text) => writeAll([[path, text]]);
export const hashOf = (...texts) => createHash("sha256").update(JSON.stringify(texts)).digest("hex").slice(0, 16);
