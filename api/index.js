// Vercel serverless adapter: reuses the exact same zero-dependency server
// that runs locally (node server.js). See vercel.json — every request is
// rewritten here, and server.js serves the static site from public/ plus
// the /api/* endpoints. On Vercel the filesystem is read-only except /tmp,
// so story data defaults to /tmp (ephemeral; set DATA_FILE to change).
//
// NOTE: Vercel's Node runtime requires the default export to be a function
// or an http.Server instance ("Invalid export found in module ... The
// default export must be a function or server"), so we export the server
// instance itself rather than a wrapper object.
process.env.DATA_FILE = process.env.DATA_FILE || '/tmp/first-mission-stories.json';

const { createServer } = require('../server.js');

module.exports = createServer();
