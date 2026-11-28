#!/usr/bin/env bash
# Ssenariləri ardıcıl yazır (paralel yox — CPU yüklənəndə video qırılır).
# Biri düşsə digərləri davam edir. İstifadə: ./make-all.sh [scenarios/01-*/…json ...]
set -uo pipefail
cd "$(dirname "$0")"
[ -f env.sh ] && . ./env.sh
: "${TUTORIAL_PASSWORD:?TUTORIAL_PASSWORD verin}"
mkdir -p out/logs
files=("$@"); [ ${#files[@]} -eq 0 ] && files=($(ls scenarios/*/*.json | sort))
./reset-demo.sh
ok=0; fail=0
for f in "${files[@]}"; do
  name="$(basename "$(dirname "$f")")-$(basename "$f" .json)"
  echo "▶ $f"
  if node make-video.cjs "$f" > "out/logs/$name.log" 2>&1; then ok=$((ok+1)); tail -1 "out/logs/$name.log"
  else fail=$((fail+1)); echo "  ✗ xəta — out/logs/$name.log"; tail -3 "out/logs/$name.log"; fi
  grep -h "skipped optional" "out/logs/$name.log" | sed 's/^/  ! /' || true
done
echo "Hazır: $ok, xəta: $fail"
