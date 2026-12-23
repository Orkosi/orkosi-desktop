/**
 * Widgets › Blog — the blog of the site: its switch and where it runs. The articles are on Organic SEO › Blog.
 * The page itself, with its routes, is _parts.jsx: every widget has the same one.
 */
import { WidgetPage } from './_parts.jsx';

export default function BlogWidget() {
  return <WidgetPage id="blog" part="blog" openLabel="Open the articles" />;
}
