// The text field of the studio's Markdown editor: OverType, a real <textarea> with transparent letters over a styled copy of its text.
// The studio keeps its own toolbar, keys, and list rules, so OverType only paints here: it gets no key and no paste.
// Loaded by import(): no static import. OverType comes from overtype.min.js (`globalThis.OverType` after its import),
// hljs from core.min.js with its languages registered.

// The colors of the page. OverType writes them as variables on its own container (--h1, --code, …), so the names of the page stay as they are.
const quiet = "color-mix(in oklab, var(--ink) 55%, var(--bg))", tint = "color-mix(in oklab, var(--ink) 6%, var(--bg))";
const COLORS = {bgPrimary: "transparent", bgSecondary: "transparent", text: "var(--ink)", h1: "var(--accent)", h2: "var(--accent)", h3: "var(--accent)", strong: "var(--ink)", em: "var(--ink)", del: "var(--soft)", link: "var(--accent)",
  code: "var(--string)", codeBg: tint, blockquote: "var(--soft)", hr: "var(--soft)", syntaxMarker: quiet, listMarker: "var(--accent)", rawLine: "var(--ink)", cursor: "var(--accent)", selection: "color-mix(in oklab, var(--accent) 24%, transparent)", placeholder: "var(--soft)"};
// The letters of the copy stand where the text field has them only when both wrap alike: a page rule for h1 or code must not reach the copy.
const STYLE = `.md-pane, .md-pane > .field { width: 100%; height: 100%; min-width: 0; min-height: 0; }
.md-pane .overtype-preview * { text-wrap: inherit !important; hyphens: manual !important; word-break: inherit !important; overflow-wrap: inherit !important; font-variant: inherit !important; font-feature-settings: inherit !important; font-kerning: inherit !important; word-spacing: inherit !important; min-width: 0 !important; max-width: none !important; }
.md-pane .overtype-preview .syntax-marker { opacity: 1 !important; }
.md-pane .overtype-preview pre code { color: var(--ink) !important; }
.md-pane .overtype-preview pre { border-radius: 0 !important; }
.md-pane :is(.hljs-comment, .hljs-quote, .hljs-meta) { color: var(--soft); }
.md-pane :is(.hljs-keyword, .hljs-built_in, .hljs-type, .hljs-literal, .hljs-number, .hljs-section, .hljs-selector-tag, .hljs-tag, .hljs-name) { color: var(--accent); }
.md-pane :is(.hljs-string, .hljs-regexp, .hljs-attr, .hljs-symbol, .hljs-addition, .hljs-template-tag) { color: var(--string); }`;

/**
 * A Markdown text field in `parent`, as large as `parent`. `change(text)` is called once for each new text that the reader or a tool makes.
 * The host sets the inner space with the variable --md-pad (24px 40px without it), the size of the letters with --md-size (14px) and the `lang` on `parent`, never on the text field alone: both layers need the same line breaks.
 */
export function mdPane(parent, text, {OverType, hljs, change}) {
  const pane = document.createElement("div"), field = document.createElement("div"), style = document.createElement("style");
  pane.className = "md-pane";
  field.className = "field";
  style.textContent = STYLE;
  pane.append(style, field);
  parent.append(pane);
  const colorCode = (code, lang) => {
    if (!hljs?.getLanguage(lang)) return ""; // OverType then shows the code without colors
    const {value} = hljs.highlight(code, {language: lang, ignoreIllegals: true});
    return code.endsWith("\n") ? `${value}\u200b` : value; // an empty last line has no height in a <pre>, and the text under it would stand one line too high
  };
  const [editor] = new OverType(field, {
    value: text, toolbar: false, smartLists: false, linkPaste: false, theme: {name: "studio", colors: COLORS}, codeHighlighter: colorCode,
    fontSize: "var(--md-size, 14px)", lineHeight: "24px", fontFamily: "var(--mono, ui-monospace, Menlo, Consolas, monospace)", padding: "var(--md-pad, 24px 40px)",
    placeholder: "Write here. Markdown works: # heading, **bold**, - item", textareaProps: {"aria-label": "Text as Markdown"},
  });
  editor.handleKeydown = () => {}; // Tab, Enter, and the ⌘ shortcuts of OverType: the studio has its own for each
  editor.linkTooltip.destroy(); // a box over the text at each link; the page beside the text shows the links
  editor.linkTooltip = null;
  const {textarea} = editor;
  let last = textarea.value;
  const typed = (event) => {
    if (!event.bubbles) editor.updatePreview(); // OverType listens on the document, and typeIn of the studio sends an event that stays here
    if (textarea.value !== last) change?.(last = textarea.value);
  };
  textarea.addEventListener("input", typed);
  return {
    textarea,
    value: () => textarea.value,
    /** Another text, without a call of `change`. The browser's Undo starts again. */
    set(next) { textarea.value = next; last = textarea.value; textarea.dispatchEvent(new Event("input", {bubbles: true})); },
    focus: () => textarea.focus({preventScroll: true}),
    destroy() { textarea.removeEventListener("input", typed); editor.destroy(); pane.remove(); },
  };
}
