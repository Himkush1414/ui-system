# Building from source

Requirements: Windows 11 x64, Rust (stable, MSVC), Visual Studio Build Tools
(C++), Node.js 22+.

```powershell
cd app
npm ci
npx tauri build            # target\release\ui-system.exe
cargo build --release -p ui-system-watchdog
```

Tests: `scripts\test\pure.ps1` (no Windows changes). Live tests are in
`scripts\test` and follow the rules in [SAFETY.md](SAFETY.md).

README pictures: `scripts\readme\shots.ps1` (a debug-only showcase window with
demo content), then `python3 scripts/readme/make-images.py <shots folder>`.

Design notes: [DESIGN_SPEC.md](DESIGN_SPEC.md) · decisions:
[DECISIONS.md](DECISIONS.md) · safety: [SAFETY.md](SAFETY.md).

## Before a release

    node scripts/release/checklist.mjs

It refuses while anything is open. Now: the weather contact is still a
placeholder ([STORE-READINESS.md](STORE-READINESS.md), "Only the owner can do").

## The Microsoft Store flavour

    node scripts/store/build.mjs            # release build, package, read back
    uv run --with pillow --with resvg-py python scripts/store/assets.py   # after the logo changed

The package lands in `target\store-package\`, unsigned (the Store signs it). It is
never installed by any script here. Windows' own packaging library checks the
manifest, so no Windows SDK is needed. What to fill in and what is owed:
[STORE-READINESS.md](STORE-READINESS.md).
