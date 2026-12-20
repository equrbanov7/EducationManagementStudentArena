#!/bin/bash
# Daxili Docker-in runtime-ı: runc + bir düzəliş. Daxili `privileged` konteyner (buildx builder, cAdvisor) /sys-i
# yazılan mount edir; kernel bunu rədd edir, çünki bizim /sys yalnız-oxudur. Host-un /sys-ini açmaq əvəzinə
# daxili konteynerdə də yalnız-oxu edirik.
set -euo pipefail
bundle="" create=0 prev=""
for arg in "$@"; do
  case "$arg" in create|run) create=1 ;; --bundle=*) bundle="${arg#*=}" ;; esac
  case "$prev" in --bundle|-b) bundle="$arg" ;; esac
  prev="$arg"
done
if [ "$create" = 1 ] && [ -f "$bundle/config.json" ]; then
  tmp="$(mktemp "$bundle/.config.XXXXXX")"
  jq -c '(.mounts[]? | select(.type == "sysfs") | .options) |= ((. // []) - ["rw"] + ["ro"] | unique)' \
    "$bundle/config.json" > "$tmp"
  chmod --reference="$bundle/config.json" "$tmp"
  mv "$tmp" "$bundle/config.json"
fi
exec /usr/bin/runc "$@"
