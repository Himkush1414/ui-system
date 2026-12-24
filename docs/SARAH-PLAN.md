# Sarah: a plan for voice control

Written 24 December 2026. **Nothing of this is built.** The owner decides after
reading; the decisions asked for are at the end. "Sarah" is a working name.

## What it would be

You hold a key, or press the microphone in the notch, and say one of a fixed list
of short commands: "turn the volume to forty", "open Notepad", "next song". The
sound is understood on this PC and thrown away. It is not an assistant: no
conversation, no free text, no questions answered from the internet.

## 1. Engines that work without the internet

| Engine | Licence | Size | Fits a fixed list of commands? | For us |
|---|---|---|---|---|
| **Vosk**, small US English model 0.15 | Apache 2.0, model too | [40 MB model](https://alphacephei.com/vosk/models), plus its library | Yes: it takes a list of words or phrases and hears nothing else | **First choice** |
| **Windows' own** (`Windows.Media.SpeechRecognition` with a list) | Part of Windows | Nothing to ship | Yes: [lists are recognised on the device](https://learn.microsoft.com/en-us/windows/apps/develop/input/speech-recognition) | Second choice, perhaps for the Store flavour. Needs package identity, so our direct download cannot use it as it is |
| **sherpa-onnx** keyword spotter, 3.3 M parameters | [Apache 2.0](https://k2-fsa.github.io/sherpa/onnx/kws/index.html) (read on a mirror of the model) | Model file size not confirmed; a sister model is about 33 MB packed | Fixed phrases yes; numbers and app names poorly | Only if "Hey Sarah" is wanted one day |
| **whisper.cpp** | MIT, models too | [tiny 75 MB, base 142 MB](https://huggingface.co/ggerganov/whisper.cpp), some 390 MB of memory for base | It writes down anything it hears; a list has to be forced on it | Too heavy for this, and may write words nobody said |
| **openWakeWord** | Code Apache 2.0, but the [ready models are CC BY-NC-SA](https://huggingface.co/davidscripka/openwakeword) | Small | Wake words only | **No**: the models may not be sold |
| **Picovoice** | Commercial, needs an access key | Small | Yes | **No**: a [user report](https://community.home-assistant.io/t/fyi-picovoice-confirmed-free-tier-accesskeys-will-stop-working-after-june-30-2026/1012744) says the free keys ended on 30 June 2026; and a key means their server |

**Recommendation: Vosk.** It is the smallest engine that understands a fixed list,
runs in both flavours, and its licence allows selling. Our download is 4.6 MB now,
so 40 MB more is a lot for people who never use it:

* Direct flavour: fetched once from our own release when Sarah is switched on, its
  SHA-256 checked. That would be a **new network call**, so it needs your approval.
* Store flavour: packed inside. A model is data, not code, but policy 10.2.2 is
  strict about what arrives later, and packing it leaves nothing to argue about.

Not measured yet, and to be measured before any promise: processor and memory use,
time from the last word to the action, and how well it hears Indian English. The
model above is made for US English; Vosk also lists a small Indian English one
(0.4, 36 MB, Apache 2.0) with a rather high error figure for free speech. A short
fixed list is far easier than free speech, so the first step of building would be a
small trial of both.

## 2. The microphone

* Off at first. Switching Sarah on explains it in one sentence, then Windows' own
  permission counts: Settings > Privacy & security > Microphone. If it is off there,
  we say so and open that page. We never change it.
* **It listens only while the key or button is held** (or one command long after a
  press, 6 seconds at most). No wake word in the first version: a wake word needs an
  open microphone all day, which costs battery and trust.
* While it listens the notch shows it plainly, and Windows shows its own microphone
  sign. Not on the lock screen, not while Dream UI is Off.
* Sound lives in memory for that one command and is overwritten. Never written to
  disk, a log or the network. Logs say "command heard: volume", never the words.
* Packaged, the Store flavour declares the `microphone` capability.
* The key: one that you pick in our Settings, registered the ordinary way. No
  keyboard hook, and never the Windows key.

## 3. Store risks

Our reading of the Store policies, not Microsoft's answer (docs/STORE-READINESS.md).

| Risk | How big | What we do |
|---|---|---|
| 10.5.1, privacy policy: earlier versions name [sound recordings as personal information](https://learn.microsoft.com/windows/apps/publish/store-policy-archive/store-policy-7-6) | Medium | PRIVACY.md gets a section: what is heard, that it never leaves the PC, how to switch it off |
| 10.6, only capabilities that are needed | Medium | `microphone` is asked for only if Sarah ships. The reviewer gets steps to try it |
| 10.2.2, nothing arrives later that changes the app | Low when the model is packed | Packed, never fetched, in the Store flavour |
| 10.2.8, consent for changes to Windows | Low | Sarah presses only buttons we already have |
| 10.1, no confusion with others' products | Low to medium | Not described as an assistant, no other assistant named. "Sarah" itself is not searched in trademark registers |
| A company PC may forbid the microphone | Certain on some | Then Sarah stays off and says why. No way round it |

## 4. The commands: a fixed list

Every command is one line here. What does not match is not done: the notch says
"I did not catch that". Nothing heard is ever run as a command line, typed into a
window or sent anywhere. Most go through the list the notch's quick buttons use
(`lib/quick.ts`), so voice can do nothing that a button cannot.

```
command  = [ "sarah" ] ( media | sound | screen | open | dream | timer | power )
media    = "play" | "pause" | "next song" | "previous song"
sound    = "volume" ( "up" | "down" | [ "to" ] number ) | "mute" | "unmute"
         | "mute the microphone"
screen   = "brightness" ( "up" | "down" | [ "to" ] number )
         | "show the desktop" | "show all windows" | "take a screenshot"
open     = "open" ( app | page )
app      = the names in your Dock, and nothing else
page     = "settings" | "notes" | "calendar" | "weather" | "clipboard"
dream    = "focus" ( "on" | "off" ) | "hide the notch" | "show the notch"
timer    = "set a timer for" number ( "minutes" | "seconds" ) | "stop the timer"
power    = "lock the computer" | "turn dream off"
number   = "zero" .. "one hundred"
```

| Kind | What happens |
|---|---|
| Harmless, easily undone (song, volume, open) | Done at once, and shown in the notch with what was heard |
| "turn dream off" | Asks in the notch; a click confirms, not a word |
| Shut down, restart, sign out, sleep | **Not in the list.** A word misheard must not cost unsaved work |
| Closing windows, deleting, sending, buying, typing text | **Never** |

"Volume to one hundred" stops at 60 % by voice, for the ears; the slider goes further.

## 5. How it would be built, in order

1. A trial outside the app: Vosk and this list, spoken by you, with the numbers from
   section 1. Stop here if it hears badly.
2. The list as pure code with tests. No microphone needed.
3. The engine in a process of its own, started by the key and ended after a quiet
   minute, so that a crash in it never touches the notch or the dock.
4. The notch's listening look, the Settings page "Voice", PRIVACY.md.
5. Live checks with recorded test sentences of ours. No recordings go in the repo.

## 6. What I need from you

1. Build it at all? If yes: Vosk, hold a key, no wake word?
2. May the direct flavour fetch the 40 MB model once from our own release?
3. Languages: English only at first? Indian English as the first choice?
4. The name "Sarah": keep it as a working name?
5. Anything to add to the list, or to take out?
