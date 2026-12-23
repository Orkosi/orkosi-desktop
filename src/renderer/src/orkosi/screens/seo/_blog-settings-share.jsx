/**
 * _blog-settings-share.jsx — the connected social accounts as a list of ticks: which ones get a draft post when
 * an article is published. An account that needs reconnecting is listed, cannot be ticked, and says why.
 *
 *   GET /api/marketing/social/accounts?product_slug   the connected accounts
 */
import { api, listOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Failed, Skeleton, useLoad } from '../../kit.jsx';
import { NetworkMark } from '../../NetworkMark.jsx';
import { accountName, accountUsable, platformWords, ticked } from './_blog-settings.js';

export function ShareAccounts({ value, onChange, max, disabled, problem }) {
  const { product, go } = useOrkosi();
  const read = useLoad(() => api.get('/marketing/social/accounts', { product_slug: product.slug }), [product.slug]);
  if (read.loading) return <Skeleton rows={2} cols={2} />;
  if (read.error) return <Failed error={read.error} onRetry={() => read.reload()} />;
  const accounts = listOf(read.data, 'items', 'accounts');
  if (!accounts.length)
    return (
      <p className="muted bl-generate-note">
        No social accounts are connected yet.{' '}
        <button type="button" className="ok-out" onClick={() => go('social')}>
          Connect one in Social first.
        </button>
      </p>
    );
  const picked = new Set((value || []).map(Number));
  const full = Boolean(max) && picked.size >= max;
  return (
    <div className="bl-accounts-box">
      <ul className="bl-accounts">
        {accounts.map((a) => {
          const usable = accountUsable(a);
          const on = picked.has(Number(a.id));
          return (
            <li key={a.id} className={`bl-account ${usable ? '' : 'is-off'}`}>
              <label className="se-inline">
                <input
                  type="checkbox"
                  checked={on}
                  disabled={disabled || !usable || (!on && full)}
                  onChange={(e) => onChange(ticked(value, a.id, e.target.checked))}
                />
                <NetworkMark id={a.platform} size={14} tile />
                <span className="bl-account-words">
                  <span>{accountName(a)}</span>
                  <span className="muted">
                    {platformWords(a.platform)}
                    {usable ? '' : ', reconnect it in Social first'}
                  </span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {problem && accounts.some(accountUsable) && <p className="ok-field-error">{problem}</p>}
      {full && <p className="muted bl-generate-note">That is the most accounts a blog shares to.</p>}
    </div>
  );
}
