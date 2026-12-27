/**
 * AppLink.jsx — a link that opened the app, or reached it while it was open (orkosi://task/…, product/…,
 * conversation/…, page/…: main/app-links.js). The link is taken from the app once, kept while nobody is signed in
 * or the products are still being read, checked against what the person can see (app-links.js), and then the app
 * is moved there. A link for another workspace the person is in asks first; nothing else is ever done by a link.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { aimOf, arrivedAt, taskRefusal, workspaceOf } from './app-links.js';
import { call, desktop } from './desktop.js';
import { hasUnsavedFiles } from './unsaved.js';
import { api } from './orkosi/api.js';
import { Modal } from './orkosi/kit.jsx';

/**
 * @param {{
 *   signedIn: boolean, withoutAccount: boolean, ready: boolean, me: any, products: any[], role: string|null,
 *   go: (page: string, params?: object) => void, setProduct: (slug: string) => void,
 *   toast: (words: string, kind?: string) => void, onWho: (who: any) => void, refresh: () => any,
 *   showSignIn: () => Promise<any>,
 * }} deps
 * @returns {{ asking: import('react').ReactNode }}
 */
export function useAppLinks(deps) {
  const [pending, setPending] = useState(null);
  const [ask, setAsk] = useState(null); // { target, company }
  const latest = useRef(deps);
  latest.current = deps;

  const take = useCallback(
    () =>
      call('links:take')
        .then((target) => target && setPending(target))
        .catch(() => {}),
    [],
  );
  useEffect(() => {
    take();
    return desktop.on('app:link', take);
  }, [take]);

  const { signedIn, withoutAccount, ready, me } = deps;
  useEffect(() => {
    if (!pending) return;
    const now = latest.current;
    if (!signedIn) {
      // kept for the sign-in; a person working in folders without an account is shown the sign-in screen
      if (withoutAccount) {
        now.toast('Sign in to Orkosi to open this link.', 'ok');
        if (!hasUnsavedFiles()) now.showSignIn().catch(() => {});
      }
      return;
    }
    if (!ready) return;
    const target = pending;
    setPending(null);
    const follow = () => {
      const where = workspaceOf(target, me);
      if (where.none) return now.toast('This link is for a workspace you are not in.');
      if (where.company) return setAsk({ target, company: where.company });
      const aim = aimOf(target, { products: now.products, role: now.role });
      if (aim.refuse) return now.toast(aim.refuse);
      const arrive = (product) => {
        if (product) now.setProduct(product);
        now.go(aim.page, aim.params);
      };
      if (!aim.ask) return arrive(aim.product);
      // a task or a conversation: Orkosi is asked for it, and only one it answers is opened
      return api.get(aim.ask).then(
        (body) => {
          const got = arrivedAt(target, body, { products: now.products });
          if (got.refuse) return now.toast(got.refuse);
          return arrive(got.product);
        },
        (err) => now.toast(target.kind === 'task' ? taskRefusal(target) : `This link could not be opened. ${err.message}`),
      );
    };
    follow();
  }, [pending, signedIn, withoutAccount, ready, me]);

  const switchTo = () => {
    const { target, company } = ask;
    setAsk(null);
    if (hasUnsavedFiles()) return latest.current.toast('Save your open files before switching workspaces.');
    return call('session:act-for', company.id)
      .then((next) => {
        latest.current.onWho(next);
        if (next.connectRefused) latest.current.toast(next.connectRefused);
        // followed again once the products of that workspace are read; the workspace is now the person's own
        setPending({ ...target, workspace: null });
      })
      .catch((err) => latest.current.toast(err.message))
      .finally(() => latest.current.refresh());
  };
  const asking = ask ? (
    <Modal title="Open this link in another workspace?" onClose={() => setAsk(null)} onSubmit={switchTo} yes="Switch workspace">
      <p>
        This link is for <strong>{ask.company.name}</strong>. The app now shows{' '}
        <strong>{(me?.companies || []).find((c) => c.id === (me?.active_tenant_id || me?.tenant_id))?.name || 'your workspace'}</strong>.
        Switching changes nothing in either workspace; the link only opens a page.
      </p>
    </Modal>
  ) : null;
  return { asking };
}
