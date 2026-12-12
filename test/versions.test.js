'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, loggedIn } = require('./helpers');

test('version history', async (t) => {
  const srv = await startServer();
  t.after(() => srv.stop());
  const satya = await loggedIn(srv.base, 'satya@demo.local');
  const doc = (await satya.post('/api/documents', { title: 'Spec', content: '<p>v0</p>' })).body.document;
  const url = '/api/documents/' + doc.id;
  const versions = async () => (await satya.get(url + '/versions')).body.versions;

  await t.test('creation stores the first snapshot', async () => {
    const v = await versions();
    assert.equal(v.length, 1);
    assert.equal(v[0].reason, 'created');
  });

  await t.test('autosave (snapshot=false) does not add a snapshot', async () => {
    await satya.put(url, { content: '<p>typing...</p>' });
    assert.equal((await versions()).length, 1);
  });

  await t.test('explicit save adds a snapshot; identical saves are deduplicated', async () => {
    const res = await satya.put(url, { content: '<p>v1</p>', snapshot: true });
    assert.equal(res.body.snapshotCreated, true);
    const again = await satya.put(url, { content: '<p>v1</p>', snapshot: true });
    assert.equal(again.body.snapshotCreated, false);
    const v = await versions();
    assert.equal(v.length, 2);
    assert.equal(v[0].preview, 'v1');
    assert.equal(v[0].createdBy, 'Satya Satti');
  });

  await t.test('keeps only the 10 most recent snapshots', async () => {
    for (let i = 2; i <= 14; i++) await satya.put(url, { content: '<p>v' + i + '</p>', snapshot: true });
    const v = await versions();
    assert.equal(v.length, 10);
    assert.equal(v[0].preview, 'v14');
    assert.equal(v[9].preview, 'v5');
  });

  await t.test('restore brings back old content and keeps the replaced state', async () => {
    const v = await versions();
    const target = v.find((x) => x.preview === 'v7');
    await satya.put(url, { content: '<p>unsaved work</p>' });
    const res = await satya.post(url + '/versions/' + target.id + '/restore');
    assert.equal(res.status, 200);
    assert.equal(res.body.document.content, '<p>v7</p>');
    const after = await versions();
    assert.equal(after.length, 10);
    assert.equal(after[0].reason, 'restored');
    assert.equal(after[1].reason, 'before-restore');
    assert.equal(after[1].preview, 'unsaved work');
  });

  await t.test('restoring a version from another document is a 404', async () => {
    const other = (await satya.post('/api/documents', { title: 'Other', content: '<p>o</p>' })).body.document;
    const otherVersion = (await satya.get('/api/documents/' + other.id + '/versions')).body.versions[0];
    assert.equal((await satya.post(url + '/versions/' + otherVersion.id + '/restore')).status, 404);
  });

  await t.test('snapshots survive a restart', async () => {
    await srv.stop();
    const again = await startServer(srv.dbPath);
    srv.stop = again.stop;
    const c = await loggedIn(again.base, 'satya@demo.local');
    const v = (await c.get(url + '/versions')).body.versions;
    assert.equal(v.length, 10);
    assert.equal(v[0].reason, 'restored');
  });
});
