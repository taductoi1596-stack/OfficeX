#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "[1/3] Building shared packages and desktop apps..."
PKGS=(
  @officex/icons
  @officex/registry
  @officex/api-client
  @officex/desktop-runtime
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

echo "[2/3] Packaging Linux AppImage and deb..."
pnpm --filter @officex/desktop exec electron-builder --linux --x64 --publish never

echo "[3/3] Done! Artifacts in $ROOT_DIR/release:"
ls -lh "$ROOT_DIR/release/Talos-Office.AppImage" "$ROOT_DIR/release/Talos-Office.deb" 2>/dev/null || ls -lh "$ROOT_DIR/release"
