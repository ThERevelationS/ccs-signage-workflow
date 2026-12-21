import io
p = 'scripts/test-permitting-selector-electrical-office-handoff.mjs'
s = io.open(p, encoding='utf-8').read()

subs = [
  # Plain-language overhaul; every hedge survives in current copy.
  ("'No exact profile link for this comparison'", "'No profile link to compare — check the town link first'"),
  ("'Open recorded source link'", "'Open the saved link'"),
  ("'Next: reconcile the saved electrical office roles'", "'Next: sort out the saved electrical offices'"),
  ("'notes recorded'", "'notes saved'"),
  ("'fresh official authority and site applicability are still unverified'", "'still official and covers this address is unverified'"),
  ("'Use the existing locality office editor for staff review'", "'Use the office editor for the staff check'"),
  ("'Open configured office website (reference only)'", "'Open the saved office site (reference only)'"),
  ("'does not establish a permit issuer or inspection provider'", "'settle who issues the permit or inspects'"),
  ("'no single office was chosen'", "'none was picked'"),
  ("'Reconcile exact identity before relying on the historical review flag'", "'sort out which office it really is first'"),
  ("'staff reviewed (historical tracker flag)'", "'checked before (old mark)'"),
  ("'multiple saved copies for this role'", "'More than one saved office claims this job'"),
  ("'Open configured office website'", "'Open the saved office site'"),
  # Historical-flag presentation.
  ("'historical tracker flag'", "'checked before (old mark)'"),
]
missing = []
for old, new in subs:
    if s.count(old) < 1:
        missing.append(old)
    s = s.replace(old, new)
if missing:
    print('MISSING:', missing)
else:
    io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
    print('re-pinned', len(subs))
