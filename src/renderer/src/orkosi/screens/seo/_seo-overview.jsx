/**
 * _seo-overview.jsx — the Overview tab of SEO: where the website stands on one screen, read from what is already
 * known (nothing here is asked anew, so opening it is free), and what repeats on its own.
 *
 *   GET /api/marketing/seo/sites/:id/overview            the audit, the followed keywords, Search Console, links, AI
 *   POST /api/marketing/seo/sites/:id/authority/refresh  reads the public authority numbers again
 */
import { api, itemOf } from '../../api.js';
import { Chart, Columns, Facts, Load, Panel, Stats, fmt, useAct, useLoad } from '../../kit.jsx';
import { numOr, scoreTone, share, useSeoPrices } from './_parts.jsx';
import { Schedules } from './_seo-settings.jsx';

export default function OverviewTab({ site, show }) {
  const prices = useSeoPrices(site.id);
  const read = useLoad(() => api.get(`/marketing/seo/sites/${site.id}/overview`), [site.id]);
  const { run, busy } = useAct();
  const again = async () => {
    if (await run(() => api.post(`/marketing/seo/sites/${site.id}/authority/refresh`, {}), 'The numbers are being read again.'))
      read.reload(true);
  };
  const more = (tab) => (
    <button type="button" className="btn btn-sm btn-ghost" onClick={() => show(tab)}>
      See all
    </button>
  );
  return (
    <div className="ok-stack">
      <Load state={read}>
        {(body) => {
          const { audit, tracking, search, backlinks, authority, ai } = itemOf(body) || {};
          const at = tracking?.positions || {};
          const total = search?.totals?.current || {};
          const sources = authority?.sources || [];
          return (
            <>
              <Columns>
                <Panel title="Audit" actions={more('audit')}>
                  <Stats
                    items={[
                      {
                        label: 'Score',
                        value: numOr(audit?.score, 'None yet'),
                        tone: scoreTone(audit?.score),
                        hint: audit?.change
                          ? `${audit.change > 0 ? 'up' : 'down'} ${Math.abs(audit.change)} since the one before`
                          : undefined,
                      },
                      { label: 'To fix', value: numOr(audit?.failing, '0') },
                      { label: 'Warnings', value: numOr(audit?.warnings, '0') },
                    ]}
                  />
                </Panel>
                <Panel title="Keywords" actions={more('keywords')}>
                  <Stats
                    items={[
                      { label: 'Followed', value: numOr(tracking?.keywords, '0') },
                      { label: 'Average position', value: numOr(tracking?.average_position, 'Not known') },
                      { label: 'Visibility', value: share(tracking?.visibility_pct) },
                    ]}
                  />
                  <Facts
                    items={[
                      ['In the top 3', numOr(at.top_3)],
                      ['In the top 10', numOr(at.top_10)],
                      ['In the top 20', numOr(at.top_20)],
                      ['Not in the results', numOr(at.not_ranking)],
                      ['Moved up', numOr(tracking?.movement?.up)],
                      ['Moved down', numOr(tracking?.movement?.down)],
                    ]}
                  />
                </Panel>
              </Columns>
              <Panel
                title="From Google Search"
                hint={search?.connected ? `The last ${search.days || 28} days.` : undefined}
                actions={more('console')}
              >
                {search?.connected ? (
                  <>
                    <Stats
                      items={[
                        { label: 'Clicks', value: numOr(total.clicks, '0') },
                        { label: 'Times shown', value: numOr(total.impressions, '0') },
                        { label: 'Clicked when shown', value: total.ctr === undefined ? 'Not known' : fmt.pct(total.ctr) },
                        { label: 'Average position', value: numOr(total.position && Math.round(total.position * 10) / 10, 'Not known') },
                      ]}
                    />
                    <Chart
                      label="Clicks from Google"
                      series={[{ label: 'Clicks', points: (search.points || []).map((p) => ({ x: p.date, y: p.clicks })) }]}
                    />
                  </>
                ) : (
                  <p className="muted">Connect Google Search Console to see how many people find the website on Google.</p>
                )}
              </Panel>
              <Columns>
                <Panel title="Links to the website" actions={more('backlinks')}>
                  <Facts
                    items={[
                      ['Authority', numOr(backlinks?.authority)],
                      ['Links', numOr(backlinks?.backlinks)],
                      ['Websites linking', numOr(backlinks?.referring_domains)],
                      ['Read', backlinks?.fetched_at ? fmt.ago(backlinks.fetched_at) : 'Not read yet'],
                    ]}
                  />
                </Panel>
                <Panel title="AI visibility" actions={more('ai')}>
                  <Facts
                    items={[
                      ['Score', numOr(ai?.score)],
                      ['Named in', ai?.answers ? `${share(ai.mention_rate)} of ${fmt.num(ai.answers)} answers` : 'No answer read yet'],
                      ['Linked in', ai?.answers ? `${share(ai.citation_rate)} of them` : null],
                    ]}
                  />
                </Panel>
              </Columns>
              {sources.length > 0 && (
                <Panel
                  title="Authority"
                  hint="How strong others say the website is."
                  actions={
                    <button type="button" className="btn btn-sm" disabled={busy} onClick={again}>
                      Read again
                    </button>
                  }
                >
                  <Facts
                    items={sources.map((s) => [
                      s.label,
                      s.score === null || s.score === undefined ? s.message || 'Not known' : `${s.score}${s.scale ? ` of ${s.scale}` : ''}`,
                    ])}
                  />
                </Panel>
              )}
            </>
          );
        }}
      </Load>
      <Schedules site={site} prices={prices} />
    </div>
  );
}
