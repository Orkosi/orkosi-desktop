/**
 * _wa-template-form.jsx: writing a WhatsApp template (header, words with numbered values, footer, buttons, or the code
 * message Meta writes itself) and how it will look. The lengths come from GET /marketing/whatsapp/templates/rules; a
 * sample picture or video goes up through POST /marketing/social/media.
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Icon, useAct } from '../../kit.jsx';
import { Bin, Btn, FileButton, FormModal, Pick } from './_parts.jsx';

export const CATEGORIES = [
  { id: 'marketing', label: 'Marketing', hint: 'Offers, news and anything that invites people to buy or come back.' },
  { id: 'utility', label: 'Utility', hint: 'About an order, a booking or an account the person already has with you.' },
  { id: 'authentication', label: 'Authentication', hint: 'A one-time code. Meta writes the text itself.' },
];
export const LANGUAGES =
  'en:English,en_US:English (US),en_GB:English (UK),pt_PT:Portuguese (Portugal),pt_BR:Portuguese (Brazil),es:Spanish,es_ES:Spanish (Spain),es_MX:Spanish (Mexico),es_AR:Spanish (Argentina),fr:French,de:German,it:Italian,nl:Dutch,af:Afrikaans,sq:Albanian,ar:Arabic,az:Azerbaijani,bn:Bengali,bg:Bulgarian,ca:Catalan,zh_CN:Chinese (China),zh_HK:Chinese (Hong Kong),zh_TW:Chinese (Taiwan),hr:Croatian,cs:Czech,da:Danish,et:Estonian,fil:Filipino,fi:Finnish,ka:Georgian,el:Greek,gu:Gujarati,ha:Hausa,he:Hebrew,hi:Hindi,hu:Hungarian,id:Indonesian,ga:Irish,ja:Japanese,kn:Kannada,kk:Kazakh,rw_RW:Kinyarwanda,ko:Korean,ky_KG:Kyrgyz,lo:Lao,lv:Latvian,lt:Lithuanian,mk:Macedonian,ms:Malay,ml:Malayalam,mr:Marathi,nb:Norwegian,fa:Persian,pl:Polish,pa:Punjabi,ro:Romanian,ru:Russian,sr:Serbian,sk:Slovak,sl:Slovenian,sw:Swahili,sv:Swedish,ta:Tamil,te:Telugu,th:Thai,tr:Turkish,uk:Ukrainian,ur:Urdu,uz:Uzbek,vi:Vietnamese,zu:Zulu'
    .split(',')
    .map((s) => ({ id: s.split(':')[0], label: s.split(':')[1] }));
export const languageName = (id) => LANGUAGES.find((l) => l.id === id)?.label || id;

const BUTTONS = [
  { id: 'quick_reply', label: 'Quick reply' },
  { id: 'url', label: 'Visit a website' },
  { id: 'phone_number', label: 'Call a number' },
  { id: 'copy_code', label: 'Copy a code' },
];
const numbersIn = (text) => [...new Set([...String(text || '').matchAll(/\{\{\s*(\d{1,3})\s*\}\}/g)].map((m) => Number(m[1])))];
/** The values numbered 1, 2, 3 in reading order, as Meta wants them, each example kept with its value. */
function renumber(text, samples) {
  const order = numbersIn(text);
  return {
    text: String(text || '').replace(/\{\{\s*(\d{1,3})\s*\}\}/g, (_m, n) => `{{${order.indexOf(Number(n)) + 1}}}`),
    samples: order.map((n) => samples[n - 1] || ''),
  };
}
const fill = (text, samples = []) => String(text || '').replace(/\{\{(\d+)\}\}/g, (all, n) => samples[n - 1] || all);

/** The message as the person gets it, with the examples in place of the values. */
export function TemplateLook({ content, category }) {
  const c = content || {};
  if (category === 'authentication')
    return (
      <div className="cm-msg is-in">
        <div className="cm-msg-body">
          Your code is 123456. {c.auth?.add_security_recommendation !== false && 'Do not share it with anyone.'}
        </div>
      </div>
    );
  const h = c.header || {};
  return (
    <div className="cm-msg is-in">
      <div className="cm-msg-body">
        {h.format === 'text' && <strong>{fill(h.text, [h.sample])}</strong>}
        {['image', 'video', 'document'].includes(h.format) && (
          <p className="muted">
            <Icon name="paperclip" size={12} /> {{ image: 'A picture', video: 'A video', document: 'A document' }[h.format]}
            {h.media_name ? `: ${h.media_name}` : ''}
          </p>
        )}
        <p className="cm-text">{fill(c.body?.text, c.body?.samples || []) || 'The message shows here.'}</p>
        {c.footer?.text && <p className="muted">{c.footer.text}</p>}
      </div>
      {c.buttons?.length > 0 && (
        <div className="cm-actions">
          {c.buttons.map((b, n) => (
            <span key={n} className="chip">
              {b.text || BUTTONS.find((x) => x.id === b.type)?.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function Header({ header, rules, set }) {
  const { product } = useOrkosi();
  const { run, busy } = useAct();
  const file = rules.sample_files?.[header.format];
  return (
    <>
      <Field label="Header">
        <Pick
          label="Header"
          value={header.format || 'none'}
          onChange={(format) => set({ format })}
          options={[
            { id: 'none', label: 'None' },
            { id: 'text', label: 'Text' },
            { id: 'image', label: 'Picture' },
            { id: 'video', label: 'Video' },
            { id: 'document', label: 'Document' },
          ]}
        />
      </Field>
      {header.format === 'text' && (
        <Field label="Header text">
          <input
            className="input"
            maxLength={rules.limits?.headerText || 60}
            value={header.text || ''}
            onChange={(e) => set({ ...header, text: e.target.value })}
          />
        </Field>
      )}
      {header.format === 'text' && numbersIn(header.text).length > 0 && (
        <Field label="Example of its value">
          <input className="input" value={header.sample || ''} onChange={(e) => set({ ...header, sample: e.target.value })} />
        </Field>
      )}
      {file && (
        <Field label="Address of an example" hint="Meta looks at it before it approves the template.">
          <input
            className="input"
            type="url"
            value={header.media_url || ''}
            onChange={(e) => set({ ...header, media_url: e.target.value })}
          />
        </Field>
      )}
      {file && header.format !== 'document' && (
        <FileButton
          label="Upload an example"
          accept={file.types.join(',')}
          disabled={busy}
          onFiles={async ([f]) => {
            const got = await run(() =>
              api.upload('/marketing/social/media', [{ field: 'file', file: f }], { product_slug: product.slug }),
            );
            if (got) set({ ...header, media_url: (itemOf(got) || got).url, media_name: f.name });
          }}
        />
      )}
    </>
  );
}

function Buttons({ list, limits, set }) {
  const change = (n, more) => set(list.map((b, i) => (i === n ? { ...b, ...more } : b)));
  return (
    <fieldset className="ok-field" aria-label="Buttons">
      <span className="ok-field-label">Buttons</span>
      {list.map((b, n) => (
        <div key={n} className="cm-line">
          <Pick label={`Kind of button ${n + 1}`} value={b.type} onChange={(type) => change(n, { type })} options={BUTTONS} />
          {b.type !== 'copy_code' && (
            <input
              className="input"
              aria-label={`Words of button ${n + 1}`}
              placeholder="Words on it"
              maxLength={limits.buttonText || 25}
              value={b.text || ''}
              onChange={(e) => change(n, { text: e.target.value })}
            />
          )}
          {b.type === 'url' && (
            <input
              className="input"
              aria-label={`Address of button ${n + 1}`}
              placeholder="https://"
              value={b.url || ''}
              onChange={(e) => change(n, { url: e.target.value })}
            />
          )}
          {b.type === 'phone_number' && (
            <input
              className="input"
              aria-label={`Number of button ${n + 1}`}
              placeholder="+351 210 000 000"
              value={b.phone_number || ''}
              onChange={(e) => change(n, { phone_number: e.target.value })}
            />
          )}
          {(b.type === 'copy_code' || (b.type === 'url' && numbersIn(b.url).length > 0)) && (
            <input
              className="input"
              aria-label={`Example of button ${n + 1}`}
              placeholder="An example"
              value={b.sample || ''}
              onChange={(e) => change(n, { sample: e.target.value })}
            />
          )}
          <Bin label={`Remove button ${n + 1}`} onClick={() => set(list.filter((_b, i) => i !== n))} />
        </div>
      ))}
      {list.length < (limits.buttons || 10) && (
        <span>
          <Btn icon="plus" onClick={() => set([...list, { type: 'quick_reply', text: '' }])}>
            Add a button
          </Btn>
        </span>
      )}
    </fieldset>
  );
}

const clean = (b) => ({
  type: b.type,
  ...(b.type !== 'copy_code' ? { text: b.text || '' } : {}),
  ...(b.type === 'url' ? { url: b.url || '' } : {}),
  ...(b.type === 'phone_number' ? { phone_number: b.phone_number || '' } : {}),
  ...(b.sample ? { sample: b.sample } : {}),
});

export function TemplateForm({ item, rules, onClose, onSave }) {
  const c = item.content || {};
  const [header, setHeader] = useState(c.header || { format: 'none' });
  const [samples, setSamples] = useState(c.body?.samples || []);
  const [buttons, setButtons] = useState(c.buttons || []);
  const limits = rules.limits || {};
  return (
    <FormModal
      title={item.id ? 'Change the template' : 'New template'}
      hint="It is kept as a draft until you send it to Meta."
      yes="Save draft"
      wide
      start={{
        name: item.name,
        language: item.language || 'en',
        category: item.category || 'marketing',
        text: c.body?.text || '',
        footer: c.footer?.text || '',
        warn: c.auth?.add_security_recommendation !== false,
        minutes: c.auth?.code_expiration_minutes ?? '',
      }}
      fields={(v) => [
        { key: 'name', label: 'Name', required: true, max: 512, hint: 'Small letters, numbers and underscores.' },
        { key: 'language', label: 'Language', type: 'select', options: LANGUAGES },
        {
          key: 'category',
          label: 'What it is for',
          type: 'select',
          options: CATEGORIES,
          hint: CATEGORIES.find((x) => x.id === v.category)?.hint,
        },
        ...(v.category === 'authentication'
          ? [
              { key: 'warn', label: 'Say not to share the code', type: 'toggle' },
              { key: 'minutes', label: 'The code works for (minutes)', type: 'number', min: 1, max: 90 },
            ]
          : [
              {
                key: 'text',
                label: 'Message',
                type: 'area',
                rows: 5,
                required: true,
                max: limits.body || 1024,
                hint: 'Write {{1}}, {{2}} where something changes from person to person.',
              },
              { key: 'footer', label: 'Small print at the end', max: limits.footer || 60, empty: '' },
            ]),
      ]}
      onClose={onClose}
      onSave={(v) => {
        const body = renumber(v.text, samples);
        return onSave({
          name: v.name.toLowerCase().replace(/[\s-]+/g, '_'),
          language: v.language,
          category: v.category,
          content:
            v.category === 'authentication'
              ? { auth: { add_security_recommendation: v.warn, code_expiration_minutes: v.minutes, otp_type: 'copy_code' } }
              : { header, body, footer: { text: v.footer }, buttons: buttons.map(clean) },
        });
      }}
    >
      {(v) =>
        v.category === 'authentication' ? (
          <TemplateLook category="authentication" content={{ auth: { add_security_recommendation: v.warn } }} />
        ) : (
          <>
            {numbersIn(v.text).map((n) => (
              <Field key={n} label={`Example of {{${n}}}`}>
                <input
                  className="input"
                  required
                  value={samples[n - 1] || ''}
                  onChange={(e) => setSamples(Object.assign([...samples], { [n - 1]: e.target.value }))}
                />
              </Field>
            ))}
            <Header header={header} rules={rules} set={setHeader} />
            <Buttons list={buttons} limits={limits} set={setButtons} />
            <TemplateLook content={{ header, body: { text: v.text, samples }, footer: { text: v.footer }, buttons }} />
          </>
        )
      }
    </FormModal>
  );
}
