// Diagrams -> files: one for each diagram and each board, or one that plays the boards.
import {spawnSync} from "node:child_process";
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {boardsOf, optionsFor, problemsOf, withIcons} from "../../assets/page-lib.js";
import {withPage} from "./chrome.mjs";
import {copiesFor} from "./d2-icons.mjs";

export const FORMATS = ["svg", "png", "pdf", "gif"];
const FPS = 10;
const SIGN_OF_ENTITY_IN_ENGINE_ATTRIBUTE = {amp: "&", lt: "<", gt: ">", "#34": '"', "#39": "'"};

/** The engine gives boards of different sizes one frame and leaves the rest of it empty: the frame gets the color of the first board. */
function framed(svg) {
  const color = /<rect x=[^>]* fill="([#\w]+)"[^>]* stroke-width="0"\/>/.exec(svg)?.[1];
  // with a dark theme beside the light one, the color changes with the reader's system, and one color would be wrong in half of the cases
  return color && !svg.includes("prefers-color-scheme") ? svg.replace("<svg ", `<svg style="background: ${color}" `) : svg;
}

const namesIn = (path) => [...path.matchAll(/'((?:[^']|'')*)'|"((?:\\.|[^"\\])*)"|[^.]+/g)].map(([bare, single, double]) => single?.replaceAll("''", "'") ?? double?.replace(/\\(.)/g, "$1") ?? bare).join("\0");

export function namer() {
  const used = new Set();
  return (n, board) => {
    const stem = [n + 1, ...board.match(/[\p{L}\p{N}]+/gu) ?? []].join("-");
    let name = stem;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${stem}-${i}`;
    used.add(name.toLowerCase());
    return name;
  };
}

export async function drawAll(d2, diagrams, {file, animate = 0, icons = {}}) {
  const pictures = [], errors = [], nameOf = namer();
  for (const [n, {key, source, line}] of diagrams.entries()) try {
    const compiled = await d2.compile(source, optionsFor(source, "")), copies = {...icons, ...copiesFor(compiled)}, boards = boardsOf(compiled.diagram), plays = animate > 0 && boards.length > 1;
    const names = new Map((plays ? [""] : boards).map((board) => [board, nameOf(n, board)])), files = new Map([...names].map(([board, name]) => [namesIn(board), name]));
    for (const [board, name] of names) {
      const svg = withIcons(await d2.renderSVG(source, {...optionsFor(source, board), target: plays ? "*" : board, animateInterval: plays ? animate : 0}), copies);
      pictures.push({key, board, name, svg: (plays ? framed(svg) : svg).replace(/href="root(?:\.([^"]*))?"/g, (link, path = "") => { const to = files.get(namesIn(path.replace(/&(amp|lt|gt|#34|#39);/g, (_, sign) => SIGN_OF_ENTITY_IN_ENGINE_ATTRIBUTE[sign]))); return to ? `href="${encodeURIComponent(to)}.svg"` : link; })});
    }
  } catch (error) { errors.push(...problemsOf(error).map(({from, message}) => `${file}:${line + (from?.[0] ?? 0)}: ${message}${key ? ` (diagram "${key}")` : ""}`)); }
  return {pictures, errors};
}

export const hasFfmpeg = () => !spawnSync("ffmpeg", ["-version"], {stdio: "ignore"}).error;
function gifOf(frames) {
  const folder = mkdtempSync(join(tmpdir(), "d2-workbench-"));
  try {
    frames.forEach((png, i) => writeFileSync(join(folder, `${i}.png`), png));
    const {status, stderr} = spawnSync("ffmpeg", ["-v", "error", "-framerate", String(FPS), "-i", join(folder, "%d.png"), "-filter_complex", "split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=none", join(folder, "out.gif")], {encoding: "utf8"});
    if (status !== 0) throw new Error(`ffmpeg: ${stderr}`);
    return readFileSync(join(folder, "out.gif"));
  } finally { rmSync(folder, {recursive: true, force: true}); }
}

export const inChrome = (chrome, pictures, format, animate, single) => withPage(chrome, async (page) => {
  if (single) return [await page.pdf(pictures.map((it) => it.svg))];
  const files = [];
  for (const {svg} of pictures) {
    if (format === "pdf") { files.push(await page.pdf([svg])); continue; }
    await page.show(svg);
    files.push(format === "png" ? await page.png() : gifOf(await page.frames(animate, 1000 / FPS)));
  }
  return files;
});
