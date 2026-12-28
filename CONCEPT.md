# Sprache: concept

A language learning app that runs entirely in the browser and is hosted on GitHub Pages.
You bring texts you want to read. The app remembers which words you know, stays silent
about those, and helps only with the rest.

**Scope:** a personal app, used mainly on a phone, for many languages, including Italian,
French, Japanese and Chinese. Claude does the language work, using your own API key, which
stays on your device.

## 1. The core idea

Both modes share one thing: **your word list**. Every word has a status, and that status
decides what each mode does with it.

```
   upload a text ──► READ ──── unknown words you look up ────► WORD LIST
                      ▲                                            │
                      │                                            ▼
                      └──── known words need no help ◄──────── PRACTISE
```

Reading supplies the flashcards, and flashcards make the next text easier to read.

## 2. Word status

| Status | Meaning | In the reader | In flashcards |
|---|---|---|---|
| **New** | Never dealt with | Highlighted, help on tap | Not included |
| **Learning** | You looked it up or added it | Softly underlined, help on tap | Scheduled |
| **Known** | You know it | Plain text, no help shown | Not scheduled |
| **Ignored** | Names, numbers, foreign words | Plain text | Not included |

A learning word also has a **strength** from 0 to 100 %: the app's estimate of how likely
you are to remember it today. It rises with correct answers and fades with time.

How a word changes status:

- **New → Learning:** you tap it to see its meaning. "I know this" and "Ignore" are one tap away.
- **New → Known:** you tap "I know this", or finish a page and confirm "Mark the remaining
  new words as known". This is never automatic: not tapping a word may just mean you skipped it.
- **Learning → Known:** your flashcard answers show you would still remember it after about
  30 days. You can also set it by hand.
- **Known → Learning:** you open a known word and choose "I forgot this".

Known words get no highlight or hint, but can still be long-pressed. Otherwise there would
be no way to correct a mistake.

### Avoiding a wall of highlights on day one

At first the app knows nothing about you, so every word would be new. When you add a
language, it therefore asks for a starting level: a sample of words from common to rare,
where you tick the ones you know. It estimates your level and marks the more common
words as known. You can skip this as a complete beginner.

## 3. Mode 1: Read

**Adding a text.** Paste it or upload a `.txt` file, then pick its language. PDF and EPUB
come later. The app shows how hard the text is, based on the pages prepared so far:

```
 Pinocchio, capitolo 1                            Italian
 ███████████████████░░░  86 % known
 412 different words · 41 new · 17 learning
 [ Read ]
```

**Preparing.** Claude goes through each page once: the page you open, and the next one while
you read. You only pay for pages you open, and one button prepares the whole text for offline
reading. The result is saved; only sentence translations need a connection.

**Reading.** Tapping a highlighted word opens a small panel without leaving the page:

```
 C'era una volta un pezzo di [legno]. Non era un legno
                              ‾‾‾‾‾
 di lusso, ma un semplice pezzo da catasta.
                                   ‾‾‾‾‾‾‾
 ┌──────────────────────────────────────────────┐
 │ il legno  (noun)                         🔊  │
 │ wood                                         │
 │ Added to your words                          │
 │ [ I know this ]  [ Ignore ]  [ Edit meaning ]│
 └──────────────────────────────────────────────┘
```

The sentence is saved with the word, so the flashcard can show where you met it. The panel
can also translate the whole sentence on request.

**Japanese and Chinese.** Words you do not know yet show their pronunciation above them
(furigana or pinyin). Once a word is known, the pronunciation disappears, just like the
highlight.

## 4. Mode 2: Practise

A session contains the learning words due today, 20 by default.

- **Front:** the word in the sentence where you found it.
- **Back:** meaning, base form, pronunciation and audio.
- **Answer:** *Again*, *Hard*, *Good* or *Easy*. This updates the strength and the next date.

A **word list** screen lets you search, filter by status, see each word's strength, edit
meanings and change a status. A small summary shows known words, learning words and cards due.

## 5. How Claude is used

GitHub Pages has no server, so a key shipped *with the app* would be public. A key that
*you enter yourself* is different: it is stored only in your browser and sent only to the
service it belongs to. Claude's API accepts requests directly from web pages.

### What Claude does

1. **Split and identify.** Find the words on a page and the base form of each: *vado* and
   *andato* belong to *andare*, 読みました belongs to 読む. This matters most for Japanese and
   Chinese, which have no spaces; the splitter built into browsers makes too many mistakes there.
2. **Explain, only where needed.** The app compares the base forms with your word list and
   asks for meaning and pronunciation only for words you do not know and have not looked up
   before. The better you get, the less there is to request.
3. **Translate a sentence** when you ask for it.

Progress is tracked by base form, so all forms of a word count together. Claude can be
wrong, so meaning, base form and status can all be edited. Every answer is also checked
against the original text, so that no word is lost or changed.

Without a key, the app still works for reading prepared texts, flashcards, and typing in
meanings yourself.

### Cost

Rough estimate for preparing a new text of 1,000 words with 200 unfamiliar ones, before
any thinking the model does: about 50 cents with Claude's large model, 25 cents with the
medium one, and 1 cent with the small one. The model is a setting. Before choosing a default, we
compare them on the same Japanese and Italian page. The app shows an estimate before
preparing a long text. API use is billed separately from a Claude subscription.

### Keeping the key safe

A key in browser storage is a sensible choice for a personal app, but not a vault: any
script running on the same web address could read it. Therefore:

- **Use a separate key for this app, with a low spending limit** set in the Claude Console.
  If it ever leaks, the damage is small and you can revoke it.
- The app loads no scripts from other sites, and a security policy lets it connect only to
  the services you use.
- Uploaded texts are always shown as plain text and never run as web content.
- Keys are never included in backup files or in the repository.
- All GitHub Pages projects of one account share the same address and therefore the same
  storage. Do not publish untrusted code under that account, or give this app its own domain.

If other people use the app later, each enters their own key in the same way.

### Speech

Claude's API returns text, not audio, so speech needs another source. It is built as a
replaceable part with two stages:

1. **The phone's own voices.** Free and without a key, but quality and languages vary.
2. **A speech service with your own key.** Stored and protected like the Claude key. Google
   Cloud Text-to-Speech accepts requests from web pages; others, such as OpenAI and
   ElevenLabs, still have to be checked. Audio is saved so that repeats cost nothing.

You can play a word, a sentence or the whole page, with the current sentence highlighted.

### Known limits

- Words with several meanings share one status, though the meaning shown fits the sentence.
- Preparing a text needs a connection and sends that text to Claude.

## 6. Technical outline

| Part | Choice | Reason |
|---|---|---|
| App | TypeScript, Svelte, Vite | Small and fast; builds to plain files |
| Hosting | GitHub Pages through GitHub Actions | Publishes on every push to `main` |
| Storage | IndexedDB, in the browser | Holds long texts and large word lists |
| Language work | Claude API with the user's own key | Handles many languages in one way, without a dictionary for each |
| Flashcard timing | FSRS via `ts-fsrs` | Established algorithm that directly estimates recall, our "strength" |
| Audio | Phone voices first, speech service later | Works at once, can be improved without a rebuild |
| Offline | Installable web app (PWA) | Read and practise without a connection |

**Data model**

```
Language  code, translateInto, startingLevel
Text      id, language, title, body, currentPage, addedAt
Page      textId, number, words [ { position, length, baseForm } ]
Word      language + baseForm (unique), status, meaning,
          pronunciation, note,
          example { sentence, textId }, schedule { due, stability, difficulty }
Event     id, date, device, wordId, change (answer, status, explanation, edit)
Deletion  textId, date
Settings  model, API keys (kept out of backups)
```

Events are only ever added. A word is always the result of applying its events in order, so
two devices with the same events have the same words.

**Privacy and backup.** Progress stays on the device, with no account. Texts are sent only to
Claude, and to a speech service if you add one. The downside of storing everything locally
is that clearing browser data deletes everything, and browsers may also clear it themselves
after long inactivity, iPhones in particular. Adding the app to the home screen reduces that
risk but does not replace a backup. **Export and import of a backup file therefore belongs in the first
version.** It is also how you move between devices until sync exists.

## 7. Plan

Status: step 1 is built, except that the models have not been compared yet.

1. **First usable version:** export and import of all data, entering a Claude key, adding and preparing texts, reader with
   word status, pronunciation for Japanese and Chinese, starting level, word list,
   flashcards, phone voices, home screen install, publishing to GitHub Pages.
   Tested with Italian, French, Japanese and Chinese; other languages can be added by name.
2. **Speech service** with your own key, reading whole pages aloud.
3. **Later, if wanted:** EPUB and PDF, sync between devices, more exercise types, opening
   the app to other people.

The first version succeeds if you can read a real text, practise its words the next day,
and then see visibly fewer highlights in a second text.

## 8. Open decision

**Which Claude model is the default?** Until the comparison in section 5 is done, the app asks
you to choose. Explanations are in English unless you change this for a language.
