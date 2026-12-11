'use strict';

/*
 * First Mission — zero-dependency backend (Node.js built-ins only).
 *
 * Serves the static frontend from public/, a health endpoint, and a
 * story/feedback submission API persisted to a local JSON data file.
 * Run with:  node server.js
 */

const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const STARTED_AT = Date.now();

const MAX_BODY_BYTES = 32 * 1024; // submissions are capped well below this by field limits
const RATE_LIMIT = { max: 10, windowMs: 10 * 60 * 1000 }; // 10 submissions / 10 min / IP (in-memory)
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GA_ID_RE = /^G-[A-Z0-9]{4,}$/;

/* ------------------------------------------------------------------ config */

function loadDotEnv() {
  const envPath = path.join(ROOT, '.env');
  let text;
  try {
    text = fs.readFileSync(envPath, 'utf8');
  } catch {
    return; // .env is optional — real environment variables win
  }
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (key && process.env[key] === undefined) process.env[key] = value;
  }
}

loadDotEnv();

const PORT = (() => {
  const n = Number.parseInt(process.env.PORT || '8000', 10);
  return Number.isInteger(n) && n >= 1 && n <= 65535 ? n : 8000;
})();
const HOST = process.env.HOST || '127.0.0.1';
const DATA_FILE = process.env.DATA_FILE
  ? path.resolve(ROOT, process.env.DATA_FILE)
  : path.join(ROOT, 'data', 'stories.json');
const GA_MEASUREMENT_ID = (process.env.GA_MEASUREMENT_ID || '').trim();

/* ------------------------------------------------------------------- errors */

class HttpError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

/* --------------------------------------------------------------- persistence */

let writeQueue = Promise.resolve();

async function loadStories() {
  let text;
  try {
    text = await fsp.readFile(DATA_FILE, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
  if (!text.trim()) return [];
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed)) throw new Error(`Data file ${DATA_FILE} does not contain a JSON array`);
  return parsed;
}

function persistStory(record) {
  writeQueue = writeQueue.then(async () => {
    const all = await loadStories();
    all.push(record);
    const dir = path.dirname(DATA_FILE);
    await fsp.mkdir(dir, { recursive: true });
    const tmp = `${DATA_FILE}.tmp-${process.pid}`;
    await fsp.writeFile(tmp, `${JSON.stringify(all, null, 2)}\n`, 'utf8');
    await fsp.rename(tmp, DATA_FILE);
  });
  return writeQueue;
}

async function ensureDataFile() {
  await fsp.mkdir(path.dirname(DATA_FILE), { recursive: true });
  try {
    await fsp.access(DATA_FILE);
  } catch {
    await fsp.writeFile(DATA_FILE, '[]\n', 'utf8');
  }
}

/** Only stories the author agreed to publish are ever shown publicly. */
function publicStories(all) {
  return all
    .filter((s) => s && s.kind === 'story' && s.sharePublicly === true)
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

function publicView(s) {
  return { id: s.id, name: s.name, kind: s.kind, message: s.message, sharePublicly: true, createdAt: s.createdAt };
}

/* ----------------------------------------------------------------- rendering */

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
  } catch {
    return iso.slice(0, 10);
  }
}

/** Server-rendered story list items (progressive enhancement: visible without JS). */
function renderStoriesList(stories) {
  if (!stories.length) {
    return '<li class="story-empty">No stories have been shared yet — be the first to describe how social media has affected your life, for better or worse.</li>';
  }
  return stories
    .map((s) => {
      const when = formatDate(s.createdAt);
      const iso = typeof s.createdAt === 'string' ? s.createdAt : '';
      const meta = when ? ` · Shared <time datetime="${escapeHtml(iso)}">${escapeHtml(when)}</time>` : '';
      return [
        '<li>',
        '<article class="story-card">',
        `<h3>${escapeHtml(s.name)}</h3>`,
        `<p>${escapeHtml(s.message).replaceAll('\n', '<br>')}</p>`,
        `<p class="story-meta">Reader story${meta}</p>`,
        '</article>',
        '</li>',
      ].join('');
    })
    .join('\n');
}

function gaSnippet() {
  if (!GA_ID_RE.test(GA_MEASUREMENT_ID)) return ''; // off by default — this is a site about privacy
  return [
    '<!-- Google Analytics: enabled only when GA_MEASUREMENT_ID is set in the environment -->',
    `<script async src="https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}"></script>`,
    '<script>',
    'window.dataLayer = window.dataLayer || [];',
    'function gtag(){dataLayer.push(arguments);}',
    "gtag('js', new Date());",
    `gtag('config', '${GA_MEASUREMENT_ID}');`,
    '</script>',
  ].join('\n');
}

/* ---------------------------------------------------------------- validation */

function stripControls(value, { keepNewlines = false } = {}) {
  // eslint-disable-next-line no-control-regex
  return value.replace(keepNewlines ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, ' ');
}

function asTrimmedString(value) {
  return typeof value === 'string' ? stripControls(value).trim() : null;
}

function parseShareFlag(value) {
  return value === true || value === 'true' || value === 'on' || value === '1';
}

function validateSubmission(input) {
  const fields = {};
  const source = input && typeof input === 'object' ? input : {};

  const name = asTrimmedString(source.name);
  if (name === null || name.length < 2) fields.name = 'Please enter your name (at least 2 characters), or a pen name.';
  else if (name.length > 60) fields.name = 'Please keep your name to 60 characters or fewer.';

  let email = null;
  if (typeof source.email === 'string' && source.email.trim() !== '') {
    email = stripControls(source.email).trim();
    if (email.length > 254 || !EMAIL_RE.test(email)) fields.email = 'That email address does not look valid — or leave it blank.';
  } else if (source.email !== undefined && source.email !== null && typeof source.email !== 'string') {
    fields.email = 'That email address does not look valid — or leave it blank.';
  }

  const kind = typeof source.kind === 'string' ? source.kind.trim() : '';
  if (kind !== 'story' && kind !== 'feedback') fields.kind = 'Please choose whether this is a story to publish or private feedback.';

  const messageRaw = typeof source.message === 'string' ? stripControls(source.message, { keepNewlines: true }).trim() : null;
  if (messageRaw === null || messageRaw.length < 20) fields.message = 'Please write at least 20 characters.';
  else if (messageRaw.length > 2000) fields.message = 'Please keep your message to 2,000 characters or fewer.';

  const shareRequested = parseShareFlag(source.sharePublicly);
  if (kind === 'story' && !shareRequested) {
    fields.sharePublicly = 'Stories are published on this site, so please tick the publish box — or choose Feedback to keep your message private.';
  }

  if (Object.keys(fields).length > 0) return { errors: fields };

  return {
    record: {
      id: crypto.randomUUID(),
      name,
      email,
      kind,
      message: messageRaw,
      // Feedback is private by design, even if the box was ticked.
      sharePublicly: kind === 'story' ? true : false,
      createdAt: new Date().toISOString(),
    },
  };
}

/* --------------------------------------------------------------- rate limiting */

const hitsByIp = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const hits = (hitsByIp.get(ip) || []).filter((t) => now - t < RATE_LIMIT.windowMs);
  if (hits.length >= RATE_LIMIT.max) {
    hitsByIp.set(ip, hits);
    return Math.ceil((RATE_LIMIT.windowMs - (now - hits[0])) / 1000);
  }
  hits.push(now);
  hitsByIp.set(ip, hits);
  return 0;
}

/* -------------------------------------------------------------------- responses */

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "img-src 'self' https://images.pexels.com data:",
      "style-src 'self'",
      "script-src 'self' https://www.googletagmanager.com 'unsafe-inline'",
      "connect-src 'self' https://www.google-analytics.com https://www.googletagmanager.com",
      "form-action 'self'",
    ].join('; '),
  );
}

function send(res, status, body, { contentType = 'text/plain; charset=utf-8', cache = 'no-cache', headers = {}, headOnly = false } = {}) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8');
  res.writeHead(status, {
    'Content-Type': contentType,
    'Content-Length': buf.length,
    'Cache-Control': cache,
    ...headers,
  });
  res.end(headOnly ? undefined : buf);
}

function sendJson(res, status, payload, headers, headOnly = false) {
  return send(res, status, JSON.stringify(payload), { contentType: 'application/json; charset=utf-8', headers, headOnly });
}

function sendError(res, status, code, message, fields, headers) {
  const error = { code, message };
  if (fields) error.fields = fields;
  return sendJson(res, status, { error }, headers);
}

async function sendNotFoundHtml(res, headOnly) {
  let body;
  try {
    body = await fsp.readFile(path.join(PUBLIC_DIR, '404.html'));
  } catch {
    body = Buffer.from('<!doctype html><title>Not found</title><h1>Page not found</h1><p><a href="/">Back to the essay</a></p>', 'utf8');
  }
  send(res, 404, body, { contentType: 'text/html; charset=utf-8', headOnly });
}

/* ---------------------------------------------------------------------- static */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

function resolveStatic(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const rel = decoded.replace(/^\/+/, '');
  const full = path.resolve(PUBLIC_DIR, rel);
  if (full !== PUBLIC_DIR && !full.startsWith(PUBLIC_DIR + path.sep)) return null; // traversal guard
  return full;
}

async function serveIndex(res, headOnly) {
  const template = await fsp.readFile(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
  let storiesHtml;
  try {
    storiesHtml = renderStoriesList(publicStories(await loadStories()));
  } catch (err) {
    console.error('Could not load stories for index render:', err.message);
    storiesHtml = '<li class="story-empty">Reader stories are temporarily unavailable. Please try again later.</li>';
  }
  const html = template
    .replace('<!--GA_SNIPPET-->', () => gaSnippet())
    .replace('<!--STORIES_LIST_ITEMS-->', () => storiesHtml);
  send(res, 200, html, { contentType: MIME['.html'], headOnly });
}

async function serveStatic(res, pathname, headOnly) {
  const filePath = resolveStatic(pathname);
  if (!filePath || filePath === PUBLIC_DIR) return false;
  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    return false;
  }
  if (!stat.isFile()) return false;
  const ext = path.extname(filePath).toLowerCase();
  const body = await fsp.readFile(filePath);
  send(res, 200, body, { contentType: MIME[ext] || 'application/octet-stream', cache: 'public, max-age=3600', headOnly });
  return true;
}

/* -------------------------------------------------------------------- handlers */

async function handleHealth(res, headOnly) {
  let count = 0;
  try {
    count = publicStories(await loadStories()).length;
  } catch (err) {
    console.error('Health check: could not read data file:', err.message);
    sendError(res, 503, 'data_unavailable', 'The data store is unavailable.');
    return;
  }
  const payload = {
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor((Date.now() - STARTED_AT) / 1000),
    stories: count,
  };
  sendJson(res, 200, payload, undefined, headOnly);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        if (!tooLarge) {
          tooLarge = true;
          reject(new HttpError(413, 'payload_too_large', 'That submission is too large. Please shorten it and try again.'));
        }
        return; // discard the rest; the error response is sent by the caller
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function handleCreateSubmission(req, res) {
  const ip = req.socket.remoteAddress || 'unknown';
  const retryAfter = rateLimited(ip);
  if (retryAfter > 0) {
    sendError(res, 429, 'rate_limited', 'Too many submissions — please wait a few minutes and try again.', null, { 'Retry-After': String(retryAfter) });
    return;
  }

  const contentType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  const isJson = contentType === 'application/json';
  const isForm = contentType === 'application/x-www-form-urlencoded';
  if (!isJson && !isForm) {
    sendError(res, 415, 'unsupported_media_type', 'Please submit the form as JSON or form data.');
    return;
  }

  const raw = await readBody(req);
  let input;
  if (isJson) {
    if (raw.length === 0) {
      sendError(res, 400, 'invalid_json', 'Request body must be a JSON object.');
      return;
    }
    try {
      input = JSON.parse(raw.toString('utf8'));
    } catch {
      sendError(res, 400, 'invalid_json', 'Request body is not valid JSON.');
      return;
    }
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      sendError(res, 400, 'invalid_json', 'Request body must be a JSON object.');
      return;
    }
  } else {
    input = Object.fromEntries(new URLSearchParams(raw.toString('utf8')));
  }

  const { errors, record } = validateSubmission(input);
  if (errors) {
    sendError(res, 422, 'validation_failed', 'Please fix the highlighted fields and try again.', errors);
    return;
  }

  try {
    await persistStory(record);
  } catch (err) {
    console.error('Failed to persist submission:', err.message);
    sendError(res, 500, 'persistence_failed', 'Your submission could not be saved. Please try again later.');
    return;
  }

  if (isForm) {
    // Classic POST/redirect/GET for visitors without JavaScript.
    res.writeHead(303, {
      Location: `/?submitted=${record.kind === 'story' ? 'story' : 'feedback'}#share-your-story`,
      'Content-Length': 0,
    });
    res.end();
    return;
  }

  const payload = {
    ok: true,
    submission: {
      id: record.id,
      name: record.name,
      kind: record.kind,
      sharePublicly: record.sharePublicly,
      createdAt: record.createdAt,
    },
  };
  sendJson(res, 201, payload, { Location: '/api/stories' });
}

async function handle(req, res) {
  setSecurityHeaders(res);
  const url = new URL(req.url || '/', 'http://localhost');
  let pathname = url.pathname;
  // Vercel catch-all rewrites (/api/(.*) -> /api/[...path]) deliver the
  // function path as req.url with the captured segment in ?path=...;
  // reconstruct the original API path so routing matches local behaviour.
  if (pathname.startsWith('/api/[') || pathname === '/api/index.js' || pathname === '/api/index') {
    const qPath = req.query && req.query.path;
    const captured = url.searchParams.get('path') || (Array.isArray(qPath) ? qPath.join('/') : qPath);
    const matched = req.headers && (req.headers['x-matched-path'] || req.headers['x-vercel-rewrite-source']);
    console.log('vercel rewrite debug:', JSON.stringify({
      url: req.url,
      queryParam: captured || null,
      reqQuery: req.query || null,
      matchedPath: matched || null,
    }));
    if (matched) pathname = '/' + String(matched).replace(/^\/+/, '');
    else if (captured) pathname = '/api/' + captured;
  }
  const method = req.method || 'GET';
  const headOnly = method === 'HEAD';
  const isRead = method === 'GET' || headOnly;

  // Health (canonical /api/health, alias /health)
  if (pathname === '/api/health' || pathname === '/health') {
    if (!isRead) {
      sendError(res, 405, 'method_not_allowed', 'Method not allowed.', null, { Allow: 'GET, HEAD' });
      return;
    }
    return handleHealth(res, headOnly);
  }

  // API namespace
  if (pathname.startsWith('/api/')) {
    if (pathname === '/api/stories') {
      if (isRead) {
        let payload;
        try {
          payload = { stories: publicStories(await loadStories()).map(publicView) };
        } catch (err) {
          console.error('GET /api/stories failed:', err.message);
          sendError(res, 500, 'data_unavailable', 'Stories are unavailable right now.');
          return;
        }
        sendJson(res, 200, payload, undefined, headOnly);
        return;
      }
      if (method === 'POST') return handleCreateSubmission(req, res);
      sendError(res, 405, 'method_not_allowed', 'Method not allowed.', null, { Allow: 'GET, HEAD, POST' });
      return;
    }
    sendError(res, 404, 'not_found', 'That API endpoint does not exist.');
    return;
  }

  // Everything below is read-only.
  if (!isRead) {
    sendError(res, 405, 'method_not_allowed', 'Method not allowed.', null, { Allow: 'GET, HEAD' });
    return;
  }

  if (pathname === '/' || pathname === '/index.html') return serveIndex(res, headOnly);
  if (pathname === '/favicon.ico') {
    if (await serveStatic(res, '/favicon.svg', headOnly)) return;
  }
  if (await serveStatic(res, pathname, headOnly)) return;
  return sendNotFoundHtml(res, headOnly);
}

function createServer() {
  return http.createServer(async (req, res) => {
    const started = Date.now();
    let pathname = req.url || '/';
    try {
      pathname = new URL(req.url || '/', 'http://localhost').pathname;
    } catch {
      /* keep raw path for the log line */
    }
    res.on('finish', () => {
      console.log(`${req.method} ${pathname} ${res.statusCode} ${Date.now() - started}ms`);
    });
    try {
      await handle(req, res);
    } catch (err) {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      if (err instanceof HttpError) {
        sendError(res, err.status, err.code, err.message, err.fields);
      } else {
        console.error('Unhandled error:', err);
        sendError(res, 500, 'internal_error', 'Something went wrong on the server. Please try again later.');
      }
    }
  });
}

async function start() {
  await ensureDataFile();
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(PORT, HOST, resolve);
  });
  console.log(`First Mission listening on http://${HOST}:${PORT}/`);
  console.log(`Data file: ${DATA_FILE}`);
  const shutdown = (signal) => {
    console.log(`${signal} received — shutting down`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  return server;
}

if (require.main === module) {
  start().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

// Default export is an http.Server instance: Vercel's Node runtime
// requires "function or server" as the default export (an object of
// helpers fails with FUNCTION_INVOCATION_FAILED). The named helpers hang
// off the server as properties so existing require(...).createServer /
// .validateSubmission style imports keep working.
const serverInstance = createServer();
serverInstance.createServer = createServer;
serverInstance.validateSubmission = validateSubmission;
serverInstance.escapeHtml = escapeHtml;
serverInstance.renderStoriesList = renderStoriesList;
serverInstance.formatDate = formatDate;
module.exports = serverInstance;
