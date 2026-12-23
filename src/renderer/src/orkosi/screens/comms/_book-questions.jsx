/**
 * _book-questions.jsx: the places of the business, and what it asks who books.
 * Routes (`/customer-apps/:app/bookings`): GET/POST/PATCH/DELETE /locations and /form-fields.
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { Badge, Icon, Columns, Load, Panel, Rows, useLoad } from '../../kit.jsx';
import { Bin, Btn, FormModal, Two, useDo, wordsOf } from './_parts.jsx';

const KIND = { text: 'A line', textarea: 'A few lines', select: 'A choice', checkbox: 'A box to tick' };

/** A short list with its own form: the places and the questions. */
function Short({ base, path, title, hint, one, empty, fields, subOf, onDone, toBody = (v) => v, start = {}, toStart = (v) => v, order }) {
  const list = useLoad(() => api.get(`${base}/${path}`), [base, path]);
  const [form, setForm] = useState(null);
  const again = () => {
    list.reload(true);
    onDone();
  };
  const { act, asking } = useDo(again);
  return (
    <Panel
      flush
      title={title}
      hint={hint}
      actions={
        <Btn icon="plus" onClick={() => setForm({})}>
          {one}
        </Btn>
      }
    >
      {asking}
      <Load state={list}>
        {(body) => (
          <Rows
            empty={empty}
            items={listOf(body).map((r, n) => ({
              id: r.id,
              title: <Two title={r.name || r.label} sub={subOf(r)} />,
              right: (
                <span className="cm-actions">
                  {r.active === false && <Badge>Not used</Badge>}
                  {order && n > 0 && (
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Move ${r.label} up`}
                      onClick={() => act(() => api.patch(`${base}/${path}/${r.id}`, { move: 'up' }))}
                    >
                      <Icon name="arrow-up" />
                    </button>
                  )}
                  <Btn onClick={() => setForm(r)}>Edit</Btn>
                  <Bin
                    label={`Delete ${r.name || r.label}`}
                    onClick={() =>
                      act(() => api.del(`${base}/${path}/${r.id}`), 'Deleted.', {
                        title: `Delete ${r.name || r.label}?`,
                        body: 'It leaves the booking page at once.',
                        yes: 'Delete',
                        danger: true,
                      })
                    }
                  />
                </span>
              ),
            }))}
          />
        )}
      </Load>
      {form && (
        <FormModal
          title={form.id ? 'Change it' : one}
          start={{ ...start, ...toStart(form) }}
          fields={fields}
          onClose={() => setForm(null)}
          onSave={async (v) => {
            await (form.id ? api.patch(`${base}/${path}/${form.id}`, toBody(v)) : api.post(`${base}/${path}`, toBody(v)));
            again();
          }}
        />
      )}
    </Panel>
  );
}

export const PlacesAndQuestions = ({ base, onDone }) => (
  <Columns>
    <Short
      base={base}
      onDone={onDone}
      path="locations"
      title="Places"
      hint="For a business in more than one place."
      one="Add a place"
      empty="One place, the address of the page."
      subOf={(r) => [r.address, r.phone].filter(Boolean).join(', ')}
      fields={[
        { key: 'name', label: 'Name', required: true, max: 120 },
        { key: 'address', label: 'Address', max: 300 },
        { key: 'phone', label: 'Phone', max: 40 },
      ]}
    />
    <Short
      base={base}
      onDone={onDone}
      path="form-fields"
      title="Questions to who books"
      hint="Beside the name, the phone and the e-mail."
      one="Add a question"
      empty="Nothing more is asked."
      order
      subOf={(r) => [KIND[r.kind], r.options?.join(', '), r.required ? 'must be answered' : ''].filter(Boolean).join(', ')}
      start={{ active: true }}
      toStart={(r) => ({ ...r, options: (r.options || []).join('\n') })}
      toBody={(v) => ({ ...v, options: v.kind === 'select' ? wordsOf(v.options) : [] })}
      fields={(v) => [
        { key: 'label', label: 'Question', required: true, max: 120 },
        { key: 'kind', label: 'Answer', type: 'select', options: Object.entries(KIND).map(([id, label]) => ({ id, label })) },
        v.kind === 'select' && { key: 'options', label: 'Choices, one on each line', type: 'area', rows: 4, required: true },
        { key: 'required', label: 'Must be answered', type: 'toggle' },
        { key: 'active', label: 'Asked', type: 'toggle' },
      ]}
    />
  </Columns>
);
