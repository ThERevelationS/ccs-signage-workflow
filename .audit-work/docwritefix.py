import io
p = 'scripts/test-permitting-documents-browser.mjs'
s = io.open(p, encoding='utf-8').read()
# The gateway write path: staffEntities.X.create routes through invoke('staffEntityWrite').
# The mock throws for any invoke that isn't staffDataRead/getPermittingSourceTextPages —
# add write support for PermittingWorkflowDraft alongside the existing create mock.
anchor = "if(name!=='getPermittingSourceTextPages'){window.fixture.calls++;throw Error('No provider calls allowed');}"
n = s.count(anchor)
print('invoke-guard count:', n)
assert n == 1
write_branch = "if(name==='staffEntityWrite'){const ent=payload&&payload.entity,op=payload&&payload.op||payload&&payload.action;if(ent==='PermittingWorkflowDraft'&&(op==='create'||payload&&payload.data)){const row=payload.data||payload.record||{};window.fixture.draftCreates.push(row);return{record:{id:'synthetic-draft',...row},id:'synthetic-draft',...row};}return{record:null};}"
s = s.replace(anchor, write_branch + anchor, 1)
io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('write branch added')
