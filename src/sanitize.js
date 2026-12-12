'use strict';
const sanitizeHtml = require('sanitize-html');

// The editor only produces a small set of block and inline tags. Anything else
// (scripts, styles, event handlers, iframes, inline CSS) is dropped on every write.
const OPTIONS = {
  allowedTags: ['p', 'br', 'strong', 'em', 'u', 's', 'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'a'],
  allowedAttributes: { a: ['href', 'rel', 'target'] },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  nonTextTags: ['script', 'style', 'textarea', 'option', 'noscript', 'iframe', 'object', 'embed', 'title', 'head'],
  transformTags: {
    b: 'strong',
    i: 'em',
    strike: 's',
    del: 's',
    h4: 'h3',
    h5: 'h3',
    h6: 'h3',
    div: 'p',
    a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer', target: '_blank' }),
  },
};

const MAX_TITLE_LENGTH = 200;

function sanitizeDocumentHtml(html) {
  if (typeof html !== 'string') return '';
  return sanitizeHtml(html, OPTIONS).trim();
}

function sanitizeTitle(title) {
  if (typeof title !== 'string') return '';
  return title.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE_LENGTH);
}

function htmlToPlainText(html) {
  return sanitizeHtml(String(html || '').replace(/<\/(p|h[1-3]|li|blockquote|pre)>/gi, ' '), { allowedTags: [], allowedAttributes: {} })
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

module.exports = { sanitizeDocumentHtml, sanitizeTitle, htmlToPlainText, MAX_TITLE_LENGTH };
