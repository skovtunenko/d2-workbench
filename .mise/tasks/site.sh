#!/usr/bin/env bash
#MISE description="Build the D2 Workbench website into _site/"

set -euo pipefail

# The website is one page that the skill builds from site/index.md, so it has no design of its own.
# site/build.mjs puts the examples that site/index.md names into it.
# _site/ is generated and gitignored; a fresh build leaves no stale page.
rm -rf _site
node site/build.mjs site/index.md skills/d2-workbench _site/index.html
