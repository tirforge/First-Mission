# Getting started — First-Mission

## Prerequisites

- [Node.js](https://nodejs.org/) 18 or newer (`node --version` to check)
- Nothing else. The backend uses only Node.js built-in modules
  (`node:http`, `node:fs`, `node:path`, `node:crypto`), so there is **no
  `npm install` step**.

## Run

From the repository root:

```bash
node server.js
```

Then open <http://127.0.0.1:8000>. You should see the essay. On first run
the server creates `data/stories.json` (an empty JSON array) — that file is
git-ignored runtime data.

Stop the server with `Ctrl+C`. It shuts down gracefully on `SIGINT` /
`SIGTERM`.

## Configuration

All configuration is environment-based. Copy the template if you want a
local `.env` file:

```bash
cp .env.example .env   # Windows PowerShell: Copy-Item .env.example .env
```

| Variable | Default | Notes |
|---|---|---|
| `PORT` | `8000` | e.g. run a second copy on `PORT=8001` while developing |
| `HOST` | `127.0.0.1` | local-only by default; `0.0.0.0` exposes it on your network |
| `DATA_FILE` | `data/stories.json` | absolute or relative to the repo root |
| `GA_MEASUREMENT_ID` | unset | analytics stays **off** unless set to something like `G-XXXXXXXXXX` |

Real environment variables take precedence over `.env`. Never commit `.env`.

## First smoke test

With the server running:

```bash
curl http://127.0.0.1:8000/api/health
curl http://127.0.0.1:8000/api/stories
```

Expected: health returns `{"status":"ok",...}`; stories returns
`{"stories":[]}` until someone publishes a story.
