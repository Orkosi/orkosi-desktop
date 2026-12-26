'use strict';

/**
 * paired-chats.js — the three things a paired phone or browser may do with the conversations of the coding tool
 * on the shared folder: see which wait for the person (with the tool's question), read the last messages of one
 * as text, and give one answer to one that waits for an answer. The answer goes in exactly as if typed in the
 * app's chat (the same path as chat:send) and the conversation shows it came from the phone or browser. Never a
 * command, never a new conversation, never into a conversation that is not waiting, and only while "Allow answers
 * from paired devices" is on (off by default). Nothing a file holds is read: only what the tool itself printed.
 */

const MOST_ROWS = 20;
const TITLE_MAX = 120;
const QUESTION_MAX = 500;
const ANSWER_MAX = 2000;
const READ_MAX = 7000;

const cut = (text, max) => {
  const words = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  return words.length > max ? `${words.slice(0, max - 1)}…` : words;
};

/** What a conversation waits for: words from the person, a yes/no on the computer, or nothing. */
function waitsFor(chat) {
  if (!chat || chat.kind !== 'agent' || chat.activity !== 'waiting') return null;
  return chat.why === 'asks' ? 'approval' : 'answer';
}

/** The tool's question as the device shows it: what it asks leave for, or its last message. */
function questionOf(chat, items) {
  const ask = chat.ask;
  if (ask) {
    const asked = Array.isArray(ask.questions)
      ? ask.questions.map((q) => (q && typeof q.question === 'string' ? q.question : '')).filter(Boolean)
      : [];
    if (asked.length) return cut(asked.join(' '), QUESTION_MAX);
    const summary = typeof ask.summary === 'string' ? ask.summary : '';
    return cut(`${ask.tool || 'The tool'} asks for your yes${summary ? `: ${summary}` : ''}`, QUESTION_MAX);
  }
  const last = [...(items || [])].reverse().find((item) => item.kind === 'assistant' && item.text);
  return last ? cut(last.text, QUESTION_MAX) : 'Finished. Waits for your next message.';
}

const deviceWords = (device) => (device === 'Mobile' ? 'your phone' : 'your browser');

/**
 * @param {{
 *   list: (workspaceId: string) => any[],
 *   open: (id: string) => { items?: any[] } | null,
 *   say: (id: string, text: string, note: string) => boolean | Promise<boolean>,
 *   allowed: () => boolean,
 * }} chats `list`: the tools open in a folder (terminals and chats alike); `open`: what the chat screen shows of
 *   one; `say`: the chat screen's own way of giving a message to the tool, with the note the conversation shows.
 */
function createPairedChats(chats) {
  const of = (workspaceId, id) => chats.list(workspaceId).find((chat) => chat.id === id) || null;

  /** The conversations of the folder that wait for the person, as rows the relay takes. */
  function listWaiting(workspaceId) {
    const rows = [];
    for (const chat of chats.list(workspaceId)) {
      const waits = waitsFor(chat);
      if (!waits) continue;
      const items = waits === 'answer' ? chats.open(chat.id)?.items : null;
      const last = items ? [...items].reverse().find((item) => item.kind === 'assistant' && item.at) : null;
      rows.push({
        id: String(chat.id),
        title: cut(chat.topic || chat.title || 'Conversation', TITLE_MAX) || 'Conversation',
        question: questionOf(chat, items),
        waits,
        ...(last && !Number.isNaN(Date.parse(last.at)) ? { since: new Date(last.at).toISOString() } : {}),
      });
      if (rows.length >= MOST_ROWS) break;
    }
    return rows;
  }

  const listText = (rows) =>
    rows.length === 0
      ? 'No conversation waits for you.'
      : rows.length === 1
        ? '1 conversation waits for you.'
        : `${rows.length} conversations wait for you.`;

  /** The last messages of one conversation as text: what was said, never what a tool read or wrote in a file. */
  function read(workspaceId, id) {
    if (!of(workspaceId, id)) return 'That conversation is not on the shared folder.';
    const items = chats.open(id)?.items || [];
    const lines = [];
    for (const item of items) {
      if (item.kind === 'user') lines.push(`You: ${String(item.text || '').trim()}`);
      else if (item.kind === 'assistant') lines.push(`Tool: ${String(item.text || '').trim()}`);
      else if (item.kind === 'note') lines.push(`(${String(item.text || '').trim()})`);
    }
    if (!lines.length) return 'Nothing was said in this conversation yet.';
    let text = '';
    let shown = 0;
    for (let n = lines.length - 1; n >= 0; n--) {
      const next = lines[n] + (text ? '\n\n' : '') + text;
      if (next.length > READ_MAX && shown) break;
      text = next.length > READ_MAX ? next.slice(-READ_MAX) : next;
      shown += 1;
    }
    return (shown < lines.length ? 'Earlier messages are not shown.\n\n' : '') + text;
  }

  /** One answer into one conversation that waits for words. Anything else is refused in plain words. */
  async function reply(workspaceId, id, text, device) {
    if (!chats.allowed()) return 'Answers from paired devices are off on the computer. Turn them on under Security there.';
    const chat = of(workspaceId, id);
    if (!chat) return 'That conversation is not on the shared folder.';
    const waits = waitsFor(chat);
    if (waits === 'approval') return 'This conversation asks for a yes or no on the computer. Answer it there.';
    if (waits !== 'answer') return 'This conversation is not waiting for an answer.';
    const words = String(text ?? '')
      .replace(/[\p{Cc}\p{Cf}]/gu, (ch) => (ch === '\n' || ch === '\t' ? ch : ''))
      .trim()
      .slice(0, ANSWER_MAX);
    if (!words) return 'Write something first.';
    const sent = await Promise.resolve()
      .then(() => chats.say(id, words, `Answered from ${deviceWords(device)}.`))
      .then(Boolean, () => false);
    return sent ? 'Answer sent.' : 'The answer could not be given to the coding tool. Check the conversation on the computer.';
  }

  /**
   * One request of a paired device, answered as the relay's finish takes it: the text, and with a list or an
   * answer the conversations that still wait.
   * @returns {Promise<{ text: string, chats?: object[] }>}
   */
  async function run(workspaceId, action, { chat, text, device } = {}) {
    if (action === 'chats.list') {
      const rows = listWaiting(workspaceId);
      return { text: listText(rows), chats: rows };
    }
    if (action === 'chat.read') return { text: read(workspaceId, String(chat || '')) };
    if (action === 'chat.reply') {
      const said = await reply(workspaceId, String(chat || ''), text, device);
      return { text: said, chats: listWaiting(workspaceId) };
    }
    throw new Error('Unknown action.');
  }

  return { run, listWaiting, read, reply };
}

const isChatAction = (action) => action === 'chats.list' || action === 'chat.read' || action === 'chat.reply';

module.exports = { createPairedChats, isChatAction, waitsFor, questionOf, ANSWER_MAX };
