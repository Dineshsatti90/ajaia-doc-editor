# Walkthrough script (about 3.5 minutes)

Before recording: run `npm start` (or use the live URL), log out, and have a small .md file and a .png ready on the desktop.

## 0:00 - 0:20 Intro

"Hi, I'm Dinesh. This is my take on the Ajaia assignment: a lightweight document editor with rich text, file import, sharing, and version history. It's Node and Express with SQLite, and a plain JavaScript frontend. It starts with npm install and npm start."

## 0:20 - 1:30 Main user flow

- Click the Satya demo button.
  "There are three seeded accounts. I'm Satya. On the left, my own documents are under Owned by me, and Alex's interview notes are under Shared with me, with a Viewer badge and his name."
- Click New document, type a title, add a Heading 1, a bold word, an italic word, underline, a bulleted list and a numbered list.
  "Formatting covers bold, italic, underline, three heading levels, and both list types. It autosaves about a second after I stop typing."
- Refresh the page.
  "After a refresh the document and its formatting are still there, because it's stored in SQLite."
- Click Upload file, point at the note in the dialog, upload the .png, then the .md.
  "Uploads accept .txt, .md, and .docx up to 2 MB. A PNG is rejected with a clear message. The Markdown file becomes a new document with real headings and lists."

## 1:30 - 2:15 Sharing and permissions

- Open Q1 Product Roadmap, click Share.
  "As the owner I can share with editor or viewer access, change the role, or remove someone."
- Switch to Priya with the header switcher, open the roadmap.
  "Priya is a viewer. The editor is read-only and the toolbar is off. The server enforces this too: if she sends a save request directly, she gets a 403."
- Switch to Alex, open the roadmap, edit a line.
  "Alex is an editor, so he can edit and save, but there's no Delete or Share button for him."

## 2:15 - 2:45 Versions and export

- Switch back to Satya, click Save, then History, restore an older version.
  "Clicking Save keeps a snapshot. History shows the last ten, and restore also saves the current state first, so a restore can be undone."
- Export as Markdown.
  "Documents can be exported to Markdown or HTML."

## 2:45 - 3:10 What I left out and key decisions

"I didn't build real-time co-editing. Doing that properly needs a CRDT like Yjs and WebSockets, and a rushed version loses edits. Saves are last-write-wins, and version history is the safety net. If I had a few more hours, I'd first add a conflict check so a stale save gets a 409 instead of overwriting.
I used Node's built-in SQLite module so there's no native build during install, and the editor uses the browser's contenteditable, which covers the required formatting without a build step. All HTML is sanitized on the server with an allow-list."

## 3:10 - 3:30 How AI helped

"I built this with an AI agent. It wrote most of the first draft and the tests, and ran them. I made the scope calls and changed several things: the database driver, how autosave interacts with version history, and how the editor's HTML is normalized. There are 54 automated tests and a curl script that checks the main flows end to end. The details are in AI_WORKFLOW.md. Thanks for watching."
