// Vercel serverless adapter: reuses the exact same zero-dependency server
// that runs locally (node server.js). See vercel.json — every request is
// rewritten here, and server.js serves the static site from public/ plus
// the /api/* endpoints. On Vercel the filesystem is read-only except /tmp,
// so story data defaults to /tmp (ephemeral; set DATA_FILE to change).
process.env.DATA_FILE = process.env.DATA_FILE || '/tmp/first-mission-stories.json';

const { createServer } = require('../server.js');

const server = createServer();

module.exports = (req, res) => {
  server.emit('request', req, res);
};
