#!/usr/bin/env bash
#MISE description="Build the D2 Workbench website into _site/"

set -euo pipefail

# _site/ is generated and gitignored; a fresh build leaves no stale page.
rm -rf _site
sh .mise/js.sh site/build.mjs site/index.md skills/d2-workbench _site/index.html
