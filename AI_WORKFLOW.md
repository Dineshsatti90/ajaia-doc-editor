# AI workflow

## 1. Tools used

- Grok Bot, an AI agent with its own Linux sandbox. I gave it the assignment brief and my constraints (single `npm install && npm start`, SQLite, tests for every requirement, no native build issues). It wrote the first version of the server, frontend, tests, and docs, ran `npm install`, `npm test`, and a curl script against a live server, and fixed what failed.
- I reviewed the code and the docs, made the scope decisions listed in ARCHITECTURE.md, and did the browser walkthrough myself.

## 2. Where AI sped things up

- Boilerplate that is easy to get slightly wrong: Express routing, multer limits and error mapping, the SQLite schema with cascades, scrypt hashing, cookie flags.
- The test suite. Writing 54 HTTP-level tests by hand (every role against every route, upload edge cases like exactly 2 MB vs 2 MB + 1 byte, restart persistence) would have taken most of the time box. The agent wrote them in one pass and ran them.
- Seed data and the curl smoke test (`scripts/e2e-curl.sh`), which checks 32 requests end to end, including login, upload, share, switching user, and the 403 cases.
- First drafts of README and ARCHITECTURE, which I then cut down.

## 3. AI output I changed or rejected

- Database driver. The obvious choice is `better-sqlite3`, but it compiles a native addon and that is a common reason `npm install` fails on a reviewer's machine or in Alpine Docker. We used Node's built-in `node:sqlite` instead and set `engines.node >= 22.13`.
- Contenteditable output. Chrome wraps new lines in `<div>` and can emit `<b>`/`<i>`. The sanitizer now maps `div` to `p`, `b` to `strong`, `i` to `em`, and the editor sets `defaultParagraphSeparator` to `p`, so saved HTML stays consistent and the tests can compare it exactly.
- Versions on every autosave. That would fill the 10-slot history with near-identical copies within a minute of typing. Snapshots are only taken on explicit Save, import, and restore, and identical snapshots are skipped.
- A test bug the agent introduced: the version-history suite restarted the server mid-test, but its cleanup hook still pointed at the old server's stop function, so the suite failed after all its subtests passed. Found from the failing run and fixed by making the hook look up the current stop function.
- The first attempt to stop the curl test server signalled the npm wrapper rather than the Node process, and the server kept running (the health check still answered 200). Fixed by sending SIGTERM to the Node process directly and confirming the port was closed.
- Unshared access returns 403 rather than 404, because the brief asks for 403 and the message is clearer in the UI.
- Removed filler and marketing phrasing from the generated docs.

## 4. How I verified correctness, UX, and reliability

- `npm test`: 54 tests, all passing. Each suite runs the real app on a random port with a fresh SQLite file. Persistence is tested by stopping the server and starting a new one on the same file.
- `scripts/e2e-curl.sh` against `npm start`: 32 of 32 checks passed (login, create, rename and save, .md and .txt upload, .png rejected with 415, 2 MB + 1 byte rejected with 413, share as editor and viewer, editor cannot delete or share, viewer cannot edit, revoke returns 403, export, logout).
- Sanitization: tests send `<script>`, `onerror`, `onclick`, inline `style`, and `javascript:` links through create, update, and upload, and check the stored HTML.
- Clean install: deleted `node_modules` and reran `npm install` and `npm test` to make sure nothing depends on a native build.
- Manual browser pass (my own check before recording): log in with each demo account, format text with every toolbar button, reload to confirm autosave, upload one file of each type and one bad file, share and revoke, confirm the viewer sees a read-only editor, restore a version, export both formats.

Known gaps: there are no automated browser tests, and concurrent edits are last-write-wins (see ARCHITECTURE.md).
