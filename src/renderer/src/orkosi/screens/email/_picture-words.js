/**
 * _picture-words.js: a picture written into the text of an e-mail, as Markdown or as HTML source. Only text is made
 * here (nothing is drawn), by the website's own rules (Marketing/shared/media-insert.js).
 */
const httpUrl = (value) => (/^https?:\/\//i.test(String(value || '').trim()) ? String(value).trim() : '');
const altOf = (item) => (String(item?.alt || '').trim() || String(item?.label || '').trim() || 'Image').replace(/\s+/g, ' ');
const ESCAPES = { '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' };
const escape = (s) => String(s).replace(/[&"<>]/g, (c) => ESCAPES[c]);

/** The picture as the body's own language writes it, or '' when it has no public address. */
export function pictureText(item, html) {
  const url = httpUrl(item?.url);
  if (!url) return '';
  // (600: the width of the column a campaign is drawn in)
  if (html) return `<img src="${escape(url)}" alt="${escape(altOf(item))}" width="600">`;
  const alt = altOf(item).replace(/[[\]\\]/g, '') || 'Image';
  return `![${alt}](${url.replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/\s/g, '%20')})`;
}

/** The words that describe a picture of the computer until the person writes better ones: its file name. */
export const altFromFileName = (name) =>
  String(name || '')
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'Picture';

/** `snippet` over the selection of `text`; `block`: an empty line on each side that has text, as Markdown needs. */
export function insertAt(text, snippet, start, end, block) {
  const before = text.slice(0, start);
  const after = text.slice(end);
  let lead = '';
  let tail = '';
  if (block) {
    if (before && !before.endsWith('\n\n')) lead = before.endsWith('\n') ? '\n' : '\n\n';
    if (after && !after.startsWith('\n\n')) tail = after.startsWith('\n') ? '\n' : '\n\n';
  }
  const head = `${before}${lead}${snippet}`;
  return { text: `${head}${tail}${after}`, caret: head.length };
}
