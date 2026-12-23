'use strict';

/**
 * schedule-run.js — what happens at the time of a schedule: the tool is started on its message in the schedule's own
 * folder, or in a new branch folder made for that run (the same as "New branch" makes).
 */

const two = (n) => String(n).padStart(2, '0');

/** The branch of a run: a few words of the message and when it ran. @param {string} message @param {Date} at */
function branchOf(message, at) {
  const words = message
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 5)
    .join('-')
    .slice(0, 40)
    .replace(/-+$/, '');
  const when = `${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}-${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}`;
  return `runs/${words || 'schedule'}-${when}`;
}

/**
 * @param {{
 *   addWorktree: (a: { fromId: string, branch: string }) => Promise<any>,
 *   startTool: (a: { workspaceId: string, agent: string }, message: string) => Promise<{ id: string }>,
 *   installed: (agent: string) => Promise<boolean>, nameOf: (agent: string) => string,
 *   onFolder?: () => void, now?: () => Date,
 * }} deps `onFolder`: a folder was made (the list is read again)
 */
const createScheduleRun =
  ({ addWorktree, startTool, installed, nameOf, onFolder = () => {}, now = () => new Date() }) =>
  /** @param {{ workspaceId: string, agent: string, message: string, branch?: boolean }} schedule */
  async (schedule) => {
    if (!schedule.branch) return startTool({ workspaceId: schedule.workspaceId, agent: schedule.agent }, schedule.message);
    // looked at first: a tool that cannot start leaves no empty folder behind, run after run
    if (!(await installed(schedule.agent))) throw new Error(`${nameOf(schedule.agent)} is not installed on this computer.`);
    const made = await addWorktree({ fromId: schedule.workspaceId, branch: branchOf(schedule.message, now()) });
    onFolder();
    const terminal = await startTool({ workspaceId: made.id, agent: schedule.agent }, schedule.message);
    return { id: terminal.id, folder: made.id, branch: made.branch };
  };

module.exports = { createScheduleRun, branchOf };
