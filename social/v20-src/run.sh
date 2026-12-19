#!/bin/bash
# Render the vertical Reel for each cut (600 frames = 20 s at 30 fps) and mux with its score.
cd "$(dirname "$0")"; O=${O:-/tmp/v20frames}
for v in "${@:-morning chats plan}"; do
  rm -rf $O/$v; mkdir -p $O/$v
  for k in 0 1 2 3; do V=$v node render.js frames 1080 1920 $O/$v $((k*150)) $(((k+1)*150)) > $O/log_${v}_$k.txt 2>&1 & done
  wait; echo "$v: $(ls $O/$v | wc -l) frames"
  ffmpeg -y -v error -framerate 30 -i $O/$v/f_%05d.jpg -i music-$v.wav -map 0:v -map 1:a -c:v libx264 -preset slow -crf 20 -maxrate 10M -bufsize 24M -pix_fmt yuv420p -profile:v high -movflags +faststart -c:a aac -b:a 256k -shortest onehome-reel-v20-$v.mp4
done
