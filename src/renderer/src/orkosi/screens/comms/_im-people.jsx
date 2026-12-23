/**
 * _im-people.jsx: how people join an iMessage line (links, with a code to print) and who did.
 * Routes (`/marketing/imessage`): GET/POST /links, DELETE /links/:id, GET /links/:id/qr, GET /audience and
 * /audience/export, POST /audience/:id/lookup and /restore, DELETE /audience/:id.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Copy, Empty, Icon, Load, Modal, Panel, SearchBox, Table, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { FormModal, More, Pick, usePages, useSave } from './_parts.jsx';

export const IMESSAGE = '/marketing/imessage';
const PERSON = {
  active: ['Said yes', 'ok'],
  pending: ['Has not confirmed', 'warn'],
  opted_out: ['Asked to stop', 'bad'],
  removed: ['Removed', 'muted'],
};

function Qr({ link, onClose }) {
  const qr = useLoad(() => api.get(`${IMESSAGE}/links/${link.id}/qr`), [link.id]);
  return (
    <Modal title={link.name} hint="People point their camera at it and Messages opens, ready to send." onClose={onClose}>
      <Load state={qr}>
        {(body) => (
          <div className="ok-stack">
            <img className="cm-qr" src={itemOf(body).png_data_url} alt={`The code of ${link.name}`} />
            <Copy text={itemOf(body).url} label="Copy the link" />
            <a className="btn btn-sm" href={itemOf(body).png_data_url} download={`${link.name}.png`}>
              <Icon name="download" /> Save the picture
            </a>
          </div>
        )}
      </Load>
    </Modal>
  );
}

export function Links({ lines }) {
  const list = usePages((page) => api.get(`${IMESSAGE}/links`, page), []);
  const [form, setForm] = useState(false);
  const [qr, setQr] = useState(null);
  const [confirm, asking] = useConfirm();
  const { run } = useAct();
  const reload = () => list.reload(true);
  return (
    <Panel
      flush
      title="Links people join by"
      hint="Whoever opens one writes to you first, which is what lets you write back."
      actions={
        <button type="button" className="btn btn-sm btn-primary" disabled={!lines.length} onClick={() => setForm(true)}>
          <Icon name="plus" /> New link
        </button>
      }
    >
      {asking}
      <Load
        state={list}
        isEmpty={() => !list.rows.length}
        empty={
          <Empty icon="link" title="No link yet">
            {lines.length
              ? 'Make one for your site, your counter or a post.'
              : 'A link needs a line of your own. Order one on the Overview.'}
          </Empty>
        }
      >
        {() => (
          <>
            <Table
              label="Links"
              rows={list.rows}
              cols={[
                {
                  key: 'name',
                  label: 'Link',
                  render: (l) => (
                    <span className="ok-row-words">
                      <strong>{l.name}</strong>
                      <span className="muted">{l.message}</span>
                    </span>
                  ),
                },
                { key: 'line', label: 'Line', render: (l) => l.line?.name || '' },
                { key: 'clicks', label: 'Opened', align: 'right', render: (l) => fmt.num(l.clicks || 0) },
                { key: 'opt_ins', label: 'Joined', align: 'right', render: (l) => fmt.num(l.opt_ins || 0) },
                {
                  key: 'working',
                  label: 'State',
                  render: (l) => <Badge tone={l.working ? 'ok' : 'warn'}>{l.working ? 'Works' : 'Does not work now'}</Badge>,
                },
                {
                  key: 'do',
                  label: '',
                  align: 'right',
                  render: (l) => (
                    <span className="cm-actions">
                      <Copy text={l.url} label="Copy" />
                      <button type="button" className="btn btn-sm" onClick={() => setQr(l)}>
                        Code
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Delete ${l.name}`}
                        onClick={async () =>
                          (await confirm({
                            title: `Delete "${l.name}"?`,
                            body: 'The link and every printed code of it stop working.',
                            yes: 'Delete',
                            danger: true,
                          })) &&
                          (await run(() => api.del(`${IMESSAGE}/links/${l.id}`), 'Deleted.')) &&
                          reload()
                        }
                      >
                        <Icon name="trash-2" />
                      </button>
                    </span>
                  ),
                },
              ]}
            />
            <More list={list} />
          </>
        )}
      </Load>
      {qr && <Qr link={qr} onClose={() => setQr(null)} />}
      {form && (
        <FormModal
          title="New link"
          yes="Make the link"
          fields={[
            { key: 'line_id', label: 'Line', type: 'select', number: true, options: lines.map((l) => ({ id: l.id, label: l.name })) },
            { key: 'name', label: 'Name (only you see it)', required: true, max: 80, placeholder: 'Counter card' },
            {
              key: 'message',
              label: 'What their message says',
              type: 'area',
              rows: 2,
              required: true,
              max: 300,
              placeholder: 'Hi! Keep me posted.',
            },
            { key: 'keyword', label: 'Keyword', max: 30, hint: 'Optional. A word that tells where they came from.' },
            { key: 'campaign', label: 'Campaign', max: 80, hint: 'Optional.' },
          ]}
          onClose={() => setForm(false)}
          onSave={async (v) => {
            await api.post(`${IMESSAGE}/links`, v);
            reload();
          }}
        />
      )}
    </Panel>
  );
}

export function Audience() {
  const [q, setQ] = useState('');
  const [state, setState] = useState('');
  const [link, setLink] = useState('');
  const links = useLoad(() => api.get(`${IMESSAGE}/links`, { limit: 200 }), []);
  const filter = { q: q.trim() || undefined, state: state || undefined, link_id: link || undefined };
  const list = usePages((page) => api.get(`${IMESSAGE}/audience`, { ...page, ...filter }), [q.trim(), state, link]);
  const save = useSave();
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const act = async (work, done, question) => (!question || (await confirm(question))) && (await run(work, done)) && list.reload(true);
  return (
    <Panel
      flush
      title="Audience"
      hint="Everyone who wrote to one of your lines."
      actions={
        <button type="button" className="btn btn-sm" onClick={() => save(`${IMESSAGE}/audience/export`, filter, 'imessage-audience.csv')}>
          <Icon name="download" /> Export
        </button>
      }
    >
      {asking}
      <div className="cm-filters">
        <SearchBox value={q} onChange={setQ} placeholder="Search a name or a number" />
        <Pick
          label="State"
          value={state}
          onChange={setState}
          options={[
            { id: '', label: 'Everyone' },
            { id: 'window_open', label: 'Can be written to now' },
            ...Object.entries(PERSON).map(([id, [label]]) => ({ id, label })),
          ]}
        />
        <Pick
          label="Link"
          value={link}
          onChange={setLink}
          options={[{ id: '', label: 'Any link' }, ...listOf(links.data).map((l) => ({ id: String(l.id), label: l.name }))]}
        />
      </div>
      <Load
        state={list}
        isEmpty={() => !list.rows.length}
        empty={
          <Empty icon="users" title={q || state || link ? 'Nobody matches' : 'Nobody yet'}>
            {q || state || link ? 'Try another search.' : 'People appear here once they write to a line of yours.'}
          </Empty>
        }
      >
        {() => (
          <>
            <Table
              label="Audience"
              rows={list.rows}
              cols={[
                {
                  key: 'address',
                  label: 'Person',
                  render: (p) => (
                    <span className="ok-row-words">
                      <strong>{p.name || p.address}</strong>
                      {p.name && <span className="muted">{p.address}</span>}
                    </span>
                  ),
                },
                {
                  key: 'status',
                  label: 'State',
                  render: (p) => <Badge tone={PERSON[p.status]?.[1]}>{PERSON[p.status]?.[0] || fmt.words(p.status)}</Badge>,
                },
                { key: 'from', label: 'Came from', render: (p) => p.link?.name || p.keyword || fmt.words(p.source) || '' },
                {
                  key: 'service',
                  label: 'Gets',
                  render: (p) => ({ imessage: 'iMessage', sms: 'Text message' })[p.service] || 'Not checked',
                },
                { key: 'last', label: 'Last message', render: (p) => fmt.ago(p.last_message_at) },
                {
                  key: 'do',
                  label: '',
                  align: 'right',
                  render: (p) => (
                    <span className="cm-actions">
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy}
                        title="Ask whether this address takes iMessage"
                        onClick={() =>
                          act(
                            () => api.post(`${IMESSAGE}/audience/${p.id}/lookup`, p.service_checked_at ? { force: true } : {}),
                            'Checked.',
                          )
                        }
                      >
                        Check
                      </button>
                      {p.status === 'removed' ? (
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={busy}
                          onClick={() => act(() => api.post(`${IMESSAGE}/audience/${p.id}/restore`), 'Back in the audience.')}
                        >
                          Put back
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Remove ${p.name || p.address}`}
                          onClick={() =>
                            act(() => api.del(`${IMESSAGE}/audience/${p.id}`), 'Removed.', {
                              title: `Remove ${p.name || p.address}?`,
                              body: 'Nothing more is sent to them. You can put them back later.',
                              yes: 'Remove',
                              danger: true,
                            })
                          }
                        >
                          <Icon name="trash-2" />
                        </button>
                      )}
                    </span>
                  ),
                },
              ]}
            />
            <More list={list} />
          </>
        )}
      </Load>
    </Panel>
  );
}
