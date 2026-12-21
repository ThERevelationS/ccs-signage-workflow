import io
s = io.open('src/components/permitting/JurisdictionDetailPanel.jsx', encoding='utf-8').read()
idx_designer = s.find('{showWorkflowDesigner && (')
idx_open = s.rfind('activeTab ===', 0, idx_designer)
between = s[idx_open:idx_designer]
print('fragment-close in between:', between.count('</>'))
print('conditional-close in between:', between.count(')}'))
print('tail 500:', repr(between[-500:]))
# also find all activeTab conditionals and their approximate ranges
import re
print()
for m in re.finditer(r'activeTab === "(\w+)"', s):
    print('activeTab conditional:', m.group(1), 'at', m.start(), 'designer inside?' , m.start() < idx_designer)
