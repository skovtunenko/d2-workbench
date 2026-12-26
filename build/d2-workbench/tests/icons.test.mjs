// The icons of icons.d2lang.com: the check of an address, and the copy of each used icon in the page, in every export, and in the page of the local server.
// The tests of the mechanism use a small set of their own, in a copy of the skill. The tests of "this copy" use the real set in scripts/_icons/ of the skill.
// Run from the repository root:
//   node --test build/**/d2-workbench/tests/icons.test.mjs
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {dirname, join} from "node:path";
import {after, test} from "node:test";
import {pathToFileURL} from "node:url";
import {open, skip} from "./chrome-page.mjs";
import {SKILL} from "./skill-path.mjs";

const HOME = mkdtempSync(join(tmpdir(), "d2-icons-test-"));
after(() => rmSync(HOME, {recursive: true, force: true, maxRetries: 5, retryDelay: 100}));
const square = (color) => `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><rect width="24" height="24" fill="${color}"/></svg>`;
const ODD = `aws/Management & Governance/What's "New".svg`, SET = {[ODD]: square("#00AA00"), "dev/postgresql.svg": square("#FF00AA"), "dev/redis.svg": square("#0000FF")};
const copyOf = (path) => `data:image/svg+xml;base64,${Buffer.from(SET[path]).toString("base64")}`, at = (path) => `https://icons.d2lang.com/${encodeURIComponent(path)}`;
/** A copy of the skill with this set of icons, or with none. */
function skillWith(name, set) {
  const folder = join(HOME, name);
  cpSync(SKILL, folder, {recursive: true, filter: (path) => !path.endsWith("_icons")});
  if (set) { mkdirSync(join(folder, "scripts/_icons")); writeFileSync(join(folder, "scripts/_icons/d2-icons.json"), JSON.stringify(set)); }
  return folder;
}
const WITH = skillWith("with", SET), WITHOUT = skillWith("without", null), use = (folder, file) => import(pathToFileURL(join(folder, file)).href);
const [{settingsBlock, withIcons}, {withD2}, {dataOf, pageOf}, {startServer}] = await Promise.all(["assets/page-lib.js", "scripts/lib/engine.mjs", "scripts/lib/page.mjs", "scripts/lib/serve.mjs"].map((file) => use(WITH, file)));
const HEAD = settingsBlock(), FIRST = HEAD.split("\n").length; // the line of the first statement after the settings
const run = (skill, ...args) => { const {status, stdout, stderr} = spawnSync(process.execPath, [join(skill, "scripts/workbench.mjs"), ...args], {encoding: "utf8", timeout: 90_000}); return {status, out: stdout + stderr}; };
const done = (...args) => { const {status, out} = run(...args); assert.equal(status, 0, out); return out; };
let count = 0;
/** A new file in a folder of its own. */
const write = (name, text) => { const folder = join(HOME, `f${++count}`); mkdirSync(folder); writeFileSync(join(folder, name), text); return join(folder, name); };
const mdOf = (...sources) => `# Title\n${sources.map((source, n) => `\n## D${n + 1}\n\n\`\`\`d2\n${HEAD}${source}\n\`\`\`\n`).join("")}`;
const errorsOf = async (skill, texts) => {
  const {checkDiagrams} = await use(skill, "scripts/lib/page.mjs");
  return withD2(async (d2) => { const all = []; for (const text of texts) all.push((await checkDiagrams(d2, {diagrams: [{key: "", line: 1, source: `${HEAD}${text}\n`}]}, {file: "x"})).errors); return all; });
};
const WEB = "an icon has a web or file address: leave the icon out", NONE = "this copy of the skill has no icons of D2: leave the icon out", lacks = (path) => `D2 has no icon "${path}": find one with run.sh workbench.mjs icons <word>, or leave the icon out`;
const line = (n, message) => `x:${FIRST + n}: ${message}`;
const HOSTS = ["https://icons.d2lang.com", "https://icons.terrastruct.com"];

test("the check takes an icon of the set from both hosts and in both spellings, and refuses one that the set does not have", async () => {
  const held = HOSTS.flatMap((host) => ["dev%2Fpostgresql.svg", "dev/postgresql.svg", encodeURIComponent(ODD)].map((path) => `a: {icon: ${host}/${path}}`));
  const quoted = [`a: {icon: "https://icons.d2lang.com/${ODD.replaceAll('"', '\\"')}"}`, `vars: {d2: https://icons.d2lang.com}\na: {icon: \${d2}/dev%2Fredis.svg}`, `vars: {d2: https://icons.d2lang.com; pic: \${d2}/dev%2Fredis.svg}\na: {icon: \${pic}}`];
  assert.deepEqual(await errorsOf(WITH, [...held, ...quoted]), [...held, ...quoted].map(() => []));
  const wrong = HOSTS.flatMap((host) => ["dev%2Fnope.svg", "dev/nope.svg"].map((path) => `b\na: {icon: ${host}/${path}}`));
  assert.deepEqual(await errorsOf(WITH, wrong), wrong.map(() => [line(1, lacks("dev/nope.svg"))]));
  assert.deepEqual(await errorsOf(WITH, [`a: {icon: https://icons.d2lang.com/constructor}`, `a\nb\na -> b: {icon: https://icons.d2lang.com/dev%2Fnope.svg}`]), [[line(0, lacks("constructor"))], [line(2, lacks("dev/nope.svg"))]]);
});
test("a copy of the skill without a set says so", async () => {
  const texts = HOSTS.flatMap((host) => [`a: {icon: ${host}/dev%2Fpostgresql.svg}`, `a: {icon: ${host}/dev/postgresql.svg}`]);
  assert.deepEqual(await errorsOf(WITHOUT, texts), texts.map(() => [line(0, NONE)]));
});
test("every other address stays an error, and a data address and the mark of a port stay accepted", async () => {
  const others = ["https://example.com/dev%2Fpostgresql.svg", "https://icons.d2lang.com.example.com/dev/redis.svg", "https://example.com/?https://icons.d2lang.com/dev/redis.svg", "./dev/postgresql.svg"].map((it) => `a: {icon: ${it}}`);
  const fine = ["a: {\n  p: P {shape: port {icon: tab}}\n}", 'a: {icon: "data:image/png;base64,iVBORw0KGgo="}'];
  for (const skill of [WITH, WITHOUT]) assert.deepEqual(await errorsOf(skill, [...others, ...fine]), [...others.map(() => [line(0, WEB)]), [], []]);
  // each line gets the words for its own address
  assert.deepEqual(await errorsOf(WITH, [`a: {icon: ${at("dev/redis.svg")}}\nb: {icon: https://example.com/b.svg}\nc: {icon: ${at("dev/nope.svg")}}`]), [[line(1, WEB), line(2, lacks("dev/nope.svg"))]]);
});
const legend = (a, b) => `vars: {\n  d2-legend: "L" {\n    a: A {icon: ${at(a)}}\n    b: B\n    a -> b: {icon: ${at(b)}}\n  }\n}\nx: X`;
test("the icons of the legend follow the same rules", async () => {
  assert.deepEqual(await errorsOf(WITH, [legend("dev/redis.svg", ODD), legend("dev/redis.svg", "dev/nope.svg")]), [[], [line(4, lacks("dev/nope.svg"))]]);
  assert.deepEqual(await errorsOf(WITHOUT, [legend("dev/redis.svg", "dev/redis.svg")]), [[line(2, NONE), line(4, NONE)]]);
});

test("only the href of an image gets a copy, and only a copy that is an SVG in base64", () => {
  const icons = {[at(ODD)]: copyOf(ODD)}, escaped = "https://icons.terrastruct.com/aws/Management%20&amp;%20Governance/What&#39;s%20%22New%22.svg";
  assert.equal(withIcons(`<image href="${escaped}" x="1"/><a href="${escaped}">${at(ODD)}</a>`, icons), `<image href="${copyOf(ODD)}" x="1"/><a href="${escaped}">${at(ODD)}</a>`);
  for (const bad of ['data:image/svg+xml;base64,AA"/><script>alert(1)</script>', "https://example.com/a.svg", "javascript:alert(1)", undefined]) assert.equal(withIcons(`<image href="${at(ODD)}"/>`, {[at(ODD)]: bad}), `<image href="${at(ODD)}"/>`);
});

test("svg: the file holds its icons, on every board, in the legend, and in the picture that plays the boards", () => {
  const boards = `${HEAD}a: A {icon: ${at("dev/redis.svg")}}\nlayers: {\n  l: {\n    b: {icon: "https://icons.terrastruct.com/${ODD.replaceAll('"', '\\"')}"}\n  }\n}\n`, file = write("c.d2", boards), folder = join(dirname(file), "out");
  done(WITH, "export", file, "--format", "svg", "-o", folder);
  done(WITH, "export", file, "--format", "svg", "--animate", "500", "-o", join(folder, "../play"));
  const read = (name) => readFileSync(join(folder, name), "utf8");
  assert.deepEqual([read("1.svg").includes(copyOf("dev/redis.svg")), read("1-layers-l.svg").includes(copyOf(ODD))], [true, true]);
  const play = read("../play/1.svg");
  assert.deepEqual(["dev/redis.svg", ODD].map((path) => play.includes(copyOf(path))), [true, true]);
  const other = write("c.d2", `${HEAD}${legend("dev/redis.svg", "dev/redis.svg")}\n`);
  done(WITH, "export", other, "--format", "svg");
  const drawn = readFileSync(join(dirname(other), "c-svg/1.svg"), "utf8");
  assert.ok(drawn.includes(copyOf("dev/redis.svg")));
  for (const svg of [read("1.svg"), read("1-layers-l.svg"), play, drawn]) assert.doesNotMatch(svg, /https:\/\/icons\./);
});

test("a page holds only the icons that its diagrams use, and gives them to an export by a skill without a set", () => {
  const text = mdOf(`a: {icon: https://icons.terrastruct.com/dev/postgresql.svg}\nb: {icon: ${at("dev/postgresql.svg")}}`, "c"), file = write("c.md", text), page = join(dirname(file), "c.html");
  done(WITH, "build", file);
  const data = dataOf(readFileSync(page, "utf8"));
  assert.deepEqual(data.icons, {[at("dev/postgresql.svg")]: copyOf("dev/postgresql.svg")});
  assert.ok(data.diagrams[0].source.includes("https://icons.terrastruct.com/dev/postgresql.svg"), "the text stays as it is");
  assert.doesNotMatch(done(WITHOUT, "export", page, "--format", "svg"), /warning/);
  assert.ok(readFileSync(join(dirname(file), "c-svg/1.svg"), "utf8").includes(copyOf("dev/postgresql.svg")));
  const {status, out} = run(WITHOUT, "build", write("c.md", text));
  assert.deepEqual([status, out.includes(NONE)], [1, true]);
});

const READY = "globalThis.d2Studio && document.querySelector('#pic [data-block]')";
// the natural width of each icon in a picture: 0 for one that did not load
const WIDTHS = `(selector) => Promise.all([...document.querySelectorAll(selector)].map((it) => { const image = new Image(); image.src = it.getAttribute("href"); return image.decode().then(() => image.naturalWidth, () => 0); }))`;
/** The colors of a picture on the page that belong to an icon: whether one of its pixels has this color. */
const HAS = `async (src, color) => { const image = new Image(); image.src = src; await image.decode(); const canvas = Object.assign(document.createElement("canvas"), {width: image.naturalWidth || 400, height: image.naturalHeight || 400}), pen = canvas.getContext("2d"); pen.drawImage(image, 0, 0, canvas.width, canvas.height); const {data} = pen.getImageData(0, 0, canvas.width, canvas.height); for (let i = 0; i < data.length; i += 4) if (color.every((part, n) => Math.abs(data[i + n] - part) < 3)) return true; return false; }`;
const PINK = "[255, 0, 170]", BLUE = "[0, 0, 255]";
const wait = async (what, ready) => { for (let i = 0; i < 200; i++) { if (await ready()) return; await new Promise((next) => setTimeout(next, 50)); } assert.fail(`did not come: ${what}`); };

test("the page draws its icons in Studio, in Read, in what a reader downloads, and in look", {timeout: 120_000, skip}, async () => {
  const file = write("c.md", mdOf(`a: A {icon: ${at("dev/postgresql.svg")}}`)), folder = dirname(file), page = join(folder, "c.html");
  done(WITH, "build", file);
  done(WITH, "look", page);
  const view = await open(pathToFileURL(page).href, folder, READY, "1440,900");
  try {
    const png = `data:image/png;base64,${readFileSync(join(folder, "c-png/1.png")).toString("base64")}`;
    assert.equal(await view.run(`(${HAS})(${JSON.stringify(png)}, ${PINK})`), true, "the picture of look");
    await wait("the picture in Read", () => view.run("Boolean(document.querySelector('#read .frame img'))"));
    assert.equal(await view.run(`(${HAS})(document.querySelector("#read .frame img").src, ${PINK})`), true, "Read");
    await view.run("document.querySelector('#mode-studio').click()");
    assert.deepEqual(await view.run(`(${WIDTHS})("#pic image")`), [24], "Studio");
    assert.equal(await view.run("d2Studio.pageNow().then((html) => /<main[\\s\\S]*icons\\.d2lang[\\s\\S]*<footer class=\"made\"/.test(html))"), false, "the page to read: only its last line names the source");
    assert.equal(await view.run(`d2Studio.studioNow().then((html) => JSON.parse(new DOMParser().parseFromString(html, "text/html").querySelector("#data").textContent).icons[${JSON.stringify(at("dev/postgresql.svg"))}])`), copyOf("dev/postgresql.svg"), "the studio in a file of its own");
    // a new address on a page without a server: a warning at its line, and the page keeps the icons that it has
    await view.run(`d2Studio.act(${JSON.stringify(`b: {icon: ${at("dev/redis.svg")}}`)})`);
    assert.deepEqual(await view.run("d2Studio.doc.diagrams[0].problems.map(({from, message}) => [from[0], message])"), [[FIRST, 'this page has no copy of the icon "dev/redis.svg": the next build adds it when the skill has that icon']]);
    assert.deepEqual(await view.run(`(${WIDTHS})("#pic image")`), [24, 0]);
  } finally { await view.close(); }
});

test("png, pdf, and gif show the icon", {timeout: 120_000, skip}, async (t) => {
  const icon = write("c.d2", `${HEAD}a: A {icon: ${at("dev/postgresql.svg")}}\n`), bare = write("c.d2", `${HEAD}a: A {icon: "data:image/svg+xml;base64,${Buffer.from(square("none")).toString("base64")}"}\n`), folder = dirname(icon);
  const made = (file, format, ...more) => { done(WITH, "export", file, "--format", format, ...more); return readFileSync(join(dirname(file), `c-${format}/1.${format}`)); };
  const [png, without] = [icon, bare].map((file) => made(file, "png"));
  assert.notDeepEqual(png, without);
  const gif = spawnSync("ffmpeg", ["-version"]).error ? null : made(icon, "gif", "--animate", "100");
  if (!gif) t.diagnostic("no ffmpeg: the gif is not checked");
  assert.notEqual(made(icon, "pdf").length, made(bare, "pdf").length);
  const view = await open("about:blank", folder, "true");
  try { for (const [type, bytes] of [["png", png], ["gif", gif]]) if (bytes) assert.equal(await view.run(`(${HAS})("data:image/${type};base64,${bytes.toString("base64")}", ${PINK})`), true, type); } finally { await view.close(); }
});

test("a save through the local server brings a new icon to the page", {timeout: 120_000, skip}, async () => {
  const file = write("c.md", mdOf("a", `z: {icon: ${at("dev/postgresql.svg")}}`)), {url, close} = await startServer(file), view = await open(url, dirname(file), READY, "1440,900");
  try {
    assert.deepEqual(Object.keys(await view.run("d2Studio.doc.icons")), [at("dev/postgresql.svg")]);
    await view.run(`d2Studio.doc.diagrams[0].editor.replace(${JSON.stringify(`${HEAD}a: {icon: https://icons.terrastruct.com/dev/redis.svg}\n`)})`);
    await wait("the icon", () => view.run(`(${WIDTHS})("#pic image").then((all) => all.length === 1 && all[0] === 24)`));
    await wait("a text without a warning", () => view.run("d2Studio.doc.diagrams[0].problems.length === 0"));
    assert.ok(readFileSync(file, "utf8").includes("a: {icon: https://icons.terrastruct.com/dev/redis.svg}"));
    await wait("the picture in Read", () => view.run(`(${HAS})(d2Studio.doc.diagrams[0].img.src, ${BLUE})`));
    // an address that the set does not have keeps its warning, and the text is saved
    await view.run(`d2Studio.act(${JSON.stringify(`b: {icon: ${at("dev/nope.svg")}}`)})`);
    await wait("the text in the file", () => readFileSync(file, "utf8").includes("nope"));
    assert.match(await view.run("d2Studio.doc.diagrams[0].problems.map((it) => it.message).join()"), /no copy of the icon "dev\/nope\.svg"/);
    const data = await (await fetch(`${url}data`)).json();
    assert.deepEqual(Object.keys(data.icons).sort(), [at("dev/postgresql.svg"), at("dev/redis.svg")]);
  } finally { await view.close(); await close(); }
});

/** A page as an earlier version wrote it: its data has no icons. */
function oldPage() {
  const file = write("c.md", mdOf("a: A")), page = join(dirname(file), "c.html");
  done(WITH, "build", file);
  const {icons, ...data} = dataOf(readFileSync(page, "utf8"));
  assert.deepEqual(icons, {});
  writeFileSync(page, pageOf(data));
  return page;
}
test("a page without icons in its data exports and unpacks", () => {
  const page = oldPage(), folder = dirname(page);
  assert.equal("icons" in dataOf(readFileSync(page, "utf8")), false);
  done(WITH, "export", page, "--format", "svg");
  done(WITH, "unpack", page, "-o", join(folder, "back.md"));
  assert.deepEqual([existsSync(join(folder, "c-svg/1.svg")), readFileSync(join(folder, "back.md"), "utf8")], [true, readFileSync(join(folder, "c.md"), "utf8")]);
});
test("a page without icons in its data opens", {timeout: 60_000, skip}, async () => {
  const page = oldPage(), view = await open(pathToFileURL(page).href, dirname(page), READY);
  try { assert.equal(await view.run("document.querySelector('#pic').textContent.includes('A')"), true); } finally { await view.close(); }
});

test("the command icons lists the addresses with a word, at most 40", () => {
  assert.equal(done(WITH, "icons", "POSTGRES"), `${at("dev/postgresql.svg")}\n`);
  assert.equal(done(WITH, "icons", "governance"), `${at(ODD)}\n`);
  assert.equal(done(WITH, "icons", "zebra"), 'D2 has no icon with "zebra" in its path; try another word\n');
  assert.deepEqual(run(WITHOUT, "icons", "dev"), {status: 2, out: "this copy of the skill has no icons of D2; draw without icons\n"});
  assert.equal(run(WITH, "icons").status, 2);
  assert.match(done(WITH, "--help"), /^  icons <word> /m);
  const many = skillWith("many", Object.fromEntries(Array.from({length: 43}, (_, n) => [`dev/i${n}.svg`, square("red")]))), lines = done(many, "icons", "dev").trim().split("\n");
  assert.deepEqual([lines.length, lines[39], lines[40]], [41, at("dev/i39.svg"), "3 more; a longer word gives fewer"]);
});

// ---------- the real set: read from the skill, without icons.mjs, so these tests run in the public repository too ----------
const REAL = join(SKILL, "scripts/_icons"), real = (name) => readFileSync(join(REAL, name), "utf8"), realPin = () => JSON.parse(real("PIN.json")), sha = (text) => createHash("sha256").update(text).digest("hex");
test("the icon set of this copy matches its PIN.json", () => {
  const text = real("d2-icons.json"), pin = realPin(), icons = Object.entries(JSON.parse(text)), sets = {};
  for (const [path, svg] of icons) { const set = (sets[path.split("/")[0]] ??= {icons: 0, bytes: 0}); set.icons++; set.bytes += Buffer.byteLength(svg); }
  assert.deepEqual({icons: pin.icons, bytes: pin.bytes, bundleBytes: pin.bundleBytes, bundleSha256: pin.bundleSha256, sets: pin.sets},
    {icons: icons.length, bytes: icons.reduce((sum, [, svg]) => sum + Buffer.byteLength(svg), 0), bundleBytes: Buffer.byteLength(text), bundleSha256: sha(text), sets});
  assert.deepEqual(Object.keys(pin.leftOut).filter((path) => icons.some(([held]) => held === path)), [], "an icon left out is not in the set");
});
/** Whether an icon has code, or a reference that is neither a part of the icon nor a PNG or JPEG inside it. */
const breaks = (svg) => /<(?:[\w-]+:)?(?:script|foreignObject)|[\s"']on\w+\s*=|@import/i.test(svg)
  || [...svg.matchAll(/\bhref\s*=\s*(["']?)([^"'>]*)|url\(\s*(?:["']|&quot;|&apos;)?([^)]*)/gi)].some(([, , href, url]) => !/^\s*(?:#|data:image\/(?:png|jpeg);)/i.test(href ?? url));
const NS = 'xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"';
const BAD = {"a script": ["<script>1</script>", "<svg:script/>"], "an event handler": ['<g onload="a()"/>', "<g\nonclick = 'a()'/>"], "a foreignObject": ["<foreignObject/>"], "an @import": ["<style>@import 'a.css';</style>"],
  "a reference out of the file": ['<image href="https://x.test/a.png"/>', "<image xlink:href='http://x.test/a.png'/>", '<use href="//x.test/a.svg#b"/>', '<image xlink:href="16046A76.jpg"/>', '<image href="&#104;ttps://x.test/a.png"/>', '<image href="data:image/svg+xml;base64,AA"/>', "<style>a{fill:url(https://x.test/a)}</style>", '<g style="fill:url( &quot;//x.test/a&quot;)"/>']};
const GOOD = ['<path fill="url(#a)"/><use xlink:href="#b"/>', '<image href= "data:image/png;base64,AA"/>', "<style>a{fill:url('#a')}</style>", "<title>Turn on the button</title>"];
test("no icon of this copy has code or a reference out of its file", () => {
  for (const part of Object.values(BAD).flat()) assert.equal(breaks(`<svg ${NS}>${part}</svg>`), true, part);
  for (const part of GOOD) assert.equal(breaks(`<svg ${NS}>${part}</svg>`), false, part);
  const icons = Object.entries(JSON.parse(real("d2-icons.json")));
  assert.ok(icons.length > 0);
  assert.deepEqual(icons.filter(([, svg]) => breaks(svg)).map(([path]) => path), []);
});
test("NOTICE.md names the source, the date, the hashes, and every set of this copy", () => {
  const notice = real("NOTICE.md"), pin = realPin();
  assert.deepEqual([pin.source, pin.downloaded.slice(0, 10), pin.indexSha256, pin.bundleSha256, ...Object.keys(pin.sets).map((set) => `\`${set}\``)].filter((it) => !notice.includes(it)), []);
});
test("the command icons finds an icon in this copy", () => assert.ok(done(SKILL, "icons", "postgres").split("\n").includes(at("dev/postgresql.svg"))));
test("a page and an SVG that this copy makes hold their icons, one of each of three sets", () => {
  const icons = JSON.parse(real("d2-icons.json")), paths = ["aws", "azure", "gcp"].map((set) => Object.keys(icons).find((path) => path.startsWith(`${set}/`)));
  const file = write("c.md", mdOf(paths.map((path, n) => `i${n}: {icon: ${at(path)}}`).join("\n"))), page = join(dirname(file), "c.html"), copies = paths.map((path) => `data:image/svg+xml;base64,${Buffer.from(icons[path]).toString("base64")}`);
  done(SKILL, "build", file);
  assert.deepEqual(dataOf(readFileSync(page, "utf8")).icons, Object.fromEntries(paths.map((path, n) => [at(path), copies[n]])));
  done(SKILL, "export", page, "--format", "svg");
  const svg = readFileSync(join(dirname(file), "c-svg/1.svg"), "utf8");
  assert.deepEqual(copies.map((copy) => svg.includes(copy)), [true, true, true]);
  assert.doesNotMatch(svg, /https:\/\/icons\./);
});

// the script that makes the set is not in the public repository
const SCRIPT = join(import.meta.dirname, "../icons.mjs"), noScript = existsSync(SCRIPT) ? false : "icons.mjs is not in this repository";
test("icons.mjs leaves out an icon with code or with a reference out of its file, and says why", {skip: noScript}, async () => {
  const {bundleOf, check, pinOf} = await import(pathToFileURL(SCRIPT).href), wrap = (part) => `<svg ${NS}>${part}</svg>`;
  const bad = Object.entries(BAD).flatMap(([why, parts]) => parts.map((part, n) => [`dev/${why} ${n}.svg`, wrap(part), why])), good = GOOD.map((part, n) => [`dev/good ${n}.svg`, wrap(part)]);
  const {text, leftOut} = bundleOf(Object.fromEntries([...bad, ...good]));
  assert.deepEqual([JSON.parse(text), leftOut], [Object.fromEntries(good), Object.fromEntries(bad.map(([path, , why]) => [path, why]))]);
  const damaged = JSON.stringify({"dev/a.svg": wrap(BAD["a script"][0])}), folder = dirname(write("PIN.json", JSON.stringify(pinOf(damaged))));
  writeFileSync(join(folder, "d2-icons.json"), damaged);
  assert.throws(() => check(folder), /dev\/a\.svg has a script; run --fetch/);
});
test("icons.mjs reads the sheet of icons and checks the set against its PIN.json", {skip: noScript}, async () => {
  const {check, iconsOf, pinOf} = await import(pathToFileURL(SCRIPT).href);
  const cell = (path, svg) => `<div class=icon data-search=X onclick='clickIcon("${encodeURIComponent(path).replaceAll("%26", "&amp;")}")'><img class=icon-img data-src="data:image/svg+xml,${encodeURIComponent(svg)}"></div>`;
  const sheet = `<html><body>${Object.entries(SET).reverse().map(([path, svg]) => cell(path, svg)).join("\n")}</body></html>`, text = JSON.stringify(iconsOf(sheet));
  assert.equal(text, JSON.stringify(SET), "each path is decoded, and the paths are in order");
  assert.throws(() => iconsOf(sheet + cell("dev/redis.svg", SET["dev/redis.svg"])), /dev\/redis\.svg: twice/);
  assert.throws(() => iconsOf(`${sheet}<img class=icon-img src=x>`), /read 3 of 4 icons/);
  assert.throws(() => iconsOf("<html></html>"), /read 0 of 0 icons/);
  assert.deepEqual(pinOf(text), {icons: 3, bytes: Object.values(SET).join("").length, bundleBytes: text.length, bundleSha256: createHash("sha256").update(text).digest("hex"), sets: {aws: {icons: 1, bytes: SET[ODD].length}, dev: {icons: 2, bytes: SET["dev/postgresql.svg"].length + SET["dev/redis.svg"].length}}});
  const folder = dirname(write("PIN.json", JSON.stringify({downloaded: "2026-12-25", ...pinOf(text)}))), file = join(folder, "d2-icons.json");
  assert.throws(() => check(folder), /d2-icons\.json: missing/);
  writeFileSync(file, text);
  assert.match(check(folder), /^OK 3 icons in 2 sets/);
  writeFileSync(file, text.replace("FF00AA", "FF00AB"));
  assert.throws(() => check(folder), /differs from its PIN\.json/);
  assert.equal(check(join(HOME, "nothing")), "OK this copy of the skill has no icon set");
  assert.deepEqual([spawnSync(process.execPath, [SCRIPT, "--check"]).status, spawnSync(process.execPath, [SCRIPT]).status], [0, 1]);
});
