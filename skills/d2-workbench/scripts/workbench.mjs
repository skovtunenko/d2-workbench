#!/usr/bin/env node
// The commands of the skill. Start it with run.sh, which takes Bun or Node.js.
import {accessSync, constants, existsSync, lstatSync, readdirSync, readFileSync, statSync} from "node:fs";
import {basename, dirname, join, resolve, sep} from "node:path";
import {parseArgs} from "node:util";
import {findChrome, lookAt} from "./lib/chrome.mjs";
import {commentsFile, ConceptError, fileBehindLinks, nameOf, parseConcept, plain, readComments, writeAll, writeWhole} from "./lib/concept.mjs";
import {conceptText, keysOf, rename} from "../assets/page-lib.js";
import {findIcons} from "./lib/d2-icons.mjs";
import {withD2} from "./lib/engine.mjs";
import {drawAll, FORMATS, hasFfmpeg, inChrome, namer} from "./lib/export.mjs";
import {checkDiagrams, dataFor, dataOf, pageOf, renderPage} from "./lib/page.mjs";
import {startServer} from "./lib/serve.mjs";

const USAGE = `usage: run.sh workbench.mjs <command>
  build <file> [-o <page.html>]         check every diagram and write the page (default: next to the file); the page opens in
                                        Read, and the one of serve in Studio, unless <file> has a line "open: read" or
                                        "open: studio" between two --- lines at its top
        [--artifact <folder>]           write the page as a folder of files too, for a Claude artifact
  check <file>                          check every diagram as build does, and write nothing
  fmt <file> [--check]                  write the D2 texts in the form of D2's formatter, when every one compiles;
                                        with --check write nothing, and end with 1 when a text would change
  look <page.html> [-o <folder>]        open the page in headless Chrome; write each diagram and each board as a PNG
                                        (default: <page>-png/)
  export <file | page.html> --format svg|png|pdf|gif [-o <folder>]
                                        write each diagram and each board as a file, or with --animate one file for each
                                        diagram (default: <file>-<format>/); a page gives the reader's texts, and what build
                                        refuses there is a warning when D2 can draw it; png and pdf need Chrome, gif also
                                        ffmpeg
        [--animate <ms>]                svg: a diagram with boards becomes one picture that shows each board for
                                        <ms>, from 100 to 10000; a diagram without boards stays a still picture.
                                        gif: needed; one file for each diagram, and moving arrows move in it
        [--single]                      pdf: one file, all.pdf, with a page for each diagram and board
  serve <concept.md> [--port <n>]       serve the page on this machine until stopped; its edits and comments go to the files
  unpack <page.html> [-o <concept.md>]  write the Markdown and the comments that a page holds, with the reader's edits, and
                                        name the diagrams that the reader deleted; it writes over no file
  icons <word>                          list the addresses of D2's icons that have the word in their path, for "icon: <address>"

<file> is a concept file (.md) or one diagram (.d2), which makes a page with the name of the file as its title.
A <folder> is new or empty, or holds only what the same command wrote there before.

exit codes: 0 done; 1 the files have an error, nothing is written, but look keeps the pictures of the diagrams that drew;
2 wrong command, no Chrome or ffmpeg that runs, or no icons in this copy`;

class Usage extends Error {}

const TEXT = "a Markdown file (.md) or a D2 file (.d2)", PAGE = "a page that build wrote (.html)";
const TAKES = {build: TEXT, check: TEXT, fmt: TEXT, export: `${TEXT}, or ${PAGE}`, look: PAGE, serve: "a Markdown file (.md)", unpack: PAGE};
const OPTIONS = {build: ["out", "artifact"], check: [], fmt: ["check"], look: ["out"], export: ["format", "out", "animate", "single"], serve: ["port"], unpack: ["out"], icons: []};
const flagOf = (option) => option === "out" ? "-o" : `--${option}`;
const flagsOf = (name) => [...(OPTIONS[name] ?? new Set(Object.values(OPTIONS).flat())), "help"].map(flagOf).join(", ");
function wrongCommandLine(error, argv) {
  const command = argv.find((it) => Object.hasOwn(OPTIONS, it)), flag = error.code === "ERR_PARSE_ARGS_UNKNOWN_OPTION" && /'([^']+)'/.exec(error.message)?.[1];
  return new Usage(flag ? `unknown flag ${flag}; valid flags${command ? ` of ${command}` : ""}: ${flagsOf(command)}` : `${error.message.split("\n")[0]}; --help shows what each option takes`);
}

function conceptOf(file, command) {
  if (!/\.(md|d2)$/.test(file)) throw new Usage(`${file}: ${command} takes ${TAKES[command]}`);
  const text = readFileSync(file, "utf8");
  if (file.endsWith(".md")) {
    const concept = parseConcept(text, nameOf(file));
    if (!concept.diagrams.length) throw new ConceptError(`${file}: no ${command === "export" ? "diagram to export" : "```d2 block"}`);
    return concept;
  }
  const name = basename(file, ".d2"), concept = parseConcept(`# ${name}\n\n\`\`\`d2\n\`\`\`\n`, name);
  Object.assign(concept.diagrams[0], {source: plain(text), line: 1});
  return concept;
}
function report({errors, warnings = []}) {
  for (const text of warnings) console.log(`warning: ${text}`);
  if (errors.length) throw new ConceptError(errors.join("\n"));
}
function nearestExistingFolder(path, next) {
  let near = path;
  while (!existsSync(near)) near = dirname(near);
  if (!statSync(near).isDirectory()) throw new Usage(`${near} is a file, not a folder; ${next}`);
  return near;
}
function refuseFolder(out) {
  if (existsSync(out) && statSync(out).isDirectory()) throw new Usage(`${out} is a folder; name a file with -o`);
  nearestExistingFolder(dirname(out), "name another file with -o");
}
function placeOf(path) {
  const file = fileBehindLinks(path);
  return (existsSync(file) ? file : join(placeOf(dirname(file)), basename(file))).toLowerCase();
}
const SYSTEM_FILE_OF_OPENED_FOLDER = /^(\.DS_Store|Thumbs\.db|desktop\.ini)$/;
function onlyOwn(folder, made, command, option) {
  nearestExistingFolder(folder, `name a new or empty folder with ${option}`);
  const foreign = existsSync(folder) && readdirSync(folder).sort().find((name) => !SYSTEM_FILE_OF_OPENED_FOLDER.test(name) && !made(name));
  if (foreign) throw new ConceptError(`${folder} holds ${foreign}, which ${command} did not make; name a new or empty folder with ${option}`);
}
const markAfterPicture = (format) => format === "svg" ? "\n<!-- made by d2-workbench -->\n" : "\n% made by d2-workbench\n";
const withMark = (picture, format) => Buffer.concat([Buffer.from(picture), Buffer.from(markAfterPicture(format))]);
const isOwnPicture = (folder, formats) => (name) => {
  const path = join(folder, name), format = /^(?:\d+(?:-[\p{L}\p{N}]+)*|all(?=\.pdf$))\.(\w+)$/u.exec(name)?.[1];
  return formats.includes(format) && lstatSync(path).isFile() && readFileSync(path, "latin1").endsWith(markAfterPicture(format));
};
const MAX_ICON_LINES = 40;
const many = (list, one) => `${list.length} ${one}${list.length === 1 ? "" : "s"}`;

const commands = {
  async build(file, {out = `${file.replace(/\.(md|d2)$/, "")}.html`, artifact}) {
    const concept = conceptOf(file, "build");
    if (resolve(out) === resolve(file)) throw new Usage("-o names the concept file itself");
    refuseFolder(out);
    // whoever gets a built page comes for the explanation; a page to edit comes from serve
    if (!/^open:/m.test(concept.head)) concept.settings.open = "read";
    const page = artifact && join(artifact, "index.html"), name = nameOf(file).replace(/\.d2$/, ""), partsOfEveryPage = [];
    if (artifact) {
      const isPageOrPartOfEarlierBuild = (name) => statSync(page, {throwIfNoEntry: false})?.isFile() && (name !== "index.html" || dataOf(readFileSync(page, "utf8")));
      onlyOwn(artifact, isPageOrPartOfEarlierBuild, "build", "--artifact");
      pageOf(dataFor(concept, {name, comments: []}), partsOfEveryPage);
      const both = [page, ...partsOfEveryPage.map(([part]) => join(artifact, part))].find((path) => `${placeOf(path)}${sep}`.startsWith(`${placeOf(out)}${sep}`));
      if (both) throw new Usage(`-o names ${out}, which --artifact needs for ${both}; name another file with -o`);
      accessSync(nearestExistingFolder(artifact), constants.W_OK); // before the page is written: both or none
    }
    for (const path of [out, ...(artifact ? [page] : [])]) if (existsSync(path)) {
      const old = dataOf(readFileSync(path, "utf8"));
      if (!old) throw new ConceptError(`${path} exists and is not a page of this skill; name another file with -o`);
      const changed = ["prose", "comments"].some((key) => JSON.stringify(old[key]) !== JSON.stringify(old.built[key]));
      const mayHoldOnlyCopyOfComments = old.comments.length > 0 && !existsSync(commentsFile(file));
      if (changed || mayHoldOnlyCopyOfComments || old.diagrams.some((it) => it.source !== it.built)) throw new ConceptError(`${path} holds comments or edits that ${file} may not have; unpack it and compare, then delete it or name another file with -o`);
    }
    const {html, ...found} = await withD2((d2) => renderPage(d2, concept, {file, name, comments: readComments(commentsFile(file))}));
    report(found);
    writeAll([[out, html], ...(artifact ? [[page, pageOf(dataOf(html), [])], ...partsOfEveryPage.map(([part, text]) => [join(artifact, part), text])] : [])]);
    console.log(`OK ${out}: ${concept.diagrams.length} diagrams, ${(html.length / 1e6).toFixed(1)} MB`);
    if (artifact) console.log(`OK ${artifact}: index.html and ${partsOfEveryPage.length} parts`);
  },
  async check(file) {
    const concept = conceptOf(file, "check");
    readComments(commentsFile(file));
    report(await withD2((d2) => checkDiagrams(d2, concept, {file})));
    console.log(`OK ${file}: ${many(concept.diagrams, "diagram")}`);
  },
  async fmt(file, {check}) {
    const {diagrams} = conceptOf(file, "fmt"), raw = readFileSync(file, "utf8"), bom = raw.startsWith("\uFEFF") ? "\uFEFF" : "", lines = raw.slice(bom.length).split("\n"), changed = [];
    const {errors, texts} = await withD2(async (d2) => ({errors: (await drawAll(d2, diagrams, {file})).errors, texts: await Promise.all(diagrams.map((it) => d2.format(it.source).catch(() => null)))}));
    report({errors});
    // from the last one: the lines before it keep their numbers
    for (const [n, {source, line, key}] of [...diagrams.entries()].reverse()) if (texts[n] !== source) {
      changed.unshift(`${file}:${line}: diagram "${key}"`);
      const old = source.split("\n"), now = texts[n].split("\n"), end = lines[line - 1].endsWith("\r") ? "\r" : "";
      const endsWithoutLineBreak = old.at(-1) !== "";
      lines.splice(line - 1, old.length - (endsWithoutLineBreak ? 0 : 1), ...now.slice(0, -1).map((text) => text + end), ...(endsWithoutLineBreak ? [""] : []));
    }
    if (check && changed.length) throw new ConceptError(`fmt would change:\n${changed.join("\n")}`);
    if (changed.length) writeWhole(file, bom + lines.join("\n"));
    console.log(`OK ${file}: ${changed.length ? `formatted ${many(changed, "diagram")}` : "already formatted"}`);
  },
  async export(file, {format, animate, single, out = `${file.replace(/\.(md|d2|html)$/, "")}-${format}`}) {
    if (!FORMATS.includes(format)) throw new Usage(`export needs --format ${FORMATS.join("|")}`);
    if (animate !== undefined && !["svg", "gif"].includes(format)) throw new Usage("--animate is for svg and gif");
    if (format === "gif" && animate === undefined) throw new Usage("gif needs --animate <ms>, the time of each board");
    const ms = Number(animate ?? 0);
    if (animate !== undefined && !(/^\d+$/.test(animate) && ms >= 100 && ms <= 10_000)) throw new Usage("--animate takes milliseconds, from 100 to 10000");
    if (single && format !== "pdf") throw new Usage("--single is for pdf");
    const data = file.endsWith(".html") ? dataOf(readFileSync(file, "utf8")) : null;
    if (file.endsWith(".html") && !data) throw new Usage(`${file} is not a page of this skill`);
    onlyOwn(out, isOwnPicture(out, FORMATS), "export", "-o");
    if (data) rename(data);
    const concept = data ? parseConcept(conceptText(data), data.name) : conceptOf(file, "export"), place = data ? `${file} (unpacked)` : file;
    if (!concept.diagrams.length) throw new ConceptError(`${file}: no diagram to export`);
    if (!data) readComments(commentsFile(file));
    const chrome = format === "svg" ? null : findChrome();
    if (format !== "svg" && !chrome) { console.error("no Chrome found; set CHROME_BIN to its path"); return 2; }
    if (format === "gif" && !hasFfmpeg()) { console.error("no ffmpeg found, which makes the gif; install it, or export svg with --animate"); return 2; }
    const pictures = await withD2(async (d2) => {
      const found = await checkDiagrams(d2, concept, {file: place, icons: data?.icons});
      if (!data) report(found);
      const drawn = await drawAll(d2, concept.diagrams, {file: place, animate: ms, icons: data?.icons});
      report(data ? {errors: drawn.errors, warnings: [...found.errors.filter((it) => !drawn.errors.includes(it)), ...found.warnings]} : drawn);
      return drawn.pictures;
    });
    const files = chrome ? await inChrome(chrome, pictures, format, ms, single) : pictures.map((it) => it.svg);
    if (!files) { console.error(`${chrome} did not run`); return 2; }
    const paths = pictures.map(({name}) => join(out, `${single ? "all" : name}.${format}`));
    writeAll(files.map((data, n) => [paths[n], withMark(data, format)]));
    pictures.forEach(({key, board}, n) => console.log(`${paths[n]}${single ? ` page ${n + 1}` : ""}  ${key}${board && ` (${board})`}`));
    console.log(`OK ${out}: ${many(files, "file")}`);
  },
  async look(file, {out = `${file.replace(/\.html$/, "")}-png`}) {
    if (!dataOf(readFileSync(file, "utf8"))) throw new Usage(`${file}: look takes ${TAKES.look}`);
    onlyOwn(out, isOwnPicture(out, ["png"]), "look", "-o");
    const chrome = findChrome(), result = chrome && await lookAt(chrome, resolve(file));
    if (!result) { console.error(chrome ? `${chrome} did not run` : "no Chrome found; set CHROME_BIN to its path"); return 2; }
    const pictureName = namer(), paths = result.pictures.map(({n, board}) => join(out, `${pictureName(n, board)}.png`));
    writeAll(result.pictures.map(({png}, i) => [paths[i], withMark(Buffer.from(png, "base64"), "png")]));
    result.pictures.forEach(({key, board}, i) => console.log(`${paths[i]}  ${key}${board && ` (${board})`}`));
    if (result.errors.length) throw new ConceptError(result.errors.join("\n"));
    console.log("OK the page draws every diagram itself");
  },
  async serve(file, {port}) {
    if (!file.endsWith(".md")) throw new Usage(`${file}: serve takes ${TAKES.serve}`);
    if (port !== undefined && !(/^\d+$/.test(port) && Number(port) <= 65535)) throw new Usage("--port takes a number from 0 to 65535; 0 takes a free port");
    parseConcept(readFileSync(file, "utf8"), nameOf(file));
    readComments(commentsFile(file));
    const {url, close} = await startServer(file, {port: Number(port ?? 0)});
    console.log(`${url}\nSaves to ${file} and ${commentsFile(file)}. Stop it with Ctrl+C.`);
    await new Promise((done) => { for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, done); });
    await close();
  },
  async unpack(file, {out = `${file.replace(/\.html$/, "")}.md`}) {
    const data = dataOf(readFileSync(file, "utf8")), notes = commentsFile(out);
    if (!data) throw new Usage(`${file} is not a page of this skill`);
    refuseFolder(out);
    for (const path of [out, notes]) if (existsSync(path)) throw new ConceptError(`${path} exists; name another file with -o, then compare the two`);
    const markdown = conceptText(data), names = (list) => list.map((it) => `"${it.key}"`).join(", ");
    writeAll([[out, markdown], [notes, `${JSON.stringify(data.comments, null, 2)}\n`]]);
    const edited = data.diagrams.filter((it) => it.built !== null && it.source !== it.built), added = data.diagrams.filter((it) => it.built === null);
    const changed = [edited.length && `changed ${names(edited)}`, added.length && `added ${names(added)}`, JSON.stringify(data.prose) !== JSON.stringify(data.built.prose) && "changed the text between the diagrams"].filter(Boolean);
    console.log(`OK ${out}: ${changed.length ? `the reader ${changed.join("; ")}` : "the reader changed nothing"}\nOK ${notes}: ${data.comments.length} comments`);
    for (const {n} of data.gone ?? []) console.log(`deleted by the reader: "${keysOf(data.built.prose)[n]}"`);
  },
  icons(word) {
    const found = findIcons(word), more = (found?.length ?? 0) - MAX_ICON_LINES;
    if (!found) { console.error("this copy of the skill has no icons of D2; draw without icons"); return 2; }
    console.log(found.length ? found.slice(0, MAX_ICON_LINES).join("\n") : `D2 has no icon with "${word}" in its path; try another word`);
    if (more > 0) console.log(`${more} more; a longer word gives fewer`);
  },
};

async function main(argv) {
  const {values: {help, ...options}, positionals: [name, file, ...rest]} = (() => {
    try { return parseArgs({args: argv, allowPositionals: true, options: {out: {type: "string", short: "o"}, port: {type: "string"}, artifact: {type: "string"}, format: {type: "string"}, animate: {type: "string"}, single: {type: "boolean"}, check: {type: "boolean"}, help: {type: "boolean", short: "h"}}}); } catch (error) { throw wrongCommandLine(error, argv); }
  })();
  if (help) { console.log(USAGE); return 0; }
  if (!Object.hasOwn(commands, name ?? "") || !file || rest.length) throw new Usage(USAGE);
  const odd = Object.keys(options).find((it) => !OPTIONS[name].includes(it));
  if (odd) throw new Usage(`${name} does not take ${flagOf(odd)}; valid flags: ${flagsOf(name)}`);
  if (name === "icons") return commands.icons(file) ?? 0;
  if (!existsSync(file)) throw new Usage(`${file}: no such file`);
  if (statSync(file).isDirectory()) throw new Usage(`${file} is a folder; ${name} takes ${TAKES[name]}`);
  try { accessSync(file, constants.R_OK); } catch (error) { throw new Usage(`cannot read ${file}: ${error.message}`); }
  return (await commands[name](file, options)) ?? 0;
}

main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (error) => {
  const usage = error instanceof Usage;
  console.error(usage || error instanceof ConceptError || error.code ? error.message : error.stack);
  process.exitCode = usage ? 2 : 1;
});
