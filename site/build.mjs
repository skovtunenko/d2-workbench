// node site/build.mjs <index.md> <skill folder> <page.html>: puts the chosen examples into the concept file of the website, then the skill builds the page.
// It also adds the strip of works.mjs. The page that a reader exports leaves out each style and script that the skill did not make, so a script puts the strip in.
// The line "<!-- examples: a, b -->" names them. The D2 texts and the sentences stay in the skill, so the site holds no copy.
import {spawnSync} from "node:child_process";
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";
import {worksCss, worksNav} from "./works.mjs";

const [index, skill, page] = process.argv.slice(2).map((path) => resolve(path)), MARKER = /^<!-- examples: (.+) -->$/gm;
const stop = (message) => { console.error(`${index}: ${message}`); process.exit(1); };
const upper = (text) => text[0].toUpperCase() + text.slice(1);

const text = readFileSync(index, "utf8"), forms = readFileSync(join(skill, "references/forms.md"), "utf8");
const FORMS_ROW = /^\| ([^|]+?) \| .+ \| \[[^\]]+\]\(\.\.\/examples\/([\w-]+)\.d2\) \|$/gm;
const sentences = new Map([...forms.matchAll(FORMS_ROW)].map(([, sentence, name]) => [name, sentence]));
const markers = text.match(MARKER)?.length ?? 0;
if (markers !== 1) stop(`it needs one line "<!-- examples: a, b -->", and it has ${markers}`);
const markdown = text.replace(MARKER, (_, names) => names.split(",").map((it) => it.trim()).map((name) => {
  const file = join(skill, "examples", `${name}.d2`);
  if (!existsSync(file)) stop(`the skill has no example "${name}"`);
  if (!sentences.has(name)) stop(`references/forms.md has no sentence for the example "${name}"`);
  return `### ${upper(name).replaceAll("-", " ")}\n\n${upper(sentences.get(name))}.\n\n\`\`\`d2\n${readFileSync(file, "utf8")}\`\`\``;
}).join("\n\n"));

const STRIP_ROW = `@media screen and (scripting:enabled){body{display:grid;grid-template:38px minmax(0,1fr)/minmax(0,1fr)}#app{grid-row:2;height:auto;min-height:0}}`;
const withWorks = (html) => {
  const end = html.lastIndexOf("</body>");
  const script = `<script>addEventListener("DOMContentLoaded", () => document.getElementById("app").insertAdjacentHTML("beforebegin", ${JSON.stringify(worksNav("d2-workbench"))}))</script>\n`;
  return html.slice(0, end).replace("</head>", () => `<style>${worksCss}\n${STRIP_ROW}</style>\n</head>`) + script + html.slice(end);
};

const dir = mkdtempSync(join(tmpdir(), "d2-workbench-site-")), concept = join(dir, "index.md");
try {
  writeFileSync(concept, markdown);
  process.exitCode = spawnSync(process.execPath, [join(skill, "scripts/workbench.mjs"), "build", concept, "-o", page], {stdio: "inherit"}).status ?? 1;
  if (!process.exitCode) writeFileSync(page, withWorks(readFileSync(page, "utf8")));
} finally { rmSync(dir, {recursive: true, force: true}); }
