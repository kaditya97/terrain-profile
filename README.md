# 1. Install toolchain

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

```bash
cargo install wasm-pack
```

### create lib new (not needed, already implemented)

cargo new --lib terrain-wasm

# 2. Install JS deps

```bash
npm install
```

# 3. Build WASM + start dev server

```bash
npm run dev
```

# 4. Open http://localhost:5173

# Click "Draw Line" → click points on map → double-click to finish
