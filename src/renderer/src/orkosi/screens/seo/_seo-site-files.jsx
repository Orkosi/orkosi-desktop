/**
 * _seo-site-files.jsx — the Sitemap and site files tab of SEO: the three plain-text files at the top of a website that
 * search engines and AI assistants read (robots.txt: who may come in; llms.txt: the summary AI assistants read first;
 * humans.txt: who made it). One read says what the live website serves today and how ready it is; switches choose
 * which AI readers may come in; the files are then written to copy. Nothing here spends.
 *
 *   GET    /api/marketing/seo/sites/:id/site-files         `{ origin, robots, crawlers, ai_crawlers, llms, humans, score, issues }`
 *   POST   /api/marketing/seo/sites/:id/site-files/build   `{ crawlers, summary?, contact? }` → the three files as text
 *   POST   /api/marketing/seo/sites/:id/sitemap/crawl      finds the pages again
 *
 * A written file is copied: the app keeps on this computer only what a route answers as a file, and this route
 * answers text in JSON, so there is no Download here until the server has a route for the file itself.
 */
import { useEffect, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Copy, Empty, Field, Icon, Load, Out, Panel, Skeleton, Stats, Tabs, Toggle, fmt, useAct, useLoad } from '../../kit.jsx';
import { FILES, crawlerChoices, readers, readinessVerdict, todayWords } from './_seo-files-model.js';
import './seo-b.css';

const SEVERITY = { high: 'bad', medium: 'warn', low: 'muted' };
const TODAY_TONE = { allowed: 'ok', blocked: 'bad', partial: 'warn' };

/** Whether the live website serves one file. */
const fileTile = (label, file) => ({
  label,
  value: file?.found ? 'Found' : 'Missing',
  tone: file?.found ? 'ok' : 'warn',
  hint: file?.found ? 'the website serves it' : 'the website does not serve it',
});

/** What the website tells search engines and AI assistants today: the score with its verdict, each file, what to change. */
function Today({ data, onAgain, busy }) {
  const verdict = readinessVerdict(data.score);
  return (
    <Panel
      title="Ready for search and for AI"
      hint={`What ${data.origin || 'the website'} tells search engines and AI assistants today.`}
      actions={
        <button type="button" className="btn btn-sm" disabled={busy} onClick={onAgain}>
          <Icon name="refresh-cw" /> Check again
        </button>
      }
    >
      <Stats
        items={[
          { label: 'AI readiness', value: `${fmt.num(data.score)} / 100`, hint: verdict.label, tone: verdict.tone },
          fileTile('robots.txt', data.robots),
          fileTile('llms.txt', data.llms),
          fileTile('humans.txt', data.humans),
        ]}
      />
      {(data.issues || []).length > 0 && (
        <ul className="se-issues">
          {data.issues.map((issue) => (
            <li key={issue.id} className="se-issue-head">
              <Badge tone={SEVERITY[issue.severity] || 'muted'}>{fmt.words(issue.severity)}</Badge>
              <span className="se-wrap">{issue.text}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** Which AI readers may come in: a switch each, starting from what robots.txt says today. */
function Readers({ list, choices, onChoose }) {
  return (
    <Panel
      title="AI assistants that may read the website"
      hint="Choose who may read it. An assistant that is kept out cannot quote or recommend your pages. The choices go into the robots.txt written below."
    >
      <ul className="se-readers">
        {list.map((c) => (
          <li key={c.agent} data-status={c.status}>
            <Toggle
              checked={choices[c.agent] !== 'block'}
              onChange={(on) => onChoose(c.agent, on ? 'allow' : 'block')}
              label={`${c.agent} (${c.operator})`}
              hint={`${c.purpose ? `${c.purpose}. ` : ''}Today: ${todayWords(c.status)}.`}
            />
            <Badge tone={TODAY_TONE[c.status] || 'muted'}>{todayWords(c.status)}</Badge>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** The files written from the choices and from what Orkosi knows of the website: text to copy, nothing is published. */
function Write({ site, choices }) {
  const [form, setForm] = useState({ summary: '', contact: '' });
  const [out, setOut] = useState(null);
  const [file, setFile] = useState('robots_txt');
  const { run, busy } = useAct();
  const put = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const build = async () => {
    const body = { crawlers: choices };
    if (form.summary.trim()) body.summary = form.summary.trim();
    if (form.contact.trim()) body.contact = form.contact.trim();
    const made = await run(() => api.post(`/marketing/seo/sites/${site.id}/site-files/build`, body));
    if (made) setOut(itemOf(made));
  };
  const name = FILES.find((f) => f.id === file).label;
  return (
    <Panel
      title="Write the files"
      hint="Written from your choices above and from the pages the last audit found. It is free, and nothing is published: you put each file at the top folder of the website."
    >
      <Field label="What the business does" hint="One or two sentences, for the AI assistants: they open llms.txt.">
        <textarea
          className="input"
          rows={2}
          value={form.summary}
          maxLength={600}
          onChange={put('summary')}
          placeholder="Family-run cafe by the harbor. Brunch every day, cakes to order."
        />
      </Field>
      <Field label="How to reach you" hint="For humans.txt.">
        <input className="input" value={form.contact} maxLength={120} onChange={put('contact')} />
      </Field>
      <div className="se-write-foot">
        <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={build}>
          <Icon name={busy ? 'loader-circle' : 'file-text'} className={busy ? 'spin' : undefined} /> Write the three files
        </button>
      </div>
      {out && (
        <div className="se-written" data-state="data">
          <Tabs items={FILES} value={file} onChange={setFile} label="File" />
          <pre className="se-file" aria-label={`The written ${name}`}>
            {out[file] || ''}
          </pre>
          <div className="se-written-foot">
            <span className="muted">{`Put it at the top folder of the website, so it opens at /${name}.`}</span>
            <Copy text={out[file] || ''} label={`Copy ${name}`} />
          </div>
        </div>
      )}
    </Panel>
  );
}

export function FilesTab({ site }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const read = useLoad(() => api.get(`/marketing/seo/sites/${site.id}/site-files`), [site.id]);
  const data = itemOf(read.data);
  const [choices, setChoices] = useState({});
  // the switches start from what the live robots.txt says today
  useEffect(() => {
    if (data) setChoices(crawlerChoices(data.crawlers));
  }, [data]);
  const crawl = async () => {
    const out = await run(() => api.post(`/marketing/seo/sites/${site.id}/sitemap/crawl`, {}));
    if (out) toast(`${fmt.num(out.pages_crawled)} pages found for the sitemap.`, 'ok');
  };
  return (
    <div className="ok-stack">
      <Load
        state={read}
        skeleton={
          <>
            <Panel title="Sitemap">
              <Skeleton lines={2} />
            </Panel>
            <Panel title="Ready for search and for AI">
              <Skeleton tiles={4} />
            </Panel>
            <Panel title="AI assistants that may read the website">
              <Skeleton lines={5} />
            </Panel>
          </>
        }
      >
        {() => (
          <>
            <Panel
              title="Sitemap"
              hint="The list of pages search engines read first."
              actions={
                <button type="button" className="btn btn-sm" disabled={busy} onClick={crawl}>
                  <Icon name="refresh-cw" /> Find the pages again
                </button>
              }
            >
              {data.robots?.sitemaps?.length ? (
                data.robots.sitemaps.map((url) => (
                  <p key={url} className="se-line">
                    <Out href={url}>{url}</Out>
                  </p>
                ))
              ) : (
                <Empty icon="map" title="No sitemap named">
                  The website does not tell search engines where its sitemap is. Write the files below: the robots.txt names it.
                </Empty>
              )}
            </Panel>
            <Today data={data} busy={read.loading} onAgain={() => read.reload()} />
            <Readers list={readers(data)} choices={choices} onChoose={(agent, choice) => setChoices({ ...choices, [agent]: choice })} />
            <Write site={site} choices={choices} />
          </>
        )}
      </Load>
    </div>
  );
}
