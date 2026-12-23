/**
 * _campaign-menu.jsx — the actions of one campaign, offered from its row in the list and from its page: publish or
 * resume (the one question first), pause, the dry run, reading the numbers again, editing, a copy, deleting. The
 * same words and the same questions wherever they are pressed. `RowMenu` is the small menu itself, for any row.
 *
 *   POST /api/marketing/ads/campaigns/:id/publish/preview   the dry run: the exact calls a publish would make, and
 *                                                            what is still missing; sends nothing, charges nothing
 *   POST /api/marketing/ads/campaigns/:id/pause | sync | duplicate     DELETE /api/marketing/ads/campaigns/:id
 */
import { useEffect, useRef, useState } from 'react';
import { api } from '../../api.js';
import { Badge, Icon, Load, Modal, Skeleton, useAct, useConfirm, useLoad } from '../../kit.jsx';
import GoLive from './_campaign-golive.jsx';
import { isImported, networkName, rowActions } from './_campaign-model.js';
import { money } from './_parts.jsx';

/** A menu that closes on a click outside it or on Escape. */
function useMenu() {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    const key = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('mousedown', away);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('mousedown', away);
      window.removeEventListener('keydown', key);
    };
  }, [open]);
  return { open, setOpen, box };
}

const ICONS = {
  publish: 'rocket',
  resume: 'play',
  pause: 'pause',
  'dry-run': 'flask-conical',
  sync: 'refresh-cw',
  edit: 'pencil',
  duplicate: 'copy',
  delete: 'trash-2',
};

/**
 * A small menu of actions at the right of a row: `items` are `[{ id, label, danger?, disabled?, why? }]`, `onPick`
 * gets the id. Pressing it never opens the row. `label` names whose actions they are, for a reader.
 */
export function RowMenu({ label, items, onPick, busy = false }) {
  const { open, setOpen, box } = useMenu();
  return (
    <span className="ada-menu" ref={box} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <button
        type="button"
        className="btn btn-sm btn-ghost"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={busy}
        onClick={() => setOpen(!open)}
      >
        <Icon name={busy ? 'loader-circle' : 'ellipsis'} className={busy ? 'spin' : ''} />
      </button>
      {open && (
        <div className="ok-menu" role="menu" aria-label={label}>
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              className={`ok-menu-row ${item.danger ? 'is-danger' : ''}`}
              disabled={item.disabled}
              title={item.why}
              onClick={() => {
                setOpen(false);
                onPick(item.id);
              }}
            >
              {ICONS[item.id] && <Icon name={ICONS[item.id]} />}
              <span className="nav-words">{item.label}</span>
            </button>
          ))}
          {items.find((i) => i.disabled && i.why) && <p className="ok-menu-note">{items.find((i) => i.disabled && i.why).why}</p>}
        </div>
      )}
    </span>
  );
}

/** The dry run of a publish: the calls the server would make, read, and what it still lists to fix. */
export function DryRun({ campaign, onClose }) {
  const read = useLoad(() => api.post(`/marketing/ads/campaigns/${campaign.id}/publish/preview`, {}), [campaign.id]);
  const network = networkName(campaign.provider);
  return (
    <Modal
      title={`Dry run: ${campaign.name}`}
      hint={`The exact calls publishing to ${network} makes. Nothing is sent, nothing is charged.`}
      onClose={onClose}
      wide
    >
      <Load state={read} skeleton={<Skeleton lines={5} />}>
        {(r) => {
          const b = r.budget || {};
          const budgetWords =
            b.daily_credits > 0
              ? `${money(b.daily_credits, b.currency)} a day`
              : b.ad_sets_daily_credits > 0
                ? `${money(b.ad_sets_daily_credits, b.currency)} a day over its ad sets`
                : b.lifetime_credits > 0
                  ? `${money(b.lifetime_credits, b.currency)} in total`
                  : 'not set';
          return (
            <div className="ok-stack">
              <div className="ad-inline">
                {r.ready ? <Badge tone="ok">Ready to go live</Badge> : <Badge tone="warn">Not yet</Badge>}
                <Badge>
                  Account:{' '}
                  {r.account_source === 'own' ? `your ${network} account` : r.account_source === 'platform' ? "Orkosi's account" : 'none'}
                </Badge>
                <Badge>Budget: {budgetWords}</Badge>
                {r.pixel_id && <Badge>Pixel {r.pixel_id}</Badge>}
              </div>
              {r.platform_ready === false && (
                <p className="ad-banner">
                  <Icon name="circle-alert" /> {network} is not switched on at Orkosi yet{r.notified ? '; Orkosi has been told' : ''}. You
                  can run this campaign on your own {network} account: connect it under Ad accounts.
                </p>
              )}
              {r.problems?.length > 0 && (
                <div className="ad-problems" role="alert">
                  <strong>Fix before publishing</strong>
                  <ul>
                    {r.problems.map((p, i) => (
                      <li key={`${p.level}-${p.field}-${i}`}>{p.message}</li>
                    ))}
                  </ul>
                </div>
              )}
              {r.steps?.length > 0 && (
                <div className="ada-steps">
                  {r.steps.map((s) => (
                    <details key={s.step} className="ada-step">
                      <summary>
                        Step {s.step} <code>{s.call}</code>
                      </summary>
                      <pre>{JSON.stringify(s.payload, null, 2)}</pre>
                    </details>
                  ))}
                </div>
              )}
            </div>
          );
        }}
      </Load>
    </Modal>
  );
}

/**
 * The actions of a campaign behind one menu, with their questions and windows. `onChanged` after one took effect,
 * `onEdit` opens the form, `onGone` when the campaign left the list (deleted, or copied and the copy opened).
 */
export function CampaignActions({ campaign: c, onChanged, onEdit, onGone, onOpen }) {
  const [open, setOpen] = useState(null); // 'publish' | 'resume' | 'dry-run'
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const network = networkName(c.provider);
  const imported = isImported(c);
  const base = `/marketing/ads/campaigns/${c.id}`;
  const pick = async (id) => {
    if (id === 'publish' || id === 'resume' || id === 'dry-run') return setOpen(id);
    if (id === 'edit') return onEdit(c);
    if (id === 'pause') {
      const body = 'Its ads stop being shown and it stops spending. You can resume it later.';
      if (await confirm({ title: `Pause "${c.name}"?`, body, yes: 'Pause it' })) {
        if (await run(() => api.post(`${base}/pause`, {}), 'Paused. It has stopped spending.')) onChanged();
      }
      return undefined;
    }
    if (id === 'sync') {
      if (await run(() => api.post(`${base}/sync`, {}), 'The numbers were read again.')) onChanged();
      return undefined;
    }
    if (id === 'duplicate') {
      const out = await run(() => api.post(`${base}/duplicate`, {}), 'Copied as a draft, with its ad sets and ads. Nothing was sent.');
      if (out) {
        onChanged();
        const copy = out?.data?.id ?? out?.id;
        if (copy && onOpen) onOpen(copy);
      }
      return undefined;
    }
    if (id === 'delete') {
      const body = imported
        ? `It leaves this list and keeps running on ${network} until you pause it there.`
        : c.external_id
          ? `It is removed on ${network} too, and its ads stop.`
          : 'The draft and its ads are removed.';
      const yes = imported ? 'Remove' : 'Delete';
      if (!(await confirm({ title: `${yes} "${c.name}"?`, body: `${body} This cannot be undone.`, yes, danger: true }))) return undefined;
      if (await run(() => api.del(base), imported ? 'Removed from the list.' : 'Campaign deleted.')) (onGone || onChanged)();
    }
    return undefined;
  };
  return (
    <>
      {asking}
      {(open === 'publish' || open === 'resume') && <GoLive campaign={c} action={open} onClose={() => setOpen(null)} onDone={onChanged} />}
      {open === 'dry-run' && <DryRun campaign={c} onClose={() => setOpen(null)} />}
      <RowMenu label={`Actions for ${c.name}`} items={rowActions(c)} onPick={pick} busy={busy} />
    </>
  );
}
