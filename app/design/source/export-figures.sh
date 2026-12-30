#!/bin/sh
# Turns the figures of direction A in figures.js into the app's image files: one plain and one picked per category.
cd "$(dirname "$0")" || exit 1
one(){ P=$(mktemp -d); "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --user-data-dir="$P" --no-first-run --allow-file-access-from-files --hide-scrollbars --default-background-color=00000000 --force-device-scale-factor=3 --window-size=216,162 --screenshot="$PWD/../../assets/drawings/$1$2.png" "file://$PWD/figure.html#$1.$3" 2>/dev/null; rm -rf "$P"; }
for pair in "culture_stage going_out_social" "sport_outdoors learning_creative" "business_networking community_engagement" "kids_family other"; do
set -- $pair
one "$1" "" plain & one "$1" -picked picked & one "$2" "" plain & one "$2" -picked picked & wait
done
