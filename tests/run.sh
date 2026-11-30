#!/usr/bin/env bash
# Runs every page test against the given page (default ../index.html). Fails on the first failing test.
set -e
cd "$(dirname "$0")"
page="${1:-../index.html}"
for t in smoke.js behaviour.js; do
  echo "== $t"
  out=$(node "$t" "$page" 2>&1) || rc=$?
  echo "$out"
  if [ -n "${rc:-}" ] || echo "$out" | grep -q "^FAIL"; then echo "FAILED: $t"; exit 1; fi
  echo "$out" | tail -1 | grep -q "NO ERRORS"
done
