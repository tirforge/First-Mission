// Vercel catch-all serverless adapter for /api/*.
//
// The static site is served by Vercel's CDN from public/ (see
// outputDirectory in vercel.json); this catch-all function receives every
// /api/* request with its ORIGINAL url intact, so server.js routing
// (/api/health, /api/stories, ...) works exactly as it does locally with
// `node server.js`. On Vercel the filesystem is read-only except /tmp, so
// story data defaults to /tmp (ephemeral; set DATA_FILE to change).
//
// The default export is an http.Server instance: Vercel's Node runtime
// requires "function or server" as the default export.
process.env.DATA_FILE = process.env.DATA_FILE || '/tmp/first-mission-stories.json';

const { createServer } = require('../server.js');

module.exports = createServer();
