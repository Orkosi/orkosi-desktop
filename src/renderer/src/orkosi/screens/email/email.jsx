/**
 * E-mail › Overview, as a dashboard: the audience and how it is made up, what left in 30 days and how it was
 * received (the funnel), who the e-mails come from and how much of the day is used, and the last campaigns with
 * their opens and clicks. Every figure is a field of the server or a share of two (r2-mail-model.js); one nobody
 * measured says so.
 * Routes: GET /email-marketing, GET /email-marketing/campaigns (the last five), GET /email-marketing/campaigns/:id/stats.
 */
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Columns, Icon, Load, Page, Panel, Skeleton, Stats, Table, fmt, useLoad } from '../../kit.jsx';
import { campaignState } from './_words.js';
import { Funnel, SenderHealth, Stack } from './r2-mail-dash.jsx';
import { audienceParts, campaignCredits, campaignSent, campaignWhen, monthFunnel, ratio, senderWords } from './r2-mail-model.js';

const LAST = 5;
const plural = (n, one, many) => `${fmt.num(n)} ${Number(n) === 1 ? one : many}`;

export default function EmailOverview() {
  const { product, go } = useOrkosi();
  const scope = { product_slug: product?.slug };
  const state = useLoad(() => api.get('/email-marketing', scope), [product?.slug]);
  const last = useLoad(() => api.get('/email-marketing/campaigns', { ...scope, limit: LAST, offset: 0 }), [product?.slug]);
  return (
    <Page
      actions={
        <>
          <button type="button" className="btn" onClick={() => go('email-contacts', { open: 'import' })}>
            <Icon name="upload" /> Import contacts
          </button>
          <button type="button" className="btn btn-primary" onClick={() => go('email-campaigns', { open: 'new' })}>
            <Icon name="plus" /> New campaign
          </button>
        </>
      }
    >
      <Load state={state} skeleton={<Skeleton tiles={4} />}>
        {(body) => {
          const { contacts = {}, campaigns = {}, last_30d: month = {}, sender = {}, quota = {}, price = {} } = itemOf(body) || {};
          const base = Number(month.delivered) || Number(month.sent) || 0;
          const opened = ratio(month.opened, base);
          const clicked = ratio(month.clicked, base);
          const words = senderWords(sender);
          const audience = audienceParts(contacts);
          return (
            <div className="ok-stack">
              <Stats
                items={[
                  {
                    label: 'Subscribed contacts',
                    value: fmt.num(contacts.subscribed || 0),
                    hint: [
                      `${fmt.num(contacts.total || 0)} in total`,
                      contacts.not_subscribed ? `${fmt.num(contacts.not_subscribed)} not subscribed` : '',
                      `${fmt.num(contacts.new_30d || 0)} new in 30 days`,
                    ]
                      .filter(Boolean)
                      .join(' · '),
                  },
                  { label: 'E-mails sent (30 days)', value: fmt.num(month.sent || 0), hint: `${fmt.num(month.delivered || 0)} delivered` },
                  {
                    label: 'Open rate',
                    value: opened === null ? 'Not measured yet' : fmt.pct(opened),
                    hint: opened === null ? 'Once e-mails are delivered' : `${fmt.num(month.opened || 0)} opened`,
                  },
                  {
                    label: 'Click rate',
                    value: clicked === null ? 'Not measured yet' : fmt.pct(clicked),
                    hint: clicked === null ? 'Once e-mails are delivered' : `${fmt.num(month.clicked || 0)} clicked`,
                  },
                ]}
              />
              <Columns>
                <Panel title="The last 30 days" hint="From sent to clicked. Open and click rates are of the e-mails delivered.">
                  <Funnel steps={monthFunnel(month)} label="The last 30 days, from sent to clicked" />
                </Panel>
                <Panel
                  title="Who can be written to"
                  hint={`${plural(contacts.lists || 0, 'list', 'lists')}. Bounced and complaining addresses leave your audience by themselves.`}
                  actions={
                    <button type="button" className="btn btn-sm" onClick={() => go('email-contacts')}>
                      Open contacts
                    </button>
                  }
                >
                  <Stack parts={audience.parts} total={audience.total} label="Your contacts by status" />
                </Panel>
              </Columns>
              <Columns>
                <Panel
                  title="Who your e-mails come from"
                  actions={
                    <>
                      <Badge tone={words.tone} status={words.mode}>
                        {words.word}
                      </Badge>
                      <button type="button" className="btn btn-sm" onClick={() => go('email-sender')}>
                        {words.button}
                      </button>
                    </>
                  }
                >
                  <SenderHealth sender={sender} quota={quota} price={price} />
                </Panel>
                <Panel
                  title="Campaigns"
                  actions={
                    <button type="button" className="btn btn-sm" onClick={() => go('email-campaigns')}>
                      All campaigns
                    </button>
                  }
                >
                  <div className="ok-stack">
                    <span className="em-badges">
                      <Badge>{plural(campaigns.drafts || 0, 'draft', 'drafts')}</Badge>
                      <Badge tone="info">{fmt.num(campaigns.active || 0)} scheduled or sending</Badge>
                      <Badge tone="ok">{fmt.num(campaigns.sent || 0)} sent</Badge>
                    </span>
                    <span className="muted">
                      {fmt.num(month.bounced || 0)} bounced · {plural(month.complained || 0, 'complaint', 'complaints')} in the last 30
                      days.
                    </span>
                  </div>
                </Panel>
              </Columns>
              <Panel
                title="The last campaigns"
                hint="Opens and clicks are read for each from its own report."
                flush
                label="The last campaigns"
              >
                <Load state={last} skeleton={<Skeleton rows={3} cols={5} />}>
                  {(list) => <LastCampaigns rows={listOf(list)} onOpen={(id) => go('email-campaigns', { campaign: id })} />}
                </Load>
              </Panel>
            </div>
          );
        }}
      </Load>
    </Page>
  );
}

/** The last campaigns, with the opens and clicks each one's report says. */
function LastCampaigns({ rows, onOpen }) {
  const cols = [
    {
      key: 'name',
      label: 'Campaign',
      render: (row) => (
        <span className="em-cell">
          <span>{row.name}</span>
          <span className="muted">{row.subject || 'No subject yet'}</span>
        </span>
      ),
    },
    {
      key: 'status',
      label: 'State',
      render: (row) => {
        const [state, tone] = campaignState(row);
        return (
          <Badge tone={tone} status={row.status}>
            {state}
          </Badge>
        );
      },
    },
    {
      key: 'sent',
      label: 'Sent',
      align: 'right',
      render: (row) => {
        const sent = campaignSent(row);
        return sent ? `${fmt.num(sent.sent)} of ${fmt.num(sent.of)}` : '—';
      },
    },
    { key: 'opened', label: 'Opened', align: 'right', render: (row) => <Figure row={row} field="opened" /> },
    { key: 'clicked', label: 'Clicked', align: 'right', render: (row) => <Figure row={row} field="clicked" /> },
    {
      key: 'credits',
      label: 'Credits',
      align: 'right',
      render: (row) => {
        const credits = campaignCredits(row);
        return credits === null ? '—' : fmt.num(credits);
      },
    },
    {
      key: 'when',
      label: 'When',
      render: (row) => {
        const when = campaignWhen(row);
        if (!when) return '';
        return when.kind === 'leaves' ? `Leaves ${fmt.time(when.at)}` : fmt.ago(when.at);
      },
    },
  ];
  return <Table label="The last campaigns" cols={cols} rows={rows} onRow={(row) => onOpen(row.id)} empty="No campaign yet." />;
}

/** One figure of a campaign's report: the count and its share of the delivered; "—" for a draft. */
function Figure({ row, field }) {
  const skip = row.status === 'draft' || row.status === 'scheduled' || !Number(row.sent_count);
  const stats = useLoad(() => api.get(`/email-marketing/campaigns/${seg(row.id)}/stats`), [row.id], { skip });
  if (skip) return '—';
  if (stats.error) return <span className="muted">Not read</span>;
  if (stats.data === undefined) return <Skeleton lines={1} className="rm-inline" />;
  const s = itemOf(stats.data) || {};
  const c = s.counts || {};
  const pct = field === 'opened' ? s.rates?.open_pct : s.rates?.click_pct;
  if (s.tracking?.missing) return <span className="muted">Not reported yet</span>;
  return (
    <span className="em-cell">
      <span>{fmt.num(c[field] || 0)}</span>
      {pct !== undefined && pct !== null && <span className="muted">{fmt.pct(pct, true)}</span>}
    </span>
  );
}
