/**
 * Whitelabel — the page Orkosi hosts where the person's OWN customers connect a social account: its name, logo,
 * colours and words, the sites a link may send people back to, the links made so far, and the secret that signs what
 * comes back. The preview at the right shows what is typed at once; nothing changes for anybody until Save.
 *
 *   GET  /api/white-label/settings      PUT the whole form      POST /api/white-label/settings/reset
 *   (the logo: _logo.jsx; the links: _links.jsx; the secret: _secret.jsx)
 */
import { useMemo, useState } from 'react';
import { api } from '../../api.js';
import { Load, Page, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { bodyOf, draftOf, errorsOf, sameDraft } from './_draft.js';
import { Form } from './_form.jsx';
import { Links } from './_links.jsx';
import { Preview } from './_preview.jsx';
import { Secret } from './_secret.jsx';
import './whitelabel.css';

function Editor({ answer, onAnswer }) {
  const { catalogue, settings, networks } = answer;
  const saved = useMemo(() => draftOf(answer), [answer]);
  const [draft, setDraft] = useState(saved);
  const [said, setSaid] = useState('');
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [refused, setRefused] = useState({}); // (what the server said of a field at the last Save, until something changes)
  const own = errorsOf(draft, catalogue);
  const wrong = Object.keys(own).length > 0;
  const errors = { ...refused, ...own };
  const dirty = !sameDraft(draft, saved);
  const platform = catalogue.platform_name;

  const change = (part) => {
    setDraft((d) => ({ ...d, ...part }));
    setRefused({});
    setSaid('');
  };
  const take = (next, words) => {
    onAnswer(next);
    setDraft(draftOf(next));
    setRefused({});
    setSaid(words);
  };
  const save = async () => {
    const next = await run(() =>
      api.put('/white-label/settings', bodyOf(draft)).catch((err) => {
        setRefused(err.details?.fields || {});
        throw err;
      }),
    );
    if (next) take(next, 'Saved. Every new and open link shows this look now.');
  };
  const reset = async () => {
    const yes = await confirm({
      title: 'Reset the connect page',
      body: `The app title, logo, links, colours, icons and texts go back to the ${platform} look, for every link from now on. Your return sites and your signing secret stay as they are.`,
      yes: 'Reset',
      danger: true,
    });
    if (!yes) return;
    const next = await run(() => api.post('/white-label/settings/reset'));
    if (next) take(next, `Back to the ${platform} look and words.`);
  };
  const status = wrong
    ? 'Fix the marked fields to save.'
    : dirty
      ? 'You have changes that are not saved. The preview already shows them.'
      : said;
  return (
    <>
      <div className="wl-editor">
        <form
          className="wl-form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (dirty && !wrong && !busy) save();
          }}
        >
          <Form
            draft={draft}
            errors={errors}
            catalogue={catalogue}
            settings={settings}
            rules={answer.logo}
            confirm={confirm}
            onChange={change}
            onSettings={(part) => onAnswer({ ...answer, settings: { ...settings, ...part } })}
          />
          <div className="wl-save">
            <button type="submit" className="btn btn-primary" disabled={!dirty || wrong || busy}>
              Save
            </button>
            <button type="button" className="btn" disabled={!dirty || busy} onClick={() => change(saved)}>
              Discard changes
            </button>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={reset}>
              Reset to the {platform} look
            </button>
            <span role="status" className="muted">
              {status}
            </span>
          </div>
        </form>
        <Preview draft={draft} logo={settings.logo_url} networks={networks} catalogue={catalogue} />
      </div>
      <Links networks={networks} origins={settings.redirect_origins || []} limits={answer.links} />
      <Secret />
      {asking}
    </>
  );
}

export default function WhiteLabel() {
  const read = useLoad(() => api.get('/white-label/settings'), []);
  return (
    <Page>
      <Load state={read}>{(answer) => <Editor answer={answer} onAnswer={read.setData} />}</Load>
    </Page>
  );
}
