# D2 Workbench

[![check](https://github.com/skovtunenko/d2-workbench/actions/workflows/check.yml/badge.svg?event=pull_request)](https://github.com/skovtunenko/d2-workbench/actions/workflows/check.yml?query=event%3Apull_request)
[![release](https://img.shields.io/github/v/release/skovtunenko/d2-workbench?sort=date)](https://github.com/skovtunenko/d2-workbench/releases/latest)
[![runtime](https://img.shields.io/badge/runtime-Bun%20or%20Node.js-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![license](https://img.shields.io/github/license/skovtunenko/d2-workbench)](https://github.com/skovtunenko/d2-workbench/blob/main/LICENSE)

D2 Workbench is a visual editor for [D2](https://d2lang.com/) diagrams, and an
agent skill that explains an article, a codebase, or a topic with them.

The editor is one HTML page that works offline: draw with the mouse, change
the D2 text, and leave notes.
[The website](https://skovtunenko.github.io/d2-workbench/) is such a page:
click a diagram to edit it.

## A concept file

Your agent writes a concept file: Markdown with `d2` blocks.

````markdown
---
lang: en
---

# How a cache stampede starts

One key expires, and each client asks the database for it.

## What happens when the key expires

```d2
vars: {
  d2-config: {
    layout-engine: tala
    theme: 0
  }
}
direction: right

clients: "1000 clients"
cache: Cache {tooltip: "The key expired a moment ago"}
db: Database {shape: cylinder}

clients -> cache: "all miss"
cache -> db: "1000 equal queries" {style.stroke-width: 4}
```

## Sources

- [Title](https://example.com/), read 2026-12-23
````

Each diagram names its own theme, and TALA places the blocks. The built page
opens as text to read, or in the editor (the studio) when the
file says `open: studio`. The build stops on a block that appears only in an
arrow: that is often a typo.
[The examples](https://github.com/skovtunenko/d2-workbench/tree/main/skills/d2-workbench/examples)
show each kind of diagram.

## Install

Run the block for your tool: [skills CLI](https://skills.sh/),
[kasetto](https://kasetto.dev/), or the plugin for
[Claude Code](https://code.claude.com/docs/en/discover-plugins) or
[Codex](https://developers.openai.com/codex/plugins). The agent builds pages
with Bun or Node.js and no network; a built page needs only a browser.

```bash
# skills CLI (skills.sh): installs into the current project
npx skills add skovtunenko/d2-workbench

# kasetto: kasetto.yaml names your agent, claude-code or codex; --project, because the default scope is global
test -f kasetto.yaml || echo "agent: claude-code" > kasetto.yaml
kst add https://github.com/skovtunenko/d2-workbench --skill d2-workbench --project

# Claude Code plugin: this repository is its own marketplace
claude plugin marketplace add skovtunenko/d2-workbench
claude plugin install d2-workbench@d2-workbench

# Codex plugin: the repository is its marketplace too
codex plugin marketplace add skovtunenko/d2-workbench
codex plugin add d2-workbench@d2-workbench
```

To update the plugin:

```bash
# Claude Code: refresh the marketplace, then update the plugin
claude plugin marketplace update d2-workbench
claude plugin update d2-workbench@d2-workbench

# Codex
codex plugin marketplace upgrade d2-workbench
```

A new or updated plugin loads in the agent's next session.

By hand: copy `skills/d2-workbench` into the skills folder of your agent.

## Use it through your agent

Say "use d2 workbench" and what you want. The skill picks the mode.

| You ask | You get |
| --- | --- |
| to explain an article, a codebase, or a topic | a concept file and its page |
| to convert a Mermaid, PlantUML, or draw.io diagram, or to rework a D2 file from elsewhere | a new `.d2` file, or a page |
| to apply a reader's notes, or the changes in a page that a reader sent back | a plan with one line for each note, then the changed page |
| to draw while the agent works | a local address; your edits and notes go to the files |
| to check a D2 file | the findings with their lines; the file stays as it is |
| to tidy a D2 file | the same file in D2's standard form |
| for pictures | SVG, PNG, PDF, or GIF files |

## Use it without an agent

`M` stands for
`skills/d2-workbench/scripts/run.sh skills/d2-workbench/scripts/workbench.mjs`.

| Command | Result |
| --- | --- |
| `M build <file>` | checks each diagram and writes the page |
| `M check <file>` | the checks of `build`, and no page |
| `M fmt <file>` | the D2 text in the standard form |
| `M look <page.html>` | a PNG of each diagram, as the page draws it |
| `M export <file or page.html> --format svg\|png\|pdf\|gif` | one file for each diagram and board; `gif` also needs `--animate <ms>` |
| `M serve <concept.md>` | the page on this machine; edits go to the files |
| `M unpack <page.html>` | the Markdown and the notes from a page |
| `M icons <word>` | the addresses of D2's icons with the word in their path, for `icon: <address>` |

`<file>` is a concept file (`.md`) or one diagram (`.d2`). `look`, PNG, PDF,
and GIF need Chrome; GIF also needs `ffmpeg`. Exit codes: `0` done; `1` an
error in the files, or neither Bun nor Node.js; `2` a wrong command, or no
Chrome or `ffmpeg`. `M --help` lists all options.

## Repository layout

```text
skills/d2-workbench/   the skill: SKILL.md, scripts, references, assets, examples
skills/                the plugin: the skill, and a plugin manifest for Claude Code and for Codex
build/d2-workbench/    tests, and the workflow of the skill as a SkillFlow file
site/                  the website: a concept file, and a script that adds the examples and builds it
.claude-plugin/        plugin marketplace for Claude Code
.agents/plugins/       plugin marketplace for Codex
```

This repository receives releases from a private source repository, and each
release replaces every file. Send a change as an issue or a pull request, and
the maintainer applies it in the source.
A release has a calendar version, `vYYYY.MDD.N`, equal to the version of the
skill. `v2027.105.2` is the second version of January 5, 2027.

## Development

With [mise](https://mise.jdx.dev/), which installs Bun:

```bash
mise run check   # run the tests
mise run site    # build the website into _site/
```

The browser tests need Chrome. Without Chrome they are skipped, except in
CI or with `BROWSER_TESTS=required`.

## Icons

The skill holds 1479 icons of [D2's icon sheet](https://icons.d2lang.com/), so
a page shows its icons without a network. The icons of AWS, Microsoft Azure,
Google Cloud, and other vendors belong to their owners and are their
trademarks. The sheet names no license, and the MIT license of this skill does
not cover the icons: see
[the notice](https://github.com/skovtunenko/d2-workbench/blob/main/skills/d2-workbench/scripts/_icons/NOTICE.md).

## D2 and licenses

Terrastruct is the original author of D2, and the copyright holder in its
license. This project is not affiliated with or endorsed by Terrastruct or the
D2 project.

The skill has the
[MIT license](https://github.com/skovtunenko/d2-workbench/blob/main/LICENSE).
It holds the D2 engine (MPL-2.0) and five other libraries, unchanged.
[The list of libraries](https://github.com/skovtunenko/d2-workbench/blob/main/skills/d2-workbench/scripts/_vendor/README.md)
has their licenses and sources. Each built page carries them too.
