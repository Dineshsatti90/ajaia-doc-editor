'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, loggedIn } = require('./helpers');

test('document CRUD and persistence', async (t) => {
  let srv = await startServer();
  t.after(() => srv.stop());
  const satya = await loggedIn(srv.base, 'satya@demo.local');
  let docId;

  await t.test('lists seeded owned and shared documents', async () => {
    const res = await satya.get('/api/documents');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.owned.map((d) => d.title).sort(), ['Onboarding Checklist (private)', 'Q1 Product Roadmap']);
    assert.equal(res.body.shared.length, 1);
    assert.equal(res.body.shared[0].owner.name, 'Alex Rivera');
    assert.equal(res.body.shared[0].role, 'viewer');
  });

  await t.test('creates a document', async () => {
    const res = await satya.post('/api/documents', { title: 'Meeting notes', content: '<h2>Agenda</h2><ul><li>One</li></ul>' });
    assert.equal(res.status, 201);
    assert.equal(res.body.document.title, 'Meeting notes');
    assert.equal(res.body.document.role, 'owner');
    assert.deepEqual(res.body.document.permissions, { canEdit: true, canDelete: true, canShare: true });
    docId = res.body.document.id;
  });

  await t.test('defaults an empty title', async () => {
    const res = await satya.post('/api/documents', { title: '   ' });
    assert.equal(res.body.document.title, 'Untitled document');
  });

  await t.test('renames and edits with formatting preserved', async () => {
    const content = '<h1>Title</h1><p><strong>bold</strong> <em>italic</em> <u>under</u></p><ol><li>a</li></ol>';
    const res = await satya.put('/api/documents/' + docId, { title: 'Renamed notes', content });
    assert.equal(res.status, 200);
    assert.equal(res.body.document.title, 'Renamed notes');
    assert.equal(res.body.document.content, content);
  });

  await t.test('rejects an empty title on update', async () => {
    assert.equal((await satya.put('/api/documents/' + docId, { title: '' })).status, 400);
  });

  await t.test('returns 404 for a missing document', async () => {
    assert.equal((await satya.get('/api/documents/999999')).status, 404);
  });

  await t.test('content survives a server restart', async () => {
    const dbPath = srv.dbPath;
    await srv.stop();
    srv = await startServer(dbPath);
    const again = await loggedIn(srv.base, 'satya@demo.local');
    const res = await again.get('/api/documents/' + docId);
    assert.equal(res.status, 200);
    assert.equal(res.body.document.title, 'Renamed notes');
    assert.match(res.body.document.content, /<strong>bold<\/strong>/);
    // seed must not run twice
    const list = await again.get('/api/documents');
    assert.equal(list.body.owned.filter((d) => d.title === 'Q1 Product Roadmap').length, 1);
  });

  await t.test('owner deletes a document', async () => {
    const c = await loggedIn(srv.base, 'satya@demo.local');
    assert.equal((await c.del('/api/documents/' + docId)).status, 200);
    assert.equal((await c.get('/api/documents/' + docId)).status, 404);
  });
});
