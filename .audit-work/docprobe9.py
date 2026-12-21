import io, re
src = 'scripts/test-permitting-documents-browser.mjs'
dst = '.audit-work/probe-doc9.mjs'
s = io.open(src, encoding='utf-8').read()

# 1. After the vite server creation lines, inject: write an instrumented copy of ElectricalResearchTasks and alias it.
# Find the aliases array construction in the harness — it pushes entries into `aliases`.
# Simplest injection point: right before `vite=await createServer` add instrumentation writes + alias push.
anchor = 'vite=await createServer('
idx = s.find(anchor)
print('vite anchor:', idx > 0)
inject = '''await writeFile(path.join(scratch,'ElectricalResearchTasks.jsx'),(await import('node:fs/promises')).readFile(path.join(repoRoot,'src/components/permitting/ElectricalResearchTasks.jsx'),'utf8').then(t=>t.replace('onClick={() => onPreviewWorkflow?.()}', 'onClick={() => { console.log("PREVIEWCLICK prop=" + typeof onPreviewWorkflow); onPreviewWorkflow?.(); }').replace("import OfficeResearchResponses from './OfficeResearchResponses.jsx';", "import OfficeResearchResponses from '/@fs" + "'")).catch(()=>'export default function(){return null}'));
'''
# that replace chain is getting complicated — simpler: write a wrapper module that re-exports with instrumentation
inject = '''await writeFile(path.join(scratch,'ERTInstr.jsx'),`import React from 'react';
import RealERT from '/@fs/${repoRoot}/src/components/permitting/ElectricalResearchTasks.jsx';
export default function Instrumented(props) {
  return <RealERT {...props} onPreviewWorkflow={() => { console.log('PREVIEWPROP type=' + typeof props.onPreviewWorkflow); props.onPreviewWorkflow && props.onPreviewWorkflow(); }} />;
}
`);
aliases.push({find:'./ElectricalResearchTasks',replacement:path.join(scratch,'ERTInstr.jsx')});
aliases.push({find:'./ElectricalResearchTasks.jsx',replacement:path.join(scratch,'ERTInstr.jsx')});
'''
s = s[:idx] + inject + s[idx:]
lines = s.splitlines(True)
out = []
state = 0
for line in lines:
    out.append(line)
    if state == 0 and 'Preview workflow with electrical planning' in line and 'click' in line:
        indent = line[:len(line) - len(line.lstrip())]
        out.append(indent + 'await page.waitForTimeout(1500);\n')
        out.append(indent + 'console.log("OVERLAYS", await page.evaluate(() => document.querySelectorAll(".fixed.inset-0").length));\n')
        out.append(indent + 'process.exit(0);\n')
        state = 1
print('inserted:', state == 1)
io.open(dst, 'w', encoding='utf-8', newline='\n').write(''.join(out))
