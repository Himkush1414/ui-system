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
