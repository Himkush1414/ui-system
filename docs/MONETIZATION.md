# Free and Pro

A plan, not a price list. Nothing is sold now and every feature is open.

## Principles

1. Safety is never paid: turning off, restoring Windows, removing the app,
   privacy switches and accessibility are free for ever.
2. Nothing that was free becomes Pro for people who already use it.
3. No nagging: a Pro feature shows a small mark and one sentence, never a pop-up.
4. Works offline. A purchase is remembered; no connection means no change.

## The split

| | Free | Pro |
|---|---|---|
| Notch | clock, music, search, calendar, notes, timers, controls; 15 clipboard copies | moving backgrounds, gradients, all pages, 50 copies, snippets |
| Dock and top bar | all | extra dock styles, per-app sizes |
| Live wallpaper | one own video or one moving background | all backgrounds, one per monitor, as screen saver |
| Themes | the built-in ones | own colours for every part, profiles |
| Voice control | – | all, if it ships |

## How it is built

`app/src/lib/plan.ts` is the only place that decides. Every Pro feature has a
name there; today `allowed()` answers yes to everything. The check sits where a
feature is switched on, never in the middle of using it: a lapsed licence keeps
settings and only stops new Pro choices.

## In the Store

* `Windows.Services.Store.StoreContext` works for packaged desktop apps; it needs
  the window that owns its dialogs. The older `CurrentApp` does not.
* One durable add-on, "Pro", bought once. No subscription: the app has no running
  costs apart from weather.
* A trial of 14 days with everything open, handled by the Store (`IsTrial`).
* It can only be tested with a published, hidden listing. No simulator exists.

## In the direct flavour

A signed licence file (Ed25519, public key in the app), made by a payment provider
that handles tax. Not chosen yet. No online check after activation.

## Before selling anything

Logo rights, the name's trademark search, a weather source that allows commercial
use, a company account if sold as a business, terms of sale. See LEGAL_RISKS.md.
