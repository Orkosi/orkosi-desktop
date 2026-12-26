'use strict';

/**
 * paired-chats.js — the three things a paired phone or browser may do with the conversations of the coding tool
 * on the shared folder: see which wait for the person (with the tool's question), read the last messages of one
 * as text, and give one answer to one that waits for an answer. The answer goes in exactly as if typed in the
 * app's chat (the same path as chat:send) and the conversation shows it came from the phone or browser. Never a
 * command, never a new conversation, never into a conversation that is not waiting, and only while "Allow answers
 * from paired devices" is on (off by default). An answer longer than the relay takes (ANSWER_MAX) is refused, never
 * cut. A conversation waits when the tool asked or spoke last and nobody answered, also after the window marked it
 * seen (Workspace.jsx sends term:seen as soon as a finished chat is in front of the focused window: the person may
 * have left the computer right then). Nothing a file holds is read: only what the tool itself printed.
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

/** The last thing said in a conversation, by the person or by the tool (not a step, not a note). */
const lastSaid = (items) => [...(items || [])].reverse().find((item) => item.kind === 'user' || item.kind === 'assistant') || null;

/**
 * What a conversation waits for: words from the person, a yes/no on the computer, or nothing. A finished turn the
 * person looked at on the computer (the window marks it seen, and the conversation goes quiet) and did not answer
 * still waits for their next word: the tool spoke last. A conversation nobody has spoken in is not started from a
 * device, and one at work takes nothing.
 */
function waitsFor(chat, items = null) {
  if (!chat || chat.kind !== 'agent') return null;
  if (chat.activity === 'waiting') return chat.why === 'asks' ? 'approval' : 'answer';
  if (chat.activity === 'idle' && lastSaid(items)?.kind === 'assistant') return 'answer';
  return null;
}

/** Whether `waitsFor` needs the conversation's messages to answer: a quiet one, or one waiting for words. */
const needsItems = (chat) => chat?.kind === 'agent' && (chat.activity === 'idle' || (chat.activity === 'waiting' && chat.why !== 'asks'));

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
      const items = needsItems(chat) ? chats.open(chat.id)?.items || null : null;
      const waits = waitsFor(chat, items);
      if (!waits) continue;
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
    const waits = waitsFor(chat, needsItems(chat) ? chats.open(id)?.items : null);
    if (waits === 'approval') return 'This conversation asks for a yes or no on the computer. Answer it there.';
    if (waits !== 'answer') return 'This conversation is not waiting for an answer.';
    const words = String(text ?? '')
      .replace(/[\p{Cc}\p{Cf}]/gu, (ch) => (ch === '\n' || ch === '\t' ? ch : ''))
      .trim();
    if (!words) return 'Write something first.';
    // (never cut: a shortened answer could say something else to the tool; the relay holds the same limit)
    if (words.length > ANSWER_MAX) return `The answer is too long: at most ${ANSWER_MAX.toLocaleString('en-GB')} characters.`;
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
