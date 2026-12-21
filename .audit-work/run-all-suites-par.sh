#!/bin/bash
# Parallel re-audit: 6-way, 90s per-test timeout, results per-file.
mkdir -p .audit-work/suite-results
rm -f .audit-work/suite-results/*.txt 2>/dev/null
run_one() {
  f="$1"
  out=.audit-work/suite-results/$(basename "$f" .mjs).txt
  if timeout 90 node "$f" > "$out" 2>&1; then echo "PASS $f"; else echo "FAIL $f"; fi
}
export -f run_one
ls scripts/test-*.mjs | xargs -P 6 -I {} bash -c 'run_one "$@"' _ {} > .audit-work/suite-verdicts.txt 2>&1
echo "DONE: pass=$(grep -c '^PASS' .audit-work/suite-verdicts.txt) fail=$(grep -c '^FAIL' .audit-work/suite-verdicts.txt)"
grep '^FAIL' .audit-work/suite-verdicts.txt | head -40
