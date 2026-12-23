/**
 * _book-calendars.jsx: the agenda in the calendars people already use: an address any calendar can follow, and Google
 * Calendar connected both ways.
 * Routes (`/customer-apps/:app/bookings`): GET /calendar, POST/DELETE /calendar/link, GET /google, POST /google/connect
 * (Google's own page, in the browser), PATCH/DELETE /google/:id, POST /google/:id/sync.
 */
import { api, itemOf, listOf } from '../../api.js';
import { useState } from 'react';
import { Badge, Copy, Load, Panel, Rows, Toggle, toneOf, useLoad, fmt } from '../../kit.jsx';
import { BrowserStep, Btn, Pick, useDo } from './_parts.jsx';
import { choices } from './_book-lib.js';

function Links({ base }) {
  const state = useLoad(() => api.get(`${base}/calendar`), [base]);
  const { act, asking, busy } = useDo(() => state.reload(true));
  const row = (id, name, url) => {
    const who = id || undefined;
    return {
      id: id || 'business',
      title: name,
      sub: url ? 'Whoever has the address sees the agenda.' : 'Off',
      right: (
        <span className="cm-actions">
          {url && <Copy text={url} label="Copy the address" />}
          <Btn
            disabled={busy}
            onClick={() =>
              act(
                () => api.post(`${base}/calendar/link`, { staff_id: id }),
                'The address is ready.',
                url
                  ? { title: 'Give it a new address?', body: 'Calendars that follow the old one stop being updated.', yes: 'New address' }
                  : undefined,
              )
            }
          >
            {url ? 'New address' : 'Make an address'}
          </Btn>
          {url && (
            <Btn
              disabled={busy}
              onClick={() =>
                act(() => api.del(`${base}/calendar/link`, { staff_id: who }), 'Off.', {
                  title: 'Switch this address off?',
                  body: 'Calendars that follow it stop being updated.',
                  yes: 'Switch off',
                })
              }
            >
              Switch off
            </Btn>
          )}
        </span>
      ),
    };
  };
  return (
    <Panel
      flush
      title="Follow the agenda"
      hint="Paste the address in Google Calendar, Apple Calendar or Outlook to see the appointments there."
    >
      {asking}
      <Load state={state}>
        {(body) => {
          const c = itemOf(body);
          return (
            <Rows
              items={[
                ...(c.business ? [row(null, 'The whole business', c.business.url)] : []),
                ...(c.staff || []).filter((s) => s.active !== false).map((s) => row(s.id, s.name, s.url)),
              ]}
            />
          );
        }}
      </Load>
    </Panel>
  );
}

function Google({ base }) {
  const state = useLoad(() => api.get(`${base}/google`), [base]);
  const staff = useLoad(() => api.get(`${base}/staff`), [base]);
  const [who, setWho] = useState('');
  const { act, asking, busy } = useDo(() => state.reload(true));
  const g = itemOf(state.data) || {};
  const set = (c, body) => act(() => api.patch(`${base}/google/${c.id}`, body), 'Saved.');
  return (
    <Panel
      flush
      title="Google Calendar"
      hint="Appointments go to Google, and what is busy there cannot be booked here."
      actions={
        g.configured &&
        g.included !== false && (
          <>
            <Pick label="Whose calendar" value={who} onChange={setWho} options={choices(listOf(staff.data), 'The whole business')} />
            <BrowserStep
              label="Connect in the browser"
              onAgain={() => state.reload(true)}
              url={async () => itemOf(await api.post(`${base}/google/connect`, { staff_id: who || null })).url}
            />
          </>
        )
      }
    >
      {asking}
      <Load state={state}>
        {() => (
          <Rows
            empty={
              g.included === false
                ? 'Your plan does not include Google Calendar.'
                : g.configured === false
                  ? 'Google Calendar cannot be connected yet.'
                  : 'No Google calendar is connected.'
            }
            items={(g.connections || []).map((c) => ({
              id: c.id,
              title: c.staff_name || 'The whole business',
              sub: [c.google_email, c.last_error].filter(Boolean).join(', '),
              right: (
                <span className="cm-actions">
                  <Badge tone={toneOf(c.status)}>{fmt.words(c.status)}</Badge>
                  <Toggle checked={c.push_events} disabled={busy} label="Send" onChange={(push_events) => set(c, { push_events })} />
                  <Toggle checked={c.pull_busy} disabled={busy} label="Read busy times" onChange={(pull_busy) => set(c, { pull_busy })} />
                  <Btn disabled={busy} onClick={() => act(() => api.post(`${base}/google/${c.id}/sync`, {}), 'Up to date.')}>
                    Update now
                  </Btn>
                  <Btn
                    danger
                    disabled={busy}
                    onClick={() =>
                      act(() => api.del(`${base}/google/${c.id}`), 'Disconnected.', {
                        title: 'Disconnect this calendar?',
                        body: 'Appointments stop going there, and its busy times stop counting.',
                        yes: 'Disconnect',
                        danger: true,
                      })
                    }
                  >
                    Disconnect
                  </Btn>
                </span>
              ),
            }))}
          />
        )}
      </Load>
    </Panel>
  );
}

export const Calendars = ({ base }) => (
  <>
    <Links base={base} />
    <Google base={base} />
  </>
);
