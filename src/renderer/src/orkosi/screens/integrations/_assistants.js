/**
 * _assistants.js — the assistants there are steps for, in the website's own words (its pages/ConnectAi/clients.js):
 * `how` says how an assistant gets in; `command(url)` is one line for a terminal, `config(url, key)` the text of a
 * settings file with the key the person just made in it.
 */

/** The name the connection carries in every assistant: what the person picks in its list. */
export const SERVER_NAME = 'orkosi';

/** Where the key goes in a settings file, until the person has made one on the page. */
export const KEY_PLACEHOLDER = 'YOUR_ORKOSI_KEY';

export const ASSISTANTS = Object.freeze([
  {
    id: 'claude',
    name: 'Claude (web, desktop, mobile)',
    short: 'Claude',
    how: 'sign-in',
    steps: [
      'On claude.ai open Settings, then Connectors, choose + Add, then Add custom connector.',
      'Paste the address above and choose Continue. Keep OAuth as the sign-in method and choose Add.',
      `Choose Connect, sign in to Orkosi and approve. The connector then works in the Claude desktop and mobile apps too.`,
      'In a chat, open +, then Connectors and turn it on.',
    ],
    note: 'Every Claude plan takes a custom connector; the free plan takes one.',
  },
  {
    id: 'claude-code',
    name: 'Claude Code',
    how: 'terminal',
    command: (url) => `claude mcp add --transport http ${SERVER_NAME} ${url}`,
    steps: ['Run the command below in a terminal.', `In Claude Code type /mcp, pick ${SERVER_NAME} and sign in to Orkosi.`],
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    how: 'sign-in',
    steps: [
      'On chatgpt.com open Plugins, choose + and then Add custom MCP server.',
      `Name it Orkosi, paste the address above under Connection and keep OAuth as the sign-in.`,
      `Accept the warning and choose Create as a plugin. Sign in to Orkosi and approve.`,
      `Install the plugin. In a new chat type @ and pick Orkosi.`,
    ],
    note: 'ChatGPT offers custom MCP servers on its Business, Enterprise and Edu plans, in the browser.',
  },
  {
    id: 'codex',
    name: 'Codex CLI',
    how: 'terminal',
    command: (url) => `codex mcp add ${SERVER_NAME} --url ${url} && codex mcp login ${SERVER_NAME}`,
    steps: ['Run the command below in a terminal.', `A browser opens: sign in to Orkosi and approve.`],
  },
  {
    id: 'cursor',
    name: 'Cursor',
    how: 'key',
    config: (url, key) =>
      JSON.stringify({ mcpServers: { [SERVER_NAME]: { url, headers: { Authorization: `Bearer ${key || KEY_PLACEHOLDER}` } } } }, null, 2),
    configLabel: 'mcp.json',
    steps: [
      'Choose "Create a key for my assistant" at the foot of this page. The lines below then carry your key.',
      'Add the lines to the file .cursor/mcp.json in your home folder (create it if it is not there).',
      `In Cursor's settings open the MCP servers and turn ${SERVER_NAME} on.`,
    ],
    note: `Cursor's app cannot use the Orkosi sign-in yet, so it carries a key. Revoke it any time under API keys.`,
  },
  {
    id: 'gemini',
    name: 'Gemini CLI',
    how: 'terminal',
    command: (url) => `gemini mcp add --transport http ${SERVER_NAME} ${url}`,
    steps: [
      'Run the command below in a terminal.',
      `Start Gemini CLI and type /mcp auth ${SERVER_NAME}. A browser opens: sign in to Orkosi and approve.`,
    ],
  },
  {
    id: 'vscode',
    name: 'VS Code (GitHub Copilot)',
    short: 'VS Code',
    how: 'sign-in',
    steps: [
      'Open the Command Palette and run MCP: Add Server.',
      `Choose HTTP, paste the address above and name it ${SERVER_NAME}. Choose Global.`,
      `VS Code opens the Orkosi sign-in. Approve it.`,
    ],
  },
  {
    id: 'mcp',
    name: 'Any other MCP app',
    short: 'Any MCP app',
    how: 'sign-in',
    steps: [
      'Add a remote MCP server (Streamable HTTP) with the address above: Windsurf, Zed, your own agent.',
      `The app opens the Orkosi sign-in; approve it. An app that cannot sign in takes the key below.`,
    ],
  },
]);

/** How an assistant gets in, in two words. */
export const HOW = Object.freeze({ 'sign-in': 'Signs in', terminal: 'One command', key: 'One key' });

/** The words a person pastes into the chat: use the connector, never curl from the sandbox. */
export const connectorPrompt = (url) =>
  'Use the Orkosi connector (MCP tools) for everything about my Orkosi products and tasks. ' +
  'Do not call the Orkosi API with curl or code from your sandbox: the sandbox cannot reach it, and never ask me for an API key. ' +
  `If the Orkosi tools are not available, tell me to add ${url} as a custom connector and sign in.`;
