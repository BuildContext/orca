#!/usr/bin/env bash
# Scratch rig: exact call counts (V8 precise coverage) on main for one scenario.
set -u
OLD=$1; NEW=$2; SCEN=$3; shift 3
export FG_CPU_PROF_DIR=$HOME/orca-qa/main-cut-chat-deltas/counts FG_COUNT_CALLS=1
mkdir -p "$FG_CPU_PROF_DIR"; touch "$FG_CPU_PROF_DIR/.start"
pnpm perf:fleet-gate --old "$OLD" --new "$NEW" --force --runs 2 --scenarios "$SCEN" "$@"
here=$(cd "$(dirname "$0")" && pwd)
root=$(node -e "import('$here/../fleet-gate-builds.mjs').then(m=>console.log(m.CACHE_ROOT))")
for f in $(find "$FG_CPU_PROF_DIR" -name "*-$SCEN-*.cpuprofile" -newer "$FG_CPU_PROF_DIR/.start" | sort); do
  short=$(basename "$f" | cut -d- -f2); sha=$(ls "$root/builds" | grep "^$short" | grep -v '\.log$' | head -1)
  echo "######## $(basename "$f")"
  (cd "$here" && python3 counts.py "$f" "$root/builds/$sha/out/main" "codex-app-server-record-dispatch.ts,codex-structured,provider-record-reader.ts,codex-agent-message-delta-merging.ts")
done
