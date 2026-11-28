#!/usr/bin/env bash
# Videodan 12 kadrlıq yoxlama vərəqi (4x3), hər kadrın üstündə saniyə.
# İstifadə: ./sheet.sh out/<ad>/<ad>.mp4 [çıxış.png]
set -euo pipefail
in="$1"; out="${2:-${in%.mp4}-sheet.png}"
dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$in")
tmp=$(mktemp -d)
for i in $(seq 0 11); do
  t=$(awk -v d="$dur" -v i="$i" 'BEGIN{printf "%.2f", d*(i+0.5)/12}')
  ffmpeg -v error -y -ss "$t" -i "$in" -frames:v 1 -vf "scale=683:-2" "$tmp/$(printf %02d "$i")_${t%.*}s.png"
done
# drawtext olmaya bilər — saniyəni fayl adında saxlayıb montajı Python/PIL-siz, ffmpeg tile ilə edirik
ffmpeg -v error -y -pattern_type glob -i "$tmp/*.png" -vf "tile=4x3:padding=6:color=white" -frames:v 1 "$out"
ls "$tmp" | sed 's/^/  kadr: /'
rm -rf "$tmp"
echo "$out"
