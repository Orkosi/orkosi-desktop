/**
 * RowMarks.jsx — the small marks of a folder's line in the left bar: something in it was not seen yet, and that it is
 * muted. Which folders are unread is kept by the app (main/notices.js); it is told here which folder is in front.
 */
import { useEffect, useState } from 'react';
import { Icon } from './icons.jsx';
import { call, desktop } from './desktop.js';
import './RowMarks.css';

const WORDS = {
  done: 'Finished while you were elsewhere',
  asks: 'Asked while you were elsewhere',
  waits: 'Waited while you were elsewhere',
};

/** The unread folders (id → why). `front`: the folder drawn now, or null; it counts as seen while the window is in front. */
export function useUnread(front) {
  const [unread, setUnread] = useState({});
  useEffect(() => {
    call('unread:list')
      .then(setUnread)
      .catch(() => {});
    return desktop.on('workspace:unread', setUnread);
  }, []);
  useEffect(() => {
    const say = () => desktop.send('ws:front', document.hasFocus() ? front : null);
    say();
    window.addEventListener('focus', say);
    window.addEventListener('blur', say);
    return () => (window.removeEventListener('focus', say), window.removeEventListener('blur', say));
  }, [front]);
  return unread;
}

/** @param {{ workspace: any, unread: Record<string, string> }} props */
export default function RowMarks({ workspace, unread }) {
  const why = unread[workspace.id];
  return (
    <>
      {why && <span className="ws-unread" role="img" aria-label={WORDS[why]} title={WORDS[why]} />}
      {workspace.muted && (
        <span className="ws-muted" title="Muted: no notices from this folder">
          <Icon name="bell-off" size={12} label="Muted" />
        </span>
      )}
    </>
  );
}
