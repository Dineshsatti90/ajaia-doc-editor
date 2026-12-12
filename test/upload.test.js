'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Document, Packer, Paragraph, TextRun, HeadingLevel } = require('docx');
const { startServer, loggedIn } = require('./helpers');

test('file upload', async (t) => {
  const srv = await startServer();
  t.after(srv.stop);
  const c = await loggedIn(srv.base, 'satya@demo.local');

  await t.test('.txt becomes paragraphs and is HTML-escaped', async () => {
    const res = await c.upload('plain_notes.txt', 'First line\nsecond line\n\nNew paragraph <script>x<\/script>');
    assert.equal(res.status, 201);
    assert.equal(res.body.document.title, 'plain notes');
    assert.equal(res.body.document.content, '<p>First line<br />second line</p><p>New paragraph &lt;script&gt;x&lt;/script&gt;</p>');
  });

  await t.test('.md becomes rich HTML and raw HTML is sanitized', async () => {
    const md = '# Plan\n\nSome **bold** and *italic* text.\n\n- one\n- two\n\n1. first\n2. second\n\n<script>alert(1)<\/script>';
    const res = await c.upload('plan.md', md);
    assert.equal(res.status, 201);
    const html = res.body.document.content;
    assert.match(html, /<h1>Plan<\/h1>/);
    assert.match(html, /<strong>bold<\/strong>/);
    assert.match(html, /<em>italic<\/em>/);
    assert.match(html, /<ul>\s*<li>one<\/li>/);
    assert.match(html, /<ol>\s*<li>first<\/li>/);
    assert.doesNotMatch(html, /script/);
  });

  await t.test('.docx is converted with mammoth', async () => {
    const doc = new Document({
      sections: [{
        children: [
          new Paragraph({ text: 'Quarterly Report', heading: HeadingLevel.HEADING_1 }),
          new Paragraph({ children: [new TextRun({ text: 'Revenue grew', bold: true }), new TextRun(' last quarter.')] }),
        ],
      }],
    });
    const buf = await Packer.toBuffer(doc);
    const res = await c.upload('report.docx', buf);
    assert.equal(res.status, 201);
    assert.equal(res.body.document.title, 'report');
    assert.match(res.body.document.content, /<h1>Quarterly Report<\/h1>/);
    assert.match(res.body.document.content, /<strong>Revenue grew<\/strong>/);
  });

  await t.test('uploaded document shows in owned list and has an import snapshot', async () => {
    const list = await c.get('/api/documents');
    assert.ok(list.body.owned.some((d) => d.title === 'report'));
    const id = list.body.owned.find((d) => d.title === 'report').id;
    const versions = await c.get('/api/documents/' + id + '/versions');
    assert.equal(versions.body.versions[0].reason, 'imported');
  });

  await t.test('rejects unsupported file types with 415', async () => {
    const res = await c.upload('photo.png', 'not really');
    assert.equal(res.status, 415);
    assert.match(res.body.error, /Supported types: \.txt, \.md, \.docx/);
    assert.equal((await c.upload('noext', 'abc')).status, 415);
  });

  await t.test('rejects files over 2 MB with 413', async () => {
    const res = await c.upload('big.txt', 'a'.repeat(2 * 1024 * 1024 + 1));
    assert.equal(res.status, 413);
    assert.match(res.body.error, /2 MB/);
  });

  await t.test('accepts a file of exactly 2 MB', async () => {
    assert.equal((await c.upload('edge.txt', 'a'.repeat(2 * 1024 * 1024))).status, 201);
  });

  await t.test('rejects empty files, fake .docx and missing file', async () => {
    assert.equal((await c.upload('empty.txt', '')).status, 400);
    const fake = await c.upload('fake.docx', 'this is plain text renamed');
    assert.equal(fake.status, 400);
    assert.match(fake.body.error, /not a valid \.docx/);
    assert.equal((await c.req('POST', '/api/documents/upload', new FormData())).status, 400);
  });

  await t.test('requires authentication', async () => {
    const fd = new FormData();
    fd.append('file', new Blob(['x']), 'a.txt');
    const res = await fetch(srv.base + '/api/documents/upload', { method: 'POST', body: fd });
    assert.equal(res.status, 401);
  });
});
