/**
 * Widgets › Messenger — the chat bubble of the site: its switch, its greeting, its corner, and a test message.
 * The page itself, with its routes, is _parts.jsx: every widget has the same one.
 */
import { WidgetPage } from './_parts.jsx';

export default function Messenger() {
  return <WidgetPage id="messenger" openLabel="Open Chats" />;
}
