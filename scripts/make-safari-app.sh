#!/bin/sh
# Wraps extension/ in a macOS app with Apple's converter, then builds it.
# Needs the full Xcode app (Mac App Store), not just the Command Line Tools.
set -e
cd "$(dirname "$0")/.."

if ! xcrun --find safari-web-extension-converter >/dev/null 2>&1; then
  echo "Xcode is needed. Install it from the Mac App Store, open it once, then run:" >&2
  echo "  sudo xcode-select -s /Applications/Xcode.app/Contents/Developer" >&2
  exit 1
fi

if [ ! -d safari/GPGmail ]; then
  xcrun safari-web-extension-converter extension \
    --project-location safari \
    --app-name GPGmail \
    --bundle-identifier local.gpgmail \
    --macos-only --copy-resources --no-open --no-prompt --force
else
  # Project already exists: refresh the copied extension files.
  RES="$(dirname "$(find safari/GPGmail -name manifest.json -path '*Resources*' | head -1)")"
  [ -n "$RES" ] && [ "$RES" != "." ] || { echo "Can't find the extension Resources folder; delete safari/ and rerun." >&2; exit 1; }
  rsync -a --delete extension/ "$RES/"
fi

xcodebuild -project safari/GPGmail/GPGmail.xcodeproj -scheme GPGmail \
  -configuration Release -derivedDataPath safari/build \
  CODE_SIGN_IDENTITY="-" CODE_SIGNING_REQUIRED=NO build

APP="safari/build/Build/Products/Release/GPGmail.app"
echo
echo "Built $APP"
echo "Open it once (open \"$APP\"), then enable GPGmail in Safari > Settings > Extensions."
