#!/bin/bash
pass=0; fail=0; failed_list=""
for f in scripts/test-*estimate*.mjs scripts/test-*builder*.mjs scripts/test-*foundation*.mjs scripts/test-*estimator*.mjs scripts/test-copy-estimate*.mjs scripts/test-blank-product*.mjs scripts/test-pricing-wire*.mjs scripts/test-scenario-matrix*.mjs; do
  [ -f "$f" ] || continue
  if node "$f" > /dev/null 2>&1; then
    pass=$((pass+1))
  else
    fail=$((fail+1)); failed_list="$failed_list $f"
  fi
done
echo "ESTIMATOR SUITES: pass=$pass fail=$fail"
[ -n "$failed_list" ] && echo "FAILED:$failed_list"
