#!/bin/sh
# Builds the Quick Panel overlay app (overlay/) into build/panel/*.ipk. Kept out of build/ itself, which install.sh reads.
set -e
cd "$(dirname "$0")/.."
rm -rf build/panel
mkdir -p build/panel/app
node overlay/build.mjs
cp overlay/appinfo.json overlay/index.html public/icon.png public/largeIcon.png build/panel/app/
npx --no-install ares-package build/panel/app --no-minify -o build/panel
