#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
rm -rf "$ROOT_DIR/apps/desktop/dist" "$ROOT_DIR/apps/desktop/tsconfig.tsbuildinfo"

echo "[1/4] Building all required shared packages and desktop apps..."
pnpm --filter "@officex/desktop..." \
  --filter "@officex/launcher..." \
  --filter "@officex/word..." \
  --filter "@officex/excel..." \
  --filter "@officex/powerpoint..." \
  --filter "@officex/ai..." \
  --filter "@officex/settings..." \
  --filter "@officex/updater-ui..." \
  --filter "@officex/recovery-ui..." \
  --if-present run build

TARGET_ARCH="${MAC_ARCH:-all}"
if [ "${SKIP_HARDENING:-0}" != "1" ]; then
  echo "[2/4] Hardening preload & renderers (obfuscate)..."
  node "$ROOT_DIR/scripts/obfuscate-release.mjs" --target=all
  if [ "$TARGET_ARCH" = "arm64" ] && [ "$(uname -m)" = "arm64" ]; then
    echo "  -> compiling native arm64 Bytenode .jsc..."
    node "$ROOT_DIR/scripts/compile-bytenode.mjs"
  elif [ "$TARGET_ARCH" = "x64" ] && [ "$(uname -m)" = "x86_64" ]; then
    echo "  -> compiling native x64 Bytenode .jsc..."
    node "$ROOT_DIR/scripts/compile-bytenode.mjs"
  else
    echo "  -> multi-arch build: obfuscating main/index.js safely for both arm64 & x64..."
    node "$ROOT_DIR/scripts/obfuscate-release.mjs" --target=main-fallback
  fi
fi

echo "[3/4] Packaging macOS DMG (Electron Fuses via afterPack)..."
if [ "$TARGET_ARCH" = "arm64" ]; then
  CSC_IDENTITY_AUTO_DISCOVERY="${CSC_IDENTITY_AUTO_DISCOVERY:-false}" \
    pnpm --filter @officex/desktop exec electron-builder --mac --arm64 --publish never
elif [ "$TARGET_ARCH" = "x64" ]; then
  CSC_IDENTITY_AUTO_DISCOVERY="${CSC_IDENTITY_AUTO_DISCOVERY:-false}" \
    pnpm --filter @officex/desktop exec electron-builder --mac --x64 --publish never
else
  CSC_IDENTITY_AUTO_DISCOVERY="${CSC_IDENTITY_AUTO_DISCOVERY:-false}" \
    pnpm --filter @officex/desktop exec electron-builder --mac --arm64 --x64 --publish never
fi

echo "[4/4] Done! Artifacts in $ROOT_DIR/release:"
ls -lh "$ROOT_DIR/release/Talos-Office-arm64.dmg" "$ROOT_DIR/release/Talos-Office-x64.dmg" 2>/dev/null || ls -lh "$ROOT_DIR/release"
