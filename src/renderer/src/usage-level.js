/**
 * usage-level.js — the words and levels of the plan meter (UsageMeter.jsx), pure: how far a window is from its
 * limit, in a word and not only a colour; "in 6d 16h" until a reset; "2 min ago" for the age of a figure; which
 * figure stands for a tool in the status bar; and the one figure a narrow bar shows for all the tools.
 */

/** The three levels a share has, each with its word. */
export const LEVEL_WORDS = { normal: 'OK', near: 'Near the limit', at: 'At the limit' };

/** @param {{ used: number, reached?: boolean }|null|undefined} window */
export function levelOf(window) {
  if (!window || typeof window.used !== 'number') return null;
  if (window.reached || window.used >= 100) return 'at';
  if (window.used >= 80) return 'near';
  return 'normal';
}

/** 36.4 → "36%". */
export const percentWords = (used) => `${Math.round(used)}%`;

/** A span of time: "6d 16h", "2h 05m", "4 min", "under a minute". */
export function spanWords(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return 'under a minute';
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  return `${m} min`;
}

/** "in 6d 16h"; "now" once the moment is here; '' when there is no reset. */
export function untilWords(resetsAt, now) {
  if (!resetsAt) return '';
  return resetsAt - now < 60000 ? 'now' : `in ${spanWords(resetsAt - now)}`;
}

/** "just now", "2 min ago", "3 h ago", "yesterday", "4 days ago"; '' when there is no moment. */
export function agoWords(at, now) {
  if (!at) return '';
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const days = Math.floor(s / 86400);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

/** A reset as a moment of the person's own clock and time zone: "Sat 2 Jan, 11:59". */
export function atWords(resetsAt) {
  if (!resetsAt) return '';
  return new Date(resetsAt).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** The window that stands for a tool: the one nearest its limit; null when the tool has none. */
export function headline(tool) {
  const windows = Array.isArray(tool?.windows) ? tool.windows : [];
  return windows.reduce((best, w) => (!best || w.used > best.used ? w : best), null);
}

/** 62500 → "62,500 credits available"; "unlimited credits"; '' when the tool said none. */
export function creditWords(credits) {
  if (!credits) return '';
  if (credits.unlimited) return 'Unlimited credits';
  if (typeof credits.balance !== 'number') return '';
  return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(credits.balance)} credits available`;
}

/**
 * What the status bar shows: one entry per tool with a figure; or, when the bar is narrow, the tool nearest its
 * limit and how many tools have a figure.
 * @returns {{ tool: string, name: string, used: number, level: string, window: any }[] | { tool: string, name: string, used: number, level: string, window: any, count: number } | null}
 */
export function barOf(tools, narrow = false) {
  const shown = (tools || [])
    .map((t) => ({ tool: t.tool, name: t.name, window: headline(t) }))
    .filter((t) => t.window)
    .map((t) => ({ ...t, used: t.window.used, level: levelOf(t.window) }));
  if (!narrow) return shown;
  if (!shown.length) return null;
  const top = shown.reduce((best, t) => (t.used > best.used ? t : best), shown[0]);
  return { ...top, count: shown.length };
}

/** The words of the source a figure came from. */
export const SOURCE_WORDS = {
  codex: 'From Codex’s own session record on this computer.',
  claude: 'From Claude Code, at the end of its last turn in this app.',
  anthropic: 'From Anthropic, asked with the sign-in Claude Code keeps on this computer.',
  'cursor-site': 'From Cursor, asked with the sign-in Cursor Agent keeps on this computer.',
};
