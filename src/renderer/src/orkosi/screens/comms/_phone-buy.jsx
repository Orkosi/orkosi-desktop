/**
 * _phone-buy.jsx: getting a number: the country, the kind, the area, the number itself, and the price before the press
 * that pays. Or one the person already has in their own Twilio account.
 * Routes (`/marketing/telephony`): GET /catalogue/countries, /catalogue/countries/:country/types, …/types/:type/areas and
 * …/numbers, GET /numbers/importable, POST /numbers.
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Field, Load, Modal, Rows, SearchBox, fmt, useAct, useLoad } from '../../kit.jsx';
import { Btn, Pick, pressKey } from './_parts.jsx';
import { countryName } from './_walk.jsx';
import { Documents } from './_phone-papers.jsx';

const PHONE = '/marketing/telephony';
const KIND = { local: 'Local', mobile: 'Mobile', toll_free: 'Free to call', national: 'National' };
const cost = (k) => `${fmt.money(k.monthly_credits)} a month${k.setup_credits ? `, ${fmt.money(k.setup_credits)} once to set it up` : ''}`;
const does = (a = {}) => [a.calls && 'calls', a.sms && 'texts', a.mms && 'pictures'].filter(Boolean).join(', ');

function Country({ onPick }) {
  const [q, setQ] = useState('');
  const list = useLoad(() => api.get(`${PHONE}/catalogue/countries`), []);
  return (
    <>
      <SearchBox value={q} onChange={setQ} placeholder="Search a country" />
      <Load state={list}>
        {(body) => (
          <Rows
            empty="No country matches."
            onOpen={(row) => onPick(row.id)}
            items={listOf(body)
              .filter((c) => countryName(c.country).toLowerCase().includes(q.trim().toLowerCase()))
              .sort((a, b) => countryName(a.country).localeCompare(countryName(b.country)))
              .map((c) => ({
                id: c.country,
                title: countryName(c.country),
                sub: does(c.abilities),
                right: <span className="muted">from {fmt.money(c.from_monthly_credits)} a month</span>,
              }))}
          />
        )}
      </Load>
    </>
  );
}

function Kind({ country, onPick }) {
  const list = useLoad(() => api.get(`${PHONE}/catalogue/countries/${country}/types`), [country]);
  return (
    <Load state={list}>
      {(body) => (
        <Rows
          empty="No number is sold there now."
          onOpen={(row) => onPick(row.kind)}
          items={listOf(body).map((k) => ({
            id: k.type,
            kind: k,
            title: `${KIND[k.type] || fmt.words(k.type)}, ${cost(k)}`,
            sub: [k.explanation, `For ${does(k.abilities)}.`].join(' '),
            right:
              k.available === false ? <Badge tone="warn">None left now</Badge> : k.documents_required && <Badge>Asks for papers</Badge>,
          }))}
        />
      )}
    </Load>
  );
}

function Choose({ country, kind, onPick }) {
  const base = `${PHONE}/catalogue/countries/${country}/types/${kind.type}`;
  const [area, setArea] = useState('');
  const [has, setHas] = useState('');
  const areas = useLoad(() => api.get(`${base}/areas`, { mode: 'managed', limit: 200 }), [base], { skip: !kind.has_areas });
  const list = useLoad(
    () => api.get(`${base}/numbers`, { mode: 'managed', area_code: area || undefined, contains: has.length > 1 ? has : undefined }),
    [base, area, has],
  );
  return (
    <>
      <div className="cm-filters">
        {kind.has_areas && (
          <Pick
            label="Area"
            value={area}
            onChange={setArea}
            options={[
              { id: '', label: 'Any area' },
              ...listOf(areas.data).map((a) => ({ id: a.code, label: `${a.code}, ${[a.name, a.region].filter(Boolean).join(', ')}` })),
            ]}
          />
        )}
        <SearchBox value={has} onChange={(v) => setHas(v.replace(/[^0-9A-Za-z*]/g, ''))} placeholder="Digits or letters in it" />
      </div>
      <Load state={list}>
        {(body) => (
          <Rows
            empty="No number like that is free now. Try another area."
            onOpen={(row) => onPick(row.number)}
            items={listOf(body).map((n) => ({
              id: n.phone_number,
              number: n,
              title: n.friendly_name || n.phone_number,
              sub: [n.locality, n.region].filter(Boolean).join(', '),
              right: n.sms_status === 'registration_required' && <Badge tone="warn">Register before texting</Badge>,
            }))}
          />
        )}
      </Load>
    </>
  );
}

function Own({ onPick }) {
  const list = useLoad(() => api.get(`${PHONE}/numbers/importable`, { limit: 100 }), []);
  return (
    <Load state={list}>
      {(body) => (
        <Rows
          empty="Every number of your Twilio account is already here."
          onOpen={(row) => onPick(row.number)}
          items={listOf(body).map((n) => ({
            id: n.phone_number,
            number: n,
            title: n.friendly_name || n.phone_number,
            sub: `${countryName(n.country)}, paid to Twilio`,
          }))}
        />
      )}
    </Load>
  );
}

export function Buy({ status, onClose, onDone }) {
  const { product } = useOrkosi();
  const hasOwn = (status.accounts || []).some((a) => a.mode === 'own');
  const [own, setOwn] = useState(!status.managed_available);
  const [country, setCountry] = useState('');
  const [kind, setKind] = useState(null);
  const [number, setNumber] = useState(null);
  const [papers, setPapers] = useState(false);
  const [key, setKey] = useState(pressKey);
  const { run, busy } = useAct();
  const blocked = kind?.documents_required && kind.documents?.status !== 'approved';
  const back = number ? () => setNumber(null) : kind ? () => setKind(null) : country ? () => setCountry('') : null;
  const at = own
    ? number
      ? 'Connect this number'
      : 'Which number?'
    : !country
      ? 'In which country?'
      : !kind
        ? `Which kind of number in ${countryName(country)}?`
        : blocked
          ? `What ${countryName(country)} asks for first`
          : number
            ? 'Get this number'
            : 'Pick the number';
  return (
    <Modal
      title={at}
      wide
      onClose={onClose}
      yes={
        own
          ? 'Connect it'
          : `Get it for ${fmt.money(Number(number?.monthly_credits ?? kind?.monthly_credits ?? 0) + Number(number?.setup_credits ?? kind?.setup_credits ?? 0))} now`
      }
      busy={busy}
      onSubmit={
        number
          ? async () => {
              const out = await run(
                () =>
                  api.post(`${PHONE}/numbers`, {
                    mode: own ? 'own' : 'managed',
                    phone_number: number.phone_number,
                    country: number.country || country,
                    type: number.number_type || kind?.type || 'local',
                    product_slug: product.slug,
                    idempotency_key: key,
                    ...(own ? { existing: true } : {}),
                  }),
                own ? 'The number is connected.' : 'The number is yours.',
              );
              if (!out) return setKey(pressKey());
              onDone();
              return onClose();
            }
          : undefined
      }
    >
      <div className="cm-filters">
        {back && (
          <Btn icon="arrow-left" onClick={back}>
            Back
          </Btn>
        )}
        {hasOwn && status.managed_available && !country && !number && (
          <Btn onClick={() => setOwn(!own)}>{own ? 'Get a new one from Orkosi' : 'Use one from my Twilio account'}</Btn>
        )}
      </div>
      {number ? (
        <>
          <Field label="Number">
            <strong>{number.friendly_name || number.phone_number}</strong>
          </Field>
          <p>
            {own
              ? 'Its calls and texts start to arrive here. Twilio goes on billing it.'
              : `${cost({ monthly_credits: number.monthly_credits ?? kind.monthly_credits, setup_credits: number.setup_credits ?? kind.setup_credits })}, from your credits. It renews by itself until you give it back.`}
          </p>
          {number.sms_status === 'registration_required' && (
            <p className="cm-note is-warn">
              It takes calls right away. Before it can text people in the US, the carriers ask you to register.
            </p>
          )}
        </>
      ) : own ? (
        <Own onPick={setNumber} />
      ) : !country ? (
        <Country onPick={setCountry} />
      ) : !kind ? (
        <Kind country={country} onPick={setKind} />
      ) : blocked ? (
        <Empty
          icon="file-text"
          title={
            {
              missing: 'Papers are asked for first',
              in_review: 'Your papers are being read',
              action_needed: 'The papers need a correction',
            }[kind.documents?.status] || 'Papers are asked for first'
          }
          action={
            kind.documents?.status !== 'in_review' && (
              <Btn primary onClick={() => setPapers(true)}>
                Send the papers
              </Btn>
            )
          }
        >
          {countryName(country)} sells this kind of number only to people who show who they are. Once they are approved you can pick a
          number.
        </Empty>
      ) : (
        <Choose country={country} kind={kind} onPick={setNumber} />
      )}
      {papers && (
        <Documents
          country={country}
          type={kind.type}
          onClose={() => setPapers(false)}
          onDone={() => {
            setKind(null);
            onDone();
          }}
        />
      )}
    </Modal>
  );
}
