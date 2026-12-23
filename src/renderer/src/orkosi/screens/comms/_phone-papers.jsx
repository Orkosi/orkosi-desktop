/**
 * _phone-papers.jsx: what the carriers ask for on paper: the proofs of a country, moving a number here from another
 * carrier, and the form of a free to call number that wants to text.
 * Routes (`/marketing/telephony`): GET /documents/requirements, GET/POST /documents, POST /documents/upload and
 * /documents/:id/check, GET/POST /ports, POST /ports/check and /ports/:id/check, DELETE /ports/:id,
 * POST /numbers/:id/registration/toll-free.
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Load, Modal, Panel, Rows, fmt, useAct, useLoad } from '../../kit.jsx';
import { Btn, FileButton, FormModal, pressKey, useDo } from './_parts.jsx';
import { countryName, nested } from './_walk.jsx';

const PHONE = '/marketing/telephony';
const STATUS = {
  in_review: ['Being read', 'info'],
  submitted: ['Being read', 'info'],
  approved: ['Approved', 'ok'],
  action_needed: ['Needs you', 'bad'],
  rejected: ['Refused', 'bad'],
  cancelled: ['Withdrawn', 'muted'],
};
const Mark = ({ s }) => <Badge tone={STATUS[s]?.[1]}>{STATUS[s]?.[0] || fmt.words(s)}</Badge>;
const KIND = { local: 'local', mobile: 'mobile', toll_free: 'free to call', national: 'national' };

/** One proof to attach: it goes to the carrier, and the carrier's receipt is what the form keeps. */
function Proof({ label, hint, country, type, value, onChange }) {
  const { run, busy } = useAct();
  return (
    <div className="ok-field">
      <span className="ok-field-label">{label}</span>
      {hint && <span className="muted">{hint}</span>}
      <span className="cm-actions">
        <FileButton
          label={value ? 'Choose another file' : 'Choose a file'}
          accept="application/pdf,image/jpeg,image/png"
          disabled={busy}
          onFiles={async ([file]) => {
            const got = await run(() => api.upload(`${PHONE}/documents/upload`, [{ field: 'file', file }], { country, type }));
            if (got) onChange({ ref: itemOf(got).document_ref, name: itemOf(got).filename || file.name });
          }}
        />
        {value && <span className="muted">{value.name}</span>}
      </span>
    </div>
  );
}

const addressFields = (at, person) => [
  person && { key: `${at}first_name`, label: 'First name', required: true, max: 100 },
  person && { key: `${at}last_name`, label: 'Last name', required: true, max: 100 },
  person && { key: `${at}business_name`, label: 'Business name', required: true, max: 200 },
  { key: `${at}street`, label: 'Street and number', required: true, max: 200 },
  { key: `${at}extended`, label: 'Floor or unit', max: 200 },
  { key: `${at}city`, label: 'City', required: true, max: 100 },
  { key: `${at}region`, label: 'State or region', max: 100 },
  { key: `${at}postal_code`, label: 'Postal code', max: 20 },
];

export function Documents({ country, type, onClose, onDone }) {
  const [files, setFiles] = useState({});
  const asked = useLoad(() => api.get(`${PHONE}/documents/requirements`, { country, type }), [country, type]);
  const list = itemOf(asked.data)?.requirements;
  if (!list)
    return (
      <Modal title="Papers" onClose={onClose}>
        <Load state={asked}>{() => null}</Load>
      </Modal>
    );
  const texts = list.filter((r) => r.kind === 'textual');
  const proofs = list.filter((r) => r.kind === 'document');
  const addresses = list.filter((r) => r.kind === 'address');
  return (
    <FormModal
      title={`Papers for a ${KIND[type] || type} number in ${countryName(country)}`}
      hint="The carrier reads them, usually in a few days. The files go to the carrier and are not kept here."
      yes="Send the papers"
      wide
      fields={[
        ...texts.map((r) => ({ key: `t.${r.id}`, label: r.name, hint: r.description, type: 'area', rows: 2, max: 500, required: true })),
        ...(addresses.length ? addressFields('address.', true) : []),
      ]}
      onClose={onClose}
      onSave={async (v) => {
        const missing = proofs.find((r) => !files[r.id]);
        if (missing) throw new Error(`Attach the file for "${missing.name}".`);
        const { t = {}, address } = nested(v);
        await api.post(`${PHONE}/documents`, {
          country,
          type,
          answers: [
            ...texts.map((r) => ({ requirement_id: r.id, text: t[r.id] })),
            ...proofs.map((r) => ({ requirement_id: r.id, document_ref: files[r.id].ref })),
            ...addresses.map((r) => ({ requirement_id: r.id, address: { ...address, country } })),
          ],
        });
        onDone();
      }}
    >
      {proofs.map((r) => (
        <Proof
          key={r.id}
          label={r.name}
          hint={r.description}
          country={country}
          type={type}
          value={files[r.id]}
          onChange={(got) => setFiles((old) => ({ ...old, [r.id]: got }))}
        />
      ))}
    </FormModal>
  );
}

function Move({ onClose, onDone }) {
  const { product } = useOrkosi();
  const [found, setFound] = useState(null);
  const [files, setFiles] = useState({});
  const [key] = useState(pressKey);
  if (!found)
    return (
      <FormModal
        title="Move a number here"
        hint="It keeps working at your carrier until the day it moves."
        yes="Look it up"
        fields={[{ key: 'phone_number', label: 'Your number', required: true, placeholder: '+351 210 000 000' }]}
        onClose={onClose}
        onSave={async (v) => {
          const got = itemOf(await api.post(`${PHONE}/ports/check`, v));
          if (!got.portable) throw new Error(got.reason || 'This number cannot be moved here.');
          setFound(got);
          return false;
        }}
      />
    );
  const type = found.number_type || 'local';
  return (
    <FormModal
      key="ask"
      title={`Move ${found.phone_number}`}
      hint={found.monthly_cents ? `Once it is here it costs ${fmt.money(found.monthly_cents)} a month.` : undefined}
      yes="Ask for the move"
      wide
      fields={[
        { key: 'holder.entity_name', label: 'Name the number is registered to', required: true, max: 200 },
        { key: 'holder.auth_person_name', label: 'Person allowed to move it', required: true, max: 200 },
        { key: 'holder.account_number', label: 'Account number at your carrier', max: 60 },
        { key: 'holder.pin', label: 'PIN of the account', max: 30 },
        { key: 'holder.tax_identifier', label: 'Tax number', max: 40 },
        ...addressFields('address.', false),
        { key: 'activate_at', label: 'Move it on', type: 'datetime', hint: 'Empty: as soon as the carriers agree.' },
      ]}
      onClose={onClose}
      onSave={async (v) => {
        if (!files.loa || !files.invoice) throw new Error('Attach the signed letter and a recent bill.');
        const body = nested(v);
        await api.post(`${PHONE}/ports`, {
          ...body,
          address: { ...body.address, country: found.country },
          phone_number: found.phone_number,
          type,
          product_slug: product.slug,
          loa_ref: files.loa.ref,
          invoice_ref: files.invoice.ref,
          idempotency_key: key,
        });
        onDone();
      }}
    >
      {[
        ['loa', 'Signed letter of authorisation'],
        ['invoice', 'A recent bill of this number'],
      ].map(([id, label]) => (
        <Proof
          key={id}
          label={label}
          country={found.country}
          type={type}
          value={files[id]}
          onChange={(got) => setFiles((old) => ({ ...old, [id]: got }))}
        />
      ))}
    </FormModal>
  );
}

export function Papers() {
  const docs = useLoad(() => api.get(`${PHONE}/documents`, { limit: 100 }), []);
  const ports = useLoad(() => api.get(`${PHONE}/ports`, { limit: 100 }), []);
  const [move, setMove] = useState(false);
  const [fix, setFix] = useState(null);
  const again = () => {
    docs.reload(true);
    ports.reload(true);
  };
  const { act, asking, busy } = useDo(again);
  const items = [
    ...listOf(ports.data).map((p) => ({
      id: `p${p.id}`,
      title: `Moving ${p.phone_number}`,
      sub:
        p.problem ||
        (['approved', 'cancelled'].includes(p.status)
          ? null
          : p.activation_at
            ? `It moves here on ${fmt.date(p.activation_at)} and works where it is until then.`
            : 'The carriers are agreeing on a date. It works where it is until then.'),
      right: (
        <span className="cm-actions">
          <Mark s={p.status} />
          {!['approved', 'cancelled'].includes(p.status) && (
            <Btn disabled={busy} onClick={() => act(() => api.post(`${PHONE}/ports/${p.id}/check`, {}), 'Asked the carrier again.')}>
              Ask again
            </Btn>
          )}
          {p.can_cancel && (
            <Btn
              disabled={busy}
              onClick={() =>
                act(() => api.del(`${PHONE}/ports/${p.id}`), 'The move was withdrawn.', {
                  title: `Stop moving ${p.phone_number}?`,
                  body: 'It stays at your carrier and what you paid for the move comes back as credits.',
                  yes: 'Stop the move',
                  danger: true,
                })
              }
            >
              Withdraw
            </Btn>
          )}
        </span>
      ),
    })),
    ...listOf(docs.data).map((d) => ({
      id: `d${d.id}`,
      title: `Papers for a ${KIND[d.number_type] || d.number_type} number in ${countryName(d.country)}`,
      sub: d.problem || d.rejection_reason,
      right: (
        <span className="cm-actions">
          <Mark s={d.status} />
          {d.status !== 'approved' && (
            <Btn disabled={busy} onClick={() => act(() => api.post(`${PHONE}/documents/${d.id}/check`, {}), 'Asked the carrier again.')}>
              Ask again
            </Btn>
          )}
          {['action_needed', 'rejected'].includes(d.status) && (
            <Btn primary onClick={() => setFix(d)}>
              Correct them
            </Btn>
          )}
        </span>
      ),
    })),
  ];
  return (
    <Panel
      flush
      title="Papers and moves"
      hint="What the carriers ask for, and numbers on their way here."
      actions={<Btn onClick={() => setMove(true)}>Move a number here</Btn>}
    >
      {asking}
      <Load state={docs}>{() => <Load state={ports}>{() => <Rows items={items} empty="Nothing is waiting." />}</Load>}</Load>
      {move && <Move onClose={() => setMove(false)} onDone={again} />}
      {fix && <Documents country={fix.country} type={fix.number_type} onClose={() => setFix(null)} onDone={again} />}
    </Panel>
  );
}

const pairs = (text) => text.split(',').map((s) => ({ id: s.split(':')[0], label: s.split(':')[1] || s }));

export function TollFree({ n, onClose, onDone }) {
  const last = n.registration?.answers || {};
  return (
    <FormModal
      title={`Register ${n.phone_number} for texts`}
      hint="The carriers read this before a free to call number may text. It usually takes a few days."
      yes="Send it"
      wide
      start={{ ...last, country: last.country || n.country, opt_in_image_urls: (last.opt_in_image_urls || []).join('\n') }}
      fields={(v) => [
        { key: 'business_name', label: 'Legal name of the business', required: true, max: 200 },
        {
          key: 'business_type',
          label: 'Kind of business',
          type: 'select',
          options: pairs(
            'PRIVATE_PROFIT:Private company,PUBLIC_PROFIT:Public company,SOLE_PROPRIETOR:Sole proprietor,NON_PROFIT:Non-profit,GOVERNMENT:Government',
          ),
        },
        v.business_type !== 'SOLE_PROPRIETOR' && { key: 'registration_number', label: 'Registration number', required: true, max: 60 },
        v.business_type !== 'SOLE_PROPRIETOR' && {
          key: 'registration_authority',
          label: 'Who issued it',
          type: 'select',
          options: pairs('EIN,VAT,CRN,CBN,ABN,ACN,NIF,CIF,SIREN,SIRET,CNPJ,OTHER:Another one'),
        },
        { key: 'business_website', label: 'Website', type: 'url', required: true },
        { key: 'street', label: 'Street and number', required: true },
        { key: 'city', label: 'City', required: true },
        { key: 'region', label: 'State or region', required: true },
        { key: 'postal_code', label: 'Postal code', required: true },
        { key: 'country', label: 'Country (two letters)', required: true, max: 2 },
        { key: 'contact_first_name', label: 'Contact, first name', required: true },
        { key: 'contact_last_name', label: 'Contact, last name', required: true },
        { key: 'contact_email', label: 'Contact, e-mail', type: 'email', required: true },
        { key: 'contact_phone', label: 'Contact, phone', required: true },
        { key: 'notification_email', label: 'E-mail for the answer', type: 'email', required: true },
        {
          key: 'use_case_categories',
          label: 'What you text about',
          type: 'checks',
          options: pairs(
            'ACCOUNT_NOTIFICATIONS:Account notifications,CUSTOMER_CARE:Customer care,DELIVERY_NOTIFICATIONS:Delivery notifications,MARKETING:Marketing,TWO_FACTOR_AUTHENTICATION:Sign-in codes,EVENTS:Events,SECURITY_ALERT:Security alerts',
          ),
        },
        { key: 'use_case_summary', label: 'Say it in a sentence or two', type: 'area', rows: 2, required: true, max: 500 },
        { key: 'message_sample', label: 'An example of a text', type: 'area', rows: 2, required: true, max: 1000 },
        {
          key: 'opt_in_type',
          label: 'How people agree',
          type: 'select',
          options: pairs(
            'WEB_FORM:A form on your website,VERBAL:They say so in person or by phone,PAPER_FORM:A paper form,VIA_TEXT:They text you a keyword,MOBILE_QR_CODE:They scan a code',
          ),
        },
        {
          key: 'opt_in_image_urls',
          label: 'Links to a picture of that place',
          type: 'area',
          rows: 2,
          required: true,
          hint: 'One a line, starting with https://',
        },
        {
          key: 'message_volume',
          label: 'Texts a month, at most',
          type: 'select',
          options: [
            '10',
            '100',
            '1,000',
            '10,000',
            '100,000',
            '250,000',
            '500,000',
            '750,000',
            '1,000,000',
            '5,000,000',
            '10,000,000+',
          ].map((id) => ({ id, label: id })),
        },
        { key: 'privacy_policy_url', label: 'Privacy policy', type: 'url' },
        { key: 'terms_url', label: 'Terms', type: 'url' },
      ]}
      onClose={onClose}
      onSave={async (v) => {
        await api.post(`${PHONE}/numbers/${n.id}/registration/toll-free`, {
          ...v,
          country: v.country.toUpperCase(),
          opt_in_image_urls: v.opt_in_image_urls.split(/\s+/).filter(Boolean),
        });
        onDone();
      }}
    />
  );
}
