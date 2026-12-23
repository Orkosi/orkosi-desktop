'use strict';

/**
 * session-search.js — what was said in the earlier conversations of the folders of this app, found by its words.
 *
 * It looks through the files the coding tools themselves keep (sessions.js says where), newest conversation first,
 * and answers the messages of the person and of the tool that hold every word asked for. A file is read piece by
 * piece and a line is only decoded when the words are in it as written, so a long conversation costs little; the
 * search stops when its time is up and says so. Nothing is kept: no index, no copy.
 */

const fs = require('node:fs');
const { eachLine } = require('./lines');
const { sessionFiles, aboutSession } = require('./sessions');
const { itemsOf } = require('./transcript');
const { createCodexDecoder } = require('./transcript-codex');

const MOST_WORDS = 8;

/** The words asked for: lower case, each once. */
const wordsOf = (query) =>
  [
    ...new Set(
      String(query || '')
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean),
    ),
  ].slice(0, MOST_WORDS);

/** The part of a message around the first of the words, on one line. */
function around(text, words, room = 160) {
  const low = text.toLowerCase();
  const first = Math.min(...words.map((w) => low.indexOf(w)).filter((n) => n >= 0));
  const from = Math.max(0, (Number.isFinite(first) ? first : 0) - Math.round(room / 4));
  const to = Math.min(text.length, from + room);
  const part = text.slice(from, to).replace(/\s+/g, ' ').trim();
  return `${from > 0 ? '…' : ''}${part}${to < text.length ? '…' : ''}`;
}

/**
 * The messages of one conversation file that hold every word.
 * @param {string} file
 * @param {string} agent 'claude' | 'codex'
 * @param {string[]} words lower case
 * @param {{ most?: number, until?: number, files?: typeof fs.promises }} [opts] `until`: the time to stop at
 * @returns {Promise<{ hits: { who: 'you'|'tool', at: string|null, words: string }[], partial: boolean }>}
 */
async function hitsIn(file, agent, words, { most = 3, until = Infinity, files = fs.promises } = {}) {
  const read = agent === 'codex' ? createCodexDecoder() : itemsOf;
  // a word of plain letters is in the line exactly as it is in the message: lines without it are not decoded
  const plain = words.filter((w) => /^[a-z0-9_.-]+$/.test(w));
  const hits = [];
  const take = (line) => {
    if (plain.length) {
      const low = line.toLowerCase();
      if (!plain.every((w) => low.includes(w))) return;
    }
    let items;
    try {
      items = read(JSON.parse(line));
    } catch {
      return; // not a whole record
    }
    for (const item of items) {
      if ((item.kind !== 'user' && item.kind !== 'assistant') || hits.length >= most) continue;
      const low = item.text.toLowerCase();
      if (words.every((w) => low.includes(w)))
        hits.push({ who: item.kind === 'user' ? 'you' : 'tool', at: item.at || null, words: around(item.text, words) });
    }
  };
  const { partial } = await eachLine(file, take, { until, stop: () => hits.length >= most, files });
  return { hits, partial };
}

/**
 * @param {{ folders: { id: string, dir: string }[], query: string, env?: NodeJS.ProcessEnv, budgetMs?: number,
 *   most?: number, now?: number }} input
 * @returns {Promise<{ hits: { workspaceId: string, agent: string, id: string, file: string, at: number, title: string,
 *   who: 'you'|'tool', said: string|null, words: string }[], partial: boolean, looked: number }>}
 *   `partial`: the time was up before every conversation was read; `looked`: how many were read
 */
async function searchSessions({ folders, query, env = process.env, budgetMs = 5000, most = 60, now = Date.now() }) {
  const words = wordsOf(query);
  if (words.join('').length < 2) return { hits: [], partial: false, looked: 0 };
  const until = Date.now() + budgetMs;
  const hits = [];
  let looked = 0;
  let partial = false;
  for (const s of sessionFiles({ folders, env, now })) {
    if (hits.length >= most) break;
    if (Date.now() > until) {
      partial = true;
      break;
    }
    const found = await hitsIn(s.file, s.agent, words, { until });
    looked += 1;
    partial = partial || found.partial;
    if (!found.hits.length) continue;
    const about = aboutSession(s.file, s.agent);
    const title = about?.title || about?.first || 'A conversation';
    for (const h of found.hits) {
      hits.push({ workspaceId: s.folder, agent: s.agent, id: s.id, file: s.file, at: s.at, title, who: h.who, said: h.at, words: h.words });
    }
  }
  return { hits: hits.slice(0, most), partial, looked };
}

module.exports = { searchSessions, hitsIn, wordsOf, around };
