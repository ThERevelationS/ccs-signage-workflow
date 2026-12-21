#!/bin/bash
cd /d/DevinProjects/ccs-deploy-tip
KNOWN_GREEN="focus-layout|permitting-documents|permitting-source-navigation|permitting-office-response-handoff|permitting-workflow-review-packet|sips-checklist-reload-focus|mmm-board|permitting-workflow-planning-review|permitting-workflow-source-evidence|permitting-workflow-draft|permitting-draft-follow-up|permitting-draft-library|permitting-draft-revision|permitting-external-referral|permitting-scan-activity|permitting-requirements|permitting-source-review|permitting-office-response|permitting-electrical-inquiry|permitting-electrical-identity"
ls scripts/test-*-browser.mjs | sed 's|scripts/test-||;s|-browser.mjs||' | grep -vE "^($KNOWN_GREEN)$" | while read name; do
  echo "scripts/test-${name}-browser.mjs $name"
done | xargs -P 4 -n 2 bash -c '
  name=$1
  log=.audit-work/sweep-full/${name}.log
  if timeout 420 node "$0" >"$log" 2>&1; then
    echo "PASS $name" >> .audit-work/sweep-full/results.txt
  else
    echo "FAIL $name" >> .audit-work/sweep-full/results.txt
  fi
'
echo SWEEP-DONE >> .audit-work/sweep-full/results.txt
