// The ledger total includes adjustments. The task price, estimate and token counts are not charges.
export function creditCount(value) {
  if (typeof value === 'string' && /^\d+(?:\.\d)?$/.test(value)) value = Number(value);
  return typeof value === 'number' && Number.isSafeInteger(value * 10) && value >= 0 ? value : null;
}

export function chargedCredits(credits) {
  return credits?.counting ? null : creditCount(credits?.charged?.total);
}

export function stale(row, now) {
  return !Number.isFinite(row?.at) || row.at <= 0 || now - row.at >= 15 * 60000 || row.at > now || Boolean(row.reset && row.reset <= now);
}

export function currentWindow(report, now) {
  return report?.windows?.find((row) => !stale({ ...row, at: row.at ?? report.at }, now));
}

export function exactCredits(value) {
  const n = creditCount(value);
  return n === null ? null : n.toLocaleString() + (n === 1 ? ' credit' : ' credits');
}

// A provider receipt belongs to a single call, independently of the customer's credit ledger.
export function providerReceipt(receipt) {
  const usd = receipt?.usd;
  if (receipt?.kind !== 'reported' || !Number.isFinite(usd) || usd < 0 || usd >= 1e6 || Number(usd.toFixed(8)) !== usd) return null;
  return 'Provider reported USD ' + usd.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 8 }) + ' per call';
}

export function apiEstimate(usd) {
  if (!Number.isFinite(usd) || usd < 0) return null;
  if (usd > 0 && usd < 1e-8) return 'under USD 0.00000001';
  return usd.toLocaleString(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 8 });
}
