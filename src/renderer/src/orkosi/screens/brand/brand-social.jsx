/**
 * Brand › Social & sharing — the cards people see when a link of the product is shared, the look they are drawn in, a
 * place to make more of them with the person's own words, and every picture kept for the product.
 *
 *   GET    /api/media?product_slug=&limit=200        every stored picture and clip, and what is out of date
 *   POST   /api/media/generate                       draws the set again (free); GET /api/media/jobs/:id follows a long one
 *   POST   /api/media/:id/remake · DELETE /api/media/:id
 *   POST   /api/media/upload                         a picture of the person's own in place of a drawn one
 *   GET    /api/media/studio/previews?set=looks · PATCH /api/customer-apps/:app/brand { social_style }
 *   and, for making cards with the person's words, the routes of _studio.jsx
 */
import { useEffect, useState } from 'react';
import { api, itemOf, listOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import {
  Badge,
  Copy,
  Empty,
  Icon,
  Load,
  Page,
  Panel,
  Picture,
  Stats,
  Tabs,
  fmt,
  useAct,
  useConfirm,
  useLoad,
  useMediaUrl,
} from '../../kit.jsx';
import { Download } from '../creative/_download.jsx';
import { ADMIN_ONLY, PickCards, PickFile, WithBase, readFile, useCanEdit } from './_parts.jsx';
import { CardStudio } from './_studio.jsx';

const NAMES = {
  og: 'Link preview',
  x_card: 'X card',
  linkedin_card: 'LinkedIn card',
  square: 'Square post',
  story: 'Story',
  thumbnail: 'Thumbnail',
  thumbnail_wide: 'Wide thumbnail',
  favicon: 'App icon',
};
const GROUPS = [
  { id: 'cards', label: 'Sharing cards', has: (m) => m.kind === 'og' || m.kind === 'social_card' },
  { id: 'icons', label: 'Thumbnails and icon', has: (m) => m.kind === 'thumbnail' },
  { id: 'made', label: 'Made by you', has: (m) => m.kind === 'generated' || m.kind === 'generated_video' },
];
const SET = ['og', 'x_card', 'linkedin_card', 'square', 'thumbnail', 'thumbnail_wide', 'favicon'];
const isClip = (m) => m.kind === 'generated_video';
const nameOf = (m) =>
  m.kind.startsWith('generated')
    ? m.title || m.alt_text || (isClip(m) ? 'Clip' : 'Picture')
    : m.metadata?.label || NAMES[m.variant] || fmt.words(m.variant);

export default function BrandSocial() {
  const { product } = useOrkosi();
  const [view, setView] = useState('cards');
  const media = useLoad(() => api.get('/media', { product_slug: product.slug, limit: 200 }), [product.slug]);
  return (
    <Page>
      <Tabs
        label="Show"
        value={view}
        onChange={setView}
        items={[
          { id: 'cards', label: 'Cards and pictures' },
          { id: 'look', label: 'Look of the cards' },
          { id: 'studio', label: 'Make a card' },
        ]}
      />
      {view === 'cards' && <Load state={media}>{(b) => <Library body={b} reload={() => media.reload(true)} />}</Load>}
      {view === 'look' && <WithBase>{(base) => <CardLook base={base} onChanged={() => media.reload(true)} />}</WithBase>}
      {view === 'studio' && (
        <CardStudio
          onSaved={() => {
            media.reload(true);
            setView('cards');
          }}
        />
      )}
    </Page>
  );
}

function Library({ body, reload }) {
  const { product, origin, toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [job, setJob] = useState(body.regenerating?.job_id || null);
  const [group, setGroup] = useState('cards');
  const items = listOf(body, 'items');
  const subject = { type: 'product' };

  // a long redraw is a job: followed until it is done, then the cards are read again
  useEffect(() => {
    if (!job) return undefined;
    const timer = setInterval(async () => {
      const it = await api.get(`/media/jobs/${seg(job)}`).then(itemOf, () => null);
      if (!it || (it.status !== 'done' && it.status !== 'failed')) return;
      setJob(null);
      if (it.status === 'failed') toast(it.last_error || 'The cards could not be drawn.');
      else toast('The cards were drawn again.', 'ok');
      reload();
    }, 2000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one follow for each job
  }, [job]);

  const drawAll = async () => {
    const out = await run(async () => {
      const started = [];
      for (const theme of ['light', 'dark'])
        started.push(
          itemOf(
            await api.post('/media/generate', { product_slug: product.slug, subject, variants: SET, theme }, undefined, { slow: true }),
          ),
        );
      return started;
    });
    if (!out) return;
    const long = out.find((o) => o?.job_id);
    if (long) setJob(long.job_id);
    else toast('The cards were drawn again.', 'ok');
    reload();
  };
  const remake = async (m) => {
    const out = await run(() => api.post(`/media/${seg(m.id)}/remake`, {}, undefined, { slow: true }));
    if (!out) return;
    toast(itemOf(out).status === 'unchanged' ? 'It is already up to date.' : 'It was drawn again.', 'ok');
    reload();
  };
  const remove = async (m) => {
    const yes = await confirm({
      title: `Delete this ${isClip(m) ? 'clip' : 'picture'}?`,
      body: 'It goes away for good. A page or a post that shows it loses it too.',
      yes: 'Delete',
      danger: true,
    });
    if (yes && (await run(() => api.del(`/media/${seg(m.id)}`), 'Deleted.'))) reload();
  };
  const replace = async (m, file) => {
    const out = await run(
      async () =>
        api.post('/media/upload', { product_slug: product.slug, variant: m.variant, theme: m.theme, subject, ...(await readFile(file)) }),
      'Your own picture is used now.',
    );
    if (out) reload();
  };

  const off = body.storage?.writable === false ? body.storage.message : body.brand?.resolvable === false ? body.brand.reason : '';
  const preview = `${origin}/api/media/og?product=${encodeURIComponent(product.slug)}&path=/`;
  const shown = items.filter(GROUPS.find((g) => g.id === group).has);
  return (
    <>
      {asking}
      <Stats
        items={[
          { label: 'Pictures and clips', value: fmt.num(body.total ?? items.length) },
          {
            label: 'Out of date',
            value: fmt.num(body.stale || 0),
            tone: body.stale ? 'warn' : undefined,
            hint: body.stale ? 'Drawn before your brand last changed' : 'All drawn with your brand as it is',
          },
        ]}
      />
      <Panel
        title="Link preview"
        hint="The card people see when your link is shared. Every page of your site can have its own: put the path of the page at the end of the address."
        actions={<Copy text={preview} label="Copy the address" />}
      >
        <span className="mono bk-note">{preview}</span>
      </Panel>
      <Panel
        title="Everything kept"
        hint={off || 'Drawing cards from your brand kit is free.'}
        actions={
          <button type="button" className="btn btn-primary" disabled={busy || Boolean(job) || Boolean(off)} onClick={drawAll}>
            <Icon name={job || busy ? 'loader-circle' : 'refresh-cw'} className={job || busy ? 'spin' : ''} />{' '}
            {job ? 'Drawing the cards…' : 'Draw all cards again'}
          </button>
        }
      >
        <Tabs
          label="Kind"
          value={group}
          onChange={setGroup}
          items={GROUPS.map((g) => ({ id: g.id, label: g.label, count: items.filter(g.has).length }))}
        />
        {shown.length ? (
          <div className="bk-cards">
            {shown.map((m) => (
              <Card
                key={m.id}
                media={m}
                busy={busy}
                onRemake={() => remake(m)}
                onRemove={() => remove(m)}
                onReplace={(f) => replace(m, f)}
              />
            ))}
          </div>
        ) : (
          <Empty icon="images" title="Nothing here yet">
            {group === 'made' ? 'Pictures and clips you create and keep show up here.' : 'Draw the cards and they show up here.'}
          </Empty>
        )}
      </Panel>
    </>
  );
}

function Card({ media: m, busy, onRemake, onRemove, onReplace }) {
  const url = useMediaUrl();
  const { toast } = useOrkosi();
  const drawn = !m.kind.startsWith('generated');
  return (
    <div className="bk-media">
      {isClip(m) ? (
        <video className="bk-media-picture" controls preload="metadata" src={url(m.url)} aria-label={nameOf(m)} />
      ) : (
        <Picture
          src={m.url}
          alt={m.alt_text || nameOf(m)}
          className="bk-media-picture"
          fit="contain"
          fallback={<Icon name="image-off" />}
        />
      )}
      <span className="bk-media-words">
        <strong>{nameOf(m)}</strong>
        <span className="muted">
          {[m.width && `${m.width} × ${m.height}`, drawn && fmt.words(m.theme), fmt.ago(m.updated_at)].filter(Boolean).join(' · ')}
        </span>
        <span className="bk-bar">
          {m.stale && <Badge tone="warn">Out of date</Badge>}
          {m.source === 'upload' && <Badge tone="info">Your own</Badge>}
        </span>
        <span className="bk-bar">
          <Download
            src={m.url}
            name={`${m.variant || 'picture'}-${m.theme || ''}.${String(m.key || m.url)
              .split('.')
              .pop()}`}
          />
          {drawn && (
            <>
              <button type="button" className="btn btn-sm" disabled={busy} onClick={onRemake}>
                Draw again
              </button>
              <PickFile
                small
                label="Use my own"
                accept="image/png,image/jpeg,image/webp"
                max={5 * 1024 * 1024}
                disabled={busy}
                onFile={onReplace}
                onTooBig={() => toast('A picture can be up to 5 MB.')}
              />
            </>
          )}
          <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={onRemove}>
            Delete
          </button>
        </span>
      </span>
    </div>
  );
}

/** The look every card is drawn in: four of them, each shown with the product's own brand. */
function CardLook({ base, onChanged }) {
  const { product } = useOrkosi();
  const canEdit = useCanEdit();
  const { run, busy } = useAct();
  const brand = useLoad(() => api.get(`${base}/brand`).then(itemOf), [base]);
  const looks = useLoad(() => api.get('/media/studio/previews', { product_slug: product.slug, set: 'looks' }).then(itemOf), [product.slug]);
  const pick = async (style) => {
    const out = await run(() => api.patch(`${base}/brand`, { social_style: style }), 'Saved. Every card is drawn in it now.');
    if (!out) return;
    brand.setData(itemOf(out));
    onChanged();
  };
  return (
    <Panel
      title="Look of the cards"
      hint={canEdit ? 'Pick one and every card is drawn again in it, which takes a few seconds. Free.' : ADMIN_ONLY}
      actions={busy && <Icon name="loader-circle" className="spin" />}
    >
      <Load state={brand}>
        {(b) => (
          <PickCards
            label="Look of the cards"
            disabled={busy || !canEdit}
            value={b.social?.style}
            onPick={(id) => id !== b.social?.style && pick(id)}
            items={(b.social?.options || []).map((o) => ({
              id: o.key,
              label: o.label,
              hint: o.needs_site ? `${o.pitch} Needs a live site.` : o.pitch,
              picture: looks.data?.items?.find((i) => i.look === o.key)?.src || '',
              badge: o.key === b.social.style ? <Badge tone="ok">In use</Badge> : null,
            }))}
          />
        )}
      </Load>
    </Panel>
  );
}
