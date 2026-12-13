'use strict';

const app = require('./app');

/**
 * Starts the HTTP server on the configured port.
 * @param {object} [options]
 * @param {number} [options.port]
 * @param {string} [options.host]
 * @returns {import('node:http').Server}
 */
function startServer(options = {}) {
  const port = options.port !== undefined ? Number(options.port) : Number(process.env.PORT || 3000);
  const host = options.host || '0.0.0.0';
  return app.listen(port, host, () => {
    console.log(`nodejs-demo listening on port ${port}`);
  });
}

/**
 * Gracefully closes the HTTP server on termination signals with a fallback timeout.
 * @param {string} signal
 * @param {import('node:http').Server} server
 * @param {(code: number) => void} [exitFn]
 * @param {number} [timeoutMs]
 * @returns {NodeJS.Timeout}
 */
function shutdown(signal, server, exitFn = process.exit, timeoutMs = 10000) {
  console.log(`${signal} received; shutting down`);
  const timer = setTimeout(() => exitFn(1), timeoutMs);
  timer.unref();
  server.close(() => {
    clearTimeout(timer);
    exitFn(0);
  });
  return timer;
}

if (require.main === module) {
  const server = startServer();
  process.on('SIGTERM', () => shutdown('SIGTERM', server));
  process.on('SIGINT', () => shutdown('SIGINT', server));
}

module.exports = { startServer, shutdown };
