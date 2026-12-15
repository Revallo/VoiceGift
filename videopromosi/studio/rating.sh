#!/usr/bin/env bash
# "Rating kado Natal": puts the reaction memes under the bar of the studio's top layer.
#   node videopromosi/studio/render.mjs rating noir        (top layer → build/Rating-Kado-Natal-Noir.video.mp4; mix.py may fail: no music on purpose)
#   bash videopromosi/studio/rating.sh "<the meme video>"  → videopromosi/Rating-Kado-Natal-Noir.mp4 (no music: add the trending sound in TikTok / Instagram)
# The meme video is the split-screen edit the user sent (576×1024, 30 fps): its bottom half (from y 528) holds the memes.
# Cuts are in frames at 30 fps: a gift is 52 frames (4 beats at 138.5 BPM), Voice Gift 104 (41 "WOOO" + 63 smile).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REF="${1:?the meme video}"
TOP="$HERE/build/Rating-Kado-Natal-Noir.video.mp4"
OUT="$HERE/../Rating-Kado-Natal-Noir.mp4"
END=416   # frames: the end card starts here (RT_END in compose.js)

# start frame in the meme video, length, 1 = remove the TikTok watermark on the right
SEGS=(
  "0 52 0"     # kaos kaki        → into the dumpster
  "56 52 0"    # mug              → The Rock
  "108 52 0"   # hampers kue      → eating bread
  "264 52 1"   # lilin            → Homelander's smile
  "761 52 1"   # voucher diskon   → the dark room
  "424 52 1"   # payung           → into the dumpster again
  "635 41 1"   # Voice Gift       → WOOO
  "901 63 1"   #                  → Homelander, approving
)
F=""; L=""; i=0
for s in "${SEGS[@]}"; do
  set -- $s
  wm=""; [ "$3" = 1 ] && wm=",delogo=x=458:y=238:w=116:h=106"
  F+="[0:v]trim=start_frame=$1:end_frame=$(($1 + $2)),setpts=PTS-STARTPTS,crop=576:496:0:528$wm,scale=1080:930:flags=lanczos,setsar=1,fps=30[m$i];"
  L+="[m$i]"; i=$((i + 1))
done
F+="${L}concat=n=$i:v=1:a=0[memes];"
F+="[1:v]split[top][band0];[band0]crop=1080:178:0:880[band];"
F+="[top][memes]overlay=0:990:eof_action=pass[mid];"
F+="[mid][band]overlay=0:880:enable='lt(n,$END)',format=yuv420p[v]"
ffmpeg -y -v error -i "$REF" -i "$TOP" -f lavfi -i anullsrc=r=48000:cl=stereo -filter_complex "$F" \
  -map "[v]" -map 2:a -c:v libx264 -preset slow -crf 17 -profile:v high -pix_fmt yuv420p -r 30 \
  -c:a aac -b:a 128k -shortest -movflags +faststart "$OUT"
echo "→ $OUT"
