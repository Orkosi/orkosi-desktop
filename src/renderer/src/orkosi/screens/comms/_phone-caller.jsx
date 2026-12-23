/**
 * _phone-caller.jsx: Your name on calls (branded calling). The name, the logo and the reason a phone shows when the
 * business rings; the carriers check that the business is who it says.
 * Routes (`/marketing/telephony/caller-identity`): GET /overview, GET/POST list, PATCH/DELETE /:id, POST /:id/submit,
 * /send-form, /:id/check, /:id/numbers, /:id/pause, /:id/resume, /:id/discard-change and /logo, DELETE /:id/link and
 * /:id/numbers/:number.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Badge, Empty, Facts, Load, Modal, Panel, Picture, Rows, Table, fmt, useAct, useLoad } from '../../kit.jsx';
import { Btn, FileButton, FormModal, More, Two, useDo, usePages } from './_parts.jsx';
import { Walk, flat, nested } from './_walk.jsx';

const BASE = '/marketing/telephony/caller-identity';
const STATUS = {
  draft: ['Not sent yet', 'warn'],
  awaiting_business: ['Waiting for the business', 'info'],
  in_review: ['Being read', 'info'],
  filed: ['Filed with the carrier', 'info'],
  verified: ['Verified', 'ok'],
  rejected: ['Refused', 'bad'],
  paused: ['Paused', 'muted'],
  past_due: ['Payment is due', 'bad'],
};
const Mark = ({ s }) => <Badge tone={STATUS[s]?.[1] || 'info'}>{STATUS[s]?.[0] || fmt.words(s)}</Badge>;
const ids = (list = []) => list.map((o) => (typeof o === 'string' ? { id: o, label: o } : { id: o.value, label: o.label }));
const why = (i) => i.rejection?.correction || i.rejection?.reason || i.last_error;

function Edit({ item, overview, onClose, onDone }) {
  const [id, setId] = useState(item.id);
  const [logo, setLogo] = useState(item.logo || null);
  const { run, busy } = useAct();
  const { limits = {}, options = {}, prices = {} } = overview;
  const steps = (all) => [
    {
      id: 'business',
      title: 'Which business calls?',
      fields: (v) => [
        !item.id && {
          key: 'owner_kind',
          label: 'Whose business is it',
          type: 'select',
          options: [
            { id: 'own', label: 'Mine' },
            { id: 'client', label: 'A client of mine' },
          ],
        },
        { key: 'legal_name', label: 'Legal name', required: true, max: limits.legal_name_max },
        { key: 'country', label: 'Country', type: 'select', options: ids(options.countries) },
        { key: 'tax_number', label: 'Tax number', required: true, max: 40 },
        { key: 'website', label: 'Website', type: 'url', required: true },
        { key: 'address.street', label: 'Street and number', required: true, max: 200 },
        { key: 'address.city', label: 'City', required: true, max: 100 },
        { key: 'address.region', label: 'State or province', type: 'select', options: ids(options.regions?.[v.country || 'US']) },
        { key: 'address.postal_code', label: 'Postal code', required: true, max: 20 },
      ],
    },
    {
      id: 'about',
      title: 'More about it',
      fields: [
        { key: 'business.entity_type', label: 'Legal form', type: 'select', options: ids(options.entity_types) },
        { key: 'business.industry', label: 'Industry', type: 'select', options: ids(options.industries) },
        { key: 'business.employees', label: 'People who work there', type: 'select', options: ids(options.employee_bands) },
      ],
    },
    {
      id: 'contact',
      title: 'Who answers for it?',
      hint: 'A person at the business the carriers may contact.',
      fields: [
        { key: 'contact.first_name', label: 'First name', required: true, max: 80 },
        { key: 'contact.last_name', label: 'Last name', required: true, max: 80 },
        { key: 'contact.role', label: 'Role', type: 'select', options: ids(options.roles) },
        { key: 'contact.email', label: 'E-mail', type: 'email', required: true },
        { key: 'contact.phone', label: 'Phone', required: true, max: 40 },
      ],
    },
    {
      id: 'shown',
      title: 'What people see',
      fields: [
        { key: 'display_name', label: 'Name on the screen', required: true, max: limits.display_name_max },
        { key: 'caller_name', label: 'Short name, for older phones', max: limits.caller_name_max },
        {
          key: 'reasons',
          label: 'Why you call',
          type: 'area',
          rows: 3,
          hint: `One a line, ${limits.call_reasons_max || 10} at most, for example "Appointment reminder".`,
        },
      ],
      more: () => (
        <div className="cm-actions">
          <FileButton
            label={logo ? 'Another logo' : 'Add a logo'}
            accept="image/png,image/jpeg,image/bmp"
            disabled={busy}
            onFiles={async ([file]) => {
              const got = await run(() => api.upload(`${BASE}/logo`, [{ field: 'file', file }]));
              if (got) setLogo(itemOf(got));
            }}
          />
          {logo?.url && <Picture src={logo.url} size={40} alt="The logo" />}
          <span className="muted">{logo ? 'It is kept when you go on.' : `A square of ${limits.logo_pixels || 256} dots a side.`}</span>
        </div>
      ),
    },
    {
      id: 'calling',
      title: 'How do you call people?',
      hint: 'The carriers refuse a request that does not say this.',
      fields: [
        { key: 'calling.use_case', label: 'What the calls are for', type: 'select', options: ids(options.use_cases) },
        {
          key: 'calling.description',
          label: 'Say it in a sentence or two',
          type: 'area',
          rows: 3,
          required: true,
          max: limits.text_max || 500,
        },
        {
          key: 'calling.consent',
          label: 'How people agreed to be called',
          type: 'area',
          rows: 3,
          required: true,
          max: limits.text_max || 500,
        },
        { key: 'calling.daily_calls', label: 'Calls a day', type: 'number', min: 0 },
      ],
    },
    {
      id: 'numbers',
      title: 'Which numbers show it?',
      fields: [
        {
          key: 'number_ids',
          label: 'Numbers',
          type: 'checks',
          options: (overview.numbers || []).map((n) => ({ id: n.id, label: n.phone_number })),
          none: 'You have no US or Canadian number yet. You can add one later.',
        },
      ],
    },
    {
      id: 'sign',
      title: 'Check and send',
      hint: `${fmt.money(Number(prices.monthly?.credits || 0) + Number(prices.monthly?.setup_credits || 0))} a month, and ${fmt.money(Number(prices.per_call?.credits || 0))} for each call that shows it.`,
      yes: 'Sign and send',
      fields: [
        { key: 'name', label: 'Your full name, as your signature', required: true, max: 120 },
        { key: 'accepted', label: 'I confirm this statement', type: 'toggle' },
      ],
      more: () => <p className="cm-note">{String(overview.statement || '').replace('{business}', all.legal_name || 'the business')}</p>,
    },
  ];
  return (
    <Walk
      title="Your name on calls"
      steps={steps}
      start={{ ...flat(item), reasons: (item.call_reasons || []).join('\n'), number_ids: item.requested_number_ids || [], accepted: false }}
      onClose={() => {
        onClose();
        onDone();
      }}
      onStep={async (step, v, all) => {
        if (step.id === 'sign') return api.post(`${BASE}/${id}/submit`, { name: v.name, accepted: v.accepted });
        const { reasons, owner_kind, ...rest } = v;
        const body = {
          ...nested(rest),
          ...(step.id === 'shown'
            ? {
                call_reasons: String(reasons || '')
                  .split('\n')
                  .map((s) => s.trim())
                  .filter(Boolean),
                logo,
              }
            : {}),
        };
        let at = id;
        if (!at) {
          at = itemOf(await api.post(BASE, { owner_kind: owner_kind || all.owner_kind || 'own' })).id;
          setId(at);
        }
        return api.patch(`${BASE}/${at}`, body);
      }}
    />
  );
}

function One({ item: i, overview, onClose, onDone, onEdit }) {
  const [add, setAdd] = useState(false);
  const { act, asking, busy } = useDo(() => {
    onDone();
    onClose();
  });
  const base = `${BASE}/${i.id}`;
  const on = (i.numbers || []).map((n) => n.number_id);
  const free = (overview.numbers || []).filter((n) => !on.includes(n.id));
  const Say = ({ to, done, ask, children, ...rest }) => (
    <Btn disabled={busy} onClick={() => act(() => api.post(`${base}/${to}`, {}), done, ask)} {...rest}>
      {children}
    </Btn>
  );
  return (
    <Modal title={i.display_name || i.legal_name || 'Not named yet'} wide onClose={onClose}>
      {asking}
      <div className="ok-stack">
        <span>
          <Mark s={i.status} />
        </span>
        {why(i) && <p className="cm-note is-bad">{why(i)}</p>}
        {i.link && (
          <p className="cm-note">
            A form was sent to {i.link.recipient_name || i.link.recipient_email || 'the business'}. It works until{' '}
            {fmt.date(i.link.expires_at)}.
          </p>
        )}
        <Facts
          items={[
            ['Business', i.legal_name],
            ['Name on the screen', i.display_name],
            ['Short name', i.caller_name],
            ['Why you call', (i.call_reasons || []).join(', ')],
            ['Paid until', fmt.date(i.paid_through)],
          ]}
        />
        <div className="cm-actions">
          {['draft', 'rejected', 'verified'].includes(i.status) && (
            <Btn primary={i.status !== 'verified'} onClick={() => onEdit(i)}>
              {i.status === 'verified' ? 'Change what is shown' : 'Go on'}
            </Btn>
          )}
          {i.link && (
            <Btn disabled={busy} onClick={() => act(() => api.del(`${base}/link`), 'The form no longer opens.')}>
              Withdraw the form
            </Btn>
          )}
          {['in_review', 'filed', 'verified'].includes(i.status) && (
            <Say to="check" done="Asked the carrier again.">
              Ask the carrier again
            </Say>
          )}
          {i.live && i.status !== 'verified' && i.status !== 'paused' && (
            <Say
              to="discard-change"
              done="The change was dropped."
              ask={{ title: 'Drop this change?', body: 'What is shown on calls now stays.', yes: 'Drop it' }}
            >
              Drop the change
            </Say>
          )}
          {i.status === 'verified' && (
            <Say
              to="pause"
              done="Paused."
              ask={{ title: 'Pause it?', body: 'Your calls show only the number until you resume it.', yes: 'Pause it' }}
            >
              Pause
            </Say>
          )}
          {i.status === 'paused' && (
            <Say to="resume" done="It shows on calls again." primary>
              Resume
            </Say>
          )}
          <Btn
            danger
            disabled={busy}
            onClick={() =>
              act(() => api.del(base), 'Deleted.', {
                title: 'Delete it?',
                body: 'Your calls show only the number from then on.',
                yes: 'Delete',
                danger: true,
              })
            }
          >
            Delete
          </Btn>
        </div>
        <Panel
          flush
          title="Numbers that show it"
          actions={i.status === 'verified' && free.length > 0 && <Btn onClick={() => setAdd(true)}>Add a number</Btn>}
        >
          <Rows
            empty="No number yet."
            items={(i.numbers || []).map((n) => ({
              id: n.id,
              title: n.phone_number,
              sub: n.last_error,
              right: (
                <Btn disabled={busy} onClick={() => act(() => api.del(`${base}/numbers/${n.number_id}`), 'Taken off.')}>
                  Take off
                </Btn>
              ),
            }))}
          />
        </Panel>
      </div>
      {add && (
        <FormModal
          title="Numbers that show it"
          yes="Add"
          fields={[
            { key: 'number_ids', label: 'Numbers', type: 'checks', options: free.map((n) => ({ id: n.id, label: n.phone_number })) },
          ]}
          onClose={() => setAdd(false)}
          onSave={async (v) => {
            await api.post(`${base}/numbers`, v);
            onDone();
            onClose();
          }}
        />
      )}
    </Modal>
  );
}

export function Caller() {
  const overview = useLoad(() => api.get(`${BASE}/overview`), []);
  const list = usePages((page) => api.get(BASE, page), []);
  const [open, setOpen] = useState(null);
  const [edit, setEdit] = useState(null);
  const [send, setSend] = useState(false);
  const o = itemOf(overview.data) || {};
  const reload = () => list.reload(true);
  return (
    <Panel
      flush
      title="Your name on calls"
      hint="In the US and Canada, phones can show your name, your logo and why you ring."
      actions={
        <>
          <Btn onClick={() => setSend(true)}>Send the form to a client</Btn>
          <Btn primary icon="plus" onClick={() => setEdit({})}>
            Set up a name
          </Btn>
        </>
      }
    >
      <Load state={overview}>
        {() => (
          <Load
            state={list}
            isEmpty={() => !list.rows.length}
            empty={
              <Empty icon="badge-check" title="No name on your calls yet">
                Without one, people see only a number.
              </Empty>
            }
          >
            {() => (
              <>
                <Table
                  label="Names on calls"
                  rows={list.rows}
                  onRow={(i) => setOpen(i)}
                  cols={[
                    {
                      key: 'name',
                      label: 'Name',
                      render: (i) => <Two title={i.display_name || i.legal_name || 'Not named yet'} sub={why(i) || i.legal_name} />,
                    },
                    { key: 'kind', label: 'Whose', render: (i) => (i.owner_kind === 'client' ? 'A client' : 'Yours') },
                    { key: 'numbers', label: 'Numbers', align: 'right', render: (i) => fmt.num(i.number_count || 0) },
                    { key: 'status', label: 'State', render: (i) => <Mark s={i.status} /> },
                  ]}
                />
                <More list={list} />
              </>
            )}
          </Load>
        )}
      </Load>
      {open && (
        <One
          item={open}
          overview={o}
          onClose={() => setOpen(null)}
          onDone={reload}
          onEdit={(i) => {
            setOpen(null);
            setEdit(i);
          }}
        />
      )}
      {edit && <Edit item={edit} overview={o} onClose={() => setEdit(null)} onDone={reload} />}
      {send && (
        <FormModal
          title="Send the form to a client"
          hint={`They fill it in and sign it themselves. The link works for ${o.link_days || 14} days.`}
          yes="Send the e-mail"
          fields={[
            { key: 'legal_name', label: 'Business', max: 300 },
            { key: 'recipient_name', label: 'Person at the business', required: true, max: 120 },
            { key: 'recipient_email', label: 'E-mail of that person', type: 'email', required: true },
          ]}
          onClose={() => setSend(false)}
          onSave={async (v) => {
            await api.post(`${BASE}/send-form`, v);
            reload();
          }}
        />
      )}
    </Panel>
  );
}
