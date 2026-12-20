#!/bin/bash
# Bakes Hopper's spoken lines: open-source speech synthesis (espeak-ng), pitched down,
# slowed and roughened with ffmpeg into an original deep, gravelly voice.
# Needs: espeak-ng, ffmpeg (with rubberband). Run from the repository root.
set -euo pipefail
OUT=public/voice
mkdir -p "$OUT"
TMP=$(mktemp -d)
say() { # say <file> <text>
  espeak-ng -v en-us+m7 -s 118 -p 12 -a 180 -g 4 -w "$TMP/$1.wav" "$2"
  ffmpeg -hide_banner -loglevel error -y -i "$TMP/$1.wav" \
    -af "rubberband=pitch=0.74:tempo=0.94,tremolo=f=52:d=0.45,lowpass=f=2800,bass=g=7:f=140,acompressor=threshold=-20dB:ratio=4,aecho=0.8:0.5:28:0.22,loudnorm=I=-15:TP=-1.5,apad=pad_dur=0.15" \
    -ar 22050 -ac 1 -codec:a libmp3lame -q:a 5 "$OUT/$1.mp3"
}
say where     "Where... am I."
say stay      "Stay close, girl."
say watching  "Something's watching us."
say stick     "That'll do."
say tigers    "Tigers."
say over      "It's over."
rm -rf "$TMP"
ls -la "$OUT"
