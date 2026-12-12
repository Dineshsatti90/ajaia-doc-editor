# Walkthrough

I have a throat cold, so the video for this project has captions instead of narration. This page covers the same ground in writing.

Live demo: https://dineshsatti90.github.io/ajaia-doc-editor/
Code: https://github.com/Dineshsatti90/ajaia-doc-editor

## What the project is

A small document editor where people can write, upload files, share documents and go back to earlier versions. The full server is Node, Express and SQLite. The GitHub Pages copy runs the same screens in the browser and saves to the browser's local storage, so a reviewer can try it without installing anything.

## Trying it

The login page has one-click buttons for three demo accounts: Satya, Alex and Priya. The password for all three is demo1234 if you type it in by hand. Because everything is stored in your own browser, you can switch between the three accounts from the dropdown in the top bar and see how sharing works.

To run the real server locally, run npm install and then npm start.

## What the video shows

1. Login and sidebar. I sign in as Satya. The sidebar has "Owned by me" and "Shared with me". Alex shared his interview notes with me as a Viewer, and the badge says so.
2. Writing and formatting. I create a document called Sprint Planning Notes, make a Heading 1, then type a sentence with bold, italic and underlined words using the toolbar. I add a bulleted list and a numbered list. The document saves on its own a moment after I stop typing. I reload the page and open it again to show that everything is still there.
3. File upload. Uploads accept .txt, .md and .docx files up to 2 MB. I try a PNG first and get an error message. Then I upload release-notes.md, which opens as a new document with its heading, bold text and bullets kept.
4. Sharing and roles. As the owner of Q1 Product Roadmap I open the Share dialog and show that Alex is an Editor and Priya is a Viewer. As Priya the document is read-only and the toolbar is disabled. The server also answers 403 if a viewer sends a change, a delete or a share request. As Alex I add a line, "Added rollout checkpoint for Friday.", and it saves. Alex has no Share or Delete button.
5. History and export. Back as Satya, Save stores a snapshot. History keeps the last 10. I restore the oldest one and the earlier text comes back. Export gives the document as Markdown or HTML.
6. The repo. I scroll through the GitHub page and talk through a few decisions.

## Decisions and trade-offs

- SQLite: I used the SQLite module that ships with Node. A separate package would need a native build step, and that is a common reason for npm install to fail on someone else's machine.
- HTML safety: documents are stored as HTML, so the server cleans it against an allow-list of tags before saving and before sending it back.
- No live co-editing: doing it properly needs something like a CRDT library and WebSockets, and a rushed version loses text. Saves are last write wins, and version history is there to recover from a bad overwrite.
- Next step: optimistic locking. Each save would carry the version it started from, and a stale save would get a 409 conflict instead of replacing newer work.

## Tests and AI use

There are 54 automated tests for the backend. I used an AI agent to write the first drafts of the code and the tests. I decided the scope and the architecture, checked the edge cases, and ran the whole thing end to end myself.
