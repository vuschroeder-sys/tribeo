#!/bin/sh
# Takes the pictures with headless Chrome and a throwaway profile.
# Usage: shoot.sh d e f   (looks a to c show two phones, d to f three)
cd "$(dirname "$0")" || exit 1
P=$(mktemp -d)
for l in "$@"; do
T=994; case $l in a|b|c) W=964;; f[234]) W=1416; T=1940;; *) W=1416;; esac
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --user-data-dir="$P" --no-first-run --allow-file-access-from-files --hide-scrollbars --force-device-scale-factor=2 --window-size=$W,$T --virtual-time-budget=8000 --screenshot="$PWD/../look-$l.png" "file://$PWD/look-$l.html" 2>/dev/null
done
rm -rf "$P"
