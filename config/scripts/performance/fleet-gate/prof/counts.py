# usage: counts.py <coverage json> <out/main> <file-substring,...>  -> exact call counts of functions in those source files
import json, sys, os, re, collections, analyze as A
cov = json.load(open(sys.argv[1]))['coverage']; outdir = sys.argv[2]; files = sys.argv[3].split(',')
agg = collections.Counter()
for script in cov:
    m = re.search(r'/out/main/(.+\.js)$', script['url'])
    if not m: continue
    src = open(os.path.join(outdir, m.group(1)), encoding='utf-8').read()
    starts = [0]
    for i, ch in enumerate(src):
        if ch == '\n': starts.append(i + 1)
    import bisect
    for fn in script['functions']:
        line = bisect.bisect_right(starts, fn['start']) - 1; col = fn['start'] - starts[line]
        loc = A.look(outdir, script['url'], line, col) or ''
        if any(f in loc for f in files): agg[f"{fn['name'] or '(anon)'}@{loc}"] += fn['count']
for k, v in agg.most_common(25): print(f"{v:10d}  {k}")
