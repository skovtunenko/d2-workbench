// The icons of icons.d2lang.com that this copy of the skill holds: {path: svg text} in scripts/_icons/. A copy without that file works too, and has no icons.
import {existsSync, readFileSync} from "node:fs";
import {iconAddress, iconPath, iconsIn, optionsFor} from "../../assets/page-lib.js";

const FILE = new URL("../_icons/d2-icons.json", import.meta.url);
let held;
const setNow = () => (held ??= existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : null);

/** Why an icon of D2 has no copy here, or null when it has one. */
export function noIcon(path) {
  const set = setNow();
  if (!set) return "this copy of the skill has no icons of D2: leave the icon out";
  return Object.hasOwn(set, path) ? null : `D2 has no icon "${path}": find one with run.sh workbench.mjs icons <word>, or leave the icon out`;
}
/** The copies of the icons that a compiled diagram uses, {address: data address}. */
export const copiesFor = (compiled) => Object.fromEntries(iconsIn(compiled).map(iconPath).filter((path) => path !== null && !noIcon(path)).map((path) => [iconAddress(path), `data:image/svg+xml;base64,${Buffer.from(setNow()[path]).toString("base64")}`]));
/** The same for all diagrams of a page. A text that does not compile has no picture. */
export async function iconsFor(d2, diagrams) {
  const all = await Promise.all(diagrams.map(({source}) => (mayUse(source) ? d2.compile(source, optionsFor(source)).then(copiesFor, () => ({})) : {})));
  return Object.assign({}, ...all);
}
/** Whether a text can use an icon of the set: a variable can hold any part of the address, but not the word "icon". */
export const mayUse = (source) => /icon/i.test(source) && setNow() !== null;
/** The addresses of the icons with this word in their path, or null when there is no set. */
export const findIcons = (word) => setNow() && Object.keys(setNow()).filter((path) => path.toLowerCase().includes(word.toLowerCase())).map(iconAddress);
