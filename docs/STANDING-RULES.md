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
* Nothing is deleted. Every setting is backed up before it changes and restored
  on every way out.
* Stop when D: has less than 5 GB free.
* Work on the taskbar or reserved screen space needs the owner's approval.
* On "stop": everything Off, Windows and all settings restored, PROGRESS.md
  updated, committed and pushed, the safety check run.
* Windows is normal whenever work stops.
