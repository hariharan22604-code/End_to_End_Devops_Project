'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const rootDir = path.resolve(__dirname, '..');
const coverageDir = path.join(rootDir, 'coverage');
const lcovPath = path.join(coverageDir, 'lcov.info');

fs.mkdirSync(coverageDir, { recursive: true });

const args = [
  '--test',
  '--experimental-test-coverage',
  '--test-coverage-include=app/*.js',
  '--test-coverage-exclude=app/*.test.js',
  '--test-reporter=spec',
  '--test-reporter=lcov',
  '--test-reporter-destination=stdout',
  '--test-reporter-destination=coverage/lcov.info',
  'app/app.test.js'
];

const result = spawnSync(process.execPath, args, {
  cwd: rootDir,
  stdio: 'inherit'
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}

if (fs.existsSync(lcovPath)) {
  // Normalize Windows backslashes in SF: records so Linux SonarScanner containers resolve repo-relative paths.
  const lcov = fs.readFileSync(lcovPath, 'utf8');
  const normalized = lcov.replace(/^SF:(.*)$/gm, (_match, filePath) => {
    const posixPath = filePath.replace(/\\/g, '/');
    return `SF:${posixPath}`;
  });
  fs.writeFileSync(lcovPath, normalized, 'utf8');
}

process.exit(result.status === null ? 1 : result.status);
