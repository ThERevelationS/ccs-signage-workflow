# Wrap fleet browser harness render trees in CcsMantineProvider with Mantine CSS —
# the same repair proven in the timeclock family. Without it Mantine-based
# controls (CcsDateField et al) never render inside dialogs.
import io, re, sys
sys.stdout.reconfigure(encoding='utf-8', errors='replace')

files = sys.argv[1:]
for p in files:
    s = io.open(p, encoding='utf-8').read()
    if 'CcsMantineProvider' in s:
        print('already-wrapped', p)
        continue
    # 1. inject imports after the react-dom/client import line
    m = re.search(r"( *)'import \{ createRoot \} from \"react-dom/client\";',\n", s)
    if not m:
        print('no-createRoot-import', p)
        continue
    inject = (m.group(1) + '`import { CcsMantineProvider } from "/@fs/${appRoot.replace(/\\\\/g, "/")}/src/components/ui/ccs-date-field.jsx";`,\n'
              + m.group(1) + '\'import "@mantine/core/styles.css";\',\n'
              + m.group(1) + '\'import "@mantine/dates/styles.css";\',\n')
    s = s[:m.end()] + inject + s[m.end():]
    # 2. wrap the render tree's outermost element
    r = re.search(r"createRoot\(document\.getElementById\(\"root\"\)\)\.render\(<([A-Za-z]+)", s)
    if not r:
        print('no-render-call', p)
        continue
    tag = r.group(1)
    s = s[:r.start()] + s[r.start():].replace(
        'createRoot(document.getElementById("root")).render(<' + tag,
        'createRoot(document.getElementById("root")).render(<CcsMantineProvider><' + tag, 1)
    # close the provider before the closing paren of render: </Tag>); -> </Tag></CcsMantineProvider>);
    close = re.search(r"</" + tag + r">\);", s)
    if not close:
        print('no-close-tag', p)
        continue
    s = s[:close.start()] + '</' + tag + '></CcsMantineProvider>);' + s[close.end():]
    io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
    print('wrapped', p)
