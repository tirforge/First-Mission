# First Mission

A first website about the dark side of social media — *"Social Media: The
Dangers Behind The Invisible Wall"* — now completed with a real backend,
reader stories, and private feedback.

The original essay is preserved in full: the hero introduction and all six
sections (the global village, the trend engine, the digital mind, the new
public square, the price of free, and the attention economy), with their
headings, text, images, and anchors. It now ends with a conclusion with
practical steps, and a **Reader Stories** section where visitors can share
how social media has affected their own lives.

## Quick start

Prerequisite: [Node.js](https://nodejs.org/) 18 or newer. There are **no
dependencies to install** — the backend uses only Node.js built-ins.

```bash
node server.js
```

Then open <http://127.0.0.1:8000>. On first run the server creates
`data/stories.json` automatically. (`npm start` does the same thing.)

## Features

- **Complete essay site** — responsive, accessible, mobile-first; semantic
  HTML5, sticky navigation, skip link, visible focus states, and
  `prefers-reduced-motion` support. Works with JavaScript disabled.
- **Reader stories** — visitors submit a story (published on the page with
  their permission) or private feedback through one form. Submissions are
  validated on the server and persisted to `data/stories.json`.
- **Progressive enhancement** — with JavaScript, the form submits via
  `fetch`, shows inline field errors, and refreshes the story list.
  Without JavaScript, the same form still works (POST → redirect → success
  message), and published stories are rendered into the page by the server.
- **Health endpoint** — `GET /api/health` reports status and story count.
- **Privacy by design** — email addresses are stored only for replying and
  are never published or returned by the API; feedback is never published;
  Google Analytics is **off** unless you explicitly configure it (see below).
- **Security basics** — output escaping, path-traversal guard, body-size
  limit, per-IP rate limiting, and strict response headers (CSP, `nosniff`,
  `no-referrer`).

## Configuration

Configuration comes from environment variables or an optional `.env` file
(copy `.env.example` to `.env`; real environment variables win):

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8000` | Port the server listens on |
| `HOST` | `127.0.0.1` | Interface to bind (use `0.0.0.0` to expose on your network) |
| `DATA_FILE` | `data/stories.json` | Where submissions are stored |
| `GA_MEASUREMENT_ID` | *(unset — analytics off)* | e.g. `G-XXXXXXXXXX` to enable Google Analytics |

## API at a glance

| Route | Description |
|---|---|
| `GET /` | The essay site (server-rendered story list included) |
| `GET /api/health` | `{"status":"ok", …}` (alias: `GET /health`) |
| `GET /api/stories` | Published reader stories, newest first (JSON; never includes emails) |
| `POST /api/stories` | Submit a story or private feedback (JSON or form-encoded) |

Full details, validation rules, and error shapes: [docs/api.md](docs/api.md).

## Project structure

```
server.js          Zero-dependency Node.js backend (node:http)
public/
  index.html       The complete site (essay + conclusion + story form/list)
  style.css        Design system (CSS variables, responsive, accessible)
  main.js           Progressive enhancement for the form and story list
  favicon.svg
  404.html
data/stories.json  Submissions (runtime data, git-ignored, auto-created)
docs/              Documentation (see below)
.env.example       Configuration template
```

## Documentation

- [Getting started](docs/getting-started.md) — run it, configure it
- [Architecture](docs/architecture.md) — how the server, frontend, and
  data file fit together
- [API](docs/api.md) — endpoints, validation, error responses
- [Development](docs/development.md) — checks, smoke tests, editing notes

## Notes

- This is a small, dependency-free project meant to be read and run as-is.
  The in-memory rate limiter resets on restart, and `data/stories.json` is
  a plain JSON file (not a database) — both are deliberate simplifications
  documented in `docs/architecture.md`.

## Deploy on Vercel

```bash
vercel --prod
# or import the GitHub repo at vercel.com/new
```

`api/index.js` adapts the same `server.js` as a serverless function and
`vercel.json` rewrites all routes to it (`public/**` is bundled into the
function). Story submissions persist to `/tmp/first-mission-stories.json`
on Vercel — ephemeral across function instances/redeploys; set the
`DATA_FILE` env var only if your host gives you a writable persistent path.
Local development is unchanged: `node server.js`.
