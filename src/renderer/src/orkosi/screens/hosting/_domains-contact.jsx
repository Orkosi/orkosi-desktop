/**
 * _domains-contact.jsx — whose name a domain is registered in: asked when one is bought and when one is moved here.
 */
import { Field } from '../../kit.jsx';
import { Pick } from './_parts.jsx';

const FIELDS = [
  ['first_name', 'First name', 'given-name'],
  ['last_name', 'Last name', 'family-name'],
  ['email', 'E-mail', 'email'],
  ['phone', 'Phone, with the country code', 'tel'],
  ['address_line_1', 'Address', 'address-line1'],
  ['city', 'City', 'address-level2'],
  ['zip_code', 'Postal code', 'postal-code'],
  ['country_code', 'Country code (PT, US)', 'country'],
];

const kept = (prefill) => Object.fromEntries(Object.entries(prefill || {}).filter(([, v]) => typeof v === 'string'));
export const startContact = (prefill) => ({
  type: 'PERSON',
  organization: '',
  ...Object.fromEntries(FIELDS.map(([k]) => [k, ''])),
  ...kept(prefill),
});
export const contactReady = (c) =>
  FIELDS.every(([k]) => String(c[k] || '').trim()) && (c.type !== 'COMPANY' || Boolean(c.organization?.trim()));

export function Contact({ value, onChange }) {
  const text = (key, label, auto) => (
    <Field key={key} label={label}>
      <input
        className="input"
        autoComplete={auto}
        value={value[key] || ''}
        maxLength={key === 'country_code' ? 2 : 255}
        onChange={(e) => onChange({ ...value, [key]: key === 'country_code' ? e.target.value.toUpperCase() : e.target.value })}
      />
    </Field>
  );
  return (
    <div className="ok-form-row">
      <Field label="The owner is">
        <Pick
          value={value.type}
          onChange={(type) => onChange({ ...value, type })}
          items={[
            ['PERSON', 'A person'],
            ['COMPANY', 'A company'],
          ]}
        />
      </Field>
      {value.type === 'COMPANY' && text('organization', 'Company name', 'organization')}
      {FIELDS.map(([key, label, auto]) => text(key, label, auto))}
    </div>
  );
}
