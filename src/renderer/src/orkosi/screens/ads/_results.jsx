/**
 * _results.jsx — the Results tab of Ads: what the business earned beside what the ads cost, month by month, the
 * goals set for it (_results-business.jsx), and which creatives bring the results (_results-creatives.jsx).
 *
 * "Make more like this" and "Make a fresh version" lead to the Creatives tab, where the generator is: the brief it
 * would start from is said in a notice, since the generator takes no seed from another tab yet.
 */
import { useOrkosi } from '../../context.js';
import Business from './_results-business.jsx';
import Creatives from './_results-creatives.jsx';
import './ads-b.css';

export default function ResultsTab({ show }) {
  const { toast } = useOrkosi();
  const make = (creative, why) => {
    const name = creative?.headline || creative?.name || 'this ad';
    toast(
      why === 'more'
        ? `Under Creatives, generate more ads like "${name}": the same offer and audience, a new photo and a new first line.`
        : `Under Creatives, generate a fresh version of "${name}": the same offer and audience, a new photo and a new first line.`,
      'ok',
    );
    show?.('creatives');
  };
  return (
    <div className="ok-stack">
      <Business />
      <Creatives onMake={show ? make : undefined} />
    </div>
  );
}
