# Microsoft Store readiness

Checked on 2026-12-21 against Microsoft's own pages: [Store Policies 7.20](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies)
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
| 10.5.2 | Opt-in before anything personal goes to a third party, and a way back | Weather: off until a place is typed; switch in Settings |
| 10.5.4 | Personal information stored with modern cryptography | Done: everything personal is sealed for the Windows account (DPAPI) in this flavour (`seal.rs`) |
| 10.6 | Only capabilities that are needed | Four, below |
| 10.8 | Non-games may use the Store's or a secure third-party purchase | No purchases now (MONETIZATION.md) |
| 11.11 | IARC age rating questionnaire | Owner, at submission; nothing in the app raises it |

## What we change in Windows, and policy 10.2.8

| Change | Method | Consent | If the process is ended without warning |
|---|---|---|---|
| Taskbar hidden, only with "Replace the Windows taskbar" | `ShowWindow` on Explorer's own window. Public, but Microsoft may call this use unsupported | Off for new installs; a switch, then "Keep it?" for 15 s | Stays hidden until Explorer restarts or you sign out. The Windows key still works |
| Space for the top bar | App bar (documented) | Switching the bar on | Windows takes it back itself |
| Space of the hidden taskbar | Work area for this session, never saved | Same switch | Back at sign-in |
| Volume, brightness, radios, media | Documented interfaces | You press the control | Nothing to undo |
| Everything else | Only our own windows | – | Disappears with us |

**If Microsoft objects to hiding the taskbar:** the Store flavour can leave the
option out. The dock then sits above the taskbar, which already works and is the
default for new installs. Decide only if it happens.

## The process can disappear at any time

An update or removal through the Store ends *every* process of the package,
the watchdog too, and nothing of ours runs afterwards.

1. Windows first asks the app to close. We restore Windows at once and leave.
2. If it does not ask, only one thing can be left over: a hidden taskbar. It is a
   runtime state that Explorer forgets; signing out always ends it.
3. The next start checks for leftovers, even while the app is off.
4. Nothing is written to Windows' settings, so there is nothing to repair.

**Owed for the owner's own PC:** remove the package while the Dock replaces the
taskbar, and see that the taskbar comes back.

## Capabilities, and why

| Capability | Why | For the reviewer |
|---|---|---|
| `runFullTrust` (restricted, justified in Submission options) | A desktop program that draws over the desktop, reads window positions and places bars | "Dream UI is a Win32 desktop app. It needs full trust to show a dock and bars beside other apps' windows, follow the foreground window, and register app bars." |
| `userNotificationListener` | Shows notifications in the notch, only after our own consent screen and Windows' question | Off by default; in memory only |
| `radios` | Wi-Fi and Bluetooth switches in Control Centre | Used when pressed |
| `internetClient` | Weather, off until a place is typed | open-meteo.com only |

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
- [ ] Reserve the name (kept for three months), then copy the product identity
      into `packaging/store/identity.json`.
- [ ] Decide about weather: Open-Meteo's free service is for non-commercial use.
- [ ] Upload the package, texts, pictures; answer the age questionnaire; paste
      the certification notes and the four reasons above.
- [ ] Test the package on an own PC or in Windows Sandbox first (list below).

## Owed: needs a PC where a test package may be installed

- [ ] Install, start, turn on and off, update, remove; Windows normal each time.
- [ ] Remove while the Dock replaces the taskbar.
- [ ] Start with Windows on and off, also switched off in Windows' Startup page.
- [ ] Notifications: allow, withdraw, allow again.
- [ ] Dragging a picture out of the clipboard page into another app.
- [ ] The Windows App Certification Kit.
