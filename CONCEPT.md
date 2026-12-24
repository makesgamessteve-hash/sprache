# Sprache: concept

A language learning app that runs entirely in the browser and is hosted on GitHub Pages.
You bring texts you want to read. The app remembers which words you know, stays silent
about those, and helps only with the rest.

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
come later. Before you start, the app shows how hard the text will be:

```
 Der kleine Prinz, Kapitel 1                       German
 ███████████████████░░░  86 % known
 412 different words · 41 new · 17 learning
 [ Read ]
```

**Reading.** The text is split into pages. Tapping a highlighted word opens a small panel
without leaving the page:

```
 Als ich sechs Jahre alt war, sah ich einmal in einem
 Buch über den [Urwald] ein prächtiges Bild.
                ‾‾‾‾‾‾               ‾‾‾‾‾‾‾‾‾‾
 ┌──────────────────────────────────────────────┐
 │ der Urwald  (noun)                       🔊  │
 │ jungle, primeval forest                      │
 │ Added to your words                          │
 │ [ I know this ]  [ Ignore ]  [ Edit meaning ]│
 └──────────────────────────────────────────────┘
```

The sentence is saved with the word, so the flashcard can show where you met it.

## 4. Mode 2: Practise

A session contains the learning words due today, 20 by default.

- **Front:** the word in the sentence where you found it.
- **Back:** meaning, base form and audio.
- **Answer:** *Again*, *Hard*, *Good* or *Easy*. This updates the strength and the next date.

A **word list** screen lets you search, filter by status, see each word's strength, edit
meanings and change a status. A small summary shows known words, learning words and cards due.

## 5. The two hard problems

### Where do translations come from?

GitHub Pages only serves files. There is no server, so a secret API key cannot be hidden:
anything in the app is visible to every visitor.

| Option | For | Against |
|---|---|---|
| **Dictionary files shipped with the app** | Free, private, works offline | Must be prepared per language pair; gives word meanings, not sentences |
| Translation built into the browser | Free, handles sentences | Only in some browsers |
| Online service with the user's own key | Best quality in context | Setup and cost for the user; text leaves the device |
| Typing the meaning yourself | Always works | Slow |

**Recommendation:** ship dictionary files, with typing as the fallback. Add the other two
later as optional extras. Wiktionary data is a good source: it covers many languages and
includes grammar. Its licence requires attribution and sharing under the same terms, so the
dictionary data keeps that licence separately from the app's code. Files are split into
small pieces and loaded only as needed.

### When are two words the same word?

*geht*, *ging* and *gegangen* all belong to *gehen*. Knowing one should count for the others,
or the list fills with duplicates. The app **tracks the base form**, using a table of word
forms built from the dictionary data. A form it cannot resolve is tracked as written, and
you can link it to a base form by hand.

Known limits of the first version:

- Words with several meanings (*Bank*: bench or bank) share one status.
- Split verbs (*ich rufe dich an* → *anrufen*) are not recognised.
- Languages written without spaces, such as Chinese and Japanese, are not supported.

## 6. Technical outline

| Part | Choice | Reason |
|---|---|---|
| App | TypeScript, Svelte, Vite | Small and fast; builds to plain files |
| Hosting | GitHub Pages through GitHub Actions | Publishes on every push to `main` |
| Storage | IndexedDB, in the browser | Holds long texts and large word lists |
| Splitting words | `Intl.Segmenter` | Built into browsers |
| Flashcard timing | FSRS via `ts-fsrs` | Established algorithm that directly estimates recall, our "strength" |
| Audio | Browser speech output | Free; voices vary by device |
| Offline | Installable web app (PWA) | Read and practise without a connection |

**Data model**

```
Language  code, translateInto, startingLevel
Text      id, language, title, body, currentPage, addedAt
Word      language + baseForm (unique), status, meaning, note,
          example { sentence, textId }, schedule { due, stability, difficulty }
Review    wordId, date, answer
```

**Privacy and backup.** Texts and progress stay on the device, with no account. The downside
is that clearing browser data deletes everything, and browsers may also clear it themselves
after long inactivity. **Export and import of a backup file therefore belongs in the first
version.** It is also how you move between devices until sync exists.

## 7. Plan

1. **First usable version, one language pair:** paste or upload text, reader with word
   status and lookup, starting level, word list, flashcards, backup, publishing to GitHub Pages.
2. **Better reading:** more languages, EPUB and PDF, sentence translation, offline install.
3. **Later, if wanted:** sync between devices, more exercise types (typing, fill the gap),
   split verbs, suggestions for what to read next.

The first version succeeds if you can read a real text, practise its words the next day,
and then see visibly fewer highlights in a second text.

## 8. Open decisions

1. **Which language pair comes first?** This decides which dictionary to prepare.
2. **Is it just for you, or for other people too?** The plan works for both, but other users
   make onboarding, several languages and sync more urgent.
3. **Phone or computer first?** The assumption here is a phone-first layout that also works
   on a computer.
