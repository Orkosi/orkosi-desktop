/**
 * _book-who.jsx: picking the client of an appointment or a sale. Route: GET /customer-apps/:app/bookings/clients.
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { Load, Rows, useLoad } from '../../kit.jsx';
import { Btn, Fields, Pick } from './_parts.jsx';

/** Who it is for: one of the list, somebody new, or a person who walked in. */
export function Who({ base, value, onChange }) {
  const [q, setQ] = useState('');
  const found = useLoad(() => api.get(`${base}/clients`, { q: q.trim(), limit: 6 }), [base, q.trim()], {
    skip: value.mode !== 'known' || !q.trim(),
  });
  return (
    <fieldset className="ok-field" aria-label="Client">
      <span className="ok-field-label">Client</span>
      <Pick
        label="Which client"
        value={value.mode}
        onChange={(mode) => onChange({ mode })}
        options={[
          { id: 'known', label: 'One of your clients' },
          { id: 'new', label: 'A new client' },
          { id: 'walk', label: 'Nobody in particular' },
        ]}
      />
      {value.mode === 'known' &&
        (value.client ? (
          <span className="cm-line">
            <strong>{value.client.name}</strong> <span className="muted">{value.client.phone || value.client.email}</span>
            <Btn onClick={() => onChange({ mode: 'known' })}>Another one</Btn>
          </span>
        ) : (
          <>
            <input
              className="input"
              type="search"
              aria-label="Search a client"
              placeholder="Search a client"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {q.trim() && (
              <Load state={found}>
                {(body) => (
                  <Rows
                    empty="No client matches."
                    onOpen={(row) => onChange({ mode: 'known', client: row.client })}
                    items={listOf(body).map((c) => ({ id: c.id, client: c, title: c.name, sub: c.phone || c.email }))}
                  />
                )}
              </Load>
            )}
          </>
        ))}
      {value.mode === 'new' && (
        <Fields
          fields={[
            { key: 'name', label: 'Name', required: true, max: 120 },
            { key: 'phone', label: 'Phone', max: 40 },
            { key: 'email', label: 'E-mail', type: 'email' },
          ]}
          values={value}
          set={(key, v) => onChange({ ...value, [key]: v })}
        />
      )}
    </fieldset>
  );
}
