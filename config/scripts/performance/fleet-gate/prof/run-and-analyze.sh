#!/usr/bin/env bash
# Scratch rig: run fleet-gate with profiling, then analyze each new chats profile against its build's maps.
set -u
OLD=$1; NEW=$2; shift 2
export FG_CPU_PROF_DIR=${FG_CPU_PROF_DIR:-$HOME/orca-qa/main-cut-chat-deltas/raw}
mkdir -p "$FG_CPU_PROF_DIR"; touch "$FG_CPU_PROF_DIR/.start"
pnpm perf:fleet-gate --old "$OLD" --new "$NEW" "$@"; status=$?
here=$(cd "$(dirname "$0")" && pwd)
root=$(node -e "import('$here/../fleet-gate-builds.mjs').then(m=>console.log(m.CACHE_ROOT))")
for f in $(find "$FG_CPU_PROF_DIR" -name '*.cpuprofile' -newer "$FG_CPU_PROF_DIR/.start"); do
  base=$(basename "$f"); short=$(echo "$base" | cut -d- -f2)
  sha=$(ls "$root/builds" | grep "^$short" | grep -v '\.log$' | head -1)
  out="$root/builds/$sha/out/main"
  echo "######## $base (build $sha)"
  python3 "$here/analyze.py" "$f" "$out" 40 > "${f%.cpuprofile}.json"
  python3 -c "import json,sys;d=json.load(open(sys.argv[1]));print('busyMs',round(d['busyMs']),'totalMs',round(d['totalMs']),'busyShare',d['busyShare'])" "${f%.cpuprofile}.json"
  for t in 'claude-stream-json-connection.ts' 'provider-relay-channel.ts' 'claude-structured-event-delivery.ts:60' 'daemon-client-ndjson-readers.ts'; do
    python3 "$here/subtree.py" "$f" "$out" "$t" 3
  done
  python3 "$here/sums.py" "$out" "chat=src/main/claude|src/main/native-chat|src/main/provider-relay|sdk.mjs;relay=provider-relay;sdk=sdk.mjs;deliver=claude-structured-event-delivery;post=postMessage|structuredClone" -- "$f"
done
grep -h '\[main-prof\] chats' -r "$FG_CPU_PROF_DIR/.." 2>/dev/null | tail -4
exit $status
