/**
 * _phone-names.jsx: Your name on texts (sender IDs). In many countries a text can show a name instead of a number; some
 * ask to register it first.
 * Routes (`/marketing/telephony/sender-ids`): GET /info and /countries, POST /check-name and /documents/upload, GET/POST
 * list, GET/DELETE /:id, POST /:id/countries, PATCH/DELETE /:id/countries/:country, POST /:id/countries/:country/check.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Badge, Empty, Load, Modal, Panel, Table, Toggle, fmt, useAct, useLoad } from '../../kit.jsx';
import { Btn, FileButton, FormModal, More, Two, pressKey, useDo, usePages } from './_parts.jsx';
import { countryName } from './_walk.jsx';

const BASE = '/marketing/telephony/sender-ids';
const STATUS = {
  ready: ['Ready', 'ok'],
  waiting: ['Waiting', 'info'],
  in_review: ['Being read', 'info'],
  submitted: ['Being read', 'info'],
  action_needed: ['Needs you', 'bad'],
  rejected: ['Refused', 'bad'],
  paused: ['Paused', 'muted'],
};
const Mark = ({ s }) => <Badge tone={STATUS[s]?.[1]}>{STATUS[s]?.[0] || fmt.words(s)}</Badge>;
const usable = (r) => r.state === 'instant' || r.state === 'registration';

/** A name and its countries, with what each of them asks for asked once. Used for a new name and for more countries. */
function Ask({ sender, rules, info, onClose, onDone }) {
  const [files, setFiles] = useState({});
  const [key] = useState(pressKey);
  const { run, busy } = useAct();
  const held = (sender?.countries || []).filter((c) => !['rejected', 'action_needed'].includes(c.status)).map((c) => c.country);
  const open = rules.filter((r) => usable(r) && !held.includes(r.country));
  const asked = (codes = []) => {
    const seen = new Map();
    for (const r of open)
      if (codes.includes(r.country) && r.state === 'registration') for (const q of r.requirements || []) seen.set(q.key, q);
    return [...seen.values()];
  };
  return (
    <FormModal
      title={sender ? `More countries for ${sender.name}` : 'New name'}
      hint={`Up to ${info.max_length || 11} letters and digits. People cannot answer a text that shows a name.`}
      yes={sender ? 'Add them' : 'Ask for the name'}
      wide
      start={{ countries: [] }}
      fields={(v) => [
        !sender && { key: 'name', label: 'Name people see', required: true, max: info.max_length || 11 },
        {
          key: 'countries',
          label: 'Where',
          type: 'checks',
          options: open
            .map((r) => ({
              id: r.country,
              label: `${countryName(r.country)}${r.state === 'registration' ? ' (registers first)' : ''}${r.fee ? `, ${fmt.money(r.fee.monthly_credits)} a month` : ''}`,
            }))
            .sort((a, b) => a.label.localeCompare(b.label)),
        },
        ...asked(v.countries)
          .filter((q) => q.kind !== 'document')
          .map((q) => ({
            key: `q:${q.key}`,
            label: q.label,
            required: true,
            max: q.max || undefined,
            type: q.kind === 'number' ? 'number' : (q.max || 0) > 250 && q.kind === 'text' ? 'area' : 'text',
            rows: 2,
            hint: q.kind === 'country' ? 'Two letters, for example PT.' : undefined,
          })),
      ]}
      onClose={onClose}
      onSave={async (v) => {
        if (!v.countries.length) throw new Error('Pick at least one country.');
        const missing = asked(v.countries).find((q) => q.kind === 'document' && !files[q.key]);
        if (missing) throw new Error(`Attach the file for "${missing.label}".`);
        if (!sender) {
          const check = itemOf(await api.post(`${BASE}/check-name`, { name: v.name }));
          if (check.ok === false) throw new Error(check.problem || 'This name cannot be used.');
        }
        const countries = v.countries.map((country) => {
          const needs = open.find((r) => r.country === country).state === 'registration' ? asked([country]) : [];
          const words = needs.filter((q) => q.kind !== 'document');
          const papers = needs.filter((q) => q.kind === 'document');
          return {
            country,
            ...(words.length ? { details: Object.fromEntries(words.map((q) => [q.key, v[`q:${q.key}`]])) } : {}),
            ...(papers.length ? { documents: Object.fromEntries(papers.map((q) => [q.key, files[q.key].ref])) } : {}),
          };
        });
        await (sender
          ? api.post(`${BASE}/${sender.id}/countries`, { countries, idempotency_key: key })
          : api.post(BASE, { name: v.name, countries, idempotency_key: key }));
        onDone();
      }}
    >
      {(v) =>
        asked(v.countries)
          .filter((q) => q.kind === 'document')
          .map((q) => (
            <div key={q.key} className="ok-field">
              <span className="ok-field-label">{q.label}</span>
              <span className="cm-actions">
                <FileButton
                  label={files[q.key] ? 'Choose another file' : 'Choose a file'}
                  accept="application/pdf,image/jpeg,image/png"
                  disabled={busy}
                  onFiles={async ([file]) => {
                    const got = await run(() => api.upload(`${BASE}/documents/upload`, [{ field: 'file', file }]));
                    if (got) setFiles((old) => ({ ...old, [q.key]: { ref: itemOf(got).document_ref, name: file.name } }));
                  }}
                />
                {files[q.key] && <span className="muted">{files[q.key].name}</span>}
              </span>
            </div>
          ))
      }
    </FormModal>
  );
}

function One({ id, rules, info, onClose, onDone }) {
  const base = `${BASE}/${id}`;
  const one = useLoad(() => api.get(base), [base]);
  const [more, setMore] = useState(false);
  const again = () => {
    one.reload(true);
    onDone();
  };
  const { act, asking, busy } = useDo(again);
  const s = itemOf(one.data);
  return (
    <Modal title={s?.name || 'Name'} wide onClose={onClose}>
      {asking}
      <Load state={one}>
        {() => (
          <div className="ok-stack">
            <Table
              label="Countries"
              keyOf={(c) => c.country}
              rows={s.countries || []}
              cols={[
                { key: 'country', label: 'Country', render: (c) => <Two title={countryName(c.country)} sub={c.reason} /> },
                { key: 'status', label: 'State', render: (c) => <Mark s={c.status} /> },
                {
                  key: 'use',
                  label: 'Used for texts nobody answers',
                  render: (c) => (
                    <Toggle
                      checked={c.one_way_default}
                      label={c.one_way_default ? 'Yes' : 'No'}
                      disabled={busy || c.status !== 'ready'}
                      onChange={(on) => act(() => api.patch(`${base}/countries/${c.country}`, { one_way_default: on }))}
                    />
                  ),
                },
                {
                  key: 'do',
                  label: '',
                  align: 'right',
                  render: (c) => (
                    <span className="cm-actions">
                      {c.registered && c.status !== 'ready' && (
                        <Btn
                          disabled={busy}
                          onClick={() => act(() => api.post(`${base}/countries/${c.country}/check`, {}), 'Asked again.')}
                        >
                          Ask again
                        </Btn>
                      )}
                      <Btn
                        disabled={busy}
                        onClick={() =>
                          act(() => api.del(`${base}/countries/${c.country}`), 'Removed.', {
                            title: `Stop using ${s.name} in ${countryName(c.country)}?`,
                            body: 'Texts there show your number again.',
                            yes: 'Remove',
                            danger: true,
                          })
                        }
                      >
                        Remove
                      </Btn>
                    </span>
                  ),
                },
              ]}
            />
            <div className="cm-actions">
              <Btn onClick={() => setMore(true)}>Add countries</Btn>
              <Btn
                danger
                disabled={busy}
                onClick={async () =>
                  (await act(() => api.del(base), 'Deleted.', {
                    title: `Delete ${s.name}?`,
                    body: 'Texts show your number again everywhere.',
                    yes: 'Delete',
                    danger: true,
                  })) && onClose()
                }
              >
                Delete the name
              </Btn>
            </div>
          </div>
        )}
      </Load>
      {more && <Ask sender={s} rules={rules} info={info} onClose={() => setMore(false)} onDone={again} />}
    </Modal>
  );
}

export function SenderNames() {
  const info = useLoad(() => api.get(`${BASE}/info`), []);
  const countries = useLoad(() => api.get(`${BASE}/countries`, { limit: 300 }), []);
  const list = usePages((page) => api.get(BASE, page), []);
  const [open, setOpen] = useState(null);
  const [form, setForm] = useState(false);
  const rules = listOf(countries.data);
  const i = itemOf(info.data) || {};
  const reload = () => list.reload(true);
  return (
    <Panel
      flush
      title="Names on texts"
      hint="People see a name you choose instead of a number."
      actions={
        <Btn primary icon="plus" disabled={i.available === false || !rules.length} onClick={() => setForm(true)}>
          New name
        </Btn>
      }
    >
      {i.available === false && <p className="cm-note">Names on texts are not available at the moment.</p>}
      <Load
        state={list}
        isEmpty={() => !list.rows.length}
        empty={
          <Empty icon="message-square" title="No name yet">
            {`It works in ${rules.filter(usable).length} countries. The United States does not allow it.`}
          </Empty>
        }
      >
        {() => (
          <>
            <Table
              label="Names"
              rows={list.rows}
              onRow={(s) => setOpen(s.id)}
              cols={[
                { key: 'name', label: 'Name', render: (s) => <Two title={s.name} sub={s.status?.reason} /> },
                { key: 'where', label: 'Where', render: (s) => (s.countries || []).map((c) => countryName(c.country)).join(', ') },
                { key: 'status', label: 'State', render: (s) => <Mark s={s.status?.state} /> },
              ]}
            />
            <More list={list} />
          </>
        )}
      </Load>
      {open && <One id={open} rules={rules} info={i} onClose={() => setOpen(null)} onDone={reload} />}
      {form && <Ask rules={rules} info={i} onClose={() => setForm(false)} onDone={reload} />}
    </Panel>
  );
}
