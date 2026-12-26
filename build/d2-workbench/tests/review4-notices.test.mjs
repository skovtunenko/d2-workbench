// What a page says of the icons and the fonts that it carries, what a check says of the checks that did not run, and a save that fails: the last findings of the fourth review (2026-12-26).
// Run from the repository root:
//   node --test build/**/d2-workbench/tests/review4-notices.test.mjs
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {after, test} from "node:test";
import {pathToFileURL} from "node:url";
import {open, skip} from "./chrome-page.mjs";
import {SKILL, skillUrl} from "./skill-path.mjs";
const {settingsBlock} = await import(skillUrl("assets/page-lib.js"));
const {parseConcept} = await import(skillUrl("scripts/lib/concept.mjs"));
const {dataFor, pageOf} = await import(skillUrl("scripts/lib/page.mjs"));
const {startServer} = await import(skillUrl("scripts/lib/serve.mjs"));

const HOME = mkdtempSync(join(tmpdir(), "d2-review4-test-"));
after(() => rmSync(HOME, {recursive: true, force: true, maxRetries: 5, retryDelay: 100}));
const SET = settingsBlock({"layout-engine": "dagre", theme: 0, sketch: false}), block = (text) => `\`\`\`d2\n${SET}${text}\n\`\`\`\n`;
const ICON = "https://icons.d2lang.com/dev%2Fpostgresql.svg", ICONS = {[ICON]: `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><rect width="9" height="9"/></svg>').toString("base64")}`};
const dataWith = (markdown, more) => dataFor(parseConcept(markdown, "c"), {name: "c", comments: [], ...more}), WITH_ICON = `# T\n\n${block(`a: A {icon: ${ICON}}`)}`;

test("the license list of a page with an icon names the source of the icons, the day of the download, and their owners", async () => {
  const pin = JSON.parse(readFileSync(join(SKILL, "scripts/_icons/PIN.json"), "utf8")), notice = readFileSync(join(SKILL, "scripts/_icons/NOTICE.md"), "utf8").trim();
  const rowOf = (html) => /^<tr><th scope="row">[^<]+ <a href="([^"]+)">.+<\/th><td>([^<]+)<\/td>.*aria-controls="license-icons".*\n<tr id="license-icons" hidden><td colspan="3"><pre[^>]*>([^<]+)<\/pre>/m.exec(html)?.slice(1).map((it) => it.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code)));
  assert.deepEqual(rowOf(pageOf(dataWith(WITH_ICON, {icons: ICONS}))), [pin.source, pin.downloaded.slice(0, 10), notice]);
  assert.equal(rowOf(pageOf(dataWith("# T\n"))), undefined, "a page without an icon has nothing to say of them");
  assert.ok(rowOf(pageOf(dataWith("# T\n", {server: "a-b"}))), "a page of the local server can get an icon later, without a reload");
  // a copy of the skill without the set still builds the page of another copy
  const skill = join(HOME, "skill");
  cpSync(SKILL, skill, {recursive: true, filter: (path) => !path.endsWith("_icons")});
  const bare = await import(pathToFileURL(join(skill, "scripts/lib/page.mjs")).href);
  assert.equal(rowOf(bare.pageOf(dataWith(WITH_ICON, {icons: ICONS}))), undefined);
});

test("the page to read names the fonts and the icons that its pictures carry", {timeout: 60_000, skip}, async () => {
  const file = join(HOME, "c.html"), url = pathToFileURL(file).href, FONTS = "Fonts in the pictures: Source Sans Pro, Source Code Pro, Fuzzy Bubbles (SIL Open Font License 1.1)";
  const write = (markdown, icons = {}) => writeFileSync(file, pageOf(dataWith(markdown, {icons})));
  write(WITH_ICON, ICONS);
  const page = await open(url, HOME, "globalThis.d2Studio");
  /** The last line of the page to read, after its two links, and whether the page has a script or a button. */
  const still = () => page.run(`d2Studio.pageNow().then((html) => { const page = new DOMParser().parseFromString(html, "text/html"); return [[...page.querySelector(".made").children].slice(2).map((it) => it.outerHTML), page.querySelectorAll("script, button").length]; })`);
  try {
    assert.deepEqual(await still(), [[`<span>${FONTS}. Icons: icons.d2lang.com</span>`], 0]);
    await page.run(`d2Studio.act(${JSON.stringify("a.icon: null")})`);
    assert.deepEqual(await still(), [[`<span>${FONTS}</span>`], 0], "the icon left the picture");
    write("# T\n\nWords.\n");
    await page.go(url);
    assert.deepEqual(await still(), [[], 0], "a page without a picture carries no font");
  } finally { await page.close(); }
});

test("check and build say that a D2 error stopped the other checks of its diagram, and of no other one", () => {
  const file = join(HOME, "e.md"), START = SET.split("\n").length - 1, body = (more) => `a: A\na -> bb\na.class: nope${more}`;
  const run = (command, more) => { writeFileSync(file, `## One\n\n${block(body(more))}\n## Two\n\n${block("c -> dd")}`); const {status, stdout, stderr} = spawnSync(process.execPath, [join(SKILL, "scripts/workbench.mjs"), command, file], {encoding: "utf8", timeout: 60_000}); return [status, (stdout + stderr).replaceAll(file, "e.md").split("\n").filter((it) => it.includes("e.md:"))]; };
  for (const command of ["check", "build"]) {
    const [status, lines] = run(command, "\nx: { direction: LR }");
    assert.equal(status, 1);
    assert.match(lines[0], new RegExp(`^e\\.md:${4 + START + 3}: .*LR.* \\(diagram "One"\\)$`));
    assert.equal(lines[1], 'e.md:4: the other checks of this diagram did not run: correct the error of D2, then run check again (diagram "One")');
    assert.ok(lines.slice(2).length > 0 && lines.slice(2).every((it) => it.endsWith('(diagram "Two")') && it.includes("is not declared")), lines.join("\n"));
    const [again, more] = run(command, "");
    assert.equal(again, 1);
    assert.deepEqual([more.some((it) => it.includes("did not run")), ...["bb", "nope"].map((name) => more.some((it) => it.includes(`"${name}" is not declared`)))], [false, true, true], more.join("\n"));
  }
});

test("a save that cannot write the text leaves the notes as they were", {skip: process.platform === "win32" ? "a folder of Windows has no such mode" : process.getuid() === 0 && "root writes everywhere"}, async () => {
  // the text is a link into a folder that takes no new file; the notes lie beside the link
  const dir = join(HOME, "save"), real = join(dir, "real"), file = join(dir, "c.md"), notes = join(dir, "c.comments.json"), text = `# T\n\n## One\n\n${block("a")}`;
  const note = {id: "n1", diagram: "One", block: "a", label: "a", text: "Why?", at: "2026-12-26T10:00:00.000Z"}, held = `${JSON.stringify([note], null, 2)}\n`;
  mkdirSync(real, {recursive: true});
  writeFileSync(join(real, "c.md"), text);
  symlinkSync("real/c.md", file);
  writeFileSync(notes, held);
  const {url, close} = await startServer(file), log = console.error;
  console.error = () => {}; // the server prints an error of the disk
  try {
    const {server: rev} = await (await fetch(`${url}data`)).json(), save = async () => (await fetch(`${url}save`, {method: "POST", body: JSON.stringify({rev, prose: ["# T\n"], sources: [], changes: [{from: note, to: null}]})})).status;
    chmodSync(real, 0o555);
    assert.equal(await save(), 500);
    assert.deepEqual([readFileSync(file, "utf8"), readFileSync(notes, "utf8")], [text, held]);
    chmodSync(real, 0o755);
    assert.equal(await save(), 200);
    assert.deepEqual([readFileSync(file, "utf8"), JSON.parse(readFileSync(notes, "utf8"))], ["# T\n", []]);
  } finally { console.error = log; chmodSync(real, 0o755); await close(); }
});
