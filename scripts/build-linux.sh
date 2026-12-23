#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
rm -rf "$ROOT_DIR/apps/desktop/dist" "$ROOT_DIR/apps/desktop/tsconfig.tsbuildinfo"

echo "[1/3] Building shared packages and desktop apps..."
PKGS=(
  @officex/icons
  @officex/registry
  @officex/api-client
  @officex/desktop-runtime
  @officex/window-manager
  @officex/updater
  @officex/spreadsheet-core
  @officex/presentation-core
  @officex/launcher
  @officex/word
  @officex/excel
  @officex/powerpoint
  @officex/ai
  @officex/settings
  @officex/updater-ui
  @officex/recovery-ui
  @officex/desktop
)
for p in "${PKGS[@]}"; do
  echo "  -> building $p"
  pnpm --filter "$p" build
done

if [ "${SKIP_HARDENING:-0}" != "1" ]; then
  echo "[2/4] Hardening preload, renderers (obfuscate) & main (Bytenode .jsc)..."
  node "$ROOT_DIR/scripts/obfuscate-release.mjs" --target=all
  node "$ROOT_DIR/scripts/compile-bytenode.mjs"
fi

echo "[3/4] Packaging Linux AppImage and deb (Electron Fuses via afterPack)..."
pnpm --filter @officex/desktop exec electron-builder --linux --x64 --publish never

echo "[4/4] Done! Artifacts in $ROOT_DIR/release:"
ls -lh "$ROOT_DIR/release/Talos-Office.AppImage" "$ROOT_DIR/release/Talos-Office.deb" 2>/dev/null || ls -lh "$ROOT_DIR/release"
