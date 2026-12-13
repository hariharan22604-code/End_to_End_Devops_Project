'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('./app');
const { startServer, shutdown } = require('./server');

async function withServer(fn) {
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve, reject) =>
      server.close(error => (error ? reject(error) : resolve()))
    );
  }
}

test('health endpoint returns healthy', async () => {
  await withServer(async baseUrl => {
    const response = await fetch(`${baseUrl}/health`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-powered-by'), null);
    assert.deepEqual(await response.json(), { status: 'healthy' });
  });
});

test('root endpoint identifies the application with default metadata', async () => {
  const prevVersion = process.env.APP_VERSION;
  const prevEnv = process.env.NODE_ENV;
  delete process.env.APP_VERSION;
  delete process.env.NODE_ENV;

  try {
    await withServer(async baseUrl => {
      const response = await fetch(`${baseUrl}/`);
      const body = await response.json();
      assert.equal(response.status, 200);
      assert.equal(body.application, 'nodejs-demo');
      assert.equal(body.version, 'local');
      assert.equal(body.environment, 'development');
    });
  } finally {
    if (prevVersion !== undefined) process.env.APP_VERSION = prevVersion;
    if (prevEnv !== undefined) process.env.NODE_ENV = prevEnv;
  }
});

test('root and version endpoints reflect configured environment metadata', async () => {
  const prevVersion = process.env.APP_VERSION;
  const prevEnv = process.env.NODE_ENV;
  process.env.APP_VERSION = '1.2.3-test';
  process.env.NODE_ENV = 'production';

  try {
    await withServer(async baseUrl => {
      const rootResp = await fetch(`${baseUrl}/`);
      const rootBody = await rootResp.json();
      assert.equal(rootResp.status, 200);
      assert.equal(rootBody.version, '1.2.3-test');
      assert.equal(rootBody.environment, 'production');

      const verResp = await fetch(`${baseUrl}/version`);
      const verBody = await verResp.json();
      assert.equal(verResp.status, 200);
      assert.equal(verBody.application, 'nodejs-demo');
      assert.equal(verBody.version, '1.2.3-test');
    });
  } finally {
    if (prevVersion !== undefined) process.env.APP_VERSION = prevVersion;
    else delete process.env.APP_VERSION;
    if (prevEnv !== undefined) process.env.NODE_ENV = prevEnv;
    else delete process.env.NODE_ENV;
  }
});

test('ready endpoint returns ready', async () => {
  await withServer(async baseUrl => {
    const response = await fetch(`${baseUrl}/ready`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ready' });
  });
});

test('version endpoint returns fallback version when APP_VERSION is unset', async () => {
  const prevVersion = process.env.APP_VERSION;
  delete process.env.APP_VERSION;

  try {
    await withServer(async baseUrl => {
      const response = await fetch(`${baseUrl}/version`);
      const body = await response.json();
      assert.equal(response.status, 200);
      assert.equal(body.application, 'nodejs-demo');
      assert.equal(body.version, 'local');
    });
  } finally {
    if (prevVersion !== undefined) process.env.APP_VERSION = prevVersion;
  }
});

test('unknown route returns 404', async () => {
  await withServer(async baseUrl => {
    const response = await fetch(`${baseUrl}/unknown-route`);
    assert.equal(response.status, 404);
  });
});

test('startServer starts listening and shutdown exits with code 0 on close', async () => {
  const server = startServer({ port: 0, host: '127.0.0.1' });
  await new Promise(resolve => server.once('listening', resolve));
  const { port } = server.address();

  const response = await fetch(`http://127.0.0.1:${port}/health`);
  assert.equal(response.status, 200);

  let exitCode;
  await new Promise(resolve => {
    shutdown('SIGTERM', server, code => {
      exitCode = code;
      resolve();
    });
  });
  assert.equal(exitCode, 0);
});

test('shutdown invokes exit code 1 if server close exceeds timeout', async () => {
  const stalledServer = { close: () => {} };
  let exitCode;
  await new Promise(resolve => {
    shutdown(
      'SIGINT',
      stalledServer,
      code => {
        exitCode = code;
        resolve();
      },
      20
    );
  });
  assert.equal(exitCode, 1);
});
