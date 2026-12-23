/**
 * Widgets › Bookings — the "book now" button of the site: its switch and its set-up. Appointments are on Bookings.
 * The page itself, with its routes, is _parts.jsx: every widget has the same one.
 */
import { WidgetPage } from './_parts.jsx';

export default function BookingsWidget() {
  return <WidgetPage id="bookings" openLabel="Open Bookings" />;
}
