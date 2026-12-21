import io
p = 'src/components/permitting/JurisdictionDetailPanel.jsx'
s = io.open(p, encoding='utf-8').read()
idx_designer = s.find('{showWorkflowDesigner && (')
end_marker = '        />\n      )}'
idx_end = s.find(end_marker, idx_designer)
assert idx_end > 0, 'end marker missing'
block_end = idx_end + len(end_marker)
block = s[idx_designer:block_end]
print('block length:', len(block))
print('block head:', repr(block[:80]))
print('block tail:', repr(block[-80:]))
# sanity: exactly one occurrence of the full block
assert s.count(block) == 1
# find the overview fragment close after the block: the close is '</>)}' — check exact bytes
close_idx = s.find('</>', block_end)
print('close context:', repr(s[close_idx - 60:close_idx + 30]))
