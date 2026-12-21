import io, re, sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

variants = {}
for v in ['standard', 'manual', 'badfp', 'empty']:
    variants[v] = io.open('.audit-work/ssr-' + v + '.html', encoding='utf-8').read()

checks = [
  # (pin, variant, kind)
  ('Saved on profile ID exact-oh-profile', 'standard', 'pin'),
  ('Saved on profile exact-oh-profile', 'standard', 'cur'),
  ('Review saved source links', 'standard', 'pin'),
  ('Saved source links', 'standard', 'cur'),
  ('Open recorded source link', 'standard', 'pin'),
  ('Open the saved link', 'standard', 'cur'),
  ('Open discovery page', 'standard', 'pin'),
  ('Open where it was found', 'standard', 'cur'),
  ('Open fingerprint-matched retained PDF', 'standard', 'pin'),
  ('Open the matching saved PDF', 'standard', 'cur'),
  ('Stored PDF fingerprint matches', 'standard', 'pin'),
  ('fingerprint matches', 'standard', 'cur'),
  ('do not verify electrical issuers, inspectors', 'standard', 'pin'),
  ('county overlays', 'standard', 'pin'),
  ('No link or filename automatically approves', 'standard', 'pin'),
  ('No link or filename proves', 'standard', 'cur'),
  ('A usable original URL is not recorded', 'standard', 'pin'),
  ('stored file exists but its PDF fingerprint has not been verified', 'badfp', 'pin'),
  ('Protected/manual evidence — preserve', 'manual', 'pin'),
  ('Saved manually', 'manual', 'pin'),
  ('Retain HTML forms and portals as links', 'manual', 'pin'),
  ('No saved links', 'empty', 'pin'),
  ('request official permit/inspection materials', 'empty', 'pin'),
  ('no electrical permits are required', 'empty', 'neg'),
]
for text, variant, kind in checks:
    present = text in variants[variant]
    print(('OK   ' if present else 'absent'), '[' + variant + ']', text[:80])

# Show the manual/badfp/empty renders' key copy for unmapped pins
print('--- manual core copy ---')
m = re.findall(r'<p[^>]*>([^<]{20,160})</p>', variants['manual'])
for x in m[:10]: print(' ', x)
print('--- badfp core copy ---')
m = re.findall(r'<p[^>]*>([^<]{20,160})</p>', variants['badfp'])
for x in m[:10]: print(' ', x)
print('--- empty core copy ---')
m = re.findall(r'<p[^>]*>([^<]{20,160})</p>', variants['empty'])
for x in m[:10]: print(' ', x)
