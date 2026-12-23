/**
 * settings-channels.jsx — Orkosi channels: the assistant on Telegram and WhatsApp (_channels.jsx), and an AI
 * assistant of the person's own (Claude, ChatGPT, Cursor …) working in this workspace, with the steps of each.
 *
 *   GET /api/notifications/preferences       the person's Telegram link
 *   POST /api/ai-connect/key                 { assistant } → { key }, shown once
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Page, Panel, Tabs, useAct } from '../../kit.jsx';
import { NetworkMark } from '../../NetworkMark.jsx';
import { Note, Snippet } from './_app.jsx';
import { ASSISTANTS, HOW, connectorPrompt } from './_assistants.js';
import { OwnBot, Telegram, WhatsApp } from './_channels.jsx';
import './integrations.css';
import './r2-integ.css';

/** The mark an assistant is drawn with where one exists (ChatGPT is OpenAI's); the others get their letter on a tile. */
const MARK_OF = { chatgpt: 'openai' };

const FEATURES = [
  'It knows your products, tasks, credits and plan',
  'Voice messages are transcribed automatically',
  'Free commands: /status, /credits, /tasks, /deploy, /analytics, /tickets',
  'Open support tickets with /ticket. Replies run on the model your workspace chose in Settings, Models',
];

function Assistants() {
  const { origin } = useOrkosi();
  const { run, busy } = useAct();
  const [id, setId] = useState(ASSISTANTS[0].id);
  const [key, setKey] = useState('');
  const url = `${origin.replace(/\/+$/, '')}/api/v1/public/mcp`;
  const one = ASSISTANTS.find((a) => a.id === id);
  const make = async () => setKey(itemOf(await run(() => api.post('/ai-connect/key', { assistant: 'AI assistant' })))?.key || '');
  return (
    <>
      <Panel
        label="AI assistants"
        title={
          <span className="r2i-titled">
            AI assistants <Badge>The workspace’s</Badge>
          </span>
        }
        hint="Build from the assistant you already use. It creates products and tasks, reads the code, the analytics and the reports, deploys, and does everything else you can do here, asking for your yes before a change."
      >
        <Snippet title="Give it this address, then follow the steps of your assistant." text={url} label="Copy the address" />
        <Tabs label="Your assistant" value={id} onChange={setId} items={ASSISTANTS.map((a) => ({ id: a.id, label: a.short || a.name }))} />
        <section className="ok-stack" aria-label={one.name}>
          <div className="row">
            <NetworkMark id={MARK_OF[one.id] || one.id} tile size={16} label={one.short || one.name} />
            <strong>{one.name}</strong> <Badge>{HOW[one.how]}</Badge>
          </div>
          <ol className="in-steps">
            {one.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {one.command && <Snippet text={one.command(url)} label="Copy the command" />}
          {one.config && <Snippet title={one.configLabel} text={one.config(url, key)} label="Copy the lines" />}
          {one.note && <span className="muted">{one.note}</span>}
        </section>
      </Panel>
      <Panel
        title="Then tell the assistant to use the connector"
        hint="The code sandbox of Claude and ChatGPT cannot reach Orkosi. Paste this once at the start of a chat."
      >
        <Snippet text={connectorPrompt(url)} label="Copy the words" />
      </Panel>
      <Panel
        title="Assistant that cannot sign in? Use a key"
        hint="Cursor and some other assistants carry an API key instead of a sign-in. You see it once; revoke it any time under API keys."
      >
        {key ? (
          <>
            <Note tone="warn" icon="key-round">
              Copy this key now. It is not shown again.
            </Note>
            <Snippet text={key} label="Copy the key" />
          </>
        ) : (
          <div className="row">
            <button type="button" className="btn" disabled={busy} onClick={make}>
              Create a key for my assistant
            </button>
          </div>
        )}
      </Panel>
    </>
  );
}

export default function ChannelsPage() {
  return (
    <Page title="Orkosi channels" hint="Built into Orkosi: your assistant on Telegram and your AI assistant.">
      <Telegram />
      <WhatsApp />
      <Panel title="What you get">
        <ul className="in-list">
          {FEATURES.map((words) => (
            <li key={words}>{words}</li>
          ))}
        </ul>
      </Panel>
      <OwnBot />
      <Assistants />
    </Page>
  );
}
