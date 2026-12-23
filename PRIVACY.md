# Privacy

Dream UI works on your PC and keeps what it knows there. There is no account, no
telemetry, no advertising and no analytics. Nobody but you, including us, can see
what you do with it.

Last changed: 21 December 2026.

## What goes online

Nothing, unless you switch it on:

| What | When | What is sent | To |
|---|---|---|---|
| Weather in the notch | Only if you switch Weather on and pick a city, or several (from a list inside the app; looking it up asks nobody), and only while the weather is on screen | The position of the one city that is shown, rounded to about 1 km, and the app's name and version. As with any request, the service sees your internet address | api.met.no (MET Norway) |
| Update check (not in the Microsoft Store version) | Only if you switch it on, once a day, or when you press "Check for updates" | A plain request for the newest version number | GitHub |
| Update download (not in the Microsoft Store version) | Only when you press "Download" | A plain request for the files of that version | GitHub |

As with every internet request, these services see your IP address. Your real
location is never read. Links you add yourself open in your own browser.

## What is kept on your PC

| What | Off by default | Where and how long |
|---|---|---|
| Your settings, notes, reminders, links and snippets | – | In the app's own folder, until you delete them. Snippets are encrypted for your Windows account; in the Microsoft Store version all of them are, except the settings |
| The name and picture on Settings > Home | – | In the app's own folder. The picture is a small new copy (192 px, without the file's own details). Gone when you remove them or uninstall |
| Clipboard history | Yes | In memory only, up to 50 entries, gone when the app closes. If you choose "Keep the history across restarts", in a file encrypted for your Windows account |
| Notifications of other apps | Yes, and Windows asks you too | In memory only, never saved |
| Screen time | Yes | Names of apps and minutes, for seven days. No window titles, no web addresses |
| Files on the shelf | – | Only where the file is. The file itself is never copied or moved |
| Logs | – | What the app did and any error, without your name, files or texts. Small, and replaced by newer ones |
| Live wallpaper | Yes | A copy of each video you add (the original is only read), until you press Remove or uninstall. If you ask for a still on the lock screen, also a copy of the picture that was there, so it can come back |

What password managers mark as private is never recorded by the clipboard
history. Copies stay out of the logs.

## What it can see while it runs

To show them to you, the app reads: which windows and apps are open, what is
playing, the name of your Wi-Fi network, Bluetooth devices, volume, brightness,
battery, and whether an app uses the microphone or camera. None of this is saved
or sent. The app does not record sound or pictures of your screen. Its screen
saver and screenshot tool use Windows' own.

## Your control

* Every part has its own switch in Settings, and each of the above can be
  switched off again at any time. Switching off clipboard history or screen
  time deletes what they kept.
* Uninstalling removes the app and what it recorded. From our own installer,
  what you wrote (notes, reminders, links, snippets) is kept for you; the
  Microsoft Store version's data is removed by Windows together with the app.
* Settings > General can export your look as a file. It holds no app names, no
  places and nothing you wrote.

## Children

The app is suitable for all ages and collects nothing from anyone.

## Questions

Open an issue at https://github.com/Himkush1414/ui-system/issues. Please leave
out personal details: issues are public. If this policy changes, the date above
changes, and the history of this file shows how.
