/**
 * r2-acct-invoices.js — what Billing › Invoices works out itself: the tokens an invoice carries. Pure, so a test
 * reads it without the kit.
 *
 * The server names `tokens_included`, `tokens_used` and `tokens_overage` on every invoice (B/lib/billing/invoice-list.js),
 * 0 when the plan does not count tokens; the website shows the block only when something was used or went over
 * (W/pages/Invoices/index.jsx), and so does the desktop.
 */

const measured = (value) => value !== undefined && value !== null && Number.isFinite(Number(value));

/** The rows of the tokens block as [name, words] pairs; none when the invoice counts no tokens. */
export function tokenRows(invoice, num = String) {
  const used = measured(invoice?.tokens_used) ? Number(invoice.tokens_used) : 0;
  const over = measured(invoice?.tokens_overage) ? Number(invoice.tokens_overage) : 0;
  if (used <= 0 && over <= 0) return [];
  const rows = [];
  if (measured(invoice.tokens_included)) rows.push(['Included in the plan', num(Number(invoice.tokens_included))]);
  rows.push(['Used', num(used)]);
  if (over > 0) rows.push(['Over the plan', num(over)]);
  return rows;
}
