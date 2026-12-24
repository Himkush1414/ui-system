# The Agents tab: what it can know, and what needs your yes

Written 24 December 2026. The first half is being built as you asked (names and times
only). **The second half is a plan and is not built.**

## What is built: looking from outside

For developers, Off by default, not in the Store flavour.

* Is a coding assistant running? Windows is asked for the names of running programs.
* Which projects? The **names** of its session folders and **when** they last changed.
  No file is opened, nothing is written, no program is touched.
* Changed in the last 2 minutes: active. Else: idle.
* Names appear in the notch and nowhere else: not in our log, not in a file.

What that cannot tell:

| You see | It may be |
|---|---|
| active | really working, or you just typed something |
| idle | finished, **or waiting for your answer**, or thinking for more than 2 minutes |

The one you want most, "it waits for me", cannot be seen from outside.

A terminal in WSL is another small gap: its programs are not in Windows' list, and its
folders are on the Linux side. Looking there would start WSL if it is asleep, so it
only looks when WSL is already running.

## The plan: letting it tell us

Claude Code can run something of yours when an event happens (a
[hook](https://code.claude.com/docs/en/hooks)). These would be enough:

| Event | Means | Shown as |
|---|---|---|
| `UserPromptSubmit` | you asked something | working |
| `Notification`, kinds `permission_prompt`, `idle_prompt`, `agent_needs_input` | it needs you | **waiting for you** |
| `Stop` | the answer is complete | finished |
| `StopFailure` | ended by an error | stopped |
| `SessionStart`, `SessionEnd` | opened, closed | appears, goes |

**How it would reach the notch.** Two ways:

1. **A small file (recommended).** The hook writes one line to our own folder: the
   event, the session's number, the folder's name, the time. The notch watches that
   folder. No port, no server; if Dream UI is off, nothing happens.
2. A web address on this PC (`"type": "http"`). Neater, but it opens a local port that
   any program on the PC could talk to, so it would need a secret word, kept somewhere.

**What the hook must not do.** Claude Code gives a hook more than we need (the folder's
full path, the place of the transcript, and for some events the text itself). Ours
would take the four things above and drop the rest at once.

## Risks

| Risk | What we would do |
|---|---|
| It changes Claude Code's settings (`~/.claude/settings.json`), which other projects use too | Never by ourselves. The tab shows the lines to add and you paste them. No code of ours writes there |
| A slow or broken hook holds up your work: some hooks are waited for | Run in the background (`async`), a limit of 1 second, always ends well |
| A hook can stop or change what Claude does | Ours gives no answer at all, so it can only watch |
| Project names in a file on the disk | The folder's last name only, wiped when Dream UI ends; or a number instead of a name |
| Events or fields change in a later version | Unknown ones are ignored; the tab falls back to names and times |
| Your company's rules about tools on this PC | For you to judge |
| The Store | Not in that flavour, code included |

## Decisions for you

1. Is names-and-times enough, or do you want the real "waiting for you"?
2. If so: you paste the lines yourself (recommended), for one project or for all?
3. Project names, or "Project 1, Project 2"?
