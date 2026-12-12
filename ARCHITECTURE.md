# Architecture

## Stack

| Layer | Choice | Why |
|---|---|---|
| Server | Node.js + Express 4 | Small, well known, easy to deploy anywhere that runs Node. |
| Storage | SQLite through the built-in `node:sqlite` | One file, no server to run, transactions and foreign keys. The built-in module avoids the native compile step that `better-sqlite3` needs, so `npm install` works the same on a laptop, in Alpine Docker, and on Render. |
| Editor | `contenteditable` + `document.execCommand` | The required formatting (bold, italic, underline, H1-H3, two list types) is exactly what the browser already supports. No bundler, no build step. |
| Sanitizing | `sanitize-html` with an allow-list | Runs on every write, so the database never holds unsafe HTML. |
| Import | `marked` for Markdown, `mammoth` for .docx | Both produce plain semantic HTML that fits the allow-list. |
| Export | `turndown` for HTML to Markdown | |
| Tests | `node:test` + global `fetch` | No test framework dependency; tests hit the real HTTP stack. |

Runtime dependencies: express, multer, sanitize-html, marked, mammoth, turndown. Dev only: docx (to build a .docx fixture in tests).

## Data model

~~~
users              id, email (unique, case-insensitive), name, password_hash (scrypt), created_at
sessions           token (random 256-bit), user_id, created_at, expires_at (7 days)
documents          id, owner_id, title, content_html, created_at, updated_at
document_shares    (document_id, user_id) PK, role in ('editor','viewer'), created_at
document_versions  id, document_id, title, content_html, created_by, reason, created_at
~~~

Ownership is a column on `documents`, not a row in `document_shares`, so a document always has exactly one owner and the owner cannot be "unshared". Deleting a document cascades to its shares and versions.

Content is stored as sanitized HTML. That keeps load and save trivial and lets export and import work on one format. The cost is that diffing and merging are hard, which is fine without real-time collaboration.

## Permission model

Every document route goes through one middleware, `requireDocRole(minRole)`, which:

1. loads the document (404 if it does not exist),
2. works out the caller's role: `owner` if they own it, else the role from `document_shares`, else none,
3. returns 403 if there is no role or the role ranks below `minRole` (viewer < editor < owner).

| Action | Viewer | Editor | Owner |
|---|---|---|---|
| Read, export, list versions | yes | yes | yes |
| Edit, save, restore a version | no | yes | yes |
| Delete, view/change sharing | no | no | yes |

The API also returns a `permissions` object (`canEdit`, `canDelete`, `canShare`) with each document. The UI uses it to hide buttons and make the editor read-only, but the server check is the one that matters. Unshared documents return 403 instead of 404; for this assignment a clear "no access" message seemed more useful than hiding that the document exists.

## Security

- Passwords: scrypt with a random 16-byte salt, compared with `timingSafeEqual`.
- Sessions: random token in an `HttpOnly; SameSite=Lax` cookie (`Secure` when served over HTTPS), stored server-side so logout really ends the session.
- CSRF: SameSite=Lax plus a check that rejects state-changing `/api` requests whose `Origin` header does not match the host.
- XSS: document HTML is sanitized on create, update, import, and restore. Allowed tags: `p br strong em u s h1 h2 h3 ul ol li blockquote pre code a`. No attributes except `href` on links (http, https, mailto only), and links get `rel="noopener noreferrer"`. Titles and user names are plain text and the UI always renders them with `textContent`. A Content-Security-Policy with `script-src 'self'` blocks inline script as a second layer.
- Uploads: kept in memory (never written to disk), 2 MB hard limit in multer, extension allow-list, a ZIP signature check for .docx, and a null-byte check for text files.

## Saving and versions

- Autosave sends `PUT /api/documents/:id` about 1.2 s after the last keystroke. It updates the document but does not create a snapshot.
- Save (button or Ctrl/Cmd+S) sends the same request with `snapshot: true`. A snapshot is skipped if it would be identical to the latest one.
- Snapshots are also taken on create, on import, and right before and after a restore, so a restore can itself be undone.
- Only the 10 newest snapshots per document are kept; older rows are deleted in the same transaction.
- The client chains its save requests so an autosave and a manual save never overlap.

## Deliberate scope cuts

- No real-time co-editing (no CRDT/OT, no WebSockets). Doing it properly means a CRDT library such as Yjs, a WebSocket server, presence, and a different storage format. That is more than the time box allows, and a half-done version would lose edits. Instead, saves are last-write-wins. Two people editing the same document at the same moment can overwrite each other; version history is the safety net.
- `execCommand` instead of a framework editor (TipTap, ProseMirror, Lexical). It is deprecated but still works in all current browsers, and it kept the frontend to one file with no build step. A real product should move to ProseMirror/TipTap, which would also be the base for collaboration.
- SQLite instead of Postgres. One process and one file is enough for a demo and makes setup one command. The data access is plain SQL in one file, so moving to Postgres is mechanical.
- No sign-up, password reset, or email invites. Sharing works only with existing accounts (the three seeded users).
- No images, tables, comments, or suggestion mode. .docx import drops these.
- The UI has not been tuned for mobile.

## Next 2-4 hours

1. Optimistic concurrency: send the `updatedAt` the client last saw and return 409 if the document changed, then show "this document was changed by Alex, reload?" This removes silent overwrites without real-time sync.
2. Browser tests with Playwright for the formatting toolbar, viewer read-only mode, and upload dialog. Today the frontend is checked by hand only.
3. Move the editor to TipTap, keeping the same HTML allow-list on the server.
4. Share by link and an activity line per document ("Alex edited 5 minutes ago").
5. Rate limiting on login and upload.
