import io
s = io.open('src/components/permitting/JurisdictionDetailPanel.jsx', encoding='utf-8').read()
idx_designer = s.find('{showWorkflowDesigner && (')
idx_open = s.rfind('activeTab === "overview" && <>', 0, idx_designer)
# find the first '</>' after the open
close = s.find('</>', idx_open)
print('open at', idx_open, 'first </> at', close, 'designer at', idx_designer)
print('designer inside overview conditional:', idx_open < idx_designer < close)
print('close distance after designer:', close - idx_designer)
print()
print('around close:', repr(s[close-200:close+120]))
