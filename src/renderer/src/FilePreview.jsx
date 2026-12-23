/**
 * FilePreview.jsx — a file shown as what it is and not as its text: a picture, a Markdown file as a page, a CSV or
 * TSV file as a table. Drawn by FilePane.jsx in place of its editor; nothing here changes the file.
 *
 * A picture's bytes come from the main process, inside the workspace's folder and up to a size (main/files.js).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { call } from './desktop.js';
import { Rich } from './ChatView.jsx';
import { CsvError, parseCsv } from './csv/csv-parse.js';
import { detectCsvDelimiter } from './csv/csv-delimiter.js';
import { markdownParts, pictureAt } from './markdown-parts.js';
import './file-preview.css';

const KINDS = {
  md: 'page',
  markdown: 'page',
  mdx: 'page',
  csv: 'table',
  tsv: 'table',
  svg: 'picture',
  png: 'picture',
  jpg: 'picture',
  jpeg: 'picture',
  gif: 'picture',
  webp: 'picture',
  avif: 'picture',
  bmp: 'picture',
  ico: 'picture',
};
/** The button that shows it. */
export const PREVIEW_WORDS = { page: 'Preview', table: 'Table', picture: 'Picture' };

/** How a file can be shown beside its text ('page', 'table', 'picture'), or null. */
export const previewOf = (path) => (path.includes('.') && KINDS[path.split('.').pop().toLowerCase()]) || null;

/** The view a file opens in: a table and a drawing as what they are, a place in the text and a change as text. */
export const firstView = (file) =>
  file.view === 'file' && !file.line && ['table', 'picture'].includes(previewOf(file.path)) ? 'preview' : file.view;

/** @param {{ workspaceId: string, path: string, text?: string, tick: any }} props `text`: what the editor holds, unsaved edits too */
export default function FilePreview({ workspaceId, path, text = '', tick }) {
  const kind = previewOf(path);
  if (kind === 'page') return <Page workspaceId={workspaceId} path={path} text={text} />;
  if (kind === 'table') return <CsvTable path={path} text={text} />;
  return <Picture workspaceId={workspaceId} path={path} tick={tick} />;
}

/** One decimal, the unit read from what is printed (after Orca's src/shared/text/format-bytes.ts). */
function sizeWords(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const kb = Math.round((bytes / 1024) * 10) / 10;
  return kb < 1024 ? `${kb.toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** A picture of the workspace as an address the window can draw; read again when `tick` changes and the file did. */
function usePicture(workspaceId, path, tick) {
  const [picture, setPicture] = useState({ url: null, size: 0, why: null });
  const have = useRef({ stamp: null, url: null });
  useEffect(() => {
    const held = have.current;
    return () => {
      if (held.url) URL.revokeObjectURL(held.url);
      held.url = null;
      held.stamp = null;
    };
  }, [workspaceId, path]);
  useEffect(() => {
    let gone = false;
    call('file:picture', { id: workspaceId, path, known: have.current.stamp })
      .then((now) => {
        if (gone || (!now.tooLarge && !now.data)) return;
        if (have.current.url) URL.revokeObjectURL(have.current.url);
        have.current.url = now.data ? URL.createObjectURL(new Blob([now.data], { type: now.type })) : null;
        have.current.stamp = now.data ? now.stamp : null;
        setPicture({
          url: have.current.url,
          size: now.size,
          why: now.tooLarge
            ? `This picture is too large to show here (${sizeWords(now.size)}). Open the folder in your editor to see it.`
            : null,
        });
      })
      .catch((err) => {
        if (gone) return;
        have.current.stamp = null;
        setPicture({ url: null, size: 0, why: err.message });
      });
    return () => {
      gone = true;
    };
  }, [workspaceId, path, tick]);
  return picture;
}

const ZOOM_STEP = 1.25; // (Orca's)
const MAX_ZOOM = 16;

/** A picture fitted to the pane, larger or smaller by a press, with its size in dots and on the disk. */
function Picture({ workspaceId, path, tick }) {
  const { url, size, why } = usePicture(workspaceId, path, tick);
  const [dots, setDots] = useState(null); // its own size
  const [failed, setFailed] = useState(null); // the address that could not be drawn
  const [zoom, setZoom] = useState(null); // null: fitted
  const img = useRef(null);
  if (why) return <p className="muted pad">{why}</p>;
  if (!url) return <p className="muted pad">Reading…</p>;
  if (failed === url) return <p className="muted pad">This picture could not be drawn. The file may be damaged.</p>;
  const by = (step) => {
    const now = zoom ?? (dots?.width ? img.current.getBoundingClientRect().width / dots.width : 1);
    setZoom(Math.min(MAX_ZOOM, Math.max(0.05, now * step)));
  };
  return (
    <div className="pic">
      <div className={`pic-stage ${zoom === null ? 'is-fit' : ''}`}>
        <img
          ref={img}
          src={url}
          alt={path.split('/').pop()}
          draggable={false}
          style={zoom !== null && dots ? { width: dots.width * zoom } : undefined}
          onLoad={(e) => setDots({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })}
          onError={() => setFailed(url)}
        />
      </div>
      <footer className="pic-bar">
        <button type="button" className="icon-btn" aria-label="Smaller" title="Smaller" onClick={() => by(1 / ZOOM_STEP)}>
          <Icon name="minus" size={14} />
        </button>
        <button type="button" className="icon-btn" aria-label="Larger" title="Larger" onClick={() => by(ZOOM_STEP)}>
          <Icon name="plus" size={14} />
        </button>
        <button
          type="button"
          className={`btn btn-sm ${zoom === null ? 'is-on' : ''}`}
          aria-pressed={zoom === null}
          onClick={() => setZoom(null)}
        >
          Fit
        </button>
        <button type="button" className={`btn btn-sm ${zoom === 1 ? 'is-on' : ''}`} aria-pressed={zoom === 1} onClick={() => setZoom(1)}>
          Actual size
        </button>
        <span className="grow" />
        {dots?.width > 0 && (
          <span className="pic-dots">
            {dots.width} x {dots.height}
          </span>
        )}
        <span>{sizeWords(size)}</span>
      </footer>
    </div>
  );
}

const ROWS = 500; // drawn at once; more by a press
const COLUMNS = 100;
const MOST_CELLS = 500000;

/** A CSV or TSV file as a table: its first row is the head, every row keeps its number. */
function CsvTable({ path, text }) {
  const [shown, setShown] = useState(ROWS);
  const { rows, maxColumns, why } = useMemo(() => {
    try {
      return { ...parseCsv(text, detectCsvDelimiter(path, text), { maxCells: MOST_CELLS }), why: null };
    } catch (err) {
      if (!(err instanceof CsvError)) throw err;
      return { rows: [], maxColumns: 0, why: err.message };
    }
  }, [path, text]);
  if (why) return <p className="muted pad">{why} Its text is one press away.</p>;
  if (rows.length === 0) return <p className="muted pad">This table is empty.</p>;
  const columns = Array.from({ length: Math.min(maxColumns, COLUMNS) }, (_, n) => n);
  const [head, ...body] = rows;
  return (
    <div className="csv">
      <div className="csv-scroll">
        <table aria-label={path}>
          <thead>
            <tr>
              <th className="csv-n" aria-label="Row" />
              {columns.map((c) => (
                <th key={c} title={head[c]}>
                  {head[c]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {body.slice(0, shown).map((row, n) => (
              <tr key={n}>
                <th className="csv-n" scope="row">
                  {n + 1}
                </th>
                {columns.map((c) => (
                  <td key={c} title={row[c]}>
                    {row[c]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {body.length > shown && (
          <button type="button" className="btn btn-sm csv-more" onClick={() => setShown((s) => s + ROWS)}>
            Show more rows
          </button>
        )}
      </div>
      <footer className="pic-bar">
        <span>
          {body.length === 1 ? '1 row' : `${body.length} rows`}, {maxColumns === 1 ? '1 column' : `${maxColumns} columns`}
        </span>
        {body.length > shown && <span>The first {shown} rows are shown.</span>}
        {maxColumns > COLUMNS && <span>The first {COLUMNS} columns are shown.</span>}
      </footer>
    </div>
  );
}

/** A picture inside a page: one of the workspace is drawn, one of the web is only named, so opening a file asks nobody. */
function PagePicture({ workspaceId, file, alt, src }) {
  const at = pictureAt(file, src);
  const known = at && previewOf(at) === 'picture';
  if (!known)
    return /^https?:/.test(src) ? (
      <Rich text={`[${alt.replace(/[[\]]/g, '') || 'A picture on the web'}](${src})`} />
    ) : (
      <Named alt={alt} src={src} />
    );
  return <LocalPicture workspaceId={workspaceId} path={at} alt={alt} />;
}
const Named = ({ alt, src }) => <p className="muted">Picture not shown: {alt || src}</p>;
function LocalPicture({ workspaceId, path, alt }) {
  const { url, why } = usePicture(workspaceId, path, null);
  const [failed, setFailed] = useState(false);
  if (why || failed) return <Named alt={alt} src={path} />;
  return url ? <img src={url} alt={alt} onError={() => setFailed(true)} /> : null;
}

/** A Markdown file as a page, by the renderer the app's chat uses. */
function Page({ workspaceId, path, text }) {
  const parts = useMemo(() => markdownParts(text), [text]);
  if (parts.length === 0) return <p className="muted pad">This file is empty.</p>;
  return (
    <div className="md-scroll">
      <article className="md-page" aria-label={`${path}, as a page`}>
        {parts.map((part, n) => {
          if (part.kind === 'rule') return <hr key={n} />;
          if (part.kind === 'facts' || part.kind === 'code')
            return (
              <pre key={n} className="chat-code">
                {part.text}
              </pre>
            );
          if (part.kind === 'picture')
            return <PagePicture key={`${n}-${part.src}`} workspaceId={workspaceId} file={path} alt={part.alt} src={part.src} />;
          if (part.kind === 'quote')
            return (
              <blockquote key={n}>
                <Rich text={part.text} />
              </blockquote>
            );
          if (part.kind === 'table')
            return (
              <div key={n} className="md-table">
                <table>
                  <thead>
                    <tr>
                      {part.head.map((cell, c) => (
                        <th key={c}>
                          <Rich text={cell} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {part.rows.map((row, r) => (
                      <tr key={r}>
                        {part.head.map((_, c) => (
                          <td key={c}>
                            <Rich text={row[c] || ''} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          return <Rich key={n} text={part.text} />;
        })}
      </article>
    </div>
  );
}
