import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Columns, Field, Panel, useAct, useLoad } from '../../kit.jsx';
import { GOALS, LANGUAGES, layoutFacts, marketOf, presetPatch } from './_products.js';

export function Audience({ answers: a, change, catalogue }) {
  const market = marketOf(a, catalogue);
  return (
    <Panel title="Market and language" hint="Your market sets local defaults. You can write the website in a different language.">
      <Columns>
        <Field label="Target market">
          <select
            className="input select"
            value={a.importId ? a.country : market?.code || ''}
            disabled={!market}
            onChange={(e) => change({ country: e.target.value })}
          >
            {a.importId && <option value="">Use the website’s market</option>}
            {!a.importId && !market && <option value="">Use the workspace default</option>}
            {catalogue?.markets?.map((row) => (
              <option key={row.code} value={row.code}>
                {row.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Site language">
          <select className="input select" value={a.language} onChange={(e) => change({ language: e.target.value })}>
            <option value="">
              {a.importId ? 'Use the original language' : market ? 'Follow market · ' + LANGUAGES[market.locale] : 'Automatic'}
            </option>
            {Object.entries(LANGUAGES).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </Field>
      </Columns>
    </Panel>
  );
}

export function ProductGoals({ answers: a, change }) {
  return (
    <Panel
      title="What should Orkosi help with?"
      hint="Hosting is required for a new website. Choosing a goal won’t start ads, buy a number or send messages."
    >
      <div className="row" role="group" aria-label="Product goals">
        {Object.entries(GOALS).map(([id, label]) => (
          <button
            type="button"
            className="btn btn-sm"
            key={id}
            disabled={id === 'hosting'}
            aria-pressed={a.goals.includes(id)}
            onClick={() =>
              change({ goals: Object.keys(GOALS).filter((key) => (key === id ? !a.goals.includes(key) : a.goals.includes(key))) })
            }
          >
            {a.goals.includes(id) ? '✓ ' : ''}
            {label}
          </button>
        ))}
      </div>
    </Panel>
  );
}

export function Look({ answers: a, change, from }) {
  const presets = useLoad(async () => {
    const result = itemOf(await api.get('/brand-presets'));
    const rows = Array.isArray(result) ? result : result?.presets;
    return Array.isArray(rows) ? rows.filter((row) => row?.slug && row.name) : [];
  }, []);
  const selected = presets.data?.find((row) => row.slug === a.preset);
  return (
    <>
      <Field
        label="Brand preset"
        hint={
          selected
            ? [a.headingFont, a.bodyFont, a.mode].join(' · ')
            : 'A preset replaces both colours and fonts. You can then change the colours.'
        }
      >
        <select
          className="input select"
          disabled={!presets.data?.length}
          value={a.preset}
          onChange={(e) =>
            change(
              presetPatch(
                presets.data.find((row) => row.slug === e.target.value),
                from,
              ),
            )
          }
        >
          <option value="">Original colours and fonts</option>
          {presets.data?.map((row) => (
            <option key={row.slug} value={row.slug}>
              {row.name}
            </option>
          ))}
        </select>
      </Field>
      {!presets.loading && !presets.data?.length && (
        <button className="btn btn-sm" type="button" onClick={() => presets.reload()}>
          Retry brand presets
        </button>
      )}
    </>
  );
}

export function Layout({ answers: a, change }) {
  const [list, setList] = useState(null);
  const { run, busy } = useAct();
  const review = () =>
    run(async () => {
      const result = itemOf(await api.post('/onboarding/landing-template', layoutFacts(a)));
      const rows = Array.isArray(result?.options) ? result.options.filter((row) => row?.id && row.label) : [];
      setList({ rows, suggested: result?.suggested?.key, reason: result?.reason_words });
    });
  const selected = list?.rows.find((row) => row.id === a.layout);
  return (
    <Panel title="First page layout" hint="Choose a layout for the first page or let Orkosi choose one from your description.">
      {list?.rows.length ? (
        <Field label="Page layout" hint={selected?.description || list.reason}>
          <select className="input select" value={a.layout} onChange={(e) => change({ layout: e.target.value })}>
            <option value="">Let Orkosi choose</option>
            {list.rows.map((row) => (
              <option key={row.id} value={row.id}>
                {row.label}
                {row.id === list.suggested ? ' · Suggested' : ''}
              </option>
            ))}
          </select>
        </Field>
      ) : (
        <div className="row">
          <button className="btn" type="button" disabled={busy || !a.type} onClick={review}>
            {busy ? 'Checking layouts…' : 'Review layouts'}
          </button>
          {list && <span className="muted">No matching layouts available.</span>}
        </div>
      )}
    </Panel>
  );
}
