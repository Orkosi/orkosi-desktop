'use strict';

/**
 * diagnostics.js — what the app keeps for the day something breaks, all of it on this computer and none of it sent
 * unless the person sends it:
 *
 *   the log           `logs/app.log` in the app's data folder (src/daemon/log-file.js: a size cap, rotated): the
 *                     errors of the main process, of the window (said over `diag:log`) and the moments the window
 *                     or a helper process stopped. The terminals' own process writes `logs/terminals.log` beside it.
 *   a crash           the window's process gone: written down, the window opened again, and a quiet notice offers
 *                     the export (CrashNotice.jsx) until it is put away.
 *   the export        one zip (zip.js) the person saves and sends to support: the app's version and system, the two
 *                     logs, the settings as an allowlist of switches, and the last crash. Everything in it goes
 *                     through diagnostics-redact.js, and the log lines were redacted as they were written as well.
 *   sending           "Send crash reports to Orkosi": a switch, off until the person turns it on, that posts the same
 *                     redacted report to a route of the service. The service has no such route yet, so SEND_ROUTE is
 *                     null and Settings does not show the switch.
 */

const fs = require('node:fs');
const path = require('node:path');
const { createLogFile } = require('../daemon/log-file');
const { redact, redactSettings } = require('./diagnostics-redact');
const { zipOf } = require('./zip');

/** The route of the service a crash report would be posted to. None exists yet (docs/api/ROUTES.md of the website). */
const SEND_ROUTE = null;
const MOST_STACK_LINES = 14;
const MOST_LOG_IN_REPORT = 64 * 1024;
const WINDOW_LINES_A_MINUTE = 60;

/** An error (or anything thrown) as the two strings the log keeps. */
function describe(err) {
  if (err instanceof Error) {
    const stack = typeof err.stack === 'string' ? err.stack.split('\n').slice(0, MOST_STACK_LINES).join('\n') : null;
    return { message: err.message || String(err), stack, code: typeof err.code === 'string' ? err.code : undefined };
  }
  if (err && typeof err === 'object') {
    try {
      return { message: JSON.stringify(err).slice(0, 2000), stack: null };
    } catch {
      return { message: String(err), stack: null };
    }
  }
  return { message: String(err), stack: null };
}

const README = `Orkosi for desktop: diagnostics

This folder was exported from the app's Settings (Diagnostics) to help find out what went wrong.

  about.json          the version of the app, the system it runs on, how long it had been open
  crash.json          the last time the window stopped working, when there was one
  settings.json       the app's switches and choices (light or dark, which tool starts first, ...)
  logs/app.log        errors of the app and of its window, newest at the end (older parts: app.1.log, ...)
  logs/terminals.log  errors of the process that owns the terminals

What is NOT in here: no key, token or password, no sign-in of a coding tool, no e-mail address, no message of a
chat, no text of a file of your folders, no name of a folder or task. Addresses lost their query, and your home
folder is written as ~. The lines were cleaned when they were written and again when this file was made.
`;

/**
 * @param {{ dir: string, version: string, platform: string, arch: string, packaged?: boolean, versions?: Record<string, string>,
 *   home?: string|null, store: { get: (k: string) => any, set: (patch: object) => any, all: () => Record<string, any> },
 *   about?: () => Record<string, any>, now?: () => Date, maxBytes?: number, keep?: number }} deps
 *   `dir`: the app's data folder; `about`: more facts for about.json (the stage, the locale); `store`: the settings
 */
function createDiagnostics({
  dir,
  version,
  platform,
  arch,
  packaged = false,
  versions = {},
  home = null,
  store,
  about = () => ({}),
  now = () => new Date(),
  maxBytes,
  keep,
}) {
  const folder = path.join(dir, 'logs');
  const clean = (text) => redact(text, { home });
  const log = createLogFile({ dir: folder, name: 'app', now, clean, ...(maxBytes ? { maxBytes } : {}), ...(keep ? { keep } : {}) });
  const terminals = createLogFile({ dir: folder, name: 'terminals', now, clean });
  const started = now().getTime();
  let windowLines = { minute: 0, count: 0 };

  /** @param {'info'|'warn'|'error'} level @param {string} source @param {string} message @param {object} [detail] */
  const write = (level, source, message, detail = undefined) =>
    log.write({ level, source, message: String(message).slice(0, 4000), ...(detail ? { detail } : {}) });
  /** An error as a line: its message, the top of its stack, what kind of error it was. */
  const error = (source, err, more = {}) => {
    const { message, stack, code } = describe(err);
    return write('error', source, message, { ...(stack ? { stack } : {}), ...(code ? { code } : {}), ...more });
  };

  const crashKept = () => {
    const kept = store.get('lastCrash');
    return kept && typeof kept === 'object' && typeof kept.at === 'string' ? kept : null;
  };

  const aboutNow = () => ({
    app: 'Orkosi for desktop',
    version,
    packaged,
    platform,
    arch,
    electron: versions.electron || null,
    chrome: versions.chrome || null,
    node: versions.node || null,
    openSeconds: Math.round((now().getTime() - started) / 1000),
    exportedAt: now().toISOString(),
    ...about(),
  });

  /** What the zip holds, each entry already redacted. */
  const entries = () => {
    const at = now();
    const json = (value) => clean(JSON.stringify(value, null, 2));
    const list = [
      { name: 'README.txt', data: README, at },
      { name: 'about.json', data: json(aboutNow()), at },
      { name: 'settings.json', data: json(redactSettings(store.all(), { home })), at },
      { name: 'logs/app.log', data: clean(log.read()), at },
    ];
    if (terminals.files().length) list.push({ name: 'logs/terminals.log', data: clean(terminals.read()), at });
    const crash = crashKept();
    if (crash) list.push({ name: 'crash.json', data: json(crash), at });
    return list;
  };

  return {
    log: write,
    error,
    /** Where the log is, for "Show the folder". */
    folder,
    file: log.file,
    /**
     * The window's process is gone, or a helper's: written down and kept as the last crash, so the window that
     * opens again can offer the export. @param {{ kind: string, reason?: string, exitCode?: number }} what
     */
    crashed({ kind, reason = 'unknown', exitCode = null }) {
      write('error', 'app', kind === 'window' ? 'The window stopped working.' : `A helper process ended: ${kind}.`, {
        kind,
        reason,
        exitCode,
      });
      if (kind === 'window') store.set({ lastCrash: { at: now().toISOString(), kind, reason, exitCode, seen: false } });
    },
    /** The notice of the last crash was put away. */
    dismissCrash() {
      const crash = crashKept();
      if (crash && !crash.seen) store.set({ lastCrash: { ...crash, seen: true } });
    },
    /** What the window says of the log: the lines from its own errors, at most sixty a minute. */
    fromWindow({ level, message, stack, kind } = {}) {
      const minute = Math.floor(now().getTime() / 60000);
      if (windowLines.minute !== minute) windowLines = { minute, count: 0 };
      windowLines.count += 1;
      if (windowLines.count > WINDOW_LINES_A_MINUTE) {
        if (windowLines.count === WINDOW_LINES_A_MINUTE + 1) write('warn', 'window', 'More errors this minute were not written.');
        return false;
      }
      const which = ['info', 'warn', 'error'].includes(level) ? level : 'error';
      const detail = {};
      if (typeof stack === 'string' && stack) detail.stack = stack.split('\n').slice(0, MOST_STACK_LINES).join('\n');
      if (typeof kind === 'string' && kind) detail.kind = kind.slice(0, 40);
      return write(which, 'window', typeof message === 'string' && message ? message : 'An error without a message', detail);
    },
    /** What Settings and the notice show. */
    state() {
      const crash = crashKept();
      const last = log.last();
      return {
        folder,
        bytes: log.size() + terminals.size(),
        files: log.files().length + terminals.files().length,
        last: last ? { at: last.at, level: last.level, source: last.source, message: last.message } : null,
        crash: crash && !crash.seen ? { at: crash.at, reason: crash.reason } : null,
        lastCrashAt: crash ? crash.at : null,
        sendRoute: SEND_ROUTE,
        crashReports: store.get('crashReports') === true,
      };
    },
    entries,
    /** The zip written to `file`. @returns {{ file: string, bytes: number, entries: string[] }} */
    exportTo(file) {
      const list = entries();
      const zip = zipOf(list);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, zip);
      return { file, bytes: zip.length, entries: list.map((e) => e.name) };
    },
    /** The same facts as one object, for the route of the service (when there is one). */
    report() {
      return JSON.parse(
        clean(
          JSON.stringify({
            about: aboutNow(),
            crash: crashKept(),
            settings: redactSettings(store.all(), { home }),
            log: log.read(MOST_LOG_IN_REPORT),
          }),
        ),
      );
    },
    /**
     * Posts the report when the person turned the switch on and the service has the route; answers whether it did.
     * @param {{ post: (route: string, body: object) => Promise<any> }} deps
     */
    async send({ post }) {
      if (!SEND_ROUTE || store.get('crashReports') !== true) return false;
      await post(SEND_ROUTE, this.report());
      return true;
    },
    /** Both logs emptied. */
    clear() {
      log.clear();
      terminals.clear();
    },
    /**
     * The app's processes watched: an uncaught error of the main process, the window's process gone (then the window
     * opened again), a helper process gone, the start and the end. Plain emitters, so a test can play them.
     * @param {{ proc: any, app: any, contents: any, reload: () => void, wait?: (fn: () => void, ms: number) => any }} deps
     */
    attach({ proc, app, contents, reload, wait = setTimeout }) {
      write('info', 'app', `Orkosi for desktop ${version} started.`, { platform, arch });
      proc.on('uncaughtException', (err) => error('app', err, { kind: 'uncaught' }));
      proc.on('unhandledRejection', (reason) => error('app', reason, { kind: 'rejection' }));
      contents.on('render-process-gone', (_event, details) => {
        const reason = details?.reason || 'unknown';
        if (reason === 'clean-exit') return;
        this.crashed({ kind: 'window', reason, exitCode: details?.exitCode ?? null });
        wait(reload, 300);
      });
      app.on('child-process-gone', (_event, details) => {
        if (!details || details.reason === 'clean-exit') return;
        this.crashed({ kind: details.type || details.name || 'helper', reason: details.reason, exitCode: details.exitCode ?? null });
      });
      app.on('will-quit', () => write('info', 'app', 'Quit.'));
    },
  };
}

module.exports = { createDiagnostics, describe, SEND_ROUTE, README, WINDOW_LINES_A_MINUTE };
