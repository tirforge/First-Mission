# Development — First-Mission

## Commands

```bash
node server.js        # run the site (http://127.0.0.1:8000)
npm run check         # syntax-check server.js and public/main.js
```

There is no build step and no test framework; verification is done by
running the server and exercising it with `curl` (see smoke tests below).

## Smoke tests

With the server running on port 8000:

```bash
curl http://127.0.0.1:8000/api/health
curl -X POST http://127.0.0.1:8000/api/stories \
  -H 'Content-Type: application/json' \
  -d '{"name":"Ada","kind":"story","sharePublicly":true,"message":"I deleted my apps for a month and slept better within a week."}'
curl http://127.0.0.1:8000/api/stories
curl -X POST http://127.0.0.1:8000/api/stories \
  -H 'Content-Type: application/json' -d '{"name":"A","kind":"story","message":"short"}'
# expect 422 with per-field messages in error.fields
```

Submitted test records land in `data/stories.json` (git-ignored). To reset
to an empty site: stop the server, delete `data/stories.json`, restart —
it is recreated empty.

## Editing notes

- **Preserve existing anchors and hooks.** The essay sections keep their
  original ids (`intro`, `s1`–`s6`) and classes (`navbar`, `content`,
  `text-content`); new sections use `conclusion` and `share-your-story`.
  Nav links, `aria-labelledby` targets, and form error elements
  (`<field>-error`) depend on these names.
- **Keep the no-JavaScript path working.** The form must remain a plain
  `POST` to `/api/stories`; `public/main.js` only enhances it. Server-side
  validation is authoritative — client checks are a convenience mirror.
- **Never render user text with `innerHTML`.** Server rendering escapes
  via `escapeHtml` in `server.js`; client rendering uses `textContent`.
- **Placeholders in `public/index.html`** (`<!--GA_SNIPPET-->`,
  `<!--STORIES_LIST_ITEMS-->`) are replaced by the server — keep them
  intact when editing the page.
- Styles live in `public/style.css` as tokens on `:root`; prefer editing
  variables over hard-coded values.

## Project history (from the author's original notes)

The author's original `notes.txt` (learning notes kept with the first
upload, now retired into this doc) recorded two CSS ideas:

> `z-index: 100; top: 0;` — "is used to align the navabar to the top"
>
> `height: 100vh;` — "is used to display correctly full page"

Both ideas live on, refined: the navigation is now a sticky header
(`position: sticky; top: 0; z-index: 1000` in `style.css`), and the hero
uses `min-height: calc(100svh - 5rem)` so it fills the viewport minus the
header without hiding content underneath it.

The site began as a static upload (essay + `style.css`, with Google
Analytics added in later commits). The completed version keeps that essay,
removes the hardcoded analytics ID (now the opt-in
`GA_MEASUREMENT_ID` environment variable), and adds the backend, reader
stories, and this documentation.
