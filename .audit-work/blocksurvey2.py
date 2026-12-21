import io
s = io.open('src/components/permitting/JurisdictionDetailPanel.jsx', encoding='utf-8').read()
idx_designer = s.find('{showWorkflowDesigner && (')
idx_pre = s.find('preselectedJurisdiction={{', idx_designer)
print('preselected at +', idx_pre - idx_designer)
after = s[idx_pre:idx_pre + 700]
print(after)
