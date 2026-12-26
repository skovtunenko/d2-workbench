# Vendored code

The scripts and the page of the skill run these files as they are, so the skill needs no installation and no network.

| Folder | Package | License | Source commit | Used by |
| --- | --- | --- | --- | --- |
| `d2/` | [`@d2lang/d2`](https://www.npmjs.com/package/@d2lang/d2) 0.5.0, which holds D2 0.12.0 (the browser build) | MPL-2.0 | `1e591cbba86e251ab8d4c9f40f316955e31ae2b8` | the scripts and the page: they compile, check, and draw the diagrams |
| `marked/` | [`marked`](https://www.npmjs.com/package/marked) 18.4.4 | MIT | `245f1bd3aed0286d8bcc881c2dce0e8a422790f8` | the scripts and the page: Markdown to HTML |
| `overtype/` | [`overtype`](https://www.npmjs.com/package/overtype) 2.9.0 | MIT | `3a231ff773f2b96fd5eb6fc2ea61bcec307634c6` | the page: the field of the Markdown editor |
| `codemirror-vim-core/` | [`@replit/codemirror-vim-core`](https://www.npmjs.com/package/@replit/codemirror-vim-core) 0.1.0 | MIT | `263bfbbd6a9b95d3e9c5c772df72358f301a791a` | the page: the Vim mode of the editors. It needs no CodeMirror |
| `highlightjs/` | [`@highlightjs/cdn-assets`](https://www.npmjs.com/package/@highlightjs/cdn-assets) 11.13.0 | BSD-3-Clause | `9c1c42cb7b52315e9910d601d8facf6ee2280aff` | the page: the colors of the code in Markdown and in block strings of D2 |
| `lucide/` | [`lucide-static`](https://www.npmjs.com/package/lucide-static) 1.96.0 | ISC | `92e9f3192b35c5ef10375626234e68bf29afde52` | the page build: the icons, as one sprite |

Each folder holds unchanged files of the npm package, the license of the package, and `PIN.json`. A library is pinned in two ways. The version, the hash of the package, and the hash of each file pin the bytes. The commit pins the source that the package was built from: read that commit to see the code, and compare two commits to see what an update changes. The commit is the one that the publisher names in the registry, else the one in the provenance statement of npm. The package of `codemirror-vim-core` names none; its commit was found by comparing `vim.js` with the repository.

## The D2 engine

`d2/` holds the engine in compiled form. Its source code is available under MPL-2.0 at <https://github.com/d2lang/d2>, at the commit in the table. The engine contains [elk-go](https://github.com/d2lang/elk-go), whose source code is available there under EPL-2.0; `go.mod` of that D2 commit names its version.

`d2/THIRD_PARTY_NOTICES.txt` is D2's own list of the code and the fonts inside the engine. It leaves out three fonts, all under the SIL Open Font License 1.1, whose text it has under "Noto Color Emoji":

- Source Sans Pro: Copyright 2010-2018 Adobe Systems Incorporated, with Reserved Font Name "Source"
- Source Code Pro: Copyright 2010-2020 Adobe Systems Incorporated, with Reserved Font Name "Source"
- Fuzzy Bubbles: Copyright 2005 [The Fuzzy Bubbles Project Authors](https://github.com/googlefonts/fuzzy-bubbles)

A page that `build` writes contains the engine, so it carries the licenses, these source locations, and these notices: the last line of the page opens them. That list comes from the `PIN.json` files.

## Changes

No patches: do not edit a file here. The maintainer's update tool writes these folders, and compares each file with its pin.
