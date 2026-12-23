/**
 * _references.jsx — what the brand is read from beside the kit: other sites whose design a page of the product may
 * follow, and the pictures that go with every image and video request.
 *
 *   GET    /api/customer-apps/:app/design-references            the sites, the limit, what is kept of each
 *   POST   /api/customer-apps/:app/design-references            { url, use: false } reads a site once
 *   PUT    /api/customer-apps/:app/design-references/:id/use    { in_use } follows it, or stops
 *   DELETE /api/customer-apps/:app/design-references/:id
 *   GET    /api/customer-apps/:app/brand/kit                    `references`: the logo, the palette, the site captures
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Badge, Empty, Facts, Icon, Load, Panel, Picture, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { ADMIN_ONLY, Swatch, useCanEdit } from './_parts.jsx';

export function References({ base }) {
  return (
    <>
      <Sites base={base} />
      <Pictures base={base} />
    </>
  );
}

function Sites({ base }) {
  const canEdit = useCanEdit();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [url, setUrl] = useState('');
  const path = `${base}/design-references`;
  const refs = useLoad(() => api.get(path).then(itemOf), [path]);
  const act = async (what, words) => {
    const out = await run(what, words);
    if (out) await refs.reload(true);
    return out;
  };
  const read = async () => {
    const address = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
    if (await act(() => api.post(path, { url: address, use: false }, undefined, { slow: true }), 'Its design was read.')) setUrl('');
  };
  const remove = async (r) => {
    if (
      await confirm({
        title: `Remove ${r.host || r.address}?`,
        body: 'What was read from it goes away. You can read the site again later.',
        yes: 'Remove',
        danger: true,
      })
    )
      await act(() => api.del(`${path}/${r.id}`), 'Removed.');
  };
  return (
    <Panel
      title="Design references"
      hint="A site whose look you like. The one in use shapes the next page that is designed for this product, drawn with your own colours, fonts and logo."
    >
      {asking}
      <Load state={refs}>
        {(d) => (
          <>
            {d.enabled === false ? (
              <p className="muted bk-note">Reading a new address is switched off for now. The references below are still used.</p>
            ) : (
              <form
                className="bk-bar"
                onSubmit={(e) => {
                  e.preventDefault();
                  read();
                }}
              >
                <input
                  className="input"
                  type="text"
                  value={url}
                  placeholder="www.example.com"
                  aria-label="Address of a site you like"
                  disabled={!canEdit}
                  onChange={(e) => setUrl(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={busy || !canEdit || !/\S+\.\S{2,}/.test(url) || d.references.length >= d.max_per_product}
                >
                  {busy && <Icon name="loader-circle" className="spin" />} Read its design
                </button>
                <span className="muted">{canEdit ? `${d.references.length} of ${d.max_per_product}` : ADMIN_ONLY}</span>
              </form>
            )}
            {d.references.length ? (
              d.references.map((r) => (
                <Reference
                  key={r.id}
                  reference={r}
                  disabled={busy || !canEdit}
                  onUse={() =>
                    act(
                      () => api.put(`${path}/${r.id}/use`, { in_use: !r.in_use }),
                      r.in_use ? 'It is no longer followed.' : 'The next page follows it.',
                    )
                  }
                  onRemove={() => remove(r)}
                />
              ))
            ) : (
              <Empty icon="compass" title="No design reference yet">
                Name a site whose look you like and its design is read into measures you can look at before anything follows them.
              </Empty>
            )}
            <p className="muted bk-note">{d.keeps}</p>
          </>
        )}
      </Load>
    </Panel>
  );
}

const COLOURS = [
  ['ground', 'Ground'],
  ['surface', 'Panels'],
  ['text', 'Text'],
  ['accent', 'Accent'],
  ['second', 'Second accent'],
];
const PICTURE = {
  full_width: 'a picture that fills the width',
  side: 'a picture beside the headline',
  below: 'a picture under the headline',
  none: 'no picture: the headline alone',
};
const px = (n, words = '') => (Number.isFinite(n) ? `${n} px${words}` : '');
const joined = (...parts) => parts.filter(Boolean).join(', ');

function Reference({ reference: r, disabled, onUse, onRemove }) {
  const m = r.measures || {};
  const type = m.type || {};
  const face = (key, size) => joined(type.families?.[key], px(type.sizes?.[size]));
  const view = m.first_view || {};
  return (
    <Panel
      title={r.host || r.address}
      hint={r.description}
      actions={
        <>
          {r.in_use && <Badge tone="ok">In use</Badge>}
          <button type="button" className="btn btn-sm" disabled={disabled} onClick={onUse}>
            {r.in_use ? 'Stop following it' : 'Follow it'}
          </button>
          <button type="button" className="btn btn-sm btn-ghost" disabled={disabled} onClick={onRemove}>
            Remove
          </button>
        </>
      }
    >
      <div className="bk-swatches">
        {COLOURS.map(([key, label]) => (
          <Swatch key={key} label={label} value={m.palette?.[key]} />
        ))}
      </div>
      <Facts
        items={[
          ['Headings', face('heading', 'h1')],
          ['Running text', face('body', 'body')],
          ['First view', joined(view.columns === 2 ? 'two columns' : view.columns === 1 ? 'one column' : '', PICTURE[view.picture])],
          [
            'Spacing',
            joined(m.spacing?.word, px(m.spacing?.section_y, ' above and below a section'), px(m.spacing?.gap, ' between items')),
          ],
          ['Corners', joined(m.radius?.word, m.radius?.px < 1000 ? px(m.radius?.px) : '')],
          ['Read', fmt.date(r.read_at)],
        ]}
      />
    </Panel>
  );
}

function Pictures({ base }) {
  const kit = useLoad(() => api.get(`${base}/brand/kit`).then(itemOf), [base]);
  return (
    <Panel title="Picture references" hint="They go with every image and video request, so what is made looks like you.">
      <Load state={kit}>
        {({ references: r }) => {
          const tiles = [
            r?.logo?.url && ['Logo mark', r.logo.url],
            r?.board?.url && ['Palette board', r.board.url],
            ...(r?.site || []).filter((s) => s?.url).map((s) => [`Your site, ${s.viewport === 'mobile' ? 'phone' : 'desktop'}`, s.url]),
            r?.kept?.url && ['The picture you kept', r.kept.url],
          ].filter(Boolean);
          if (!tiles.length)
            return <p className="muted bk-note">No picture references yet. They are captured from your live site once it is published.</p>;
          return (
            <div className="bk-cards">
              {tiles.map(([label, src]) => (
                <div key={src} className="bk-media">
                  <Picture src={src} alt={label} className="bk-media-picture" fit="contain" fallback={<Icon name="image" />} />
                  <span className="bk-media-words">{label}</span>
                </div>
              ))}
            </div>
          );
        }}
      </Load>
    </Panel>
  );
}
