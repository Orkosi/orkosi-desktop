/**
 * _book-services.jsx: what the business sells by appointment, and the rooms and equipment a service needs.
 * Routes (`/customer-apps/:app/bookings`): GET/POST/PATCH/DELETE /services and /resources, POST /services/:id/image,
 * GET /staff.
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { Badge, Empty, Load, Panel, Picture, Table, useLoad } from '../../kit.jsx';
import { Bin, Btn, FileButton, FormModal, Two, useDo } from './_parts.jsx';
import { COLORS, longWords, priceWords } from './_book-lib.js';

/** The bytes of a file as text: this service of the API takes pictures and papers inside the request. */
export const bytesOf = (file) =>
  new Promise((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result).split(',')[1] || '');
    reader.onerror = () => fail(new Error('This file could not be read.'));
    reader.readAsDataURL(file);
  });

function Resources({ base, list }) {
  const [form, setForm] = useState(null);
  const { act, asking, busy } = useDo(() => list.reload(true));
  return (
    <Panel
      flush
      title="Rooms and equipment"
      hint="A service that needs one is offered only while it is free."
      actions={
        <Btn icon="plus" onClick={() => setForm({})}>
          Add one
        </Btn>
      }
    >
      {asking}
      <Table
        label="Rooms and equipment"
        empty="None yet."
        rows={listOf(list.data)}
        cols={[
          { key: 'name', label: 'Name' },
          { key: 'kind', label: 'Kind', render: (r) => (r.kind === 'equipment' ? 'Equipment' : 'Room') },
          {
            key: 'active',
            label: 'State',
            render: (r) => (r.active === false ? <Badge>Not used</Badge> : <Badge tone="ok">In use</Badge>),
          },
          {
            key: 'do',
            label: '',
            align: 'right',
            render: (r) => (
              <span className="cm-actions">
                <Btn onClick={() => setForm(r)}>Edit</Btn>
                <Bin
                  label={`Delete ${r.name}`}
                  disabled={busy}
                  onClick={() =>
                    act(() => api.del(`${base}/resources/${r.id}`), 'Deleted.', {
                      title: `Delete ${r.name}?`,
                      body: 'Services that need it are offered without it.',
                      yes: 'Delete',
                      danger: true,
                    })
                  }
                />
              </span>
            ),
          },
        ]}
      />
      {form && (
        <FormModal
          title={form.id ? 'Change it' : 'A room or equipment'}
          start={{ active: true, ...form }}
          fields={[
            { key: 'name', label: 'Name', required: true, max: 120 },
            {
              key: 'kind',
              label: 'Kind',
              type: 'select',
              options: [
                { id: 'room', label: 'Room' },
                { id: 'equipment', label: 'Equipment' },
              ],
            },
            form.id && { key: 'active', label: 'In use', type: 'toggle' },
          ]}
          onClose={() => setForm(null)}
          onSave={async (v) => {
            await (form.id ? api.patch(`${base}/resources/${form.id}`, v) : api.post(`${base}/resources`, v));
            list.reload(true);
          }}
        />
      )}
    </Panel>
  );
}

export function Services({ base, currency, onDone }) {
  const list = useLoad(() => api.get(`${base}/services`), [base]);
  const staff = useLoad(() => api.get(`${base}/staff`), [base]);
  const resources = useLoad(() => api.get(`${base}/resources`), [base]);
  const [form, setForm] = useState(null);
  const again = () => {
    list.reload(true);
    onDone();
  };
  const { act, asking, busy } = useDo(again);
  return (
    <>
      <Panel
        flush
        title="Services"
        actions={
          <Btn primary icon="plus" onClick={() => setForm({})}>
            New service
          </Btn>
        }
      >
        {asking}
        <Load
          state={list}
          isEmpty={(b) => !listOf(b).length}
          empty={
            <Empty icon="calendar" title="No service yet">
              Add what people can book: its name, how long it takes and its price.
            </Empty>
          }
        >
          {(body) => (
            <Table
              label="Services"
              rows={listOf(body)}
              cols={[
                {
                  key: 'name',
                  label: 'Service',
                  render: (s) => (
                    <span className="cm-line">
                      {s.image_url && <Picture src={s.image_url} size={32} alt="" />}
                      <Two title={s.name} sub={[s.category, s.description].filter(Boolean).join(', ')} />
                    </span>
                  ),
                },
                { key: 'long', label: 'Takes', align: 'right', render: (s) => longWords(s.duration_minutes) },
                { key: 'price', label: 'Price', align: 'right', render: (s) => priceWords(s.price_cents, currency) },
                {
                  key: 'who',
                  label: 'Who does it',
                  render: (s) =>
                    listOf(staff.data)
                      .filter((p) => s.staff_ids?.includes(p.id))
                      .map((p) => p.name)
                      .join(', ') || 'Nobody yet',
                },
                {
                  key: 'state',
                  label: 'State',
                  render: (s) =>
                    s.active === false ? (
                      <Badge>Not offered</Badge>
                    ) : (
                      <Badge tone="ok">{s.online === false ? 'By the team only' : 'On the page'}</Badge>
                    ),
                },
                {
                  key: 'do',
                  label: '',
                  align: 'right',
                  render: (s) => (
                    <span className="cm-actions">
                      <FileButton
                        icon="image"
                        label="Picture"
                        accept="image/png,image/jpeg,image/webp"
                        disabled={busy}
                        onFiles={([file]) =>
                          act(
                            async () => api.post(`${base}/services/${s.id}/image`, { data_base64: await bytesOf(file) }),
                            'The picture is on.',
                          )
                        }
                      />
                      <Btn onClick={() => setForm(s)}>Edit</Btn>
                      <Bin
                        label={`Delete ${s.name}`}
                        disabled={busy}
                        onClick={() =>
                          act(() => api.del(`${base}/services/${s.id}`), 'Deleted.', {
                            title: `Delete ${s.name}?`,
                            body: 'Nobody can book it any more. A service with appointments can only be taken off the page.',
                            yes: 'Delete',
                            danger: true,
                          })
                        }
                      />
                    </span>
                  ),
                },
              ]}
            />
          )}
        </Load>
      </Panel>
      <Resources base={base} list={resources} />
      {form && (
        <FormModal
          title={form.id ? 'Change the service' : 'New service'}
          wide
          start={{ duration_minutes: 30, buffer_minutes: 0, online: true, show_price: true, active: true, color: 'blue', ...form }}
          fields={[
            { key: 'name', label: 'Name', required: true, max: 120 },
            { key: 'description', label: 'Description', type: 'area', rows: 2, max: 1000 },
            { key: 'category', label: 'Group', max: 80, hint: 'Services with the same word stand together on the page.' },
            { key: 'duration_minutes', label: 'Takes (minutes)', type: 'number', min: 5, max: 600, required: true },
            { key: 'buffer_minutes', label: 'Free time after it (minutes)', type: 'number', min: 0, max: 120, empty: 0 },
            { key: 'price_cents', label: `Price (${currency})`, type: 'money', min: 0, hint: 'Empty: the price is given on request.' },
            { key: 'color', label: 'Colour in the agenda', type: 'select', options: COLORS },
            {
              key: 'staff_ids',
              label: 'Who does it',
              type: 'checks',
              options: listOf(staff.data).map((p) => ({ id: p.id, label: p.name })),
              none: 'Add a person to the team first.',
            },
            listOf(resources.data).length > 0 && {
              key: 'resource_ids',
              label: 'What it needs',
              type: 'checks',
              options: listOf(resources.data).map((r) => ({ id: r.id, label: r.name })),
            },
            { key: 'online', label: 'People can book it on the page', type: 'toggle' },
            { key: 'show_price', label: 'Show the price on the page', type: 'toggle' },
            { key: 'online_meeting', label: 'It is a video call', type: 'toggle' },
            form.id && { key: 'active', label: 'Offered', type: 'toggle' },
          ]}
          onClose={() => setForm(null)}
          onSave={async (v) => {
            await (form.id ? api.patch(`${base}/services/${form.id}`, v) : api.post(`${base}/services`, v));
            again();
          }}
        />
      )}
    </>
  );
}
