# Signing plan

Why Windows warns about Dream UI, what removes the warning, and what each way
costs. Looked up on 27 December 2026; prices are what the sellers' own pages said
that day, without tax. Nothing was bought and nobody was signed up.

## The plain truth

* **An app that is not signed gets "Windows protected your PC".** No change in our
  code, packaging or README can prevent that, and we do not try to get round it.
* **A certificate does not remove it at once.** Microsoft: new files show the
  prompt until they have a reputation, which grows over releases signed with the
  same identity. The dearer "EV" certificate used to skip this; Microsoft ended
  that in 2024 and says it is no longer worth its price for this reason.
* **Only the Microsoft Store has no prompt from the first day**, because Microsoft
  signs the package itself.
* Virus scanners are another matter: a clean, signed, unpacked program is flagged
  less, but nobody can promise "never".

## The ways

| Way | Open to a private person in India? | Cost | The prompt | What it needs |
|---|---|---|---|---|
| **Microsoft Store, MSIX package** | Very likely: "nearly 200 markets", the list itself was not on the page. The sign-up shows it before anything is paid | **Free** (the 19 USD fee was dropped for private persons) | **None** | Government ID and a selfie; the package (`docs/STORE-READINESS.md`) |
| Microsoft Artifact Signing (was Trusted Signing) | **No.** Private persons: USA and Canada only. Organisations: 12 countries and regions, India is not one | about 10 USD a month | Until known | - |
| Certificate for a person ("IV"), SSL.com | Its page names no country limit; to be asked before paying | 129 USD a year, and either the cloud key (20 USD a month, or 180 a year, 20 signatures a month) or a USB key (379 USD once): **about 309 USD** in the first year with the cloud key, **508** with the USB key | Until known | Government ID; the key never leaves the token or the cloud |
| Certificate from Sectigo or Comodo, through a reseller | Sold by Indian resellers too | from about 219 USD a year, the USB key extra | Until known | As above |
| EV certificate | Companies | 400 USD a year and more | Until known, as the others | A registered company |
| Free for open source (SignPath Foundation), Certum Open Source (69 EUR) | - | 0 / 69 EUR | Until known | An open source licence. **Ours is proprietary, so neither fits.** |
| A certificate we make ourselves | - | 0 | Stays; worse for trust | Never: people would have to trust it by hand |

A certificate lasts 458 days at most since 1 March 2026. What was signed with a time
stamp stays valid after it ends.

Microsoft signs only MSIX packages. An ordinary installer (.exe, .msi) offered
through the Store has to be signed by us first.

## What we recommend

1. **The Store first.** It costs nothing and is the only way without a warning.
   The Store build exists already and leaves out what the Store does not allow
   (its own updater, the mouse hook).
2. **GitHub stays, unsigned and honest**: an installer, its SHA-256 beside it, and one
   sentence that says which message Windows shows and why.
3. **A certificate later**, when people use the GitHub download enough to make about
   300 USD a year worth it. Then always the same one, for the installer, the
   uninstaller and both programs, with a time stamp.

## Steps, when the owner says so

**Store**
1. Sign up at `storedeveloper.microsoft.com` as "Individual developer (free)"; ID and
   selfie on a phone. (Other entrances still show the old form with the fee.)
2. Reserve the name "Dream UI"; put the identity it gives into the MSIX build.
3. The rest is in `docs/STORE-READINESS.md`.

**Certificate**
1. Ask the seller in writing: private person in India, which papers, tax, customs for a
   USB key.
2. Buy the shortest term; prove the identity.
3. `scripts/dev/release.sh` signs the two programs, then the installer (which signs its
   uninstaller), each with a time stamp, and checks them with `signtool verify /pa`.
   The key's PIN or cloud password is typed or read from outside this folder; never in git.

## If Microsoft Defender ever flags it

1. Do not switch Defender off and do not add an exclusion.
2. Compare the file's SHA-256 with the published one. Different: it is not our file.
3. The same: open `https://www.microsoft.com/en-us/wdsi/filesubmission`, choose
   **Software developer**. An account is optional; with one you can follow the case.
4. Fill in: product Microsoft Defender Antivirus, the file (50 MB at most; or a zip
   with the password `infected`), **"Incorrectly detected as malware/malicious"** (or
   "as PUA"), the exact name Defender gave it, and in English what the app does and
   where its source is.
5. Wait for the final answer. If it is wrong, the result has a contact form for developers.

Microsoft keeps no list for asking in advance: only a file that was really flagged
can be reported. For "Windows protected your PC", which is about reputation and not a
detection, this form is not the way.

## Where this comes from

* [Code signing options](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options), Microsoft, 10 November 2026
* [Artifact Signing: who can use it](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart) and [its questions](https://learn.microsoft.com/en-us/azure/artifact-signing/faq), Microsoft, 20 November 2026
* [What is new for individual developers](https://learn.microsoft.com/en-us/windows/apps/publish/whats-new-individual-developer), Microsoft, 18 April 2026
* [IV certificate](https://www.ssl.com/products/software-integrity/code-signing/iv/) and [cloud key](https://www.ssl.com/guide/esigner-pricing-for-code-signing/), SSL.com
* [Resellers' prices](https://www.ssldragon.com/ssl-certificates/code-signing/), SSL Dragon
* [Certum Open Source](https://shop.certum.eu/open-source-code-signing.html); [SignPath Foundation's terms](https://signpath.org/terms)
* [Questions of developers about detections](https://learn.microsoft.com/en-us/defender-xdr/developer-faq), Microsoft, 5 December 2026
