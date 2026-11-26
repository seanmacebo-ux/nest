"""Audit built assets at 390x844. Run a local server on 8765 first.

python3 -m http.server 8765 --directory worker/public
python3 worker/tools/phone_audit.py --output /tmp/nest-after
For a comparable baseline, serve the old build and run with --output /tmp/nest-before,
then repeat on the new build with --compare /tmp/nest-before/metrics.json.
The API is stubbed locally: no credentials, live reads, or writes. This measures
repository defaults; shared live choices may produce different page heights.
"""
import argparse
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

PAGES = 'index rooms lounge bedroom kitchen bathroom office water wifi decided list plans tracker findings medical skin cars apartments ask recovery'.split()
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--base-url', default='http://127.0.0.1:8765')
parser.add_argument('--output', type=Path, default=Path('/tmp/nest-phone-audit'))
parser.add_argument('--compare', type=Path)
args = parser.parse_args()
if not args.base_url.startswith(('http://127.0.0.1:', 'http://localhost:')):
    parser.error('Use a local static server; this audit stubs the API.')
args.output.mkdir(parents=True, exist_ok=True)
previous = json.loads(args.compare.read_text()) if args.compare else {}
results = {}
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
    for name in PAGES:
        context = browser.new_context(viewport={'width': 390, 'height': 844}, color_scheme='dark', device_scale_factor=1)
        context.route('**/api/**', lambda route: route.fulfill(json={'username': 'local-audit'} if route.request.url.endswith('/api/me') else {'rows': [], 'requests': []}))
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(args.base_url + '/' + name + '.html', wait_until='networkidle')
        page.evaluate('document.fonts.ready')
        page.wait_for_timeout(250)
        metrics = page.evaluate('''() => {
          const sizes = new Set(), families = new Set(), small = [], arial = [];
          for (const e of document.body.querySelectorAll('*')) {
            const text = [...e.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
            if (!(text || e.matches('input,select,textarea,button')) || !e.getClientRects().length || e.closest('svg')) continue;
            const s = getComputedStyle(e);
            if (s.visibility === 'hidden') continue;
            sizes.add(parseFloat(s.fontSize)); families.add(s.fontFamily);
            if (parseFloat(s.fontSize) < 12.5) small.push(e.outerHTML.slice(0, 140));
            if (/Arial/i.test(s.fontFamily)) arial.push(e.outerHTML.slice(0, 140));
          }
          return {font_sizes: [...sizes].sort((a,b)=>a-b), font_families: [...families].sort(),
            below_12_5: small, arial, height: document.documentElement.scrollHeight,
            overflow: document.documentElement.scrollWidth > innerWidth,
            fonts_loaded: document.fonts.check('16px Figtree') && document.fonts.check('22px "Bricolage Grotesque"'),
            options: document.querySelectorAll('.opt').length,
            collapsed_options: document.querySelectorAll('.opt[hidden]').length};
        }''')
        metrics['errors'] = errors
        results[name] = metrics
        page.screenshot(path=str(args.output / (name + '.png')))
        before = previous.get(name)
        delta = f" (before {before['height']}, delta {metrics['height']-before['height']:+})" if before else ''
        print(f"{name:12} {metrics['font_sizes']} | {metrics['height']}px{delta} | Arial={len(metrics['arial'])} | small={len(metrics['below_12_5'])} | overflow={metrics['overflow']}")
        context.close()
    browser.close()
(args.output / 'metrics.json').write_text(json.dumps(results, indent=2) + '\n')
failures = [name for name, m in results.items() if len(m['font_sizes']) > 8 or m['below_12_5'] or m['arial'] or m['overflow'] or m['errors']]
if failures:
    raise SystemExit('Audit failed: ' + ', '.join(failures))
