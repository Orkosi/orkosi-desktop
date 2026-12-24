/**
 * r2-host-builds.js — the pure part of the Builds page's header (the website's BuildsView: the count of builds,
 * "In progress" while one runs) and what the loaded rows say: how many passed and failed among them and when the
 * last one passed. Every figure counts rows the server answered; the whole (`total`) is the server's page.total
 * when it gives one. No React; tested in test/r2-host-builds.test.js.
 */

export const isActive = (b) => b?.status === 'queued' || b?.status === 'in_progress' || (b?.status && b.status !== 'completed');
export const passed = (b) => b?.status === 'completed' && b?.conclusion === 'success';
export const failed = (b) => b?.status === 'completed' && b?.conclusion === 'failure';

/**
 * @param {Array<object>} rows the builds loaded, newest first
 * @param {number|null|undefined} total the server's count of all builds
 * @returns {{ loaded: number, total: number, active: number, passed: number, failed: number, lastPassedAt: string|null,
 *             countWords: string, failedWords: string }}
 */
export function buildsSummary(rows, total) {
  const list = Array.isArray(rows) ? rows : [];
  const whole = Number.isFinite(Number(total)) && Number(total) >= list.length ? Number(total) : list.length;
  const out = {
    loaded: list.length,
    total: whole,
    active: list.filter(isActive).length,
    passed: list.filter(passed).length,
    failed: list.filter(failed).length,
    lastPassedAt: list.find(passed)?.updated_at || null,
  };
  out.countWords = `${whole} build${whole === 1 ? '' : 's'}`;
  out.failedWords = out.failed
    ? `${out.failed} failed${whole > list.length ? ` of the last ${list.length}` : ''}`
    : list.length
      ? 'None failed'
      : '';
  return out;
}
