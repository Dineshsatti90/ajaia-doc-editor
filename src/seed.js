'use strict';
const { hashPassword } = require('./auth');
const { now, transaction } = require('./db');

const DEMO_PASSWORD = 'demo1234';
const DEMO_USERS = [
  { email: 'satya@demo.local', name: 'Satya Satti' },
  { email: 'alex@demo.local', name: 'Alex Rivera' },
  { email: 'priya@demo.local', name: 'Priya Nair' },
];

const DOCS = [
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

function seedIfEmpty(db) {
  const { count } = db.prepare('SELECT COUNT(*) AS count FROM users').get();
  if (count > 0) return false;
  transaction(db, () => {
    const ids = {};
    const insertUser = db.prepare('INSERT INTO users (email, name, password_hash, created_at) VALUES (?, ?, ?, ?)');
    for (const u of DEMO_USERS) {
      ids[u.email] = Number(insertUser.run(u.email, u.name, hashPassword(DEMO_PASSWORD), now()).lastInsertRowid);
    }
    const insertDoc = db.prepare('INSERT INTO documents (owner_id, title, content_html, created_at, updated_at) VALUES (?, ?, ?, ?, ?)');
    const insertShare = db.prepare('INSERT INTO document_shares (document_id, user_id, role, created_at) VALUES (?, ?, ?, ?)');
    const insertVersion = db.prepare(
      "INSERT INTO document_versions (document_id, title, content_html, created_by, reason, created_at) VALUES (?, ?, ?, ?, 'created', ?)"
    );
    for (const d of DOCS) {
      const ts = now();
      const docId = Number(insertDoc.run(ids[d.owner], d.title, d.html, ts, ts).lastInsertRowid);
      insertVersion.run(docId, d.title, d.html, ids[d.owner], ts);
      for (const [email, role] of d.shares) insertShare.run(docId, ids[email], role, ts);
    }
  });
  return true;
}

module.exports = { seedIfEmpty, DEMO_USERS, DEMO_PASSWORD };
