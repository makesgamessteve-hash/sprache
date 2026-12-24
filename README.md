# Sprache

Read texts in the language you are learning. Known words stay plain; unknown words are
highlighted, explained by Claude, and become your flashcards. Everything is stored in your
browser. The ideas behind it are in [CONCEPT.md](CONCEPT.md).

## Publish on GitHub Pages

1. In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Push to `main`. The workflow tests, builds and publishes the app.

## First use

1. In the [Claude Console](https://platform.claude.com/), create an API key only for this app
   and set a low spending limit. API use is billed separately from a Claude subscription.
2. Open the app on your phone and add it to the home screen. Do this first: on iPhones, the
   home screen app has its own storage.
3. Enter the key, choose a model and a language, and add a text.

Tap a highlighted word to learn it. Press and hold any other word to open it, for example
because you forgot it.

**Settings → Export and import** saves everything except your API key to one file. Export
regularly: clearing browser data deletes your words.

## Development

```
npm install
npm run dev      # local version
npm run check    # types
npm test         # unit tests
npm run build && npm run e2e   # full walk-through with simulated Claude answers
```

`npm run e2e` and `scripts/icons.mjs` need [Playwright](https://playwright.dev/) with
Chromium, which is not part of the dependencies.
