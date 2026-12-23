/**
 * _mailbox-words.js: the folders of the Mailbox, what can be done to a conversation in each, the times a snooze or a
 * later send offers, and what an empty folder says. The website's own (views/mailbox/mailbox-folders.js,
 * mailbox-actions.js).
 */

export const FOLDERS = Object.freeze([
  { id: 'inbox', label: 'Inbox', kind: 'threads', count: 'inbox_unread', bold: true },
  { id: 'contact_form', label: 'Contact form', kind: 'leads', count: 'contact_form_unread', bold: true },
  { id: 'starred', label: 'Starred', kind: 'threads' },
  { id: 'snoozed', label: 'Snoozed', kind: 'threads', count: 'snoozed' },
  { id: 'sent', label: 'Sent', kind: 'threads' },
  { id: 'drafts', label: 'Drafts', kind: 'drafts', count: 'drafts' },
  { id: 'scheduled', label: 'Scheduled', kind: 'drafts', count: 'scheduled' },
  { id: 'all', label: 'All mail', kind: 'threads' },
  { id: 'archived', label: 'Archived', kind: 'threads' },
  { id: 'spam', label: 'Spam', kind: 'threads', count: 'spam_unread', bold: true },
  { id: 'trash', label: 'Trash', kind: 'threads' },
]);

/**
 * What the page says after a change that moves conversations, and the change that takes it back (null when there
 * is nothing to take back); null when the change needs no notice (a star, a label, read).
 * @param {object} change @param {number} n how many conversations
 */
export function changeNotice(change, n) {
  const what = n === 1 ? 'Conversation' : `${n} conversations`;
  if (change.trashed === true) return { text: `${what} moved to Trash`, undo: { trashed: false } };
  if (change.spam === true) return { text: `${what} marked as spam`, undo: { spam: false } };
  if (change.archived === true) return { text: `${what} archived`, undo: { archived: false } };
  if (change.snoozed_until) return { text: `${what} snoozed until ${comingTime(change.snoozed_until)}`, undo: { snoozed_until: null } };
  if (change.archived === false) return { text: `${what} moved to the Inbox`, undo: null };
  if (change.spam === false) return { text: `${what} moved out of Spam`, undo: null };
  if (change.trashed === false) return { text: `${what} restored`, undo: null };
  return null;
}

export const LABEL_COLORS = [
  ['neutral', 'Grey'],
  ['blue', 'Blue'],
  ['green', 'Green'],
  ['amber', 'Amber'],
  ['red', 'Red'],
  ['purple', 'Purple'],
  ['teal', 'Teal'],
  ['pink', 'Pink'],
];

const at = (base, days, hour) => {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d;
};

/** Days from `now` to the next Monday (a Monday answers 7: "next week" is never today). */
const toMonday = (now) => ((8 - now.getDay()) % 7 === 0 ? 7 : (8 - now.getDay()) % 7);

/**
 * The times a snooze offers, from now: later today (in three hours, only while that is still today before 22:00),
 * tomorrow morning, this weekend (Saturday morning, on a weekday), next week (Monday morning).
 * @param {Date} [now] @returns {Array<{ id: string, label: string, at: Date }>}
 */
export function snoozeChoices(now = new Date()) {
  const out = [];
  const later = new Date(now.getTime() + 3 * 3600 * 1000);
  later.setMinutes(0, 0, 0);
  if (later.getDate() === now.getDate() && later.getHours() <= 22) out.push({ id: 'later_today', label: 'Later today', at: later });
  out.push({ id: 'tomorrow', label: 'Tomorrow', at: at(now, 1, 8) });
  const day = now.getDay();
  if (day >= 1 && day <= 4) out.push({ id: 'weekend', label: 'This weekend', at: at(now, 6 - day, 8) });
  out.push({ id: 'next_week', label: 'Next week', at: at(now, toMonday(now), 8) });
  return out;
}

/** The times "Send later" offers: tomorrow morning, tomorrow afternoon, Monday morning. */
export function scheduleChoices(now = new Date()) {
  const out = [
    { id: 'tomorrow_morning', label: 'Tomorrow morning', at: at(now, 1, 8) },
    { id: 'tomorrow_afternoon', label: 'Tomorrow afternoon', at: at(now, 1, 13) },
  ];
  const monday = at(now, toMonday(now), 8);
  if (monday.getTime() !== out[0].at.getTime()) out.push({ id: 'monday', label: 'Monday morning', at: monday });
  return out;
}

const pad = (n) => String(n).padStart(2, '0');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * The date of a row, as a mail program writes it: the time for today, "3 Dec" for this year, else 03/12/2025.
 * @param {string|Date} value @param {Date} [now]
 */
export function rowDate(value, now = new Date()) {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime())) return '';
  if (d.toDateString() === now.toDateString()) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (d.getFullYear() === now.getFullYear()) return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** A coming time in a few words: "today 15:00", "tomorrow 08:00", "Mon 7 Dec, 08:00". */
export function comingTime(value, now = new Date()) {
  const d = new Date(value);
  if (!value || Number.isNaN(d.getTime())) return '';
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (d.toDateString() === now.toDateString()) return `today ${time}`;
  if (d.toDateString() === at(now, 1, 0).toDateString()) return `tomorrow ${time}`;
  // a time the person chose can be years away: then the year is said too
  const year = d.getTime() - now.getTime() > 300 * 24 * 3600 * 1000 ? ` ${d.getFullYear()}` : '';
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}${year}, ${time}`;
}

const ADDRESS = /^[^\s@<>,;:"']+@[^\s@<>,;:"']+\.[^\s@<>,;:"']+$/;
export const isAddress = (v) => ADDRESS.test(String(v || '').trim());

/** The change of each action that is one PATCH. `snooze`, `label` and `delete` open something first. */
export const CHANGES = Object.freeze({
  archive: { archived: true },
  unarchive: { archived: false },
  spam: { spam: true },
  not_spam: { spam: false },
  trash: { trashed: true },
  restore: { trashed: false },
  read: { read: true },
  unread: { read: false },
  unsnooze: { snoozed_until: null },
  star: { starred: true },
  unstar: { starred: false },
});

/** The name of each action, as its button says it. */
export const ACTION_LABELS = Object.freeze({
  archive: 'Archive',
  unarchive: 'Move to Inbox',
  spam: 'Report spam',
  not_spam: 'Not spam',
  trash: 'Move to Trash',
  restore: 'Restore',
  delete: 'Delete for good',
  read: 'Mark as read',
  unread: 'Mark as unread',
  snooze: 'Snooze',
  unsnooze: 'Unsnooze',
  label: 'Label',
  star: 'Star',
  unstar: 'Remove star',
});

/**
 * What can be done to ONE conversation, in the order its buttons stand. A conversation in Trash or Spam is brought
 * back or deleted for good; anywhere else it is filed (archive, spam, trash), put off (snooze) and sorted (label).
 * @param {{ trashed?: boolean, spam?: boolean, archived?: boolean, snoozed?: boolean, unread?: boolean }} t
 * @returns {string[]}
 */
export function threadActions(t) {
  if (!t) return [];
  const readState = t.unread ? 'read' : 'unread';
  if (t.trashed) return ['restore', 'delete', readState];
  if (t.spam) return ['not_spam', 'delete', readState];
  return [t.archived ? 'unarchive' : 'archive', 'spam', 'trash', readState, t.snoozed ? 'unsnooze' : 'snooze', 'label'];
}

/**
 * What can be done to a SELECTION, by the folder it was made in. Read and unread are both offered when the
 * selection holds both.
 * @param {string} folder @param {Array<{ unread?: boolean }>} picked @returns {string[]}
 */
export function bulkActions(folder, picked = []) {
  const read = [];
  if (picked.some((t) => t.unread)) read.push('read');
  if (picked.some((t) => !t.unread)) read.push('unread');
  if (folder === 'trash') return ['restore', 'delete', ...read];
  if (folder === 'spam') return ['not_spam', 'delete', ...read];
  const first = folder === 'archived' ? 'unarchive' : 'archive';
  const snooze = folder === 'snoozed' ? ['unsnooze', 'snooze'] : ['snooze'];
  return [first, 'spam', 'trash', ...read, ...snooze, 'label'];
}

/** What the empty list says, by where the reader is. @returns {{ title: string, description: string }} */
export function emptyOf({ folder = 'inbox', q = '', label = '', leadsState = '', via = '' } = {}) {
  if (q) return { title: 'Nothing matches that search', description: 'Try another word, a name or an address.' };
  if (via) return { title: 'No mail at this address', description: `Nothing was written to ${via} so far.` };
  if (label) return { title: 'Nothing under this label', description: 'Label a conversation to find it here.' };
  switch (folder) {
    case 'contact_form':
      if (leadsState === 'no_database' || leadsState === 'setting_up')
        return {
          title: 'No contact form messages yet',
          description: 'They arrive here once your site is live and a visitor writes through its contact form.',
        };
      return {
        title: 'No contact form messages yet',
        description: 'What visitors write through the contact form of your site arrives here.',
      };
    case 'starred':
      return { title: 'Nothing starred', description: 'Star a conversation to keep it at hand.' };
    case 'snoozed':
      return { title: 'Nothing snoozed', description: 'A snoozed conversation comes back to the Inbox at its time.' };
    case 'sent':
      return { title: 'Nothing sent yet', description: 'Conversations you wrote in are kept here.' };
    case 'drafts':
      return { title: 'No drafts', description: 'A message you start is saved here as you write it.' };
    case 'scheduled':
      return { title: 'Nothing scheduled', description: 'A message set to leave later waits here until its time.' };
    case 'archived':
      return { title: 'Nothing archived', description: 'Conversations you archive are kept here.' };
    case 'spam':
      return { title: 'No spam', description: 'Mail marked as spam is kept here for 30 days.' };
    case 'trash':
      return { title: 'Trash is empty', description: 'Conversations in Trash are deleted for good after 30 days.' };
    case 'all':
      return { title: 'No mail yet', description: 'Every conversation of this address is listed here.' };
    default:
      return {
        title: 'No messages yet',
        description: 'When someone replies to an e-mail your product sent, the message arrives here.',
      };
  }
}

/** The title of a compose window, by what is being written. */
export function composeTitle(draft) {
  if (!draft) return 'New message';
  if (draft.lead_id && !draft.thread_id) return 'Reply to contact form message';
  if (draft.mode === 'forward') return 'Forward';
  if (draft.mode === 'reply' || draft.mode === 'reply_all') return 'Reply';
  return draft.subject ? draft.subject : 'New message';
}

/**
 * Why a draft cannot leave yet, or null: nobody to send it to, more people than a message takes, nothing said.
 * @param {{ to: string[], cc: string[], bcc: string[], subject: string, text: string, attachments?: unknown[] }} f
 * @param {number} maxRecipients
 */
export function sendBlocker(f, maxRecipients = 5) {
  const people = [...(f.to || []), ...(f.cc || []), ...(f.bcc || [])];
  if ((f.to || []).length === 0) return 'Add at least one address in To.';
  if (people.length > maxRecipients) return `A message goes to at most ${maxRecipients} addresses.`;
  if (!String(f.subject || '').trim()) return 'Add a subject.';
  if (!String(f.text || '').trim() && !(f.attachments || []).length) return 'Write the message first.';
  return null;
}
