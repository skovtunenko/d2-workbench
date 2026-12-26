// The D2 engine for Bun and Node.js: the same browser files that the page holds, so the build and the page draw the same picture.
import {readFileSync} from "node:fs";
import {Worker as Thread} from "node:worker_threads";

const FOLDER = new URL("../_vendor/d2/", import.meta.url);
// the worker file speaks to a browser's worker scope; these lines give it one over a Node.js thread
const SCOPE = `import {parentPort} from "node:worker_threads";
globalThis.self = globalThis;
globalThis.postMessage = (data) => parentPort.postMessage(data);
// the engine writes each warning to the console when it compiles and again when it draws, with the line of the block; validate gives the same ones, and the build prints those with the line of the file
const {warn} = console;
console.warn = (text, ...more) => { if (!/^index:[0-9]+:/.test(text)) warn(text, ...more); };
parentPort.on("message", (data) => globalThis.onmessage({data}));
`;

class BrowserWorker {
  constructor() {
    this.thread = new Thread(new URL("data:text/javascript," + encodeURIComponent(SCOPE + readFileSync(new URL("worker.js", FOLDER), "utf8"))));
    this.thread.on("message", (data) => this.onmessage({data}));
    this.thread.on("error", (error) => this.onerror(error));
  }
  postMessage(message) { this.thread.postMessage(message); }
  terminate() { return this.thread.terminate(); }
}

/** Runs `work(d2)` and stops the engine after it. */
export async function withD2(work) {
  const native = globalThis.Worker;
  globalThis.Worker = BrowserWorker; // index.js makes its worker with this name while it starts
  try {
    const {D2} = await import(new URL("index.js", FOLDER).href), d2 = new D2({workerURL: "worker.js"});
    try {
      await d2.version();
      globalThis.Worker = native;
      return await work(d2);
    } finally { await d2.dispose(); }
  } finally { globalThis.Worker = native; }
}
