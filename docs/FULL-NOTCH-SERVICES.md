# Service tiles in the Full Notch: a plan

Written 24 December 2026. **Nothing of this is built.** Phase 1 of the Full Notch is
local only: modules, music, battery, timers. This is phase 2: small tiles that show
how a code host, a website host or something similar is doing.

## What a tile would show

| Tile | Shows | Needs to read |
|---|---|---|
| Code host (GitHub) | reviews waiting for you, checks that failed | pull requests and check results of the repositories you pick |
| Website host (Vercel) | the last deployment: building, ready, failed | the deployments of the projects you pick |

Read only: no button that changes, merges, deploys or answers anything. A click opens
the page in your browser. Our own plain signs and words ("Code", "Website"); no
company's logo in our files. You can choose a picture of your own on your PC.

## The key you would make

* **You** make it on the service's page, with the least it can have, and paste it once.
  * GitHub: a *fine-grained* token, chosen repositories only, read-only for "Pull
    requests", "Checks" and "Commit statuses", with an end date. Not a classic token:
    those reach everything.
  * Vercel: a token limited to one team, with an end date. Its tokens cannot be made
    read-only as far as we know (**to be checked first**). If so, a key on the PC could
    do more than the tile needs, and I would advise against this tile.
* Kept in **Windows Credential Manager**, which locks it to your Windows account.
  Never in our settings file, an exported profile, the repository, or the log.
* The page never gets it back: the field shows "Saved" and a Remove button.
* Other programs of your own account can read Credential Manager. That is Windows'
  design. It is why the key must be able to do so little.

## The network

* Off by default, and each service has a switch of its own. Off means no call at all.
* Only to `api.github.com` or `api.vercel.com`, fixed in the code, checked by a test.
* Every 5 minutes while the notch is in use, never while hidden, locked, on a metered
  connection or in battery saver. Slower when the service asks for it.
* On an error the tile goes grey and says when it last worked. It does not try harder.

## The Microsoft Store

From the [policies](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies), read on 24 December 2026:

* 10.5.1: a privacy policy must say what is read, how it is kept, who gets it.
* 10.5.2: sending personal information needs a clear yes first. The switch is that.
* 11.2: names and logos of others only as they allow: hence our own signs.
* 10.6: only the internet capability, for a feature that visibly uses it.

Nothing here forbids it. The first release would be simpler without it.

## Running projects of a coding assistant or a terminal

Asked for as a report only; see [AGENTS-PLAN.md](AGENTS-PLAN.md). Without reading a
terminal and without changing any settings, one can see that such a program runs, and
the names of its session folders with the time they last changed. "Working" can be
guessed from that. "Waiting for you" cannot.

## Decisions for you

1. Do you want this at all in the first release? (I would wait.)
2. Which service first? (Code host: its keys can really be read-only.)
3. For the Direct flavour only, or for the Store as well?
