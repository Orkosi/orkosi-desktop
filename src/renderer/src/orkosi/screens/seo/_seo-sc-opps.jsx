/**
 * _seo-sc-opps.jsx — the Opportunities tab of SEO: searches one step from more clicks (each followed with one
 * press), pages or searches that lose clicks (with how badly), and who gets the clicks of the followed keywords.
 *
 *   GET    /api/marketing/seo/sites/:id/quick-wins?limit            `{ source: gsc|tracked|null, total, items }`
 *   GET    /api/marketing/seo/sites/:id/content-decay?dimension&limit `{ total, items }`
 *   GET    /api/marketing/seo/sites/:id/share-of-voice               `{ counted, visibility_pct, domains, has_results }`
 *   POST   /api/marketing/seo/sites/:id/keywords                     follows a quick win
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Empty, Load, Meter, Panel, Skeleton, Table, Tabs, fmt, useAct, useLoad } from '../../kit.jsx';
import { RowButton } from './_parts.jsx';
import {
  DIMENSIONS,
  decayFigures,
  decaySeverity,
  keyOf,
  lossText,
  quickWinAdvice,
  quickWinFigures,
  voiceSentence,
} from './_seo-sc-model.js';
import './seo-b.css';

const rowsOf = (body) => itemOf(body)?.items || listOf(body);

function QuickWins({ site, show }) {
  const base = `/marketing/seo/sites/${site.id}`;
  const wins = useLoad(() => api.get(`${base}/quick-wins`, { limit: 50 }), [site.id]);
  const kws = useLoad(() => api.get(`${base}/keywords`, { limit: 200 }), [site.id]);
  const followed = new Set(
    listOf(kws.data)
      .filter((k) => k.is_tracking !== false)
      .map((k) => keyOf(k.keyword)),
  );
  const { run, busy } = useAct();
  const fromGsc = itemOf(wins.data)?.source === 'gsc';
  const follow = async (w) => {
    if (await run(() => api.post(`${base}/keywords`, { keywords: [w.keyword] }), `"${w.keyword}" is now followed.`)) kws.reload(true);
  };
  return (
    <Panel
      title="Within reach"
      hint={
        fromGsc
          ? 'Searches where the website already shows between positions 4 and 20. Reaching the top three would bring the clicks shown, at the times shown of the last 28 days.'
          : 'Followed keywords between positions 4 and 20, with the searches a month standing in for the times shown. Connect Search Console for real figures.'
      }
      flush
    >
      <Load
        state={wins}
        skeleton={<Skeleton rows={4} cols={3} />}
        isEmpty={(b) => !rowsOf(b).length}
        empty={
          <Empty
            icon="lightbulb"
            title="Nothing within reach yet"
            action={
              !site.gsc?.connected && (
                <button type="button" className="btn btn-sm" onClick={() => show('console')}>
                  Connect Search Console
                </button>
              )
            }
          >
            They appear once the website ranks between positions 4 and 20 for a search that is shown.
          </Empty>
        }
      >
        {(body) => (
          <ul className="se-list" data-state="ready">
            {rowsOf(body).map((w) => (
              <li key={w.keyword} className="se-list-row">
                <div className="se-two">
                  <strong>{w.keyword}</strong>
                  <span className="muted">{quickWinAdvice(w)}</span>
                  <span className="muted se-num">{quickWinFigures(w, fromGsc)}</span>
                </div>
                <div className="se-list-side">
                  {w.potential_clicks ? (
                    <span className="se-gain">
                      <strong>+{fmt.num(w.potential_clicks)}</strong>
                      <span className="muted">clicks in the top 3</span>
                    </span>
                  ) : null}
                  {followed.has(keyOf(w.keyword)) ? (
                    <Badge tone="info" status="followed">
                      Followed
                    </Badge>
                  ) : (
                    <RowButton icon="plus" label={`Follow ${w.keyword}`} disabled={busy} onClick={() => follow(w)} />
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Load>
    </Panel>
  );
}

function Decay({ site }) {
  const [dimension, setDimension] = useState('page');
  const decay = useLoad(() => api.get(`/marketing/seo/sites/${site.id}/content-decay`, { dimension, limit: 50 }), [site.id, dimension]);
  return (
    <Panel
      title="Losing people"
      hint="What got at least a fifth fewer clicks from Google than in the 28 days before. Refresh the page, check that it still answers the search, and look at who moved above it."
      actions={<Tabs items={DIMENSIONS} value={dimension} onChange={setDimension} label="Group by" />}
      flush
    >
      <Load
        state={decay}
        skeleton={<Skeleton rows={3} cols={3} />}
        isEmpty={(b) => !rowsOf(b).length}
        empty={
          <Empty icon="trending-down" title="Nothing is losing people">
            No {dimension === 'page' ? 'page' : 'search'} lost a meaningful share of its clicks. This list needs Search Console to be
            connected.
          </Empty>
        }
      >
        {(body) => (
          <ul className="se-list" data-state="ready">
            {rowsOf(body).map((d) => {
              const severity = decaySeverity(d.severity);
              return (
                <li key={d.key} className="se-list-row">
                  <div className="se-two">
                    <strong className="se-wrap">{d.key}</strong>
                    <span className="muted se-num">{decayFigures(d)}</span>
                  </div>
                  <div className="se-list-side">
                    {lossText(d) && <strong className="se-loss">{lossText(d)}</strong>}
                    <Badge tone={severity.tone} status={d.severity}>
                      {severity.label}
                    </Badge>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Load>
    </Panel>
  );
}

function Voice({ site }) {
  const voice = useLoad(() => api.get(`/marketing/seo/sites/${site.id}/share-of-voice`), [site.id]);
  return (
    <Panel title="Who gets the clicks" hint={voiceSentence(itemOf(voice.data))} flush>
      <Load
        state={voice}
        skeleton={<Skeleton rows={4} cols={4} />}
        isEmpty={(b) => !itemOf(b)?.domains?.length}
        empty={
          <Empty icon="search" title="No results kept yet">
            Check the positions of the keywords you follow (Keywords tab). The first ten results of each search are kept and counted here.
          </Empty>
        }
      >
        {(body) => (
          <Table
            label="Who gets the clicks"
            rows={itemOf(body).domains}
            keyOf={(d) => d.domain}
            cols={[
              {
                key: 'domain',
                label: 'Website',
                render: (d) => (
                  <span className="se-inline">
                    {d.domain} {d.own && <Badge tone="ok">This website</Badge>}
                    {d.competitor && <Badge tone="warn">Competitor</Badge>}
                  </span>
                ),
              },
              {
                key: 'meter',
                label: 'Share of the clicks',
                width: '30%',
                render: (d) => <Meter value={d.share_pct} of={100} tone={d.own ? 'ok' : undefined} />,
              },
              { key: 'share_pct', label: 'Share', align: 'right', render: (d) => fmt.pct(d.share_pct, true) },
              { key: 'keywords', label: 'Keywords in the top 10', align: 'right', render: (d) => fmt.num(d.keywords) },
            ]}
          />
        )}
      </Load>
    </Panel>
  );
}

export function OpportunitiesTab({ site, show }) {
  return (
    <div className="ok-stack">
      <QuickWins site={site} show={show} />
      <Decay site={site} />
      <Voice site={site} />
    </div>
  );
}
