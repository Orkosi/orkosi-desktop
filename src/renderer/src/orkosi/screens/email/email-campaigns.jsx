/**
 * E-mail › Campaigns: every campaign with how it did, a new one from nothing or a template, and one opened in the
 * same screen: written and sent in _campaign-editor.jsx, read back in _campaign-results.jsx. While the workspace has
 * no sender, the page says so before a campaign is written (the website's SenderNeededNotice). The list reads again
 * by itself only while a campaign is sending or paused.
 * Routes: GET/POST /email-marketing/campaigns, GET/DELETE /email-marketing/campaigns/:id, GET /email-marketing/sender,
 * GET /email-marketing/templates, GET /email-marketing/templates/starters.
 */
import { useEffect, useState } from 'react';
import { api, itemOf, listOf, seg, totalOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Load, Modal, Page, Panel, Skeleton, Table, Tabs, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Note, Pager, Pick, Text } from './_parts.jsx';
import { campaignState, deleteDraft } from './_words.js';
import { anyMoving, campaignCredits, campaignSent, campaignWhen, needsSender, pauseLine } from './r2-mail-model.js';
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

/** The workspace's sender as GET /email-marketing/sender answers it; undefined while it is read, null when it could not be. */
function useSender() {
  const state = useLoad(() => api.get('/email-marketing/sender'), []);
  return state.error ? null : state.data === undefined ? undefined : itemOf(state.data) || null;
}

/** What a campaign needs before it can leave, said before one is written. Nothing once the workspace has a sender. */
export function SenderNeeded({ sender, compact = false }) {
  const { go } = useOrkosi();
  if (!needsSender(sender)) return null;
  const open = (
    <button type="button" className="btn btn-sm" onClick={() => go('email-sender')}>
      Add a sender address
    </button>
  );
  if (compact)
    return (
      <Note tone="warn" action={open}>
        You can write this campaign now and send a test to the address you sign in with. To send it to your contacts it needs a sender
        address first.
      </Note>
    );
  return (
    <Note tone="warn" title="Add a sender address before you send a campaign" action={open}>
      A campaign leaves from an address of yours: the one your recipients see and answer. Any address you own works. On your own domain the
      e-mail is sent as that address once its DNS records are in place; with a personal mailbox or a domain not verified yet, it goes out on
      your behalf from our sending address and the replies come to you. Until you add one, you can write a campaign and send a test to the
      address you sign in with.
    </Note>
  );
}

export default function EmailCampaigns() {
  const { product, params } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [status, setStatus] = useState('');
  const [offset, setOffset] = useState(0);
  const [opened, setOpened] = useState(params.campaign || null);
  const [making, setMaking] = useState(params.open === 'new' ? {} : null);
  const [moving, setMoving] = useState(false);
  const scope = { product_slug: product?.slug };
  const sender = useSender();
  const list = useLoad(
    () => api.get('/email-marketing/campaigns', { ...scope, status, limit: LIMIT, offset }),
    [product?.slug, status, offset],
    // (a campaign that is going out or waiting to go on changes by itself: the list follows it, and only then)
    { every: moving ? 30000 : 0 },
  );
  useEffect(() => setOpened(params.campaign || null), [product?.slug, params.campaign]);
  useEffect(() => {
    if (list.data !== undefined) setMoving(anyMoving(listOf(list.data)));
  }, [list.data]);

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
          <span className="muted">{row.subject || 'No subject yet'}</span>
        </span>
      ),
    },
    {
      key: 'status',
      label: 'State',
      render: (row) => {
        const [words, tone] = campaignState(row);
        const line = pauseLine(row);
        return (
          <span className="em-cell">
            <span>
              <Badge tone={tone} status={row.status}>
                {words}
              </Badge>
            </span>
            {line && <span className="muted">{line}</span>}
          </span>
        );
      },
    },
    {
      key: 'list_name',
      label: 'To',
      render: (row) => `${row.list_name || 'Everyone subscribed'}${row.audience_scope === 'workspace' ? ' · the whole workspace' : ''}`,
    },
    {
      key: 'sent_count',
      label: 'Sent',
      align: 'right',
      render: (row) => {
        const sent = campaignSent(row);
        return sent ? `${fmt.num(sent.sent)} of ${fmt.num(sent.of)}` : '—';
      },
    },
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
      key: 'at',
      label: 'When',
      render: (row) => {
        const when = campaignWhen(row);
        if (!when) return '';
        return when.kind === 'leaves' ? `Leaves ${fmt.time(when.at)}` : fmt.ago(when.at);
      },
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
          sender={sender}
          onClose={() => setMaking(null)}
          onMade={(id) => {
            setMaking(null);
            setOpened(id);
          }}
        />
      )}
      <div className="ok-stack">
        <SenderNeeded sender={sender} />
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
            skeleton={<Skeleton rows={4} cols={5} />}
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
                Pick the audience, write the message, read it, send a test to yourself, then send or schedule.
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
      </div>
    </Page>
  );
}

const SCOPES = [
  ['product', 'The contacts of this product'],
  ['workspace', 'Every contact of the workspace'],
];

function NewCampaign({ sender, onClose, onMade }) {
  const { product } = useOrkosi();
  const { run, busy } = useAct();
  const [name, setName] = useState('');
  const [from, setFrom] = useState('');
  const [scope, setScope] = useState('product');
  const own = useLoad(() => api.get('/email-marketing/templates', { limit: 100 }), []);
  const starters = useLoad(() => api.get('/email-marketing/templates/starters', { product_slug: product?.slug }), [product?.slug]);
  const [kind, ...rest] = from.split(':');
  const ref = rest.join(':');
  const chosen =
    kind === 'own'
      ? listOf(own.data).find((t) => String(t.id) === ref)
      : kind === 'starter'
        ? listOf(starters.data).find((t) => t.key === ref)
        : null;
  const make = async () => {
    const body = { name: name.trim(), audience_scope: scope };
    if (kind === 'own') body.template_id = Number(ref) || ref;
    if (kind === 'starter') body.starter_key = ref;
    const out = itemOf(await run(() => api.post('/email-marketing/campaigns', body, { product_slug: product?.slug })));
    if (out?.id) onMade(out.id);
  };
  return (
    <Modal
      title="New campaign"
      hint="Give it a working name; recipients never see it. Nothing is sent until you read it and send it yourself."
      onClose={onClose}
      onSubmit={make}
      yes="Write it"
      busy={busy}
      disabled={!name.trim()}
    >
      <div className="ok-form">
        <Text label="Name" value={name} onChange={setName} autoFocus placeholder="October newsletter" />
        <Pick
          label="Start from"
          hint={
            chosen
              ? chosen.description || 'The e-mail starts as this one; every word can be changed.'
              : 'An empty e-mail with your brand header. You write it in Markdown or HTML.'
          }
          value={from}
          onChange={setFrom}
          options={[
            ['', 'A blank e-mail'],
            ...listOf(starters.data).map((t) => [`starter:${t.key}`, `Ready-made: ${t.name}`]),
            ...listOf(own.data).map((t) => [`own:${t.id}`, `Your template: ${t.name}`]),
          ]}
        />
        <Pick
          label="Who it goes to"
          hint="The subscribed contacts only. The list can be narrowed in the editor."
          value={scope}
          onChange={setScope}
          options={SCOPES}
        />
        <SenderNeeded sender={sender} compact />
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
        <Load state={state} skeleton={<Skeleton tiles={4} />}>
          {() => null}
        </Load>
      </Page>
    );
  const Screen = ['draft', 'scheduled'].includes(campaign.status) ? CampaignEditor : CampaignResults;
  return <Screen key={campaign.id} campaign={campaign} onBack={onBack} reload={state.reload} />;
}
