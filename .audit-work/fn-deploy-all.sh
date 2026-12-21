#!/bin/bash
cd /d/DevinProjects/ccs-deploy-tip
while read fn; do
  out=$(timeout 180 npx base44@latest functions deploy "$fn" --app-id 68dfcc5e57bbbc35387da97c --json 2>&1 | tail -1)
  echo "$fn :: $out"
done < .audit-work/fn-deploy-list.txt
echo "FN-DEPLOY-ALL-DONE"
