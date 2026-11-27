# usage: analyze.py <cpuprofile> <out/main dir> [topN]  -> JSON summary on stdout
# Maps minified frames via hidden .map files beside each bundle chunk; groups by src/ directory.
import json, sys, bisect, collections, os, re

B64 = {c: i for i, c in enumerate('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/')}
def vlq(s):
    out = []; v = 0; sh = 0
    for ch in s:
        d = B64[ch]; v += (d & 31) << sh
        if d & 32: sh += 5
        else:
            out.append(-(v >> 1) if v & 1 else v >> 1); v = 0; sh = 0
    return out

maps = {}
def load_map(js):
    if js in maps: return maps[js]
    mp = js + '.map'; res = None
    if os.path.exists(mp):
        m = json.load(open(mp)); srcs = m['sources']; names = m.get('names', []); lines = []
        si = sl = sc = ni = 0
        for L in m['mappings'].split(';'):
            gc = 0; segs = []
            for seg in L.split(','):
                if not seg: continue
                f = vlq(seg); gc += f[0]
                if len(f) >= 4:
                    si += f[1]; sl += f[2]; sc += f[3]
                    nm = None
                    if len(f) >= 5: ni += f[4]; nm = ni
                    segs.append((gc, si, sl, nm))
            lines.append((segs, [s[0] for s in segs]))
        res = (srcs, names, lines)
    maps[js] = res
    return res

def look(outdir, url, line, col):
    m = re.search(r'/out/main/(.+\.js)$', url)
    if not m: return None
    mp = load_map(os.path.join(outdir, m.group(1)))
    if not mp: return None
    srcs, names, lines = mp
    if line >= len(lines) or not lines[line][0]: return None
    segs, cols = lines[line]
    i = bisect.bisect_right(cols, col) - 1
    if i < 0: return None
    _, s, l, _ = segs[i]
    src = srcs[s]; k = src.find('src/')
    if k < 0:
        k = src.find('node_modules/')
        src = src[k:] if k >= 0 else src.split('/')[-1]
    else:
        src = src[k:]
    return f"{src}:{l+1}"

def group_of(loc, fn, url):
    if fn in ('(idle)', '(program)', '(garbage collector)', '(root)'): return fn
    if not loc:
        if url.startswith('node:') or url == '': return 'node/native:' + (url or fn)
        return 'other:' + url.split('/')[-1]
    path = loc.rsplit(':', 1)[0]
    if path.startswith('node_modules/'):
        parts = path.split('/')
        return '/'.join(parts[:3 if parts[1].startswith('@') else 2])
    parts = path.split('/')
    return '/'.join(parts[:4]) if len(parts) > 4 else '/'.join(parts[:-1])

def main():
    prof = json.load(open(sys.argv[1])); outdir = sys.argv[2]; top = int(sys.argv[3]) if len(sys.argv) > 3 else 30
    nodes = {n['id']: n for n in prof['nodes']}; parent = {}
    for n in prof['nodes']:
        for c in n.get('children', []): parent[c] = n['id']
    info = {}
    def frame(i):
        if i not in info:
            cf = nodes[i]['callFrame']; fn = cf['functionName'] or '(anon)'
            loc = look(outdir, cf['url'], cf['lineNumber'], cf['columnNumber'])
            where = loc or (cf['url'].split('/')[-1] + f":{cf['lineNumber']+1}" if cf['url'] else '')
            info[i] = (f"{fn}@{where}", group_of(loc, fn, cf['url']))
        return info[i]
    samples = prof['samples']; deltas = prof['timeDeltas']
    # time of a sample = delta to the next sample (V8 convention used by DevTools)
    dur = [deltas[k + 1] if k + 1 < len(deltas) else 0 for k in range(len(samples))]
    total = sum(dur)
    selfc = collections.Counter(); grp_self = collections.Counter(); incl = collections.Counter(); grp_incl = collections.Counter()
    chains = {}
    def chain(i):
        if i not in chains:
            out = []; j = i
            while j in nodes:
                out.append(j); j = parent.get(j)
            chains[i] = out
        return chains[i]
    special = collections.Counter()
    for sid, us in zip(samples, dur):
        name, grp = frame(sid)
        selfc[name] += us; grp_self[grp] += us
        if grp in ('(idle)', '(program)', '(garbage collector)'): special[grp] += us
        seen = set(); seeng = set()
        for j in chain(sid):
            n, g = frame(j)
            if n not in seen: seen.add(n); incl[n] += us
            if g not in seeng: seeng.add(g); grp_incl[g] += us
    busy = total - special['(idle)']
    # longest busy stretches: consecutive non-idle samples
    t = 0; stretches = []; cur = None
    for sid, us, d in zip(samples, dur, deltas):
        t += d
        idle = frame(sid)[1] == '(idle)'
        if not idle:
            if cur is None: cur = {'start': t, 'us': 0, 'sids': collections.Counter()}
            cur['us'] += us; cur['sids'][sid] += us
        elif cur is not None:
            stretches.append(cur); cur = None
    if cur: stretches.append(cur)
    stretches.sort(key=lambda s: -s['us'])
    def stretch_desc(s):
        agg = collections.Counter()
        for sid, us in s['sids'].items():
            names = [frame(j)[0] for j in chain(sid) if frame(j)[1] not in ('(root)',)]
            # most specific app frames: first 4 frames with src/ mapping from leaf
            app = [n for n in names if '@src/' in n][:4]
            agg[' < '.join(app) or names[0]] += us
        return [{'ms': round(v / 1000, 1), 'stack': k} for k, v in agg.most_common(3)]
    ms = lambda v: round(v / 1000, 1)
    out = {
        'file': sys.argv[1], 'totalMs': ms(total), 'busyMs': ms(busy), 'busyShare': round(busy / total, 4) if total else None,
        'gcMs': ms(special['(garbage collector)']), 'programMs': ms(special['(program)']),
        'groupsSelf': [{'g': g, 'ms': ms(v), 'ofBusy': round(v / busy, 4)} for g, v in grp_self.most_common(top) if g != '(idle)'],
        'groupsIncl': [{'g': g, 'ms': ms(v), 'ofBusy': round(v / busy, 4)} for g, v in grp_incl.most_common(top + 5) if g not in ('(idle)', '(root)')],
        'topSelf': [{'f': f, 'ms': ms(v), 'ofBusy': round(v / busy, 4)} for f, v in selfc.most_common(top + 3) if not f.startswith('(idle)')],
        'topIncl': [{'f': f, 'ms': ms(v), 'ofBusy': round(v / busy, 4)} for f, v in incl.most_common(top * 3) if '@src/' in f][:top],
        'longest': [{'ms': ms(s['us']), 'atMs': ms(s['start']), 'stacks': stretch_desc(s)} for s in stretches[:10]],
    }
    json.dump(out, sys.stdout, indent=1)

if __name__ == "__main__": main()
