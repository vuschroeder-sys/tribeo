#!/bin/sh
# Turns drawings.js into the app's image files: one plain and one picked version per category.
# Usage: export-drawings.sh f5   (a name from palettes.js)
cd "$(dirname "$0")" || exit 1
T=${1:?name from palettes.js, such as f5}
one(){ P=$(mktemp -d); "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --user-data-dir="$P" --no-first-run --allow-file-access-from-files --hide-scrollbars --default-background-color=00000000 --force-device-scale-factor=3 --window-size=216,162 --screenshot="$PWD/../../assets/drawings/$1$2.png" "file://$PWD/drawing.html#$1.$3.$T" 2>/dev/null; rm -rf "$P"; }
for k in culture_stage going_out_social sport_outdoors learning_creative business_networking community_engagement kids_family other; do
one $k "" plain & one $k -picked picked & wait
done
