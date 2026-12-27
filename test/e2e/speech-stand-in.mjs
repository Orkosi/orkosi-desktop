/**
 * speech-stand-in.mjs — a stand-in of the dictation helper (native/speech-mac/main.swift) for the end-to-end tests:
 * a program that speaks the same lines (one JSON object per line) without a microphone, so a run asks the system
 * for nothing and works on every computer. ORKOSI_DESKTOP_SPEECH_HELPER names it to the app.
 *
 *   --check              {"type":"check",available,onDevice,locale,authorized}
 *   --lang <l>           ready; a level ten times a second; "Add the" → "Add the opening" → "Add the opening hours"
 *                        (final); then "to the home" → "to the home page" (partial) until "stop" on stdin, which
 *                        settles them as final and ends
 * A file `speech-fail` beside the program makes the next start answer "no microphone" instead; every start is
 * written to `speech-starts.jsonl` beside it.
 */
import fs from 'node:fs';
import path from 'node:path';

const SOURCE = String.raw`
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
const after = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : null);
const say = (obj) => process.stdout.write(JSON.stringify(obj) + '\n');
const lang = after('--lang') || 'en-PT';
if (args.includes('--check')) {
  say({ type: 'check', available: true, onDevice: true, locale: lang, authorized: 'authorized' });
  process.exit(0);
}
fs.appendFileSync(path.join(__dirname, 'speech-starts.jsonl'), JSON.stringify({ args, at: Date.now() }) + '\n');
if (fs.existsSync(path.join(__dirname, 'speech-fail'))) {
  say({ type: 'error', code: 'no-microphone', message: 'none here' });
  say({ type: 'end' });
  process.exit(0);
}
say({ type: 'ready' });
let partial = '';
const steps = [
  [300, () => say({ type: 'partial', text: (partial = 'Add the') })],
  [600, () => say({ type: 'partial', text: (partial = 'Add the opening') })],
  [900, () => { partial = ''; say({ type: 'final', text: 'Add the opening hours' }); }],
  [1300, () => say({ type: 'partial', text: (partial = 'to the home') })],
  [1600, () => say({ type: 'partial', text: (partial = 'to the home page') })],
];
const timers = steps.map(([ms, fn]) => setTimeout(fn, ms));
let n = 0;
const level = setInterval(() => { n += 1; say({ type: 'level', value: Math.round((0.5 + 0.45 * Math.sin(n / 2)) * 100) / 100 }); }, 100);
let ended = false;
const end = () => {
  if (ended) return;
  ended = true;
  timers.forEach(clearTimeout);
  clearInterval(level);
  if (partial) say({ type: 'final', text: partial });
  say({ type: 'end' });
  process.exit(0);
};
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => { if (/\bstop\b/.test(chunk)) end(); });
process.stdin.on('end', end);
process.on('SIGTERM', end);
`;

/** Writes the stand-in into `dir` and answers the program the app is to be pointed at. */
export function writeSpeechStandIn(dir) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'orkosi-speech.cjs'), SOURCE);
  const program = path.join(dir, 'orkosi-speech');
  fs.writeFileSync(program, `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/orkosi-speech.cjs" "$@"\n`, { mode: 0o755 });
  return program;
}

/** How the stand-in was started each time. */
export function speechStarts(dir) {
  try {
    return fs
      .readFileSync(path.join(dir, 'speech-starts.jsonl'), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } catch {
    return [];
  }
}
