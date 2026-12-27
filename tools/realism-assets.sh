#!/bin/sh
# Run from second/. Project only the documented faces, preserving original markings.
set -eu
ffmpeg -loglevel error -ss 21 -i picandvideo/0fea17ff4236bf99d6a387597ce76506.mp4 -frames:v 1 -f image2pipe -vcodec png - |
convert - -virtual-pixel edge -define distort:viewport=360x182+0+0 +distort Perspective '7,232 0,0 341,400 359,0 58,389 0,181 318,531 359,181' -colorspace Gray -level 8%,84% -quality 95 assets/panel-document.webp
convert ../docs/realism/references/open-real.jpg -virtual-pixel edge -define distort:viewport=190x218+0+0 +distort Perspective '292,237 0,0 478,205 189,0 355,451 0,217 527,409 189,217' -gamma 1.22 -quality 96 assets/door-board.webp
