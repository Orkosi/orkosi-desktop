/**
 * App.jsx — the app's own interface. On the left one bar: the product, then the work (a new task, a new chat, the
 * tasks and chats one line each: Build.jsx draws them into this bar), then the pages of Orkosi (the same sections,
 * groups and pages as the website's left bar, drawn from a copy of its data: orkosi/nav.js), and at the foot the
 * steps still open, the account and the app's settings. Beside it the place in front: the work on this computer, a
 * page of Orkosi as a screen of the app, or the settings. Nothing of a website is shown anywhere.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { hasUnsavedFiles, unsavedDrafts } from './unsaved.js';
import { Dialog } from './Dialogs.jsx';
import { Icon, Mark } from './icons.jsx';
import { call, desktop } from './desktop.js';
import { buildTaskHere, onShowPage } from './bus.js';
import ProductFace from './ProductFace.jsx';
import BuildTab from './Build.jsx';
import Settings from './Settings.jsx';
import StatusBar from './StatusBar.jsx';
import CrashNotice from './CrashNotice.jsx';
import { setTerminalSize } from './TerminalView.jsx';
import SignIn from './orkosi/SignIn.jsx';
import Place from './orkosi/Place.jsx';
import { api, listOf } from './orkosi/api.js';
import { HOME, barFor, pageOf, placeOf } from './orkosi/nav.js';
import { resetPlanLimits } from './orkosi/use-plan-limits.js';
import { canBack, canForward, moved, seen, settled, startPlaces } from './places.js';
import { createNoticeBox } from './toasts.js';
import { cutClass, useCutEdges } from './cut-edges.js';
import { useAppLinks } from './AppLink.jsx';
import './orkosi/orkosi.css';
import { useTaskRail } from './task-rail';

const kept = (name, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(name) || 'null') ?? fallback;
  } catch {
    return fallback;
  }
};
const keep = (name, value) => localStorage.setItem(name, JSON.stringify(value));

/** A menu that closes when the person presses elsewhere or Escape. */
function useMenu() {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (event) => !box.current?.contains(event.target) && setOpen(false);
    const key = (event) => event.key === 'Escape' && setOpen(false);
    window.addEventListener('mousedown', away);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('mousedown', away);
      window.removeEventListener('keydown', key);
    };
  }, [open]);
  return { open, setOpen, box };
}

/** The product in front, at the top of the bar, and the list to choose another from. */
function ProductSwitch({ products, product, origin, onChoose, onAll, onNew }) {
  const { open, setOpen, box } = useMenu();
  const [words, setWords] = useState('');
  const shown = products.filter((p) => !words.trim() || `${p.name} ${p.slug}`.toLowerCase().includes(words.trim().toLowerCase()));
  return (
    <div className="ok-switch no-drag" ref={box}>
      <button
        type="button"
        className="nav-product"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={product ? `${product.name}: switch product` : 'Orkosi'}
        onClick={() => setOpen(!open)}
      >
        <ProductFace compact product={product} origin={origin} />
        <span className="nav-words">{product?.name || 'Orkosi'}</span>
        <Icon name="chevrons-up-down" size={12} />
      </button>
      {open && (
        <div className="ok-menu" role="menu" aria-label="Products">
          {products.length > 6 && (
            <input
              className="input"
              placeholder="Find a product"
              aria-label="Find a product"
              value={words}
              onChange={(e) => setWords(e.target.value)}
              autoFocus
            />
          )}
          <div className="ok-menu-list">
            {shown.map((p) => (
              <button
                key={p.id}
                type="button"
                role="menuitemradio"
                aria-checked={p.id === product?.id}
                className={`ok-menu-row ${p.id === product?.id ? 'is-current' : ''}`}
                onClick={() => (setOpen(false), setWords(''), onChoose(p.slug))}
              >
                <ProductFace compact product={p} origin={origin} />
                <span className="nav-words">{p.name}</span>
                {p.id === product?.id && <Icon name="check" size={13} />}
              </button>
            ))}
            {shown.length === 0 && <p className="ok-menu-note">{products.length ? 'No product of that name.' : 'No product yet.'}</p>}
          </div>
          <div className="ok-menu-sep" />
          {/* a new product starts from here too: the page of all products asks who may, and says so */}
          <button type="button" role="menuitem" className="ok-menu-row" onClick={() => (setOpen(false), onNew())}>
            <Icon name="plus" />
            <span className="nav-words">New product</span>
          </button>
          <button type="button" role="menuitem" className="ok-menu-row" onClick={() => (setOpen(false), onAll())}>
            <Icon name="boxes" />
            <span className="nav-words">All products and brands</span>
          </button>
        </div>
      )}
    </div>
  );
}

/** Where the person has been: the place in front is kept, the arrows go back and forward through `apply`. */
function usePlaces(place, scope, apply) {
  const [history, setHistory] = useState(startPlaces);
  useLayoutEffect(() => setHistory(startPlaces()), [scope]);
  const key = place ? JSON.stringify(place) : '';
  useEffect(() => {
    if (key) setHistory((was) => seen(was, JSON.parse(key)));
  }, [key, scope]);
  useEffect(() => {
    if (!history.to) return undefined;
    const late = setTimeout(() => setHistory(settled), 1500);
    return () => clearTimeout(late);
  }, [history.to]);
  const move = (by) => {
    const next = moved(history, by);
    if (next === history) return;
    setHistory(next);
    apply(next.to);
  };
  return { canBack: canBack(history), canForward: canForward(history), back: () => move(-1), forward: () => move(1) };
}

/** Who is signed in, at the foot of the bar: the workspace acted for, another one, signing out. */
function Account({ me, onWorkspace, onPage, onSignOut }) {
  const { open, setOpen, box } = useMenu();
  const companies = Array.isArray(me?.companies) ? me.companies : [];
  const active = companies.find((c) => c.id === me?.active_tenant_id) || companies[0] || null;
  const name = me?.display_name || me?.name || me?.username || me?.email || 'Account';
  return (
    <div className="ok-switch" ref={box}>
      <button
        type="button"
        className="nav-row nav-account"
        aria-haspopup="menu"
        aria-expanded={open}
        id="account-toggle"
        aria-label="Account"
        aria-labelledby="account-words account-toggle"
        onClick={() => setOpen(!open)}
      >
        <span className="nav-mark-letter" aria-hidden="true" data-initial={String(name).slice(0, 1).toUpperCase()} />
        <span className="nav-who" id="account-words">
          <span>{name}</span>
          <span className="muted">{active?.name || me?.email || ''}</span>
        </span>
        <Icon name="chevrons-up-down" size={12} />
      </button>
      {open && (
        <div className="ok-menu is-up" role="menu" aria-label="Account">
          <p className="ok-menu-note">{me?.email}</p>
          {companies.length > 1 && (
            <>
              <div className="ok-menu-list">
                {companies.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={c.id === active?.id}
                    className={`ok-menu-row ${c.id === active?.id ? 'is-current' : ''}`}
                    onClick={() => (setOpen(false), c.id !== active?.id && onWorkspace(c.id))}
                  >
                    <Icon name="building-2" />
                    <span className="nav-words">{c.name}</span>
                    {c.id === active?.id && <Icon name="check" size={13} />}
                  </button>
                ))}
              </div>
              <div className="ok-menu-sep" />
            </>
          )}
          <button type="button" role="menuitem" className="ok-menu-row" onClick={() => (setOpen(false), onPage('settings:profile'))}>
            <Icon name="circle-user-round" />
            <span className="nav-words">Profile</span>
          </button>
          <button type="button" role="menuitem" className="ok-menu-row" onClick={() => (setOpen(false), onPage('plan'))}>
            <Icon name="credit-card" />
            <span className="nav-words">Plan and billing</span>
          </button>
          <div className="ok-menu-sep" />
          <button type="button" role="menuitem" className="ok-menu-row" onClick={() => (setOpen(false), onSignOut())}>
            <Icon name="log-out" />
            <span className="nav-words">Sign out</span>
          </button>
        </div>
      )}
    </div>
  );
}

/** One section of the bar: its caption, its groups, and under the open group its pages. */
function Section({ section, current, shown, folded, onFold, onGo }) {
  return (
    <div className="nav-section" data-nav-section={section.id}>
      <button type="button" className="nav-caption" aria-expanded={!folded} onClick={onFold}>
        {section.label}
        <Icon name={folded ? 'chevron-right' : 'chevron-down'} size={10} />
      </button>
      {!folded && (
        <ul className="nav-list">
          {section.groups.map((group) => {
            const solo = group.pages.length === 1;
            const open = shown && group.pages.some((p) => p.id === current);
            return (
              <li key={group.id}>
                <button
                  type="button"
                  className={`nav-row ${open && solo ? 'is-active' : ''}`}
                  data-nav-id={group.id}
                  aria-expanded={solo ? undefined : open}
                  aria-current={open && solo ? 'page' : undefined}
                  title={group.hint}
                  onClick={() => onGo(group.pages[0].id)}
                >
                  {group.icon ? <Icon name={group.icon} /> : <span className="nav-noicon" />}
                  <span className="nav-words">{group.label}</span>
                </button>
                {open && !solo && (
                  <ul className="nav-list nav-subs">
                    {group.pages.map((page) => (
                      <li key={page.id}>
                        <button
                          type="button"
                          className={`nav-row nav-sub ${page.id === current ? 'is-active' : ''}`}
                          data-nav-id={page.id}
                          aria-current={page.id === current ? 'page' : undefined}
                          title={page.hint}
                          onClick={() => onGo(page.id)}
                        >
                          {page.icon ? <Icon name={page.icon} size={14} /> : <span className="nav-noicon" />}
                          <span className="nav-words">{page.label}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function App() {
  const [state, setState] = useState(null);
  const [who, setWho] = useState(null); // { signedIn, user, withoutAccount }
  const [drafts, setDrafts] = useState([]);
  const [toasts, setToasts] = useState([]);
  // the size of the text in the terminals follows the person's choice in Settings
  const terminalSize = state?.terminalSize;
  useEffect(() => {
    if (terminalSize) setTerminalSize(terminalSize);
  }, [terminalSize]);

  const refresh = useCallback(
    () =>
      call('app:state')
        .then(setState)
        .catch(() => {}),
    [],
  );
  const stageKey = state ? `${state.environment.id}:${state.environment.origin}` : null;
  useEffect(() => {
    refresh();
    return desktop.on('app:tab', (tab) => setState((s) => (s ? { ...s, tab } : s)));
  }, [refresh]);
  // who is signed in: asked at the start and for each stage, and told when it changes (signed out by Orkosi, back from the browser)
  useEffect(() => {
    if (!stageKey) return undefined;
    call('session:state')
      .then(setWho)
      .then(refresh)
      .catch(() => setWho({ signedIn: false, user: null, withoutAccount: false }));
    return desktop.on('session:changed', (next) => {
      if (next.workspaceChanged || !next.signedIn) {
        const edits = unsavedDrafts();
        if (edits.length) setDrafts((existing) => [...existing, ...edits]);
      }
      setWho(next);
      refresh();
    });
  }, [stageKey, refresh]);

  // the notices at the foot of the window: their rule (the same words once, at most two, their life) is toasts.js
  const notices = useMemo(() => createNoticeBox(setToasts), []);
  const toast = useCallback((message, kind = 'error') => notices.show(message, kind), [notices]);

  // ── Orkosi: the products of the workspace, the one in front, the page in front ──────────────────────────────────
  const signedIn = Boolean(who?.signedIn);
  const me = who?.user || null;
  const workspaceId = me?.active_tenant_id || null;
  const [products, setProducts] = useState([]);
  const [productsOf, setProductsOf] = useState(null); // the stage and workspace the products were read for
  const [localProduct, setLocalProduct] = useState(null);
  const [slug, setSlug] = useState(null);
  const [at, setAt] = useState(() => kept('orkosi:page', { page: HOME, params: {} }));
  const reloadProducts = useCallback(async () => {
    // (a product's hosting, its "app", is listed apart and found by the slug: the id the pages of the website and
    // the routes under /customer-apps go by)
    // (the products still show when their hosting cannot be read; it is said, since the pages that go by it show less)
    const [body, apps] = await Promise.all([
      api.get('/products', { limit: 200 }),
      api.get('/apps', { limit: 200 }).catch((err) => {
        toast(`The hosting of your products could not be read, so some pages show less for now. ${err.message}`);
        return null;
      }),
    ]);
    const appOf = new Map(listOf(apps, 'apps').map((a) => [a.slug || a.product_slug, a]));
    setProducts(
      listOf(body, 'products')
        .filter((p) => p.status !== 'archived')
        .map((p) => {
          const app = appOf.get(p.slug);
          return { ...p, appId: app ? String(app.id) : null, hostingId: app ? String(app.customer_app_id ?? app.id) : null };
        }),
    );
  }, [toast]);
  // Clear the previous identity before child effects start a shared limits read.
  useLayoutEffect(() => resetPlanLimits(), [signedIn, stageKey, workspaceId, me?.id]);
  useEffect(() => {
    if (!signedIn || !stageKey) {
      setProducts([]);
      return;
    }
    setProducts([]);
    setProductsOf(null);
    setSlug(kept(`orkosi:product:${stageKey}:${workspaceId || ''}`, null));
    reloadProducts()
      .catch((err) => toast(err.message))
      .finally(() => setProductsOf(`${stageKey}:${workspaceId || ''}`));
  }, [signedIn, stageKey, workspaceId, reloadProducts, toast]);
  const product = useMemo(() => products.find((p) => p.slug === slug) || products[0] || null, [products, slug]);

  const setTab = useCallback(
    (tab) =>
      call('app:set-tab', tab)
        .then(setState)
        .catch((err) => toast(err.message)),
    [toast],
  );
  const go = useCallback(
    (asked, given = {}) => {
      // (a page the app shows inside another one leads to that one, at the tab that holds it)
      const { page, params } = placeOf(asked, given);
      if (!pageOf(page)) return;
      const next = { page, params };
      setAt(next);
      keep('orkosi:page', { page, params: {} });
      setTab('orkosi');
    },
    [setTab],
  );
  useEffect(() => onShowPage(({ page, params }) => go(page, params)), [go]);
  const setProduct = useCallback(
    (next) => {
      setAt((old) => (old.page === 'tasks' && (old.params?.task || old.params?.new) ? { page: old.page, params: {} } : old));
      setLocalProduct(null);
      setSlug(next);
      keep(`orkosi:product:${stageKey}:${workspaceId || ''}`, next);
    },
    [stageKey, workspaceId],
  );
  const buildHere = useCallback(
    (taskId) => {
      setTab('build');
      buildTaskHere(taskId);
    },
    [setTab],
  );

  const [folded, setFolded] = useState(() => kept('orkosi:nav-folded', {}));
  const fold = (id) =>
    setFolded((f) => {
      const next = { ...f, [id]: !f[id] };
      keep('orkosi:nav-folded', next);
      return next;
    });
  const [railScroll, cut] = useCutEdges(); // the edges the bar's list runs under are marked with a line
  const [slot, setSlot] = useState(null); // where the work on this computer is listed, inside the bar
  const [footSlot, setFootSlot] = useState(null); // where the steps still open are told, at the foot of the bar

  // the left bar can be put away; the icons over it stay
  const [preferredHidden, setRailHidden] = useState(() => kept('orkosi:rail-hidden', false));
  const togglePreference = useCallback(
    () =>
      setRailHidden((hidden) => {
        keep('orkosi:rail-hidden', !hidden);
        return !hidden;
      }),
    [],
  );
  const {
    compact,
    button,
    toggle: toggleRail,
    hidden: railHidden,
  } = useTaskRail(signedIn && state?.tab === 'orkosi' && at.page === 'tasks' ? at : null, preferredHidden, togglePreference);
  // (its shortcut is the View menu's, the person's own when they chose one: keys.js)
  useEffect(() => desktop.on('menu:action', (action) => action === 'toggle-rail' && toggleRail()), [toggleRail]);

  // where the person has been, to go back and forward: a page of Orkosi, a folder of the work, the settings
  const [folder, setFolder] = useState(null); // the folder in front in the work on this computer
  const [goFolder, setGoFolder] = useState(null); // { id, n }: the folder the work is asked to show
  const tabNow = state?.tab || null;
  const place = useMemo(
    () =>
      tabNow === 'orkosi'
        ? { tab: 'orkosi', page: at.page, params: at.params }
        : tabNow === 'build'
          ? { tab: 'build', folder }
          : { tab: tabNow },
    [tabNow, at, folder],
  );
  // the notices of a page go with it when the person leaves it
  const placeKey = `${tabNow}/${at.page}/${folder || ''}`;
  useEffect(() => notices.moved(), [placeKey, notices]);
  // signing in lands on a page of Orkosi and, the first time, goes on to the work: only where it ends is a place
  const [landing, setLanding] = useState(false);
  const places = usePlaces(
    tabNow && signedIn && !landing ? place : null,
    JSON.stringify([stageKey, workspaceId, me?.id, product?.slug]),
    (to) => {
      if (to.tab === 'orkosi') setAt({ page: to.page, params: to.params || {} });
      if (to.tab === 'build') setGoFolder({ id: to.folder || null, n: Date.now() });
      setTab(to.tab);
    },
  );
  // back and forward from the View menu too (their shortcuts are the person's own: keys.js)
  const placesRef = useRef(places);
  placesRef.current = places;
  useEffect(
    () =>
      desktop.on('menu:action', (action) =>
        action === 'back' ? placesRef.current.back() : action === 'forward' && placesRef.current.forward(),
      ),
    [],
  );

  // the person as Orkosi has them now (after a change of their name, picture or language on a screen)
  const reloadMe = useCallback(
    () =>
      call('session:me')
        .then(setWho)
        .catch(() => {}),
    [],
  );
  const role = me?.tenant_role || me?.companies?.find((c) => c.id === workspaceId)?.role || null;
  const origin = state?.environment.origin || '';
  const orkosi = useMemo(
    () => ({ me, role, origin, products, product, setProduct, reloadProducts, reloadMe, go, toast, buildHere }),
    [me, role, origin, products, product, setProduct, reloadProducts, reloadMe, go, toast, buildHere],
  );
  // a link that opens the app on a task, a product, a conversation or a page (AppLink.jsx): followed once the
  // person is signed in and the products of their workspace are known
  const links = useAppLinks({
    signedIn,
    withoutAccount: Boolean(who?.withoutAccount),
    ready: signedIn && productsOf === `${stageKey}:${workspaceId || ''}`,
    me,
    products,
    role,
    go,
    setProduct,
    toast,
    onWho: setWho,
    refresh,
    showSignIn: () => call('session:without-account', false).then(setWho),
  });

  if (!state || !who) return <div className="boot" />;
  const draft = drafts[0];
  const dismiss = () => {
    if (window.confirm('Discard this unsaved copy? It cannot be recovered.')) setDrafts((old) => old.slice(1));
  };
  const recover = draft && (
    <Dialog label="Recover unsaved edits" size="mid" onClose={dismiss}>
      <h2>Recover unsaved edits</h2>
      <p>Your session changed. Copy your edits to {draft.path} before closing this window. This copy is kept only until the app closes.</p>
      <textarea className="input mono" rows={10} aria-label="Unsaved edits" readOnly value={draft.text} />
      <div className="row end">
        <button type="button" className="btn btn-ghost" onClick={dismiss}>
          Discard copy
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() =>
            navigator.clipboard.writeText(draft.text).then(
              () => toast('Copied.', 'ok'),
              () => toast('Select the text and copy it manually.'),
            )
          }
        >
          Copy edits
        </button>
      </div>
    </Dialog>
  );
  const toastsBox = (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          <Icon name={t.kind === 'error' ? 'circle-alert' : 'circle-check'} />
          <span>{t.message}</span>
          {/* a refusal stays to be read and copied, so it can be put away; a confirmation never takes a click */}
          {t.kind === 'error' && (
            <button type="button" className="toast-close" aria-label="Close this notice" onClick={() => notices.close(t.id)}>
              <Icon name="x" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
  if (!signedIn && !who.withoutAccount) {
    return (
      <>
        <SignIn
          stage={state.environment}
          onSignedIn={(next) => {
            setWho(next);
            if (next.connectRefused)
              toast(`You are signed in. This computer could not be connected to build tasks here: ${next.connectRefused}`);
            // a first sign-in on this computer starts at the steps to a first task built here; later ones at Orkosi's pages
            const welcomed = `orkosi:welcomed:${next.user?.id || ''}`;
            setLanding(true);
            setTab(kept(welcomed, false) ? 'orkosi' : 'build').finally(() => setLanding(false));
            keep(welcomed, true);
          }}
          onWithout={() =>
            call('session:without-account', true)
              .then(setWho)
              .then(() => setTab('build'))
          }
        />
        {toastsBox}
        {recover}
      </>
    );
  }

  const onOrkosi = signedIn && state.tab === 'orkosi';
  const bar = signedIn ? barFor(role, { hasProduct: Boolean(product) }) : [];
  const page = pageOf(at.page) || pageOf(HOME);
  const section = (s) => (
    <Section key={s.id} section={s} current={page.id} shown={onOrkosi} folded={Boolean(folded[s.id])} onFold={() => fold(s.id)} onGo={go} />
  );
  const signOut = () => {
    if (hasUnsavedFiles()) return toast('Save your open files before signing out.');
    return call('session:sign-out')
      .then(setWho)
      .then(refresh)
      .catch((err) => toast(err.message));
  };

  return (
    <div className={`app has-status is-${state.platform} ${compact ? 'task-compact' : ''} ${railHidden ? 'no-rail' : ''}`}>
      <div className="rail-icons" role="toolbar" aria-label="The window">
        <button
          type="button"
          className="icon-btn"
          aria-label={railHidden ? 'Show the left bar' : 'Hide the left bar'}
          aria-pressed={!railHidden}
          title={railHidden ? 'Show the left bar' : 'Hide the left bar'}
          ref={button}
          onClick={toggleRail}
        >
          <Icon name="panel-left" />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Go to anything"
          title="Go to anything"
          onClick={() => window.dispatchEvent(new CustomEvent('orkosi:go-to'))}
        >
          <Icon name="search" />
        </button>
        <span className="grow" />
        <button type="button" className="icon-btn" aria-label="Back" title="Back" disabled={!places.canBack} onClick={places.back}>
          <Icon name="arrow-left" />
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label="Forward"
          title="Forward"
          disabled={!places.canForward}
          onClick={places.forward}
        >
          <Icon name="arrow-right" />
        </button>
      </div>
      <aside className={`rail drag ${cutClass(cut)}`} hidden={railHidden}>
        <div className="rail-top">
          {signedIn ? (
            <ProductSwitch
              products={products}
              product={
                state.tab === 'build' && localProduct?.front === product?.slug && localProduct
                  ? { slug: localProduct.slug, name: localProduct.slug || 'Unassigned' }
                  : product
              }
              origin={origin}
              onChoose={setProduct}
              onAll={() => go('products')}
              onNew={() => go('products', { new: true })}
            />
          ) : (
            <div className="nav-product no-drag">
              <Mark size={20} />
              <span className="nav-words">Orkosi</span>
            </div>
          )}
        </div>
        <div className="rail-scroll no-drag" ref={railScroll}>
          <div className="nav-section nav-work" ref={setSlot} />
          <nav aria-label="Orkosi">{bar.map(section)}</nav>
          {!signedIn && (
            <div className="nav-section">
              <p className="ok-menu-note">Sign in to see your products, tasks, marketing, hosting and billing here.</p>
              <ul className="nav-list">
                <li>
                  <button
                    type="button"
                    className="nav-row"
                    onClick={() =>
                      hasUnsavedFiles()
                        ? toast('Save your open files before signing in.')
                        : call('session:without-account', false)
                            .then(setWho)
                            .catch((err) => toast(err.message))
                    }
                  >
                    <Icon name="log-in" />
                    <span className="nav-words">Sign in to Orkosi</span>
                  </button>
                </li>
              </ul>
            </div>
          )}
        </div>
        <div className="rail-foot no-drag">
          <div className="rail-start" ref={setFootSlot} />
          <div className="rail-who">
            {signedIn && (
              <Account
                me={me}
                onPage={go}
                onSignOut={signOut}
                onWorkspace={(id) => {
                  if (hasUnsavedFiles()) return toast('Save your open files before switching workspaces.');
                  return call('session:act-for', id)
                    .then((next) => {
                      setWho(next);
                      if (next.connectRefused) toast(next.connectRefused);
                    })
                    .catch((err) => toast(err.message))
                    .finally(refresh);
                }}
              />
            )}
            <button
              type="button"
              className={`nav-row ${state.tab === 'settings' ? 'is-active' : ''}`}
              id="settings-toggle"
              aria-label="App settings"
              aria-labelledby={state.environment.id !== 'production' ? 'settings-toggle settings-stage' : undefined}
              aria-current={state.tab === 'settings' ? 'page' : undefined}
              onClick={() => setTab('settings')}
            >
              <Icon name="cog" />
              <span className="nav-words">App settings</span>
              {state.environment.id !== 'production' && (
                <span className="chip chip-warn" id="settings-stage">
                  {state.environment.label}
                </span>
              )}
            </button>
          </div>
        </div>
      </aside>
      <main className="content">
        {onOrkosi && <Place page={page} params={at.page === page.id ? at.params : {}} orkosi={orkosi} stage={state.environment} />}
        <BuildTab
          active={state.tab === 'build' || (!signedIn && state.tab === 'orkosi')}
          state={state}
          onState={setState}
          toast={toast}
          slot={slot}
          footSlot={footSlot}
          onFolder={setFolder}
          goFolder={goFolder}
          me={me}
          local={localProduct}
          setLocal={setLocalProduct}
          front={product}
          catalog={products}
          origin={origin}
          chooseProduct={setProduct}
          refreshCatalog={reloadProducts}
          key={`build-${stageKey}-${me?.id}-${workspaceId}`}
        />
        {state.tab === 'settings' && <Settings state={state} onState={setState} toast={toast} folder={folder} />}
      </main>
      {toastsBox}
      {recover}
      {links.asking}
      <CrashNotice toast={toast} />
      <StatusBar
        state={state}
        folder={state.tab === 'build' || (!signedIn && state.tab === 'orkosi') ? folder : null}
        onState={setState}
        onWork={() => window.dispatchEvent(new Event('orkosi:board'))}
        toast={toast}
      />
    </div>
  );
}
