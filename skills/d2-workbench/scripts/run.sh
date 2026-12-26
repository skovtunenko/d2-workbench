#!/bin/sh
set -eu

# One runtime decision for every skill command. A working Bun wins; Node is
# only the fallback. Checking `bun -v` (rather than merely finding a binary)
# also rejects a broken Bun installation.
if bun -v >/dev/null 2>&1; then
  runtime=bun
elif node --version >/dev/null 2>&1; then
  runtime=node
else
  echo "d2-workbench: Bun and Node are unavailable; install Bun or Node and retry" >&2
  exit 1
fi

if [ "${1:-}" = "--test" ]; then
  shift
  if [ "$runtime" = bun ]; then
    exec bun test "$@"
  fi
  exec node --test "$@"
fi

exec "$runtime" "$@"
