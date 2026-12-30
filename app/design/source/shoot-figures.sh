#!/bin/sh
# Turns figures.html into ../figures-proposals.png and one picture per direction.
cd "$(dirname "$0")" || exit 1
one(){ P=$(mktemp -d); "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --user-data-dir="$P" --no-first-run --allow-file-access-from-files --hide-scrollbars --force-device-scale-factor=2 --window-size="$3" --screenshot="$PWD/../$2.png" "file://$PWD/figures.html#$1" 2>/dev/null; rm -rf "$P"; }
one "" figures-proposals 1412,1420 & one a figures-a 500,1420 & one b figures-b 500,1420 & one c figures-c 500,1420 & wait
