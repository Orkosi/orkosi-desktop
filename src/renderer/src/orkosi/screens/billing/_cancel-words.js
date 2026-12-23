/**
 * _cancel-words.js — what "Cancel subscription" offers and says, from GET /billing/cancel-options: the server decides
 * what can be cancelled, by whom and until when; these are the website's own sentences about it.
 */
import { fmt } from '../../kit.jsx';
import { usd } from './_words.js';

export const EVERYTHING = 'all';
export const PLAN_OWNER_ONLY = 'Only the owner of the workspace can end its last subscription.';
const NO_DATE = 'the end of the current billing period';

/** "Brand · Product" when the product has a brand named differently, else the product's name. */
export function nameOf(product) {
  const name = String(product?.name || '').trim() || 'This product';
  const brand = String(product?.brand?.name || '').trim();
  return brand && brand.toLowerCase() !== name.toLowerCase() ? `${brand} · ${name}` : name;
}

export function viewOf(options) {
  const products = Array.isArray(options?.products) ? options.products.filter(Boolean) : [];
  const cancellable = products.filter((p) => p.cancellable === true);
  const sub = options?.subscription || {};
  const everything = options?.can_cancel_plan !== false;
  const base = {
    cancellable,
    settled: products.filter((p) => p.state === 'ending' || p.state === 'cancelled'),
    plan: sub.plan_name || '',
    end: sub.current_period_end || null,
    days: Number(sub.restore_days) > 0 ? Number(sub.restore_days) : null,
    deletes: sub.deletes_after_restore === true,
    everything,
  };
  if (options?.can_manage === false) return { ...base, mode: 'forbidden' };
  if (!sub.live) return { ...base, mode: 'nothing' };
  if (sub.cancel_at_period_end && !cancellable.length) return { ...base, mode: 'scheduled' };
  if (!everything) return { ...base, mode: cancellable.length ? 'picker' : 'owner_only' };
  return { ...base, mode: cancellable.length >= 2 ? 'picker' : 'single' };
}

/** What pressing the button would end: the whole subscription, or one product's. */
export function targetOf(view, choice) {
  if (view.mode === 'single') return { scope: 'subscription', product: view.cancellable[0] || null };
  if (view.mode !== 'picker' || !choice) return null;
  if (choice === EVERYTHING) return view.everything ? { scope: 'subscription', product: null } : null;
  const product = view.cancellable.find((p) => String(p.customer_app_id) === String(choice));
  return product ? { scope: product.ends_subscription ? 'subscription' : 'product', product } : null;
}

export function settledWords(product) {
  if (product?.state === 'cancelled') return 'Already cancelled';
  const when = fmt.date(product?.ends_at);
  return when ? `Already ending on ${when}` : 'Already ending';
}

function afterTheEnd(view) {
  const paused =
    view.mode === 'picker'
      ? 'every product in the workspace is paused: visitors see a holding page and nothing is deleted.'
      : 'your site is paused: visitors see a holding page and nothing is deleted.';
  if (!view.days) return `${paused} Pick a plan again and everything comes back.`;
  const back = `${paused} Pick a plan again within ${view.days} days and everything comes back`;
  return view.deletes ? `${back}; without a plan the workspace is deleted after those ${view.days} days.` : `${back}.`;
}

function planSentence(view, subject, everything = false) {
  const when = fmt.date(view.end);
  const plan = view.plan ? `Your ${view.plan} plan` : 'Your plan';
  const named = subject ? `${plan} for ${subject}` : everything ? 'Every subscription' : plan;
  return when
    ? `${named} stays active until ${when}. After that nothing more is charged and ${afterTheEnd(view)} You can undo this any time before ${when}.`
    : `${named} stays active until ${NO_DATE}, then nothing more is charged. After that ${afterTheEnd(view)} You can undo this any time before then.`;
}

/** What happens when it is pressed, in full. */
export function consequenceOf(options, view, target) {
  if (!target) return '';
  if (view.mode === 'single') return planSentence(view, target.product ? nameOf(target.product) : '');
  if (target.scope === 'subscription') {
    const lead = target.product
      ? `${nameOf(target.product)} is the only product billed, so cancelling it ends the subscription of the workspace.`
      : 'This cancels the subscription of every product in the workspace.';
    return `${lead} ${planSentence(view, '', !target.product)}`;
  }
  const when = fmt.date(target.product.ends_at || view.end) || NO_DATE;
  return (
    `${nameOf(target.product)} stays active until ${when}. After that it is paused and no longer billed, and your monthly total goes ` +
    `from ${usd(options?.monthly_total_cents)} to ${usd(target.product.monthly_total_after_cents)}. Your other products are not affected. ` +
    'You can undo this any time before then.'
  );
}

export function cancelledWords(view, target, result) {
  const when = fmt.date(result?.ends_at || result?.current_period_end || target.product?.ends_at || view.end);
  const ends = when ? `ends on ${when}` : `ends at ${NO_DATE}`;
  const what =
    target.scope === 'product'
      ? nameOf(target.product)
      : view.mode === 'picker' && !target.product
        ? 'Every subscription'
        : view.plan
          ? `Your ${view.plan} plan`
          : 'Your subscription';
  return `${what} ${ends}. You can undo this in Billing any time before then.`;
}
