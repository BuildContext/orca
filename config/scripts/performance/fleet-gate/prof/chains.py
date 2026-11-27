# usage: chains.py <cpuprofile> <out/main> <target,...> [up] [down]  -> inclusive ms of target by callers (up) chain
import json, sys, collections, analyze as A
prof = json.load(open(sys.argv[1])); outdir = sys.argv[2]; targets = sys.argv[3].split(',')
up = int(sys.argv[4]) if len(sys.argv) > 4 else 5
nodes = {n['id']: n for n in prof['nodes']}; parent = {}
for n in prof['nodes']:
    for c in n.get('children', []): parent[c] = n['id']
names = {}
def name(i):
    if i not in names:
        cf = nodes[i]['callFrame']; loc = A.look(outdir, cf['url'], cf['lineNumber'], cf['columnNumber'])
        names[i] = f"{cf['functionName'] or '(anon)'}@{loc or cf['url'].split('/')[-1]}"
    return names[i]
deltas = prof['timeDeltas']; samples = prof['samples']
dur = collections.Counter()
for k, sid in enumerate(samples): dur[sid] += deltas[k + 1] if k + 1 < len(deltas) else 0
for t in targets:
    agg = collections.Counter(); tot = 0
    for sid, us in dur.items():
        c = []; j = sid
        while j in nodes: c.append(name(j)); j = parent.get(j)
        hits = [k for k, x in enumerate(c) if t in x]
        if hits:
            k = hits[-1]; tot += us; agg[' < '.join(c[k:k + up])] += us
    print(f"== {t}: {tot/1000:.1f} ms")
    for k, v in agg.most_common(6): print(f"  {v/1000:7.1f}  {k[:400]}")
