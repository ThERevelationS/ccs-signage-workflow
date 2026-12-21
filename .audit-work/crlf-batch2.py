import io, re, json

sig = json.load(io.open('.audit-work/sig-results.json', encoding='utf-8'))
green = {
 'validate-sales-uncertain-general-save.mjs','validate-sales-follow-up-save-recovery.mjs',
 'validate-sales-uncertain-workspace-transition.mjs','validate-sales-archive-offpage-recovery.mjs',
 'validate-sales-uncertain-reload-fence.mjs','validate-order-save-and-sync.mjs',
 'validate-ui-motion-foundation.mjs','validate-sales-dialog-workspace-isolation.mjs',
 'validate-sales-estimator-import-activity.mjs','validate-sales-filter-detail-isolation.mjs',
 'validate-sales-filter-editor-mobile.mjs','validate-sales-activity-timestamp-guard.mjs',
 'validate-order-request-types.mjs','validate-fleet-work-order-focus.mjs',
 'validate-order-import-ambiguous-matching.mjs','validate-sales-admin-pending-audit-review.mjs',
 'validate-sales-field-history-stage-timing.mjs','validate-sales-follow-up-completion-concurrency.mjs',
 'validate-sales-history-concurrent-pagination.mjs','validate-sales-history-finalization-retry.mjs',
 'validate-sales-history-long-lived-pending.mjs','validate-sales-opportunity-committed-history.mjs',
 'validate-sales-opportunity-history-pagination.mjs',
}
call_re = re.compile(r'readFileSync\((?:[^()]|\([^()]*\))*\)')
patched = []
for name in sig:
    if name in green:
        continue
    p = 'scripts/' + name
    try:
        s = io.open(p, encoding='utf-8', newline='').read()
    except FileNotFoundError:
        continue
    out = []
    last = 0
    n = 0
    for m in call_re.finditer(s):
        call = m.group(0)
        after = s[m.end():m.end()+12]
        is_source = ('src/' in call or 'base44/' in call) and re.search(r'\.(jsx|js|ts|mjs)["\']', call)
        already = after.lstrip().startswith('.replace')
        if is_source and not already:
            replacement = call + '.replace(/\\r\\n/g,"\\n")'
            n += 1
        else:
            replacement = call
        out.append(s[last:m.start()])
        out.append(replacement)
        last = m.end()
    out.append(s[last:])
    if n:
        io.open(p, 'w', encoding='utf-8', newline='').write(''.join(out))
        patched.append((name, n))
print('patched files:', len(patched))
for name, n in patched:
    print(' ', name.replace('validate-', '').replace('.mjs', ''), n)
