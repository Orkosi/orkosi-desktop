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
