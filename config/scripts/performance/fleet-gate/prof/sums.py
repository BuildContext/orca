# usage: sums.py <out/main> <label=target|target,...> -- profiles...  -> inclusive ms per label (deduped per sample)
import json, sys, collections, analyze as A
outdir = sys.argv[1]; specs = [s.split('=', 1) for s in sys.argv[2].split(';')]; files = sys.argv[4:]
print('profile'.ljust(34) + ''.join(l[:11].rjust(12) for l, _ in specs) + '      busy')
for f in files:
    p = json.load(open(f)); nodes = {n['id']: n for n in p['nodes']}; parent = {}
    for n in p['nodes']:
        for c in n.get('children', []): parent[c] = n['id']
    names = {}
    def name(i):
        if i not in names:
            cf = nodes[i]['callFrame']; names[i] = f"{cf['functionName']}@{A.look(outdir, cf['url'], cf['lineNumber'], cf['columnNumber']) or cf['url']}"
        return names[i]
    d = p['timeDeltas']; dur = collections.Counter()
    for k, sid in enumerate(p['samples']): dur[sid] += d[k + 1] if k + 1 < len(d) else 0
    tot = collections.Counter(); busy = 0
    for sid, us in dur.items():
        c = []; j = sid
        while j in nodes: c.append(name(j)); j = parent.get(j)
        if not c[0].startswith('(idle)'): busy += us
        for l, ts in specs:
            if any(t in x for x in c for t in ts.split('|')): tot[l] += us
    print(f.split('/')[-1][:34].ljust(34) + ''.join(f"{tot[l]/1000:12.0f}" for l, _ in specs) + f"{busy/1000:10.0f}")
