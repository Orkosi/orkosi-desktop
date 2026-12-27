import { createContext, lazy, Suspense, useContext, useState } from 'react';
import { api, itemOf } from './api.js';
import { Icon, Loading, Modal, fmt, useLoad } from './kit.jsx';

const Center = createContext(null);
const Inbox = lazy(() => import('./NotificationInbox.jsx'));

/** One unread count per signed-in workspace. Opening the inbox leaves ongoing work and drafts mounted. */
export function NotificationsProvider({ children }) {
  const [shown, show] = useState(false);
  const unread = useLoad(() => api.get('/notifications/unread-count').then(itemOf), [], { every: 30000, live: 'notification' });
  const count = unread.data?.count;
  const waiting = unread.data?.waiting;
  const close = () => show(false);
  return (
    <Center.Provider
      value={{
        count,
        waiting,
        open: () => {
          unread.reload(true);
          show(true);
        },
      }}
    >
      {children}
      {shown && (
        <Suspense
          fallback={
            <Modal title="Notifications" onClose={close}>
              <Loading />
            </Modal>
          }
        >
          <Inbox onClose={close} unread={unread} />
        </Suspense>
      )}
    </Center.Provider>
  );
}

export function NotificationBell({ full = false }) {
  const { count, waiting, open } = useContext(Center);
  const label = ['Notification inbox', count != null && fmt.num(count) + ' unread', waiting > 0 && fmt.num(waiting) + ' awaiting an answer']
    .filter(Boolean)
    .join(', ');
  return (
    <button type="button" className="btn btn-sm btn-ghost no-drag" title={label} aria-label={label} aria-haspopup="dialog" onClick={open}>
      <Icon name={waiting > 0 ? 'bell-ring' : 'bell'} />
      {full && 'Notification inbox'}
      {count > 0 && <strong>{fmt.num(count, true)}</strong>}
    </button>
  );
}
