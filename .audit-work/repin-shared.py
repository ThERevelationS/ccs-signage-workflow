"""Shared plain-language copy re-pin map for the permitting browser family.
Applies every known old→new copy transformation to the given files, reporting
which pins landed. Safe to run repeatedly — missing pins are skipped.
"""
import io, sys

EM = '—'  # em-dash

# (old, new) — order matters for overlapping strings: longer/more-specific first.
PINS = [
    # Entry + library
    ("getByRole('button',{name:'Review draft',exact:true})", "getByRole('button',{name:'Open plan',exact:true})"),
    ("getByRole('region',{name:'Saved permitting drafts'})", "getByRole('region',{name:'Saved plans'})"),
    # Revision entry + editing
    ("getByRole('button',{name:'Create editable revision',exact:true})", "getByRole('button',{name:'Make a copy I can change',exact:true})"),
    ("getByRole('button',{name:'Edit proposed steps',exact:true})", "getByRole('button',{name:'Change the steps',exact:true})"),
    # Save flow
    ("getByRole('button',{name:'Save revised permitting draft',exact:true})", "getByRole('button',{name:'Save the changed plan',exact:true})"),
    ("getByRole('button',{name:'Save permitting draft',exact:true})", "getByRole('button',{name:'Save the plan',exact:true})"),
    ("getByRole('checkbox',{name:/I reviewed the proposed steps/})", "getByRole('checkbox',{name:/I checked the steps/})"),
    ("getByLabel('Review notes / questions to resolve')", "getByLabel('Notes / questions to answer')"),
    ("hasText:'Saved permitting draft:'", "hasText:'Plan saved:'"),
    ("getByRole('button',{name:'Draft saved',exact:true})", "getByRole('button',{name:'Plan saved',exact:true})"),
    # Generate + badges
    ("getByRole('button',{name:'Generate Permit Workflow',exact:true})", "getByRole('button',{name:'Build the permit plan',exact:true})"),
    ("getByText('Approved Rule',{exact:true})", "getByText('Checked rule',{exact:true})"),
    ("getByText('Pending Review',{exact:true})", "getByText('Needs checking',{exact:true})"),
    ("getByText('Staff Confirmation Needed',{exact:true})", "getByText('Needs a staff check',{exact:true})"),
    # Review regions + decisions
    ("getByRole('region',{name:'Staff planning review for step 1',exact:true})", "getByRole('region',{name:'Staff check for step 1',exact:true})"),
    ("getByRole('region',{name:'Staff planning review for step 2',exact:true})", "getByRole('region',{name:'Staff check for step 2',exact:true})"),
    ("getByText('Not reviewed',{exact:true})", "getByText('Not checked yet',{exact:true})"),
    ("getByText('Reviewed for planning',{exact:true})", "getByText('Checked',{exact:true})"),
    # History + comparison
    ("getByRole('button',{name:'Show revision history & comparison',exact:true})", "getByRole('button',{name:'See older copies & what changed',exact:true})"),
    ("getByRole('button',{name:'Load previous revision',exact:true})", "getByRole('button',{name:'Load the older copy',exact:true})"),
    ("getByRole('region',{name:'Saved revision comparison',exact:true})", "getByRole('region',{name:'What changed between copies',exact:true})"),
    ("getByRole('region',{name:'Staff planning review comparison',exact:true})", "getByRole('region',{name:'What changed between copies',exact:true})"),
    # Packet
    ("getByRole('button',{name:'Open saved review packet',exact:true})", "getByRole('button',{name:'Open the saved check sheet',exact:true})"),
    ("getByRole('dialog',{name:'Saved workflow review packet',exact:true})", "getByRole('dialog',{name:'Saved plan check sheet',exact:true})"),
    ("getByRole('button',{name:'Return to saved draft',exact:true})", "getByRole('button',{name:'Back to the plan',exact:true})"),
    # Occluded close
    ("getByRole('button',{name:'Close',exact:true}).first()", "getByLabel('Close')"),
]

def repin(path):
    s = io.open(path, encoding='utf-8').read()
    original = s
    landed = []
    for old, new in PINS:
        n = s.count(old)
        if n:
            s = s.replace(old, new)
            landed.append(f'{n}x {old[:44]!r}')
    if s != original:
        io.open(path, 'w', encoding='utf-8', newline='').write(s)
    print(('REPINNED ' if s != original else 'no-pins ') + path.split('/')[-1] + (' :: ' + '; '.join(landed) if landed else ''))

if __name__ == '__main__':
    for path in sys.argv[1:]:
        repin(path)
