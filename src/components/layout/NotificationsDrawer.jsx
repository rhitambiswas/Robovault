import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, BellOff, CheckCheck, CheckCircle2, Clock, Info } from 'lucide-react';
import { Drawer, Button, Badge } from '../ui';
import { useStore } from '../../lib/store';
import { notificationsFor } from '../../lib/metrics';
import { markAllNotificationsRead, markNotificationRead } from '../../lib/services';
import { relativeTime, cn } from '../../lib/utils';

const TYPE_META = {
  alert: { icon: AlertTriangle, wrap: 'bg-rose-50 text-rose-600' },
  warning: { icon: Clock, wrap: 'bg-amber-50 text-amber-600' },
  success: { icon: CheckCircle2, wrap: 'bg-teal-50 text-teal-600' },
  info: { icon: Info, wrap: 'bg-blue-50 text-blue-600' },
};

export default function NotificationsDrawer({ open, onClose, user }) {
  const state = useStore();
  const navigate = useNavigate();
  const list = useMemo(() => notificationsFor(state, user), [state, user]);
  const unread = list.filter((n) => !n.read).length;

  const openNotification = (n) => {
    if (!n.read) markNotificationRead(n.id);
    if (n.link) {
      onClose();
      navigate(n.link);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Notifications"
      description={unread > 0 ? `${unread} unread update${unread === 1 ? '' : 's'}` : 'You are all caught up'}
      footer={
        list.length > 0 ? (
          <Button
            variant="secondary"
            size="md"
            className="w-full"
            onClick={() => markAllNotificationsRead(user)}
            disabled={unread === 0}
          >
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            Mark all as read
          </Button>
        ) : null
      }
    >
      {list.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
            <BellOff className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="mt-3 text-sm font-semibold text-navy-900">No notifications yet</p>
          <p className="mt-1 max-w-xs text-[13px] leading-relaxed text-slate-500">
            Alerts about returns, overdue equipment and stock levels will appear here.
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {list.map((n) => {
            const meta = TYPE_META[n.type] || TYPE_META.info;
            const Icon = meta.icon;
            return (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => openNotification(n)}
                  className={cn(
                    'flex w-full items-start gap-3 rounded-xl border p-3 text-left transition hover:border-slate-300 hover:shadow-soft',
                    n.read ? 'border-slate-200/70 bg-white' : 'border-blue-100 bg-blue-50/40',
                  )}
                >
                  <span className={cn('mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', meta.wrap)}>
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-2">
                      <span className="text-[13.5px] font-semibold leading-snug text-navy-900">{n.title}</span>
                      {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-600" aria-label="Unread" />}
                    </span>
                    <span className="mt-1 block text-[12.5px] leading-relaxed text-slate-600">{n.body}</span>
                    <span className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-400">
                      {relativeTime(n.createdAt)}
                      {n.link && <Badge tone="blue" className="!px-2 !py-0.5 !text-[10px]">Open</Badge>}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Drawer>
  );
}
