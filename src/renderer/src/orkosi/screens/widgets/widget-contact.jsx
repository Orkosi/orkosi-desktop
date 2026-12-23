/**
 * Widgets › Contact form — the contact form of the site: its switch and where it runs. What it brings is on Leads.
 * The page itself, with its routes, is _parts.jsx: every widget has the same one.
 */
import { WidgetPage } from './_parts.jsx';

export default function ContactWidget() {
  return <WidgetPage id="contact" part="contact" openLabel="Open Leads" />;
}
