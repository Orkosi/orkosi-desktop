/**
 * _campaign-results.jsx: the report of a campaign that left (or is leaving, waits, failed): the funnel from the
 * recipients to the clicks, the eight figures of the website's Results card, what came back, who received it with
 * each one's outcome, and what was sent. Read again every few seconds while it is going out; a button reads it again
 * at any time. The server answers one aggregate per campaign (GET …/stats): there is no series over time and no count
 * per link to draw, so none is drawn.
 * Routes: GET /email-marketing/campaigns/:id/stats, …/recipients, …/preview, POST …/cancel,
 * POST /email-marketing/templates/from-campaign.
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import {
  Badge,
  Columns,
  Facts,
  Icon,
  Load,
  Meter,
  Page,
  Panel,
  Skeleton,
  Stats,
  Table,
  fmt,
  useAct,
  useConfirm,
  useLoad,
} from '../../kit.jsx';
import { MailText, Note, Pager, Pick, count } from './_parts.jsx';
import { campaignState, pauseNotice, trackingNotice } from './_words.js';
import { Funnel, ReturnRates } from './r2-mail-dash.jsx';
import { OUTCOME, RECIPIENT_FILTERS, campaignFunnel, leftOutSentence, outcomeOf, returnRates } from './r2-mail-model.js';

const LIMIT = 50;

export default function CampaignResults({ campaign, onBack, reload }) {
  const { go } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [status, setStatus] = useState('');
  const [offset, setOffset] = useState(0);
  const path = `/email-marketing/campaigns/${seg(campaign.id)}`;
  const leaving = ['sending', 'paused'].includes(campaign.status);
  const every = leaving ? 5000 : 0;
  const stats = useLoad(() => api.get(`${path}/stats`), [campaign.id], { every });
  const people = useLoad(() => api.get(`${path}/recipients`, { status, limit: LIMIT, offset }), [campaign.id, status, offset], { every });
  const preview = useLoad(() => api.get(`${path}/preview`), [campaign.id]);
  const now = { ...campaign, ...(itemOf(stats.data) || {}) };
  const [words, tone] = campaignState(now);
  const waits = pauseNotice(now);
  const again = () => {
    stats.reload(true);
    people.reload(true);
  };

  const cancel = async () => {
    const yes = await confirm({
      title: 'Cancel this campaign?',
      body: 'Queued e-mails will not be sent. The ones already sent stay sent.',
      yes: 'Cancel campaign',
      danger: true,
    });
    if (yes && (await run(() => api.post(`${path}/cancel`), 'Campaign cancelled.'))) reload();
  };

  return (
    <Page
      title={campaign.name}
      hint={campaign.subject}
      back={{ label: 'Campaigns', onClick: onBack }}
      actions={
        <>
          <Badge tone={tone} status={now.status}>
            {words}
          </Badge>
          <button
            type="button"
            className="btn"
            aria-label="Read the results again"
            title="Read again"
            onClick={again}
            disabled={stats.loading}
          >
            <Icon name="refresh-cw" /> Read again
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await api.post('/email-marketing/templates/from-campaign', { campaign_id: Number(campaign.id) || campaign.id });
              }, 'Kept as a template.')
            }
          >
            <Icon name="copy" /> Keep as a template
          </button>
          {['sending', 'paused'].includes(now.status) && (
            <button type="button" className="btn btn-danger" disabled={busy} onClick={cancel}>
              Cancel campaign
            </button>
          )}
        </>
      }
    >
      {asking}
      <div className="ok-stack">
        {waits && (
          <Note
            tone="warn"
            title={waits.title}
            action={
              now.pause_reason === 'bounce_rate' && (
                <button type="button" className="btn btn-sm" onClick={() => go('email-contacts')}>
                  Open Contacts
                </button>
              )
            }
          >
            {[
              waits.message,
              waits.next,
              now.warmup_state === 'waiting' && now.warmup_until ? `Next step after ${fmt.time(now.warmup_until)}.` : '',
            ]
              .filter(Boolean)
              .join(' ')}
          </Note>
        )}
        {now.status === 'failed' && now.last_error && (
          <Note tone="bad" title="This campaign could not be sent.">
            {now.last_error}
          </Note>
        )}
        <Load state={stats} skeleton={<Skeleton tiles={4} />}>
          {(body) => {
            const s = itemOf(body) || {};
            const c = s.counts || {};
            const r = s.rates || {};
            const silent = trackingNotice(s);
            const waiting = (c.queued || 0) + (c.sending || 0);
            const measured = !s.tracking?.missing && c.sent > 0;
            const rate = (value) => (measured && value !== null && value !== undefined ? fmt.pct(value, true) : undefined);
            const left = leftOutSentence(s);
            return (
              <>
                {silent && <Note tone="warn">{silent}</Note>}
                {leaving && c.recipients > 0 && <Meter value={c.sent} of={c.recipients} tone="ok" />}
                <Stats
                  items={[
                    {
                      label: 'Recipients',
                      value: fmt.num(c.recipients || 0),
                      hint: waiting ? `${fmt.num(waiting)} still queued` : `${fmt.num(c.suppressed || 0)} suppressed`,
                    },
                    {
                      label: 'Delivered',
                      value: measured ? fmt.num(c.delivered || 0) : 'Not reported yet',
                      hint: measured ? `${rate(r.delivered_pct)} of ${fmt.num(c.sent || 0)} sent` : `${fmt.num(c.sent || 0)} sent`,
                    },
                    {
                      label: 'Opened',
                      value: measured ? fmt.num(c.opened || 0) : 'Not reported yet',
                      hint: measured ? `${rate(r.open_pct)} · ${count(c.opens_total, 'open', 'opens')}` : undefined,
                    },
                    {
                      label: 'Clicked',
                      value: measured ? fmt.num(c.clicked || 0) : 'Not reported yet',
                      hint: measured ? `${rate(r.click_pct)} · ${count(c.clicks_total, 'click', 'clicks')}` : undefined,
                    },
                  ]}
                />
                <Columns>
                  <Panel title="From the recipients to the clicks" hint="Open and click rates are of the e-mails delivered.">
                    <Funnel steps={campaignFunnel(c)} label="From the recipients to the clicks" />
                  </Panel>
                  <Panel title="What came back" hint="Each as a share of the e-mails sent. Unsubscribes are the ones this campaign caused.">
                    {measured ? (
                      <ReturnRates rates={returnRates(s)} />
                    ) : (
                      <p className="ok-none muted">Nothing is reported until the e-mails are delivered.</p>
                    )}
                  </Panel>
                </Columns>
                <Panel title="About this campaign">
                  <Facts
                    items={[
                      ['Sent to', campaign.list_name || 'Everyone subscribed'],
                      ['Started', fmt.time(campaign.started_at)],
                      ['Finished', fmt.time(campaign.completed_at)],
                      ['Not sent', c.failed ? fmt.num(c.failed) : null],
                      [
                        'Credits',
                        s.charged_credits
                          ? `${count(s.charged_credits, 'credit', 'credits')} charged${s.estimated_credits ? ` (estimated ${fmt.num(s.estimated_credits)})` : ''}`
                          : s.estimated_credits
                            ? `Estimated ${count(s.estimated_credits, 'credit', 'credits')}; nothing charged yet`
                            : null,
                      ],
                      ['Left out', left],
                    ]}
                  />
                </Panel>
              </>
            );
          }}
        </Load>
        <Panel
          title="Who received it"
          flush
          actions={
            <Pick
              name="Show"
              value={status}
              onChange={(v) => {
                setStatus(v);
                setOffset(0);
              }}
              options={RECIPIENT_FILTERS}
            />
          }
        >
          <Load state={people} skeleton={<Skeleton rows={4} cols={4} />}>
            {(body) => (
              <>
                <Table
                  label="Who received it"
                  rows={listOf(body)}
                  empty="No recipient in this state."
                  cols={[
                    { key: 'email', label: 'Recipient' },
                    {
                      key: 'status',
                      label: 'Outcome',
                      render: (row) => {
                        const outcome = outcomeOf(row);
                        const [label, t] = OUTCOME[outcome] || [fmt.words(outcome), 'muted'];
                        return (
                          <Badge tone={t} status={outcome}>
                            {label}
                          </Badge>
                        );
                      },
                    },
                    { key: 'sent_at', label: 'Sent', render: (row) => fmt.time(row.sent_at) || '—' },
                    { key: 'opened_at', label: 'Opened', render: (row) => fmt.time(row.opened_at) || '—' },
                    { key: 'clicked_at', label: 'Clicked', render: (row) => fmt.time(row.clicked_at) || '—' },
                    {
                      key: 'detail',
                      label: 'Detail',
                      render: (row) => <span className="muted">{row.error || row.bounce_type || '—'}</span>,
                    },
                  ]}
                />
                <Pager offset={offset} limit={LIMIT} shown={listOf(body).length} total={totalOf(body)} onOffset={setOffset} />
              </>
            )}
          </Load>
        </Panel>
        <Panel title="What was sent" hint="As text, with the name of an example person.">
          <Load state={preview} skeleton={<Skeleton lines={4} />}>
            {(body) => {
              const mail = itemOf(body) || {};
              return <MailText from={mail.from} subject={mail.subject} text={mail.text} html={mail.html} />;
            }}
          </Load>
        </Panel>
      </div>
    </Page>
  );
}
