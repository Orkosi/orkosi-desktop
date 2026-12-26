'use strict';

/**
 * speech.js — dictation: what is said into the microphone, as words for the message box, recognised on this computer
 * and nowhere else. The recogniser is the system's own, reached through a small helper program that speaks one JSON
 * object per line (native/speech-mac/main.swift on a Mac: Apple's Speech framework held to on-device recognition).
 * No sound is recorded, kept or sent anywhere; the app never talks to a speech service.
 *
 * Where there is no helper (Windows and Linux today, or a Mac whose build left it out) `available()` says so and
 * the interface shows no microphone at all: a control for something that does not work is never drawn.
 *
 * The helper answers for its own permissions (it starts itself again "disclaimed", so the system's questions for the
 * microphone and for speech recognition name it and carry its words), and says their state in --check.
 *
 * The helper's lines:  {"type":"check",available,onDevice,authorized,microphone}  (--check)
 *                      {"type":"ready"} {"type":"level","value":0-1} {"type":"partial","text"} {"type":"final","text"}
 *                      {"type":"error","code","message"} {"type":"end"}
 * It stops on the word "stop" on its stdin. A run of the end-to-end tests points ORKOSI_DESKTOP_SPEECH_HELPER at a
 * stand-in that speaks the same lines (test/e2e/speech-stand-in.mjs); `off` says "no recogniser here".
 */

const fs = require('node:fs');
const path = require('node:path');
const { spawn: nodeSpawn } = require('node:child_process');

/** The plain words of each refusal, for the person. */
const WORDS = {
  'no-helper': 'Dictation is not available on this computer yet.',
  'mic-denied': 'The microphone is off for Orkosi. Turn it on in System Settings, Privacy and Security, Microphone.',
  'not-allowed': 'Speech recognition is off for Orkosi. Turn it on in System Settings, Privacy and Security, Speech Recognition.',
  'language-not-supported': 'This computer cannot recognise your language.',
  'on-device-not-supported':
    'Your Mac has no model of your language for recognition on the computer itself. Turn on Dictation for it in System Settings, Keyboard, and try again.',
  'no-microphone': 'No microphone was found on this computer.',
  'recognition-failed': 'The words could not be recognised. Try again.',
  'helper-failed': 'Dictation stopped unexpectedly. Try again.',
};
const wordsOf = (code, message) => WORDS[code] || message || WORDS['helper-failed'];

/**
 * Where the helper program is: beside the app's resources once packaged, in the checkout's native/ folder in
 * development, or the one the environment names (a test's stand-in; `off` for none).
 * @param {{ platform?: string, resourcesPath?: string|null, env?: NodeJS.ProcessEnv, root?: string }} [of]
 * @returns {string|null} the program, or null when this computer has no recogniser the app can use
 */
function helperPath({
  platform = process.platform,
  resourcesPath = null,
  env = process.env,
  root = path.join(__dirname, '..', '..'),
} = {}) {
  const named = env.ORKOSI_DESKTOP_SPEECH_HELPER;
  if (named === 'off') return null;
  if (named) return fs.existsSync(named) ? named : null;
  if (platform !== 'darwin') return null; // Windows and Linux: no helper is built for them yet
  const places = [
    resourcesPath && path.join(resourcesPath, 'speech', 'orkosi-speech'),
    path.join(root, 'native', 'speech-mac', 'out', 'orkosi-speech'),
  ];
  return places.find((p) => p && fs.existsSync(p)) || null;
}

/** The lines of a stream, one JSON object each; a line that is not one is passed over. */
function lineReader(onLine) {
  let rest = '';
  return (chunk) => {
    rest += chunk.toString();
    let at;
    while ((at = rest.indexOf('\n')) >= 0) {
      const line = rest.slice(0, at).trim();
      rest = rest.slice(at + 1);
      if (!line) continue;
      try {
        const parsed = JSON.parse(line);
        if (parsed && typeof parsed === 'object' && typeof parsed.type === 'string') onLine(parsed);
      } catch {
        /* a line of the helper's own logging */
      }
    }
  };
}

/**
 * @param {{ helper?: string|null, standIn?: boolean, spawn?: typeof nodeSpawn, send: (channel: string, payload: any) => void,
 *   env?: NodeJS.ProcessEnv }} of
 * `standIn`: the helper is a test's stand-in, so the system is never asked for the microphone;
 * ORKOSI_DESKTOP_SPEECH_MIC then plays the microphone's state.
 */
function createSpeech({ helper = helperPath(), standIn = false, spawn = nodeSpawn, send, env = process.env }) {
  /** @type {{ id: string, child: import('node:child_process').ChildProcess, ended: boolean, timer: NodeJS.Timeout|null }|null} */
  let current = null;

  // the microphone's state as the helper last said it (it answers for its own permissions; the system asks for the
  // microphone and for speech recognition the first time it listens): granted, not-determined or denied
  let knownMic = 'not-determined';
  const micState = () => (standIn ? env.ORKOSI_DESKTOP_SPEECH_MIC || 'granted' : knownMic);
  const micOf = (check) => (['granted', 'not-determined', 'denied'].includes(check?.microphone) ? check.microphone : 'not-determined');

  /** Asks the helper what it can do for a language; null when it answers nothing usable. */
  const checkOf = (lang) =>
    new Promise((resolve) => {
      let answer = null;
      let child;
      try {
        child = spawn(helper, ['--check', ...(lang ? ['--lang', lang] : [])], { stdio: ['ignore', 'pipe', 'ignore'] });
      } catch {
        resolve(null);
        return;
      }
      const timer = setTimeout(() => {
        child.kill();
        resolve(answer);
      }, 8000);
      child.stdout.on(
        'data',
        lineReader((line) => line.type === 'check' && (answer = line)),
      );
      child.on('error', () => {
        clearTimeout(timer);
        resolve(null);
      });
      child.on('close', () => {
        clearTimeout(timer);
        resolve(answer);
      });
    });

  /**
   * Whether this computer can take dictation, and in which language: the one asked for when it can be recognised
   * here, else the computer's own. `onDevice` false says the words would have to leave the computer, which the app
   * never does: the microphone is shown and says why when pressed.
   * @param {string} [lang] the interface's language (navigator.language)
   */
  async function available(lang) {
    if (!helper) return { available: false, why: WORDS['no-helper'], mic: micState(), lang: null, onDevice: false };
    let check = await checkOf(lang);
    if (!check || !check.available) check = await checkOf(null);
    if (check) knownMic = micOf(check);
    if (!check || !check.available)
      return { available: false, why: WORDS['language-not-supported'], mic: micState(), lang: null, onDevice: false };
    return {
      available: true,
      lang: check.locale || lang || null,
      onDevice: Boolean(check.onDevice),
      why: check.onDevice ? '' : WORDS['on-device-not-supported'],
      mic: micState(),
    };
  }

  const tell = (id, payload) => send('speech:event', { id, ...payload });

  const endOf = (session, error) => {
    if (session.ended) return;
    session.ended = true;
    if (session.timer) clearTimeout(session.timer);
    if (error) tell(session.id, { type: 'error', code: error.code, message: wordsOf(error.code, error.message) });
    tell(session.id, { type: 'end' });
    if (current === session) current = null;
  };

  /**
   * Starts listening for one control of the interface (`id`): a session already open is stopped first, since one
   * microphone hears one thing. A microphone the system has refused is said in words and nothing is started; one
   * not asked for yet is asked for by the system itself as the helper first listens.
   * @param {{ id: string, lang?: string|null }} of
   */
  async function start({ id, lang = null }) {
    if (!helper) throw Object.assign(new Error(WORDS['no-helper']), { code: 'no-helper' });
    if (current) await stop({ id: current.id });
    if (micState() === 'denied') throw Object.assign(new Error(WORDS['mic-denied']), { code: 'mic-denied' });
    knownMic = 'granted'; // (the system's answer is read again at the next check; a refusal comes back as the helper's error)
    const child = spawn(helper, lang ? ['--lang', lang] : [], { stdio: ['pipe', 'pipe', 'ignore'] });
    const session = { id, child, ended: false, timer: null };
    current = session;
    let failed = null;
    child.stdout.on(
      'data',
      lineReader((line) => {
        if (session.ended) return;
        if (line.type === 'end') return endOf(session, null);
        if (line.type === 'error') {
          failed = { code: line.code, message: line.message };
          tell(id, { type: 'error', code: line.code, message: wordsOf(line.code, line.message) });
          return;
        }
        if (line.type === 'level') return tell(id, { type: 'level', value: Math.max(0, Math.min(1, Number(line.value) || 0)) });
        if (line.type === 'partial' || line.type === 'final') return tell(id, { type: line.type, text: String(line.text || '') });
        if (line.type === 'ready') return tell(id, { type: 'ready' });
      }),
    );
    child.on('error', (err) => endOf(session, { code: 'helper-failed', message: err.message }));
    // (an error the helper named was told already; a helper that died without a word is the only new one)
    child.on('close', (code) => endOf(session, !failed && code !== 0 && code !== null ? { code: 'helper-failed' } : null));
    return { id, lang };
  }

  /** Stops listening: the helper is told, gives its last words and ends; one that does not is ended after a moment. */
  async function stop({ id } = {}) {
    const session = current;
    if (!session || (id && session.id !== id)) return false;
    try {
      session.child.stdin.write('stop\n');
      session.child.stdin.end();
    } catch {
      /* already gone */
    }
    if (!session.timer) session.timer = setTimeout(() => !session.ended && session.child.kill(), 4000);
    return true;
  }

  /** At quit: nothing keeps listening. */
  function dispose() {
    if (current) {
      try {
        current.child.kill();
      } catch {
        /* gone */
      }
      current = null;
    }
  }

  return { available, start, stop, dispose, listening: () => (current ? current.id : null) };
}

module.exports = { createSpeech, helperPath, lineReader, WORDS };
