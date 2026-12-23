/**
 * _logo.jsx — the customer's logo: a file from this computer, or the address of one on the web (the server fetches
 * it once and keeps its own copy). It is saved as soon as it is accepted, unlike the rest of the form.
 *
 *   POST   /api/white-label/logo       a form with `file`, or { url }        DELETE takes it away
 */
import { useRef, useState } from 'react';
import { api } from '../../api.js';
import { Icon, Picture, fmt, useAct } from '../../kit.jsx';

/** `confirm` is the page's own question: a dialog drawn in here would be a form inside the form it stands in. */
export function Logo({ settings, rules = {}, platform, confirm, onSettings }) {
  const file = useRef(null);
  const [address, setAddress] = useState('');
  const { run, busy } = useAct();
  const has = Boolean(settings.logo_url);
  const done = (out) => out?.settings && onSettings(out.settings);
  const choose = async (event) => {
    const chosen = event.target.files?.[0];
    event.target.value = ''; // (the same file can be chosen again after a refusal)
    if (chosen) done(await run(() => api.upload('/white-label/logo', [{ field: 'file', file: chosen }]), 'Logo saved.'));
  };
  const fetchIt = async () => {
    const out = await run(() => api.post('/white-label/logo', { url: address.trim() }), 'Logo saved.');
    if (!out) return;
    done(out);
    setAddress('');
  };
  const remove = async () => {
    const yes = await confirm({
      title: 'Remove the logo?',
      body: 'Every link shows the first letter of your app title instead, from now on.',
      yes: 'Remove',
      danger: true,
    });
    if (yes) done(await run(() => api.del('/white-label/logo'), 'Logo removed.'));
  };
  const web = /^https:\/\//i.test(address.trim());
  return (
    <div className="ok-field" role="group" aria-label="Logo">
      <span className="ok-field-label">Logo</span>
      <div className="row wl-wrap">
        <Picture src={settings.logo_url} alt="Your logo" size={52} fallback={<span className="muted">None</span>} />
        <input ref={file} type="file" hidden accept="image/png,image/jpeg,image/webp" aria-label="Logo file" onChange={choose} />
        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => file.current?.click()}>
          <Icon name="upload" /> {has ? 'Replace logo' : 'Upload logo'}
        </button>
        {has && (
          <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={remove}>
            Remove
          </button>
        )}
      </div>
      <div className="row">
        <input
          className="input"
          aria-label="Address of a logo"
          placeholder="https://example.com/logo.png"
          value={address}
          disabled={busy}
          onChange={(e) => setAddress(e.target.value)}
        />
        <button type="button" className="btn" disabled={busy || !web} onClick={fetchIt}>
          Use this image
        </button>
      </div>
      <span className="muted">
        A square PNG, JPEG or WebP{rules.max_bytes ? `, up to ${fmt.bytes(rules.max_bytes)}` : ''}. Without one, the tile shows the first
        letter of your app title, or the {platform} mark while the title is empty.
      </span>
    </div>
  );
}
