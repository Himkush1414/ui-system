Download **DreamUI-VERSION-setup.exe** and open it. It installs for you only, without administrator rights, and
changes nothing in Windows until you choose it in the app.

**Windows will warn you.** The app is not signed yet, so Windows says "Windows protected your PC" for a file it does
not know. To see that it is really this file, compare its SHA-256 with the one in the `.sha256` file beside it:

```powershell
Get-FileHash .\DreamUI-VERSION-setup.exe
```

Another number: do not open it, and please tell us.

**Remove it** in Windows under Settings > Apps > Installed apps > Dream UI. Windows goes back to as it was.

The zip is what the app's own updater takes; you do not need it.
