# WSL and this PC's memory: a proposal

Nothing here has been applied. The owner applies it, when all projects are idle.

## What was measured (25 December 2026, about 15 minutes after a start)

* This PC has 15.7 GB. WSL 2.7.12; there is no `.wslconfig`, so Microsoft's defaults
  count: up to half of the memory (7.8 GB) and 2 GB of swap.
* WSL held 1.7 GB at first and 3.2 GB six minutes later (4.3 GB promised to it).
* One distro runs, `Ubuntu-D`. `docker-desktop` is stopped.
* Heaviest inside: an Expo web server of another project, 1.2 GB; then three Claude
  Code sessions of about 250 MB each, one for each project.
* Of our own work only this lives in WSL: one Claude Code session, its shell, git and
  small scripts, about 250 MB. Our builds, tests and browsers run in Windows.
* WSL is not the biggest user: Chrome had 4.4 to 4.9 GB at the same time.

## The proposal

One file, `%UserProfile%\.wslconfig`, with exactly this:

```ini
[wsl2]
memory=5GB
swap=2GB

[experimental]
autoMemoryReclaim=dropCache
```

* `memory=5GB`: WSL can never take more. It is room for today's use (3.2 GB) and
  leaves Windows at least 10 GB. The price: work inside WSL that needs more than
  5 GB gets slow (swap) or is ended by Linux. If that happens, write `6GB`.
* `swap=2GB`: as it is now, only written down. The file lies on C:.
* `autoMemoryReclaim=dropCache`: memory that only holds cached files goes back to
  Windows when WSL is idle. Microsoft's page names this as the default today, so it
  is probably on already; written down, it stays so. Memory that programs really use
  does not come back until they end.

The cap is a guard against a bad day. It does not free memory on a day like this one:
WSL was under it. What helps then is ending servers that nobody needs.

## Steps, for the owner

1. Finish or stop the work in every project. Close all Claude Code sessions in WSL,
   this one too, and every server. The next step ends all of them at once.
2. In PowerShell, see that nothing is there yet: `Test-Path $env:USERPROFILE\.wslconfig`
   (it says `False`; if it says `True`, copy that file first).
3. `notepad $env:USERPROFILE\.wslconfig`, paste the lines above, save. The name must
   not end in `.txt`.
4. `wsl --shutdown`, then wait 10 seconds.
5. Open Ubuntu again and ask `free -h`: "Mem: total" is about 4.8 GB. If it still says
   7.6, the file has a wrong name or a mistake in it; WSL then ignores it silently.

Back again: delete or rename that file, then steps 1 and 4.

Source: <https://learn.microsoft.com/windows/wsl/wsl-config>
