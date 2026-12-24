# Lyrics from the internet: a plan

Written 24 December 2026. **Nothing of this is built.** What is being built is the
part without a network: lyrics the music app itself hands over, and `.lrc` or text
files from a folder you choose. This page is about the rest.

## In short

Song texts are protected works. Showing them in a product that is sold needs a
licence from the rights holders, usually through a company that has collected those
licences. "Free on the internet" and "free to use" are two different things.
**Recommendation: ship with local files only**, and ask for a licence quote if
people ask for more.

## Who could supply them

| Supplier | What it is | Rights | What we know, and do not |
|---|---|---|---|
| **Musixmatch** | Licensed database, timed lyrics | Comes with a commercial contract | Directories say the free tier gives previews only, and that timed lyrics are in paid plans. Its price page could not be read (it needs a browser). **Price: ask them** |
| **LyricFind** | Licensed database, contracts with publishers | Comes with a commercial contract | No public price list found. Coverage has gaps: [one song was missing because of a 1.2 % share](https://rightstech.substack.com/p/lyricfind-sues-rival-musixmatch-over). **Price: ask them** |
| **LRCLIB** | Free, open, filled by its users, no key | **Nobody grants the rights to the texts** | Its program is open source; that says nothing about the lyrics in it. We found no statement that they may be shown in a sold product |
| Reading lyric websites | - | Against their terms, and copying | **No** |

LRCLIB is what many free players use. For something you want to sell, it is the
risky one: a complaint would be aimed at you, not at the database.

## What the Microsoft Store says

Read on 24 December 2026 in the [Store policies](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies):

* **11.2**: everything in the product must be made by you, licensed by the rights
  holder, or otherwise allowed by law. Unlicensed lyrics break this. Rights owners
  can report a product through a form, and it can be taken down.
* **10.5.1**: a privacy policy that says what is sent, to whom, and how to control it.
  Which song you play, sent with your address on the network, is personal information.
* **10.5.2**: sending it to someone else needs your yes first.

Files from a person's own folder are theirs, stay on their PC, and raise none of this.

## If you say yes one day

1. Licence first: a written contract that names desktop apps, timed lyrics, the
   countries, whether they may be kept on the PC and for how long, and the notice
   that must be shown.
2. Off by default. A card says: "The title, artist and length of each song are sent
   to <supplier>." One switch, and one button that forgets what was kept.
3. Sent: title, artist, album, length. Never: the app, the account, an identifier.
4. The key of such a service must not be inside the app, where anyone can read it.
   So it needs a small server of ours: a cost, and something to look after.
5. Order: your own file first, then the music app, then the internet.

## Decisions for you

1. Stay with local files only? (recommended)
2. If not: shall I draft the e-mail asking Musixmatch and LyricFind for a quote? You
   would send it.

This is what the sources say, not legal advice.
