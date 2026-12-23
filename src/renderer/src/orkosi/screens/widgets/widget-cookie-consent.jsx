/**
 * Widgets › Cookie banner — the cookie banner of the site, in the brand's colours or the person's CookieScript one.
 * The page itself, with its routes, is _parts.jsx: every widget has the same one.
 */
import { WidgetPage } from './_parts.jsx';

export default function CookieWidget() {
  return <WidgetPage id="cookie-consent" />;
}
