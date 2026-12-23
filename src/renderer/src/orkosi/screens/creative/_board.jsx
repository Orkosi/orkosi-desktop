/**
 * _board.jsx — one board of the design canvas, seen as a picture: every thing on it where the board has it, its files
 * to keep, files brought in from this computer or by a link, and the quick touches a picture can be given. A change is written to the
 * board with the revision that was read, so a board changed elsewhere meanwhile is refused, never overwritten.
 *
 *   GET  /api/creative/canvas/boards/:id          the board: `doc.nodes`, the conversation, its revision
 *   PUT  /api/creative/canvas/boards/:id          { doc, revision }
 *   GET  /api/creative/canvas/options             the touches a picture can be given, and what each costs
 *   POST /api/creative/canvas/tools               { tool, key, canvas_id } starts one; GET …/tools/:id follows it
 *   POST /api/creative/canvas/assets/import       { url } keeps the picture of a link as a file of the product
 *   POST /api/creative/canvas/assets/upload?product_slug=&app_id=&file_name=   the body is a file of this computer
 */
import { useEffect, useState } from 'react';
import { api, itemOf, seg } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Field, Icon, InBrowser, Load, Modal, Page, Panel, Picture, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { PickFile } from '../brand/_parts.jsx';
import { Download } from './_download.jsx';
import { Clip } from './_parts.jsx';
import { credits } from './_requests.js';

const isMedia = (n) => n.type === 'image' || n.type === 'video';
const TYPES = { image: 'Picture', video: 'Clip' };

/** Where the next thing goes: to the right of everything that is there. */
const nextPlace = (nodes) => ({
  x: nodes.length ? Math.max(...nodes.map((n) => n.x + n.w)) + 40 : 0,
  y: nodes.length ? Math.min(...nodes.map((n) => n.y)) : 0,
  z: nodes.length ? Math.max(...nodes.map((n) => Number(n.z) || 0)) + 1 : 1,
});
const MB = 1024 * 1024;
const FILES = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml,video/mp4,video/webm,video/quicktime';
const nodeId = () => `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Stored files as things on the board, side by side after what is there, each at most 480 wide or high. */
function placed(nodes, files) {
  const at = nextPlace(nodes);
  let x = at.x;
  return files.map(({ file, name, source }, i) => {
    const [fw, fh] = [file.width || 480, file.height || 480];
    const k = Math.min(1, 480 / Math.max(fw, fh));
    const node = {
      id: nodeId(),
      type: file.type === 'video' ? 'video' : 'image',
      key: file.key,
      x,
      y: at.y,
      z: at.z + i,
      w: Math.round(fw * k),
      h: Math.round(fh * k),
      natural_w: fw,
      natural_h: fh,
      ...(file.type === 'video' ? { seconds: Number(file.seconds) || 0 } : {}),
      name,
      source,
    };
    x += node.w + 24;
    return node;
  });
}

/** The board drawn small: a thing's place is a share of the whole, so it fits any width. */
function Sheet({ nodes }) {
  const shown = nodes.filter((n) => !n.hidden).sort((a, b) => (a.z || 0) - (b.z || 0));
  const [box, setBox] = useState(null);
  const [width, setWidth] = useState(800);
  useEffect(() => {
    if (!box) return undefined;
    const watch = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    watch.observe(box);
    return () => watch.disconnect();
  }, [box]);
  if (!shown.length) return <p className="ok-none muted">Nothing on this board yet.</p>;
  const pad = 24;
  const x0 = Math.min(...shown.map((n) => n.x)) - pad;
  const y0 = Math.min(...shown.map((n) => n.y)) - pad;
  const w = Math.max(...shown.map((n) => n.x + n.w)) + pad - x0;
  const h = Math.max(...shown.map((n) => n.y + n.h)) + pad - y0;
  const scale = Math.min(width / w, 560 / h);
  const left = (width - w * scale) / 2;
  return (
    <div ref={setBox} className="cr-board" style={{ height: h * scale }} role="img" aria-label="The board as a picture">
      {shown.map((n) => (
        <div
          key={n.id}
          className={`cr-node is-${n.type}`}
          style={{
            left: left + (n.x - x0) * scale,
            top: (n.y - y0) * scale,
            width: n.w * scale,
            height: n.h * scale,
            transform: n.rotation ? `rotate(${n.rotation}deg)` : undefined,
            // the customer's own words on their own board: the size, weight and colour they gave them
            ...(n.type === 'text'
              ? { fontSize: (n.font_size || 32) * scale, fontWeight: n.weight === 'bold' ? 700 : 400, textAlign: n.align, color: n.color }
              : n.type === 'note'
                ? { fontSize: Math.max(7, 14 * scale) }
                : {}),
          }}
        >
          {isMedia(n) ? (
            <Picture
              src={n.type === 'video' ? n.poster_url : n.url}
              fit="fill"
              fallback={<Icon name={n.type === 'video' ? 'film' : 'image'} />}
            />
          ) : n.type === 'frame' ? null : (
            n.text
          )}
        </div>
      ))}
    </div>
  );
}

export function Board({ id, changed, onBack, onRename, onDelete }) {
  const { product, toast } = useOrkosi();
  const path = `/creative/canvas/boards/${seg(id)}`;
  const board = useLoad(() => api.get(path).then(itemOf), [path, changed]);
  const options = useLoad(() => api.get('/creative/canvas/options', { product_slug: product.slug }).then(itemOf), [product.slug]);
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [link, setLink] = useState(null);
  const [working, setWorking] = useState(null); // the touch being given: { id, node, label }

  /** Puts new things on the board as it is now, read again so a change made meanwhile is kept. */
  const place = async (make) => {
    const now = itemOf(await api.get(path));
    const nodes = now.doc.nodes;
    return api.put(path, { revision: now.revision, doc: { ...now.doc, nodes: [...nodes, ...make(nodes)] } });
  };

  useEffect(() => {
    if (!working) return undefined;
    const timer = setInterval(async () => {
      const it = await api.get(`/creative/canvas/tools/${seg(working.id)}`).then(itemOf, () => null);
      if (!it || it.status === 'queued' || it.status === 'running') return;
      clearInterval(timer);
      setWorking(null);
      if (it.status !== 'succeeded' || !it.outputs?.length) {
        toast(it.error_message || 'It could not be made. Nothing was changed on the board.');
        return;
      }
      await run(
        () =>
          place((nodes) => {
            const at = nextPlace(nodes);
            return it.outputs.map((o, i) => ({
              id: nodeId(),
              type: 'image',
              key: o.key,
              x: at.x + i * (working.node.w + 24),
              y: working.node.y,
              w: working.node.w,
              h: working.node.h,
              z: at.z + i,
              natural_w: o.width,
              natural_h: o.height,
              name: `${working.node.name || 'Picture'}, ${working.label.toLowerCase()}`,
              source: { kind: 'tool', tool: it.tool },
            }));
          }),
        'Done. The result is beside the others on the board.',
      );
      board.reload(true);
    }, 2000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one follow for each touch that was started
  }, [working]);

  const touch = async (node, tool) => {
    const yes = await confirm({
      title: `${tool.label}?`,
      body: `${tool.hint} It costs ${credits(tool.credits)}. The picture you have stays as it is; the result is put beside it.`,
      yes: tool.label,
    });
    if (!yes) return;
    const out = await run(() =>
      api.post('/creative/canvas/tools', { product_slug: product.slug, tool: tool.id, key: node.key, canvas_id: id }),
    );
    if (out) setWorking({ id: itemOf(out).id, node, label: tool.label });
  };
  const bringIn = async () => {
    const out = await run(async () => {
      const file = itemOf(await api.post('/creative/canvas/assets/import', { product_slug: product.slug, url: link.trim() }));
      return place((nodes) => placed(nodes, [{ file, name: 'Picture from a link', source: { kind: 'import', from: link.trim() } }]));
    }, 'It is on the board.');
    if (!out) return;
    setLink(null);
    board.reload(true);
  };

  /** Files of this computer: each is stored, then all that were taken are put on the board at once. */
  const upload = async (files) => {
    const max = options.data?.limits?.import_max_mb || 15;
    const kept = [];
    for (const file of files.slice(0, 12)) {
      if (file.type.startsWith('image/') && file.size > max * MB) {
        toast(`${file.name} is larger than ${max} MB.`);
        continue;
      }
      const out = await run(() =>
        api.sendBody('/creative/canvas/assets/upload', file, { product_slug: product.slug, app_id: product.appId, file_name: file.name }),
      );
      if (out) kept.push({ file: itemOf(out), name: file.name.replace(/\.[a-z0-9]+$/i, ''), source: { kind: 'upload' } });
    }
    if (!kept.length) return;
    if (await run(() => place((nodes) => placed(nodes, kept)), kept.length === 1 ? 'It is on the board.' : 'They are on the board.'))
      board.reload(true);
  };

  // (a touch that needs the person to paint on the picture is part of the drawing surface)
  const tools = (options.data?.tools || []).filter((t) => t.available !== false && !t.needs);
  const it = board.data;
  return (
    <Page
      title={it?.name || 'Board'}
      hint={it ? `Changed ${fmt.ago(it.updated_at)}` : ''}
      back={{ label: 'All boards', onClick: onBack }}
      actions={
        it && (
          <>
            <PickFile label="Upload files" accept={FILES} multiple disabled={busy} onFile={upload} />
            <button type="button" className="btn" onClick={() => setLink('')}>
              <Icon name="image-plus" /> Add from a link
            </button>
            <button type="button" className="btn" onClick={() => onRename(it)}>
              Rename
            </button>
            <button type="button" className="btn btn-danger" onClick={() => onDelete(it)}>
              Delete
            </button>
          </>
        )
      }
    >
      {asking}
      {working && (
        <p className="cr-note" role="status">
          <Icon name="loader-circle" className="spin" /> {working.label}: this takes up to a minute.
        </p>
      )}
      <Load state={board}>
        {(b) => {
          const files = b.doc.nodes.filter(isMedia);
          return (
            <div className="ok-stack">
              <Sheet nodes={b.doc.nodes} />
              {files.length > 0 && (
                <Panel title="Files on this board" hint="Open one at its full size to keep it.">
                  <div className="cr-outputs">
                    {files.map((n) => (
                      <FileOnBoard key={n.id} node={n} tools={tools} busy={busy || Boolean(working)} onTouch={touch} />
                    ))}
                  </div>
                </Panel>
              )}
              {b.messages?.length > 0 && (
                <Panel title="What was said on this board">
                  <div className="cr-chat">
                    {b.messages.slice(-12).map((m, i) => (
                      <p key={i}>
                        <strong>{m.role === 'user' ? 'You' : 'Orkosi'}</strong> <span className="cr-words">{m.text}</span>
                      </p>
                    ))}
                  </div>
                </Panel>
              )}
              <InBrowser what="Drawing on the board" path={`/app/${seg(product.slug)}/canvas/${seg(b.id)}`}>
                Moving things, writing on the board, painting over a part of a picture and saving the board as one picture happen on the
                canvas itself, which opens in your browser.
              </InBrowser>
            </div>
          );
        }}
      </Load>
      {link !== null && (
        <Modal
          title="Add a picture from a link"
          hint="The picture of a link is copied into your files and put on the board."
          yes="Add it"
          busy={busy}
          disabled={!/^https:\/\/\S+\.\S+/.test(link.trim())}
          onClose={() => setLink(null)}
          onSubmit={bringIn}
        >
          <Field label="Link of the picture" hint="It starts with https://">
            <input className="input" autoFocus value={link} onChange={(e) => setLink(e.target.value)} />
          </Field>
        </Modal>
      )}
    </Page>
  );
}

function FileOnBoard({ node, tools, busy, onTouch }) {
  const name = node.name || TYPES[node.type];
  return (
    <div className="cr-output">
      {node.type === 'video' ? (
        <Clip src={node.url} poster={node.poster_url} label={name} />
      ) : (
        <Picture src={node.url} alt={name} className="cr-full" fit="contain" fallback={<Icon name="image-off" size={22} />} />
      )}
      <div>
        <strong>{name}</strong> <span className="muted">{node.natural_w ? `${node.natural_w} × ${node.natural_h}` : TYPES[node.type]}</span>
      </div>
      <div className="cr-bar">
        <Download
          src={node.url}
          name={`${name}.${String(node.key || '')
            .split('.')
            .pop()}`}
        />
        {node.type === 'image' &&
          tools.map((t) => (
            <button
              key={t.id}
              type="button"
              className="btn btn-sm"
              title={`${t.hint} ${credits(t.credits)}.`}
              disabled={busy}
              onClick={() => onTouch(node, t)}
            >
              {t.label}
            </button>
          ))}
      </div>
    </div>
  );
}
