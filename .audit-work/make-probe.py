import io, re

src = io.open('scripts/test-permitting-recorded-coverage.mjs', encoding='utf-8').read()

# Insert a failure collector after the imports.
anchor = "const dir='node_modules/.cache/metrics-lifecycle';"
collector = """const dir='node_modules/.cache/coverage-probe';
const failures=[];
let liveTree=null;
const pin=(re)=>{try{assert.match(JSON.stringify(liveTree?liveTree.toJSON():''),re);}catch{failures.push('tree:/'+re.source+'/');}};
const pinText=(get,re)=>{try{assert.match(get(),re);}catch{failures.push('text:/'+re.source+'/');}};
"""
# The file's dir constant differs — find actual one
m = re.search(r"const dir='[^']+';", src)
assert m, 'dir const'
src = src.replace(m.group(0), collector, 1)

# Replace tree match asserts with non-throwing pins.
src = re.sub(r'assert\.match\(JSON\.stringify\(tree\.toJSON\(\)\),(/(?:[^/\\]|\\.)+/)\);', r'pin(\1);', src)
# liveTree must track tree — patch after each act that mutates tree. Simplest: getter.
src = src.replace('const pin=(re)=>{try{assert.match(JSON.stringify(liveTree?liveTree.toJSON():\'\'),re);}catch{failures.push(\'tree:/\'+re.source+\'/\');}};',
                  'const pin=(re)=>{try{assert.match(JSON.stringify(tree?tree.toJSON():\'\'),re);}catch{failures.push(\'tree:/\'+re.source+\'/\');}};')
# Collect textual pins too.
src = re.sub(r'assert\.match\(electricalText,(/(?:[^/\\]|\\.)+/)\);', r'pinText(()=>electricalText,\1);', src)
src = re.sub(r'assert\.match\(zeroText,(/(?:[^/\\]|\\.)+/)\);', r'pinText(()=>zeroText,\1);', src)

# At the very end (before the finally cleanup), dump failures.
src = re.sub(r"console\.log\('Recorded coverage passed[^']*'\);",
             "console.log('PIN-FAILURES '+failures.length+'\\n'+failures.join('\\n'));",
             src)
if 'PIN-FAILURES' not in src:
    # append before the finally block's closing — find console.log of success
    for m2 in re.finditer(r"console\.log\([^)]*\);", src):
        last = m2
    src = src[:last.start()] + "console.log('PIN-FAILURES '+failures.length+'\\n'+failures.join('\\n'));" + src[last.end():]

io.open('.audit-work/probe-coverage.mjs', 'w', encoding='utf-8', newline='\n').write(src)
print('probe written')
