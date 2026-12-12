'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sanitizeDocumentHtml, sanitizeTitle } = require('../src/sanitize');
const { startServer, loggedIn } = require('./helpers');

test('sanitizeDocumentHtml', async (t) => {
  await t.test('keeps supported formatting', () => {
    const html = '<h1>a</h1><h2>b</h2><h3>c</h3><p><strong>s</strong><em>e</em><u>u</u></p><ul><li>x</li></ul><ol><li>y</li></ol>';
    assert.equal(sanitizeDocumentHtml(html), html);
  });

  await t.test('strips scripts, event handlers and inline styles', () => {
    const out = sanitizeDocumentHtml('<p onclick="x()" style="color:red">hi</p><script>alert(1)<\/script><img src=x onerror=alert(1)><iframe src="//evil"></iframe>');
    assert.equal(out, '<p>hi</p>');
  });

  await t.test('removes javascript: links and hardens real links', () => {
    assert.equal(sanitizeDocumentHtml('<a href="javascript:alert(1)">x</a>'), '<a rel="noopener noreferrer" target="_blank">x</a>');
    assert.equal(
      sanitizeDocumentHtml('<a href="https://ajaia.ai">ok</a>'),
      '<a href="https://ajaia.ai" rel="noopener noreferrer" target="_blank">ok</a>'
    );
  });

  await t.test('normalises b/i/div from contenteditable', () => {
    assert.equal(sanitizeDocumentHtml('<div><b>x</b><i>y</i></div>'), '<p><strong>x</strong><em>y</em></p>');
  });

  await t.test('handles non-string input', () => {
    assert.equal(sanitizeDocumentHtml(null), '');
    assert.equal(sanitizeDocumentHtml({}), '');
  });

  await t.test('titles are plain text, single line, capped at 200 chars', () => {
    assert.equal(sanitizeTitle('  a\nb\tc  '), 'a b c');
    assert.equal(sanitizeTitle('x'.repeat(300)).length, 200);
  });
});

test('sanitization is applied on save and load through the API', async (t) => {
  const srv = await startServer();
  t.after(srv.stop);
  const c = await loggedIn(srv.base, 'satya@demo.local');
  const created = await c.post('/api/documents', { title: '<b>T</b>', content: '<p>ok</p><script>steal()<\/script>' });
  assert.equal(created.body.document.content, '<p>ok</p>');
  assert.equal(created.body.document.title, '<b>T</b>', 'title stays literal text; UI renders it with textContent');
  const id = created.body.document.id;
  await c.put('/api/documents/' + id, { content: '<h2 onmouseover="x">H</h2><img src=x onerror=alert(1)>' });
  const loaded = await c.get('/api/documents/' + id);
  assert.equal(loaded.body.document.content, '<h2>H</h2>');
});
