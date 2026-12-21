import io
p = 'src/components/permitting/JurisdictionDetailPanel.jsx'
s = io.open(p, encoding='utf-8').read()
idx_designer = s.find('{showWorkflowDesigner && (')
end_marker = '        />\n      )}'
idx_end = s.find(end_marker, idx_designer)
assert idx_end > 0, 'end marker missing'
block_end = idx_end + len(end_marker)
block = s[idx_designer:block_end]
assert s.count(block) == 1, 'block not unique'

# Remove the block from inside the overview fragment (plus one following blank line if present)
removal = block
if s[block_end:block_end+2] == '\n\n':
    removal_end = block_end + 1  # absorb one newline
else:
    removal_end = block_end
s2 = s[:idx_designer] + s[removal_end:]

# Insert before the final root-level closing: '    </div>\n  )' at the end of the component return
tail_anchor = '      </>}\n      </>}\n    </div>\n  )'
n = s2.count(tail_anchor)
print('tail anchor count:', n)
assert n == 1, 'tail anchor not unique'
replacement = '      </>}\n      </>}\n\n      ' + block.replace('\n', '\n      ').replace('      \n', '\n') + '\n    </div>\n  )'
# simpler: keep block indentation as-is (it was already at the right level: 6 spaces for the conditional)
replacement = '      </>}\n      </>}\n\n' + block + '\n    </div>\n  )'
s2 = s2.replace(tail_anchor, replacement, 1)
io.open(p, 'w', encoding='utf-8', newline='\n').write(s2)
print('designer mount moved outside tab conditionals')
