"""Batch driver for gateway-convert with per-suite render pins."""
import io, sys
sys.path.insert(0, '.audit-work')
import importlib.util
spec = importlib.util.spec_from_file_location('gc', '.audit-work/gateway-convert.py')
gc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gc)

SUITES = {
    'scripts/test-permitting-source-review-browser.mjs': (
        'render(<Panel jurisdictionName="Example Municipality" jurisdictionId="fixture-only" onNavigate={section=>window.fixture.nav.push(section)}/>);',
        'nav.push(section)}/>);',
    ),
}

for path, (open_pin, close_pin) in SUITES.items():
    ok = gc.convert(path, open_pin, close_pin)
    print(path, 'OK' if ok else 'FAILED')
