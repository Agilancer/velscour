# fxtable.py <index.json> <doc.md>: the 60-effect table into docs/SPELL_FX.md at <!-- FX-TABLE -->
import sys, json, re
idx = [e for e in json.load(open(sys.argv[1])) if not e['id'].startswith('skill_')]
order = ['lightning', 'explosion', 'fire', 'beam', 'arcane', 'frost', 'holy', 'blood', 'poison', 'enemy']
cat = lambda e: (order.index(e['cat']) if e['cat'] in order else 99, e['id'])
idx.sort(key=cat)
rows = ['| # | id | Effect | How it is built | Where it plays |', '|---|---|---|---|---|']
for i, e in enumerate(idx, 1):
    esc = lambda s: (s or '').replace('|', '/').replace('\n', ' ')
    rows.append(f"| {i} | `{e['id']}` | **{esc(e['name'])}** ({e['cat']}) | {esc(e.get('desc'))} | {esc(e.get('uses'))} |")
doc = open(sys.argv[2]).read()
table = '\n'.join(rows)
doc = re.sub(r'<!-- FX-TABLE -->(.|\n)*?(?=\n## 5\.)', '<!-- FX-TABLE -->\n' + table + '\n', doc)
open(sys.argv[2], 'w').write(doc)
print(len(idx), 'effects')
