/**
 * Settings › Copied site — what was copied from the website a product was made from: its pages, how close each copy
 * is, the brand and files that came over, what was left out, and copying more of it.
 *
 *   GET  /api/customer-apps/:appId/overview      { data: { brand, website_import: { id, source_url, status, money_plan, page_tasks, … } | null } }
 *   POST /api/website-import/:id/cancel          stops a copy still running
 *   POST /api/website-import/:id/retry           runs the import again; { from: 'archive' } from the saved copy of the site
 *   (copying more pages: _copied-more.jsx)
 */
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Facts, Icon, Load, Meter, Out, Page, Panel, Picture, Stats, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Lines, Note, WithApp, countOf, creditWords, hostOf, useApp } from './_parts.jsx';
import { NotCopied } from './_copied-more.jsx';
import { PAGE_STATES, figuresOf, filesOf, importState, inFlight } from './_copied.js';

export default function ImportedSite() {
  const app = useApp();
  return (
    <WithFrame>
      <WithApp app={app} none="Copied pages show here once the product is set up.">
        <Copied key={app.id} base={app.base} />
      </WithApp>
    </WithFrame>
  );
}
const WithFrame = ({ children }) => (
  <Page title="Your copied site" hint="What was copied from your website, which pages wait, what a page costs and what you can do next.">
    {children}
  </Page>
);

function Copied({ base }) {
  const { go } = useOrkosi();
  const read = useLoad(async () => itemOf(await api.get(`${base}/overview`)) || {}, [base], { every: 20000 });
  return (
    <Load
      state={read}
      isEmpty={(o) => !o.website_import}
      empty={
        <Empty
          icon="copy"
          title="No copied website"
          action={
            <button type="button" className="btn btn-primary" onClick={() => go('products', { new: 'site' })}>
              Bring a website over
            </button>
          }
        >
          This product was not made by copying a website, so there are no copied pages to show. A website you already have is brought over
          when a product is set up: choose "I have a website" and give its address.
        </Empty>
      }
    >
      {(o) => <Site site={o.website_import} brand={o.brand} liveUrl={o.live_url || o.site_url} reload={() => read.reload(true)} />}
    </Load>
  );
}

function Site({ site, brand, liveUrl, reload }) {
  const { go, role } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const canEdit = role === 'owner' || role === 'admin';
  const [word, tone] = importState(site.status);
  const host = hostOf(site.source_url);
  const cancel = async () => {
    const yes = await confirm({
      title: 'Stop copying the website?',
      body: 'The copy stops where it is. Pages already on your site stay; the page tasks that wait are cancelled.',
      yes: 'Stop the copy',
      danger: true,
    });
    if (yes && (await run(() => api.post(`/website-import/${site.id}/cancel`), 'The copy is stopped.'))) reload();
  };
  const again = async () => {
    const yes = await confirm({
      title: 'Run the import again?',
      body: `Orkosi reads ${host} again from the start. Reading it is free; pages are charged only when they are built.`,
      yes: 'Run it again',
    });
    if (yes && (await run(() => api.post(`/website-import/${site.id}/retry`, {}), 'The website is being read again.'))) reload();
  };
  const close = site.similarity;
  const tasks = site.page_tasks || [];
  const files = filesOf(site.media_summary);
  const colours = [
    ['Main colour', brand?.primary_color],
    ['Accent colour', brand?.accent_color],
  ].filter(([, hex]) => hex);
  return (
    <>
      {asking}
      <Panel
        title={host}
        actions={
          <>
            <Badge tone={tone}>{word}</Badge>
            {canEdit && site.can_cancel && (
              <button type="button" className="btn btn-sm" onClick={cancel} disabled={busy}>
                Stop the copy
              </button>
            )}
          </>
        }
      >
        <div className="ac-stack">
          {inFlight(site.status) && <p>Orkosi is reading your website. This page follows it by itself.</p>}
          {site.clone_line && <p>{site.clone_line}</p>}
          {site.queue_line && <p className="muted">{site.queue_line}</p>}
          <Facts
            items={[
              [
                'Copied from',
                <Out key="from" href={site.source_url}>
                  {host}
                </Out>,
              ],
              ['Now at', liveUrl && <Out href={liveUrl}>{hostOf(liveUrl)}</Out>],
              ['How it was copied', site.clone_mode === 'rebrand' ? 'Your pages with a new look' : 'As close to the original as possible'],
              ['One page costs', site.money_plan?.credits_per_page ? creditWords(site.money_plan.credits_per_page) : null],
            ]}
          />
        </div>
      </Panel>
      {(site.status === 'failed' || site.cancelled) && (
        <Note
          tone="bad"
          title={site.cancelled ? 'The copy was cancelled' : 'The website could not be copied'}
          action={
            canEdit && (
              <button type="button" className="btn btn-sm btn-primary" onClick={again} disabled={busy}>
                <Icon name="rotate-cw" /> Run the import again
              </button>
            )
          }
        >
          {site.error || (site.cancelled ? 'Run it again to copy the website after all.' : 'Nothing was charged for it.')}
        </Note>
      )}
      <Stats items={figuresOf(site)} />
      <NotCopied site={site} canEdit={canEdit} reload={reload} />
      {tasks.length > 0 && (
        <Panel title="How close the copy is" hint={close?.sentence} flush>
          <Lines
            label="Copied pages"
            items={tasks.map((t) => {
              const [said, pageTone] = PAGE_STATES[t.state] || ['', 'muted'];
              return {
                id: t.id,
                icon: 'file-text',
                title: t.route,
                sub: t.match?.percent
                  ? `${t.match.percent}% like the original${t.match.below_target ? `, ${t.match.target_percent}% was the aim` : ''}`
                  : null,
                right: said && <Badge tone={pageTone}>{said}</Badge>,
                actions: (
                  <button type="button" className="btn btn-sm" onClick={() => go('tasks', { task: Number(t.id) })}>
                    See the task
                  </button>
                ),
                children: t.match?.percent ? <Meter value={t.match.percent} of={100} tone={t.match.below_target ? 'warn' : 'ok'} /> : null,
              };
            })}
          />
        </Panel>
      )}
      <Panel
        title="What came over with the pages"
        actions={
          <button type="button" className="btn btn-sm" onClick={() => go('brand')}>
            Open the brand kit
          </button>
        }
      >
        <Facts
          items={[
            ['Logo', brand?.logo_url && <Picture src={brand.logo_url} size={40} fit="contain" alt="Logo" />],
            ['Name', brand?.name],
            ['Tagline', brand?.tagline],
            ...colours.map(([name, hex]) => [
              name,
              <span key={name} className="ac-bar">
                {/* (the customer's own colour: a computed value, not one of the app's) */}
                <span className="ac-swatch" style={{ background: hex }} /> {hex}
              </span>,
            ]),
            ['Files', files && `${files} (${fmt.bytes(site.media_summary.bytes)})`],
          ]}
        />
      </Panel>
      {site.copy_links?.counted && site.copy_links.not_copied > 0 && (
        <Note tone="warn" title="Links that leave your new site">
          {`${countOf(site.copy_links.not_copied, 'link')} on the copied pages still open ${site.copy_links.host}, because those pages are not copied.`}
        </Note>
      )}
      {site.source_missing?.count > 0 && (
        <Panel
          title="Files your site no longer serves"
          hint="They were gone from your website when it was copied, so they are not on the copy."
        >
          <ul className="ac-list">
            {(site.source_missing.urls || []).slice(0, 30).map((url) => (
              <li key={url}>{url}</li>
            ))}
          </ul>
        </Panel>
      )}
      {canEdit && site.status !== 'failed' && !site.cancelled && !inFlight(site.status) && (
        <p className="muted">Did your website change since? Copy a page again by its address above, or ask for the change as a task.</p>
      )}
    </>
  );
}
