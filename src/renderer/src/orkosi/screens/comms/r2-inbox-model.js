/**
 * r2-inbox-model.js: the pure rules of the conversation screens, ported from the website
 * (pages/Marketing/inbox/channel-audience.js and inbox-helpers.js, CustomerAppHub/views/UserChatsView.jsx and
 * KnowledgeBaseView.jsx). Every figure here is a field the server answers or a plain count of such fields; nothing
 * is made up. No React, no DOM: `test/r2-inbox-model.test.js` reads it with plain Node.
 */

// ── the inbox: channels and who writes on them ─────────────────────────────────────────────────────────────────────

/** The audiences of the inbox, in the order the bar lists them. `all` is no filter. */
export const AUDIENCE_OPTIONS = Object.freeze(['all', 'client', 'team']);
export const AUDIENCE_LABELS = Object.freeze({ all: 'Everyone', client: 'Clients', team: 'Team' });
export const AUDIENCE_HINTS = Object.freeze({
  all: 'Every conversation of every channel, from your clients and from your team.',
  client: 'What customers and the public send you: messages, comments and reviews.',
  team: 'What your own team writes, in the workspaces you connected.',
});

/** @param {unknown} value @returns {'all'|'client'|'team'} */
export const cleanAudience = (value) => (value === 'client' || value === 'team' ? value : 'all');

/**
 * The senders of GET /marketing/inbox/channels as one list: social accounts (`platform`) and messaging channels
 * (`kind`), each with the channel it writes on and its status.
 * @param {{ accounts?: any[], channels?: any[] }} data
 */
export function sendersOf(data) {
  const accounts = (Array.isArray(data?.accounts) ? data.accounts : []).map((a) => ({
    key: `account:${a.id}`,
    source: 'account',
    id: a.id,
    channel: String(a.platform),
    name: a.display_name || a.handle || a.address || '',
    status: String(a.status || 'active'),
    error: a.inbox_error || null,
  }));
  const channels = (Array.isArray(data?.channels) ? data.channels : []).map((c) => ({
    key: `channel:${c.id}`,
    source: 'channel',
    id: c.id,
    channel: String(c.kind),
    name: c.display_name || c.address || '',
    status: String(c.status || 'active'),
    error: c.last_error || null,
  }));
  return [...accounts, ...channels];
}

/**
 * Every channel of the inbox as one list: the connected ones first (the busiest at the top), then the ones that can
 * still be connected, by name. A channel is connected when it has a sender that was not disconnected. The counts
 * are the server's (GET /marketing/inbox/overview `channels[]`: threads, unread_threads).
 * @param {{ catalogue?: any[], senders?: any[], overview?: any, nameOf?: (id: string) => string }} input
 * @returns {{ id: string, name: string, audience: 'client'|'team', source: string, connected: boolean, senders: number,
 *   threads: number, unread: number, soon: boolean, soonReason: string }[]}
 */
export function channelEntries({ catalogue = [], senders = [], overview = null, nameOf = String } = {}) {
  const counts = new Map((Array.isArray(overview?.channels) ? overview.channels : []).map((c) => [c.channel, c]));
  const live = new Map();
  for (const s of senders || []) {
    if (s.status === 'disconnected') continue;
    live.set(s.channel, (live.get(s.channel) || 0) + 1);
  }
  const entries = (catalogue || []).map((c) => {
    const count = counts.get(c.id);
    return {
      id: String(c.id),
      name: nameOf(c.id),
      audience: c.audience === 'team' ? 'team' : 'client',
      source: String(c.source || 'account'),
      // (conversations that are already here stay reachable after their sender was disconnected)
      connected: (live.get(c.id) || 0) > 0,
      senders: live.get(c.id) || 0,
      threads: Number(count?.threads || 0),
      unread: Number(count?.unread_threads || 0),
      soon: c.soon === true,
      soonReason: c.soon === true && typeof c.soon_reason === 'string' ? c.soon_reason : '',
    };
  });
  return entries.sort(
    (a, b) => Number(b.connected) - Number(a.connected) || b.unread - a.unread || b.threads - a.threads || a.name.localeCompare(b.name),
  );
}

/** The channels of one audience, in the order given. */
export function entriesOf(entries, audience) {
  const wanted = cleanAudience(audience);
  return wanted === 'all' ? entries : entries.filter((e) => e.audience === wanted);
}

/** How many conversations have something unread, per audience: `{ all, client, team }` (GET /overview `audiences`). */
export function audienceUnread(overview) {
  const client = Number(overview?.audiences?.client?.unread_threads || 0);
  const team = Number(overview?.audiences?.team?.unread_threads || 0);
  return { all: client + team, client, team };
}

/** The channel filter once the audience changed: a channel of the other audience is no longer in the list. */
export function channelAfterAudience(entries, audience, channel) {
  if (!channel) return '';
  return entriesOf(entries, audience).some((e) => e.id === channel) ? channel : '';
}

/** "2 of 7 channels connected", or what to do when none is. */
export function connectedLine(entries) {
  const n = entries.filter((e) => e.connected).length;
  const m = entries.length;
  if (!m) return 'No channel can be connected yet.';
  if (!n) return `None of the ${m} channels is connected yet. Pick one to see where it is connected.`;
  return `${n} of ${m} channel${m === 1 ? '' : 's'} connected.`;
}

/** Where a channel that is not connected yet is connected: the page of the app and its params. */
export function connectTarget(entry) {
  if (entry.source !== 'channel') return { page: 'social', params: { tab: 'accounts' } };
  if (entry.id === 'sms' || entry.id === 'rcs') return { page: 'marketing-phone', params: undefined };
  if (entry.id === 'whatsapp') return { page: 'marketing-whatsapp', params: undefined };
  if (entry.id === 'imessage') return { page: 'marketing-imessage', params: undefined };
  return { page: 'marketing-inbox', params: { tab: 'channels' } };
}

// ── the inbox: conversations ───────────────────────────────────────────────────────────────────────────────────────

/** @returns {number} conversations with something unread, every kind together (GET /summary) */
export function unreadTotal(summary) {
  if (!summary || typeof summary !== 'object') return 0;
  let n = 0;
  for (const kind of ['dm', 'comment', 'review']) n += Number(summary[kind]?.unread_threads || 0);
  return n;
}

/** The other people of a group conversation, or null when the conversation is with one person. */
export function groupMembers(thread) {
  const context = thread?.context;
  if (!context || context.group !== true) return null;
  return (Array.isArray(context.participants) ? context.participants : []).map((p) => String(p)).filter(Boolean);
}

/** Who or what the conversation is with. */
export function threadTitle(thread, nameOf = String) {
  const name = String(thread?.contact_name || thread?.contact?.display_name || thread?.title || '').trim();
  if (name) return name;
  if (thread?.kind === 'comment') return `Post on ${nameOf(thread.channel)}`;
  if (thread?.kind === 'review') return `Review on ${nameOf(thread.channel)}`;
  return `Someone on ${nameOf(thread?.channel)}`;
}

/** One conversation of that kind, in words. */
export function kindNoun(kind, thread) {
  if (groupMembers(thread)) return 'Group conversation';
  if (kind === 'comment') return 'Comments on a post';
  if (kind === 'review') return 'Review';
  return 'Private messages';
}

/** The phone and the e-mail of the contact, on one line, or ''. */
export function contactReach(contact) {
  return [contact?.phone, contact?.email]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .join(' · ');
}

/** A review's stars, 1 to 5, or null when the message carries none. */
export function ratingOf(message, thread) {
  const raw = message?.metadata?.rating ?? thread?.context?.rating;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 1 && n <= 5 ? Math.round(n) : null;
}

/** Who wrote a message of the inbox. */
export function authorOf(m) {
  if (m?.direction === 'inbound') return m.author_name || m.author_handle || 'Someone';
  if (m?.automation_id) return 'Sent by a rule';
  if (m?.broadcast_id) return 'Sent as a broadcast';
  if (m?.agent_id || m?.sent_by === 'agent') return 'Your AI assistant';
  return 'You';
}

// ── chats of the product's own messenger ───────────────────────────────────────────────────────────────────────────

/** The small words under a chat's row: who has it, that AI answers, where it came from, that it sleeps. */
export function chatMeta(c) {
  const out = [];
  if (c?.assignee_name) out.push(`→ ${c.assignee_name}`);
  if (c?.handled_by === 'ai') out.push('AI');
  if (c?.source === 'help_button') out.push('Help button');
  if (c?.status === 'snoozed') out.push('Snoozed');
  return out;
}

/** Who has the chat: `{ label, tone }`. */
export function chatHandling(c) {
  if (c?.handled_by === 'ai') return { label: 'AI handled', tone: 'info' };
  if (c?.ai_handoff_at) return { label: 'AI passed it to you', tone: 'warn' };
  return { label: 'Your team', tone: 'muted' };
}

/** The titles the AI answered from, as one line, or ''. */
export function sourcesLine(citations) {
  const titles = (Array.isArray(citations) ? citations : []).map((c) => (typeof c === 'string' ? c : c?.title)).filter(Boolean);
  return titles.length ? `Sources: ${titles.join(', ')}` : '';
}

// ── the knowledge base ─────────────────────────────────────────────────────────────────────────────────────────────

/** "1 of 2 published", from the articles the server lists. */
export function publishedLine(articles) {
  const all = Array.isArray(articles) ? articles : [];
  const n = all.filter((a) => a.published).length;
  return `${n} of ${all.length} published`;
}

/** What readers said of an article, or null when nobody answered yet (never "0 helpful"). */
export function helpfulWords(a) {
  const yes = Number(a?.helpful_yes || 0);
  const no = Number(a?.helpful_no || 0);
  if (!yes && !no) return null;
  return `${yes.toLocaleString()} found it helpful · ${no.toLocaleString()} did not`;
}

/** Two ids the server may answer as a number or as a string (BIGSERIAL through node-postgres) are the same. */
export const sameId = (a, b) => a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b);

// ── the reply box of the inbox ─────────────────────────────────────────────────────────────────────────────────────

/**
 * What the reply box can do for a conversation (the website's inbox-helpers.js replyBoxState):
 *   mode 'reply'    a free answer goes out (`asPerson`: written by hand after the window closed)
 *   mode 'template' the window closed and the channel has approved templates: only one of them can go out
 *   mode 'blocked'  nothing can be sent from here; `reason` says why, `fix` the way out ('reconnect' | 'contact')
 * @param {{ thread?: any, capabilities?: any, sender?: any, nameOf?: (id: string) => string }} input
 */
export function replyBoxState({ thread, capabilities, sender, nameOf = String } = {}) {
  const caps = capabilities || {};
  const blocked = (reason, fix = null) => ({ mode: 'blocked', reason, attachments: false, placeholder: '', fix });
  if (!thread) return blocked('Pick a conversation to answer.');
  const channel = nameOf(thread.channel);
  if (caps.can_send === false || thread.can_reply === false) {
    return blocked(`You can read this here, but answering on ${channel} is not available yet.`);
  }
  if (sender && sender.status && sender.status !== 'active') {
    return blocked(
      sender.source === 'channel'
        ? 'This number is not active, so nothing can be sent from it.'
        : `The ${channel} account needs reconnecting before you can answer.`,
      sender.source === 'channel' ? null : 'reconnect',
    );
  }
  const optedOut = thread.contact?.opted_out_channels;
  if (thread.kind === 'dm' && Array.isArray(optedOut) && optedOut.includes(thread.channel)) {
    return blocked(`This person asked not to be contacted on ${channel}. You can change that on their contact card.`, 'contact');
  }
  if (thread.window_open === false) {
    const hours = Number(thread.window_hours ?? caps.window_hours) || null;
    const since = hours ? `more than ${hours} hours ago` : 'too long ago';
    if (caps.templates) {
      return {
        mode: 'template',
        reason: `This person last wrote ${since}. ${channel} only lets you send an approved template now. A normal reply opens again when they write back.`,
        attachments: false,
        placeholder: '',
        fix: null,
      };
    }
    if (thread.kind === 'dm' && thread.human_agent_open === true) {
      const days = Math.round(Number(caps.human_agent_hours) / 24) || 7;
      return {
        mode: 'reply',
        asPerson: true,
        reason: `This person last wrote ${since}. ${channel} still lets a person answer by hand for up to ${days} days after their last message. Write this answer yourself: it must not be an advert.`,
        attachments: caps.attachments === true,
        placeholder: 'Write your answer',
        fix: null,
      };
    }
    return blocked(`This person last wrote ${since}. ${channel} lets you answer when they write to you again.`);
  }
  const placeholder =
    thread.kind === 'comment'
      ? 'Write a public reply to this comment'
      : thread.kind === 'review'
        ? 'Write a public reply to this review'
        : 'Write a reply';
  return {
    mode: 'reply',
    reason: null,
    attachments: caps.attachments === true,
    placeholder,
    fix: null,
    canUseTemplate: thread.kind === 'dm' && caps.templates === true,
  };
}

/** The connected account or number a conversation goes through, among sendersOf(). */
export function senderOfThread(senders, thread) {
  if (!thread) return null;
  return (
    (senders || []).find((s) =>
      thread.channel_id
        ? s.source === 'channel' && sameId(s.id, thread.channel_id)
        : s.source === 'account' && sameId(s.id, thread.account_id),
    ) || null
  );
}
