#!/usr/bin/env bash
#MISE description="Run the D2 Workbench tests; CHECK_PART=2/6 runs the second of six parts, one file at a time"

set -euo pipefail

tests=build/d2-workbench/tests
if [ "${CHECK_PART:-1/1}" != 1/1 ]; then
  files=$(ls "$tests"/*.test.mjs site/build.test.mjs | awk -v part="${CHECK_PART%/*}" -v parts="${CHECK_PART#*/}" 'NR % parts == part % parts')
  # shellcheck disable=SC2086
  sh .mise/js.sh --test --one-by-one $files
  exec sh .mise/js.sh .mise/scripts/check_plugins.mjs
fi
# Three files have time budgets. They run after the others, one file at a time: beside the other Chrome tests a small CI runner fails a budget.
timed="$tests/vim.test.mjs $tests/md-pane.test.mjs $tests/d2-pane.test.mjs"
rest=$(ls "$tests"/*.test.mjs | grep -vE '/(vim|md-pane|d2-pane)\.test\.mjs$')
# shellcheck disable=SC2086  # the lists are paths without spaces
sh .mise/js.sh --test $rest site/build.test.mjs
# shellcheck disable=SC2086
sh .mise/js.sh --test --one-by-one $timed

sh .mise/js.sh .mise/scripts/check_plugins.mjs
