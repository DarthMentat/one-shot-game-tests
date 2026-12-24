#!/bin/bash
# base model (left) beside the refined one from art/ (right): test/compare.sh KIND[#variant] [extra viewer arguments: --yaw .6 --close .5 (nearer) --damage --wreck --charge ...]
# writes shots/cmp_KIND.png. Shared files are not touched, so several people can work at once.
K=${1//:/#}; shift; F=${K//#/_}; N=shots/cmp_$F; T=${N}_t$$
node tools/refine.mjs pack "$K" --out $T.bin | grep -v "^  .*: base (" || exit 1
V=${K//#/:}; node test/view.mjs ${T}a --kinds "$V" --theme 0 --yaw .6 "$@" --base 1 >/dev/null & node test/view.mjs ${T}b --kinds "$V" --theme 0 --yaw .6 "$@" --bin $T.bin | tail -1; wait
ffmpeg -loglevel error -y -i ${T}a.png -i ${T}b.png -filter_complex "[0]crop=ih*1.15:ih[a];[1]crop=ih*1.15:ih[b];[a][b]hstack" $N.png; rm -f ${T}*; echo $N.png
