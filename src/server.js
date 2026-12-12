'use strict';
const path = require('node:path');
const { createApp } = require('./app');

const PORT = Number(process.env.PORT) || 3000;
const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'app.db');

const { app, close } = createApp({ dbPath: DB_PATH });
const server = app.listen(PORT, () => {
  console.log('Ajaia Docs running at http://localhost:' + PORT + ' (database: ' + DB_PATH + ')');
});

function shutdown(signal) {
  console.log(signal + ' received, shutting down');
  server.close(() => {
    close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
