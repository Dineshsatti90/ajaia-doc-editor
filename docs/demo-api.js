/* Browser-only stand-in for the Node/Express/SQLite API.
   Loaded before app.js on the GitHub Pages build. It catches requests to /api/*
   and answers them from localStorage, following the same routes, status codes,
   error messages and permission rules as src/app.js. */
(function () {
  'use strict';

  var KEY = 'ajaia_docs_demo_v1';
  var SESSION_KEY = 'ajaia_docs_demo_session';
  var MAX_VERSIONS = 10;
  var MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
  var ROLE_RANK = { viewer: 1, editor: 2, owner: 3 };
  var DEMO_PASSWORD = 'demo1234';
  var DEMO_USERS = [
    { email: 'satya@demo.local', name: 'Satya Satti' },
    { email: 'alex@demo.local', name: 'Alex Rivera' },
    { email: 'priya@demo.local', name: 'Priya Nair' },
  ];

  // Same sample documents as src/seed.js
  var SEED_DOCS = [
    {
      owner: 'satya@demo.local',
      title: 'Q1 Product Roadmap',
      shares: [['alex@demo.local', 'editor'], ['priya@demo.local', 'viewer']],
      html:
        '<h1>Q1 Product Roadmap</h1>' +
        '<p>Owner: Satya. <strong>Status:</strong> draft for review on Friday.</p>' +
        '<h2>Goals</h2>' +
        '<ol><li>Ship document sharing with editor and viewer roles.</li><li>Cut median page load under 1.5 s.</li><li>Import .docx files without losing headings.</li></ol>' +
        '<h2>Open questions</h2>' +
        '<ul><li>Do we need real-time cursors in Q1, or is autosave enough?</li><li>Who owns the export format spec?</li></ul>' +
        '<p><em>Alex: please edit the goals section directly.</em></p>',
    },
    {
      owner: 'alex@demo.local',
      title: 'Customer Interview Notes - Week 49',
      shares: [['satya@demo.local', 'viewer']],
      html:
        '<h1>Customer Interview Notes</h1>' +
        '<p>Five interviews with operations leads at mid-size logistics companies.</p>' +
        '<h2>What we heard</h2>' +
        '<ul><li><strong>Version history</strong> came up in 4 of 5 calls.</li><li>People paste from Word constantly and expect headings to survive.</li><li>Viewers should not be able to edit by accident.</li></ul>' +
        '<h3>Quote</h3>' +
        '<p><u>"I just want to know who changed the numbers and when."</u></p>',
    },
    {
      owner: 'satya@demo.local',
      title: 'Onboarding Checklist (private)',
      shares: [],
      html:
        '<h2>First week</h2>' +
        '<ul><li>Get repo access</li><li>Run the app locally with npm install and npm start</li><li>Read ARCHITECTURE.md</li></ul>' +
        '<p>This document is not shared with anyone.</p>',
    },
  ];

  var now = function () { return new Date().toISOString(); };

  // ---------- storage ----------
  function seed() {
    var s = { users: [], documents: [], shares: [], versions: [], nextUserId: 1, nextDocId: 1, nextVersionId: 1 };
    var ids = {};
    DEMO_USERS.forEach(function (u) {
      ids[u.email] = s.nextUserId;
      s.users.push({ id: s.nextUserId++, email: u.email, name: u.name, password: DEMO_PASSWORD });
    });
    SEED_DOCS.forEach(function (d) {
      var ts = now();
      var doc = { id: s.nextDocId++, owner_id: ids[d.owner], title: d.title, content_html: d.html, created_at: ts, updated_at: ts };
      s.documents.push(doc);
      s.versions.push({ id: s.nextVersionId++, document_id: doc.id, title: d.title, content_html: d.html, created_by: ids[d.owner], reason: 'created', created_at: ts });
      d.shares.forEach(function (sh) {
        s.shares.push({ document_id: doc.id, user_id: ids[sh[0]], role: sh[1], created_at: ts });
      });
    });
    return s;
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && Array.isArray(s.users) && Array.isArray(s.documents)) return s;
      }
    } catch (e) { /* fall through to a fresh seed */ }
    var fresh = seed();
    save(fresh);
    return fresh;
  }

  function save(s) {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* storage full or blocked */ }
  }

  function currentUser(s) {
    var id = null;
    try { id = Number(localStorage.getItem(SESSION_KEY)); } catch (e) { id = null; }
    if (!id) return null;
    var u = s.users.filter(function (x) { return x.id === id; })[0];
    return u ? { id: u.id, email: u.email, name: u.name } : null;
  }

  function setSession(id) {
    try { if (id) localStorage.setItem(SESSION_KEY, String(id)); else localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
  }

  // ---------- sanitizing (mirrors src/sanitize.js) ----------
  var ALLOWED = ['p', 'br', 'strong', 'em', 'u', 's', 'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'a'];
  var RENAME = { b: 'strong', i: 'em', strike: 's', del: 's', h4: 'h3', h5: 'h3', h6: 'h3', div: 'p' };
  var DROP_WITH_CONTENT = ['script', 'style', 'textarea', 'option', 'noscript', 'iframe', 'object', 'embed', 'title', 'head', 'template', 'svg', 'math'];

  function escapeHtml(t) {
    return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function cleanNode(node, out) {
    Array.prototype.forEach.call(node.childNodes, function (child) {
      if (child.nodeType === 3) { out.appendChild(document.createTextNode(child.nodeValue)); return; }
      if (child.nodeType !== 1) return;
      var tag = child.tagName.toLowerCase();
      if (DROP_WITH_CONTENT.indexOf(tag) !== -1) return;
      tag = RENAME[tag] || tag;
      if (ALLOWED.indexOf(tag) === -1) { cleanNode(child, out); return; }
      var e = document.createElement(tag);
      if (tag === 'a') {
        var href = (child.getAttribute('href') || '').trim();
        if (/^(https?:|mailto:)/i.test(href)) e.setAttribute('href', href);
        e.setAttribute('rel', 'noopener noreferrer');
        e.setAttribute('target', '_blank');
      }
      cleanNode(child, e);
      out.appendChild(e);
    });
  }

  function sanitizeDocumentHtml(html) {
    if (typeof html !== 'string') return '';
    var tpl = document.createElement('template');
    tpl.innerHTML = html;
    var out = document.createElement('div');
    cleanNode(tpl.content, out);
    return out.innerHTML.trim();
  }

  function sanitizeTitle(title) {
    if (typeof title !== 'string') return '';
    return title.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
  }

  function htmlToPlainText(html) {
    var tpl = document.createElement('template');
    tpl.innerHTML = String(html || '').replace(/<\/(p|h[1-3]|li|blockquote|pre)>/gi, ' ');
    return (tpl.content.textContent || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  }

  // ---------- uploads ----------
  function txtToHtml(text) {
    return text.replace(/\r\n?/g, '\n').split(/\n\s*\n/).map(function (b) { return b.trim(); }).filter(Boolean)
      .map(function (b) { return '<p>' + escapeHtml(b).replace(/\n/g, '<br>') + '</p>'; }).join('');
  }

  function inlineMd(t) {
    var s = escapeHtml(t);
    var codes = [];
    s = s.replace(/\`([^\`]+)\`/g, function (_, c) { codes.push(c); return '\u0001' + (codes.length - 1) + '\u0001'; });
    s = s.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^)]*&quot;)?\)/g, '<a href="$2">$1</a>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_]+)__/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*\w])\*([^*]+)\*(?!\*)/g, '$1<em>$2</em>').replace(/(^|[^_\w])_([^_]+)_(?!_)/g, '$1<em>$2</em>');
    s = s.replace(/~~([^~]+)~~/g, '<s>$1</s>');
    s = s.replace(/\u0001(\d+)\u0001/g, function (_, i) { return '<code>' + codes[Number(i)] + '</code>'; });
    return s;
  }

  // Small Markdown subset: headings, paragraphs, lists, blockquotes, fenced code, rules, inline styles.
  function mdToHtml(md) {
    var lines = md.replace(/\r\n?/g, '\n').split('\n');
    var out = [], para = [], i = 0;
    function flush() {
      if (para.length) { out.push('<p>' + para.map(inlineMd).join('<br>') + '</p>'); para = []; }
    }
    while (i < lines.length) {
      var line = lines[i], m;
      if (/^\s*\`\`\`/.test(line)) {
        flush();
        var code = [];
        i++;
        while (i < lines.length && !/^\s*\`\`\`/.test(lines[i])) code.push(lines[i++]);
        i++;
        out.push('<pre><code>' + escapeHtml(code.join('\n')) + '\n</code></pre>');
        continue;
      }
      if (/^\s*$/.test(line)) { flush(); i++; continue; }
      if ((m = line.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/))) {
        flush();
        var lvl = Math.min(m[1].length, 3);
        out.push('<h' + lvl + '>' + inlineMd(m[2]) + '</h' + lvl + '>');
        i++; continue;
      }
      if (/^\s{0,3}(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { flush(); i++; continue; }
      if (/^\s*>/.test(line)) {
        flush();
        var quote = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) quote.push(lines[i++].replace(/^\s*>\s?/, ''));
        out.push('<blockquote>' + mdToHtml(quote.join('\n')) + '</blockquote>');
        continue;
      }
      if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
        flush();
        var ordered = /^\s*\d+[.)]\s+/.test(line);
        var items = [];
        while (i < lines.length && (/^\s*([-*+]|\d+[.)])\s+/.test(lines[i]) || (/^\s{2,}\S/.test(lines[i]) && items.length))) {
          if (/^\s*([-*+]|\d+[.)])\s+/.test(lines[i])) items.push(lines[i].replace(/^\s*([-*+]|\d+[.)])\s+/, '').replace(/^\[[ xX]\]\s+/, ''));
          else items[items.length - 1] += ' ' + lines[i].trim();
          i++;
        }
        out.push((ordered ? '<ol>' : '<ul>') + items.map(function (it) { return '<li>' + inlineMd(it) + '</li>'; }).join('') + (ordered ? '</ol>' : '</ul>'));
        continue;
      }
      para.push(line.trim());
      i++;
    }
    flush();
    return out.join('\n');
  }

  function titleFromFilename(name) {
    var base = String(name || '').split(/[\\/]/).pop();
    var dot = base.lastIndexOf('.');
    if (dot > 0) base = base.slice(0, dot);
    base = base.replace(/[_]+/g, ' ').trim();
    return (base || 'Untitled upload').slice(0, 200);
  }

  function httpError(status, message) { var e = new Error(message); e.status = status; return e; }

  async function convertUpload(file) {
    if (!file) throw httpError(400, 'No file received. Attach a .txt, .md, or .docx file (max 2 MB).');
    var name = file.name || '';
    var dot = name.lastIndexOf('.');
    var ext = dot === -1 ? '' : name.slice(dot).toLowerCase();
    if (['.txt', '.md', '.docx'].indexOf(ext) === -1) {
      throw httpError(415, 'Unsupported file type "' + (ext || 'no extension') + '". Supported types: .txt, .md, .docx.');
    }
    if (file.size > MAX_UPLOAD_BYTES) throw httpError(413, 'File is too large. The limit is 2 MB.');
    if (!file.size) throw httpError(400, 'The file is empty.');
    var buf = await file.arrayBuffer();
    var bytes = new Uint8Array(buf);
    var html;
    if (ext === '.docx') {
      if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw httpError(400, 'This file is not a valid .docx document.');
      try {
        html = (await window.mammoth.convertToHtml({ arrayBuffer: buf })).value;
      } catch (e) {
        throw httpError(400, 'Could not read the .docx file. Make sure it is a Word document and not a renamed file.');
      }
    } else {
      var text = new TextDecoder('utf-8').decode(bytes);
      if (text.indexOf('\u0000') !== -1) throw httpError(400, 'This file does not look like plain text.');
      html = ext === '.md' ? mdToHtml(text) : txtToHtml(text);
    }
    return { title: titleFromFilename(name), html: html };
  }

  // ---------- HTML to Markdown (subset of turndown used by the server) ----------
  function htmlToMarkdown(html) {
    var tpl = document.createElement('template');
    tpl.innerHTML = html || '';
    function inline(node) {
      var s = '';
      Array.prototype.forEach.call(node.childNodes, function (c) {
        if (c.nodeType === 3) { s += c.nodeValue.replace(/\s+/g, ' '); return; }
        if (c.nodeType !== 1) return;
        var t = c.tagName.toLowerCase();
        var inner = inline(c);
        if (t === 'strong' || t === 'b') s += inner.trim() ? '**' + inner.trim() + '**' : '';
        else if (t === 'em' || t === 'i') s += inner.trim() ? '*' + inner.trim() + '*' : '';
        else if (t === 'u') s += inner.trim() ? '<u>' + inner + '</u>' : '';
        else if (t === 's') s += inner.trim() ? '~~' + inner.trim() + '~~' : '';
        else if (t === 'code' && c.parentNode.tagName && c.parentNode.tagName.toLowerCase() !== 'pre') s += '\`' + c.textContent + '\`';
        else if (t === 'br') s += '  \n';
        else if (t === 'a') s += '[' + inner + '](' + (c.getAttribute('href') || '') + ')';
        else s += inner;
      });
      return s;
    }
    function list(node, ordered) {
      var lines = [], n = 1;
      Array.prototype.forEach.call(node.children, function (li) {
        if (li.tagName.toLowerCase() !== 'li') return;
        var prefix = ordered ? n++ + '. ' : '- ';
        var text = '', nested = '';
        Array.prototype.forEach.call(li.childNodes, function (c) {
          var t = c.nodeType === 1 ? c.tagName.toLowerCase() : '';
          if (t === 'ul' || t === 'ol') nested += '\n' + list(c, t === 'ol').replace(/^/gm, '    ').replace(/\n$/, '');
          else if (t === 'p') text += (text ? '\n\n' : '') + inline(c).trim();
          else { var w = document.createElement('span'); w.appendChild(c.cloneNode(true)); text += inline(w); }
        });
        lines.push(prefix + text.trim() + nested);
      });
      return lines.join('\n') + '\n';
    }
    function blocks(node) {
      var parts = [], loose = '';
      function flushLoose() { if (loose.trim()) parts.push(loose.trim()); loose = ''; }
      Array.prototype.forEach.call(node.childNodes, function (c) {
        if (c.nodeType === 3) { loose += c.nodeValue.replace(/\s+/g, ' '); return; }
        if (c.nodeType !== 1) return;
        var t = c.tagName.toLowerCase();
        if (['p', 'h1', 'h2', 'h3', 'ul', 'ol', 'blockquote', 'pre', 'div'].indexOf(t) === -1) { var w = document.createElement('span'); w.appendChild(c.cloneNode(true)); loose += inline(w); return; }
        flushLoose();
        if (t === 'p' || t === 'div') { var p = inline(c).trim(); if (p) parts.push(p); }
        else if (/^h[1-3]$/.test(t)) parts.push(new Array(Number(t[1]) + 1).join('#') + ' ' + inline(c).trim());
        else if (t === 'ul' || t === 'ol') parts.push(list(c, t === 'ol').replace(/\n$/, ''));
        else if (t === 'blockquote') parts.push(blocks(c).replace(/^/gm, '> '));
        else if (t === 'pre') parts.push('\`\`\`\n' + c.textContent.replace(/\n$/, '') + '\n\`\`\`');
      });
      flushLoose();
      return parts.join('\n\n');
    }
    return blocks(tpl.content);
  }

  // ---------- routing ----------
  function json(status, data) {
    return new Response(JSON.stringify(data), { status: status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
  }

  function docWithOwner(s, id) {
    var d = s.documents.filter(function (x) { return x.id === id; })[0];
    if (!d) return null;
    var o = s.users.filter(function (u) { return u.id === d.owner_id; })[0] || { name: '', email: '' };
    return Object.assign({}, d, { owner_name: o.name, owner_email: o.email });
  }

  function roleFor(s, doc, userId) {
    if (doc.owner_id === userId) return 'owner';
    var sh = s.shares.filter(function (x) { return x.document_id === doc.id && x.user_id === userId; })[0];
    return sh ? sh.role : null;
  }

  function serializeDoc(doc, role) {
    return {
      id: doc.id, title: doc.title, content: doc.content_html,
      owner: { id: doc.owner_id, name: doc.owner_name, email: doc.owner_email },
      role: role,
      permissions: { canEdit: role === 'owner' || role === 'editor', canDelete: role === 'owner', canShare: role === 'owner' },
      createdAt: doc.created_at, updatedAt: doc.updated_at,
    };
  }

  function findDoc(s, idStr, user, minRole, deniedMessage) {
    var id = Number(idStr);
    var doc = /^\d+$/.test(idStr) ? docWithOwner(s, id) : null;
    if (!doc) return { error: json(404, { error: 'Document not found.' }) };
    var role = roleFor(s, doc, user.id);
    if (!role) return { error: json(403, { error: 'You do not have access to this document.' }) };
    if (ROLE_RANK[role] < ROLE_RANK[minRole]) return { error: json(403, { error: deniedMessage || 'Your role does not allow this action.' }) };
    return { doc: doc, role: role };
  }

  function createDocument(s, userId, rawTitle, rawHtml, reason) {
    var title = sanitizeTitle(rawTitle) || 'Untitled document';
    var html = sanitizeDocumentHtml(rawHtml || '');
    var ts = now();
    var doc = { id: s.nextDocId++, owner_id: userId, title: title, content_html: html, created_at: ts, updated_at: ts };
    s.documents.push(doc);
    s.versions.push({ id: s.nextVersionId++, document_id: doc.id, title: title, content_html: html, created_by: userId, reason: reason, created_at: ts });
    return docWithOwner(s, doc.id);
  }

  function snapshot(s, docId, title, html, userId, reason) {
    var vs = s.versions.filter(function (v) { return v.document_id === docId; }).sort(function (a, b) { return a.id - b.id; });
    var latest = vs[vs.length - 1];
    if (latest && latest.title === title && latest.content_html === html) return false;
    s.versions.push({ id: s.nextVersionId++, document_id: docId, title: title, content_html: html, created_by: userId, reason: reason, created_at: now() });
    vs = s.versions.filter(function (v) { return v.document_id === docId; }).sort(function (a, b) { return b.id - a.id; });
    var drop = vs.slice(MAX_VERSIONS).map(function (v) { return v.id; });
    s.versions = s.versions.filter(function (v) { return drop.indexOf(v.id) === -1; });
    return true;
  }

  function shareList(s, docId) {
    return s.shares.filter(function (x) { return x.document_id === docId; }).map(function (x) {
      var u = s.users.filter(function (y) { return y.id === x.user_id; })[0];
      return { userId: u.id, name: u.name, email: u.email, role: x.role };
    }).sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
  }

  function findUserByEmail(s, email) {
    var e = email.trim().toLowerCase();
    return s.users.filter(function (u) { return u.email.toLowerCase() === e; })[0] || null;
  }

  var byUpdatedDesc = function (a, b) { return a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : b.id - a.id; };

  async function handle(method, url, init) {
    var s = load();
    var path = url.pathname.replace(/^.*?(\/api\/)/, '/').replace(/^\/api\//, '/');
    var body = {};
    if (init && init.body && typeof init.body === 'string') { try { body = JSON.parse(init.body) || {}; } catch (e) { return json(400, { error: 'Malformed JSON body.' }); } }
    var m;

    if (method === 'GET' && path === '/health') return json(200, { ok: true });
    if (method === 'GET' && path === '/demo-accounts') return json(200, { password: DEMO_PASSWORD, accounts: DEMO_USERS });

    if (method === 'POST' && path === '/auth/login') {
      var email = body.email, password = body.password;
      if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) return json(400, { error: 'Email and password are required.' });
      var u = findUserByEmail(s, email);
      if (!u || u.password !== password) return json(401, { error: 'Invalid email or password.' });
      setSession(u.id);
      return json(200, { user: { id: u.id, email: u.email, name: u.name } });
    }
    if (method === 'POST' && path === '/auth/register') {
      var rEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      var rPass = typeof body.password === 'string' ? body.password : '';
      if (!rEmail || !rPass) return json(400, { error: 'Email and password are required.' });
      if (!/^[^\s@]+@[^\s@]+$/.test(rEmail)) return json(400, { error: 'Enter a valid email address.' });
      if (rPass.length < 6) return json(400, { error: 'Password must be at least 6 characters.' });
      if (findUserByEmail(s, rEmail)) return json(409, { error: 'An account with this email already exists.' });
      var nu = { id: s.nextUserId++, email: rEmail, name: sanitizeTitle(body.name) || rEmail.split('@')[0], password: rPass };
      s.users.push(nu);
      save(s);
      setSession(nu.id);
      return json(201, { user: { id: nu.id, email: nu.email, name: nu.name } });
    }
    if (method === 'POST' && path === '/auth/logout') {
      setSession(null);
      return json(200, { ok: true });
    }

    var user = currentUser(s);
    if (!user) return json(401, { error: 'Sign in required.' });

    if (method === 'GET' && path === '/auth/me') return json(200, { user: user });

    if (method === 'GET' && path === '/users') {
      return json(200, { users: s.users.filter(function (x) { return x.id !== user.id; }).map(function (x) { return { id: x.id, name: x.name, email: x.email }; })
        .sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; }) });
    }

    if (method === 'GET' && path === '/documents') {
      return json(200, {
        owned: s.documents.filter(function (d) { return d.owner_id === user.id; }).sort(byUpdatedDesc).map(function (d) {
          return { id: d.id, title: d.title, updatedAt: d.updated_at, role: 'owner', shareCount: s.shares.filter(function (x) { return x.document_id === d.id; }).length };
        }),
        shared: s.shares.filter(function (x) { return x.user_id === user.id; }).map(function (x) {
          var d = docWithOwner(s, x.document_id);
          return d && { id: d.id, title: d.title, updatedAt: d.updated_at, role: x.role, owner: { name: d.owner_name, email: d.owner_email } };
        }).filter(Boolean).sort(function (a, b) { return a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : b.id - a.id; }),
      });
    }

    if (method === 'POST' && path === '/documents') {
      var created = createDocument(s, user.id, body.title, body.content, 'created');
      save(s);
      return json(201, { document: serializeDoc(created, 'owner') });
    }

    if (method === 'POST' && path === '/documents/upload') {
      var file = null;
      if (init && init.body && typeof init.body.get === 'function') { var f = init.body.get('file'); if (f && typeof f === 'object') file = f; }
      try {
        var conv = await convertUpload(file);
        var imported = createDocument(s, user.id, conv.title, conv.html, 'imported');
        save(s);
        return json(201, { document: serializeDoc(imported, 'owner') });
      } catch (err) {
        return json(err.status || 500, { error: err.status ? err.message : 'Internal server error.' });
      }
    }

    if ((m = path.match(/^\/documents\/([^/]+)$/))) {
      if (method === 'GET') {
        var g = findDoc(s, m[1], user, 'viewer');
        if (g.error) return g.error;
        return json(200, { document: serializeDoc(g.doc, g.role) });
      }
      if (method === 'PUT') {
        var p = findDoc(s, m[1], user, 'editor', 'Viewers cannot edit this document.');
        if (p.error) return p.error;
        var title = body.title === undefined ? p.doc.title : sanitizeTitle(body.title);
        if (!title) return json(400, { error: 'Title cannot be empty.' });
        var html = body.content === undefined ? p.doc.content_html : sanitizeDocumentHtml(body.content);
        var d = s.documents.filter(function (x) { return x.id === p.doc.id; })[0];
        d.title = title; d.content_html = html; d.updated_at = now();
        var snap = false;
        if (body.snapshot === true) snap = snapshot(s, d.id, title, html, user.id, 'save');
        save(s);
        return json(200, { document: serializeDoc(docWithOwner(s, d.id), p.role), snapshotCreated: snap });
      }
      if (method === 'DELETE') {
        var del = findDoc(s, m[1], user, 'owner', 'Only the owner can delete this document.');
        if (del.error) return del.error;
        var did = del.doc.id;
        s.documents = s.documents.filter(function (x) { return x.id !== did; });
        s.shares = s.shares.filter(function (x) { return x.document_id !== did; });
        s.versions = s.versions.filter(function (x) { return x.document_id !== did; });
        save(s);
        return json(200, { ok: true });
      }
    }

    if ((m = path.match(/^\/documents\/([^/]+)\/shares(?:\/([^/]+))?$/))) {
      var sh = findDoc(s, m[1], user, 'owner', 'Only the owner can manage sharing.');
      if (sh.error) return sh.error;
      var docId = sh.doc.id;
      if (!m[2] && method === 'GET') return json(200, { shares: shareList(s, docId) });
      if (!m[2] && method === 'POST') {
        if (body.role !== 'editor' && body.role !== 'viewer') return json(400, { error: 'Role must be "editor" or "viewer".' });
        if (typeof body.email !== 'string' || !body.email.trim()) return json(400, { error: 'Email is required.' });
        var target = findUserByEmail(s, body.email);
        if (!target) return json(404, { error: 'No account found for ' + body.email.trim() + '.' });
        if (target.id === sh.doc.owner_id) return json(400, { error: 'The owner already has full access.' });
        var ex = s.shares.filter(function (x) { return x.document_id === docId && x.user_id === target.id; })[0];
        if (ex) ex.role = body.role;
        else s.shares.push({ document_id: docId, user_id: target.id, role: body.role, created_at: now() });
        save(s);
        return json(201, { shares: shareList(s, docId) });
      }
      if (m[2] && method === 'DELETE') {
        var before = s.shares.length;
        s.shares = s.shares.filter(function (x) { return !(x.document_id === docId && x.user_id === Number(m[2])); });
        if (s.shares.length === before) return json(404, { error: 'That user does not have access.' });
        save(s);
        return json(200, { shares: shareList(s, docId) });
      }
    }

    if ((m = path.match(/^\/documents\/([^/]+)\/versions$/)) && method === 'GET') {
      var v = findDoc(s, m[1], user, 'viewer');
      if (v.error) return v.error;
      return json(200, {
        versions: s.versions.filter(function (x) { return x.document_id === v.doc.id; }).sort(function (a, b) { return b.id - a.id; }).map(function (x) {
          var by = s.users.filter(function (y) { return y.id === x.created_by; })[0];
          return { id: x.id, title: x.title, reason: x.reason, createdAt: x.created_at, createdBy: by ? by.name : null, preview: htmlToPlainText(x.content_html).slice(0, 140) };
        }),
      });
    }

    if ((m = path.match(/^\/documents\/([^/]+)\/versions\/([^/]+)\/restore$/)) && method === 'POST') {
      var r = findDoc(s, m[1], user, 'editor', 'Viewers cannot restore versions.');
      if (r.error) return r.error;
      var ver = s.versions.filter(function (x) { return x.id === Number(m[2]) && x.document_id === r.doc.id; })[0];
      if (!ver) return json(404, { error: 'Version not found.' });
      var rd = s.documents.filter(function (x) { return x.id === r.doc.id; })[0];
      snapshot(s, rd.id, rd.title, rd.content_html, user.id, 'before-restore');
      rd.title = ver.title; rd.content_html = ver.content_html; rd.updated_at = now();
      snapshot(s, rd.id, ver.title, ver.content_html, user.id, 'restored');
      save(s);
      return json(200, { document: serializeDoc(docWithOwner(s, rd.id), r.role) });
    }

    if ((m = path.match(/^\/documents\/([^/]+)\/export$/)) && method === 'GET') {
      var e = findDoc(s, m[1], user, 'viewer');
      if (e.error) return e.error;
      var fmt = url.searchParams.get('format');
      fmt = fmt === 'html' ? 'html' : fmt === 'md' ? 'md' : null;
      if (!fmt) return json(400, { error: 'format must be "md" or "html".' });
      var slug = e.doc.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'document';
      var text, type;
      if (fmt === 'md') {
        text = '# ' + e.doc.title + '\n\n' + htmlToMarkdown(e.doc.content_html || '') + '\n';
        type = 'text/markdown; charset=utf-8';
      } else {
        text = '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>' + escapeHtml(e.doc.title).replace(/&#39;/g, "'") + '</title></head><body>\n' + e.doc.content_html + '\n</body></html>\n';
        type = 'text/html; charset=utf-8';
      }
      return new Response(text, { status: 200, headers: { 'Content-Type': type, 'Content-Disposition': 'attachment; filename="' + slug + '.' + fmt + '"' } });
    }

    return json(404, { error: 'Not found.' });
  }

  function apiUrl(input) {
    var raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input && input.url;
    if (!raw) return null;
    var u;
    try { u = new URL(raw, location.href); } catch (e) { return null; }
    if (u.origin !== location.origin) return null;
    // Accept /api/... as well as <site base>/api/... just in case.
    if (u.pathname.indexOf('/api/') === 0 || /\/api\//.test(u.pathname)) return u;
    return null;
  }

  var nativeFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var u = apiUrl(input);
    if (!u) return nativeFetch(input, init);
    var method = ((init && init.method) || (input && input.method) || 'GET').toUpperCase();
    return Promise.resolve().then(function () { return handle(method, u, init || {}); }).catch(function (err) {
      console.error(err);
      return json(500, { error: 'Internal server error.' });
    });
  };

  // Export links are plain <a> clicks, not fetch calls, so serve them as blob downloads.
  document.addEventListener('click', function (ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
    if (!a) return;
    var u = apiUrl(a.getAttribute('href'));
    if (!u || !/\/export$/.test(u.pathname)) return;
    ev.preventDefault();
    handle('GET', u, {}).then(function (res) {
      if (!res.ok) return res.json().then(function (d) { alert(d.error || 'Export failed.'); });
      var cd = res.headers.get('content-disposition') || '';
      var name = (cd.match(/filename="([^"]+)"/) || [])[1] || 'document';
      return res.blob().then(function (blob) {
        var href = URL.createObjectURL(blob);
        var link = document.createElement('a');
        link.href = href;
        link.download = name;
        document.body.appendChild(link);
        HTMLAnchorElement.prototype.click.call(link);
        link.remove();
        setTimeout(function () { URL.revokeObjectURL(href); }, 10000);
      });
    });
  }, true);

  // Small helper for reviewers: wipe local demo data back to the seeded state.
  window.ajaiaDemoReset = function () {
    try { localStorage.removeItem(KEY); localStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
    location.hash = '';
    location.reload();
  };
})();
