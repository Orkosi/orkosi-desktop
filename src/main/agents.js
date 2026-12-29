'use strict';

const { providerMessage } = require('./ui-guidance');

/**
 * agents.js — the coding tools a person may already have on this computer, and how each is started in a workspace.
 *
 * The app starts the tool's own program in a terminal, in the task's folder, exactly as the person would by hand.
 * It is the person's tool and the person's sign-in: this app never reads, stores or forwards that sign-in, and a
 * tool that is not signed in asks for it in its own terminal.
 *
 * Every tool gets the same short first message, which points at the brief the app wrote into the folder
 * (`.orkosi/TASK.md`): one line with no quoting trouble, whatever the task says.
 */

const { execFile } = require('node:child_process');
const { which } = require('./shell-env');
const { findKnown } = require('./tool-places');

const BRIEF_FILE = '.orkosi/TASK.md';
const FIRST_MESSAGE = `Read ${BRIEF_FILE} and build the task it describes, in this folder. Commit your work on the current branch when it is done. Do not push: the Orkosi app sends the branch back.`;

// How a tool takes its first message when it starts.
const asWord = ({ message }) => (message ? [message] : []); // the message itself
const afterDashes = ({ message }) => (message ? ['--', message] : []); // after "--", so it is never read as an option
const withFlag =
  (flag) =>
  ({ message }) =>
    message ? [flag, message] : [];
/**
 * `draft`: how a tool is run once, without a conversation, to write a few words (draft-text.js). What it is asked
 * comes on its standard input. It gets no tools, no hooks and no servers: the change it reads is data. The options
 * are the ones Orca starts it with (src/shared/source-control/ai/generation/commit-message-agent-specs-primary.ts,
 * src/shared/text-generation/launch/claude-background-run-isolation.ts).
 */
const CLAUDE_DRAFT = {
  args: ({ managed = false } = {}) => [
    '-p',
    '--no-session-persistence',
    '--output-format',
    'text',
    '--model',
    'sonnet',
    '--tools',
    '',
    ...(managed ? ['--disallowedTools', 'mcp__*'] : []),
    '--permission-mode',
    'dontAsk',
    ...(managed ? [] : ['--strict-mcp-config']),
    '--settings',
    '{"disableAllHooks":true}',
  ],
  managed: /cannot use --strict-mcp-config when an enterprise MCP config is present/,
};
const CODEX_ALONE = ['-c', 'features.plugins=false', '-c', 'features.apps=false'];
const CODEX_DRAFT = {
  args: () => ['exec', '--ephemeral', '--skip-git-repo-check', '-s', 'read-only', '-c', 'model_reasoning_effort=low', ...CODEX_ALONE],
  // Codex has no option that leaves every server out: it is asked for their names, and each is switched off. Only
  // the names are kept of what it answers.
  async serversOff(run) {
    const { code, stdout } = await run([...CODEX_ALONE, 'mcp', 'list', '--json']);
    let names = null;
    try {
      if (code === 0) names = JSON.parse(stdout).map((server) => String(server.name));
    } catch {
      /* said below */
    }
    if (!names) throw new Error('Codex did not say which servers it has, so it was not started. Update it, then try again.');
    return names.length ? ['-c', `mcp_servers={${names.map((name) => `${JSON.stringify(name)}={enabled=false}`).join(',')}}`] : [];
  },
};

const typedIn = () => []; // no way to give it one: the message is typed once the tool's screen has come to rest

/**
 * The model a conversation starts with, as the person chose it in the message box (tool-models.js lists what each
 * tool offers). Only a plain name is ever passed on; a tool that was given none starts as it is set up itself.
 */
const MODEL_NAME = /^[\w.[\]:/-]{1,80}$/;
const modelArg = (model) => (typeof model === 'string' && MODEL_NAME.test(model) ? model : null);
const effortArg = (effort) => (typeof effort === 'string' && /^[a-z]{2,12}$/.test(effort) ? effort : null);

/**
 * One more tool, in a line: `how.args` is how it takes its first message (none: typed in), `how.pre` what its
 * command needs before anything else. They show in Settings once they are on the computer.
 */
const more = (id, name, bin, by, docs, how = {}) => ({
  id,
  name,
  bin,
  by,
  docs,
  install: {},
  more: true,
  pre: how.pre || [],
  typed: !how.args,
  args: how.args || typedIn,
});

/**
 * The other coding tools this app starts. Which program each is and how it takes a first message is as the list in
 * Orca's source has it; none of them was run here, so each is started plainly: no "continue the last
 * conversation", and its state is read from its screen.
 *
 * The list is adapted from Orca (https://github.com/stablyai/orca:
 * src/shared/agent-launch/catalog/tui-agent-config.ts).
 *
 * MIT License
 *
 * Copyright (c) 2026 Lovecast Inc.
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 * documentation files (the "Software"), to deal in the Software without restriction, including without limitation
 * the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
 * to permit persons to whom the Software is furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all copies or substantial portions of
 * the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO
 * THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
 * CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
 * DEALINGS IN THE SOFTWARE.
 */
const MORE = [
  more('copilot', 'GitHub Copilot CLI', 'copilot', 'GitHub', 'https://docs.github.com/en/copilot/how-tos/set-up/install-copilot-cli', {
    args: withFlag('-i'), // -i keeps the session open; --prompt would end it with the answer
  }),
  more('grok', 'Grok', 'grok', 'xAI', 'https://x.ai/cli', { args: afterDashes }),
  more('amp', 'Amp', 'amp', 'Sourcegraph', 'https://ampcode.com/manual#install'),
  more('aider', 'Aider', 'aider', 'Aider', 'https://aider.chat/docs/'),
  more('goose', 'Goose', 'goose', 'Block', 'https://goose-docs.ai/docs/quickstart/'),
  more('droid', 'Droid', 'droid', 'Factory', 'https://docs.factory.ai/cli/getting-started/quickstart', { args: asWord }),
  more('qwen', 'Qwen Code', 'qwen', 'Qwen', 'https://github.com/QwenLM/qwen-code'),
  more('kiro', 'Kiro', 'kiro-cli', 'Kiro', 'https://kiro.dev/docs/cli/', { pre: ['chat', '--tui'] }),
  more('auggie', 'Auggie', 'auggie', 'Augment Code', 'https://docs.augmentcode.com/cli/overview'),
  more('cline', 'Cline', 'cline', 'Cline', 'https://docs.cline.bot/cline-cli/overview'),
  more('crush', 'Crush', 'crush', 'Charm', 'https://github.com/charmbracelet/crush'),
  more('kilo', 'Kilo Code', 'kilo', 'Kilo', 'https://kilo.ai/docs/cli'),
  more('pi', 'Pi', 'pi', 'Pi', 'https://pi.dev', { args: asWord }),
  more('antigravity', 'Antigravity', 'agy', 'Google', 'https://antigravity.google/docs/getting-started?tab=cli', {
    args: withFlag('--prompt-interactive'),
  }),
  more('qoder', 'Qoder CLI', 'qodercli', 'Qoder', 'https://docs.qoder.com/cli/overview', { args: withFlag('--prompt-interactive') }),
  more('kimi', 'Kimi Code', 'kimi', 'Moonshot AI', 'https://www.kimi.com/code/docs/en/kimi-code-cli/getting-started.html'),
  more('vibe', 'Mistral Vibe', 'vibe', 'Mistral AI', 'https://github.com/mistralai/mistral-vibe'),
  more('continue', 'Continue', 'cn', 'Continue', 'https://docs.continue.dev/cli/quickstart'),
  more('codebuff', 'Codebuff', 'codebuff', 'Codebuff', 'https://www.codebuff.com/docs/help/quick-start'),
  more('codebuddy', 'CodeBuddy', 'codebuddy', 'Tencent', 'https://www.codebuddy.ai/cli', { args: afterDashes }),
  more('devin', 'Devin', 'devin', 'Cognition', 'https://devin.ai/cli', { args: afterDashes }),
  more('rovo', 'Rovo Dev', 'acli', 'Atlassian', 'https://support.atlassian.com/rovo/docs/install-and-run-rovo-dev-cli-on-your-device/', {
    pre: ['rovodev', 'run'],
  }),
  more('openclaw', 'OpenClaw', 'openclaw', 'OpenClaw', 'https://github.com/openclaw/openclaw'),
];

/**
 * `args(ctx)` → the arguments of an interactive session. `ctx.message` is the first message (null: none),
 * `ctx.mcpConfig` the file that connects the tool to Orkosi (null: not connected).
 */
const AGENTS = Object.freeze([
  {
    id: 'claude',
    name: 'Claude Code',
    bin: 'claude',
    by: 'Anthropic',
    install: {
      darwin: 'curl -fsSL https://claude.ai/install.sh | bash',
      linux: 'curl -fsSL https://claude.ai/install.sh | bash',
      win32: 'irm https://claude.ai/install.ps1 | iex',
    },
    docs: 'https://code.claude.com/docs/en/setup',
    // --continue: the most recent conversation of this folder (claude --help)
    // --resume <id>: that conversation; --continue: the most recent one of this folder (claude --help).
    // The message comes after "--": --mcp-config takes several values and would take the message for one.
    // --fork-session (with --resume): the conversation goes on as a new one of its own, the first left as it was
    args: ({ message, mcpConfig, settings, resume, sessionId, fork }) => [
      ...(mcpConfig ? ['--mcp-config', mcpConfig] : []),
      ...(settings ? ['--settings', settings] : []),
      ...(resume ? (sessionId ? [...(fork ? ['--fork-session'] : []), '--resume', sessionId] : ['--continue']) : []),
      ...(message ? ['--', message] : []),
    ],
    canResume: true,
    // a conversation of its own can be continued as a new one (a fork), by its own flag
    canFork: true,
    // its conversation can be shown as a chat: it names the file it writes it to (transcript.js)
    canChat: true,
    // on another computer too: its file there is read through the person's own ssh (remote-chat.js)
    remoteChat: true,
    // it can also be talked to without a terminal: its own stream of JSON lines (direct-chat.js)
    direct: true,
    draft: CLAUDE_DRAFT,
  },
  {
    id: 'codex',
    name: 'Codex',
    bin: 'codex',
    by: 'OpenAI',
    install: { darwin: 'npm install -g @openai/codex', linux: 'npm install -g @openai/codex', win32: 'npm install -g @openai/codex' },
    docs: 'https://developers.openai.com/codex/cli',
    env: ({ key }) => (key ? { ORKOSI_API_KEY: key } : {}),
    // notify: the program Codex runs when a turn is finished, with the event as its last argument
    // -m: the model (codex --help); model_reasoning_effort and service_tier: how hard it thinks and its fast
    // tier, its own configuration keys (its configuration reference)
    args: ({ message, mcpUrl, key, hookScript, resume, chosen, model, effort, fast }) => [
      ...(mcpUrl && key
        ? ['-c', `mcp_servers.orkosi.url="${mcpUrl}"`, '-c', 'mcp_servers.orkosi.bearer_token_env_var="ORKOSI_API_KEY"']
        : []),
      ...(hookScript ? ['-c', `notify=["sh", ${JSON.stringify(hookScript)}]`] : []),
      ...(modelArg(model) ? ['-m', modelArg(model)] : []),
      ...(effortArg(effort) ? ['-c', `model_reasoning_effort=${effortArg(effort)}`] : []),
      ...(fast === true ? ['-c', 'service_tier="fast"'] : []),
      // `codex resume --last`: the most recent conversation of this folder, without the picker;
      // `codex resume <id>`: the one the person chose from the earlier conversations
      ...(resume ? ['resume', chosen || '--last'] : []),
      ...(message ? ['--', message] : []),
    ],
    canResume: true,
    // its conversation can be shown as a chat: the session file it writes is found (transcript-codex.js)
    canChat: true,
    remoteChat: true,
    draft: CODEX_DRAFT,
  },
  {
    id: 'gemini',
    name: 'Gemini CLI',
    bin: 'gemini',
    by: 'Google',
    install: {
      darwin: 'npm install -g @google/gemini-cli',
      linux: 'npm install -g @google/gemini-cli',
      win32: 'npm install -g @google/gemini-cli',
    },
    docs: 'https://github.com/google-gemini/gemini-cli',
    // --resume with no value: the latest conversation of this project; -m: the model (its documentation)
    args: ({ message, resume, model, chosen }) => [
      ...(modelArg(model) ? ['-m', modelArg(model)] : []),
      ...(resume ? ['--resume', ...(chosen ? [chosen] : [])] : []),
      ...(message ? ['--prompt-interactive', message] : []),
    ],
    canResume: true,
    // its conversation can be shown as a chat: the session file it writes is found (transcript-gemini.js)
    canChat: true,
    remoteChat: true,
  },
  {
    id: 'cursor',
    name: 'Cursor Agent',
    bin: 'cursor-agent',
    by: 'Cursor',
    install: { darwin: 'curl https://cursor.com/install -fsS | bash', linux: 'curl https://cursor.com/install -fsS | bash' },
    docs: 'https://cursor.com/cli',
    // --continue: the previous conversation; --model: one id of its own list, which names the level and whether
    // it is the fast one (cursor-agent --help, --list-models)
    args: ({ message, resume, model, chosen }) => [
      ...(modelArg(model) ? ['--model', modelArg(model)] : []),
      ...(resume ? (chosen ? ['--resume', chosen] : ['--continue']) : []),
      ...(message ? ['--', message] : []),
    ],
    canResume: true,
    // its conversation can be shown as a chat: the store it writes is found (transcript-cursor.js); on another
    // computer that store stays there (a database, not a file of lines), so only its terminal is shown
    canChat: true,
  },
  {
    id: 'opencode',
    name: 'opencode',
    bin: 'opencode',
    by: 'opencode',
    install: {
      darwin: 'curl -fsSL https://opencode.ai/install | bash',
      linux: 'curl -fsSL https://opencode.ai/install | bash',
      win32: 'npm install -g opencode-ai',
    },
    docs: 'https://opencode.ai/docs',
    // --continue: the last conversation; --model provider/model (opencode.ai/docs/cli)
    args: ({ message, resume, model, chosen }) => [
      ...(modelArg(model) ? ['--model', modelArg(model)] : []),
      ...(resume ? (chosen ? ['--session', chosen] : ['--continue']) : []),
      ...(message ? ['--prompt', message] : []),
    ],
    canResume: true,
    // its conversation can be shown as a chat: its session is found in its database (transcript-opencode.js);
    // on another computer that database stays there, so only its terminal is shown
    canChat: true,
  },
  ...MORE,
]);

const agentById = (id) => AGENTS.find((a) => a.id === id) || null;

/** The editors a folder can be opened in, by the command each installs. */
const EDITORS = Object.freeze([
  { id: 'code', name: 'VS Code', bin: 'code' },
  { id: 'cursor', name: 'Cursor', bin: 'cursor' },
  { id: 'zed', name: 'Zed', bin: 'zed' },
  { id: 'windsurf', name: 'Windsurf', bin: 'windsurf' },
  { id: 'subl', name: 'Sublime Text', bin: 'subl' },
]);

/** @param {string} searchPath @returns {{ id: string, name: string, path: string }[]} */
const detectEditors = (searchPath) =>
  EDITORS.map((e) => ({ id: e.id, name: e.name, path: which(e.bin, searchPath) })).filter((e) => e.path);

/** The version line a tool prints, or null when it does not answer in time. */
function versionOf(file, env) {
  return new Promise((resolve) => {
    execFile(file, ['--version'], { timeout: 8000, env, encoding: 'utf8', shell: process.platform === 'win32' }, (err, stdout) => {
      const line = String(stdout || '')
        .split('\n')
        .map((l) => l.trim())
        .find(Boolean);
      resolve(err && !line ? null : (line || '').slice(0, 60) || null);
    });
  });
}

/**
 * Which tools are on this computer: on the PATH first, else in the places their installers use (tool-places.js).
 * The path found here is the one the tool is started from and asked for its models with.
 * @param {{ searchPath: string, env?: NodeJS.ProcessEnv, platform?: string, home?: string, files?: typeof fs, places?: boolean }} opts
 *   `home`, `files`: the home folder and file system to look in (a test gives its own); `places`: whether the known
 *   install places are tried after the PATH (never in a test run, which names the folders of its stand-in tools in
 *   ORKOSI_DESKTOP_TOOL_PATH and must not find the person's own tools)
 */
async function detectAgents({ searchPath, env, platform = process.platform, home, files, places = !process.env.ORKOSI_DESKTOP_TOOL_PATH }) {
  return Promise.all(
    AGENTS.map(async (agent) => {
      const file =
        which(agent.bin, searchPath) || (places ? findKnown({ bin: agent.bin, id: agent.id, platform, home, env, fs: files }) : null);
      return {
        id: agent.id,
        name: agent.name,
        by: agent.by,
        docs: agent.docs,
        install: agent.install[platform] || null,
        installed: Boolean(file),
        canResume: Boolean(agent.canResume),
        canFork: Boolean(agent.canFork), // its conversation can go on as a new one (chats-ipc.js)
        canChat: Boolean(agent.canChat),
        remoteChat: Boolean(agent.remoteChat), // its conversation is read as a chat on another computer too
        direct: Boolean(agent.direct),
        canDraft: Boolean(agent.draft), // it can write a commit message or a pull request (draft-text.js)
        more: Boolean(agent.more),
        path: file,
        // only the tools that were run here are asked for their version: an unknown program is not started to look
        version: file && !agent.more ? await versionOf(file, env) : null,
      };
    }),
  );
}

/**
 * What to run for one session of a tool.
 * @param {string} id
 * @param {{ file: string, first?: boolean, resume?: boolean, fork?: boolean, sessionId?: string|null, chosen?: string|null, settings?: string|null, hookScript?: string|null, mcpConfig?: string|null, mcpUrl?: string|null, key?: string|null, model?: string|null, effort?: string|null }} ctx
 *   `fork`: the resumed conversation goes on as a new one (only a tool with `canFork` is given its flag);
 *   `model`, `effort`, `fast`: what the person chose in the message box, when the tool takes them at its start
 * @returns {{ file: string, args: string[], env: Record<string, string>, typed: string|null }}
 */
function launchOf(id, ctx) {
  const agent = agentById(id);
  if (!agent) throw new Error(`Unknown coding tool: ${id}`);
  const resume = Boolean(ctx.resume && agent.canResume);
  const full = {
    message: ctx.first === false || resume ? null : FIRST_MESSAGE,
    mcpConfig: null,
    mcpUrl: null,
    key: null,
    settings: null,
    hookScript: null,
    sessionId: null,
    chosen: null,
    ...ctx,
    resume,
    fork: Boolean(resume && ctx.fork && agent.canFork),
    // a continued conversation keeps the model it had: a choice is given only to a new one
    model: resume && !ctx.restarting ? null : ctx.model || null,
    effort: resume && !ctx.restarting ? null : ctx.effort || null,
    fast: (!resume || ctx.restarting) && ctx.fast === true,
  };
  if ((!resume || ctx.restarting) && full.message && full.message !== FIRST_MESSAGE) full.message = providerMessage(id, full.message, full);
  return {
    file: ctx.file,
    ...(full.uiWork ? { uiWork: full.uiWork } : {}),
    args: [...(agent.pre || []), ...agent.args(full)],
    env: agent.env ? agent.env(full) : {},
    // a first message the tool cannot be started with: typed in its terminal once it is there
    typed: agent.typed && full.message ? full.message : null,
  };
}

module.exports = { AGENTS, EDITORS, BRIEF_FILE, FIRST_MESSAGE, agentById, detectAgents, detectEditors, launchOf };
