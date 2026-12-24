/**
 * _seo-views.jsx — the two rows that choose what Organic SEO shows: the seven tabs (_seo-tabs.js), and under them,
 * when the tab in front holds more than one part, a segmented control with its views. A tab with one view has no
 * second row. Both rows are the kit's Tabs; the second is drawn as a segmented control by seo.css (.se-views).
 */
import { Tabs } from '../../kit.jsx';
import { SEO_TABS, seoTabOf } from './_seo-tabs.js';

const ITEMS = SEO_TABS.map(({ id, label }) => ({ id, label }));

/**
 * @param {{ tab: string, view: string, show: (id: string) => void }} props   `show` takes a tab's or a view's id
 */
export function SeoTabs({ tab, view, show }) {
  const group = seoTabOf(tab) || SEO_TABS[0];
  return (
    <div className="se-tabs" data-tab={tab} data-view={view}>
      <Tabs items={ITEMS} value={tab} onChange={show} label="Part of SEO" />
      {group.views.length > 1 && (
        <div className="se-views">
          <Tabs items={group.views} value={view} onChange={show} label={`View of ${group.label}`} />
        </div>
      )}
    </div>
  );
}
