# Submission: Ajaia AI-Native Full Stack Developer Assignment

Candidate: Satya Dineswara Reddy Satti (Dinesh)

- Live URL: https://dineshsatti90.github.io/ajaia-doc-editor/ (GitHub Pages, runs in the browser)
- Source code: https://github.com/Dineshsatti90/ajaia-doc-editor
- Walkthrough video: <VIDEO_URL>

## Demo accounts

Password for all: `demo1234`

- `satya@demo.local` (Satya Satti), main demo user
- `alex@demo.local` (Alex Rivera)
- `priya@demo.local` (Priya Nair)

## Run locally

~~~bash
npm install
npm start      # http://localhost:3000
npm test       # 54 tests
~~~

Needs Node.js 22.13+. No database server or native build.

## Files included

~~~
README.md               overview, features, upload limits, accounts, run/test/deploy
ARCHITECTURE.md         stack, data model, permissions, security, scope cuts, next steps
AI_WORKFLOW.md          AI tools, where they helped, what I changed, how I verified
SUBMISSION.md           this file
WALKTHROUGH_SCRIPT.md   script for the screen recording
VIDEO_URL.txt           link to the walkthrough video
package.json            dependencies and npm scripts (start, dev, test)
package-lock.json       locked dependency versions
Dockerfile              production image (node:24-alpine)
.dockerignore
.gitignore
render.yaml             Render Blueprint
src/server.js           entry point (PORT, DB_PATH, graceful shutdown)
src/app.js              Express app, routes, permission middleware, versions, export
src/db.js               SQLite schema (node:sqlite)
src/auth.js             password hashing, sessions, cookies
src/sanitize.js         HTML allow-list sanitizer
src/upload.js           .txt/.md/.docx conversion and validation
src/seed.js             demo users and documents
public/index.html       app shell, dialogs
public/app.js           frontend logic (editor, autosave, sharing, uploads, history)
public/styles.css       styles
test/helpers.js         test server and cookie-aware client
test/auth.test.js       login, sessions, logout, cross-origin rejection
test/documents.test.js  CRUD, restart persistence
test/sanitize.test.js   sanitizer unit tests and API-level checks
test/upload.test.js     .txt/.md/.docx import, 415/413/400 rejections
test/sharing.test.js    owner/editor/viewer/unshared permissions, revoke, export
test/versions.test.js   snapshots, 10-version cap, restore, persistence
scripts/e2e-curl.sh     curl smoke test against a running server
~~~

## Requirement checklist

- Create, rename, edit, autosave and explicit save, reopen, delete (owner only): done
- Bold, italic, underline, H1-H3, Normal, bulleted and numbered lists: done
- HTML sanitization on save and load: done
- Upload .txt/.md/.docx up to 2 MB, validated on client and server, limits shown in the UI and README: done
- Owner shares as editor or viewer, revokes; Owned vs Shared with me in the sidebar with badges: done
- Permissions enforced on the server (403) and reflected in the UI: done
- Three seeded accounts with one-click login and a user switcher: done
- Seeded documents shared in both directions: done
- SQLite persistence for documents, formatting, shares, and versions: done
- Stretch: Markdown/HTML export and version history (last 10, restore): done
- Tests: 54 passing; curl smoke test: 32 of 32 passing

## Partial work and next steps

- Concurrent edits are last-write-wins. Next: a 409 conflict check using `updatedAt`.
- No automated browser tests; the UI was checked by hand. Next: Playwright tests for the toolbar, viewer mode, and upload.
- The editor uses `document.execCommand`, which is deprecated. Next: move to TipTap/ProseMirror, which is also the path to real-time editing.
- On Render's free plan the SQLite file resets on each deploy. A persistent disk fixes this (see README).
