'use strict';
const crypto = require('node:crypto');
const { now } = require('./db');

const SESSION_COOKIE = 'sid';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return 'scrypt$' + salt.toString('hex') + '$' + hash.toString('hex');
}

function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = Buffer.from(parts[1], 'hex');
  const expected = Buffer.from(parts[2], 'hex');
  const actual = crypto.scryptSync(String(password), salt, expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key) out[key] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function createSession(db, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  db.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(token, userId, now(), expires);
  return token;
}

function sessionCookie(token, req) {
  const attrs = [SESSION_COOKIE + '=' + token, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  attrs.push(token ? 'Max-Age=' + Math.floor(SESSION_TTL_MS / 1000) : 'Max-Age=0');
  if (req.secure) attrs.push('Secure');
  return attrs.join('; ');
}

// Attaches req.user when a valid, unexpired session cookie is present.
function loadUser(db) {
  const stmt = db.prepare(
    'SELECT u.id, u.email, u.name, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?'
  );
  return (req, res, next) => {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    req.user = null;
    if (token) {
      const row = stmt.get(token);
      if (row && row.expires_at > now()) {
        req.user = { id: row.id, email: row.email, name: row.name };
        req.sessionToken = token;
      }
    }
    next();
  };
}

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Sign in required.' });
  next();
}

module.exports = {
  hashPassword, verifyPassword, parseCookies, createSession, sessionCookie, loadUser, requireAuth, SESSION_COOKIE,
};
