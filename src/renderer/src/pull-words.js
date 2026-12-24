/**
 * pull-words.js — what the card of a pull request (a merge request on GitLab) says: the words of its checks, and
 * which of its lines are shown. Once merged, only the merged state: what its review and its checks said on the way
 * is over.
 */

/** What the checks of a pull request say, in one line. On GitLab the one check is the pipeline, its jobs its parts. */
export function checksWords({ passed, failed, running, total }, { gitlab = false } = {}) {
  const one = gitlab ? 'pipeline' : 'check';
  if (!total) return `No ${one}s on it`;
  if (failed) return total === 1 ? `The ${one} failed` : `${failed} of ${total} ${one}s failed`;
  if (running) return `${passed} of ${total} ${one}s passed, ${running} still running`;
  return total === 1 ? `The ${one} passed` : `All ${total} ${one}s passed`;
}

/** The lines the card shows for `pull`. */
export function pullCard(pull) {
  const merged = pull.state === 'MERGED';
  const failing = Array.isArray(pull.failing) ? pull.failing : [];
  return {
    merged,
    review: !merged && Boolean(pull.review),
    checks: !merged,
    failing: merged ? [] : failing,
    ask: !merged && failing.length > 0 && ['OPEN', 'DRAFT'].includes(pull.state),
  };
}
