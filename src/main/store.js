'use strict';

/**
 * store.js — what the app remembers on this computer: settings and workspaces as JSON in the app's data folder,
 * and the workspace keys encrypted by the operating system's keychain (Electron safeStorage).
 *
 * The folder and the cipher are passed in, so the tests run it without Electron.
 */

const fs = require('node:fs');
const path = require('node:path');

const DEFAULTS = Object.freeze({
  environment: 'production',
  customOrigin: '',
  workspaceRoot: '',
  defaultAgent: '',
  tab: 'orkosi',
  window: null,
  workspaces: [],
});

/**
 * @param {{ dir: string, cipher?: { available(): boolean, encrypt(text: string): Buffer, decrypt(buf: Buffer): string } }} opts
 */
function createStore({ dir, cipher }) {
  const settingsFile = path.join(dir, 'settings.json');
  const secretsFile = path.join(dir, 'secrets.json');

  const readJson = (file, fallback) => {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return fallback;
    }
  };
  /** Written beside the file and renamed over it, so a crash never leaves half a file. */
  const writeJson = (file, value) => {
    const tmp = `${file}.${process.pid}.tmp`;
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(tmp, JSON.stringify(value, null, 2), { mode: 0o600 });
      fs.renameSync(tmp, file);
    } catch (error) {
      try {
        fs.unlinkSync(tmp);
      } catch {
        /* The write may have failed before opening the file. */
      }
      if (['ENOSPC', 'EDQUOT'].includes(error.code))
        throw Object.assign(new Error('Orkosi could not save your changes. Free some disk space and try again.'), { code: error.code });
      throw error;
    }
  };

  let settings = { ...DEFAULTS, ...readJson(settingsFile, {}) };

  const setSecret = (name, value) => {
    const all = readJson(secretsFile, {});
    if (value == null || value === '') delete all[name];
    else if (cipher?.available()) all[name] = { enc: cipher.encrypt(String(value)).toString('base64') };
    else all[name] = { plain: String(value) };
    writeJson(secretsFile, all);
  };

  return {
    get: (key) => settings[key],
    all: () => ({ ...settings }),
    set(patch) {
      const next = { ...settings, ...patch };
      writeJson(settingsFile, next);
      settings = next;
      return { ...settings };
    },

    /** @returns {string|null} the secret, or null when there is none or it cannot be read on this computer */
    secret(name) {
      const entry = readJson(secretsFile, {})[name];
      if (!entry) return null;
      try {
        if (entry.enc) return cipher?.available() ? cipher.decrypt(Buffer.from(entry.enc, 'base64')) : null;
        if (entry.plain) {
          // (kept as it was while this computer had no keychain: encrypted from the first read with one; when that
          // cannot be done just now, a keychain that refuses or a folder that cannot be written, the key is still read)
          try {
            if (cipher?.available()) setSecret(name, String(entry.plain));
          } catch {
            /* kept as it was: the next read tries again */
          }
          return String(entry.plain);
        }
      } catch {
        /* a keychain that changed: the person connects again */
      }
      return null;
    },
    /** Whether a secret is encrypted by the system's keychain here; without one it is kept in a file only the person can read. */
    encrypts() {
      return Boolean(cipher?.available());
    },
    setSecret,
  };
}

module.exports = { createStore, DEFAULTS };
