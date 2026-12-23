/**
 * _campaign-ads.jsx — the ad sets of a campaign (who sees it, and a budget of their own when the campaign has none)
 * with the ads of each: adding, changing, copying, pausing and removing both, why the network refused an ad or did
 * not take an ad set, and the ads a running campaign does not have live yet, put live after the one question.
 *
 *   POST|PATCH|DELETE /api/marketing/ads/campaigns/:id/adsets[/:sid]      POST …/adsets/:sid/duplicate
 *   POST   /api/marketing/ads/campaigns/:id/ads/bulk        `{ ad_set_ids, creative_ids }`
 *   PATCH|DELETE /api/marketing/ads/campaigns/:id/ads/:aid  `{ name, creative_id, status }`   POST …/ads/:aid/duplicate
 *   GET    /api/marketing/ads/creatives?product
 */
import { useState } from 'react';
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import {
  Badge,
  Empty,
  Icon,
  Load,
  Modal,
  Panel,
  Picture,
  Rows,
  SearchBox,
  StatusBadge,
  Tabs,
  fmt,
  useAct,
  useConfirm,
  useLoad,
} from '../../kit.jsx';
import { AdForm, AdSetForm } from './_campaign-adset-form.jsx';
import GoLive from './_campaign-golive.jsx';
import { AD_FILTERS, AD_STATUS_LABEL, GENDERS, adsNotLive, countryName, filterAds, genderOf, notSentReason } from './_campaign-model.js';
import { RowButton, money, networkWords } from './_parts.jsx';

function PickCreatives({ campaign, adSet, onClose, onAdded }) {
  const { product } = useOrkosi();
  const [picked, setPicked] = useState([]);
  const { run, busy } = useAct();
  const read = useLoad(() => api.get('/marketing/ads/creatives', { product: product.slug }), [product.slug]);
  const add = async () => {
    const body = { ad_set_ids: [Number(adSet.id)], creative_ids: picked.map(Number) };
    const words = `${picked.length} ad${picked.length === 1 ? '' : 's'} added.`;
    if (!(await run(() => api.post(`/marketing/ads/campaigns/${campaign.id}/ads/bulk`, body), words))) return;
    onAdded();
    onClose();
  };
  return (
    <Modal
      title={`Add ads to ${adSet.name}`}
      hint="Each creative you choose becomes one ad."
      onClose={onClose}
      onSubmit={add}
      yes="Add"
      busy={busy}
      disabled={!picked.length}
      wide
    >
      <Load
        state={read}
        isEmpty={(b) => !listOf(b).length}
        empty={<p className="muted">There is no creative yet. Make some under Creatives first.</p>}
      >
        {(body) => (
          <div className="ad-creatives">
            {listOf(body)
              .filter((c) => !c.parent_id)
              .map((c) => (
                <label key={c.id} className={`ad-creative is-pick ${picked.includes(c.id) ? 'is-on' : ''}`}>
                  <Picture src={c.image_url} fit="contain" fallback={<Icon name="image" />} />
                  <span className="ad-creative-words">
                    <span className="ad-inline">
                      <input
                        type="checkbox"
                        checked={picked.includes(c.id)}
                        onChange={() => setPicked(picked.includes(c.id) ? picked.filter((x) => x !== c.id) : [...picked, c.id])}
                      />
                      <strong>{c.headline || c.name}</strong>
                    </span>
                    <span className="muted">{c.primary_text}</span>
                  </span>
                </label>
              ))}
          </div>
        )}
      </Load>
    </Modal>
  );
}

/** Who an ad set shows to, in one line. */
function whoWords(set, campaign) {
  const t = set.targeting || {};
  const gender = GENDERS.find((g) => g.id === genderOf(t.genders));
  return [
    (t.countries || []).map((c) => countryName(c)).join(', '),
    t.age_min || t.age_max ? `ages ${t.age_min || 13} to ${t.age_max || 65}` : '',
    gender && gender.id !== 'all' ? gender.label.toLowerCase() : '',
    set.daily_budget_cents ? `${money(set.daily_budget_cents, campaign.currency)} a day` : '',
  ]
    .filter(Boolean)
    .join(', ');
}

/** Why an ad is not showing, in the network's words, or what it did. */
function adLine(ad, network) {
  if (ad.status === 'disapproved' && ad.review_feedback)
    return (
      <span className="ada-reason-words">
        Refused by {network}: {ad.review_feedback}
      </span>
    );
  if (ad.sync_error) return <span className="ada-reason-words">Not live: {String(ad.sync_error).replace(/^meta:\s*/i, '')}</span>;
  const creative = ad.creative_headline || ad.creative_name;
  const did = ad.metrics_7d ? `${fmt.num(ad.metrics_7d.clicks || 0)} clicks in 7 days` : '';
  return [creative, did].filter(Boolean).join(' · ');
}

export default function AdSets({ campaign, onChanged }) {
  const [open, setOpen] = useState(null); // { kind: 'set'|'ads'|'ad'|'live', set?, ad? }
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [confirm, asking] = useConfirm();
  const { run, busy } = useAct();
  const base = `/marketing/ads/campaigns/${campaign.id}`;
  const network = networkWords(campaign.provider);
  const sets = campaign.ad_sets || [];
  const ads = campaign.ads || [];
  const running = campaign.status === 'active';
  const notLive = running ? adsNotLive(ads) : [];
  const shown = filterAds(ads, { q, filter });
  const close = () => setOpen(null);
  const change = async (send, words) => {
    const out = await run(send, words);
    if (out) onChanged();
    return out;
  };
  const turnAd = async (ad, on) => {
    if (on && running) {
      const body = 'The campaign is running: this ad can spend from its budget at once.';
      if (!(await confirm({ title: 'Show this ad?', body, yes: 'Show it' }))) return;
    }
    change(() => api.patch(`${base}/ads/${ad.id}`, { status: on ? 'active' : 'paused' }), on ? 'The ad is on.' : 'The ad is paused.');
  };
  const turnSet = async (set, on) => {
    if (on && running) {
      const body = 'The campaign is running: the ads of this set can spend from its budget at once.';
      if (!(await confirm({ title: `Resume "${set.name}"?`, body, yes: 'Resume it' }))) return;
    }
    change(
      () => api.patch(`${base}/adsets/${set.id}`, { status: on ? 'active' : 'paused' }),
      on ? 'The ad set is on.' : 'The ad set is paused.',
    );
  };
  const copyAd = (ad) =>
    change(() => api.post(`${base}/ads/${ad.id}/duplicate`, {}), `"${ad.name}" was copied as a draft. Nothing was sent.`);
  const copySet = (set) => {
    const n = ads.filter((a) => String(a.ad_set_id) === String(set.id)).length;
    const words = `"${set.name}" was copied as a draft${n ? `, with its ${n} ad${n === 1 ? '' : 's'}` : ''}. Nothing was sent.`;
    return change(() => api.post(`${base}/adsets/${set.id}/duplicate`, {}), words);
  };
  const removeAd = async (ad) => {
    const yes = await confirm({ title: `Remove "${ad.name}"?`, body: 'The creative stays under Creatives.', yes: 'Remove', danger: true });
    if (yes) change(() => api.del(`${base}/ads/${ad.id}`), 'Ad removed.');
  };
  const removeSet = async (set) => {
    const yes = await confirm({ title: `Remove "${set.name}"?`, body: 'Its ads are removed with it.', yes: 'Remove', danger: true });
    if (yes) change(() => api.del(`${base}/adsets/${set.id}`), 'Ad set removed.');
  };
  const newSet = (
    <button type="button" className="btn btn-sm" onClick={() => setOpen({ kind: 'set' })}>
      <Icon name="plus" /> New ad set
    </button>
  );
  return (
    <div className="ok-stack">
      {asking}
      {open?.kind === 'set' && <AdSetForm campaign={campaign} adSet={open.set || null} onClose={close} onSaved={onChanged} />}
      {open?.kind === 'ads' && <PickCreatives campaign={campaign} adSet={open.set} onClose={close} onAdded={onChanged} />}
      {open?.kind === 'ad' && <AdForm campaign={campaign} ad={open.ad} onClose={close} onSaved={onChanged} />}
      {open?.kind === 'live' && <GoLive campaign={campaign} action="ads" count={notLive.length} onClose={close} onDone={onChanged} />}
      {notLive.length > 0 && (
        <p className="ada-line" role="status">
          <span className="ad-two">
            <span>{notLive.length === 1 ? '1 ad is' : `${notLive.length} ads are`} not live yet.</span>
            <span className="muted">The campaign runs on {network}; these were added since. They spend only after you put them live.</span>
          </span>
          <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => setOpen({ kind: 'live' })}>
            <Icon name="rocket" /> {notLive.length === 1 ? 'Put it live' : 'Put them live'}
          </button>
        </p>
      )}
      {!sets.length && (
        <Panel title="Ad sets">
          <Empty icon="users" title="No ad set yet" action={newSet}>
            Say who the ads are for, then add the ads they see.
          </Empty>
        </Panel>
      )}
      {ads.length >= 9 && (
        <div className="ada-filter">
          <SearchBox value={q} onChange={setQ} placeholder="Find an ad" />
          <Tabs
            items={AD_FILTERS.map((f) => ({ id: f.id, label: f.label, count: filterAds(ads, { filter: f.id }).length }))}
            value={filter}
            onChange={setFilter}
            label="Which ads"
          />
        </div>
      )}
      {sets.map((set) => {
        const mine = shown.filter((a) => String(a.ad_set_id) === String(set.id));
        const onNetwork = Boolean(set.external_id);
        const notSent = notSentReason(set);
        return (
          <Panel
            key={set.id}
            title={
              <span className="ad-inline">
                {set.name} {onNetwork && <StatusBadge status={set.status} />}
              </span>
            }
            label={set.name}
            hint={whoWords(set, campaign)}
            flush
            actions={
              <>
                <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setOpen({ kind: 'ads', set })}>
                  <Icon name="plus" /> Add ads
                </button>
                <RowButton icon="pencil" label={`Edit ${set.name}`} disabled={busy} onClick={() => setOpen({ kind: 'set', set })} />
                <RowButton icon="copy" label={`Duplicate ${set.name}`} disabled={busy} onClick={() => copySet(set)} />
                {onNetwork && (
                  <RowButton
                    icon={set.status === 'paused' ? 'play' : 'pause'}
                    label={set.status === 'paused' ? `Resume ${set.name}` : `Pause ${set.name}`}
                    disabled={busy}
                    onClick={() => turnSet(set, set.status === 'paused')}
                  />
                )}
                <RowButton icon="trash-2" label={`Remove ${set.name}`} disabled={busy} onClick={() => removeSet(set)} />
              </>
            }
          >
            {notSent && (
              <p className="ada-reason" role="status">
                <Icon name="circle-alert" /> {network} did not take this ad set: {notSent}
              </p>
            )}
            <Rows
              empty={q || filter !== 'all' ? 'No ad of this set matches.' : 'No ad yet. Add one from your creatives.'}
              items={mine.map((ad) => {
                const name = ad.name || ad.creative_headline || ad.creative_name || `Ad ${ad.id}`;
                return {
                  id: ad.id,
                  title: name,
                  sub: adLine(ad, network),
                  picture: ad.creative_image_url || undefined,
                  icon: 'image',
                  right: (
                    <span className="ad-inline">
                      {ad.behind && <Badge tone="warn">Earlier version</Badge>}
                      {running && !ad.external_id ? (
                        <Badge>Not live</Badge>
                      ) : (
                        <StatusBadge status={ad.status} label={AD_STATUS_LABEL[ad.status]} />
                      )}
                      <RowButton icon="pencil" label={`Edit ${name}`} disabled={busy} onClick={() => setOpen({ kind: 'ad', ad })} />
                      <RowButton icon="copy" label={`Duplicate ${name}`} disabled={busy} onClick={() => copyAd(ad)} />
                      <RowButton
                        icon={ad.status === 'paused' ? 'play' : 'pause'}
                        label={ad.status === 'paused' ? `Show ${name}` : `Pause ${name}`}
                        disabled={busy}
                        onClick={() => turnAd(ad, ad.status === 'paused')}
                      />
                      <RowButton icon="trash-2" label={`Remove ${name}`} disabled={busy} onClick={() => removeAd(ad)} />
                    </span>
                  ),
                };
              })}
            />
          </Panel>
        );
      })}
      {sets.length > 0 && <div>{newSet}</div>}
    </div>
  );
}
