#!/bin/bash
pass=0; fail=0; failed_list=""
for f in scripts/test-*.mjs; do
  if node "$f" > /dev/null 2>&1; then
    pass=$((pass+1))
  else
    fail=$((fail+1)); failed_list="$failed_list $f"
  fi
done
echo "SUITES: pass=$pass fail=$fail"
[ -n "$failed_list" ] && echo "FAILED:$failed_list"
