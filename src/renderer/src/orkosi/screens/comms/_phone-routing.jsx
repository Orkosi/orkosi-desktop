/**
 * _phone-routing.jsx: what a call to a number does (rings a phone, takes a message, the AI assistant answers), in the
 * opening hours and outside them, and who answers its texts.
 * Routes (`/marketing/telephony`): PATCH /numbers/:id/routing, GET /assistant/voice-sample.
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { Field, Toggle } from '../../kit.jsx';
import { FormModal, Recording } from './_parts.jsx';

const PHONE = '/marketing/telephony';
const DAYS = [
  ['mon', 'Monday'],
  ['tue', 'Tuesday'],
  ['wed', 'Wednesday'],
  ['thu', 'Thursday'],
  ['fri', 'Friday'],
  ['sat', 'Saturday'],
  ['sun', 'Sunday'],
];
const MODES = [
  { id: 'forward', label: 'Rings a phone' },
  { id: 'voicemail', label: 'Takes a message' },
  { id: 'assistant', label: 'The AI assistant answers' },
];
export function routeWords(r) {
  if (r?.mode === 'forward') return r.forward_to ? `Rings ${r.forward_to}` : 'Rings a phone';
  if (r?.mode === 'assistant') return 'The AI assistant answers';
  if (r?.mode === 'agent') return 'Your own voice agent answers';
  return 'Takes a message';
}

const flatRoute = (r, at) => ({
  [`${at}mode`]: r?.mode || 'voicemail',
  [`${at}forward_to`]: r?.forward_to || '',
  [`${at}ring_seconds`]: r?.ring_seconds || 20,
  [`${at}greeting`]: r?.greeting || '',
  [`${at}language`]: r?.language || 'en-US',
  [`${at}transcribe`]: r?.transcribe !== false,
  [`${at}instructions`]: r?.assistant?.instructions || '',
  [`${at}welcome`]: r?.assistant?.welcome || '',
  [`${at}transfer_to`]: r?.assistant?.transfer_to || '',
  [`${at}voice`]: r?.assistant?.voice || '',
  [`${at}max_minutes`]: r?.assistant?.max_minutes || '',
});
const fieldsOf = (v, at, assistant, own) => {
  const mode = v[`${at}mode`];
  const languages = (assistant.languages || []).map((l) => ({ id: l.id, label: l.label }));
  return [
    {
      key: `${at}mode`,
      label: at ? 'Outside the opening hours, a call' : 'A call',
      type: 'select',
      options: own ? [...MODES, { id: 'agent', label: 'Your own voice agent answers' }] : MODES,
    },
    mode === 'forward' && { key: `${at}forward_to`, label: 'Phone it rings', required: true, placeholder: '+351 912 000 000' },
    mode === 'forward' && { key: `${at}ring_seconds`, label: 'Rings for (seconds)', type: 'number', min: 5, max: 60 },
    ['forward', 'voicemail'].includes(mode) && {
      key: `${at}greeting`,
      label: 'What the caller hears before the message',
      type: 'area',
      rows: 2,
      max: 600,
    },
    ['forward', 'voicemail'].includes(mode) && { key: `${at}transcribe`, label: 'Write down what they say', type: 'toggle' },
    mode === 'assistant' && {
      key: `${at}instructions`,
      label: 'What the assistant should know',
      type: 'area',
      rows: 5,
      hint: 'Your hours, your prices, what you never promise.',
    },
    mode === 'assistant' && { key: `${at}welcome`, label: 'Its first sentence', max: 600 },
    mode === 'assistant' && { key: `${at}transfer_to`, label: 'Hands the call to', placeholder: '+351 912 000 000' },
    mode === 'assistant' && {
      key: `${at}voice`,
      label: 'Voice',
      type: 'select',
      options: [{ id: '', label: 'The usual voice' }, ...(assistant.voices || []).map((x) => ({ id: x.id, label: x.name }))],
    },
    mode === 'assistant' && {
      key: `${at}max_minutes`,
      label: 'Longest call (minutes)',
      type: 'number',
      min: 1,
      max: assistant.max_minutes || 30,
    },
    mode !== 'agent' && { key: `${at}language`, label: 'Language', type: 'select', options: languages },
  ];
};
/** One route as the server takes it: only what belongs to what the call does. */
function routeOf(v, at, before) {
  const mode = v[`${at}mode`];
  if (mode === 'agent') return { mode, agent: before?.agent || null };
  const of = (key) => v[`${at}${key}`] ?? null;
  const base = { mode, language: of('language') };
  if (mode === 'assistant')
    return {
      ...base,
      assistant: {
        ...(before?.assistant?.agent_id ? { agent_id: before.assistant.agent_id } : {}),
        instructions: of('instructions'),
        welcome: of('welcome'),
        transfer_to: of('transfer_to'),
        voice: of('voice'),
        max_minutes: of('max_minutes'),
      },
    };
  return {
    ...base,
    ...(mode === 'forward' ? { forward_to: of('forward_to'), ring_seconds: of('ring_seconds') } : {}),
    greeting: of('greeting'),
    transcribe: Boolean(of('transcribe')),
  };
}

function Hours({ hours, set }) {
  return DAYS.map(([key, name]) => {
    const spans = hours.days[key] || [];
    const change = (next) => set({ ...hours, days: { ...hours.days, [key]: next } });
    return (
      <div key={key} className="cm-hours">
        <Toggle checked={spans.length > 0} label={name} onChange={(on) => change(on ? [['09:00', '18:00']] : [])} />
        {spans.map(([from, to], n) => (
          <span key={n} className="cm-line">
            {[from, to].map((time, side) => (
              <input
                key={side}
                className="input"
                type="time"
                aria-label={`${name}, ${side ? 'closes' : 'opens'}`}
                value={time}
                onChange={(e) => change(spans.map((s, i) => (i === n ? (side ? [s[0], e.target.value] : [e.target.value, s[1]]) : s)))}
              />
            ))}
          </span>
        ))}
      </div>
    );
  });
}

export function Routing({ n, assistant, onClose, onDone }) {
  const r = n.routing || {};
  const [hours, setHours] = useState(
    r.hours || {
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      days: Object.fromEntries(DAYS.map(([d], i) => [d, i < 5 ? [['09:00', '18:00']] : []])),
    },
  );
  return (
    <FormModal
      title={`What ${n.phone_number} does`}
      wide
      start={{
        ...flatRoute(r, ''),
        ...flatRoute(r.after_hours, 'x_'),
        use_hours: Boolean(r.hours),
        texts: r.texts?.mode || 'off',
        texts_instructions: r.texts?.instructions || '',
      }}
      fields={(v) => [
        ...fieldsOf(v, '', assistant, r.mode === 'agent'),
        { key: 'use_hours', label: 'Do something else outside the opening hours', type: 'toggle' },
        ...(v.use_hours ? fieldsOf(v, 'x_', assistant, r.after_hours?.mode === 'agent') : []),
        n.capabilities?.sms !== false && {
          key: 'texts',
          label: 'A text',
          type: 'select',
          options: [
            { id: 'off', label: 'Arrives in your inbox, you answer' },
            { id: 'assistant', label: 'The AI assistant answers' },
          ],
        },
        n.capabilities?.sms !== false &&
          v.texts === 'assistant' && { key: 'texts_instructions', label: 'What it should know when it texts', type: 'area', rows: 4 },
      ]}
      onClose={onClose}
      onSave={async (v) => {
        const routing = {
          ...routeOf(v, '', r),
          hours: v.use_hours ? hours : null,
          after_hours: v.use_hours ? routeOf(v, 'x_', r.after_hours) : null,
          ...(v.texts
            ? { texts: { ...(r.texts || {}), mode: v.texts, instructions: v.texts_instructions ?? r.texts?.instructions ?? null } }
            : {}),
        };
        await api.patch(`${PHONE}/numbers/${n.id}/routing`, { routing });
        onDone();
      }}
    >
      {(v) => (
        <>
          {v.mode === 'assistant' && (
            <Recording
              key={`${v.voice}${v.language}`}
              label="Hear this voice"
              path={`${PHONE}/assistant/voice-sample`}
              query={{ voice: v.voice || 'standard', language: v.language || 'en-US' }}
            />
          )}
          {v.use_hours && (
            <fieldset className="ok-field" aria-label="Opening hours">
              <Field label="Time zone of the opening hours">
                <input className="input" value={hours.timezone} onChange={(e) => setHours({ ...hours, timezone: e.target.value })} />
              </Field>
              <Hours hours={hours} set={setHours} />
            </fieldset>
          )}
        </>
      )}
    </FormModal>
  );
}
