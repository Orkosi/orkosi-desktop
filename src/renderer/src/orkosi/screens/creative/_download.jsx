/**
 * _download.jsx — keeps a finished picture or clip on this computer. A file behind Orkosi's own API is saved by the app
 * with the session; one kept on the public file store by its address, without it. The person chooses where it goes.
 */
import { api } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Icon, useAct, useMediaUrl } from '../../kit.jsx';

export function Download({ src, name, label = 'Download' }) {
  const { origin, toast } = useOrkosi();
  const { run, busy } = useAct();
  const url = useMediaUrl()(src);
  if (!url) return null;
  const own = `${origin}/api/`;
  const save = async () => {
    const [path, query = ''] = url.slice(own.length - 1).split('?');
    const out = await run(() =>
      url.startsWith(own) ? api.save(path, Object.fromEntries(new URLSearchParams(query)), name) : api.saveFrom(url, name),
    );
    if (out?.saved) toast('Saved on this computer.', 'ok');
  };
  return (
    <button type="button" className="btn btn-sm" disabled={busy} onClick={save}>
      <Icon name="download" /> {label}
    </button>
  );
}
