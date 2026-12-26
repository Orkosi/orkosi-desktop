/**
 * CopyLink.jsx — "Copy link": the address that opens the app on what is shown (a task, a page of a product, a page
 * of the workspace), written for this workspace (app-links.js). The app writes it to the clipboard.
 */
import { linkTo, workspaceWord } from '../app-links.js';
import { call } from '../desktop.js';
import { useOrkosi } from './context.js';
import { Icon } from '../icons.jsx';

/**
 * @param {{ target: Parameters<typeof linkTo>[0], words?: boolean }} props `words`: the label beside the icon
 */
export function CopyLink({ target, words = false }) {
  const { me, toast } = useOrkosi();
  const copy = () =>
    call('links:copy', linkTo(target, workspaceWord(me))).then(
      () => toast('Link copied. It opens Orkosi for desktop on this page.', 'ok'),
      (err) => toast(err.message),
    );
  // (the icon alone, at the top of a page, says what it copies: a task's own button beside it says "Copy link")
  const label = words ? 'Copy link' : 'Copy link to this page';
  return (
    <button type="button" className={`btn btn-sm ${words ? '' : 'btn-ghost'} no-drag`} title={label} aria-label={label} onClick={copy}>
      <Icon name="copy" />
      {words && ' Copy link'}
    </button>
  );
}
