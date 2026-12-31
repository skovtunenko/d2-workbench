#!/usr/bin/env bash
#MISE description="Run the D2 Workbench tests"

set -euo pipefail

tests=build/d2-workbench/tests
# Three files have time budgets. They run after the others, one file at a time: beside the other Chrome tests a small CI runner fails a budget.
timed="$tests/vim.test.mjs $tests/md-pane.test.mjs $tests/d2-pane.test.mjs"
rest=$(ls "$tests"/*.test.mjs | grep -vE '/(vim|md-pane|d2-pane)\.test\.mjs$')
# shellcheck disable=SC2086  # the lists are paths without spaces
sh .mise/js.sh --test $rest site/build.test.mjs
# shellcheck disable=SC2086
sh .mise/js.sh --test --one-by-one $timed

sh .mise/js.sh .mise/scripts/check_plugins.mjs
