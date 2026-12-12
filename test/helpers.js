'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/app');

function tempDbPath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ajaia-test-'));
  return path.join(dir, 'test.db');
}

async function startServer(dbPath = tempDbPath()) {
  const { app, close } = createApp({ dbPath });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = 'http://127.0.0.1:' + server.address().port;
  return {
    base,
    dbPath,
    stop: async () => {
      await new Promise((resolve) => server.close(resolve));
      close();
    },
  };
}

// Minimal cookie-aware HTTP client.
function client(base) {
  let cookie = '';
  async function req(method, urlPath, body) {
    const headers = {};
    if (cookie) headers.cookie = cookie;
    let payload;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) {
      headers['content-type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await fetch(base + urlPath, { method, headers, body: payload });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      const m = setCookie.match(/sid=([^;]*)/);
      cookie = m && m[1] ? 'sid=' + m[1] : '';
    }
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { json = null; }
    return { status: res.status, body: json, text, headers: res.headers };
  }
  return {
    req,
    get: (p) => req('GET', p),
    post: (p, b) => req('POST', p, b),
    put: (p, b) => req('PUT', p, b),
    del: (p) => req('DELETE', p),
    login: (email, password = 'demo1234') => req('POST', '/api/auth/login', { email, password }),
    upload: (name, content) => {
      const fd = new FormData();
      fd.append('file', new Blob([content]), name);
      return req('POST', '/api/documents/upload', fd);
    },
  };
}

async function loggedIn(base, email) {
  const c = client(base);
  const res = await c.login(email);
  if (res.status !== 200) throw new Error('login failed for ' + email);
  return c;
}

module.exports = { startServer, client, loggedIn, tempDbPath };
