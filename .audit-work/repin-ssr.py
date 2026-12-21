import io
p = 'scripts/test-permitting-selector-saved-source-review.mjs'
s = io.open(p, encoding='utf-8').read()

subs = [
  ('/Saved on profile ID exact-oh-profile/', '/Saved on profile exact-oh-profile/'),
  ('/Review saved source links \\(1\\)/', '/Saved source links \\(1\\)/'),
  ('/Review saved source links \\(0\\)/', '/Saved source links \\(0\\)/'),
  ('/Open recorded source link/', '/Open the saved link/'),
  ('/Open discovery page/', '/Open where it was found/'),
  ('/Open fingerprint-matched retained PDF/', '/Open the matching saved PDF/'),
  ('/Stored PDF fingerprint matches/', '/fingerprint matches/'),
  # Responsibility + overlay cautions survive in plain language.
  ('/do not verify electrical issuers, inspectors/', '/No link or filename proves an office is responsible/'),
  ('/county overlays/', '/county labels are not links/'),
  ('/No link or filename automatically approves/', '/Use the office editor for the staff check/'),
  # Untrusted-URL / fingerprint / manual provenance copy.
  ('/A usable original URL is not recorded/', '/No usable link saved/'),
  ('/stored file exists but its PDF fingerprint has not been verified/', '/keep it for a staff check/'),
  ('/Protected\\/manual evidence — preserve/', '/Hand-saved proof — keep it/'),
  ('/Retain HTML forms and portals as links/', '/Keep forms and portals as links/'),
  ('/request official permit\\/inspection materials/', '/ask the office for its real permit\\/inspection info/'),
  # Pagination affordance relabeled.
  ("'Show next saved links'", "'Show more saved links'"),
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
