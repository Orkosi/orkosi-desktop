/**
 * Settings › Danger zone: a copy of everything Orkosi holds about the person, leaving every device, the plan, and
 * deleting a product or the account. What is deleted is asked twice: its words typed, then once more in plain words.
 * Routes: GET /gdpr/my-data (each part of it), POST /auth/logout, DELETE /settings/account; the product's routes are
 * named in _delete-product.jsx.
 */
import { useState } from 'react';
import { api } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Page, Panel, useAct, useConfirm } from '../../kit.jsx';
import { DeleteProduct } from './_delete-product.jsx';
import { Setting, TypeToConfirm, leaveSession, plural } from './_parts.jsx';

const PART = '/api/gdpr/my-data?';

export default function DangerZone() {
  const { go } = useOrkosi();
  return (
    <Page narrow>
      <Panel title="Your data and your sessions">
        <Export />
        <Everywhere />
        <Setting label="Cancel the subscription" hint="Ends your plan, or one product's plan, at the end of the time you paid for.">
          <button type="button" className="btn btn-sm" onClick={() => go('plan', { cancel: true })}>
            Cancel subscription
          </button>
        </Setting>
      </Panel>
      <DeleteProduct />
      <DeleteAccount />
    </Page>
  );
}

/** The address of a further part as a path and its question, or nothing when it is not a part of this export. */
function partOf(address) {
  if (!String(address || '').startsWith(PART)) return null;
  return Object.fromEntries(new URLSearchParams(address.slice(PART.length)));
}

/** The parts named in a file's own list of contents: a long log goes on in another file. */
function nextParts(file) {
  try {
    const { contents } = JSON.parse(new TextDecoder().decode(file.data));
    return (Array.isArray(contents) ? contents : []).map((c) => partOf(c?.next)).filter(Boolean);
  } catch {
    return [];
  }
}

function Export() {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const [at, setAt] = useState('');
  const save = async () => {
    const day = new Date().toISOString().slice(0, 10);
    const out = await run(async () => {
      const waiting = [{}];
      const seen = {};
      let kept = 0;
      while (waiting.length) {
        const query = waiting.shift();
        const n = (seen[query.only] = (seen[query.only] || 0) + 1);
        const name = query.only ? `orkosi-data-export-${day}-${query.only}-${n + 1}.json` : `orkosi-data-export-${day}.json`;
        setAt(kept ? `Part ${kept + 1}` : 'Preparing');
        const parts = nextParts(await api.file('/gdpr/my-data', query));
        const { saved } = await api.save('/gdpr/my-data', query, name);
        if (!saved) return { kept, stopped: true };
        kept += 1;
        waiting.push(...parts);
      }
      return { kept };
    });
    setAt('');
    if (out?.kept)
      toast(
        out.stopped
          ? `Stopped after ${plural(out.kept, 'file')}: the export has more parts.`
          : `Your data is saved in ${plural(out.kept, 'file')}.`,
        out.stopped ? 'error' : 'ok',
      );
  };
  return (
    <Setting
      label="Export your data"
      hint="Everything Orkosi holds about you, as JSON. A long activity log comes as more than one file. Passwords and keys are never included."
    >
      <button type="button" className="btn btn-sm" disabled={busy} onClick={save}>
        {busy ? at || 'Preparing' : 'Export data'}
      </button>
    </Setting>
  );
}

function Everywhere() {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const leave = async () => {
    const yes = await confirm({
      title: 'Log out of all devices?',
      body: 'Every device signed in to your account is signed out, this app too. You sign in again to continue.',
      yes: 'Log out everywhere',
      danger: true,
    });
    if (yes && (await run(() => api.post('/auth/logout', { all_devices: true }).then(() => true)))) await leaveSession();
  };
  return (
    <Setting label="Log out of all devices" hint="Ends every session of your account, this app's too.">
      {asking}
      <button type="button" className="btn btn-sm" disabled={busy} onClick={leave}>
        Log out everywhere
      </button>
    </Setting>
  );
}

function DeleteAccount() {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [open, setOpen] = useState(false);
  const remove = async () => {
    setOpen(false);
    const yes = await confirm({
      title: 'Delete your account for good?',
      body: 'This is the last question. Your account, your settings and your access to every workspace go, and you are signed out.',
      yes: 'Delete my account',
      danger: true,
    });
    if (!yes || (await run(() => api.del('/settings/account').then(() => true))) === undefined) return;
    toast('Your account is being deleted.', 'ok');
    await leaveSession();
  };
  return (
    <Panel title="Delete account">
      {asking}
      <Setting label="Delete your account" hint="This cannot be undone. A workspace you own needs another owner first.">
        <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={() => setOpen(true)}>
          Delete account
        </button>
      </Setting>
      {open && (
        <TypeToConfirm
          title="Delete your account"
          words="delete my account"
          anyCase
          yes="Continue"
          busy={busy}
          onYes={remove}
          onClose={() => setOpen(false)}
        >
          <p>Your account and everything in it is deleted. This cannot be undone.</p>
        </TypeToConfirm>
      )}
    </Panel>
  );
}
