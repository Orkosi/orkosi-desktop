/**
 * _studio.jsx — the frame Image generation and Video generation share: a new piece on one tab, the pieces made so far
 * on the other, one piece opened in the same screen, and the press that spends (asked first, with its price).
 */
import { useEffect, useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Empty, Failed, Icon, Page, Skeleton, Tabs, useAct, useConfirm } from '../../kit.jsx';
import { PATHS, Pieces, PlanNote, usePieces } from './_parts.jsx';
import { Piece } from './_piece.jsx';
import { upTo } from './_requests.js';
import { PiecesSkeleton, ResultsSummary } from './r2-brand-stages.jsx';

const WORDS = {
  image: { one: 'picture', many: 'pictures', made: 'Pictures made', icon: 'images' },
  video: { one: 'clip', many: 'clips', made: 'Clips made', icon: 'film' },
};

/**
 * Sends requests after asking, and answers the pieces that were started. A set is several requests: when one of them
 * is refused the ones before it are already being made, and that is what the person sees.
 */
export function useMake(kind) {
  const { toast } = useOrkosi();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const w = WORDS[kind];
  const make = async (bodies, price, body = '') => {
    const n = bodies.reduce((sum, b) => sum + (Number(b.variations) || 1), 0);
    const yes = await confirm({
      title: n === 1 ? `Create this ${w.one}?` : `Create these ${n} ${w.many}?`,
      body: [
        body,
        price > 0 ? `It costs ${upTo(price)}. You are charged for what is made.` : 'Uses credits. The amount shows here once it is made.',
      ]
        .filter(Boolean)
        .join(' '),
      yes: 'Create',
    });
    if (!yes) return null;
    const started = [];
    for (const request of bodies) {
      const out = await run(() => api.post(PATHS[kind], request, undefined, { slow: true }));
      if (!out) break;
      started.push(itemOf(out));
    }
    if (started.length) toast(started.length === 1 ? 'It is being made.' : `${started.length} are being made.`, 'ok');
    return started;
  };
  return { make, busy, asking };
}

/**
 * @param {{ kind: 'image'|'video', options: any, appId: string|null, children: (made: (rows: any[]|null) => void) => any,
 *   tabs?: { id: string, label: string }[], extra?: Record<string, (made: (rows: any[]|null) => void) => any> }} props
 */
export function Studio({ kind, options, appId, children, tabs = [], extra = {} }) {
  const { params } = useOrkosi();
  const w = WORDS[kind];
  const [tab, setTab] = useState(params.tab || 'new');
  const [open, setOpen] = useState(params.generation || null);
  const pieces = usePieces(kind);
  // (the page is asked again with another piece while it is already in front: a template that was just made)
  useEffect(() => {
    if (params.generation) setOpen(params.generation);
    else if (params.use_case) {
      setOpen(null);
      setTab('new');
    }
  }, [params.generation, params.use_case]);

  if (open)
    return (
      <Piece
        key={open}
        kind={kind}
        id={open}
        appId={appId}
        onOpen={setOpen}
        onBack={() => {
          setOpen(null);
          setTab('made');
          pieces.reload(true);
        }}
      />
    );

  const made = (rows) => {
    if (!rows?.length) return;
    pieces.reload(true);
    if (rows.length === 1) setOpen(rows[0].id);
    else setTab('made');
  };
  const off = options.data && options.data.available === false;
  const fresh = extra[tab] || children;
  return (
    <Page>
      <Tabs
        label="Show"
        value={tab}
        onChange={setTab}
        items={[
          { id: 'new', label: `New ${w.one}` },
          ...tabs,
          { id: 'made', label: w.made, count: pieces.data ? pieces.total : undefined },
        ]}
      />
      {tab === 'made' ? (
        pieces.error ? (
          <Failed error={pieces.error} onRetry={pieces.reload} />
        ) : !pieces.data ? (
          <PiecesSkeleton />
        ) : pieces.rows.length ? (
          <>
            <ResultsSummary kind={kind} rows={pieces.rows} total={pieces.total} />
            <Pieces rows={pieces.rows} onOpen={setOpen} presets={options.data?.presets} />
            {pieces.more && (
              <div className="row">
                <button type="button" className="btn" onClick={pieces.more}>
                  Show older ones
                </button>
              </div>
            )}
          </>
        ) : (
          <Empty
            icon={w.icon}
            title={`No ${w.one} yet`}
            action={
              <button type="button" className="btn btn-sm btn-primary" onClick={() => setTab('new')}>
                <Icon name="plus" /> New {w.one}
              </button>
            }
          >
            What you create is kept here, with what it cost.
          </Empty>
        )
      ) : options.error ? (
        <Failed error={options.error} onRetry={options.reload} />
      ) : !options.data ? (
        <div className="ok-stack">
          <Skeleton tiles={4} />
          <Skeleton card />
        </div>
      ) : off ? (
        <PlanNote lines={[options.data.unavailable_reason || 'This studio is not available right now.']} plans={false} />
      ) : (
        fresh(made)
      )}
    </Page>
  );
}
