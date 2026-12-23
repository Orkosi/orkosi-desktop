/**
 * _copied-more.jsx — the pages of the original website that are not on the copy, and getting them: some or all of
 * them now, one by its address, and what happens to the ones that wait.
 *
 *   GET  /api/website-import/:id/build-offer     { data: { pages, routes, credits_per_page, covered_by_setup, balance_cents, at_once } }
 *   POST /api/website-import/:id/import-rest     nothing: the pages not copied yet; { routes }: these waiting pages, now
 *   POST /api/website-import/:id/queue-rest      { build }  the waiting pages start by themselves, or stay a list
 *   POST /api/website-import/:id/add-page        { address } → { data: { ok, message, route, task_id, credits } }
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Icon, Load, Modal, Panel, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Note, countOf, creditWords } from './_parts.jsx';

export function NotCopied({ site, canEdit, reload }) {
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [adding, setAdding] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const plan = site.money_plan || {};
  const pages = site.page_states || {};
  const rest = site.import_rest || {};
  const waits = (pages.waiting_setup || 0) + (pages.waiting_credits || 0);
  const queue = async (build) => {
    const yes = await confirm(
      build
        ? {
            title: 'Build the waiting pages by themselves?',
            body: `${countOf(pages.listed, 'page')} start one at a time while your credits last, at ${creditWords(plan.credits_per_page)} a page at most.`,
            yes: 'Build the rest, one at a time',
          }
        : {
            title: 'Do not build the rest?',
            body: 'The pages that wait stay as a list. Nothing starts them and nothing is charged until you ask.',
            yes: 'Do not build the rest',
          },
    );
    if (!yes) return;
    if (
      await run(
        () => api.post(`/website-import/${site.id}/queue-rest`, { build }),
        build ? 'The pages will be built.' : 'The pages stay as a list.',
      )
    )
      reload();
  };
  // (these pages have no task yet: the server brings all of them, so the question names them and what they can cost)
  const copyRest = async () => {
    const most = rest.credits_max ? ` At most ${creditWords(rest.credits_max)}, charged as each page is built.` : '';
    const yes = await confirm({
      title: `Copy ${countOf(rest.pages, 'more page', 'more pages')}?`,
      body: `Orkosi reads ${rest.pages === 1 ? 'it' : 'them'} from your website and builds each as a task.${most}`,
      yes: `Copy ${countOf(rest.pages, 'more page', 'more pages')}`,
    });
    if (yes && (await run(() => api.post(`/website-import/${site.id}/import-rest`, {}), 'The pages will be copied.'))) reload();
  };
  const buildNow = canEdit && (
    <button type="button" className="btn btn-sm" onClick={() => setChoosing(true)}>
      Build them now
    </button>
  );
  const routes = rest.routes || plan.to_import_routes || [];
  const nothing = !routes.length && !waits && !pages.listed && !rest.pages;
  return (
    <Panel
      title="The pages that are not copied"
      hint="Nothing here starts or costs credits by itself, unless a line says so."
      actions={
        canEdit && (
          <button type="button" className="btn btn-sm" onClick={() => setAdding(true)}>
            <Icon name="plus" /> Add a page
          </button>
        )
      }
    >
      {asking}
      <div className="ac-stack">
        {nothing && <p className="muted">Every page we found is on your site or has its task.</p>}
        {rest.importing && <Note title="More pages are being read">They show here as soon as they are ready.</Note>}
        {rest.pages > 0 && (
          <Note
            title={`${countOf(rest.pages, 'page')} can still be copied`}
            action={
              canEdit &&
              rest.ready && (
                <button type="button" className="btn btn-sm btn-primary" onClick={copyRest} disabled={busy}>
                  Copy {countOf(rest.pages, 'more page', 'more pages')}
                </button>
              )
            }
          >
            {routes.slice(0, 12).join(', ')}
            {routes.length > 12 ? ` and ${routes.length - 12} more` : ''}
          </Note>
        )}
        {waits > 0 && (
          <Note
            title={`${countOf(waits, 'page')} will be built by ${waits === 1 ? 'itself' : 'themselves'}`}
            action={
              canEdit && (
                <span className="ac-line-actions">
                  {buildNow}
                  <button type="button" className="btn btn-sm" onClick={() => queue(false)} disabled={busy}>
                    Do not build the rest
                  </button>
                </span>
              )
            }
          >
            One at a time while your credits last, at {creditWords(plan.credits_per_page)} a page at most.
          </Note>
        )}
        {pages.listed > 0 && (
          <Note
            title={`${countOf(pages.listed, 'page')} kept as a list`}
            action={
              canEdit && (
                <span className="ac-line-actions">
                  {buildNow}
                  <button type="button" className="btn btn-sm" onClick={() => queue(true)} disabled={busy}>
                    Build the rest, one at a time
                  </button>
                </span>
              )
            }
          >
            Nothing starts them until you ask.
          </Note>
        )}
        {(plan.free_pages || []).length > 0 && (
          <details className="ac-fold">
            <summary>Left out, never charged ({plan.free_pages.length})</summary>
            <ul className="ac-list">
              {plan.free_pages.map((p) => (
                <li key={p.route}>
                  {p.route} <span className="muted">{p.reason === 'no_page' ? 'answers with no page' : 'is empty on your website'}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      {choosing && (
        <BuildNow
          site={site}
          onClose={() => setChoosing(false)}
          onDone={() => {
            setChoosing(false);
            reload();
          }}
        />
      )}
      {adding && (
        <AddPage
          id={site.id}
          onClose={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            reload();
          }}
        />
      )}
    </Panel>
  );
}

/** Which of the waiting pages to build now, with what they cost before anything starts. */
function BuildNow({ site, onClose, onDone }) {
  const { run, busy } = useAct();
  const offer = useLoad(async () => itemOf(await api.get(`/website-import/${site.id}/build-offer`)), [site.id]);
  const [off, setOff] = useState([]);
  const routes = offer.data?.routes || [];
  const each = Number(offer.data?.credits_per_page) || 0;
  const free = Number(offer.data?.covered_by_setup) || 0;
  const picked = routes.filter((r) => !off.includes(r));
  const cost = Math.max(0, picked.length - free) * each;
  const send = async () => {
    const body = picked.length === routes.length ? {} : { routes: picked };
    if (await run(() => api.post(`/website-import/${site.id}/import-rest`, body), `${countOf(picked.length, 'page')} will be built now.`))
      onDone();
  };
  return (
    <Modal
      title="Build pages now"
      hint="Each page is a task of its own; you pay for a page when it is built."
      yes={`Build ${countOf(picked.length, 'page')}`}
      onClose={onClose}
      onSubmit={send}
      busy={busy}
      disabled={!picked.length || offer.loading}
    >
      <Load state={offer}>
        {() => (
          <>
            <div className="ac-pages">
              {routes.map((r) => (
                <label key={r} className="ac-check">
                  <input
                    type="checkbox"
                    checked={!off.includes(r)}
                    onChange={(e) => setOff(e.target.checked ? off.filter((x) => x !== r) : [...off, r])}
                  />
                  <span>{r}</span>
                </label>
              ))}
            </div>
            <p>
              At most <strong>{creditWords(cost)}</strong> for {countOf(picked.length, 'page')}
              {free > 0 && picked.length > 0 ? `. The setup already pays for ${countOf(Math.min(free, picked.length), 'page')}` : ''}.
            </p>
          </>
        )}
      </Load>
    </Modal>
  );
}

function AddPage({ id, onClose, onDone }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const [address, setAddress] = useState('');
  const [refused, setRefused] = useState('');
  const send = async () => {
    setRefused('');
    const answer = itemOf(await run(() => api.post(`/website-import/${id}/add-page`, { address: address.trim() })));
    if (!answer) return;
    // (an address that is no page of the site is answered, not refused: the sentence says why)
    if (answer.ok === false) return setRefused(answer.message || 'That page cannot be copied.');
    toast(answer.message || 'The page will be copied.', 'ok');
    onDone();
  };
  return (
    <Modal
      title="Add a page of your website"
      hint="Orkosi reads the page and builds it as a task. It is charged like any other page, when it is built."
      yes="Copy this page"
      onClose={onClose}
      onSubmit={send}
      busy={busy}
      disabled={!address.trim()}
    >
      <Field label="Its address" error={refused} hint="A full address, or the part after your domain, like /menu">
        <input className="input" autoFocus value={address} onChange={(e) => setAddress(e.target.value)} placeholder="/menu" />
      </Field>
    </Modal>
  );
}
