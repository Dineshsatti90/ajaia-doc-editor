'use strict';
const path = require('node:path');
const mammoth = require('mammoth');
const { marked } = require('marked');

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_EXTENSIONS = ['.txt', '.md', '.docx'];
const SUPPORTED_LABEL = '.txt, .md, .docx';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Blank lines separate paragraphs; single newlines become <br>.
function txtToHtml(text) {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => '<p>' + escapeHtml(block).replace(/\n/g, '<br>') + '</p>')
    .join('');
}

function titleFromFilename(name) {
  const base = path.basename(name, path.extname(name)).replace(/[_]+/g, ' ').trim();
  return (base || 'Untitled upload').slice(0, 200);
}

// Returns { title, html } (html is NOT yet sanitized; the caller sanitizes).
async function convertUpload(file) {
  if (!file) throw new HttpError(400, 'No file received. Attach a .txt, .md, or .docx file (max 2 MB).');
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    throw new HttpError(415, 'Unsupported file type "' + (ext || 'no extension') + '". Supported types: ' + SUPPORTED_LABEL + '.');
  }
  if (file.size > MAX_UPLOAD_BYTES) throw new HttpError(413, 'File is too large. The limit is 2 MB.');
  if (!file.size) throw new HttpError(400, 'The file is empty.');

  let html;
  if (ext === '.docx') {
    const buf = file.buffer;
    if (buf[0] !== 0x50 || buf[1] !== 0x4b) {
      throw new HttpError(400, 'This file is not a valid .docx document.');
    }
    try {
      html = (await mammoth.convertToHtml({ buffer: buf })).value;
    } catch {
      throw new HttpError(400, 'Could not read the .docx file. Make sure it is a Word document and not a renamed file.');
    }
  } else {
    const text = file.buffer.toString('utf8');
    if (text.includes('\u0000')) throw new HttpError(400, 'This file does not look like plain text.');
    html = ext === '.md' ? marked.parse(text, { async: false, gfm: true }) : txtToHtml(text);
  }
  return { title: titleFromFilename(file.originalname), html };
}

module.exports = { convertUpload, txtToHtml, HttpError, MAX_UPLOAD_BYTES, ALLOWED_EXTENSIONS, SUPPORTED_LABEL };
