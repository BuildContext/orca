# usage: subtree.py <cpuprofile> <out/main> <target> [depth]  -> callee breakdown (inclusive ms) under the outermost target frame
import json, sys, collections, analyze as A
prof = json.load(open(sys.argv[1])); outdir = sys.argv[2]; target = sys.argv[3]; depth = int(sys.argv[4]) if len(sys.argv) > 4 else 3
nodes = {n['id']: n for n in prof['nodes']}; parent = {}
for n in prof['nodes']:
    for c in n.get('children', []): parent[c] = n['id']
names = {}
def name(i):
    if i not in names:
        cf = nodes[i]['callFrame']; loc = A.look(outdir, cf['url'], cf['lineNumber'], cf['columnNumber'])
        names[i] = f"{cf['functionName'] or '(anon)'}@{loc or cf['url'].split('/')[-1]}"
    return names[i]
d = prof['timeDeltas']; dur = collections.Counter()
for k, sid in enumerate(prof['samples']): dur[sid] += d[k + 1] if k + 1 < len(d) else 0
levels = [collections.Counter() for _ in range(depth)]; tot = 0
for sid, us in dur.items():
    c = []; j = sid
    while j in nodes: c.append(name(j)); j = parent.get(j)
    c.reverse()
    hit = next((k for k, x in enumerate(c) if target in x), None)
    if hit is None: continue
    tot += us
    for lv in range(depth):
        k = hit + 1 + lv
        levels[lv][' > '.join(c[hit + 1:k + 1]) if k < len(c) else '(self)'] += us
print(f"== {target}: {tot/1000:.1f} ms")
for lv, agg in enumerate(levels):
    print(f"-- depth {lv+1}")
    for k, v in agg.most_common(14): print(f"  {v/1000:8.1f}  {k[-330:]}")
