#!/usr/bin/env bash
# "Rating kado Natal": puts the reaction memes, with their own sound, under the bar of the studio's top layer.
#   node videopromosi/studio/render.mjs rating noir        (top layer → build/Rating-Kado-Natal-Noir.video.mp4; mix.py may fail: fine)
#   bash videopromosi/studio/rating.sh "<the meme video>"  → videopromosi/Rating-Kado-Natal-Noir.mp4
# The meme video is the "rating the months" edit the user sent (576×576, 30 fps): a month banner on top, a meme below
# with the meme's own sound (no song). The banner's bottom edge moves per month (y 250-283), the TikTok mark sits at the
# bottom right (x ≥ 385, y ≥ 478): every meme is cut from inside that, at 400×260 (the dark room: 296×192, its video is upright).
# Each gift lasts as long as its meme: keep the lengths equal to f in RT_ITEMS (compose.js). Homelander only once, last: Voice Gift.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REF="${1:?the meme video}"
TOP="$HERE/build/Rating-Kado-Natal-Noir.video.mp4"
OUT="$HERE/../Rating-Kado-Natal-Noir.mp4"
TAIL=90    # frames of end card after the last meme (3 s, as in compose.js)

# start frame, length, crop x y w h (in the meme video), sound gain in dB
SEGS=(
  "0 49 88 286 400 260 0"       # kaos kaki (lagi) 1/10   → bread guy
  "905 117 88 286 400 260 0"    # kartu ucapan doang 2/10 → The Rock
  "221 47 88 286 400 260 0"     # lilin aromaterapi 5/10  → bread guy
  "662 110 140 286 296 192 0"   # payung 0/10             → "is this man okay??"
  "858 47 88 286 400 260 0"     # mug kantor 4/10         → bread guy
  "268 146 88 286 400 260 0"    # hampers kue 8/10        → WOOO
  "1022 190 88 272 400 260 8"   # Voice Gift 100/10       → Homelander (his clip is quiet)
)
sec() { awk -v f="$1" 'BEGIN { printf "%.4f", f / 30 }'; }
F=""; V=""; A=""; i=0; n=${#SEGS[@]}
for s in "${SEGS[@]}"; do
  set -- $s
  F+="[0:v]trim=start_frame=$1:end_frame=$(($1 + $2)),setpts=PTS-STARTPTS,crop=$5:$6:$3:$4,scale=1080:702:flags=lanczos,setsar=1,fps=30[m$i];"
  len=$(sec $2); last=""
  [ $i = $((n - 1)) ] && last=",afade=t=out:st=$(awk -v d="$len" 'BEGIN { printf "%.4f", d - 0.5 }'):d=0.5,apad=pad_dur=$(sec $TAIL)"
  F+="[0:a]atrim=start=$(sec $1):end=$(sec $(($1 + $2))),asetpts=PTS-STARTPTS,aresample=48000,volume=${7}dB,afade=t=in:d=0.01,afade=t=out:st=$(awk -v d="$len" 'BEGIN { printf "%.4f", d - 0.012 }'):d=0.012$last[a$i];"
  V+="[m$i]"; A+="[a$i]"; i=$((i + 1))
done
F+="${V}concat=n=$i:v=1:a=0[memes];${A}concat=n=$i:v=0:a=1,alimiter=limit=0.9[aout];"
F+="[1:v][memes]overlay=0:1218:eof_action=pass,format=yuv420p[v]"   # the bar ends at 1218 px (609 CSS px)
ffmpeg -y -v error -i "$REF" -i "$TOP" -filter_complex "$F" \
  -map "[v]" -map "[aout]" -c:v libx264 -preset slow -crf 17 -profile:v high -pix_fmt yuv420p -r 30 \
  -c:a aac -b:a 192k -movflags +faststart "$OUT"
echo "→ $OUT"
