'use strict';
const path = require('node:path');
const express = require('express');
const multer = require('multer');
const TurndownService = require('turndown');

const { openDb, transaction, now } = require('./db');
const auth = require('./auth');
const { sanitizeDocumentHtml, sanitizeTitle, htmlToPlainText } = require('./sanitize');
const { convertUpload, HttpError, MAX_UPLOAD_BYTES } = require('./upload');
const { seedIfEmpty, DEMO_USERS, DEMO_PASSWORD } = require('./seed');

const MAX_VERSIONS = 10;
const ROLE_RANK = { viewer: 1, editor: 2, owner: 3 };

function createApp({ dbPath = ':memory:', seed = true, demoMode = process.env.DEMO_MODE !== 'off' } = {}) {
  const db = openDb(dbPath);
  if (seed) seedIfEmpty(db);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Basic hardening without extra dependencies.
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"
    );
    next();
  });

  app.use(express.json({ limit: '5mb' }));
  app.use(auth.loadUser(db));

  // Reject cross-origin state-changing requests (defence in depth on top of SameSite=Lax).
  app.use('/api', (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD') return next();
    const origin = req.headers.origin;
    if (origin) {
      let host;
      try { host = new URL(origin).host; } catch { host = null; }
      if (host !== req.headers.host) return res.status(403).json({ error: 'Cross-origin request rejected.' });
    }
    next();
  });

  // ---------- queries ----------
  const q = {
    userByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    docWithOwner: db.prepare(
      'SELECT d.*, u.name AS owner_name, u.email AS owner_email FROM documents d JOIN users u ON u.id = d.owner_id WHERE d.id = ?'
    ),
    shareRole: db.prepare('SELECT role FROM document_shares WHERE document_id = ? AND user_id = ?'),
    owned: db.prepare(
      'SELECT d.id, d.title, d.updated_at, (SELECT COUNT(*) FROM document_shares s WHERE s.document_id = d.id) AS share_count ' +
        'FROM documents d WHERE d.owner_id = ? ORDER BY d.updated_at DESC'
    ),
    shared: db.prepare(
      'SELECT d.id, d.title, d.updated_at, s.role, u.name AS owner_name, u.email AS owner_email ' +
        'FROM document_shares s JOIN documents d ON d.id = s.document_id JOIN users u ON u.id = d.owner_id ' +
        'WHERE s.user_id = ? ORDER BY d.updated_at DESC'
    ),
    insertDoc: db.prepare('INSERT INTO documents (owner_id, title, content_html, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'),
    updateDoc: db.prepare('UPDATE documents SET title = ?, content_html = ?, updated_at = ? WHERE id = ?'),
    deleteDoc: db.prepare('DELETE FROM documents WHERE id = ?'),
    shares: db.prepare(
      'SELECT s.user_id, s.role, u.name, u.email FROM document_shares s JOIN users u ON u.id = s.user_id WHERE s.document_id = ? ORDER BY u.name'
    ),
    upsertShare: db.prepare(
      'INSERT INTO document_shares (document_id, user_id, role, created_at) VALUES (?, ?, ?, ?) ' +
        'ON CONFLICT(document_id, user_id) DO UPDATE SET role = excluded.role'
    ),
    deleteShare: db.prepare('DELETE FROM document_shares WHERE document_id = ? AND user_id = ?'),
    latestVersion: db.prepare('SELECT title, content_html FROM document_versions WHERE document_id = ? ORDER BY id DESC LIMIT 1'),
    insertVersion: db.prepare(
      'INSERT INTO document_versions (document_id, title, content_html, created_by, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ),
    pruneVersions: db.prepare(
      'DELETE FROM document_versions WHERE document_id = ? AND id NOT IN ' +
        '(SELECT id FROM document_versions WHERE document_id = ? ORDER BY id DESC LIMIT ' + MAX_VERSIONS + ')'
    ),
    versions: db.prepare(
      'SELECT v.id, v.title, v.content_html, v.reason, v.created_at, u.name AS created_by_name FROM document_versions v ' +
        'LEFT JOIN users u ON u.id = v.created_by WHERE v.document_id = ? ORDER BY v.id DESC'
    ),
    version: db.prepare('SELECT * FROM document_versions WHERE id = ? AND document_id = ?'),
    otherUsers: db.prepare('SELECT id, name, email FROM users WHERE id != ? ORDER BY name'),
  };

  function snapshot(docId, title, html, userId, reason) {
    const latest = q.latestVersion.get(docId);
    if (latest && latest.title === title && latest.content_html === html) return false;
    q.insertVersion.run(docId, title, html, userId, reason, now());
    q.pruneVersions.run(docId, docId);
    return true;
  }

  function serializeDoc(doc, role) {
    return {
      id: doc.id,
      title: doc.title,
      content: doc.content_html,
      owner: { id: doc.owner_id, name: doc.owner_name, email: doc.owner_email },
      role,
      permissions: {
        canEdit: role === 'owner' || role === 'editor',
        canDelete: role === 'owner',
        canShare: role === 'owner',
      },
      createdAt: doc.created_at,
      updatedAt: doc.updated_at,
    };
  }

  // Loads req.doc / req.role and enforces a minimum role. 404 if missing, 403 if not allowed.
  function requireDocRole(minRole, deniedMessage) {
    return (req, res, next) => {
      const id = Number(req.params.id);
      const doc = Number.isInteger(id) ? q.docWithOwner.get(id) : null;
      if (!doc) return res.status(404).json({ error: 'Document not found.' });
      let role = null;
      if (doc.owner_id === req.user.id) role = 'owner';
      else {
        const share = q.shareRole.get(doc.id, req.user.id);
        if (share) role = share.role;
      }
      if (!role) return res.status(403).json({ error: 'You do not have access to this document.' });
      if (ROLE_RANK[role] < ROLE_RANK[minRole]) {
        return res.status(403).json({ error: deniedMessage || 'Your role does not allow this action.' });
      }
      req.doc = doc;
      req.role = role;
      next();
    };
  }

  const api = express.Router();

  // ---------- public ----------
  api.get('/health', (req, res) => res.json({ ok: true }));

  api.get('/demo-accounts', (req, res) => {
    if (!demoMode) return res.json({ accounts: [] });
    res.json({ password: DEMO_PASSWORD, accounts: DEMO_USERS });
  });

  api.post('/auth/login', (req, res) => {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }
    const user = q.userByEmail.get(email.trim());
    if (!user || !auth.verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    const token = auth.createSession(db, user.id);
    res.setHeader('Set-Cookie', auth.sessionCookie(token, req));
    res.json({ user: { id: user.id, email: user.email, name: user.name } });
  });

  api.post('/auth/logout', (req, res) => {
    if (req.sessionToken) db.prepare('DELETE FROM sessions WHERE token = ?').run(req.sessionToken);
    res.setHeader('Set-Cookie', auth.sessionCookie('', req));
    res.json({ ok: true });
  });

  // ---------- authenticated ----------
  api.use(auth.requireAuth);

  api.get('/auth/me', (req, res) => res.json({ user: req.user }));

  api.get('/users', (req, res) => res.json({ users: q.otherUsers.all(req.user.id) }));

  api.get('/documents', (req, res) => {
    res.json({
      owned: q.owned.all(req.user.id).map((d) => ({
        id: d.id, title: d.title, updatedAt: d.updated_at, role: 'owner', shareCount: d.share_count,
      })),
      shared: q.shared.all(req.user.id).map((d) => ({
        id: d.id, title: d.title, updatedAt: d.updated_at, role: d.role, owner: { name: d.owner_name, email: d.owner_email },
      })),
    });
  });

  function createDocument(userId, rawTitle, rawHtml, reason) {
    const title = sanitizeTitle(rawTitle) || 'Untitled document';
    const html = sanitizeDocumentHtml(rawHtml || '');
    const ts = now();
    const id = transaction(db, () => {
      const newId = Number(q.insertDoc.run(userId, title, html, ts, ts).lastInsertRowid);
      q.insertVersion.run(newId, title, html, userId, reason, ts);
      return newId;
    });
    return q.docWithOwner.get(id);
  }

  api.post('/documents', (req, res) => {
    const { title, content } = req.body || {};
    const doc = createDocument(req.user.id, title, content, 'created');
    res.status(201).json({ document: serializeDoc(doc, 'owner') });
  });

  const uploadMiddleware = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }).single('file');
  api.post(
    '/documents/upload',
    (req, res, next) =>
      uploadMiddleware(req, res, (err) => {
        if (!err) return next();
        if (err.code === 'LIMIT_FILE_SIZE') return next(new HttpError(413, 'File is too large. The limit is 2 MB.'));
        if (err instanceof multer.MulterError) return next(new HttpError(400, 'Upload failed: ' + err.message + '. Send one file in the "file" field.'));
        next(err);
      }),
    async (req, res, next) => {
      try {
        const { title, html } = await convertUpload(req.file);
        const doc = createDocument(req.user.id, title, html, 'imported');
        res.status(201).json({ document: serializeDoc(doc, 'owner') });
      } catch (err) {
        next(err);
      }
    }
  );

  api.get('/documents/:id', requireDocRole('viewer'), (req, res) => {
    res.json({ document: serializeDoc(req.doc, req.role) });
  });

  api.put('/documents/:id', requireDocRole('editor', 'Viewers cannot edit this document.'), (req, res) => {
    const body = req.body || {};
    const title = body.title === undefined ? req.doc.title : sanitizeTitle(body.title);
    if (!title) return res.status(400).json({ error: 'Title cannot be empty.' });
    const html = body.content === undefined ? req.doc.content_html : sanitizeDocumentHtml(body.content);
    let snapshotCreated = false;
    transaction(db, () => {
      q.updateDoc.run(title, html, now(), req.doc.id);
      if (body.snapshot === true) snapshotCreated = snapshot(req.doc.id, title, html, req.user.id, 'save');
    });
    res.json({ document: serializeDoc(q.docWithOwner.get(req.doc.id), req.role), snapshotCreated });
  });

  api.delete('/documents/:id', requireDocRole('owner', 'Only the owner can delete this document.'), (req, res) => {
    q.deleteDoc.run(req.doc.id);
    res.json({ ok: true });
  });

  // ---------- sharing (owner only) ----------
  const shareList = (docId) => q.shares.all(docId).map((s) => ({ userId: s.user_id, name: s.name, email: s.email, role: s.role }));

  api.get('/documents/:id/shares', requireDocRole('owner', 'Only the owner can manage sharing.'), (req, res) => {
    res.json({ shares: shareList(req.doc.id) });
  });

  api.post('/documents/:id/shares', requireDocRole('owner', 'Only the owner can manage sharing.'), (req, res) => {
    const { email, role } = req.body || {};
    if (role !== 'editor' && role !== 'viewer') return res.status(400).json({ error: 'Role must be "editor" or "viewer".' });
    if (typeof email !== 'string' || !email.trim()) return res.status(400).json({ error: 'Email is required.' });
    const target = q.userByEmail.get(email.trim());
    if (!target) return res.status(404).json({ error: 'No account found for ' + email.trim() + '.' });
    if (target.id === req.doc.owner_id) return res.status(400).json({ error: 'The owner already has full access.' });
    q.upsertShare.run(req.doc.id, target.id, role, now());
    res.status(201).json({ shares: shareList(req.doc.id) });
  });

  api.delete('/documents/:id/shares/:userId', requireDocRole('owner', 'Only the owner can manage sharing.'), (req, res) => {
    const result = q.deleteShare.run(req.doc.id, Number(req.params.userId));
    if (!result.changes) return res.status(404).json({ error: 'That user does not have access.' });
    res.json({ shares: shareList(req.doc.id) });
  });

  // ---------- versions ----------
  api.get('/documents/:id/versions', requireDocRole('viewer'), (req, res) => {
    res.json({
      versions: q.versions.all(req.doc.id).map((v) => ({
        id: v.id,
        title: v.title,
        reason: v.reason,
        createdAt: v.created_at,
        createdBy: v.created_by_name,
        preview: htmlToPlainText(v.content_html).slice(0, 140),
      })),
    });
  });

  api.post(
    '/documents/:id/versions/:versionId/restore',
    requireDocRole('editor', 'Viewers cannot restore versions.'),
    (req, res) => {
      const version = q.version.get(Number(req.params.versionId), req.doc.id);
      if (!version) return res.status(404).json({ error: 'Version not found.' });
      transaction(db, () => {
        snapshot(req.doc.id, req.doc.title, req.doc.content_html, req.user.id, 'before-restore');
        q.updateDoc.run(version.title, version.content_html, now(), req.doc.id);
        snapshot(req.doc.id, version.title, version.content_html, req.user.id, 'restored');
      });
      res.json({ document: serializeDoc(q.docWithOwner.get(req.doc.id), req.role) });
    }
  );

  // ---------- export ----------
  const turndown = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced', emDelimiter: '*' });
  turndown.addRule('underline', { filter: ['u'], replacement: (content) => '<u>' + content + '</u>' });

  api.get('/documents/:id/export', requireDocRole('viewer'), (req, res) => {
    const format = req.query.format === 'html' ? 'html' : req.query.format === 'md' ? 'md' : null;
    if (!format) return res.status(400).json({ error: 'format must be "md" or "html".' });
    const slug = req.doc.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'document';
    res.setHeader('Content-Disposition', 'attachment; filename="' + slug + '.' + format + '"');
    if (format === 'md') {
      res.type('text/markdown; charset=utf-8').send('# ' + req.doc.title + '\n\n' + turndown.turndown(req.doc.content_html || '') + '\n');
    } else {
      const safeTitle = req.doc.title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      res.type('text/html; charset=utf-8').send(
        '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>' + safeTitle + '</title></head><body>\n' +
          req.doc.content_html + '\n</body></html>\n'
      );
    }
  });

  app.use('/api', api);
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

  app.use(express.static(path.join(__dirname, '..', 'public'), { index: 'index.html' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request body is too large.' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed JSON body.' });
    const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? 'Internal server error.' : err.message });
  });

  return { app, db, close: () => db.close() };
}

module.exports = { createApp };
