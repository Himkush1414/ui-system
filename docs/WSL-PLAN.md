# WSL and this PC's memory: a proposal

Nothing here has been applied. The owner applies it, when all projects are idle.

## What was measured (25 December 2026, about 15 minutes after a start)

* This PC has 15.7 GB. WSL 2.7.12; there is no `.wslconfig`, so Microsoft's defaults
  count: up to half of the memory (7.8 GB) and 2 GB of swap.
* WSL held 1.7 GB at first, 3.2 GB after six minutes and 6.0 GB after a quarter of an
  hour. 4.4 GB of it were in real use, the rest was cache.
* One distro runs, `Ubuntu-D`. `docker-desktop` is stopped.
* Heaviest inside, all of other projects: an Expo web server (1.8 GB and growing), 1 GB
  of files kept in `/dev/shm`, a Godot test run (0.7 GB). Then three Claude Code
  sessions of about 200 MB each, one for each project.
* Of our own work only this lives in WSL: one Claude Code session, its shell, git and
  small scripts, about 250 MB. Our builds, tests and browsers run in Windows.
* Chrome had 3.8 to 4.9 GB at the same time. Free in Windows: 3.2 GB at first, then 1.6.

## The proposal

One file, `%UserProfile%\.wslconfig`, with exactly this:

```ini
[wsl2]
memory=6GB
swap=2GB

[experimental]
autoMemoryReclaim=dropCache
```

* `memory=6GB`: WSL can never take more; today it may take 7.8. It is room for today's
  real use (4.4 GB). The price: work inside WSL that needs more gets slow (swap) or is
  ended by Linux. 5 GB would save more, but is too tight while two projects work at once.
* `swap=2GB`: as it is now, only written down. The file lies on C:.
* `autoMemoryReclaim=dropCache`: memory that only holds cached files goes back to
  Windows when WSL is idle. Microsoft's page names this as the default today, so it
  is probably on already; written down, it stays so. Memory that programs really use
  does not come back until they end.

The cap is a guard against a bad day: it saves 1.8 GB at most. What helps more is ending
servers that nobody needs, and not running two heavy projects at the same time.

## Steps, for the owner

1. Finish or stop the work in every project. Close all Claude Code sessions in WSL,
   this one too, and every server. The next step ends all of them at once.
2. In PowerShell, see that nothing is there yet: `Test-Path $env:USERPROFILE\.wslconfig`
   (it says `False`; if it says `True`, copy that file first).
3. `notepad $env:USERPROFILE\.wslconfig`, paste the lines above, save. The name must
   not end in `.txt`.
4. `wsl --shutdown`, then wait 10 seconds.
5. Open Ubuntu again and ask `free -h`: "Mem: total" is about 5.8 GB. If it still says
   7.6, the file has a wrong name or a mistake in it; WSL then ignores it silently.

Back again: delete or rename that file, then steps 1 and 4.

Source: <https://learn.microsoft.com/windows/wsl/wsl-config>
