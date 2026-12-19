#!/bin/bash
for i in $(seq 1 18); do
  sleep 45
  out=$(MSYS_NO_PATHCONV=1 timeout 120 npx base44@latest api fetch POST /api/apps/68dfcc5e57bbbc35387da97c/deploy --body '{}' 2>&1)
  if echo "$out" | grep -q '"deployed_at"'; then
    echo "PUBLISHED on attempt $i:"
    echo "$out" | tail -1 | head -c 400
    exit 0
  fi
  msg=$(echo "$out" | grep -oE '"message":"[^"]*"' | head -1)
  echo "attempt $i: $msg"
done
echo "exhausted retries"
exit 1
