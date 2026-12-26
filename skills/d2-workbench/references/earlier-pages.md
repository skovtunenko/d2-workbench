# Reviews and pages of earlier versions

Read this when a review names the skill d2 marginalia, when it names an element by `rid-…`, when a command prints "each diagram has its own look now", or when the diagrams of an unpacked page have settings blocks that your concept file does not have.

- **The old name.** A page built before the rename of 2026-12-24 calls this skill d2 marginalia in its review. The review has the same form: use it as any other.
- **Elements named `rid-…`.** A review from a page of an earlier version names an element by `rid-…`. That class is in the `.d2` file of the old build folder of that page. Move those diagrams into a concept file first, without the `...@_kit` import and the `class` tags, then revise.
- **Settings of the whole page.** An older page had one theme, one layout engine, and one `sketch` for all its diagrams. `unpack` writes them into the settings block of each diagram and prints nothing about it: these settings are not an edit of the reader. A concept file that still has `theme`, `layout`, or `sketch` between the `---` lines at its top stops `build`: move each value into the block of each diagram, as the message says.
