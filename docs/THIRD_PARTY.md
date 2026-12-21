# Third-party code and licences

`THIRD_PARTY_NOTICES.txt` lists every package in the shipped app with its full
licence text. It is made by `scripts/audit/licences.mjs` from the real
dependency tree of the Windows build and the bundled npm packages, and
`scripts\test\pure.ps1` fails when it is out of date or when a package has a
licence that is not on the allowed list. GPL, AGPL and LGPL code is never used.

`scripts/audit/osv.mjs` checks the same packages for known vulnerabilities.
Advisories we accept are in `scripts/audit/accepted.json` with the reason.

## PixelPerch

Checked on 2026-12-21, version 1.3.0, https://github.com/Rover1218/PixelPerch.

| What | Licence | What we may do |
|---|---|---|
| Source code (`src/`, `scripts/`) | MIT, Copyright (c) 2026 Rover1218 (`LICENSE`, `Cargo.toml`) | Port or reuse, with the notice kept |
| Service logos (`res/brands/`) | Logos belong to their owners; drawings MIT (LobeHub) or CC0 (Simple Icons) | **Not used** |
| Its name, logo, icons, pictures, package and certificate | Not clearly covered as code | **Not used** |
| Run-time dependencies: chrono, serde, serde_json, toml, windows | MIT or Apache-2.0 | We already use serde, serde_json and windows |

Rules for anything ported: each file that uses its code says so at the top; the
copyright notice and the MIT text are in `scripts/audit/ported/` and so in
`THIRD_PARTY_NOTICES.txt`; nothing that calls the network is ported without
being opt-in, Off by default and listed under Privacy in the README; no
telemetry (PixelPerch has none).

Ported so far:

| Our file | From | What |
|---|---|---|
| `app/src-tauri/src/notch.rs` | `src/render/shoulder.rs` | Handing a Direct2D outline to Windows' compositor as a path (`GeometrySource`) |
| `app/src-tauri/src/notices.rs` | `src/notifications/listener.rs` | Reading the notification list by polling, through the generic toast binding |
| `app/src-tauri/src/clip.rs` | `src/clipboard/watch.rs`, `secret.rs` | Reading the clipboard's formats, and which marks mean "do not record" |
| `app/src-tauri/src/drag.rs` | `src/clipboard/dragout.rs` | The data object and drop source for dragging out |

The rest of the notch (outline, springs, shadow, pages, icons, settings) is our own.

## Services

| Service | Used for | Terms |
|---|---|---|
| Open-Meteo (open-meteo.com) | The notch's weather page, only when switched on and only for the place typed | Data CC BY 4.0, credited on the page. The free API is for **non-commercial use**: a sold version needs their paid plan, or a different source |
