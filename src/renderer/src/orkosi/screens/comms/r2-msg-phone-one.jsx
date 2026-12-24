/**
 * r2-msg-phone-one.jsx: one phone number in full, as the website's NumberDetailSheet shows it: its state and the one
 * thing that blocks it, what it can do at all, where each channel stands and where that is fixed, what a call and a
 * text to it do, what it costs and when it renews, how much it was used, and what can be done with it. Nothing is
 * asked from the server here: the panel reads the row GET /overview already answered.
 * Routes (`/marketing/telephony`): DELETE /numbers/:id, POST /numbers/:id/registration/check.
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Facts, Icon, Modal, fmt } from '../../kit.jsx';
import { NetworkMark } from '../../NetworkMark.jsx';
import { Btn, useDo } from './_parts.jsx';
import { countryName } from './_walk.jsx';
import { Routing, routeWords } from './_phone-routing.jsx';
import { TollFree } from './_phone-papers.jsx';
import { abilitiesOf, blockerOf, channelHome, channelState, isLive, kindLabel, numberState } from './r2-msg-phone.js';
import './r2-msg.css';

const PHONE = '/marketing/telephony';
const CHANNEL_ICON = { sms: 'message-square-text', calls: 'phone', rcs: 'messages-square' };

/** A channel's mark: the network's own for WhatsApp and iMessage, a glyph for the rest. */
export const ChannelMark = ({ kind, size = 12 }) =>
  kind === 'whatsapp' || kind === 'imessage' ? (
    <NetworkMark id={kind} size={size} />
  ) : (
    <Icon name={CHANNEL_ICON[kind] || 'phone'} size={size} />
  );

export const StateBadge = ({ n }) => {
  const s = numberState(n);
  return (
    <Badge tone={s.tone} status={s.key}>
      {s.label}
    </Badge>
  );
};

/** What a number costs a month, or who bills it. */
export const perMonth = (n) =>
  n.billed_by === 'carrier' || n.managed === false
    ? `Billed by ${n.carrier === 'telnyx' ? 'Telnyx' : 'Twilio'}`
    : `${fmt.money(Number(n.monthly_credits || 0))} a month`;

/**
 * The state of a number and, when something blocks it, that one sentence with where it is fixed.
 * `onFix(fix, n)`: 'registration' | 'documents' | 'connection' | 'support' | 'credits'.
 */
export function NumberStatus({ n, graceDays, onFix }) {
  const why = blockerOf(n, { graceDays, sinceWords: n.past_due_since ? fmt.date(n.past_due_since) : null });
  return (
    <span className="r2-state" data-state-key={numberState(n).key}>
      <StateBadge n={n} />
      {why && (
        <span className="r2-blocker" data-blocker={why.code}>
          {why.text}
          {why.detail && ` ${why.detail}`}{' '}
          {why.fix && why.fixLabel && onFix && (
            <button
              type="button"
              className="r2-fix"
              onClick={(e) => {
                e.stopPropagation();
                onFix(why.fix, n);
              }}
            >
              {why.fixLabel}
            </button>
          )}
        </span>
      )}
    </span>
  );
}

function Channel({ c, n, onFix, onClose }) {
  const { go } = useOrkosi();
  const state = channelState(c);
  const home = state.fix === 'channel' ? channelHome(c.kind) : null;
  return (
    <li className="r2-channel" data-channel={c.kind}>
      <div className="r2-channel-head">
        <span className="r2-channel-name">
          <ChannelMark kind={c.kind} /> {state.name}
        </span>
        <Badge tone={state.tone}>{state.label}</Badge>
      </div>
      {state.detail && <span className="muted">{state.detail}</span>}
      {state.fix === 'registration' && n.registration?.required && (
        <button type="button" className="r2-fix" onClick={() => onFix('registration', n)}>
          Texting registration
        </button>
      )}
      {state.fix === 'support' && <span className="muted">Texts to this number are not arriving in your inbox. Ask support.</span>}
      {home && (
        <button
          type="button"
          className="r2-fix"
          onClick={() => {
            onClose();
            go(home.page, home.tab ? { tab: home.tab } : undefined);
          }}
        >
          Connect {state.name}
        </button>
      )}
    </li>
  );
}

const Block = ({ title, children }) => (
  <section className="r2-block" aria-label={title}>
    <h3>{title}</h3>
    {children}
  </section>
);

export function OneNumber({ n, status, onClose, onDone, onFix }) {
  const [form, setForm] = useState('');
  const { act, asking, busy } = useDo(() => {
    onDone();
    onClose();
  });
  const live = isLive(n);
  const held = n.state?.key !== 'released';
  const abilities = abilitiesOf(n);
  const days = n.activity?.days || 30;
  const used = (count, one, many, last) =>
    count === null || count === undefined
      ? `Not counted yet`
      : `${fmt.num(count)} ${Number(count) === 1 ? one : many}${last ? `, the last on ${fmt.time(last)}` : ''}`;
  const fix = (what, number) => {
    if (what === 'registration' && number.number_type === 'toll_free') return setForm('tollfree');
    onClose();
    onFix(what, number);
  };
  return (
    <Modal
      title={n.phone_number || 'A number'}
      hint={[countryName(n.country), kindLabel(n.number_type), n.product_name].filter(Boolean).join(' · ')}
      wide
      onClose={onClose}
      footer={null}
    >
      {asking}
      <div className="ok-stack">
        <NumberStatus n={n} graceDays={status?.settings?.grace_days} onFix={fix} />
        {n.last_error && <p className="cm-note is-bad">{n.last_error}</p>}
        <Block title="What this number can do">
          <ul className="r2-abilities">
            {abilities.map((a) => (
              <li key={a.key} data-ability={a.key} data-can={a.can ? 'yes' : 'no'}>
                <Icon name={a.can ? 'check' : 'x'} size={12} /> {a.label}
              </li>
            ))}
          </ul>
        </Block>
        {n.channels?.length > 0 && (
          <Block title="Channels">
            <ul className="r2-channels">
              {n.channels.map((c) => (
                <Channel key={c.kind} c={c} n={n} onFix={fix} onClose={onClose} />
              ))}
            </ul>
          </Block>
        )}
        {live && (
          <Block title="Calls and texts">
            <p>{routeWords(n.routing)}</p>
            {abilities.find((a) => a.key === 'sms').can && (
              <p>{n.routing?.texts?.mode === 'assistant' ? 'A text is answered by the AI assistant.' : 'A text arrives in your inbox.'}</p>
            )}
          </Block>
        )}
        <Block title="Monthly cost">
          {!held ? (
            <p className="muted">Nothing: this number was given back.</p>
          ) : (
            <>
              <p>{perMonth(n)}</p>
              {n.billed_by === 'carrier' ? (
                <p className="muted">This number is in your own phone account. Nothing is taken from your balance for it.</p>
              ) : (
                <>
                  {n.renews_at && <p className="muted">Next payment on {fmt.date(n.renews_at)}, from your balance.</p>}
                  {n.price_source === 'last_charge' && (
                    <p className="muted">No price is listed for this kind of number right now, so this is what it was last charged.</p>
                  )}
                </>
              )}
            </>
          )}
        </Block>
        <Block title={`Last ${days} days`}>
          <ul className="r2-dates">
            <li>{used(n.activity?.calls, 'call', 'calls', n.activity?.last_call_at)}</li>
            <li>{used(n.activity?.texts, 'text', 'texts', n.activity?.last_text_at)}</li>
          </ul>
        </Block>
        {n.released_at && <p className="muted">Given back on {fmt.date(n.released_at)}.</p>}
        {n.registration?.steps?.length > 0 && (
          <Facts items={n.registration.steps.map((s, i) => [`Step ${i + 1}`, `${s.label}${s.done ? ' Done.' : ''}`])} />
        )}
        <div className="row end ok-modal-foot">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
          {held && live && (
            <Btn primary icon="phone-forwarded" onClick={() => setForm('routing')}>
              Change what calls and texts do
            </Btn>
          )}
          {held && n.registration && (
            <Btn
              disabled={busy}
              onClick={() => act(() => api.post(`${PHONE}/numbers/${n.id}/registration/check`, {}), 'Asked the carrier again.')}
            >
              Ask the carrier again
            </Btn>
          )}
          {held && (
            <Btn
              danger
              icon="trash-2"
              disabled={busy}
              onClick={() =>
                act(() => api.del(`${PHONE}/numbers/${n.id}`), 'The number was given back.', {
                  title: `Give back ${n.phone_number}?`,
                  body:
                    n.billed_by === 'carrier'
                      ? 'It stops being used here. It stays in your own carrier account.'
                      : 'Calls and texts to it stop today, and somebody else may get the number. It cannot be brought back.',
                  yes: 'Give it back',
                  danger: true,
                })
              }
            >
              Give it back
            </Btn>
          )}
        </div>
      </div>
      {form === 'routing' && <Routing n={n} assistant={status?.assistant || {}} onClose={() => setForm('')} onDone={onDone} />}
      {form === 'tollfree' && <TollFree n={n} onClose={() => setForm('')} onDone={onDone} />}
    </Modal>
  );
}
