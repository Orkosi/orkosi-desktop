'use strict';

/**
 * chat-title.js — the name a conversation goes by when nobody named it: a short title made from the person's first
 * message, by rule and on this computer (no model is asked). Three to six words of what was asked, without the
 * polite opening ("could you please"), without paths, Markdown or the tool's own wrappers. A task's title, the
 * tool's own title for the conversation and a name the person gave it all come before this one.
 */

const LEAST_WORDS = 3;
const MOST_WORDS = 6;
const MOST_LETTERS = 48;

/** The openings a request often starts with, which say nothing about what it is. */
const OPENINGS = [
  /^(?:hi|hello|hey|ok|okay|so|now|also|again|yes|no|thanks|thank you)[,.!:\s]+/i,
  /^(?:please|kindly|just|simply|quickly)\s+/i,
  /^(?:first|next|then)(?:,|\s+of\s+all,?)\s+/i,
  /^(?:can|could|would|will|may)\s+(?:you|u)\s+(?:please\s+)?/i,
  /^(?:i|we)\s+(?:want|need|would like|'d like|wish)\s+(?:you\s+)?(?:to\s+)?/i,
  /^(?:i|we)\s+(?:want|need)\s+/i,
  /^(?:let'?s|lets)\s+/i,
  /^(?:go ahead and|try to|make sure (?:to|that|you)|help me(?: to)?)\s+/i,
  /^(?:please|kindly|just)\s+/i,
];

/** A word that may close a title only when nothing better is left: articles and little words are cut from the end. */
const WEAK_END = /^(?:the|a|an|of|to|in|on|for|and|or|with|at|by|from|into|that|this|is|are|be|it|its|my|our|your)$/i;

/** The words of the first real sentence of a message, without what a tool or Markdown put around them. */
function plainOf(text) {
  let s = String(text || '');
  // a note in square brackets another program put before the request ("[Orca: …]"): the request comes after it
  const noted = s.replace(/^\s*\[[^\]]{0,600}\]\s*/, '');
  if (noted.trim()) s = noted;
  else s = s.replace(/^\s*\[\s*(?:[A-Za-z][\w -]{0,24}:\s*)?/, '').replace(/\]\s*$/, '');
  s = s.replace(/<[a-z][\w-]*(?:\s[^>]*)?>[\s\S]*?<\/[a-z][\w-]*>/gi, ' '); // a wrapper of the tool's own
  s = s.replace(/<\/?[a-z][\w-]*(?:\s[^>]*)?>/gi, ' ');
  s = s.replace(/```[\s\S]*?```/g, ' '); // code
  s = s.replace(/`([^`\n]*)`/g, '$1'); // words written as code stay words
  s = s.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1'); // a link: its words
  s = s.replace(/https?:\/\/\S+/g, ' ');
  // a file named with "@" or by its path: its name alone
  const nameOf = (p) =>
    p
      .replace(/[/\\]+$/, '')
      .split(/[/\\]/)
      .pop() || '';
  s = s.replace(/(?:^|(?<=\s))@([^\s@]+)/g, (_, p) => nameOf(p));
  s = s.replace(/(?:^|(?<=\s))(?:~|\.{1,2})?\/[\w./-]+/g, (p) => nameOf(p));
  // a line that ends without a mark and is followed by a heading, a point or a new sentence ends there
  s = s.replace(/([^\n.!?:;])[ \t]*\n+\s*(?:#{1,6}\s+|[-*•]\s+|\d+[.)]\s+)(?=\S)/g, '$1. ');
  s = s.replace(/([^\n.!?:;])[ \t]*\n+(?=\s*[A-Z0-9"'(])/g, '$1. ');
  s = s.replace(/^\s*(?:#{1,6}\s+|[-*•]\s+|\d+[.)]\s+|>\s*)/gm, ''); // Markdown marks at a line's start
  s = s.replace(/[*_~]{1,3}([^*_~\n]+)[*_~]{1,3}/g, '$1');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

/** The first sentence, or the first line when it has no end mark. */
function firstSentence(text) {
  const line = text.split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/)[0] || text;
  return line.replace(/[.!?:;,\s]+$/, '').trim();
}

/**
 * The title of a conversation from its first message: '' when nothing can be made of it (an empty message, a
 * command of the tool, a path alone).
 * @param {string} text
 * @returns {string}
 */
function titleOf(text) {
  if (/^\s*\/\w/.test(String(text || ''))) return ''; // a command of the tool, not a request
  let s = plainOf(text);
  if (!s) return '';
  s = firstSentence(s);
  for (let pass = 0; pass < 3; pass += 1) for (const opening of OPENINGS) s = s.replace(opening, '');
  s = s.trim();
  if (!s) return '';
  let words = s.split(' ').filter(Boolean);
  const short = words.length <= MOST_WORDS;
  words = words.slice(0, MOST_WORDS);
  // a title cut in the middle of a phrase does not end on a little word
  while (!short && words.length > LEAST_WORDS && WEAK_END.test(words[words.length - 1])) words.pop();
  let title = words.join(' ');
  while (title.length > MOST_LETTERS && words.length > LEAST_WORDS) {
    words.pop();
    title = words.join(' ');
  }
  if (title.length > MOST_LETTERS) title = `${title.slice(0, MOST_LETTERS - 1).trimEnd()}…`;
  title = title.replace(/[,;:(\s]+$/, '');
  if (!title) return '';
  return title[0].toUpperCase() + title.slice(1);
}

module.exports = { titleOf, plainOf };
