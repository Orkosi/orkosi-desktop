/**
 * _audiences.jsx — the Audiences tab of Ads: the ideal customers of the product (written here, or drafted by Orkosi
 * from what it knows, which is paid), and the audiences kept at Meta on an account of the workspace's own.
 *
 *   GET|POST /api/marketing/ads/icps?product      PATCH|DELETE /api/marketing/ads/icps/:id
 *   POST /api/marketing/ads/icps/draft            `{ product_slug, hint }` (spends)
 *   GET  /api/marketing/ads/accounts/:id/audiences-made        POST …/:audienceId/refresh   DELETE …/:audienceId
 *   (making one: _audience-form.jsx)
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Field, Icon, Load, Modal, Panel, Skeleton, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import NewAudience, { describe } from './_audience-form.jsx';
import { GENDERS, countryName, genderOf } from './_campaign-model.js';
import { CountryPicker } from './_campaign-pickers.jsx';
import { RowButton, costWords, count, linesOf, usePrices } from './_parts.jsx';

const LISTS = [
  ['interests', 'Interested in'],
  ['pains', 'What bothers them'],
  ['goals', 'What they want'],
  ['objections', 'Why they hesitate'],
];
/** Where an ideal customer is reached, as the server names the channels. */
const CHANNELS = [
  ['instagram', 'Instagram'],
  ['facebook', 'Facebook'],
  ['google', 'Google search'],
  ['youtube', 'YouTube'],
  ['linkedin', 'LinkedIn'],
  ['tiktok', 'TikTok'],
];
const channelWords = (ids) => (ids || []).map((id) => CHANNELS.find((c) => c[0] === id)?.[1] || fmt.words(id)).join(', ');

function EditIcp({ icp, onClose, onSaved }) {
  const { product } = useOrkosi();
  const d = icp?.demographics || {};
  const [form, setForm] = useState({
    name: icp?.name || '',
    summary: icp?.summary || '',
    from: d.age_min ? String(d.age_min) : '',
    to: d.age_max ? String(d.age_max) : '',
    countries: (d.countries || []).map((c) => String(c).toUpperCase()),
    titles: (d.job_titles || []).join('\n'),
    gender: genderOf(d.genders),
    channels: icp?.channels || [],
    tone: icp?.tone || '',
    ...Object.fromEntries(LISTS.map(([key]) => [key, (icp?.[key] || []).join('\n')])),
  });
  const { run, busy } = useAct();
  const put = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  const save = async () => {
    const demographics = {
      ...d,
      countries: form.countries,
      job_titles: linesOf(form.titles),
      genders: form.gender === 'all' ? [] : [form.gender],
    };
    if (form.from) demographics.age_min = Number(form.from);
    if (form.to) demographics.age_max = Number(form.to);
    const body = {
      name: form.name.trim(),
      summary: form.summary.trim(),
      demographics,
      channels: form.channels,
      tone: form.tone.trim() || null,
      ...Object.fromEntries(LISTS.map(([key]) => [key, linesOf(form[key])])),
    };
    const send = icp
      ? () => api.patch(`/marketing/ads/icps/${icp.id}`, body)
      : () => api.post('/marketing/ads/icps', { product_slug: product.slug, ...body });
    if (!(await run(send, 'Saved.'))) return;
    onSaved();
    onClose();
  };
  return (
    <Modal title={icp ? icp.name : 'New ideal customer'} onClose={onClose} onSubmit={save} busy={busy} disabled={!form.name.trim()} wide>
      <Field label="Name">
        <input className="input" autoFocus value={form.name} onChange={put('name')} placeholder="Weekend visitors" />
      </Field>
      <Field label="Who they are">
        <textarea className="input" rows={2} value={form.summary} onChange={put('summary')} />
      </Field>
      <div className="ok-form-row">
        <Field label="From age">
          <input className="input" type="number" min={13} max={65} value={form.from} onChange={put('from')} />
        </Field>
        <Field label="To age">
          <input className="input" type="number" min={13} max={65} value={form.to} onChange={put('to')} />
        </Field>
        <Field label="Gender">
          <select className="input select" value={form.gender} onChange={put('gender')}>
            {GENDERS.map((g) => (
              <option key={g.id} value={g.id}>
                {g.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Countries" hint="Where they are.">
        <CountryPicker value={form.countries} onChange={(v) => setForm({ ...form, countries: v })} />
      </Field>
      <div className="ok-form-row">
        <Field label="Job titles" hint="One per line. For LinkedIn and the like.">
          <textarea className="input" rows={3} value={form.titles} onChange={put('titles')} />
        </Field>
        <Field label="Tone" hint="How the ads written for them should sound.">
          <input className="input" value={form.tone} onChange={put('tone')} placeholder="Warm and short" />
        </Field>
      </div>
      <fieldset className="ada-chips ada-checks">
        <legend className="ok-field-label">Where to reach them</legend>
        {CHANNELS.map(([id, words]) => (
          <label key={id} className="ad-inline">
            <input
              type="checkbox"
              checked={form.channels.includes(id)}
              onChange={() =>
                setForm({ ...form, channels: form.channels.includes(id) ? form.channels.filter((c) => c !== id) : [...form.channels, id] })
              }
            />
            {words}
          </label>
        ))}
      </fieldset>
      <div className="ok-form-row">
        {LISTS.map(([key, label]) => (
          <Field key={key} label={label} hint="One per line.">
            <textarea className="input" rows={3} value={form[key]} onChange={put(key)} />
          </Field>
        ))}
      </div>
    </Modal>
  );
}

function Icps() {
  const { product } = useOrkosi();
  const [open, setOpen] = useState(null); // 'new' or one
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const priceOf = usePrices();
  const read = useLoad(() => api.get('/marketing/ads/icps', { product: product.slug }), [product.slug]);
  const draft = async () => {
    const body = `Orkosi writes who would buy from ${product.name}, from what it knows about it. ${costWords(priceOf('ads.icp_draft'))}`;
    if (!(await confirm({ title: 'Draft an ideal customer?', body, yes: 'Draft it' }))) return;
    if (
      await run(
        () => api.post('/marketing/ads/icps/draft', { product_slug: product.slug }),
        'It is drafted. Read it and change what is not right.',
      )
    )
      read.reload(true);
  };
  const remove = async (i) => {
    if (!(await confirm({ title: `Delete "${i.name}"?`, body: 'Campaigns that use it keep running.', yes: 'Delete', danger: true })))
      return;
    if (await run(() => api.del(`/marketing/ads/icps/${i.id}`), 'Deleted.')) read.reload(true);
  };
  return (
    <Panel
      title="Ideal customers"
      hint="Who your ads are written for."
      flush
      actions={
        <>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={draft}>
            <Icon name="sparkles" /> Draft one for me
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setOpen('new')}>
            <Icon name="plus" /> New
          </button>
        </>
      }
    >
      {asking}
      {open && <EditIcp icp={open === 'new' ? null : open} onClose={() => setOpen(null)} onSaved={() => read.reload(true)} />}
      <Load
        state={read}
        skeleton={<Skeleton rows={2} cols={4} />}
        isEmpty={(b) => !listOf(b).length}
        empty={
          <Empty icon="users" title="No ideal customer yet">
            Describe who buys from you. The ads Orkosi writes are written for them.
          </Empty>
        }
      >
        {(body) => (
          <Table
            label="Ideal customers"
            rows={listOf(body)}
            onRow={setOpen}
            cols={[
              {
                key: 'name',
                label: 'Name',
                render: (i) => (
                  <span className="ad-two">
                    <span>{i.name}</span>
                    <span className="muted ad-wrap">{i.summary}</span>
                  </span>
                ),
              },
              {
                key: 'ages',
                label: 'Ages',
                render: (i) => (i.demographics?.age_min ? `${i.demographics.age_min} to ${i.demographics.age_max || 65}` : ''),
              },
              { key: 'where', label: 'Where', render: (i) => (i.demographics?.countries || []).map((c) => countryName(c)).join(', ') },
              { key: 'channels', label: 'Reached on', render: (i) => channelWords(i.channels) },
              {
                key: 'x',
                label: '',
                align: 'right',
                render: (i) => <RowButton icon="trash-2" label={`Delete ${i.name}`} disabled={busy} onClick={() => remove(i)} />,
              },
            ]}
          />
        )}
      </Load>
    </Panel>
  );
}

const STATE = { failed: ['bad', 'Did not work'], creating: ['info', 'Being made'], ready: ['ok', 'Ready'] };
const stateOf = (a) => {
  if (a.live === false || a.on_meta === false) return ['bad', 'Gone at Meta'];
  if (a.status === 'ready' && a.usable === false) return ['info', 'Not ready to use yet'];
  return STATE[a.status] || ['muted', fmt.words(a.status)];
};
const KIND = { website: 'Visited the website', engagement: 'Follow or wrote', customer_list: 'Your contacts', lookalike: 'Similar people' };

function MetaAudiences({ account }) {
  const base = `/marketing/ads/accounts/${account.id}/audiences-made`;
  const [making, setMaking] = useState(false);
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const read = useLoad(() => api.get(base), [account.id], { every: 15000 });
  const refresh = async (a) => {
    if (a.kind === 'customer_list') {
      const body = 'Your subscribed email contacts are sent to Meta again, in scrambled form.';
      if (!(await confirm({ title: 'Send the list again?', body, yes: 'Send it' }))) return;
    }
    if (await run(() => api.post(`${base}/${a.id}/refresh`, {}), 'Asked again.')) read.reload(true);
  };
  const remove = async (a) => {
    const body = 'It is removed at Meta too. Ads that use it lose it.';
    if (!(await confirm({ title: `Delete "${a.name}"?`, body, yes: 'Delete', danger: true }))) return;
    if (await run(() => api.del(`${base}/${a.id}`), 'Audience deleted.')) read.reload(true);
  };
  return (
    <Panel
      title={`Audiences on ${account.name}`}
      hint="Groups of people kept at Meta, to show ads to or to leave out."
      flush
      actions={
        <button type="button" className="btn btn-sm btn-primary" onClick={() => setMaking(true)}>
          <Icon name="plus" /> New audience
        </button>
      }
    >
      {asking}
      {making && <NewAudience account={account} onClose={() => setMaking(false)} onMade={() => read.reload(true)} />}
      <Load state={read} skeleton={<Skeleton rows={2} cols={4} />}>
        {(body) => (
          <Table
            label="Audiences"
            rows={listOf(body)}
            empty="No audience yet. Make one: people who visited your website, wrote to you, or are like your customers."
            cols={[
              {
                key: 'name',
                label: 'Audience',
                render: (a) => (
                  <span className="ad-two">
                    <span>{a.name}</span>
                    <span className="muted ad-wrap">{a.last_error || describe(a)}</span>
                  </span>
                ),
              },
              { key: 'kind', label: 'Who', render: (a) => KIND[a.kind] || fmt.words(a.kind) },
              {
                key: 'status',
                label: 'State',
                render: (a) => (
                  <span className="ad-two">
                    <Badge tone={stateOf(a)[0]}>{stateOf(a)[1]}</Badge>
                    {a.updated_at && <span className="muted">Updated {fmt.ago(a.updated_at)}</span>}
                  </span>
                ),
              },
              {
                key: 'size',
                label: 'People',
                align: 'right',
                render: (a) =>
                  a.size_lower > 0
                    ? `${count(a.size_lower)}${a.size_upper > a.size_lower ? ` to ${count(a.size_upper)}` : ''}`
                    : 'Not counted',
              },
              {
                key: 'x',
                label: '',
                align: 'right',
                render: (a) => (
                  <>
                    <RowButton icon="refresh-cw" label={`Read ${a.name} again`} disabled={busy} onClick={() => refresh(a)} />
                    <RowButton icon="trash-2" label={`Delete ${a.name}`} disabled={busy} onClick={() => remove(a)} />
                  </>
                ),
              },
            ]}
          />
        )}
      </Load>
    </Panel>
  );
}

export default function AudiencesTab({ show }) {
  const { product } = useOrkosi();
  const accounts = useLoad(() => api.get('/marketing/ads/accounts', { product_slug: product.slug }), [product.slug]);
  // (audiences are made only on a Meta account of the workspace's own, never on the one Orkosi shares)
  const own = listOf(accounts.data).filter(
    (a) => a.provider === 'meta' && a.source !== 'platform' && a.has_token && !a.metadata?.awaiting_choice,
  );
  return (
    <div className="ok-stack">
      <Icps />
      <Load state={accounts} skeleton={<Skeleton rows={2} cols={4} />}>
        {() =>
          own.length ? (
            own.map((a) => <MetaAudiences key={a.id} account={a} />)
          ) : (
            <Panel title="Audiences at Meta">
              <Empty
                icon="users"
                title="No Meta ad account of your own yet"
                action={
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => show('accounts')}>
                    Connect an ad account
                  </button>
                }
              >
                Audiences are kept on your own Meta ad account: people who visited your website, wrote to you, or are like your customers.
              </Empty>
            </Panel>
          )
        }
      </Load>
    </div>
  );
}
