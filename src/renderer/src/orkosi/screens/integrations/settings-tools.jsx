/**
 * settings-tools.jsx — Your apps: the tools the person already uses, connected once for every task, chat and trigger
 * of the product; whether tasks may use them; and what opens a task when something happens in one of them.
 *
 *   GET    /api/connectors?product_slug=                 { connectors: [{ slug, name, line, state, auth_kind, key_fields, … }] }
 *   POST   /api/connectors/:slug/connect                 { product_slug, values? } → { url } (that service's own page) or connected
 *   DELETE /api/connectors/:slug?product_slug=
 *   GET    /api/connectors/task-policy                   PUT { enabled, allow_providers }
 *   GET    /api/connectors/triggers                      POST { provider, event, prompt, product_slug }    DELETE …/:id
 */
import { useMemo, useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Load, Page, Panel, SearchBox, Tabs, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Note, useBrowserStep } from './_app.jsx';
import { KeyForm, ToolCard, isSoon, rankOf } from './_tools.jsx';
import { McpServers } from './_mcp.jsx';
import { TaskPolicy, Triggers } from './_tool-use.jsx';
import './integrations.css';

const STEP = 24;

const SHOWN = {
  all: () => true,
  connected: (c) => c.connected || c.state === 'expired',
  ready: (c) => !c.connected && c.state !== 'expired' && !isSoon(c),
  soon: isSoon,
};

const says = (c, words) =>
  !words ||
  c.name.toLowerCase().includes(words) ||
  c.slug.includes(words) ||
  (c.categories || []).some((k) => String(k).toLowerCase().replace(/_/g, ' ').includes(words));

function Apps({ tools, reload }) {
  const { product, toast } = useOrkosi();
  const { run, busy } = useAct();
  const browser = useBrowserStep();
  const [confirm, asking] = useConfirm();
  const [words, setWords] = useState('');
  const [tab, setTab] = useState('all');
  const [many, setMany] = useState(STEP);
  const [keying, setKeying] = useState(null);
  const [waiting, setWaiting] = useState(null); // the tool whose own page is open in the browser

  const found = useMemo(
    () => tools.filter((c) => says(c, words.trim().toLowerCase())).sort((a, b) => rankOf(a) - rankOf(b)),
    [tools, words],
  );
  const shown = found.filter(SHOWN[tab]);
  const countOf = (id) => found.filter(SHOWN[id]).length;

  const connect = async (tool, values) => {
    const out = itemOf(
      await run(() => api.post(`/connectors/${seg(tool.slug)}/connect`, { product_slug: product.slug, ...(values ? { values } : {}) })),
    );
    if (!out) return;
    setKeying(null);
    if (out.url) {
      if (await browser.open(() => out.url)) setWaiting(tool);
      return;
    }
    toast(`${tool.name} is connected.`, 'ok');
    reload(true);
  };
  const disconnect = async (tool) => {
    const yes = await confirm({
      title: `Disconnect ${tool.name}?`,
      body: `Tasks, chats and triggers of ${product.name} stop using it, and what was stored to reach it is removed. You can connect it again at any time.`,
      yes: 'Disconnect',
      danger: true,
    });
    if (yes && (await run(() => api.del(`/connectors/${seg(tool.slug)}`, { product_slug: product.slug }), `${tool.name} is disconnected.`)))
      reload(true);
  };
  return (
    <>
      {asking}
      {keying && <KeyForm tool={keying} busy={busy} onClose={() => setKeying(null)} onSubmit={(values) => connect(keying, values)} />}
      {waiting && (
        <Note
          action={
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setWaiting(null);
                reload();
              }}
            >
              I am done, look again
            </button>
          }
        >
          {waiting.name} asks for your consent on its own page, in your browser.
        </Note>
      )}
      <div className="in-split">
        <Tabs
          label="Which apps"
          value={tab}
          onChange={(id) => {
            setTab(id);
            setMany(STEP);
          }}
          items={[
            { id: 'all', label: 'All', count: found.length },
            { id: 'connected', label: 'Connected', count: countOf('connected') },
            { id: 'ready', label: 'Can be connected', count: countOf('ready') },
            { id: 'soon', label: 'Coming soon', count: countOf('soon') },
          ]}
        />
        <SearchBox value={words} onChange={setWords} placeholder="Search your apps" />
      </div>
      {shown.length === 0 && (
        <p className="ok-none muted">
          {words ? 'No integration matches.' : tab === 'connected' ? 'No app is connected yet.' : 'None here.'}
        </p>
      )}
      <ul className="in-cards">
        {shown.slice(0, many).map((tool) => (
          <ToolCard
            key={tool.slug}
            tool={tool}
            busy={busy || browser.busy}
            onConnect={() => (tool.auth_kind === 'api-key' ? setKeying(tool) : connect(tool))}
            onDisconnect={() => disconnect(tool)}
          />
        ))}
      </ul>
      {shown.length > many && (
        <div className="row">
          <button type="button" className="btn btn-sm" onClick={() => setMany(many + STEP * 2)}>
            Show more
          </button>
          <span className="muted">
            {many} of {shown.length} shown
          </span>
        </div>
      )}
    </>
  );
}

export default function ToolsPage() {
  const { product } = useOrkosi();
  const state = useLoad(() => api.get('/connectors', { product_slug: product.slug }), [product.slug]);
  return (
    <Page
      hint={`The tools you already use. Connect one for ${product.name} and its tasks, chats and triggers can use it. Pick another product at the top of the left bar to see its own.`}
    >
      <Load state={state}>
        {(body) => {
          const tools = listOf(body, 'connectors');
          const ordinary = tools.filter((tool) => tool.auth_kind !== 'mcp');
          return (
            <>
              <McpServers key={product.slug} servers={tools.filter((tool) => tool.auth_kind === 'mcp')} reload={state.reload} />
              <Panel label="Apps">
                <Apps tools={ordinary} reload={state.reload} />
              </Panel>
              <TaskPolicy tools={tools} />
              <Triggers tools={ordinary} />
            </>
          );
        }}
      </Load>
    </Page>
  );
}
