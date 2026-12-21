import io
s = io.open('src/components/permitting/JurisdictionDetailPanel.jsx', encoding='utf-8').read()
idx_designer = s.find('{showWorkflowDesigner && (')
# find the end: the mount closes with '/>' then ')}' — locate the self-close of PermitWorkflowDesigner then the conditional close
idx_pwclose = s.find('/>', idx_designer)
# but there may be inner '/>' in props — props are simple arrows/strings; the final '/>' is right before ')}' newline pattern
# safer: find ')}' followed by newline + spaces + '{' or '</' — scan a window
window = s[idx_designer:idx_designer + 3000]
print(window[:1700])
print('...')
print('ENDWINDOW:', repr(window[1600:2100]))
