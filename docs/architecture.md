# Architecture — First-Mission

## Layout

```
server.js            Entry point. Node.js built-ins only (node:http).
public/
  index.html         The site: hero + six essay sections + conclusion +
                     story/feedback form + published story list.
  style.css          Design system (CSS variables, fluid type, responsive).
  main.js             Progressive enhancement (fetch submit, inline errors,
                     story list refresh, ?submitted= banner).
  favicon.svg, 404.html
data/stories.json    Submissions. Runtime data, git-ignored, auto-created.
.env.example         Configuration template (.env itself is git-ignored).
package.json         Metadata + `start` / `check` scripts. No dependencies.
```

## Request flow

1. `server.js` loads config (`PORT`, `HOST`, `DATA_FILE`,
   `GA_MEASUREMENT_ID`) from the environment, falling back to an optional
   `.env` file parsed by a small built-in loader.
2. Static files are served from `public/` with content types and a
   one-hour cache header. Paths are resolved inside `public/` only
   (traversal attempts get a 404).
3. `GET /` is special: the server reads `public/index.html` and replaces
   two placeholders before sending it —
   - `<!--GA_SNIPPET-->` → the Google Analytics snippet **only if**
     `GA_MEASUREMENT_ID` matches `G-…`; otherwise nothing (analytics off
     by default, which suits a site about privacy);
   - `<!--STORIES_LIST_ITEMS-->` → server-rendered HTML for published
     stories, so the list is meaningful even with JavaScript disabled.
4. API routes (`/api/health`, `/api/stories`) return JSON. Unknown API
   paths return a JSON 404; unknown page paths return `404.html` with
   status 404.

## Submissions and persistence

`POST /api/stories` accepts JSON (used by `main.js`) or
`application/x-www-form-urlencoded` (the no-JavaScript form). After
validation, the record is appended through a serialized write queue and
written atomically (temp file + rename) to `DATA_FILE`:

```json
{
  "id": "uuid",
  "name": "Reader name",
  "email": "optional@example.com",
  "kind": "story | feedback",
  "message": "…",
  "sharePublicly": true,
  "createdAt": "ISO-8601 timestamp"
}
```

Rules that protect readers:

- Only `kind: "story"` records with `sharePublicly: true` are ever listed
  by `GET /api/stories` or rendered on the page. Feedback is stored but
  private.
- `email` is stored solely so the author could reply. It is never
  included in API responses or HTML.
- All user text is escaped when rendered server-side and inserted with
  `textContent` client-side.

## Security basics

- Response headers on every response: strict `Content-Security-Policy`,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`,
  `X-Frame-Options: DENY`.
- Request body limit (32 KB → `413`); unsupported media types → `415`.
- In-memory rate limit: 10 submissions per IP per 10 minutes → `429`.
  This resets on restart (documented limitation, fine for this scale).
- No secrets in code: the older hardcoded Google Analytics ID was removed;
  analytics is configured only via `GA_MEASUREMENT_ID`.
- Errors never leak stack traces; logs record method, path, status, and
  duration only (never request bodies or emails).

## Deliberate simplifications

- `data/stories.json` is a JSON file, not a database — appropriate for a
  first project's scale, with atomic writes to avoid corruption.
- No authentication/admin UI: submissions are read by opening the data
  file. Publishing control = the submitter's explicit checkbox plus the
  `kind` choice.
- External essay photos remain hot-linked from Pexels, as in the original
  site; everything else is self-hosted with no CDN or web-font dependency.
