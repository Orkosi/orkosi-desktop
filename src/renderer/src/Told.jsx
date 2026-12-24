/**
 * Told.jsx — what the coding tool was told about a task, in one quiet line of the task's workspace: "Told to Claude
 * Code: the task, the product's facts, the brand rule, the design procedure, 2 skills". Each is a file the app wrote
 * into the folder (brief.js) and opens in the app's own file view; a short section stands in TASK.md itself. When
 * Orkosi sent no brief, the line names only the task.
 */
import { Icon } from './icons.jsx';
import './Told.css';

/**
 * @param {{ workspace: any, tool: { name: string }|null|undefined, onOpen: (path: string) => void }} props
 *   `workspace.told`: `[{ words, path }]` as workspaces.js kept it at the take
 */
export default function Told({ workspace, tool, onOpen }) {
  if (workspace.kind === 'folder') return null;
  const told = Array.isArray(workspace.told) && workspace.told.length ? workspace.told : [{ words: 'the task', path: '.orkosi/TASK.md' }];
  return (
    <div className="told" role="note" aria-label="What the coding tool was told">
      <Icon name="info" />
      <span className="told-words">
        Told to {tool?.name || 'your coding tool'}:{' '}
        {told.map((one, i) => (
          <span key={`${one.path}:${one.words}`}>
            {i > 0 ? ', ' : ''}
            <button type="button" className="link told-file" title={`Open ${one.path}`} onClick={() => onOpen(one.path)}>
              {one.words}
            </button>
          </span>
        ))}
        .
      </span>
    </div>
  );
}
