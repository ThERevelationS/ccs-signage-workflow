import io
p = 'scripts/test-permitting-locality-authority-selection.mjs'
s = io.open(p, encoding='utf-8').read()

subs = [
  # Group coverage: plain-language hedge, same invariant.
  ('assert.match(group, /not complete legal coverage/);',
   'assert.match(group, /other offices may still be needed/);'),
  # Manual/address partial-coverage parity is now the shared "Pending verification" line.
  ('assert.match(ui, /Partial office-authority review/);',
   'assert.match(ui, /Pending verification:/);'),
  # Address authority section: geographic confidence vs staff verification
  # separation survives in plain language.
  ('assert.match(ui, /Permitting authority:/);',
   'assert.match(ui, /Permit offices:/);'),
  ('assert.match(ui, /boundary check identifies the building location/);',
   'assert.match(ui, /Location verified on the map/);'),
  ('assert.match(ui, /These roles come separately from staff-reviewed office relationships/);',
   'assert.match(ui, /The offices above were verified separately/);'),
  ('assert.match(ui, /address can match this locality without proving which office has sign, zoning, building, or electrical authority/);',
   'assert.match(ui, /Locating the address does not prove which office handles sign, zoning, building, or electrical permits/);'),
  # Row repair affordances: same actions, plain labels.
  ('assert.match(row, /lineItem\\.locality_office_id \\? "Repair missing office link"/);',
   'assert.match(row, /lineItem\\.locality_office_id \\? "Fix this line\'s office link"/);'),
  ('assert.match(row, /The saved office ID/);',
   'assert.match(row, /The office this line was pointing to is gone/);'),
  ('assert.match(row, /Review the office history before selecting a replacement/);',
   'assert.match(row, /Office IDs are shown so similarly named offices can be distinguished safely/);'),
  ('assert.match(row, /Link legacy line to office/);',
   'assert.match(row, /Link this line to an office/);'),
]
for old, new in subs:
    assert s.count(old) >= 1, 'missing: ' + old
    s = s.replace(old, new)
io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('re-pinned', len(subs))
