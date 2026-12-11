# API — First-Mission

Base URL (local): `http://127.0.0.1:8000`

All API responses are JSON (`application/json; charset=utf-8`). Errors
share one shape:

```json
{ "error": { "code": "validation_failed", "message": "…", "fields": { "name": "…" } } }
```

(`fields` is present only for validation errors.)

## GET /api/health  (alias: GET /health)

```json
{ "status": "ok", "timestamp": "2026-12-11T15:30:46.199Z", "uptimeSeconds": 26, "stories": 1 }
```

`stories` counts *published* stories. Returns `503` with code
`data_unavailable` if the data file cannot be read.

## GET /api/stories

Published stories only (`kind: "story"` and `sharePublicly: true`),
newest first. Emails are never included.

```json
{
  "stories": [
    { "id": "…", "name": "Ada", "kind": "story", "message": "…",
      "sharePublicly": true, "createdAt": "2026-12-11T15:30:34.049Z" }
  ]
}
```

## POST /api/stories

Used by the form on the home page. Accepts:

- `application/json` — returns `201` with
  `{ "ok": true, "submission": { "id", "name", "kind", "sharePublicly", "createdAt" } }`
- `application/x-www-form-urlencoded` — the no-JavaScript path; on success
  returns `303` redirecting to `/?submitted=story|feedback#share-your-story`
  (POST/redirect/GET, so a refresh cannot resubmit).

### Fields and validation (enforced server-side)

| Field | Rules |
|---|---|
| `name` | required, 2–60 characters after trimming |
| `email` | optional; if given, valid-looking address, ≤254 characters. Never published |
| `kind` | `story` (publish on the site) or `feedback` (private, never published) |
| `message` | required, 20–2,000 characters |
| `sharePublicly` | required (`true`) for stories; ignored for feedback, which is always stored private |

Example:

```bash
curl -X POST http://127.0.0.1:8000/api/stories \
  -H 'Content-Type: application/json' \
  -d '{"name":"Ada","kind":"story","sharePublicly":true,"message":"I deleted my apps for a month and slept better within a week."}'
```

### Error codes

| Status | Code | When |
|---|---|---|
| 400 | `invalid_json` | malformed JSON, empty body, or JSON that is not an object |
| 404 | `not_found` | unknown `/api/…` path |
| 405 | `method_not_allowed` | wrong method (see `Allow` header) |
| 413 | `payload_too_large` | body over 32 KB |
| 415 | `unsupported_media_type` | neither JSON nor form-encoded |
| 422 | `validation_failed` | field rules above; per-field messages in `error.fields` |
| 429 | `rate_limited` | over 10 submissions / 10 min / IP (`Retry-After` header set) |
| 500 | `persistence_failed` / `data_unavailable` / `internal_error` | storage or unexpected server failures |

`HEAD` is supported on read routes. Unknown page URLs (non-API) return
`404.html` with status 404.
