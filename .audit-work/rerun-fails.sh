#!/bin/bash
run_one() {
  f="$1"
  out=.audit-work/suite-results/$(basename "$f" .mjs).txt
  if timeout 180 node "$f" > "$out" 2>&1; then echo "PASS $f"; else echo "FAIL $f"; fi
}
export -f run_one
cat .audit-work/refail-list.txt | xargs -P 5 -I {} bash -c 'run_one "$@"' _ {} > .audit-work/suite-verdicts2.txt 2>&1
echo "RERUN DONE: pass=$(grep -c '^PASS' .audit-work/suite-verdicts2.txt) fail=$(grep -c '^FAIL' .audit-work/suite-verdicts2.txt)"
