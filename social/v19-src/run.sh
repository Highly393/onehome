#!/bin/bash
# Render the vertical 9:16 Reel for each cut (450 frames, 15 s at 30 fps), then mux with its score.
# Usage: ./run.sh [ai|eve|wkd ...]   (frames go to $O, default /tmp/v19frames)
cd "$(dirname "$0")"; O=${O:-/tmp/v19frames}; J=${J:-4}
for v in "${@:-ai eve wkd}"; do
  rm -rf $O/$v; mkdir -p $O/$v; step=$(( (450+J-1)/J ))
  for k in $(seq 0 $((J-1))); do a=$((k*step)); z=$(( (k+1)*step>450?450:(k+1)*step )); V=$v node render.js frames 1080 1920 $O/$v $a $z > $O/log_${v}_$k.txt 2>&1 & done
  wait; echo "$v: $(ls $O/$v | wc -l) frames"
  ffmpeg -y -loglevel error -framerate 30 -i $O/$v/f_%05d.jpg -i music-$v.wav -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart -shortest onehome-reel-$v.mp4
done
