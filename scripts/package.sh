#!/bin/sh
# Packages dist/ into an .ipk in build/ using the webOS CLI (installed as a dev dependency).
# `--no-minify` because ares' legacy minifier cannot parse modern bundler output.
set -e
cd "$(dirname "$0")/.."
npm run build >/dev/null || { echo "build failed" >&2; exit 1; }
# Ship this project's own licence next to the third-party ones (public/licenses/).
mkdir -p dist/licenses
cp LICENSE dist/licenses/LICENSE.txt
mkdir -p build
rm -f build/*.ipk
# Quick Panel travels inside Ember; the "Quick Panel" row in Settings installs it from there.
sh scripts/package-panel.sh >/dev/null || { echo "panel build failed" >&2; exit 1; }
mkdir -p dist/panel
# Not named .ipk: ares-package silently leaves an .ipk inside an app out.
cp build/panel/*.ipk dist/panel/quickpanel.bin
node scripts/clean-ipk.mjs dist/panel/quickpanel.bin
npx ares-package dist services/tld.my.customlauncher.ssap --no-minify -o build
ar p build/*.ipk data.tar.gz | tar -tzf - | grep -q 'panel/quickpanel\.bin$' || { echo "Quick Panel is missing from the package" >&2; exit 1; }
echo "Packaged: $(ls build/*.ipk)"
