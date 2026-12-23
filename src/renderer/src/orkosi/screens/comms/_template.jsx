/**
 * _template.jsx: picking one of the message templates WhatsApp approved and filling its blanks ({{1}}, {{2}} …), for a
 * conversation, a broadcast or a test. Routes: GET /marketing/whatsapp/templates?channel_id&status=approved.
 */
import { api, listOf } from '../../api.js';
import { Field, Load, useLoad } from '../../kit.jsx';
import { Pick } from './_parts.jsx';

export const bodyText = (t) => t?.content?.body?.text || '';
/** The names of the blanks of a text, in the order they are written. */
export const blanksOf = (text) => [...new Set([...String(text || '').matchAll(/\{\{\s*([\w]+)\s*\}\}/g)].map((m) => m[1]))];
export const filled = (text, values) =>
  String(text || '').replace(/\{\{\s*([\w]+)\s*\}\}/g, (all, name) => values[blanksOf(text).indexOf(name)] || all);

export const useTemplates = (channelId, skip = false) =>
  useLoad(() => api.get('/marketing/whatsapp/templates', { channel_id: channelId, limit: 100 }), [channelId], { skip: skip || !channelId });

/** `value`: `{ name, language, variables }`, as the routes that send take it. */
export function TemplateFields({ state, value, onChange }) {
  return (
    <Load state={state}>
      {(body) => {
        const ready = listOf(body).filter((t) => t.status === 'approved');
        const now = ready.find((t) => t.name === value.name && t.language === value.language);
        if (!ready.length)
          return <p className="muted">No template is approved yet. Write one on the WhatsApp page and send it for approval.</p>;
        return (
          <>
            <Field label="Template">
              <Pick
                label="Template"
                value={now ? String(now.id) : ''}
                onChange={(id) => {
                  const t = ready.find((x) => String(x.id) === id);
                  onChange({ name: t?.name || '', language: t?.language || '', variables: blanksOf(bodyText(t)).map(() => '') });
                }}
                options={[
                  { id: '', label: 'Pick a template' },
                  ...ready.map((t) => ({ id: String(t.id), label: `${t.name} (${t.language})` })),
                ]}
              />
            </Field>
            {now &&
              blanksOf(bodyText(now)).map((name, n) => (
                <Field key={name} label={`What goes in {{${name}}}`}>
                  <input
                    className="input"
                    required
                    value={value.variables?.[n] || ''}
                    onChange={(e) => onChange({ ...value, variables: value.variables.map((v, i) => (i === n ? e.target.value : v)) })}
                  />
                </Field>
              ))}
            {now && <p className="cm-note cm-text">{filled(bodyText(now), value.variables || [])}</p>}
          </>
        );
      }}
    </Load>
  );
}
