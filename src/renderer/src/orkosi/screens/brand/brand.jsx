/**
 * Brand kit — the brand of the product and everything that is drawn from it: the logo, the colours, the typefaces and
 * the words; the look, the kind of pictures and the layout of the site; other sites whose design it follows; and how
 * its ads are drawn.
 *
 *   the kit:         _kit.jsx        /api/customer-apps/:app/brand, /brand/logo-options, /brand/logo-choice, /api/brand/logo
 *   the look:        _looks.jsx      /api/customer-apps/:app/brand/look, /brand/picture-world, /brand/landing-template
 *   the references:  _references.jsx /api/customer-apps/:app/design-references, /brand/kit
 *   the ads:         _ads-look.jsx   /api/marketing/look
 */
import { useState } from 'react';
import { useOrkosi } from '../../context.js';
import { Page, Tabs } from '../../kit.jsx';
import { AdsLook } from './_ads-look.jsx';
import { Kit } from './_kit.jsx';
import { Looks } from './_looks.jsx';
import { WithBase } from './_parts.jsx';
import { References } from './_references.jsx';

const VIEWS = [
  { id: 'kit', label: 'Logo, colours and type', Screen: Kit },
  { id: 'look', label: 'Look of the site', Screen: Looks },
  { id: 'references', label: 'References', Screen: References },
  { id: 'ads', label: 'Look for ads', Screen: AdsLook },
];

export default function Brand() {
  const { params, go, product } = useOrkosi();
  const [view, setView] = useState(params.view || 'kit');
  const { Screen } = VIEWS.find((v) => v.id === view) || VIEWS[0];
  return (
    <Page
      actions={
        <button type="button" className="btn" onClick={() => go('brand-create')}>
          Create for my brand
        </button>
      }
    >
      <Tabs label="Part of the brand" items={VIEWS} value={view} onChange={setView} />
      <WithBase>{(base) => <Screen key={product.slug} base={base} />}</WithBase>
    </Page>
  );
}
