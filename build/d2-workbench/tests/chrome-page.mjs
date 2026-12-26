// Chrome for the tests, the parts of the skill's page, and one page in headless Chrome that real keys drive over the DevTools protocol.
// D2_WORKBENCH_BROWSER=required (the default when CI is set) runs the tests in Chrome also where Chrome cannot start, and they fail there;
// D2_WORKBENCH_BROWSER=optional (the default elsewhere) skips them and says why.
import {spawn, spawnSync} from "node:child_process";
import {mkdtempSync, readFileSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {skillUrl} from "./skill-path.mjs";
const {findChrome} = await import(skillUrl("scripts/lib/chrome.mjs"));

export const chrome = findChrome();
/** Whether Chrome starts here: a sandbox lets it be found and stops it. */
function starts() {
  const folder = mkdtempSync(join(tmpdir(), "d2-chrome-test-"));
  try { return spawnSync(chrome, ["--headless=new", "--disable-gpu", "--no-first-run", `--user-data-dir=${folder}`, "--dump-dom", "data:text/html,<p>up"], {encoding: "utf8", timeout: 30_000, killSignal: "SIGKILL"}).stdout?.includes("<p>up"); } finally { rmSync(folder, {recursive: true, force: true, maxRetries: 5, retryDelay: 100}); }
}
const REQUIRED = (process.env.D2_WORKBENCH_BROWSER ?? (process.env.CI ? "required" : "optional")) === "required";
/** Why Chrome does not run here, or false. */
export const missing = !chrome ? "no Chrome found; set CHROME_BIN to its path" : starts() ? false : "Chrome does not start here, as in a sandbox";
/** The `skip` of a test that needs Chrome: false, or the reason. */
export const skip = REQUIRED ? false : missing;
/** The address and the text of a file of the skill's page: a module of assets/, or `vendor/<library>/<file>`. */
export const fileOf = (file) => new URL(skillUrl(`${file.startsWith("vendor/") ? "scripts/_" : "assets/"}${file}`));
export const own = (file) => readFileSync(fileOf(file), "utf8");
const NAMED = {Esc: ["Escape", 27], CR: ["Enter", 13, "\r"], Tab: ["Tab", 9], BS: ["Backspace", 8], Del: ["Delete", 46], Left: ["ArrowLeft", 37], Down: ["ArrowDown", 40]};
/** Opens an address and waits until `ready` holds there. `run(js)` gives the value; `keys(text)` presses keys as Vim writes them: <Esc>, <C-r>, and <D-z> or <D-S-z> with ⌘. `still()` waits for the end of a view transition: until then the page takes no press, and `elementFromPoint` gives only the root. `folder` gets the browser's profile. Motion is on whatever the system asks for; a test of less motion sets `Emulation.setEmulatedMedia`. */
export async function open(url, folder, ready, size = "1000,500") {
  const browser = spawn(chrome, ["--headless=new", "--disable-gpu", "--disable-extensions", "--no-first-run", "--force-prefers-no-reduced-motion", `--user-data-dir=${join(folder, "profile")}`, `--window-size=${size}`, "--remote-debugging-pipe", "about:blank"], {stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"]});
  const waiting = new Map();
  let text = "", last = 0, session;
  browser.stdio[4].setEncoding("utf8").on("data", (chunk) => {
    const whole = (text + chunk).split("\0");
    text = whole.pop();
    for (const {id, result, error} of whole.map((one) => JSON.parse(one))) { waiting.get(id)?.[error ? 1 : 0](error ? new Error(error.message) : result); waiting.delete(id); }
  });
  const send = (method, params = {}) => new Promise((...both) => { waiting.set(++last, both); browser.stdio[3].write(`${JSON.stringify({id: last, method, params, ...(session && {sessionId: session})})}\0`); });
  browser.on("exit", () => { for (const [, fail] of waiting.values()) fail(new Error("Chrome ended")); });
  const {targetInfos} = await send("Target.getTargets");
  session = (await send("Target.attachToTarget", {targetId: targetInfos.find((one) => one.type === "page").targetId, flatten: true})).sessionId;
  const run = async (expression) => {
    const {result, exceptionDetails} = await send("Runtime.evaluate", {expression, returnByValue: true, awaitPromise: true});
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const keys = async (typed) => {
    for (const [token] of typed.matchAll(/<[\w-]+\[?>|./gsu)) {
      const [, mods = "", name] = /^<((?:[CDS]-)*)(\w+|\[)>$/.exec(token) ?? [], [key, code, letters = ""] = NAMED[name] ?? [name ?? token, 0, mods ? "" : token];
      const press = {key, windowsVirtualKeyCode: code || (/\w/.test(key) ? key.toUpperCase().charCodeAt(0) : 0), modifiers: (mods.includes("C") ? 2 : 0) + (mods.includes("D") ? 4 : 0) + (mods.includes("S") ? 8 : 0)};
      await send("Input.dispatchKeyEvent", {type: letters && !mods ? "keyDown" : "rawKeyDown", text: mods ? "" : letters, ...press});
      await send("Input.dispatchKeyEvent", {type: "keyUp", ...press});
    }
  };
  const go = async (to) => {
    await send("Page.navigate", {url: to});
    for (let i = 0; i < 400 && !(await run(`Boolean(${ready})`).catch(() => false)); i++) await new Promise((done) => setTimeout(done, 50));
  };
  const still = () => run("(async () => { while (document.activeViewTransition) await new Promise(requestAnimationFrame); })()");
  await go(url);
  return {run, keys, send, go, still, close: () => new Promise((done) => { browser.on("exit", done); browser.kill(); })};
}
