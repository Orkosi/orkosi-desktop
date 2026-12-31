/**
 * model-tools.mjs — stand-ins of the coding tools that keep their terminal, for the model picker's run: each
 * answers its own list of models the way the real one does (read from the real tools on a Mac), records what it
 * was started with, and then waits in its terminal. No subscription is spent.
 *
 *   codex          `--version`; `login status` (the usage meter asks); `app-server` speaks JSON lines: `initialize`, then `model/list` with the shape Codex
 *                  0.180.0 answers; anything else is a session: its arguments go to codex-starts.jsonl
 *   cursor-agent   `--version`; `about` names its plan and `status` its sign-in (the usage meter asks); `--list-models` prints the lines Cursor
 *                  Agent 2026.12.23 prints; anything else is a session: its arguments go to cursor-starts.jsonl
 */
import fs from 'node:fs';
import path from 'node:path';

const CODEX = String.raw`
const fs = require('node:fs');
const path = require('node:path');
const args = process.argv.slice(2);
const notes = path.join(__dirname, '..');
if (args[0] === '--version') {
  console.log('codex-cli 0.180.0 (stand-in)');
  process.exit(0);
}
// the sign-in the usage meter asks for: a status, never a session
if (args.join(' ') === 'login status') {
  console.log('Logged in using ChatGPT');
  process.exit(0);
}
if (args[0] === '--help') {
  console.log('Usage: codex [OPTIONS] [PROMPT]\n  -m, --model <MODEL>  Model the agent should use\n  -c, --config <key=value>');
  process.exit(0);
}
const level = (effort, description) => ({ reasoningEffort: effort, description });
const LEVELS = [
  level('low', 'Fast responses with lighter reasoning'),
  level('medium', 'Balances speed and reasoning depth for everyday tasks'),
  level('high', 'Greater reasoning depth for complex problems'),
  level('xhigh', 'Extra high reasoning depth for complex problems'),
  level('max', 'Maximum reasoning depth for the hardest problems'),
];
const MODELS = [
  { id: 'gpt-6.3-astra', model: 'gpt-6.3-astra', displayName: 'GPT-6.3-Astra', description: 'Our most capable and intuitive model.', hidden: false, supportedReasoningEfforts: LEVELS, defaultReasoningEffort: 'medium', isDefault: true },
  { id: 'gpt-6.2-sol', model: 'gpt-6.2-sol', displayName: 'GPT-6.2-Sol', description: 'Fast, go-to model for coding and everyday work.', hidden: false, supportedReasoningEfforts: LEVELS.slice(0, 3), defaultReasoningEffort: 'low' },
  { id: 'gpt-6-luna', model: 'gpt-6-luna', displayName: 'GPT-6-Luna', description: 'Fast and affordable model for easier tasks.', hidden: false, supportedReasoningEfforts: LEVELS.slice(0, 2) },
  { id: 'codex-auto-review', model: 'codex-auto-review', displayName: 'Codex Auto Review', hidden: true, supportedReasoningEfforts: [] },
];
if (args[0] === 'app-server') {
  let rest = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => {
    rest += chunk;
    let at;
    while ((at = rest.indexOf('\n')) >= 0) {
      const line = rest.slice(0, at).trim();
      rest = rest.slice(at + 1);
      if (!line) continue;
      const m = JSON.parse(line);
      if (m.method === 'initialize') process.stdout.write(JSON.stringify({ id: m.id, result: { userAgent: 'stand-in/0.180.0', codexHome: notes, platformOs: 'macos' } }) + '\n');
      else if (m.method === 'model/list') process.stdout.write(JSON.stringify({ id: m.id, result: { data: MODELS, nextCursor: null } }) + '\n');
      else if (m.id !== undefined) process.stdout.write(JSON.stringify({ id: m.id, error: { code: -32601, message: 'unknown method' } }) + '\n');
    }
  });
  process.stdin.on('end', () => process.exit(0));
  return;
}
fs.appendFileSync(path.join(notes, 'codex-starts.jsonl'), JSON.stringify({ args, cwd: process.cwd() }) + '\n');
console.log('STAND-IN CODEX ready');
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => process.stdout.write('typed: ' + chunk));
process.stdin.on('end', () => process.exit(0));
`;

const CURSOR = `#!/bin/sh
if [ "$1" = "--version" ]; then echo "2026.12.23 (stand-in)"; exit 0; fi
if [ "$1" = "about" ]; then printf 'About Cursor CLI\\n\\nCLI Version         2026.12.23\\nModel               Auto\\nSubscription Tier   Pro\\nOS                  darwin\\n'; exit 0; fi
if [ "$1" = "status" ]; then echo '{"status":"authenticated","isAuthenticated":true,"hasAccessToken":true}'; exit 0; fi
if [ "$1" = "--help" ]; then echo "Usage: agent [options] [command] [prompt...]"; echo "  --model <model>  Model to use"; echo "  --list-models    List available models and exit"; exit 0; fi
if [ "$1" = "--list-models" ]; then
cat <<'EOF'
Available models

auto - Auto (current, default)
gpt-5.3-codex-low - Codex 5.3 Low
gpt-5.3-codex-low-fast - Codex 5.3 Low Fast
gpt-5.3-codex - Codex 5.3
gpt-5.3-codex-fast - Codex 5.3 Fast
gpt-5.3-codex-high - Codex 5.3 High
gpt-5.3-codex-high-fast - Codex 5.3 High Fast
gpt-5.3-codex-xhigh - Codex 5.3 Extra High
gpt-5.3-codex-xhigh-fast - Codex 5.3 Extra High Fast
gpt-5.2 - GPT-5.2
composer-2.5 - Composer 2.5
claude-sonnet-5-thinking-high - Claude Sonnet 5 1M Thinking
EOF
exit 0
fi
N="$(dirname "$0")/../cursor-starts.jsonl"
printf '{"args":[' >> "$N"; first=1
for a in "$@"; do
  if [ $first = 1 ]; then first=0; else printf ',' >> "$N"; fi
  printf '"%s"' "$(printf '%s' "$a" | sed 's/\\\\/\\\\\\\\/g; s/"/\\\\"/g')" >> "$N"
done
printf '],"cwd":%s}\\n' "$(node -e 'process.stdout.write(JSON.stringify(process.cwd()))')" >> "$N"
echo "STAND-IN CURSOR AGENT ready"
cat
`;

/** Writes both stand-ins into `bin`, run by the node that runs the tests (Codex) and by sh (Cursor Agent). */
export function writeModelTools(bin) {
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'codex.cjs'), CODEX);
  fs.writeFileSync(path.join(bin, 'codex'), `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/codex.cjs" "$@"\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'cursor-agent'), CURSOR, { mode: 0o755 });
}

/** What each stand-in was started with, in order. */
export function modelToolStarts(bin) {
  const read = (file) => {
    try {
      return fs
        .readFileSync(path.join(bin, '..', file), 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line));
    } catch {
      return [];
    }
  };
  return { codex: read('codex-starts.jsonl'), cursor: read('cursor-starts.jsonl') };
}
