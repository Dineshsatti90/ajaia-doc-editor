# Submission: Ajaia AI-Native Full Stack Developer Assignment

Candidate: Satya Dineswara Reddy Satti (Dinesh)

## Links

- Live Demo URL: https://dineshsatti90.github.io/ajaia-doc-editor/
- GitHub Repository URL: https://github.com/Dineshsatti90/ajaia-doc-editor
- Walkthrough Video URL: https://dineshsatti90.github.io/ajaia-doc-editor/walkthrough.html
- Direct MP4: https://dineshsatti90.github.io/ajaia-doc-editor/walkthrough.mp4
- Written walkthrough: https://github.com/Dineshsatti90/ajaia-doc-editor/blob/main/WALKTHROUGH.md

I have a throat cold today, so the walkthrough video uses burned-in captions alongside the written guide.

The live demo runs on GitHub Pages. It uses the same screens as the server version and saves data in the browser, so you can switch between the demo accounts and try sharing without installing anything. The full Node, Express and SQLite server is in the repo.

## Test credentials

Password for all accounts: `demo1234`

- `satya@demo.local` (Satya Satti), main demo user
- `alex@demo.local` (Alex Rivera)
- `priya@demo.local` (Priya Nair)

The login page also has one-click buttons for these accounts.

## Run locally

~~~bash
npm install && npm start   # http://localhost:3000
npm test                   # 54 tests
~~~

Needs Node.js 22.13 or newer. There is no database server to install and no native build step.

## Features

- Create, rename, edit and delete documents. Delete is owner only.
- Rich text: bold, italic, underline, headings H1 to H3, normal text, bulleted and numbered lists.
- Autosave about a second after typing stops, plus an explicit Save. Content and formatting stay after a reload.
- HTML is cleaned against an allow-list when it is saved and when it is loaded.
- Upload .txt, .md and .docx files up to 2 MB. Other types and larger files are rejected with a clear message. The file opens as a new document.
- Sharing by email as an editor or viewer. The owner can change a role or remove access.
- The sidebar splits documents into "Owned by me" and "Shared with me", with role badges.
- Permissions are enforced on the server, which returns 403 when a role is not allowed, and the UI hides or disables what the user cannot do. Viewers get a read-only editor.
- Three seeded accounts and sample documents shared in both directions, with a user switcher.
- Version history keeps the last 10 snapshots, and restoring an old version saves the current state first.
- Export any document as Markdown or HTML.
- 54 backend tests passing, and a curl smoke test with 32 of 32 checks passing.

## Architecture and trade-offs

- The server is Express with SQLite through Node's built-in `node:sqlite` module. I picked it over `better-sqlite3` because that package needs a native compile step, which often breaks `npm install` on another machine.
- Documents are stored as sanitized HTML. That keeps save, load, import and export simple.
- Passwords use scrypt with a random salt. Sessions are random tokens in an HttpOnly, SameSite=Lax cookie.
- The editor uses `contenteditable` and `document.execCommand`. This covers the required formatting with no build step. It is deprecated, so moving to TipTap or ProseMirror would be the next change, and that would also be the base for real-time editing.
- I left out real-time co-editing. Doing it properly needs a CRDT library such as Yjs and WebSockets, and a rushed version loses edits. Saves are last write wins, and version history is there to recover from a bad overwrite.
- Next step: optimistic locking. Each save would send the `updatedAt` it started from, and a stale save would get a 409 conflict instead of replacing newer work.
- There are no automated browser tests yet. I checked the UI by hand.
- More detail is in ARCHITECTURE.md.

## AI workflow

I used an AI coding agent (Grok Bot) to write the first draft of the server, frontend, tests and docs, and to run the tests and a curl smoke test. I decided the scope and architecture, reviewed the output and changed several things:

- Switched the database to the built-in SQLite module so install does not need a native build.
- Made the sanitizer map Chrome's `div`, `b` and `i` output to `p`, `strong` and `em` so saved HTML stays consistent.
- Limited snapshots to explicit Save, import and restore, so autosave does not fill the 10-version history.
- Fixed a test cleanup bug and a process issue in the curl test script, both found from failing runs.
- Cut filler wording from the generated docs.

I verified the result with `npm test`, the curl smoke test, a clean reinstall, and a manual browser pass with all three demo accounts. AI_WORKFLOW.md has the full notes.
