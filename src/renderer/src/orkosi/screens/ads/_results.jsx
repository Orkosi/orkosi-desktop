/**
 * _results.jsx — the Results tab of Ads: what the business earned beside what the ads cost, month by month, the
 * goals set for it (_results-business.jsx), and which creatives bring the results (_results-creatives.jsx).
 *
 * "Make more like this" and "Make a fresh version" open the generator of the Creatives tab with the brief written in
 * (`show('creatives', { brief })`); nothing is spent until the person asks for it there.
 */
import Business from './_results-business.jsx';
import Creatives from './_results-creatives.jsx';
import './ads-b.css';

export default function ResultsTab({ show }) {
  const make = (creative, why) => {
    const name = creative?.headline || creative?.name || 'this ad';
    const brief =
      why === 'more'
        ? `More ads like "${name}": the same offer and audience, a new photo and a new first line.`
        : `A fresh version of "${name}": the same offer and audience, a new photo and a new first line.`;
    show?.('creatives', { brief });
  };
  return (
    <div className="ok-stack">
      <Business />
      <Creatives onMake={show ? make : undefined} />
    </div>
  );
}
