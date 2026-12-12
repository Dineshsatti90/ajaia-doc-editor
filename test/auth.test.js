'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, client } = require('./helpers');

test('auth and sessions', async (t) => {
  const srv = await startServer();
  t.after(srv.stop);

  await t.test('rejects unauthenticated API access with 401', async () => {
    const c = client(srv.base);
    assert.equal((await c.get('/api/auth/me')).status, 401);
    assert.equal((await c.get('/api/documents')).status, 401);
    assert.equal((await c.post('/api/documents', { title: 'x' })).status, 401);
  });

  await t.test('rejects wrong password and unknown user', async () => {
    const c = client(srv.base);
    assert.equal((await c.login('satya@demo.local', 'wrong')).status, 401);
    assert.equal((await c.login('nobody@demo.local')).status, 401);
    assert.equal((await c.post('/api/auth/login', {})).status, 400);
  });

  await t.test('login sets an HttpOnly session cookie and /me returns the user', async () => {
    const c = client(srv.base);
    const res = await c.login('satya@demo.local');
    assert.equal(res.status, 200);
    assert.equal(res.body.user.name, 'Satya Satti');
    const cookie = res.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Lax/);
    const me = await c.get('/api/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.body.user.email, 'satya@demo.local');
  });

  await t.test('email lookup is case-insensitive', async () => {
    const c = client(srv.base);
    assert.equal((await c.login('ALEX@demo.local')).status, 200);
  });

  await t.test('logout invalidates the session', async () => {
    const c = client(srv.base);
    await c.login('priya@demo.local');
    const before = await c.get('/api/auth/me');
    assert.equal(before.status, 200);
    assert.equal((await c.post('/api/auth/logout')).status, 200);
    assert.equal((await c.get('/api/auth/me')).status, 401);
  });

  await t.test('demo accounts endpoint lists the three seeded users', async () => {
    const res = await client(srv.base).get('/api/demo-accounts');
    assert.deepEqual(res.body.accounts.map((a) => a.email), ['satya@demo.local', 'alex@demo.local', 'priya@demo.local']);
  });

  await t.test('cross-origin POST is rejected', async () => {
    const res = await fetch(srv.base + '/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      body: JSON.stringify({ email: 'satya@demo.local', password: 'demo1234' }),
    });
    assert.equal(res.status, 403);
  });
});
