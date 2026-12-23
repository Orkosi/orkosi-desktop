/**
 * _blog-where.jsx — the one line above the articles that says where published articles appear: the product's own
 * site at the blog's address; a website hosted elsewhere through its publishing connections; or, with neither set
 * up, that an article stays here until one is, with the way to both. A site hosted here whose blog is not switched
 * on is never promised an address. The website's BlogWhere.jsx, ported; the rules are in ./_blog-rules.js.
 */
import { Icon, Out } from '../../kit.jsx';
import { breadcrumbUrl } from './_blog-helpers.js';
import { EXTERNAL_NOTE, MISSING_NOTE, NONE_NOTE, NOWHERE_NOTE, TEST_COPY_NOTE, blogWhereState, testCopySeparate } from './_blog-rules.js';

function Way({ onClick, children }) {
  return (
    <button type="button" className="btn btn-sm btn-ghost" onClick={onClick}>
      {children}
    </button>
  );
}

/**
 * @param {{ settings: object|null, onPublishing?: () => void, onSettings?: () => void }} props
 *   `onPublishing` / `onSettings` open those parts of the Blog
 */
export default function BlogWhere({ settings, onPublishing, onSettings }) {
  if (!settings) return null;
  const state = blogWhereState(settings);
  if (state === 'missing' || state === 'nowhere')
    return (
      <div className="bl-line is-warn" data-where={state}>
        <Icon name="triangle-alert" />
        <div>
          <p>{state === 'missing' ? settings.site?.message || MISSING_NOTE : NOWHERE_NOTE}</p>
          {state === 'nowhere' && (
            <div className="bl-ways">
              {onPublishing && <Way onClick={onPublishing}>Connect your blog</Way>}
              {onSettings && <Way onClick={onSettings}>Name your blog page</Way>}
            </div>
          )}
        </div>
      </div>
    );
  return (
    <p className="bl-line" data-where={state}>
      {state === 'address' ? (
        <>
          {testCopySeparate(settings) ? 'Articles you publish appear on your live site at' : 'Articles you publish appear at'}{' '}
          <Out href={settings.blog_url}>{breadcrumbUrl(settings.blog_url)}</Out>.{testCopySeparate(settings) ? ` ${TEST_COPY_NOTE}` : ''}
        </>
      ) : state === 'external' ? (
        EXTERNAL_NOTE
      ) : (
        NONE_NOTE
      )}
    </p>
  );
}
