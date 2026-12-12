# Ajaia Docs

A small collaborative document editor in the spirit of Google Docs. You can write rich text, import files, share documents with other users as editor or viewer, and roll back to earlier saved versions. It runs as one Node.js process with a SQLite file for storage.

Live URL: https://dineshsatti90.github.io/ajaia-doc-editor/ (GitHub Pages, runs in the browser)
Source code: https://github.com/Dineshsatti90/ajaia-doc-editor

## Features

- Documents: create, rename, edit, reopen, delete (owner only). Autosave runs about 1.2 s after you stop typing; the Save button (or Ctrl/Cmd+S) saves and keeps a version snapshot.
- Formatting: bold, italic, underline, Normal / Heading 1 / Heading 2 / Heading 3, bulleted and numbered lists.
- File upload: turns a `.txt`, `.md`, or `.docx` file into a new document you own.
- Sharing: the owner grants `editor` or `viewer` access to another user, changes the role, or revokes it. The sidebar has separate "Owned by me" and "Shared with me" sections, with a badge for your role and the owner's name on shared items.
- Permissions are checked on the server. Viewers get a read-only editor; editors can edit and save but cannot delete or manage sharing; anyone without access gets HTTP 403.
- Version history: the last 10 snapshots per document, restorable by the owner or an editor.
- Export to Markdown or HTML.
- HTML is sanitized on every write with an allow-list, so formatting survives and scripts, event handlers, and inline styles do not.

## File upload limits

| | |
|---|---|
| Supported types | `.txt`, `.md`, `.docx` |
| Maximum size | 2 MB |

- `.txt`: blank lines start a new paragraph, single line breaks are kept.
- `.md`: converted with `marked` (headings, emphasis, lists, links, code).
- `.docx`: converted with `mammoth`. Headings, bold, italic, and lists carry over; images, tables, and comments are dropped.

The browser checks type and size before uploading, and the server checks again. Errors: 415 for an unsupported type, 413 for more than 2 MB, 400 for an empty file or a file renamed to `.docx` that is not one.

## Demo accounts

All three use password `demo1234`. The login page has one-click buttons, and the header has a switcher to change user without logging out.

| Email | Name | Seeded documents |
|---|---|---|
| `satya@demo.local` | Satya Satti | Owns "Q1 Product Roadmap" (shared with Alex as editor, Priya as viewer) and a private "Onboarding Checklist". Sees Alex's interview notes as a viewer. |
| `alex@demo.local` | Alex Rivera | Owns "Customer Interview Notes - Week 49" (shared with Satya as viewer). Editor on the roadmap. |
| `priya@demo.local` | Priya Nair | Viewer on the roadmap. |

Seeding runs only when the users table is empty, so your edits are kept across restarts.

## Run locally

Requires Node.js 22.13 or newer (it uses the built-in `node:sqlite` module, so there is no native build step).

~~~bash
npm install
npm start          # http://localhost:3000
~~~

Environment variables:

- `PORT`: HTTP port (default `3000`).
- `DB_PATH`: SQLite file path (default `./data/app.db`). Delete the file to reset to the seed data.
- `DEMO_MODE=off`: hides the demo login buttons and switcher.

## Tests

~~~bash
npm test
~~~

54 tests with the built-in `node:test` runner. Each suite starts the real Express app on a random port with its own temporary database. Covered: auth and sessions, document CRUD, persistence across a restart, sanitization, `.txt`/`.md`/`.docx` upload and rejected files, owner/editor/viewer/no-access permissions, sharing and revoking, version snapshots and restore, export.

There is also a curl smoke test against a running server:

~~~bash
npm start &
BASE=http://localhost:3000 ./scripts/e2e-curl.sh
~~~

## Deploy

GitHub Pages: the `docs/` folder is a static build of the same frontend. `docs/demo-api.js` answers the `/api/*` calls in the browser and stores data in localStorage, so it needs no server. Enable Pages from `main` and `/docs`. Data stays in each visitor's browser; to reset it, run `ajaiaDemoReset()` in the browser console.

Render: push the repo to GitHub, then in Render choose New > Blueprint and select the repo. `render.yaml` sets the build command, start command, Node version, and health check (`/api/health`). On the free plan the disk is ephemeral, so the database resets to the seed data on each deploy or restart. To keep data, attach a disk and set `DB_PATH` to a path on it (see the comment in `render.yaml`).

Docker (also works for Railway and Fly.io):

~~~bash
docker build -t ajaia-docs .
docker run -p 3000:3000 -v ajaia-data:/app/data ajaia-docs
~~~

The server reads `PORT` from the environment, which is what Railway, Fly, and Render inject.

## Project layout

~~~
src/server.js      entry point: reads PORT and DB_PATH, graceful shutdown
src/app.js         Express app: routes, permission checks, versions, export
src/db.js          SQLite schema and helpers (node:sqlite)
src/auth.js        scrypt password hashing, session cookies
src/sanitize.js    HTML allow-list
src/upload.js      .txt/.md/.docx conversion and validation
src/seed.js        demo users and documents
public/            frontend (plain HTML, CSS, JS)
test/              node:test suites
scripts/e2e-curl.sh  curl smoke test
~~~

See ARCHITECTURE.md for design notes and AI_WORKFLOW.md for how AI tools were used.
