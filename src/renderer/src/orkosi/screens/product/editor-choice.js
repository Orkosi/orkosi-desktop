export function suggestBranch(now = new Date()) {
  const stamp = now.toISOString().slice(0, 16).replace(/\D/g, '');
  return 'edit/' + stamp.slice(0, 8) + '-' + stamp.slice(8);
}

/** A product preference is shared. Only this person's own choice on this computer may be reopened silently. */
export function editChoice(preview, production, settings, local, names) {
  const single = preview === production;
  const saved = settings.working_branch;
  const offered = saved && saved !== preview && saved !== production && names.includes(saved) ? saved : null;
  const direct = !single && settings.branch_mode === 'direct';
  const reuse = offered && offered === local && (single || settings.branch_mode === 'branch') ? offered : null;
  return { single, direct, offered, reuse };
}

export function validWorkingName(name, preview, production) {
  return (
    !!name &&
    name !== preview &&
    name !== production &&
    name.length <= 200 &&
    !name.startsWith('-') &&
    !name.endsWith('/') &&
    !name.includes('..') &&
    !/[\s~^:?*[\\]/.test(name)
  );
}

export function locallyChosen(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function rememberChoice(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // If storage is unavailable we will ask again next time.
  }
}
