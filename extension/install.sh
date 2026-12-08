#!/usr/bin/env bash
# Opens everything needed to load Krillionite as an unpacked Chrome extension.
# Chrome does not allow a script to install an unpacked extension, so the last
# steps are done in Chrome's own page.
set -euo pipefail

dir="$(cd "$(dirname "$0")" && pwd -P)"
chrome="/Applications/Google Chrome.app"

if [ ! -f "$dir/manifest.json" ]; then
  echo "manifest.json not found next to this script: $dir" >&2
  exit 1
fi

printf '%s' "$dir" | pbcopy
open -R "$dir/manifest.json"
if [ -d "$chrome" ]; then
  open -a "Google Chrome" "chrome://extensions"
else
  echo "Google Chrome not found in /Applications; open chrome://extensions in your browser." >&2
fi

cat <<EOF
The extension folder path is on your clipboard:
  $dir

In the Chrome window:
  1. Turn on "Developer mode" (top right).
  2. Click "Load unpacked" and paste the path (Cmd+Shift+G, then Cmd+V).
  3. Click Details on the Krillionite card, then Extension options, and save your API key.

Then open http://localhost:3051/ and press "Solve prompt" in the panel.
EOF
