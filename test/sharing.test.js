'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, loggedIn } = require('./helpers');

test('sharing and permissions', async (t) => {
  const srv = await startServer();
  t.after(srv.stop);
  const satya = await loggedIn(srv.base, 'satya@demo.local');
  const alex = await loggedIn(srv.base, 'alex@demo.local');
  const priya = await loggedIn(srv.base, 'priya@demo.local');

  const doc = (await satya.post('/api/documents', { title: 'Launch plan', content: '<p>v1</p>' })).body.document;
  const url = '/api/documents/' + doc.id;

  await t.test('unshared user gets 403 on every document route', async () => {
    assert.equal((await alex.get(url)).status, 403);
    assert.equal((await alex.put(url, { content: '<p>x</p>' })).status, 403);
    assert.equal((await alex.del(url)).status, 403);
    assert.equal((await alex.get(url + '/versions')).status, 403);
    assert.equal((await alex.get(url + '/export?format=md')).status, 403);
    assert.equal((await alex.get(url + '/shares')).status, 403);
  });

  await t.test('owner shares as editor and viewer', async () => {
    let res = await satya.post(url + '/shares', { email: 'alex@demo.local', role: 'editor' });
    assert.equal(res.status, 201);
    res = await satya.post(url + '/shares', { email: 'priya@demo.local', role: 'viewer' });
    assert.deepEqual(res.body.shares.map((s) => [s.email, s.role]), [['alex@demo.local', 'editor'], ['priya@demo.local', 'viewer']]);
  });

  await t.test('shared docs appear under "shared" with owner and role', async () => {
    const list = await alex.get('/api/documents');
    const entry = list.body.shared.find((d) => d.id === doc.id);
    assert.equal(entry.role, 'editor');
    assert.equal(entry.owner.name, 'Satya Satti');
    assert.ok(!list.body.owned.some((d) => d.id === doc.id));
  });

  await t.test('editor can read and save but cannot delete or manage sharing', async () => {
    const got = await alex.get(url);
    assert.deepEqual(got.body.document.permissions, { canEdit: true, canDelete: false, canShare: false });
    assert.equal((await alex.put(url, { content: '<p>edited by alex</p>', snapshot: true })).status, 200);
    assert.equal((await alex.del(url)).status, 403);
    assert.equal((await alex.post(url + '/shares', { email: 'priya@demo.local', role: 'editor' })).status, 403);
    assert.equal((await alex.del(url + '/shares/3')).status, 403);
  });

  await t.test('viewer can read and export but not edit, restore, delete or share', async () => {
    const got = await priya.get(url);
    assert.equal(got.status, 200);
    assert.equal(got.body.document.content, '<p>edited by alex</p>');
    assert.deepEqual(got.body.document.permissions, { canEdit: false, canDelete: false, canShare: false });
    const put = await priya.put(url, { content: '<p>hack</p>' });
    assert.equal(put.status, 403);
    assert.match(put.body.error, /Viewers cannot edit/);
    const versions = (await priya.get(url + '/versions')).body.versions;
    assert.equal((await priya.post(url + '/versions/' + versions[0].id + '/restore')).status, 403);
    assert.equal((await priya.del(url)).status, 403);
    assert.equal((await priya.post(url + '/shares', { email: 'alex@demo.local', role: 'viewer' })).status, 403);
    assert.equal((await priya.get(url + '/export?format=md')).status, 200);
  });

  await t.test('owner can change a role', async () => {
    await satya.post(url + '/shares', { email: 'priya@demo.local', role: 'editor' });
    assert.equal((await priya.put(url, { content: '<p>priya now edits</p>' })).status, 200);
  });

  await t.test('share validation', async () => {
    assert.equal((await satya.post(url + '/shares', { email: 'alex@demo.local', role: 'admin' })).status, 400);
    assert.equal((await satya.post(url + '/shares', { email: 'ghost@demo.local', role: 'viewer' })).status, 404);
    assert.equal((await satya.post(url + '/shares', { email: 'satya@demo.local', role: 'viewer' })).status, 400);
  });

  await t.test('revoking access returns the user to 403', async () => {
    const shares = (await satya.get(url + '/shares')).body.shares;
    const alexShare = shares.find((s) => s.email === 'alex@demo.local');
    assert.equal((await satya.del(url + '/shares/' + alexShare.userId)).status, 200);
    assert.equal((await alex.get(url)).status, 403);
    assert.ok(!(await alex.get('/api/documents')).body.shared.some((d) => d.id === doc.id));
  });

  await t.test('seeded data: Alex shares a document with Satya as viewer', async () => {
    const shared = (await satya.get('/api/documents')).body.shared;
    const notes = shared.find((d) => d.owner.email === 'alex@demo.local');
    assert.equal(notes.role, 'viewer');
    assert.equal((await satya.put('/api/documents/' + notes.id, { content: '<p>x</p>' })).status, 403);
  });

  await t.test('export returns markdown and html', async () => {
    const md = await satya.get(url + '/export?format=md');
    assert.match(md.headers.get('content-disposition'), /launch-plan\.md/);
    assert.match(md.text, /^# Launch plan/);
    const html = await satya.get(url + '/export?format=html');
    assert.match(html.text, /<title>Launch plan<\/title>/);
    assert.equal((await satya.get(url + '/export?format=pdf')).status, 400);
  });
});
