/**
 * E-mail › Campaigns: every campaign with how it did, a new one from nothing or a template, and one opened in the
 * same screen: written and sent in _campaign-editor.jsx, read back in _campaign-results.jsx.
 * Routes: GET/POST /email-marketing/campaigns, GET/DELETE /email-marketing/campaigns/:id,
 * GET /email-marketing/templates, GET /email-marketing/templates/starters.
 */
import { useEffect, useState } from 'react';
import { api, itemOf, listOf, seg, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Modal, Page, Panel, Table, Tabs, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Pager, Pick, Text } from './_parts.jsx';
import { campaignState, deleteDraft } from './_words.js';
import CampaignEditor from './_campaign-editor.jsx';
import CampaignResults from './_campaign-results.jsx';

const LIMIT = 25;
const TABS = [
  { id: '', label: 'All' },
  { id: 'draft', label: 'Drafts' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'sending', label: 'Sending' },
  { id: 'paused', label: 'Paused' },
  { id: 'sent', label: 'Sent' },
];

export default function EmailCampaigns() {
  const { product, params } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [status, setStatus] = useState('');
  const [offset, setOffset] = useState(0);
  const [opened, setOpened] = useState(params.campaign || null);
  const [making, setMaking] = useState(params.open === 'new' ? {} : null);
  const scope = { product_slug: product?.slug };
  const list = useLoad(
    () => api.get('/email-marketing/campaigns', { ...scope, status, limit: LIMIT, offset }),
    [product?.slug, status, offset],
    { every: 15000 },
  );
  useEffect(() => setOpened(params.campaign || null), [product?.slug, params.campaign]);

  if (opened)
    return (
      <Campaign
        id={opened}
        onBack={() => {
          setOpened(null);
          list.reload(true);
        }}
      />
    );

  const remove = async (row) => {
    if (!(await confirm(deleteDraft(row.name)))) return;
    if (await run(() => api.del(`/email-marketing/campaigns/${seg(row.id)}`), 'Draft deleted.')) list.reload(true);
  };
  const cols = [
    {
      key: 'name',
      label: 'Campaign',
      render: (row) => (
        <span className="em-cell">
          <span>{row.name}</span>
          <span className="muted">{row.subject}</span>
        </span>
      ),
    },
    {
      key: 'status',
      label: 'State',
      render: (row) => {
        const [words, tone] = campaignState(row);
        return <Badge tone={tone}>{words}</Badge>;
      },
    },
    { key: 'list_name', label: 'To', render: (row) => row.list_name || 'Everyone subscribed' },
    {
      key: 'sent_count',
      label: 'Sent',
      align: 'right',
      render: (row) => (row.recipients_total ? `${fmt.num(row.sent_count || 0)} of ${fmt.num(row.recipients_total)}` : ''),
    },
    {
      key: 'at',
      label: 'When',
      render: (row) =>
        row.status === 'scheduled' ? `Leaves ${fmt.time(row.scheduled_at)}` : fmt.ago(row.completed_at || row.started_at || row.updated_at),
    },
    {
      key: 'act',
      label: '',
      width: 40,
      render: (row) =>
        row.status === 'draft' ? (
          <button
            type="button"
            className="icon-btn"
            aria-label={`Delete ${row.name}`}
            disabled={busy}
            onClick={(e) => {
              e.stopPropagation();
              remove(row);
            }}
            onKeyDown={(e) => e.stopPropagation()}
          >
            <Icon name="trash-2" />
          </button>
        ) : null,
    },
  ];
  return (
    <Page
      actions={
        <button type="button" className="btn btn-primary" onClick={() => setMaking({})}>
          <Icon name="plus" /> New campaign
        </button>
      }
    >
      {asking}
      {making && (
        <NewCampaign
          onClose={() => setMaking(null)}
          onMade={(id) => {
            setMaking(null);
            setOpened(id);
          }}
        />
      )}
      <Tabs
        items={TABS}
        value={status}
        onChange={(id) => {
          setStatus(id);
          setOffset(0);
        }}
        label="Which campaigns"
      />
      <Panel flush label="Campaigns">
        <Load
          state={list}
          isEmpty={(body) => !listOf(body).length && !status && !offset}
          empty={
            <Empty
              icon="megaphone"
              title="No campaign yet"
              action={
                <button type="button" className="btn btn-primary" onClick={() => setMaking({})}>
                  New campaign
                </button>
              }
            >
              Write one e-mail and send it to everyone who agreed to hear from you.
            </Empty>
          }
        >
          {(body) => (
            <>
              <Table
                label="Campaigns"
                cols={cols}
                rows={listOf(body)}
                onRow={(row) => setOpened(row.id)}
                empty="No campaign is in this state."
              />
              <Pager offset={offset} limit={LIMIT} shown={listOf(body).length} total={totalOf(body)} onOffset={setOffset} />
            </>
          )}
        </Load>
      </Panel>
    </Page>
  );
}

function NewCampaign({ onClose, onMade }) {
  const { product } = useOrkosi();
  const { run, busy } = useAct();
  const [name, setName] = useState('');
  const [from, setFrom] = useState('');
  const own = useLoad(() => api.get('/email-marketing/templates', { limit: 100 }), []);
  const starters = useLoad(() => api.get('/email-marketing/templates/starters', { product_slug: product?.slug }), [product?.slug]);
  const make = async () => {
    const [kind, ...rest] = from.split(':');
    const body = { name: name.trim(), audience_scope: 'product' };
    if (kind === 'own') body.template_id = Number(rest.join(':')) || rest.join(':');
    if (kind === 'starter') body.starter_key = rest.join(':');
    const out = itemOf(await run(() => api.post('/email-marketing/campaigns', body, { product_slug: product?.slug })));
    if (out?.id) onMade(out.id);
  };
  return (
    <Modal
      title="New campaign"
      hint="Nothing is sent until you read it and send it yourself."
      onClose={onClose}
      onSubmit={make}
      yes="Write it"
      busy={busy}
      disabled={!name.trim()}
    >
      <div className="ok-form">
        <Text label="Name" hint="Only you see it." value={name} onChange={setName} autoFocus />
        <Pick
          label="Start from"
          value={from}
          onChange={setFrom}
          options={[
            ['', 'An empty e-mail'],
            ...listOf(own.data).map((t) => [`own:${t.id}`, `Your template: ${t.name}`]),
            ...listOf(starters.data).map((t) => [`starter:${t.key}`, `Ready-made: ${t.name}`]),
          ]}
        />
      </div>
    </Modal>
  );
}

/** One campaign: a draft or a scheduled one is written, any other is read back. */
function Campaign({ id, onBack }) {
  const state = useLoad(() => api.get(`/email-marketing/campaigns/${seg(id)}`), [id]);
  const campaign = itemOf(state.data);
  if (!campaign)
    return (
      <Page title="Campaign" hint="" back={{ label: 'Campaigns', onClick: onBack }}>
        <Load state={state}>{() => null}</Load>
      </Page>
    );
  const Screen = ['draft', 'scheduled'].includes(campaign.status) ? CampaignEditor : CampaignResults;
  return <Screen key={campaign.id} campaign={campaign} onBack={onBack} reload={state.reload} />;
}
