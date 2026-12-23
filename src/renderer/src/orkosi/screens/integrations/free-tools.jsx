/**
 * free-tools.jsx — the free tools: found by name or by what they are for, and one tool with its form, its result
 * and how it works. A tool whose work is on a picture of this computer does it here (_tool-image.jsx), sending
 * nothing; every other one runs on Orkosi (_tool-run.jsx).
 *
 *   GET  /api/tools/registry            { data: { categories, tools: [{ slug, name, kind, compute: { inputs, output } }] } }
 *   GET  /api/tools/me                  { data: { unlocked, limits: { slug: { used, limit, remaining, resets_at } } } }
 *   POST /api/tools/run/:slug           { input } → { data: { slug, result } }
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Columns, Empty, Icon, Load, Page, Panel, Rows, SearchBox, Tabs, fmt, useLoad } from '../../kit.jsx';
import { IMAGE_TOOLS, ImageTool } from './_tool-image.jsx';
import { DocumentNote, RunTool } from './_tool-run.jsx';
import './integrations.css';

const LOCAL_TABS = [
  { id: 'here', label: 'A picture on this computer' },
  { id: 'link', label: 'A picture on the web' },
];

/** How many runs an AI tool has left today, in words; '' for a tool without a count. */
function leftOf(tool, limits) {
  const used = limits?.[tool.slug];
  if (!used) return tool.daily_limit ? `${tool.daily_limit} runs a day` : '';
  return `${used.remaining} of ${used.limit} runs left${used.remaining === 0 && used.resets_at ? `, again ${fmt.time(used.resets_at)}` : ''}`;
}

function Tool({ tool, all, limits, onOpen, onBack, onRan }) {
  const { go } = useOrkosi();
  const local = IMAGE_TOOLS.includes(tool.slug);
  const [from, setFrom] = useState('here');
  const related = all.filter((t) => t.category === tool.category && t.slug !== tool.slug).slice(0, 3);
  const left = leftOf(tool, limits);
  return (
    <Page
      title={tool.h1 || tool.name}
      hint={tool.intro}
      back={{ label: 'Free tools', onClick: onBack }}
      actions={left && <Badge>{left}</Badge>}
    >
      <Columns wide>
        <div className="ok-stack">
          {local && <Tabs label="Where the picture is" items={LOCAL_TABS} value={from} onChange={setFrom} />}
          {local && from === 'here' ? <ImageTool tool={tool} /> : <RunTool tool={tool} onRan={onRan} />}
          <DocumentNote tool={tool} />
        </div>
        <div className="ok-stack">
          <Panel title="How it works">
            <ol className="in-steps">
              {tool.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </Panel>
          {(tool.faq || []).length > 0 && (
            <Panel title="Questions">
              {tool.faq.map((f) => (
                <details key={f.q} className="in-faq">
                  <summary>{f.q}</summary>
                  <p className="muted">{f.a}</p>
                </details>
              ))}
            </Panel>
          )}
          {related.length > 0 && (
            <Panel title="Related tools" flush>
              <Rows items={related.map((t) => ({ id: t.slug, title: t.name, sub: t.short }))} onOpen={(row) => onOpen(row.id)} />
            </Panel>
          )}
          <Panel title="Let your AI assistant use them" hint="Your assistant can run these tools too, once it is connected.">
            <div className="row">
              <button type="button" className="btn btn-sm" onClick={() => go('settings:channels')}>
                Connect an assistant
              </button>
            </div>
          </Panel>
        </div>
      </Columns>
    </Page>
  );
}

function List({ registry, limits, onOpen }) {
  const [words, setWords] = useState('');
  const [category, setCategory] = useState('');
  const needle = words.trim().toLowerCase();
  const found = registry.tools.filter(
    (t) =>
      (!category || t.category === category) &&
      (!needle || [t.name, t.short, ...(t.keywords || [])].some((w) => String(w).toLowerCase().includes(needle))),
  );
  const groups = registry.categories
    .map((c) => ({ ...c, tools: found.filter((t) => t.category === c.slug) }))
    .filter((c) => c.tools.length);
  return (
    <Page title="Free tools" hint={`${registry.tools.length} tools, grouped by what they are for.`}>
      <div className="in-split">
        <SearchBox value={words} onChange={setWords} placeholder="Search the tools" />
        <select className="input in-short" aria-label="What they are for" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">Everything</option>
          {registry.categories.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.label}
            </option>
          ))}
        </select>
      </div>
      {!groups.length && (
        <Empty icon="search" title="No tool matches">
          Try another word, or show everything.
        </Empty>
      )}
      {groups.map((group) => (
        <Panel key={group.slug} title={group.label} hint={group.blurb}>
          <ul className="in-cards">
            {group.tools.map((t) => (
              <li key={t.slug}>
                <button type="button" className="in-card" data-tool={t.slug} onClick={() => onOpen(t.slug)}>
                  <span className="in-card-head">
                    <strong>{t.name}</strong>
                    <Icon name="chevron-right" size={13} />
                  </span>
                  <span className="muted">{t.short}</span>
                  {leftOf(t, limits) && <span className="muted">{leftOf(t, limits)}</span>}
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      ))}
    </Page>
  );
}

export default function FreeToolsPage() {
  const { params } = useOrkosi();
  const state = useLoad(() => api.get('/tools/registry'), []);
  const mine = useLoad(() => api.get('/tools/me'), []);
  const [slug, setSlug] = useState(params?.tool || '');
  const registry = itemOf(state.data);
  const limits = itemOf(mine.data)?.limits;
  const tool = registry?.tools.find((t) => t.slug === slug);
  if (!registry)
    return (
      <Page title="Free tools">
        <Load state={state}>{() => null}</Load>
      </Page>
    );
  if (!tool) return <List registry={registry} limits={limits} onOpen={setSlug} />;
  return (
    <Tool
      key={tool.slug}
      tool={tool}
      all={registry.tools}
      limits={limits}
      onOpen={setSlug}
      onBack={() => setSlug('')}
      onRan={() => mine.reload(true)}
    />
  );
}
