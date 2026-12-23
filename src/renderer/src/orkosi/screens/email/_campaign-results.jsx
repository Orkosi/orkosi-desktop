/**
 * _campaign-results.jsx: a campaign that left (or is leaving, waits, failed): how it was received, who got it, and
 * what was sent. Read again every few seconds while it is going out.
 * Routes: GET /email-marketing/campaigns/:id/stats, …/recipients, …/preview, POST …/cancel,
 * POST /email-marketing/templates/from-campaign.
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Facts, Icon, Load, Meter, Page, Panel, Stats, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { MailText, Note, Pager, Pick, count } from './_parts.jsx';
import { RECIPIENT_STATUS, campaignState, pauseNotice, trackingNotice } from './_words.js';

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
          <Badge tone={tone}>{words}</Badge>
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
            {[waits.message, waits.next].filter(Boolean).join(' ')}
          </Note>
        )}
        {now.status === 'failed' && now.last_error && (
          <Note tone="bad" title="This campaign could not be sent.">
            {now.last_error}
          </Note>
        )}
        <Load state={stats}>
          {(body) => {
            const s = itemOf(body) || {};
            const c = s.counts || {};
            const r = s.rates || {};
            const silent = trackingNotice(s);
            const rate = (value) => (value === null || value === undefined ? undefined : fmt.pct(value, true));
            return (
              <>
                {silent && <Note tone="warn">{silent}</Note>}
                {leaving && c.recipients > 0 && <Meter value={c.sent} of={c.recipients} tone="ok" />}
                <Stats
                  items={[
                    { label: 'Sent', value: fmt.num(c.sent || 0), hint: `of ${fmt.num(c.recipients || 0)} people` },
                    { label: 'Delivered', value: fmt.num(c.delivered || 0), hint: rate(r.delivered_pct) },
                    { label: 'Opened', value: fmt.num(c.opened || 0), hint: rate(r.open_pct) },
                    { label: 'Clicked', value: fmt.num(c.clicked || 0), hint: rate(r.click_pct) },
                    { label: 'Came back', value: fmt.num(c.bounced || 0), hint: rate(r.bounce_pct), tone: c.bounced ? 'warn' : undefined },
                    { label: 'Unsubscribed', value: fmt.num(c.unsubscribed || 0), hint: rate(r.unsubscribe_pct) },
                  ]}
                />
                <Panel title="About this campaign">
                  <Facts
                    items={[
                      ['Sent to', campaign.list_name || 'Everyone subscribed'],
                      ['Started', fmt.time(campaign.started_at)],
                      ['Finished', fmt.time(campaign.completed_at)],
                      ['Marked as spam', c.complained ? fmt.num(c.complained) : null],
                      ['Not sent', c.failed ? fmt.num(c.failed) : null],
                      ['Left out', s.held_back ? `${fmt.num(s.held_back)} addresses not confirmed` : null],
                      ['Cost', s.charged_credits ? count(s.charged_credits, 'credit', 'credits') : null],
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
              name="State"
              value={status}
              onChange={(v) => {
                setStatus(v);
                setOffset(0);
              }}
              options={[['', 'Everyone'], ...Object.entries(RECIPIENT_STATUS).map(([id, [label]]) => [id, label])]}
            />
          }
        >
          <Load state={people}>
            {(body) => (
              <>
                <Table
                  label="Who received it"
                  rows={listOf(body)}
                  empty="Nobody in this state."
                  cols={[
                    { key: 'email', label: 'Address' },
                    {
                      key: 'status',
                      label: 'State',
                      render: (row) => {
                        const [label, t] = row.bounced_at
                          ? ['Came back', 'bad']
                          : row.complained_at
                            ? ['Marked as spam', 'bad']
                            : row.delivered_at
                              ? ['Delivered', 'ok']
                              : RECIPIENT_STATUS[row.status] || [fmt.words(row.status)];
                        return (
                          <span className="em-cell">
                            <span>
                              <Badge tone={t}>{label}</Badge>
                            </span>
                            {row.error && <span className="muted">{row.error}</span>}
                          </span>
                        );
                      },
                    },
                    { key: 'sent_at', label: 'Sent', render: (row) => fmt.time(row.sent_at) },
                    { key: 'opened_at', label: 'Opened', render: (row) => fmt.time(row.opened_at) || 'Not yet' },
                    { key: 'clicked_at', label: 'Clicked', render: (row) => fmt.time(row.clicked_at) || 'Not yet' },
                  ]}
                />
                <Pager offset={offset} limit={LIMIT} shown={listOf(body).length} total={totalOf(body)} onOffset={setOffset} />
              </>
            )}
          </Load>
        </Panel>
        <Panel title="What was sent" hint="As text, with the name of an example person.">
          <Load state={preview}>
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
