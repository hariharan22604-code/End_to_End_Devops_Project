'use strict';

const express = require('express');

const app = express();
app.disable('x-powered-by');

app.get('/', (_req, res) => {
  res.status(200).json({
    application: 'nodejs-demo',
    message: 'Hello from the Amazon EKS CI/CD demo!',
    version: process.env.APP_VERSION || 'local',
    environment: process.env.NODE_ENV || 'development'
  });
});

app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'healthy' });
});

app.get('/ready', (_req, res) => {
  res.status(200).json({ status: 'ready' });
});

app.get('/version', (_req, res) => {
  res.status(200).json({
    application: 'nodejs-demo',
    version: process.env.APP_VERSION || 'local'
  });
});

module.exports = app;
