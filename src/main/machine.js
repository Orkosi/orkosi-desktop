'use strict';

/**
 * machine.js — how busy this computer is, for the monitor of the status bar: how much of its processors is in use
 * (what the system's own counters moved since the last look), how much of its memory, and the last minutes of both.
 * Another computer the person works on through ssh is asked the same in one line. Nothing is installed anywhere and
 * nothing leaves this computer: the figures are read, shown, and forgotten when the app closes.
 * (The idea of a resource view in the status bar is Orca's: stablyai/orca, MIT: NOTICE.md.)
 */
const os = require('node:os');
const fs = require('node:fs');
const { execFile } = require('node:child_process');

/** The processors' own counters, added up. @param {Array<{ times: Record<string, number> }>} cpus */
function cpuTimes(cpus) {
  let idle = 0;
  let total = 0;
  for (const cpu of cpus || []) {
    for (const [name, value] of Object.entries(cpu.times || {})) {
      total += value;
      if (name === 'idle') idle += value;
    }
  }
  return { idle, total };
}

/** The share of the processors in use between two looks (0 to 1), or null when no time passed between them. */
function cpuShare(before, after) {
  const total = after.total - before.total;
  if (!(total > 0)) return null;
  return Math.max(0, Math.min(1, 1 - (after.idle - before.idle) / total));
}

/**
 * What macOS's own `vm_stat` says is in use, in bytes: the memory of the programs (not what the system can take
 * back at once), what the system itself holds, and what it keeps compressed. It is the figure Activity Monitor calls
 * "Memory Used". Null when the answer cannot be read.
 * @param {string|null|undefined} text
 */
function macUsed(text) {
  const said = String(text || '');
  const page = Number((/page size of (\d+) bytes/.exec(said) || [])[1]);
  const pages = (name) => {
    const found = new RegExp(`${name}:\\s*(\\d+)`).exec(said);
    return found ? Number(found[1]) : null;
  };
  const anonymous = pages('Anonymous pages');
  const wired = pages('Pages wired down');
  if (!(page > 0) || anonymous === null || wired === null) return null;
  return (Math.max(0, anonymous - (pages('Pages purgeable') || 0)) + wired + (pages('Pages occupied by compressor') || 0)) * page;
}

/**
 * The memory in use, in bytes. macOS: what `vm_stat` says the programs and the system hold (the pages merely left
 * over say little there: a Mac fills its memory with files it can drop at once); Linux: what the kernel says is not
 * available; elsewhere what is not free.
 * @param {{ platform: string, total: number, free: number, vm?: string|null, meminfo?: string|null }} o
 */
function memoryOf({ platform, total, free, vm = null, meminfo = null }) {
  let used = total - free;
  if (platform === 'darwin') used = macUsed(vm) ?? used;
  else if (platform === 'linux' && meminfo) {
    const found = /^MemAvailable:\s*(\d+)\s*kB/im.exec(meminfo);
    if (found) used = total - Number(found[1]) * 1024;
  }
  return { used: Math.round(Math.max(0, Math.min(total, used))), total };
}

/** The one line another computer is asked: what it is, its processors, its load, its memory (Linux or macOS). */
const REMOTE_LINE = [
  'echo "os=$(uname -s)"',
  'echo "cores=$(getconf _NPROCESSORS_ONLN 2>/dev/null)"',
  // (a login through ssh does not always have the folder of the system's own programs on its path: named in full too)
  'echo "load=$(cat /proc/loadavg 2>/dev/null || sysctl -n vm.loadavg 2>/dev/null || /usr/sbin/sysctl -n vm.loadavg 2>/dev/null)"',
  'echo "total=$(awk \'/^MemTotal:/{print $2}\' /proc/meminfo 2>/dev/null)"',
  'echo "avail=$(awk \'/^MemAvailable:/{print $2}\' /proc/meminfo 2>/dev/null)"',
  'echo "macmem=$(sysctl -n hw.memsize 2>/dev/null || /usr/sbin/sysctl -n hw.memsize 2>/dev/null)"',
  "echo \"macvm=$(vm_stat 2>/dev/null | tr '\\n' ';')\"",
].join('; ');

/**
 * What another computer answered to REMOTE_LINE. Its processors' use is its load over its processors (what a
 * computer can say in one answer), so it is called a load, not a measured share.
 * @param {string} out
 */
function remoteOf(out) {
  const said = {};
  for (const line of String(out || '').split('\n')) {
    const at = line.indexOf('=');
    if (at > 0) said[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  const n = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
  const cores = n(said.cores);
  const average = (/(\d+[.,]\d+)/.exec(said.load || '') || [])[1]?.replace(',', '.');
  const load = Number.isFinite(Number(average)) ? Number(average) : null;
  let memory = null;
  if (n(said.total) && n(said.avail)) memory = { used: (n(said.total) - n(said.avail)) * 1024, total: n(said.total) * 1024 };
  else if (n(said.macmem)) {
    const used = macUsed(String(said.macvm || '').replace(/;/g, '\n'));
    if (used !== null) memory = { used: Math.min(used, n(said.macmem)), total: n(said.macmem) };
  }
  return {
    system: /^[A-Za-z0-9_-]{1,30}$/.test(said.os || '') ? said.os : null,
    cores,
    load,
    cpu: cores && load !== null ? Math.max(0, Math.min(1, load / cores)) : null,
    memory,
  };
}

/**
 * @param {{ sys?: typeof os, run?: typeof execFile, read?: (file: string) => string, now?: () => number,
 *   platform?: string, keep?: number }} [deps]
 */
function createMachine({
  sys = os,
  run = execFile,
  read = (f) => fs.readFileSync(f, 'utf8'),
  now = Date.now,
  platform = process.platform,
  keep = 60,
} = {}) {
  let before = cpuTimes(sys.cpus());
  let last = null;
  let lastAt = 0;
  const history = [];
  // macOS: the system's own count of its memory; a computer where that command fails is asked again only after a while
  let vmAfter = 0;
  const vm = () =>
    new Promise((resolve) => {
      if (platform !== 'darwin' || now() < vmAfter) return resolve(null);
      run('/usr/bin/vm_stat', [], { timeout: 1000, encoding: 'utf8' }, (err, stdout) => {
        if (err) vmAfter = now() + 60000;
        resolve(err ? null : String(stdout));
      });
    });
  const meminfo = () => {
    if (platform !== 'linux') return null;
    try {
      return read('/proc/meminfo');
    } catch {
      return null;
    }
  };
  return {
    /** How busy the computer is now. Asked more often than once a second, it answers what it last saw. */
    async sample() {
      if (last && now() - lastAt < 900) return last;
      const after = cpuTimes(sys.cpus());
      const cpu = cpuShare(before, after);
      before = after;
      const memory = memoryOf({ platform, total: sys.totalmem(), free: sys.freemem(), vm: await vm(), meminfo: meminfo() });
      last = { cpu: cpu ?? last?.cpu ?? 0, cores: sys.cpus().length, memory };
      lastAt = now();
      history.push({ cpu: last.cpu, memory: memory.total ? memory.used / memory.total : 0 });
      if (history.length > keep) history.splice(0, history.length - keep);
      return last;
    },
    history: () => history.slice(),
  };
}

module.exports = { createMachine, cpuTimes, cpuShare, memoryOf, remoteOf, REMOTE_LINE };
