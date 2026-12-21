"""Re-pin test-permitting-picker-overview-browser.mjs to the redesigned dialog.

The dialog was rebuilt around the 'Which office issues permits here?' flow:
office-first terminology, AddressSearchSummary step headings, the apply button
with a stable aria-label, scan results gated behind the Advanced view toggle,
and a deliberate use-anyway path for verified-but-unchecked offices. The mock
must answer resolvePermittingAddressV3, and the denied mode triggers a real
production browser-geocode fallback to nominatim — fulfilled empty inside the
harness so no traffic leaves the sandbox.
"""
import io

p = 'scripts/test-permitting-picker-overview-browser.mjs'
s = io.open(p, encoding='utf-8').read()
fails = []

def pin(old, new, count=1):
    global s
    n = s.count(old)
    if n != count:
        fails.append((old[:70], n))
        return
    s = s.replace(old, new)

# --- mock: serve the V3 resolver name the dialog now calls ---
pin("else if(name==='resolvePermittingAddress')",
    "else if(name==='resolvePermittingAddress'||name==='resolvePermittingAddressV2'||name==='resolvePermittingAddressV3')")

# --- dialog heading ---
pin("await page.getByRole('heading',{name:'Choose your jurisdiction'}).waitFor();",
    "await page.getByRole('heading',{name:'Which office issues permits here?'}).waitFor();")

# --- overview headings ---
pin("await overview.getByRole('heading',{name:'Start with the property address'}).waitFor();",
    "await overview.getByRole('heading',{name:'Type in the job address'}).waitFor();", count=2)
pin("await page.getByRole('button',{name:'Find my jurisdiction',exact:true}).click();",
    "await page.getByRole('button',{name:'Find my office',exact:true}).click();")
pin("await overview.getByRole('heading',{name:'Checking your address'}).waitFor();",
    "await overview.getByRole('heading',{name:'Looking up your address'}).waitFor();")

# --- searching feedback: no progressbar anymore; the aria-live status line is the indicator ---
pin("assert.equal(await page.getByRole('dialog').getByRole('progressbar').count(),1);",
    "await overview.getByText('Searching — this may take a moment.',{exact:true}).waitFor();")

# --- outcome headings per mode ---
pin("const expected=mode==='reader'?'Ready to use this jurisdiction':mode==='office'?'Location confirmed · offices need review':mode==='denied'?'Map lookup needs attention':'Property location needs review';",
    "const expected=mode==='reader'?'All set — this jurisdiction is verified':mode==='office'?'Location found — office verification pending':mode==='denied'?'Map service error':'Additional verification required';")

# --- apply button: stable aria-label; use-anyway is a deliberate redesign path ---
pin("const apply=page.getByRole('button',{name:'Use this jurisdiction',exact:true});",
    "const apply=page.getByRole('button',{name:'Use the picked office',exact:true});")
pin("assert.equal(await apply.isEnabled(),mode==='reader');",
    "assert.equal(await apply.isEnabled(),mode==='reader'||mode==='office');")

# --- scan results are gated behind the Advanced view toggle in the redesign ---
pin("await overview.getByText(/Automatic research:/).waitFor();\n   const findings=page.getByRole('region',{name:'Automatic address scan results'});",
    "await page.getByRole('button',{name:'Advanced view',exact:true}).click();\n   const findings=page.getByRole('region',{name:'Automatic address scan results'});")


# --- nominatim fallback: fulfill empty inside the harness (denied mode) ---
pin("await page.route('**/*',route=>{const url=route.request().url();if(url.startsWith('http')&&!url.startsWith(origin)){outside.push(url);return route.abort();}return route.continue();});",
    "await page.route('**/*',route=>{const url=route.request().url();if(url.startsWith('https://nominatim.openstreetmap.org/'))return route.fulfill({status:200,contentType:'application/json',body:'[]'});if(url.startsWith('http')&&!url.startsWith(origin)){outside.push(url);return route.abort();}return route.continue();});")

if fails:
    print('MISSED PINS:')
    for frag, n in fails:
        print(f'  count={n} :: {frag}')
    raise SystemExit(1)

io.open(p, 'w', encoding='utf-8', newline='').write(s)
print('all pins landed')
