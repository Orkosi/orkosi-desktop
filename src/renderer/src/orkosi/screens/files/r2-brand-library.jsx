/**
 * r2-brand-library.jsx — the Files page as a library: the kinds of file at this level with their counts, list or
 * tiles, the tiles themselves (a picture in its frame, a clip with its mark, any other file with its glyph), the
 * footer's words and pages, the line that names the studio of a generated folder, storage that is not reachable,
 * and a clip or a note on a file's own page. r2-brand-files-model.js says the words; this draws them.
 *
 *   GET /api/customer-files/download?key=…   { url }: a picture of the bucket is shown through its hour-long address
 */
import { api } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Empty, Icon, Picture, Tabs, fmt, useLoad } from '../../kit.jsx';
import { extLabel, footerWords, iconOf, isVisual, pageOf, studioOfPrefix } from './r2-brand-files-model.js';
import './r2-brand-files.css';

/** The kinds as chips with their counts, and the choice of list or tiles. */
export function KindBar({ kinds, kind, onKind, view, onView }) {
  return (
    <div className="r2f-bar">
      <Tabs label="Kind of file" items={kinds} value={kind} onChange={onKind} />
      <span className="r2f-views" role="group" aria-label="Show as">
        <button type="button" aria-pressed={view === 'grid'} aria-label="Show as tiles" onClick={() => onView('grid')}>
          <Icon name="layout-grid" size={13} /> Tiles
        </button>
        <button type="button" aria-pressed={view === 'list'} aria-label="Show as a list" onClick={() => onView('list')}>
          <Icon name="list" size={13} /> List
        </button>
      </span>
    </div>
  );
}

/** A picture of the bucket has no public address: its hour-long one is asked for, then shown. */
function SignedPicture({ file }) {
  const link = useLoad(() => api.get('/customer-files/download', { key: file.key }), [file.key]);
  if (!link.data?.url) return <Icon name={link.error ? 'image-off' : 'loader-circle'} size={22} className={link.error ? '' : 'spin'} />;
  return <Picture src={link.data.url} alt="" fit="cover" fallback={<Icon name="image-off" size={22} />} />;
}

function Face({ row }) {
  if (row.dir)
    return (
      <span className="r2f-face is-folder">
        <Icon name="folder" size={28} />
      </span>
    );
  if (row.type === 'image')
    return (
      <span className="r2f-face">
        {row.url ? (
          <Picture src={row.url} alt="" fit="cover" fallback={<Icon name="image-off" size={22} />} />
        ) : (
          <SignedPicture file={row} />
        )}
      </span>
    );
  return (
    <span className="r2f-face">
      <Icon name={iconOf(row)} size={28} />
      {row.type === 'video' && (
        <span className="r2f-mark">
          <Icon name="play" size={11} /> Clip
        </span>
      )}
    </span>
  );
}

/** The level as tiles: folders first, then the files, each with its kind and size. */
export function Grid({ rows, onRow, fromOf }) {
  return (
    <div className="r2f-grid" role="list" aria-label="Files">
      {rows.map((r) => (
        <div key={r.key} role="listitem">
          <button type="button" className="r2f-tile" onClick={() => onRow(r)} aria-label={r.dir ? `Open ${r.name}` : r.name}>
            <Face row={r} />
            <span className="r2f-tile-words">
              <span className="r2f-tile-name">{r.name}</span>
              <span className="r2f-tile-meta muted">
                {r.dir ? (
                  <span>Folder</span>
                ) : (
                  <>
                    {extLabel(r) && <Badge>{extLabel(r)}</Badge>}
                    {fromOf(r) && <Badge>{fromOf(r)}</Badge>}
                    {r.size ? <span>{fmt.bytes(r.size)}</span> : null}
                  </>
                )}
              </span>
            </span>
          </button>
        </div>
      ))}
    </div>
  );
}

/** Under the rows: what is at this level, and the pages when there are more than one. */
export function Foot({ folders, files, meta, onPage }) {
  const page = pageOf(meta);
  return (
    <div className="r2f-foot">
      <span className="muted">{footerWords({ folders, files, total: page.total })}</span>
      {page.pages > 1 && (
        <nav aria-label="Pages of files">
          <button type="button" className="btn btn-sm" disabled={page.page <= 1} onClick={() => onPage(page.offset - page.limit)}>
            Previous
          </button>
          <span className="muted">
            Page {page.page} of {page.pages}
          </span>
          <button type="button" className="btn btn-sm" disabled={page.page >= page.pages} onClick={() => onPage(page.offset + page.limit)}>
            Next
          </button>
        </nav>
      )}
    </div>
  );
}

const STUDIO = {
  image: ['Image generation', 'image-generation', 'These pictures were made by Image generation and kept for this product.'],
  video: ['Video generation', 'video-generation', 'These clips were made by Video generation and kept for this product.'],
};
/** In the folder of what a studio kept: which studio, and the way to its list, where each piece has its words. */
export function StudioNote({ prefix }) {
  const { product, go } = useOrkosi();
  const kind = studioOfPrefix(prefix, product?.slug);
  if (!kind) return null;
  const [name, page, words] = STUDIO[kind];
  return (
    <p className="r2f-note muted">
      <Icon name="sparkles" size={13} /> {words}
      <button type="button" className="ok-out" onClick={() => go(page, { tab: 'made' })}>
        Open {name}
      </button>
    </p>
  );
}

/** Storage not reachable: a state of the page, in calm words, and a way to look again. */
export function StorageDown({ onRetry }) {
  return (
    <Empty
      icon="cloud-off"
      title="File storage is not reachable right now"
      action={
        <button type="button" className="btn btn-sm" onClick={onRetry}>
          <Icon name="rotate-cw" /> Look again
        </button>
      }
    >
      Orkosi has been told. Nothing is needed on your side and your files are safe.
    </Empty>
  );
}

/** On a file's own page: a clip plays; a document says how it opens. Pictures are the page's own. */
export function Shown({ file, url }) {
  if (file.type === 'video' && url) return <video className="r2f-clip" controls preload="metadata" src={url} aria-label={file.name} />;
  if (!isVisual(file))
    return (
      <p className="r2f-note muted">
        <Icon name={iconOf(file)} size={14} />
        {extLabel(file) === 'PDF'
          ? 'A PDF opens on this computer once it is saved here.'
          : 'This kind of file is not shown here. Save it on this computer to open it.'}
      </p>
    );
  return null;
}
