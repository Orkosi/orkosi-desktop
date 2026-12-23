/**
 * _prospects-profiles.jsx: who to look for: each profile of a good customer, a search now, and a search every day.
 * Routes (under /marketing/outbound): GET/POST /profiles, PUT/DELETE /profiles/:id, POST /profiles/:id/find,
 * PUT /profiles/:id/watcher.
 */
import { useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Icon, Load, Modal, Panel, Toggle, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Note, Text, Tick, count, wordsToList } from './_parts.jsx';
import { SIGNALS, findSentence, priceOf, profileSummary, watcherSentence } from './_prospect-words.js';
import { PROFILE_FIELDS, formFromProfile, profileBody, profileProblems } from './_prospect-forms.js';

const OUT = '/marketing/outbound';
const SIZES = { '1-10': '1 to 10', '11-50': '11 to 50', '51-200': '51 to 200', '201-1000': '201 to 1,000', '1001+': 'More than 1,000' };

export default function Profiles({ slug, overview, changed, show }) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [editing, setEditing] = useState(null);
  const state = useLoad(() => api.get(`${OUT}/profiles`, { product_slug: slug }), [slug]);
  const search = priceOf(overview.prices, 'outbound.discovery');
  const lookup = priceOf(overview.prices, 'outbound.email_lookup');
  const again = () => {
    state.reload(true);
    changed();
  };
  const find = async (p) => {
    const yes = await confirm({
      title: `Look for prospects like "${p.name}" now?`,
      body: `The web is read for companies that fit.${search ? ` A search costs ${search}, and only when it finds someone.` : ''} Nobody is written to.`,
      yes: 'Find prospects',
    });
    if (!yes) return;
    const out = itemOf(await run(() => api.post(`${OUT}/profiles/${seg(p.id)}/find`, {}, undefined, { slow: true })));
    if (!out) return;
    toast(findSentence(out), out.added ? 'ok' : undefined);
    again();
    if (out.added) show('people');
  };
  const watch = async (p, patch) => {
    const w = p.watcher || {};
    if (patch.enabled) {
      const yes = await confirm({
        title: 'Look every day?',
        body: `Once a day the web is read for this profile and up to ${w.max_per_run || 10} new prospects are added.${search ? ` A search that finds someone costs ${search}.` : ''}`,
        yes: 'Look every day',
      });
      if (!yes) return;
    }
    const body = { enabled: Boolean(w.enabled), kinds: w.kinds, max_per_run: w.max_per_run, auto_enrich: Boolean(w.auto_enrich), ...patch };
    if (await run(() => api.put(`${OUT}/profiles/${seg(p.id)}/watcher`, body), 'Saved.')) again();
  };
  const remove = async (p) => {
    const yes = await confirm({
      title: `Remove ${p.name}?`,
      body: 'No more searches are made for it. The prospects it found stay.',
      yes: 'Remove profile',
      danger: true,
    });
    if (yes && (await run(() => api.del(`${OUT}/profiles/${seg(p.id)}`), 'Profile removed.'))) again();
  };
  const create = (
    <button type="button" className="btn btn-primary" onClick={() => setEditing({})}>
      <Icon name="plus" /> New profile
    </button>
  );
  return (
    <div className="ok-stack">
      {asking}
      {editing && (
        <ProfileWindow
          profile={editing.id ? editing : null}
          sizes={overview.company_sizes || []}
          slug={slug}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            again();
          }}
        />
      )}
      <Load
        state={state}
        isEmpty={(b) => !listOf(b).length}
        empty={
          <Empty icon="target" title="Nobody to look for yet" action={create}>
            Say what kind of company buys from you and who decides there. A search then finds the ones with a reason to hear from you now.
          </Empty>
        }
      >
        {(body) => (
          <>
            <div className="row end">{create}</div>
            {listOf(body).map((p) => {
              const words = profileSummary(p);
              const w = p.watcher || {};
              return (
                <Panel
                  key={p.id}
                  title={p.name}
                  hint={`${words.who}. ${words.where}. ${count(p.prospects, 'prospect', 'prospects')} found so far.`}
                  actions={
                    <>
                      <button type="button" className="btn btn-sm" onClick={() => setEditing(p)}>
                        Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        disabled={busy || p.searchable === false}
                        onClick={() => find(p)}
                      >
                        <Icon name="search" /> Find prospects now
                      </button>
                      <button type="button" className="icon-btn" aria-label={`Remove ${p.name}`} disabled={busy} onClick={() => remove(p)}>
                        <Icon name="trash-2" />
                      </button>
                    </>
                  }
                >
                  <div className="ok-form">
                    {p.searchable === false && (
                      <Note tone="warn">
                        A search has nothing to start from. Edit this profile and add a kind of company, a keyword, a competitor or a
                        customer you already have.
                      </Note>
                    )}
                    <Toggle
                      label="Look every day"
                      hint={watcherSentence(w) || `Once a day, up to ${w.max_per_run || 10} new prospects are added.`}
                      checked={w.enabled}
                      disabled={busy || (p.searchable === false && !w.enabled)}
                      onChange={(enabled) => watch(p, { enabled })}
                    />
                    {w.enabled && (
                      <Toggle
                        label="Also find their e-mail address"
                        hint={`Their own site is read first, which is free.${lookup ? ` A paid lookup that finds one costs ${lookup}.` : ''}`}
                        checked={w.auto_enrich}
                        disabled={busy}
                        onChange={(auto_enrich) => watch(p, { auto_enrich })}
                      />
                    )}
                    {w.enabled && (
                      <div className="ok-field">
                        <span className="ok-field-label">What to look for</span>
                        <div className="em-ticks">
                          {(overview.signal_kinds || []).map((kind) => (
                            <Tick
                              key={kind}
                              checked={(w.kinds || []).includes(kind)}
                              disabled={busy || ((w.kinds || []).length === 1 && w.kinds[0] === kind)}
                              onChange={(on) => watch(p, { kinds: on ? [...(w.kinds || []), kind] : w.kinds.filter((k) => k !== kind) })}
                            >
                              {SIGNALS[kind]?.label || kind}
                            </Tick>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </Panel>
              );
            })}
          </>
        )}
      </Load>
    </div>
  );
}

function ProfileWindow({ profile, sizes, slug, onClose, onSaved }) {
  const { run, busy } = useAct();
  const [start] = useState(() => formFromProfile(profile));
  const [name, setName] = useState(start.name);
  const [summary, setSummary] = useState(start.summary);
  const [chosen, setChosen] = useState(start.company_sizes);
  // the lists are typed as one line each, with commas
  const [lines, setLines] = useState(() => Object.fromEntries(PROFILE_FIELDS.map((f) => [f.key, start[f.key].join(', ')])));
  const [problems, setProblems] = useState([]);
  const save = async () => {
    const form = {
      name,
      summary,
      company_sizes: chosen,
      ...Object.fromEntries(PROFILE_FIELDS.map((f) => [f.key, wordsToList(lines[f.key])])),
    };
    const found = profileProblems(form, { editing: Boolean(profile) });
    setProblems(found);
    if (found.length) return;
    const body = profileBody(form, { editing: Boolean(profile), productSlug: slug });
    const ask = () => (profile ? api.put(`${OUT}/profiles/${seg(profile.id)}`, body) : api.post(`${OUT}/profiles`, body));
    if (await run(ask, 'Profile saved.')) onSaved();
  };
  return (
    <Modal
      title={profile ? `Change ${profile.name}` : 'Who to look for'}
      hint="Put a comma between two things in the same line."
      wide
      onClose={onClose}
      onSubmit={save}
      yes="Save profile"
      busy={busy}
    >
      {problems.map((p) => (
        <Note key={p} tone="bad">
          {p}
        </Note>
      ))}
      <div className="em-split">
        <div className="ok-form">
          {!profile && <Text label="Name" value={name} onChange={setName} placeholder="Small hotels by the sea" autoFocus />}
          {!profile && <Text label="In a sentence" rows={2} value={summary} onChange={setSummary} />}
          {PROFILE_FIELDS.slice(0, 3).map((f) => (
            <Text
              key={f.key}
              label={f.label}
              placeholder={f.placeholder}
              value={lines[f.key]}
              onChange={(v) => setLines({ ...lines, [f.key]: v })}
            />
          ))}
          {sizes.length > 0 && (
            <div className="ok-field">
              <span className="ok-field-label">People at the company</span>
              <div className="em-ticks">
                {sizes.map((s) => (
                  <Tick
                    key={s}
                    checked={chosen.includes(s)}
                    onChange={(on) => setChosen(on ? [...chosen, s] : chosen.filter((v) => v !== s))}
                  >
                    {SIZES[s] || s}
                  </Tick>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="ok-form">
          {PROFILE_FIELDS.slice(3).map((f) => (
            <Text
              key={f.key}
              label={f.label}
              placeholder={f.placeholder}
              value={lines[f.key]}
              onChange={(v) => setLines({ ...lines, [f.key]: v })}
            />
          ))}
        </div>
      </div>
    </Modal>
  );
}
