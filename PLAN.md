# Sprache: plan for a full product

This plan leads from today's personal app to a product other people can sign up for, use on
several devices and pay for. [CONCEPT.md](CONCEPT.md) explains how the app works; this file
says what to build next, in which order, and how to know that a step is finished.

Sizes compare steps with each other: **S** small, **M** medium, **L** large. They are not
calendar estimates.

## 1. Summary

| Phase | Result | Size | Continue only if |
|---|---|---|---|
| 0. Prove it | We know how good and how expensive real use is | S | Quality and cost targets are met |
| 1. Solid base | Data that can be synced later, errors that are visible | M | You use it daily without losing trust |
| 2. Better reading | EPUB, PDF, web articles, word senses, phrases | L | |
| 3. Speech | Listen to words, sentences and whole texts | M | About 10 testers keep coming back |
| 4. Accounts and sync | Same words on every device, no manual backups | L | Sync loses nothing in tests |
| 5. AI included, payment | No API key needed; subscription | L | A paying user costs less than they bring in |
| 6. Launch | Public, supported, legally in order | M | |
| 7. Growth | App stores, library, teachers | L | Decided from real use |

Two rules behind the order:

- **Test the risky assumption first.** Everything depends on Claude splitting and explaining
  words well at an acceptable price. That has not been measured yet.
- **Server and payment come late.** They bring running costs and legal duties. Phases 0 to 3
  improve the app without them, and testers can use their own keys.

## 2. Where we are

**Working and live:** reader, word status, flashcards, level check, word list, export and
import, offline use, phone voices, automatic tests and publishing.

**Known gaps that a product has to close**

| Gap | Why it matters | Phase |
|---|---|---|
| Never measured with real Claude answers | Quality and cost are assumptions | 0 |
| Only simulated phones were tested | iPhone storage, sharing and voices may behave differently | 0 |
| Only flashcard answers are logged, not status changes | Learning history cannot be rebuilt or merged correctly | 1 |
| Deleted texts leave no trace | Importing an old backup, or syncing, brings them back | 1 |
| One status per base form | *Bank* (bench) and *Bank* (bank) count as one word | 2 |
| Every user needs an API key | Most people will not create one | 5 |
| Meanings are produced again for every user | The same common words are paid for repeatedly | 5 |

## 3. Decisions for you

The plan uses the recommendation until you decide otherwise.

| # | Decision | Needed before | Recommendation |
|---|---|---|---|
| 1 | Who is it for first? | Phase 2 | People at A2 to B2 who want to read real texts, not complete beginners |
| 2 | Which languages are officially supported? | Phase 0 | Italian, French, Japanese, Chinese. The others stay available, marked "experimental" |
| 3 | How does it earn money? | Phase 5 | Free with own key; subscription with AI and sync included |
| 4 | Is the code public? | Phase 4 | Keep the app public, put the server in a private repository. The current licence lets anyone reuse the app's code |
| 5 | Name and domain | Phase 4 | Choose a distinctive name: "Sprache" is simply the German word for language and hard to find or protect |
| 6 | Who operates it? | Phase 5 | You need a business form that may sell subscriptions. Ask a tax adviser |

## 4. Phases in detail

### Phase 0: Prove it (S)

**Goal:** replace assumptions with numbers.

1. **Test set.** 12 pages: three each in Italian, French, Japanese and Chinese (easy, medium,
   literary), using texts that are free to use. For each, a checked list of correct words, base
   forms and pronunciations. A fluent reader must check Japanese and Chinese.
2. **Measuring script** (`evals/`). Runs `analysePage` and `explainWords` with each of the three
   models and records: correct splits, correct base forms, correct pronunciation, usable
   meanings, consistency across two runs, time per page and real cost.
3. **Choose the default model**, possibly a different one for each step or language.
4. **Improve the prompts** against the test set. Keep some pages aside that are never used
   for tuning, so the result is honest.
5. **Real phones.** One iPhone and one Android phone: install, read, long press, voices,
   offline use, export through the share sheet, import.
6. **Use it yourself** for two weeks and write down every annoyance.

**Done when:** the default model reaches at least 97 % correct splits and base forms, 98 %
correct pronunciations and 95 % usable meanings; the first page is ready within 10 seconds;
and the cost per 1,000 words is known. These targets are proposals to adjust after the first run.

**If not:** for Japanese and Chinese, add a dictionary-based word splitter and let Claude only
explain. This also reduces cost.

### Phase 1: Solid base (M)

**Goal:** nothing gets lost, and later sync does not need a rebuild. Do this early: history
that is not recorded now cannot be recovered later.

1. **Event log.** Replace `reviews` with `events`: answer given, status changed, meaning edited,
   text added or deleted, each with a unique id, time and device id. The current state of a word
   can then be calculated from its events.
2. **Deletion markers** for texts and languages, respected by import.
3. **Database version 2** with a tested upgrade from version 1, and backup format 2 that still
   reads format 1. Test both with a real export from today's app.
4. **Persistent storage.** Ask the browser not to clear the data, and show the result in Settings.
5. **Fewer mistakes.** Undo for flashcard answers and single status changes; a way to correct a
   wrong base form and to join or split words by hand.
6. **Update notice** ("New version available") instead of silent updates.
7. **Tests.** Run the existing browser walk-through on GitHub for every change, in both Chromium
   and WebKit, the engine used on iPhones.
8. **Upkeep.** Update the publishing workflow, which GitHub already warns about; automatic
   dependency updates; an accessibility check with a screen reader.

**Done when:** a version 1 backup upgrades without differences, replaying all events gives
exactly the stored state, and all tests run automatically.

### Phase 2: Better reading (L)

**Goal:** bring in any text easily and get help that fits the context.

1. **More sources**, in this order: EPUB with chapters; "Share to Sprache" from other Android
   apps; PDF with selectable text; photo of a page, read by Claude. Web pages cannot be fetched
   directly from a browser app, so opening an article by its address waits for the server (phase 4).
2. **Word senses.** Status stays per base form, but a word can hold several meanings. The panel
   shows the one for this sentence, and flashcards test the sense you met.
3. **Phrases.** Select several words to save an expression. Claude marks fixed expressions and
   German split verbs (*rufe … an*).
4. **"Explain this"**: a short grammar note on the sentence, at your level.
5. **Reading comfort.** Continue where you left off, chapter list, search in the text, font and
   spacing choice, swipe between pages.
6. **Better practice.** Typing the answer, filling the gap, daily limit for new words, and a
   simple progress view: words known over time and the share of known words in each text.
7. **Interface languages.** Move all interface text into language files; start with English and German.

**Done when:** a complete EPUB novel opens and scrolls smoothly on a mid-range phone, and the
phase 0 test set shows no loss of quality.

### Phase 3: Speech (M)

**Goal:** hear any text in a natural voice.

1. **Shared interface** for voices in `speech.ts`: phone voices, then services with your own key.
2. **Google Cloud Text-to-Speech** first: it accepts requests from web pages. Check OpenAI,
   ElevenLabs and Azure for that, and for quality in Japanese and Chinese, before adding one.
3. **Saved audio**, so that a repeated sentence costs nothing, with a visible size and a delete button.
4. **Read along.** Play the page with the current sentence highlighted; speed, pause, repeat.
5. **Listening cards.** Hear the sentence first, then see it.
6. Extend the app's security policy only by the chosen services, and restrict the speech key to
   the app's address where the service allows it.

**Then test with about 10 people** who use their own keys. Watch at least three of them set up
the app and read a first text.

**Done when:** at least 4 of 10 testers still read in week four. If not, find out why
before building a server.

### Phase 4: Accounts and sync (L)

**Goal:** the same words on every device. The app still works offline and without an account.

1. **Own domain.** Moves the app away from the storage it shares with your other GitHub Pages
   projects. Stored data does not move with it: guide users through export and import.
2. **Server:** a hosted Postgres database with login, in an EU region. Recommendation: Supabase,
   because it combines database, login and access rules and can be self-hosted later.
3. **Login** by email link, Google and Apple. No passwords to store.
4. **Sync by events.** Devices exchange events they do not have yet; each calculates the same
   state. Two devices used offline therefore merge without losing answers. Conflicting edits of
   the same meaning: the latest wins.
5. **Texts are private.** Access rules allow only the owner, checked by automatic tests that try
   to read another account's data.
6. **Import from a web address** through the server, with protection against misuse.
7. **Export everything and delete the account** from within the app.
8. API keys are never synced.

**Done when:** a random test with three devices, offline phases and wrong clocks always ends in
the same state, and restoring the database from a backup has been practised.

### Phase 5: AI included and payment (L)

**Goal:** sign up and read, without an API key.

1. **AI service** on our server, with our key. The app sends a page to it instead of to Claude.
   The option to use your own key remains.
2. **Limits before launch:** a monthly allowance of words per user, request limits, a maximum page
   size, a daily spending cap for everything together, and an alarm before it is reached.
3. **Shared dictionary.** Store explanations of common words once for everyone. Only the word
   and general meanings are shared, never a user's sentences or personal words.
4. **Lower cost:** prepare long texts through Claude's cheaper batch processing where waiting is
   fine; use a smaller model where phase 0 showed no difference.
5. **Payment** through a provider that acts as the seller and handles VAT, such as Paddle.
   Subscription, cancellation in the app, trial.
6. **Rights in the plan table** are checked on the server, not only in the app.

**Example cost** for someone reading 20,000 new words a month, based on the unmeasured
estimates in the concept and without the shared dictionary:

| Model | Cost per user and month |
|---|---|
| Large | about $10 |
| Medium | about $5 |
| Small | about $0.25 |

The model decides whether a subscription can work, which is why phase 0 comes first. Speech is
extra and should have an allowance of its own.

**Done when:** the measured cost of a typical paying user is below 30 % of the price, and a
test account cannot exceed its allowance.

### Phase 6: Launch (M)

1. **Legal, reviewed by a professional:** privacy policy, terms, imprint where required, contracts
   with all processors, list of stored data, minimum age. State clearly that texts are sent to an
   AI provider.
2. **Copyright.** Users upload texts for their own use. No public sharing of uploaded texts; a
   contact address for complaints.
3. **Security:** external check of login, access rules and AI service; a plan for incidents.
4. **First five minutes.** A sample text per language that is already prepared, so that a new user
   can try the app before signing up.
5. **Website** with a clear explanation, prices and examples; help pages; a support address.
6. **Measuring** without tracking individuals: sign-ups, first text read, return after 1, 4 and 12
   weeks, cost per user. Error reports without any text content.
7. **Closed beta** with about 50 people, then open.

**Done when:** in the beta, more than half of new users finish a first page, no serious error is
open, and support requests are answered.

### Phase 7: Growth (order decided from real use)

- **App stores.** Package the same app for Android and iPhone. Apple may reject apps that are only
  a wrapped website, so offer real additions such as sharing, reminders and widgets. Check the
  stores' payment rules first.
- **Library** of free texts sorted by level, starting with works out of copyright.
- **Recommendations:** "You know 95 % of the words in this text."
- **Generated stories** using your learning words.
- **Browser extension** for reading any web page with your words.
- **Import from Anki** and export to it.
- **Teachers:** share a text with a class and see progress, with the students' consent.

## 5. Target structure

```
 Phone / browser                          Server (from phase 4)
 ┌───────────────────────────┐            ┌────────────────────────────┐
 │ Reader  Practise  Words   │   events   │ Login and access rules     │
 │ Local database (complete) │◄──────────►│ Events, texts (per user)   │
 │                           │            ├────────────────────────────┤
 │ Language work ────────────┼── page ───►│ AI service: limits, costs  │──► Claude
 │   or with own key ────────┼────────────┼────────────────────────────┼──► Claude
 │ Speech ───────────────────┼────────────│ Shared dictionary          │
 └───────────────────────────┘            └────────────────────────────┘
```

The local database stays the main copy. This keeps the app fast, usable offline, and useful even
if the server is down.

## 6. Main risks

| Risk | Early sign | Answer |
|---|---|---|
| Words are split or explained wrongly | Phase 0 results | Better prompts, dictionary-based splitting, "report a mistake" |
| AI costs more than users pay | Cost per 1,000 words | Smaller model, shared dictionary, allowances |
| People try it but do not return | Week 4 of the tester group | Fix before building accounts and payment |
| Someone abuses the included AI | Unusual usage | Limits and the overall cap from day one |
| Data loss | Any mismatch in replay tests | Event log, backups, practised recovery |
| Dependence on one AI provider | Price or model changes | One narrow interface, test set to compare replacements |
| Similar products exist | | Stand out through quality for Japanese and Chinese, silence on known words, and data you own |

## 7. Next steps

1. Create an API key with a low limit and save it for the measuring script (phase 0).
2. Collect and check the 12 test pages.
3. Run the comparison and choose the model.
4. Meanwhile, start with the event log and deletion markers (phase 1, items 1 to 3).
