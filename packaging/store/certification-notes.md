# Notes for certification

Paste into Partner Center > Submission options > Notes for certification.

---

Dream UI adds optional parts to the Windows 11 desktop: a notch at the top centre,
a dock, a top bar, hot corners and a search launcher. No account, no server, no
purchases. Needs Windows 11 24H2 or later.

**What it changes, and how to turn it off**

* It draws its own windows. It does not change files, other apps or saved Windows
  settings.
* Only the option "Replace the Windows taskbar with the Dock" (Settings > General)
  hides the taskbar, while the app runs. It is off after installing and asks "Keep
  it?" for 15 seconds.
* Turn everything off: Settings, big switch at the top. Or the tray icon > Turn
  off. Or Ctrl+Alt+Shift+R at any time.
* Before uninstalling nothing needs to be done. If the taskbar should ever stay
  hidden, signing out brings it back.

**How to test, five minutes**

1. Start it. A short welcome offers sets of parts. Choose "Minimal", then Keep.
2. Settings > Notch > on. Rest the pointer at the top centre: it opens.
3. Settings > Home: switch other parts on and off.
4. Settings > General: "Start with Windows" (off at first).
5. The big switch: everything disappears, Windows is as before.

**Permissions**

* Notifications: off until Settings > Notch > "Notifications of your apps" is
  switched on; then Windows asks too. Shown in the notch, never saved or sent.
* Weather: off until a city is picked from a list in the app. Asks api.met.no (MET Norway) about its position.
* Clipboard history and screen time: off by default, stay on the PC.
