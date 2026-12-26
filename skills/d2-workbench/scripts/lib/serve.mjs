// The page of one concept file on this machine: it saves the reader's texts and comments, and it tells the page when the files change.
// It reads and writes only the concept file and its comments file.
import {randomBytes} from "node:crypto";
import {existsSync, readFileSync} from "node:fs";
import {createServer} from "node:http";
import {conceptText} from "../../assets/page-lib.js";
import {commentsFile, ConceptError, hashOf, inFormOf, isComment, mergeComments, nameOf, parseConcept, plain, readComments, writeAll, writeWhole} from "./concept.mjs";
import {iconsFor, mayUse} from "./d2-icons.mjs";
import {withD2} from "./engine.mjs";
import {dataFor, pageOf} from "./page.mjs";

const BODY_LIMIT = 4 * 1024 * 1024;

class Refusal extends Error { constructor(status, message) { super(message); this.status = status; } }

async function bodyOf(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw new Refusal(413, "the text is too large");
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")) ?? {}; } catch { throw new Refusal(400, "the request is not JSON"); }
}

/** Starts the server for `file` on 127.0.0.1; `port` 0 takes a free one. Resolves to {url, close}. The url holds a random token. */
export async function startServer(file, {port = 0} = {}) {
  const root = `/${randomBytes(16).toString("hex")}/`, notes = commentsFile(file), name = nameOf(file), pages = new Set();
  const read = () => ({text: readFileSync(file, "utf8"), notes: existsSync(notes) ? readFileSync(notes, "utf8") : ""});
  for (const it of parseConcept(read().text, name).misplaced) console.warn(`warning: ${file}:${it.line}: ${it.message}`);
  // the state of the two files, one half for each: "<concept file>-<comments file>"
  const revOf = ({text, notes}) => `${hashOf(text)}-${hashOf(notes)}`, rev = () => revOf(read());
  const seen = {rev: rev()};
  const tell = () => { for (const page of pages) page.write(`data: ${seen.rev}\n\n`); };
  const look = () => { try { const now = rev(); if (now !== seen.rev) { seen.rev = now; tell(); } } catch { /* the file is away for a moment while an editor saves it */ } };

  // the engine starts with the first diagram that can have an icon, and runs until the server stops
  let engine = null, stop;
  const stopped = new Promise((done) => { stop = done; });
  const icons = async (diagrams) => (diagrams.some(({source}) => mayUse(source)) ? iconsFor(await (engine ??= new Promise((up, fail) => { withD2((d2) => { up(d2); return stopped; }).catch(fail); })), diagrams) : {});
  const data = async () => { const now = read(), concept = parseConcept(now.text, name), comments = readComments(notes); return dataFor(concept, {name, comments, server: revOf(now), icons: await icons(concept.diagrams)}); };

  // the two handlers read, compare, and write without a pause, so two requests cannot mix
  function commentsWith(changes) {
    if (!Array.isArray(changes) || !changes.every((it) => it && [it.from, it.to].every((one) => one === null || isComment(one)) && (it.from ?? it.to))) throw new Refusal(400, "not a change of a comment");
    return `${JSON.stringify(mergeComments(readComments(notes), changes), null, 2)}\n`;
  }
  /** `changes` are those of the comments that go with this text only, as when a diagram leaves with its notes: the two files take both or none. */
  function save({rev, prose, sources, changes}) {
    const {text} = read(), {settings: {lang}, head} = parseConcept(text, name);
    if (![prose, sources].every((list) => Array.isArray(list) && list.every((it) => typeof it === "string")) || prose.length !== sources.length + 1) throw new Refusal(400, "not a page: it has one piece of text more than diagrams");
    if (String(rev).split("-")[0] !== hashOf(text)) throw new Refusal(409, "the file changed outside this page");
    const next = conceptText({lang, prose, diagrams: sources.map((source) => ({source})), built: {head}});
    // the file must give the same page back
    const back = parseConcept(next, name), same = (a, b) => a.length === b.length && a.every((text, n) => text === b[n]);
    if (!same(back.prose, prose)) throw new Refusal(400, "a code block in the text is not closed, or a diagram stands inside one");
    const comments = changes && commentsWith(changes); // it can refuse too: before the first file is written
    writeAll([...(comments ? [[notes, comments]] : []), ...(next !== plain(text) ? [[file, inFormOf(text, next)]] : [])]);
  }
  const comment = ({changes}) => writeWhole(notes, commentsWith(changes));

  const server = createServer(async (request, response) => {
    const reply = (status, type, body) => {
      response.writeHead(status, {"content-type": type, "cache-control": "no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff", "x-frame-options": "DENY"});
      response.end(body);
    };
    const json = (status, body) => reply(status, "application/json", JSON.stringify(body));
    try {
      const own = server.address().port, {host} = request.headers, {pathname} = new URL(request.url, "http://localhost");
      // a foreign Host is a name that another site points to this machine
      if (![`127.0.0.1:${own}`, `localhost:${own}`].includes(host) || !pathname.startsWith(root)) return json(403, {error: "open the address that the skill printed"});
      const call = `${request.method} ${pathname.slice(root.length)}`;
      if (call === "GET ") return reply(200, "text/html; charset=utf-8", pageOf(await data()));
      if (call === "GET data") return json(200, await data());
      if (call === "GET events") {
        response.writeHead(200, {"content-type": "text/event-stream", "cache-control": "no-store"});
        pages.add(response);
        look(); // with an old rev a fresh page would reload again and again
        response.write(`data: ${seen.rev}\n\n`);
        return response.on("close", () => pages.delete(response));
      }
      const act = {"POST save": save, "POST comment": comment}[call];
      if (!act) return json(404, {error: "no such address"});
      const body = await bodyOf(request), was = rev().split("-");
      act(body);
      seen.rev = rev();
      // a half that changed outside before this request keeps the page's old value: the page still has to show that change
      const now = String(body.rev).split("-").map((half, n) => (half === was[n] ? seen.rev.split("-")[n] : half)).join("-");
      json(200, {rev: now, ...(act === save && {icons: await icons(body.sources.map((source) => ({source})))})});
      tell();
    } catch (error) {
      if (!(error instanceof Refusal || error instanceof ConceptError)) console.error(error);
      if (!response.headersSent) json(error.status ?? (error instanceof ConceptError ? 400 : 500), {error: error.message}); else response.end();
    }
  });
  await new Promise((done, fail) => server.once("error", fail).listen(port, "127.0.0.1", done));
  // two small files once a second: fs.watch misses a file that an editor puts in the place of the old one
  const timer = setInterval(() => { if (pages.size) look(); }, 1000);
  return {
    url: `http://127.0.0.1:${server.address().port}${root}`,
    close: () => new Promise((done) => { clearInterval(timer); stop(); for (const page of pages) page.end(); server.close(done); server.closeAllConnections?.(); }),
  };
}
