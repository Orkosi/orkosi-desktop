/**
 * r2-acct-settings.js — what the Settings pages work out themselves: the team's two tiles, where a signed-in device
 * is (a port of the website's lib/auth-sessions.js whereText: the place is a name, never "11, PT"), and the GitHub
 * repositories as a share. No React, no formatting beyond what is handed in.
 */

const known = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** The two tiles: the people in the workspace and the invitations still open. */
export function teamTiles(members, invites) {
  const people = Array.isArray(members) ? members : [];
  const pending = (Array.isArray(invites) ? invites : []).filter((i) => i.status === 'pending');
  return { members: people.length, pending: pending.length, owners: people.filter((m) => m.role === 'owner').length };
}

/** A region the server names in words; a code ("11", "MD") is not a place a person reads. */
export function regionName(region) {
  const value = typeof region === 'string' ? region.trim() : '';
  return value.length > 3 && !/\d/.test(value) ? value : '';
}

/** "Lisboa, Portugal", "Portugal", or 'Place not known'. `countryOf(code)` names a country code. */
export function whereWords(row, countryOf) {
  const parts = [regionName(row?.region), countryOf(row?.country)].filter(Boolean);
  return parts.length ? parts.join(', ') : 'Place not known';
}

/** The repositories open to the person against all of them: the share for a meter, the words beside it. */
export function reposMeter(repos) {
  const total = known(repos?.total) ?? 0;
  const open = Math.min(known(repos?.open) ?? 0, total);
  const failed = known(repos?.failed) ?? 0;
  if (!total) return { total, open, failed, share: null, words: 'No repository to open yet.' };
  const words =
    open >= total
      ? total === 1
        ? 'Your repository is open.'
        : `All ${total} repositories are open.`
      : `${open} of ${total} ${total === 1 ? 'repository' : 'repositories'} open.${failed ? ` ${failed} could not be opened.` : ''}`;
  return { total, open, failed, share: open / total, words };
}
