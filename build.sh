#!/usr/bin/env bash
set -euo pipefail

echo "━━━ Building Rust → WASM ━━━"
wasm-pack build terrain-wasm \
  --target web \
  --out-dir ../src/wasm \
  --release

# Optimise with wasm-opt if available
if command -v wasm-opt &> /dev/null; then
  echo "━━━ Optimising with wasm-opt ━━━"
  wasm-opt -O4 --enable-simd \
    src/wasm/terrain_wasm_bg.wasm \
    -o src/wasm/terrain_wasm_bg.wasm
fi

echo "━━━ Building React app ━━━"
npm run build

echo "✓ Done"