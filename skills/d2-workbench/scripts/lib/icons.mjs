// The icons of the studio, from Lucide: {symbol id: name of the Lucide icon}. Node only: the page build reads the vendored files and puts one sprite into the page.
// One more icon is one more entry here, its file in scripts/_vendor/lucide/icons/, and the hash of that file in PIN.json beside it.
import {readFileSync} from "node:fs";

export const ICONS = {
  // the sheet, the panels, and the Markdown tools
  "i-plus": "plus", "i-minus": "minus", "i-note": "message-square", "i-search": "search", "i-clock": "history", "i-warn": "triangle-alert", "i-undo": "undo-2",
  "i-forms": "layout-grid", "i-spark": "sparkles", "i-trash": "trash-2", "i-arrow": "arrow-right", "i-layers": "layers", "i-shape": "shapes", "i-line": "line-style",
  "i-left": "panel-left", "i-right": "panel-right", "i-x": "x", "i-out": "download", "i-rows": "panel-bottom", "i-lines": "spline", "i-map": "picture-in-picture-2",
  "i-port": "plug", "i-side": "align-start-vertical", "i-pen": "pencil",
  "i-md-bold": "bold", "i-md-italic": "italic", "i-md-strike": "strikethrough", "i-md-code": "code", "i-md-link": "link", "i-md-h1": "heading-1", "i-md-h2": "heading-2", "i-md-h3": "heading-3",
  "i-md-list": "list", "i-md-numbered": "list-ordered", "i-md-tasks": "list-todo", "i-md-quote": "text-quote", "i-md-block": "square-code", "i-md-table": "table", "i-md-divider": "separator-horizontal",
  // editor toolbar
  "i-redo": "redo-2", "i-split": "columns-2", "i-eye": "eye", "i-vim": "square-terminal", "i-keys": "keyboard", "i-more": "ellipsis", "i-down": "chevron-down", "i-full": "maximize-2",
  // save status
  "i-save": "save", "i-saved": "circle-check", "i-unsaved": "circle-dot", "i-busy": "loader-circle", "i-failed": "circle-alert",
  // export menu
  "i-copy": "copy", "i-check": "check", "i-image": "image", "i-file": "file-code", "i-share": "share-2",
  // notes with replies
  "i-notes": "messages-square", "i-reply": "reply", "i-note-add": "message-square-plus", "i-resolve": "check-check",
  // theme editor
  "i-theme": "palette", "i-sun": "sun", "i-moon": "moon", "i-pick": "pipette", "i-adjust": "sliders-horizontal", "i-type": "type", "i-reset": "rotate-ccw",
};

/** The text of one <svg> that shows nothing, with a <symbol> for each entry of `map`, {symbol id: Lucide name}. */
export function spriteOf(map = ICONS) {
  const symbols = Object.entries(map).map(([id, name]) => {
    const text = readFileSync(new URL(`../_vendor/lucide/icons/${name}.svg`, import.meta.url), "utf8"), inside = /<svg[^>]*>([\s\S]*)<\/svg>/.exec(text);
    if (!inside) throw new Error(`${name}.svg is not one <svg> element`);
    return `<symbol id="${id}" viewBox="0 0 24 24">${inside[1].replace(/\s*\n\s*/g, "")}</symbol>`;
  });
  return `<svg style="display:none">${symbols.join("")}</svg>`;
}
