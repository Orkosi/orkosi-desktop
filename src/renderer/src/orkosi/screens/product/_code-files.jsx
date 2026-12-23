/**
 * _code-files.jsx — the files of a branch, a folder at a time, and one file read in the app's code editor.
 *
 *   GET /api/customer-apps/:app/code/files?path=…&branch=…
 *   GET /api/customer-apps/:app/code/file?path=…&branch=…
 */
import { useState } from 'react';
import { api, itemOf, listOf } from '../../api.js';
import { Copy, Empty, Icon, Load, fmt, useLoad } from '../../kit.jsx';
import { CodePane, appPath } from './_parts.jsx';

function Crumbs({ folder, onGo }) {
  const parts = folder ? folder.split('/') : [];
  return (
    <span className="pd-crumbs">
      <button type="button" onClick={() => onGo('')}>
        All files
      </button>
      {parts.map((name, i) => (
        <span key={i}>
          /
          <button type="button" onClick={() => onGo(parts.slice(0, i + 1).join('/'))}>
            {name}
          </button>
        </span>
      ))}
    </span>
  );
}

function FileView({ app, branch, path }) {
  const file = useLoad(() => api.get(`${appPath(app)}/code/file`, { path, branch }).then(itemOf), [app.id, branch, path]);
  return (
    <Load state={file}>
      {(f) => (
        <>
          <div className="pd-file-head">
            <span className="mono">{f.path}</span>
            <span className="muted">{fmt.bytes(f.size)}</span>
            {!f.binary && <Copy text={f.content} label="Copy text" />}
          </div>
          {f.binary ? (
            <Empty icon="file" title="This file is not text">
              A picture, a font or another file made of data. It is kept in the repository with the rest.
            </Empty>
          ) : (
            <CodePane path={f.path} text={f.content} readOnly />
          )}
        </>
      )}
    </Load>
  );
}

export function CodeFiles({ app, branch }) {
  const [folder, setFolder] = useState('');
  const [path, setPath] = useState('');
  const files = useLoad(
    () => api.get(`${appPath(app)}/code/files`, { branch, ...(folder ? { path: folder } : {}) }),
    [app.id, branch, folder],
  );
  const up = folder.split('/').slice(0, -1).join('/');
  return (
    <div className="pd-files">
      <div className="pd-side">
        <div className="pd-side-head">
          <Crumbs folder={folder} onGo={setFolder} />
        </div>
        <div className="pd-tree">
          {folder && (
            <button type="button" className="pd-tree-row" onClick={() => setFolder(up)}>
              <Icon name="arrow-left" size={13} />
              <span>Back</span>
            </button>
          )}
          <Load state={files}>
            {(body) =>
              [...listOf(body)]
                .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1))
                .map((f) => (
                  <button
                    key={f.path}
                    type="button"
                    className={`pd-tree-row ${path === f.path ? 'is-current' : ''}`}
                    onClick={() => (f.type === 'dir' ? setFolder(f.path) : setPath(f.path))}
                    title={f.path}
                  >
                    <Icon name={f.type === 'dir' ? 'folder' : 'file'} size={13} />
                    <span>{f.name}</span>
                  </button>
                ))
            }
          </Load>
        </div>
      </div>
      <div className="pd-main">
        {path ? (
          <FileView app={app} branch={branch} path={path} />
        ) : (
          <Empty icon="file-code" title="Choose a file to read it">
            To change one, open it in the Code editor.
          </Empty>
        )}
      </div>
    </div>
  );
}
