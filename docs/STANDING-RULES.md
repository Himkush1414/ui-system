# Standing rules

Read this file at the start of every session. These rules apply to all work.

## 1. Push hygiene: nothing valuable leaves this PC

* Before every commit: the secret scan on what is staged, and `git diff --stat`
  read for files that were not meant. `scripts/dev/ship.sh` does both and prints
  the list.
* `.gitignore` covers: `.env`, `reference/`, signing and updater private keys,
  certificates, build output, logs, crash dumps, local databases, test data,
  session logs, backups, and anything personal or about the business.
* Never commit reference material (videos, copies of other projects, design
  documents, recordings) or an asset whose licence has not been checked.
* Something secret or valuable found: do not push. Unstage it, ignore it, move
  it outside the repository, tell the owner. Pushed already: tell the owner at
  once what and where. Never rewrite history or force-push without approval.
* Report which author email new commits use. Never change the global git config.
* One pull request, one small change, a clear title, passing checks
  (`scripts/dev/check.sh`: typecheck, clippy, all tests), then merged with the
  ship script. No force-push.

## 2. Ready for the Microsoft Store in every change

* Everything works as a packaged (MSIX) app: per-user data only, nothing written
  to Program Files or HKLM, no admin rights, no files outside the app's folders.
* Two clean flavours. Store: never updates itself, no code path downloads or runs
  a program. Direct: our own signed updater.
* As few capabilities as possible, each one explained in STORE-READINESS.md.
* A feature that may not pass certification is named there, honestly.
* PRIVACY.md stays true with every change. Nothing is published to the Store by
  anyone but the owner.

## 3. Windows and its security are left alone

* Never touch Defender, SmartScreen, UAC, the firewall, Windows Update, policies,
  credentials, security settings or any antivirus.
* No elevation, no drivers, no code injected into other processes, no hooking of
  other apps, no hidden persistence, nothing that looks like malware. Start with
  Windows: per user, opt-in, backed up.
* No telemetry. No network calls except the approved ones: the update check, and
  the optional weather.
* Anything outside these rules: stop and ask first, with the risk explained. When
  in doubt, don't.

## 4. Premium polish on everything

* One design system: spacing, type (open-licence fonts), one icon family, radii,
  shadows, glass, and shared motion tokens. No one-off values.
* 60 frames a second: measure the dock's magnification, the notch opening and
  closing, and the window overview. Reduced motion is respected.
* Every control has hover, pressed, focus, disabled, loading, empty and error
  states. No placeholder text, debug UI or dead buttons. Every string is read.
* Sharp at 100, 125, 150 and 200 % and on several monitors. Light and dark,
  contrast and the keyboard are checked.
* Idle CPU and memory stay low; numbers go into PROGRESS.md.
* Look at the screenshots before and after with a critical eye, and go on until
  it looks like a paid product. Checklist per module: POLISH.md.
* Open-licence assets only. No Apple names, logos, icons, fonts or wallpapers.

## 5. Always

* Chrome, Brave and Terminal are never closed or touched. Tests use Notepad and
  generated data, in bursts of 2 minutes at most, then Off and
  `scripts/safety-check.ps1`.
* The one exception to "nothing is deleted" (owner, 22 Dec 2026): `target\debug`,
  and nothing else, may be deleted, and only when D: has less than 10 GB free.
  First check that it is the real folder (no junction), ignored by git and only
  build output. In every other case, ask. `scripts/check-disk.ps1` tells.
  Section 6 (added the same day) names a few more things.
* Nothing is deleted. Every setting is backed up before it changes and restored
  on every way out.
* Stop when C: or D: has less than 5 GB free.
* Work on the taskbar or reserved screen space needs the owner's approval.
* On "stop": everything Off, Windows and all settings restored, PROGRESS.md
  updated, committed and pushed, the safety check run.
* Windows is normal whenever work stops.

## 6. A light neighbour: disk and memory

Three projects share this PC's drives and memory (owner, 22 Dec 2026).

* `scripts/check-disk.ps1` when work starts and after every build or burst of
  tests: free space on C: and D:, and the size of what is ours. Under 5 GB free on
  C: or D:: stop and tell the owner.
* May be deleted, ONLY inside this repository and only because it can be made
  again: `target\debug` (when D: has under 10 GB free), `incremental` folders,
  `dist`, tool caches, our own temporary files (one ignored folder, `.tmp`, emptied
  after each burst by `scripts/dev/clean-tmp.sh`) and our own logs older than 7
  days. The path is checked before each deletion, and it is noted in PROGRESS.md.
* Never deleted: `target\release`, source, docs, `.git`, `reference\`, `.env`,
  signing keys, UISystem-Originals, Claude Code's session files, anything outside
  this repository, anything of another project. Shared caches (Cargo, rustup, npm,
  pip) are not ours: their size is reported (`-Caches`), they are never cleared.
* Cargo's jobs are capped in this repository's `.cargo/config.toml` only. Builds and
  tests run at Below Normal priority (`scripts/dev/win.sh`), one heavy build at a
  time. Nothing keeps running afterwards; only processes we started are ended, by
  their id. No binaries, videos or big pictures in git.
* The app stays light: caches with a size cap that clean themselves (album art about
  50 MB), logs that rotate and hold nothing personal, an uninstall that removes all
  our data, and "Clear caches" on the General page (ours only, asks first).
* The build stays compact, measured first: LTO, strip, unused dependencies, dead CSS,
  doubled icons. Whatever hurts smooth movement or the watchdog's tests is dropped.
  Installer size, installed size and memory at rest go into PROGRESS.md.

## 7. Light testing

The owner's PC lagged badly on 24 December 2026, mostly because of our own tests
(owner, 25 Dec 2026). Other projects run beside us: never touch their processes,
caches or WSL distros.

* Page and picture tests: each with its one browser, never more than 3 browsers at a time (a second and a
  third only with 1.5 GB more free for each that runs; under 2 GB the youngest is ended and runs again later), at Below Normal priority. After every run, what we started is closed by its id, and
  then it is checked that no browser of ours is left.
* No test leaves anything running. Free memory is written down before and after each
  burst. Under 3 GB free: pause and wait. If it stays low: stop.
* No parallel builds. Builds at Below Normal priority. Heavy work only when needed.
* A live test that seems to cause dead places for clicks in Explorer, or lag: run the
  live tests one by one, light, with the grid of click points after each, find the
  one, and repair or drop it. Explorer is never restarted by us.
* At the end of each part, the memory and processor use of our own work is reported.
* WSL is looked at only: no `wsl --shutdown`, no distro stopped, no `.wslconfig`
  changed. The proposal is in WSL-PLAN.md; the owner applies it.
* **Live tests and the owner's settings:** a test that changes `config.json` first calls `scripts/test/keep.ps1`, which
  puts a copy on disk (`reference/kept-settings`: never published, and not in `.tmp`, which is emptied). Never cut a live test short: no pipe into
  `Select-Object -First`, no `timeout` around it. That ends it before it has put the settings back, which happened on
  25 December 2026. After every live test: the safety check, all of it, before anything else.
