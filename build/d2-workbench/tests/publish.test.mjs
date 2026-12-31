import assert from "node:assert/strict";
import {createServer} from "node:http";
import {mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {pathToFileURL} from "node:url";
import {open, skip} from "./chrome-page.mjs";
import {ROOT, SKILL, skillUrl} from "./skill-path.mjs";
const {settingsBlock} = await import(skillUrl("assets/page-lib.js"));
const {withD2} = await import(skillUrl("scripts/lib/engine.mjs"));
const {ConceptError, parseConcept} = await import(skillUrl("scripts/lib/concept.mjs"));
const {dataFor, dataOf, pageOf} = await import(skillUrl("scripts/lib/page.mjs"));

const VERSION = /version: "([^"]+)"/.exec(readFileSync(join(SKILL, "SKILL.md"), "utf8"))[1], LONG = `echo ${"long ".repeat(60)}`;
const MD = `---\nopen: read\n---\n\n# Orders & "bills"\n\nThe **shop** asks a [bank](https://bank.test),\nand \`pay()\` <b>ends</b> it.\n\nMore.\n\n\`\`\`bash\nnpm run a\n  npm run b\n\`\`\`\n\n- in a list\n\n  \`\`\`text\n  ${LONG}\n  \`\`\`\n\n## One\n\n\`\`\`d2\n${settingsBlock()}shop; bank; shop -> bank\n\`\`\`\n`;
const SUMMARY = "The shop asks a bank, and pay() <b>ends</b> it.";
const pageFrom = (markdown) => pageOf(dataFor(parseConcept(markdown, "c"), {name: "c", comments: []}));

test("a page says which view it opens in, and that is Studio when it says nothing", () => {
  const opens = (head) => parseConcept(`${head}# T\n`, "c").settings.open;
  assert.deepEqual([opens(""), opens("---\nopen: read\n---\n"), opens("---\nlang: uk\nopen: studio\n---\n")], ["studio", "read", "studio"]);
  assert.throws(() => opens("---\nopen: preview\n---\n"), (error) => error instanceof ConceptError && /"open: preview": open is read or studio/.test(error.message));
  assert.deepEqual([pageFrom(MD), pageFrom("# T\n")].map((html) => [/data-mode="(\w+)"/.exec(html)[1], dataOf(html).open]), [["read", "read"], ["studio", "studio"]]);
});

test("the head of a page has its first paragraph as the description, and the version of the skill", () => {
  const says = (html, name) => new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)">`).exec(html)?.[1].replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code)), html = pageFrom(MD);
  assert.deepEqual(["description", "og:description", "og:title", "generator"].map((name) => says(html, name)), [SUMMARY, SUMMARY, `Orders & "bills"`, `D2 Workbench ${VERSION}`]);
  assert.equal(says(pageFrom("# Only a title\n\n- a list\n"), "description"), "Only a title", "a page without a paragraph has its title");
});

const VENDOR = join(SKILL, "scripts/_vendor"), libraries = readdirSync(VENDOR, {withFileTypes: true}).filter((it) => it.isDirectory() && !it.name.startsWith(".")).map(({name}) => ({folder: name, ...JSON.parse(readFileSync(join(VENDOR, name, "PIN.json"), "utf8"))}));
test("the license list names the skill and every library, each with its version, its license, its source, and its full text", async () => {
  const html = pageFrom(MD), plain = html.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code)), rows = [...html.matchAll(/^<tr><th scope="row">([^<]+) <a href="([^"]+)">.+?<\/a><\/th><td>([^<]+)<\/td><td><button[^>]+>([^<]+)</gm)].map((it) => it.slice(1));
  assert.deepEqual(rows.toSorted(), [["D2 Workbench", "https://github.com/skovtunenko/d2-workbench", VERSION, "MIT"], ...libraries.map((it) => [it.name, `${it.source.repository}/tree/${it.source.commit}`, it.release ?? it.version, it.license])].toSorted());
  const texts = [join(SKILL, "LICENSE"), ...libraries.flatMap(({folder, files}) => Object.keys(files).filter((file) => /^(LICENSE|THIRD)/.test(file)).map((file) => join(VENDOR, folder, file)))];
  assert.ok(texts.length > libraries.length + 1, "D2 has its notices too");
  for (const file of texts) assert.equal(plain.split(readFileSync(file, "utf8").trim()).length, 2, `${file}: once in the page`);
  for (const text of ["https://github.com/d2lang/elk-go", "Source Sans Pro: Copyright", "Source Code Pro: Copyright", "Fuzzy Bubbles: Copyright"]) assert.ok(plain.includes(text), text);
  assert.equal(readFileSync(join(SKILL, "LICENSE"), "utf8"), readFileSync(join(ROOT, "LICENSE"), "utf8"));
  assert.equal(libraries.find((it) => it.folder === "d2").release, await withD2(async (d2) => (await d2.version()).replace(/^v/, "")), "the version of D2 in its PIN.json is that of the engine");
});

test("a page to publish in the browser", {timeout: 120_000, skip}, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "d2-publish-test-")), file = join(dir, "c.html"), url = pathToFileURL(file).href;
  writeFileSync(file, pageFrom(MD));
  const page = await open(url, dir, "globalThis.d2Studio && document.querySelector('#read figure img')", "1000,700"), {run, keys, send, until} = page;
  try {
    await t.test("it opens in Read, with its diagram drawn", async () => {
      assert.deepEqual(await run(`[document.getElementById("app").dataset.mode, document.getElementById("mode-read").ariaPressed, document.getElementById("stage").checkVisibility(), document.querySelectorAll("#read figure img").length]`), ["read", "true", false, 1]);
    });

    await t.test("a block of code has a copy button that the keyboard reaches, and says that it copied", async () => {
      await send("Emulation.setFocusEmulationEnabled", {enabled: true});
      assert.deepEqual(await run(`[...document.querySelectorAll("#read .copy")].map((it) => [it.textContent, it.ariaLabel.slice(0, 24)])`), [["Copy", "Copy the code: npm run a"], ["Copy", "Copy the code: echo long"]]);
      await run(`document.querySelector("#read .prose a").focus()`);
      for (let i = 0; i < 4 && !(await run(`document.activeElement.className === "copy"`)); i++) await keys("<Tab>");
      await keys("<CR>");
      assert.equal(await until(`document.getElementById("toast").className === "on" && document.getElementById("toast").textContent`), "Code copied");
      const neededOnlyToReadTheCopyBack = {permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"]};
      await send("Browser.grantPermissions", neededOnlyToReadTheCopyBack);
      assert.equal(await run("navigator.clipboard.readText()"), "npm run a\n  npm run b");
      assert.ok(await run(`(() => { const [pre, button] = [...document.querySelectorAll("#read .snippet")].at(-1).children; return pre.scrollWidth <= pre.clientWidth && pre.clientHeight > 60 && pre.getBoundingClientRect().right <= button.getBoundingClientRect().left; })()`), "a long line wraps beside the button");
      await run(`[...document.querySelectorAll("#read .copy")].at(-1).click()`);
      assert.equal(await until(`navigator.clipboard.readText().then((text) => text !== "npm run a\\n  npm run b" && text)`), LONG, "the copy of a wrapped line has no line break");
    });

    await t.test("the last line of the page opens the licenses, by mouse, by keyboard, and by name", async () => {
      const D2 = libraries.find((it) => it.folder === "d2").release, state = () => run(`[document.getElementById("licenses").open, document.activeElement.textContent.trim() || document.activeElement.ariaLabel]`);
      assert.deepEqual(await run(`(() => { const last = document.getElementById("read").lastElementChild; return [last.className, [...last.children].map((it) => it.textContent)]; })()`), ["made", [`Made with D2 Workbench ${VERSION}`, `D2 ${D2}`, "Licenses"]]);
      await run(`document.querySelector(".made button").focus()`);
      await keys("<CR>");
      assert.deepEqual(await state(), [true, "Close"]);
      const fromCloseToLicenseOfFirstRow = "<Tab><Tab>";
      await keys(`${fromCloseToLicenseOfFirstRow}<CR>`);
      assert.deepEqual(await run(`(() => { const button = document.activeElement, row = document.getElementById(button.getAttribute("aria-controls")); return [button.ariaLabel, button.ariaExpanded, row.checkVisibility(), row.textContent.includes("Permission is hereby granted")]; })()`), ["MIT, full text for D2 Workbench", "true", true, true]);
      await keys("<CR>");
      assert.equal(await run(`document.getElementById("license-skill").hidden`), true);
      await keys("<Esc>");
      assert.deepEqual(await state(), [false, "Licenses"], "the focus goes back to the line");
      await run(`document.getElementById("open-palette").focus(); document.getElementById("open-palette").click(); document.getElementById("palette-input").value = "licenses"; document.getElementById("palette-input").dispatchEvent(new Event("input")); void 0`);
      await keys("<CR>");
      assert.equal(await run(`document.getElementById("licenses").open`), true);
      await send("Emulation.setEmulatedMedia", {media: "print"});
      assert.deepEqual(await run(`[document.getElementById("app").checkVisibility(), document.getElementById("licenses").checkVisibility()]`), [false, true], "the open list prints alone");
      await send("Emulation.setEmulatedMedia", {media: ""});
      await run(`document.getElementById("licenses-close").click()`);
      assert.equal(await run(`document.getElementById("licenses").open`), false);
    });

    await t.test("the pages that a reader takes away say what the text says now", async () => {
      await run(`d2Studio.doc.prose[0] = "# New\\n\\nOther words.\\n\\n\`\`\`bash\\nx\\n\`\`\`\\n\\n## One\\n\\n"; d2Studio.doc.title = "New"; void 0`);
      for (const out of ["pageNow", "studioNow"]) assert.deepEqual(await run(`(async () => { const page = new DOMParser().parseFromString(await d2Studio.${out}(), "text/html"), meta = (name) => page.querySelector('meta[name="' + name + '"], meta[property="' + name + '"]').content;
        return [page.title, meta("og:title"), meta("description"), meta("og:description"), meta("generator"), page.querySelectorAll("#read .copy").length, page.querySelectorAll("#read .made button").length]; })()`), ["New", "New", "Other words.", "Other words.", `D2 Workbench ${VERSION}`, 0, 0], out);
      assert.match(await run("d2Studio.pageNow()"), /<footer class="made"/);
      const saved = await run("d2Studio.studioNow()");
      assert.match(saved, /<div id="loading"[^]+?<strong lang="en">New<\/strong><p lang="en">Other words\.<\/p>/);
      assert.deepEqual([dataOf(saved).open, /data-mode="(\w+)"/.exec(saved)[1], saved.includes("JavaScript is off in this browser")], ["read", "read", true]);
    });

    await t.test("a click on the diagram opens the studio", async () => {
      await run(`document.querySelector("#read figure button").click()`);
      assert.ok(await until(`document.getElementById("app").dataset.mode === "studio" && Boolean(document.querySelector("#pic [data-block]")) && document.getElementById("stage").checkVisibility()`));
      const {width, height} = await run(`(({width, height}) => ({width, height}))(document.querySelector("#pic svg").getBoundingClientRect())`);
      assert.ok(width > 100 && height > 20, `the diagram fits the sheet: ${width} x ${height}`);
    });

    await t.test("without JavaScript it shows only the text that asks for it", async () => {
      const comesWhileClockOfPageCannotRun = async (condition) => { while (!(await run(condition))); return true; };
      await send("Emulation.setScriptExecutionDisabled", {value: true});
      await send("Page.navigate", {url});
      assert.ok(await comesWhileClockOfPageCannotRun(`document.getElementById("no-script")?.checkVisibility()`));
      assert.deepEqual(await run(`[document.getElementById("no-script").innerText.replace(/\\s+/g, " "), [...document.body.children].filter((it) => it.localName !== "noscript" && it.checkVisibility() && it.innerText?.trim()).map((it) => it.id)]`),
        [`Orders & "bills" JavaScript is off in this browser. The page needs it to draw the diagrams. Turn JavaScript on, then reload the page. Licenses`, []]);
      await send("Page.navigate", {url: `${url}#licenses`});
      assert.ok(await comesWhileClockOfPageCannotRun(`document.getElementById("license-d2")?.checkVisibility()`), "the list needs no JavaScript");
    });
  } finally {
    await page.close();
    rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 100});
  }
});

test("a page that is still loading says so, and says when it cannot start", {timeout: 120_000, skip}, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "d2-loading-test-")), html = pageFrom(MD), half = html.length / 2, waiting = [];
  const answers = {
    "/slow": (response) => { response.write(html.slice(0, half)); waiting.push(() => response.end(html.slice(half))); },
    "/whole": (response) => response.end(html),
    "/short": (response) => response.end(html.slice(0, half)),
    "/broken": (response) => response.end(html.replace('<script type="text/plain" id="engine">', "$&throw new Error('no engine');")),
  };
  const server = createServer((request, response) => {
    response.writeHead(answers[request.url] ? 200 : 404, {"content-type": "text/html; charset=utf-8"});
    (answers[request.url] ?? (() => response.end()))(response);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const page = await open("about:blank", dir, "true", "1000,700"), {run, send, comes, passes} = page;
  const visit = (path) => { send("Page.navigate", {url: `http://127.0.0.1:${server.address().port}${path}`}).catch(() => {}); };
  const text = () => run(`document.getElementById("loading").innerText.replace(/\\s+/g, " ")`);
  try {
    await t.test("half of the download fills about half of the bar, and the editor stays hidden", async () => {
      visit("/slow");
      assert.ok(await comes(`document.querySelector("#loading progress")?.value > .3`));
      assert.ok(await run(`document.querySelector("#loading progress").value < .7`));
      assert.equal(await text(), `Orders & "bills" ${SUMMARY} Loading the diagram editor… The whole D2 engine comes with this page, so the first load takes a while.`);
      assert.equal(await run(`document.getElementById("mode-read").checkVisibility({visibilityProperty: true})`), false);
    });

    await t.test("a download that stands still offers a reload, and the page still starts when the rest comes", async () => {
      await passes(11_000);
      assert.ok(await comes(`document.querySelector("#loading button").checkVisibility()`));
      assert.match(await text(), /The download has stopped\. No data has come for 10 seconds\. .+ Reload the page$/);
      waiting.pop()();
      assert.ok(await comes(`Boolean(globalThis.d2Studio && document.querySelector("#read figure img"))`));
      assert.deepEqual(await run(`[document.getElementById("loading"), document.getElementById("mode-read").checkVisibility({visibilityProperty: true})]`), [null, true]);
    });

    await t.test("the page that a reader exports has the loading screen as it came", async () => {
      const screens = await run(`(async () => [await d2Studio.studioNow(), await (await fetch("/whole")).text()].map((source) => { const page = new DOMParser().parseFromString(source, "text/html"); return page.getElementById("loading").outerHTML + page.getElementById("loader").textContent; }))()`);
      assert.equal(screens[0], screens[1]);
    });

    await t.test("a page that ends too early, and one with a broken engine, say that they did not start", async () => {
      for (const [path, why] of [["/short", "The download ended before the end of the page."], ["/broken", "no engine"]]) {
        visit(path);
        assert.ok(await comes(`location.pathname === "${path}" && document.querySelector("#loading button")?.checkVisibility()`), path);
        assert.ok((await text()).endsWith(`The page did not start. ${why} Reload the page`), await text());
      }
    });
  } finally {
    await page.close();
    server.closeAllConnections();
    server.close();
    rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 100});
  }
});
