/**
 * _install-parts.jsx — what each part of the tag does on the person's own website: its switch, the element that
 * places it, and its words. `onSave` and `onSaveChat` write (install.jsx) and answer whether it was saved.
 */
import { useState } from 'react';
import { useOrkosi } from '../../context.js';
import { Badge, Field, Icon, Panel, Toggle } from '../../kit.jsx';
import { Choice, Snippet } from './_app.jsx';
import { CONSENT_OPTIONS } from './_install-words.js';

/** A page of this app named inside a sentence. */
function To({ page, children }) {
  const { go } = useOrkosi();
  return (
    <button type="button" className="ok-out" onClick={() => go(page)}>
      {children}
    </button>
  );
}

function Part({ icon, title, on, onLabel = 'On', text, onSwitch, busy, children }) {
  return (
    <section className="ok-stack in-line" aria-label={title}>
      <div className="in-split">
        <div>
          <div className="row">
            <Icon name={icon} size={15} /> <strong>{title}</strong>
            {on !== undefined && !onSwitch && <Badge tone={on ? 'ok' : 'muted'}>{on ? onLabel : 'Off'}</Badge>}
          </div>
          <span className="muted">{text}</span>
        </div>
        {onSwitch && (
          <Toggle
            checked={on}
            disabled={busy}
            onChange={onSwitch}
            label={
              <>
                <span className="in-hidden">{title}</span> {on ? 'On' : 'Off'}
              </>
            }
          />
        )}
      </div>
      {children}
    </section>
  );
}

/** Words typed for a part: `fields` `[{ key, label, max, options?, rows?, hint?, type? }]`, kept until they are saved. */
function Words({ saved, fields, yes, busy, onSave, children }) {
  const [form, setForm] = useState(saved);
  const dirty = fields(form).some((f) => (form[f.key] || '') !== (saved[f.key] || ''));
  const send = (event) => {
    event.preventDefault();
    onSave(form);
  };
  return (
    <form className="ok-form" onSubmit={send}>
      {children?.(form, setForm)}
      <div className="in-fields">
        {fields(form).map((f) => {
          const box = {
            className: `input ${f.rows ? 'in-area' : ''}`,
            name: f.key,
            value: form[f.key] || '',
            onChange: (e) => setForm({ ...form, [f.key]: e.target.value }),
          };
          return (
            <Field key={f.key} label={f.label} hint={f.hint}>
              {f.options ? (
                <select {...box}>
                  {f.options.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              ) : f.rows ? (
                <textarea {...box} rows={f.rows} maxLength={f.max} />
              ) : (
                <input {...box} type={f.type || 'text'} maxLength={f.max} placeholder={f.placeholder} />
              )}
            </Field>
          );
        })}
      </div>
      <div className="row">
        <button type="submit" className="btn btn-sm" disabled={busy || !(dirty || (form.mode || '') !== (saved.mode || ''))}>
          {yes}
        </button>
      </div>
    </form>
  );
}

const CORNERS = [
  ['bottom-right', 'Bottom right'],
  ['bottom-left', 'Bottom left'],
];

function FormPart({ name, icon, title, noun, after, saved, element, busy, onSave, text }) {
  return (
    <Part
      icon={icon}
      title={title}
      on={saved.enabled}
      busy={busy}
      text={text}
      onSwitch={(enabled) => onSave({ [name]: { ...saved, enabled } })}
    >
      {saved.enabled && (
        <>
          <Snippet title={`The element that places the ${noun}`} text={element} label="Copy the element" />
          <Words
            saved={saved}
            busy={busy}
            yes="Save the form's words"
            onSave={(words) => onSave({ [name]: { ...words, enabled: saved.enabled } })}
            fields={() => [
              { key: 'title', label: 'Heading', max: 80 },
              { key: 'text', label: 'Line under it', max: 200 },
              { key: 'button', label: 'Button', max: 40 },
              { key: 'success', label: after, max: 200 },
            ]}
          />
        </>
      )}
    </Part>
  );
}

const NOTICE = [
  { key: 'title', label: 'Title', max: 60 },
  { key: 'message', label: 'Message', max: 300, rows: 2 },
  {
    key: 'policy_url',
    label: 'Link to your privacy or cookie policy',
    max: 2048,
    type: 'url',
    placeholder: 'https://yourwebsite.com/privacy',
  },
  { key: 'accept', label: 'Accept button', max: 40 },
  { key: 'decline', label: 'Decline button', max: 40 },
  {
    key: 'position',
    label: 'Where it sits',
    options: [
      ['bottom-left', 'Bottom left'],
      ['bottom-right', 'Bottom right'],
      ['bottom', 'Bottom, centred'],
    ],
  },
  {
    key: 'size',
    label: 'Size',
    options: [
      ['standard', 'Standard card'],
      ['compact', 'Compact notice'],
    ],
  },
];
const COMPACT = {
  key: 'compact_message',
  label: 'Short message of the compact notice',
  max: 80,
  hint: 'One short sentence, shown with the policy link and the two buttons side by side. The title and the message above are not shown in the compact notice.',
};

function Consent({ consent, busy, onSave }) {
  return (
    <Part
      icon="cookie"
      title="Cookie notice"
      on={consent.mode !== 'off'}
      onLabel={consent.mode === 'notice' ? 'Notice shown' : 'Follows your banner'}
      text="Whether your visitors are asked before analytics remembers them. Choose what matches your site."
    >
      <Words
        saved={consent}
        busy={busy}
        yes="Save the cookie notice"
        onSave={(form) => onSave({ consent: { ...form, policy_url: (form.policy_url || '').trim() || null } })}
        fields={(form) => (form.mode !== 'notice' ? [] : form.size === 'compact' ? [...NOTICE, COMPACT] : NOTICE)}
      >
        {(form, setForm) => (
          <Choice
            label="On your website"
            items={CONSENT_OPTIONS.map((o) => ({ id: o.value, label: o.label, hint: o.hint }))}
            value={form.mode}
            onChange={(mode) => setForm({ ...form, mode })}
          />
        )}
      </Words>
    </Part>
  );
}

const published = (n) =>
  n === 0
    ? 'No article is published yet: the page stays empty until you publish one.'
    : n === 1
      ? 'One article is published.'
      : `${n} articles are published.`;

export function Parts({ embed, busy, onSave, onSaveChat }) {
  const { parts, settings } = embed;
  const chat = parts.chat;
  return (
    <Panel title="What the tag does" hint="Each part is read and managed on the same page of this app as for a website hosted here.">
      <Part
        icon="chart-column"
        title="Analytics"
        on={parts.analytics.enabled}
        text={
          <>
            Visits, sources, pages and the events you send are counted from every page with the tag. Read them under{' '}
            <To page="analytics-visitors">Analytics</To>.
          </>
        }
      />
      <Part
        icon="message-square"
        title="Chat and help"
        on={chat.enabled}
        busy={busy}
        onSwitch={chat.settings ? (enabled) => onSaveChat({ enabled }) : undefined}
        text={
          <>
            The chat button, with your help articles inside it. Conversations arrive in <To page="user-chats">Chats</To>
            {embed.hosted && (
              <>
                ; the same switch is on <To page="widgets">Widgets</To>
              </>
            )}
            .
          </>
        }
      >
        {chat.enabled && chat.settings && (
          <Words
            saved={chat.settings}
            busy={busy}
            yes="Save the chat button"
            onSave={({ greeting, position }) => greeting.trim() && onSaveChat({ settings: { greeting: greeting.trim(), position } })}
            fields={() => [
              { key: 'greeting', label: 'Greeting', max: 200 },
              { key: 'position', label: 'Corner of the page', options: CORNERS },
            ]}
          />
        )}
      </Part>
      {parts.help && (
        <Part
          icon="life-buoy"
          title="Help center"
          text={
            <>
              The articles of your knowledge base, as a page of your website: search, topics, and a way to reach you when an article does
              not answer. {published(Number(parts.help.articles) || 0)}
            </>
          }
        >
          <Snippet title="The element that places the help center" text={parts.help.element} label="Copy the element" />
          <span className="muted">
            The page can have an address of its own, for example support.yourdomain.com. That address counts as a separate website: add it
            to the websites on this page, or the help center stays empty there.
          </span>
        </Part>
      )}
      <Part
        icon="newspaper"
        title="Blog"
        text={
          <>
            The articles you write under <To page="blog">Blog</To>, shown on a page of your website.{' '}
            {parts.blog.page_url
              ? `Article links point to ${parts.blog.page_url.replace(/^https?:\/\//, '')}.`
              : 'Name that page in the blog settings, so the links to your articles point to it.'}
          </>
        }
      >
        <Snippet title="The element that places the blog" text={parts.blog.element} label="Copy the element" />
        <span className="muted">
          A blog placed this way is for your readers; search engines do not read it reliably. When ranking matters, also send each article
          to your site&apos;s own blog (WordPress, Shopify, Webflow and others).
        </span>
      </Part>
      <FormPart
        name="signup"
        icon="mail"
        title="Sign-up form"
        noun="sign-up form"
        after="After signing up"
        saved={settings.signup}
        element={parts.signup.element}
        busy={busy}
        onSave={onSave}
        text="An e-mail field wherever you place it. Everyone who signs up is added to your contacts; nobody is mailed before they confirm."
      />
      {parts.contact &&
        settings.contact &&
        (parts.contact.available ? (
          <FormPart
            name="contact"
            icon="message-square-text"
            title="Contact form"
            noun="contact form"
            after="After sending"
            saved={settings.contact}
            element={parts.contact.element}
            busy={busy}
            onSave={onSave}
            text={
              <>
                Name, e-mail and a message, wherever you place it. Every message lands under <To page="leads">Leads</To> and you get a
                notification.
              </>
            }
          />
        ) : (
          <Part
            icon="message-square-text"
            title="Contact form"
            text={
              <>
                Your site hosted here has its own contact page. Its messages are under <To page="leads">Leads</To>.
              </>
            }
          />
        ))}
      <Consent consent={settings.consent} busy={busy} onSave={onSave} />
    </Panel>
  );
}
