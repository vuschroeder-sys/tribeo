#!/bin/sh
# Turns portraits.html into the app's image files.
cd "$(dirname "$0")" || exit 1
one(){ P=$(mktemp -d); "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --user-data-dir="$P" --no-first-run --allow-file-access-from-files --hide-scrollbars --force-device-scale-factor=2 --window-size=200,200 --screenshot="$P/a.png" "file://$PWD/portraits.html#$1" 2>/dev/null; sips -s format jpeg -s formatOptions 80 "$P/a.png" --out "../../assets/portraits/$1.jpg" >/dev/null; rm -rf "$P"; }
for pair in "mara jonas" "elif samir" "lotte kofi" "ida tobias" "you1 you2" "you3 you3"; do set -- $pair; one "$1" & [ "$1" = "$2" ] || one "$2" & wait; done
