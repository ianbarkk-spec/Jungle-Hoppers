#!/bin/bash
# Builds the game and copies it into docs/, which GitHub Pages serves
# (Settings → Pages → Deploy from a branch → this branch, folder /docs).
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build
rm -rf docs/assets docs/anim docs/voice docs/icons docs/index.html docs/sw.js docs/manifest.webmanifest
cp -r dist/. docs/
touch docs/.nojekyll
echo "docs/ is ready to push"
