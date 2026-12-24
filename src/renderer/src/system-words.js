/** system-words.js — the name of the system as a person says it, from the name the runtime gives it. */
const NAMES = { darwin: 'macOS', win32: 'Windows', linux: 'Linux' };

/** @param {string} platform what `process.platform` says */
export const systemName = (platform) => NAMES[platform] || String(platform || '');
