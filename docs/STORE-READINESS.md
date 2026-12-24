# Microsoft Store readiness

Checked on 2026-12-22 against Microsoft's own pages: [Store Policies 7.20](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies)
(effective 22 October 2026), [how packaged desktop apps run](https://learn.microsoft.com/en-us/windows/msix/desktop/desktop-to-uwp-behind-the-scenes),
[flexible virtualization](https://learn.microsoft.com/en-us/windows/msix/desktop/flexible-virtualization),
[capabilities](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/app-capability-declarations),
[package requirements](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/app-package-requirements)
and [notification listener](https://learn.microsoft.com/en-us/windows/apps/develop/notifications/app-notifications/notification-listener).

## Two flavours

| | Direct | Store |
|---|---|---|
| Comes from | our installer | the Microsoft Store (MSIX) |
| Updates | our own check, later signed updates | only the Store |
| Start with Windows | a Run value | the package's start-up task, off at first |
| Its files | `%APPDATA%\UISystem`, `%LOCALAPPDATA%\UISystem` | the package's `LocalState`, removed with the app |
| Safety net at sign-in | RunOnce | not needed: nothing outlives a sign-out (below) |
| Advanced module (Windhawk) | never part of either build | never |

One switch builds it: the Cargo feature `store` and `VITE_FLAVOUR=store`.
`node scripts/store/build.mjs` builds, packs and reads back the package and fails
if any text of the other flavour, or any unexpected program file, is inside.

## Policies that matter to us

| Policy | What it asks | Where we stand |
|---|---|---|
| 10.1.1 | Unique name, no claims to be someone else, value clear on first run | Name not searched in the trademark registers (NAMING.md). First run explains itself |
| 10.1.3 | At most seven search terms, no other products' names | Done in `packaging/store/listing/en-us.md` |
| 10.2.2 | No code from elsewhere that changes what the app does | Done: no code is downloaded, updater left out |
| 10.2.4 | Dependencies named at the start of the description | None beyond WebView2, part of Windows 11 |
| 10.2.7 | Clean uninstall, and tell people how | Done: Settings > About, SUPPORT.md |
| **10.2.8** | **Supported methods and the person's consent for any change to Windows' settings or experience** | See the next section. Our biggest risk |
| 10.3 | Testable | `packaging/store/certification-notes.md` |
| 10.4.2 | Starts promptly, shuts down gracefully | Leaves when Windows asks (`ENDSESSION_CLOSEAPP`), tested as a message |
| 10.5.1 | Privacy policy, always for desktop apps, reachable in the listing | [PRIVACY.md](../PRIVACY.md) |
| 10.5.2 | Opt-in before anything personal goes to a third party, and a way back | Weather: off until a city is picked; switch in the notch's settings |
| 10.5.4 | Personal information stored with modern cryptography | Done: everything personal is sealed for the Windows account (DPAPI) in this flavour (`seal.rs`) |
| 10.6 | Only capabilities that are needed | Four, below |
| 10.8 | Non-games may use the Store's or a secure third-party purchase | No purchases now |
| 11.11 | IARC age rating questionnaire | Owner, at submission; nothing in the app raises it |

## What we change in Windows, and policy 10.2.8

| Change | Method | Consent | If the process is ended without warning |
|---|---|---|---|
| Taskbar hidden, only with "Replace the Windows taskbar" | `ShowWindow` on Explorer's own window. Public, but Microsoft may call this use unsupported | Off for new installs; a switch, then "Keep it?" for 15 s | Stays hidden until Explorer restarts or you sign out. The Windows key still works |
| Space for the top bar | App bar (documented) | Switching the bar on | Windows takes it back itself |
| Space of the hidden taskbar | Work area for this session, never saved | Same switch | Back at sign-in |
| Volume, brightness, radios, media | Documented interfaces | You press the control | Nothing to undo |
| Everything else | Only our own windows | – | Disappears with us |

**The first and third row are not in the Store flavour** (a compile switch, since
22 December 2026): there the dock always sits above the taskbar. With them went
the only thing that could outlive the process.

## Feature by feature: will it pass?

Our reading of policies 7.20, which is not Microsoft's answer. The policies do
not mention hooks, input capture, startup entries or the taskbar by name; the
sentence that decides is 10.2.8: *"use supported methods and must obtain user
consent to change any user's Windows settings, preferences, settings UI, or
modify the user's Windows experience in any way"*. Reviewers judge it case by case.

| Feature | How it works | Verdict |
|---|---|---|
| **Dock replaces the taskbar** | Hides Explorer's own window, frees its space, hides it again when Explorer shows it | **Left out of the Store flavour**: no supported method exists to hide the taskbar. The dock sits above it |
| **Grab the desktop to switch desktops** | A low-level mouse hook for the whole session, UI Automation to see whether the desktop is under the hand, sent mouse and key input | **Left out of the Store flavour**: 10.2.8 names accessibility APIs used in ways they are not meant for. Its code and its mouse hook are not in that build |
| **Live wallpaper** | Our window made a child of Explorer's desktop window | **At risk.** Others of this kind are in the Store, but the method is not documented. Off by default. Justify it; be ready to leave it out |
| Desktop strip, switching desktops | Reads Explorer's list from the registry, sends Windows' own shortcut | Unsure. Read only and harmless, but the registry key is not documented |
| Hot corners | Watch the pointer's place; no hook | Likely fine: off by default, a choice per corner |
| Bringing a window to the front | A tap of Alt sent when Windows refuses | Unsure: a known trick, not a supported method |
| Hotkeys (launcher, restore) | `RegisterHotKey` | Fine: documented |
| Top bar | App bar | Fine: documented |
| Reading other apps' notifications | `UserNotificationListener`, our consent, then Windows' | Likely fine with a justification. Shown in memory, never sent (10.5) |
| Clipboard history, screen time | Documented events, off by default | Fine with the privacy policy; screen time will be asked about |
| Lock screen still | `LockScreen.SetImageFileAsync`, the old one kept | Fine: supported, asked for each time |
| Volume, brightness, Wi-Fi, Bluetooth, media | Documented interfaces, only when pressed | Fine |
| Start with Windows | The package's startup task, off at first | Fine |
| Weather | Only when switched on, sends only the picked city's position | Policy: fine. Source: MET Norway, whose licence allows commercial use (THIRD_PARTY.md, Services) |
| Voice control (not built) | Microphone, on this PC only | Possible: needs the `microphone` capability, a clear sign while listening, off by default |
| Our own updater | Left out of the Store build (compile switch, checked by the build) | Fine |
| The watchdog, a second program | Ours, in the package, started by the app, ends with it | Likely fine: explained in the certification notes |

The first two rows are a compile switch (Cargo feature `store`, `VITE_FLAVOUR`):
`plan()` refuses them whatever a settings file says, `grab_none.rs` stands in for
`grab.rs`, and the pages do not have the switches. `scripts/store/build.mjs` fails
if the program holds a hook or the pages hold those words.

## The process can disappear at any time

An update or removal through the Store ends *every* process of the package,
the watchdog too, and nothing of ours runs afterwards.

1. Windows first asks the app to close. We restore Windows at once and leave.
2. If it does not ask, nothing can be left over: this flavour never hides the
   taskbar. (In the direct flavour a hidden taskbar could be left over. It is a
   runtime state that Explorer forgets; signing out always ends it.)
3. The next start checks for leftovers, even while the app is off.
4. Nothing is written to Windows' settings, so there is nothing to repair.

## Capabilities, and why

| Capability | Why | For the reviewer |
|---|---|---|
| `runFullTrust` (restricted, justified in Submission options) | A desktop program that draws over the desktop, reads window positions and places bars | "Dream UI is a Win32 desktop app. It needs full trust to show a dock and bars beside other apps' windows, follow the foreground window, and register app bars." |
| `userNotificationListener` | Shows notifications in the notch, only after our own consent screen and Windows' question | Off by default; in memory only |
| `bluetooth` (not declared yet) | Battery rings of connected devices | An ordinary device capability, not a restricted one, so it needs no special approval and should not block certification; policy 10.6 asks that it is really used. Without it the package may show no devices, and nothing else changes. To be tried with a test package |
| `radios` | Wi-Fi and Bluetooth switches in Control Centre | Used when pressed |
| `internetClient` | Weather, off until a city is picked | api.met.no only |

Not declared: microphone (added only if voice control ships), location, webcam,
`unvirtualizedResources` (the Store rarely approves it, and we do not need it).

## Notifications with a package identity

The code is the same in both flavours: consent screen, then
`RequestAccessAsync`, then reading. In the package the capability above gives it
an official basis. If access is withdrawn, Windows returns nothing instead of an
error, so we ask for the status before each read. **Live test owed:** needs the
installed package.

## Accessibility

Settings works by keyboard, names its controls and follows contrast themes and
Reduce Motion. Do not tick "tested for accessibility" in Partner Center before the
pass in COMPLETION.md is done.

## Only the owner can do

- [ ] Open a developer account. Individual accounts are free and need an ID
      check and a personal Microsoft account. If the app is sold as a business,
      Microsoft asks for a company account (policy 10.14).
- [ ] Confirm the rights to the logo and have the name searched (NAMING.md).
      The logo of 23 December 2026 shows "9:41", a notch and a home line, which people
      know from Apple: have that looked at too.
- [ ] **The names "Mac Notch", "Mac x Window Dock" and "Mac x Window Bar" are
      working names.** "Mac" is Apple's trademark: they need a trademark check and
      a Store review before any public release. All three are in one file,
      `app/src/lib/names.ts`; changing them there changes them everywhere.
- [ ] **Other names that lean on someone else's product** (looked for in everything the
      app shows, 2026-12-23; nothing renamed, the owner decides):

      | Now | Where | A neutral name |
      |---|---|---|
      | Full Mac | preset | Everything |
      | Mac top bar only | preset | Top bar only |
      | Mac dock only | preset | Dock only |
      | Mac Classic (folder `mac-classic`) | UI pack | Classic |
      | "The parts of a Mac desktop you like" | first setup | "The parts of a desktop you like" |
      | "A Spotlight-style search" | Features, Search launcher | "A quick search" |
      | Control Centre, also written Control Center | Features, top bar | Quick controls, one spelling |

      Hot corners, Dock, Notch, Window overview and Launcher are plain words. No Apple
      picture, font, sound or wallpaper is in the app. Comments in the code that say
      "macOS" are not seen by anyone, but a public repository shows them.
- [ ] Reserve the name (kept for three months), then copy the product identity
      into `packaging/store/identity.json`.
- [x] Weather: MET Norway instead of Open-Meteo (its free service is for non-commercial use).
- [ ] **PLACEHOLDER, blocks every release: the weather contact.** MET Norway's terms
      ask for a way to reach the maker. Put a web page or an e-mail address of the
      product (not a private one) in `app/src-tauri/data/weather-contact.txt`.
      `node scripts/release/checklist.mjs` refuses until then, and `release.sh`
      asks it before it builds or publishes.
- [ ] Weather: decide about a small caching proxy if many people use it.
- [ ] Upload the package, texts, pictures; answer the age questionnaire; paste
      the certification notes and the four reasons above.
- [ ] Test the package on an own PC or in Windows Sandbox first (list below).

## Owed: needs a PC where a test package may be installed

- [ ] Install, start, turn on and off, update, remove; Windows normal each time.
- [ ] Remove while the dock and the notch are open.
- [ ] Start with Windows on and off, also switched off in Windows' Startup page.
- [ ] Notifications: allow, withdraw, allow again.
- [ ] Dragging a picture out of the clipboard page into another app.
- [ ] The Windows App Certification Kit.
