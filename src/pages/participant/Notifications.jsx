import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BellOff,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Info,
  RotateCcw,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  SearchInput,
  Tabs,
} from '../../components/ui';
import { useStore } from '../../lib/store';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { notificationsFor } from '../../lib/metrics';
import { markAllNotificationsRead, markNotificationRead } from '../../lib/services';
import { cn, formatDateTime, relativeTime } from '../../lib/utils';

const TYPE_META = {
  alert: { label: 'Alert', icon: AlertTriangle, wrap: 'bg-rose-50 text-rose-600', ring: 'border-rose-100' },
  warning: { label: 'Reminder', icon: Clock, wrap: 'bg-amber-50 text-amber-600', ring: 'border-amber-100' },
  success: { label: 'Update', icon: CheckCircle2, wrap: 'bg-teal-50 text-teal-600', ring: 'border-teal-100' },
  info: { label: 'Info', icon: Info, wrap: 'bg-blue-50 text-blue-600', ring: 'border-blue-100' },
};

export default function Notifications() {
  const state = useStore();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');

  const notifications = useMemo(() => notificationsFor(state, user), [state, user]);
  const unread = notifications.filter((n) => !n.read);

  const counts = useMemo(() => {
    const c = { all: notifications.length, unread: unread.length, alert: 0, warning: 0, success: 0, info: 0 };
    notifications.forEach((n) => {
      const key = TYPE_META[n.type] ? n.type : 'info';
      c[key] += 1;
    });
    return c;
  }, [notifications, unread.length]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return notifications.filter((n) => {
      if (filter === 'unread' && n.read) return false;
      if (filter !== 'all' && filter !== 'unread') {
        const key = TYPE_META[n.type] ? n.type : 'info';
        if (key !== filter) return false;
      }
      if (term) {
        const hay = `${n.title} ${n.body}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [notifications, filter, search]);

  const hasFilters = filter !== 'all' || search.trim().length > 0;
  const reset = () => {
    setFilter('all');
    setSearch('');
  };

  const openNotification = (n) => {
    if (!n.read) markNotificationRead(n.id);
    if (n.link) navigate(n.link);
  };

  const markOne = (n) => {
    markNotificationRead(n.id);
    toast.success('Marked as read');
  };

  const markAll = () => {
    markAllNotificationsRead(user);
    toast.success('All notifications marked as read');
  };

  const latest = notifications[0] || null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Notifications"
        subtitle="Personal updates about equipment allocated to you, return reviews and upcoming due dates."
        actions={
          <Button variant="secondary" size="md" onClick={markAll} disabled={unread.length === 0}>
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            Mark all as read
          </Button>
        }
      />

      {/* Unread / summary strip */}
      <div className="grid gap-3 sm:grid-cols-3 sm:gap-4">
        <Card className="flex items-center gap-3.5 p-4 sm:col-span-2 sm:p-5">
          <span className={cn(
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl',
            unread.length > 0 ? 'bg-blue-50 text-blue-600' : 'bg-teal-50 text-teal-600',
          )}>
            {unread.length > 0 ? <Bell className="h-5 w-5" aria-hidden="true" /> : <CheckCircle2 className="h-5 w-5" aria-hidden="true" />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-semibold text-navy-900">
              {unread.length > 0
                ? `You have ${unread.length} unread notification${unread.length === 1 ? '' : 's'}`
                : notifications.length > 0
                  ? 'You are all caught up'
                  : 'No notifications yet'}
            </p>
            <p className="mt-0.5 text-[12.5px] leading-relaxed text-slate-500">
              {notifications.length > 0
                ? `${notifications.length} update${notifications.length === 1 ? '' : 's'} in total${latest ? ` · latest ${relativeTime(latest.createdAt)}` : ''}`
                : 'Alerts will appear here when the lab admin allocates equipment or reviews a return request.'}
            </p>
          </div>
          {unread.length > 0 && (
            <span className="hidden shrink-0 rounded-full bg-blue-600 px-2.5 py-1 text-[11px] font-bold text-white sm:inline-flex">
              {unread.length} new
            </span>
          )}
        </Card>

        <Card className="flex items-center gap-3.5 p-4 sm:p-5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="font-display text-[22px] font-extrabold leading-none text-navy-900">
              {unread.filter((n) => n.type === 'alert').length}
            </p>
            <p className="mt-1 text-[12px] leading-snug text-slate-500">Unread urgent alert{unread.filter((n) => n.type === 'alert').length === 1 ? '' : 's'} needing attention</p>
          </div>
        </Card>
      </div>

      <Card className="p-3 sm:p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <Tabs
            value={filter}
            onChange={setFilter}
            tabs={[
              { value: 'all', label: 'All', count: counts.all },
              { value: 'unread', label: 'Unread', count: counts.unread },
              { value: 'alert', label: 'Alerts', count: counts.alert },
              { value: 'warning', label: 'Reminders', count: counts.warning },
              { value: 'success', label: 'Updates', count: counts.success },
              { value: 'info', label: 'Info', count: counts.info },
            ]}
            className="w-full xl:w-fit"
          />
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search notifications…"
            className="w-full xl:max-w-xs"
          />
        </div>
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500">
          <p>
            Showing <span className="font-semibold text-navy-900">{filtered.length}</span> of {notifications.length} notification{notifications.length === 1 ? '' : 's'}
          </p>
          {hasFilters && (
            <button
              type="button"
              onClick={reset}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-semibold text-blue-700 transition hover:bg-blue-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Clear filters
            </button>
          )}
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={filter === 'unread' && notifications.length > 0 ? CheckCircle2 : hasFilters ? BellOff : Bell}
            title={
              filter === 'unread' && notifications.length > 0
                ? 'No unread notifications'
                : hasFilters
                  ? 'No notifications match these filters'
                  : 'No notifications yet'
            }
            description={
              filter === 'unread' && notifications.length > 0
                ? 'You have read every update. Switch back to “All” to review earlier notifications.'
                : hasFilters
                  ? 'Try clearing the search or choosing another category tab.'
                  : 'When equipment is allocated to you, a return request is reviewed or a due date is approaching, you will see it here.'
            }
            action={
              hasFilters ? (
                <Button variant="secondary" size="md" onClick={reset}>
                  Clear filters
                </Button>
              ) : null
            }
          />
        </Card>
      ) : (
        <ul className="space-y-3">
          {filtered.map((n) => {
            const meta = TYPE_META[n.type] || TYPE_META.info;
            const Icon = meta.icon;
            return (
              <li key={n.id}>
                <Card
                  className={cn(
                    'relative overflow-hidden transition-colors',
                    n.read ? 'bg-white' : 'border-blue-200/80 bg-blue-50/30',
                  )}
                >
                  {!n.read && <span className="absolute inset-y-0 left-0 w-1 bg-blue-600" aria-hidden="true" />}
                  <div className="flex items-stretch">
                    <button
                      type="button"
                      onClick={() => openNotification(n)}
                      className="flex min-w-0 flex-1 items-start gap-3.5 p-4 text-left transition hover:bg-slate-50/70 sm:p-5"
                      aria-label={`${n.read ? '' : 'Unread: '}${n.title}${n.link ? '. Open related page' : ''}`}
                    >
                      <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', meta.wrap)}>
                        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                          <span className={cn('text-[14px] leading-snug text-navy-900', n.read ? 'font-medium' : 'font-semibold')}>
                            {n.title}
                          </span>
                          <Badge tone={n.type === 'alert' ? 'red' : n.type === 'warning' ? 'amber' : n.type === 'success' ? 'teal' : 'blue'} className="!px-2 !py-0.5 !text-[10px]">
                            {meta.label}
                          </Badge>
                          {!n.read && <Badge tone="blue" dot className="!px-2 !py-0.5 !text-[10px]">New</Badge>}
                        </span>
                        <span className="mt-1.5 block text-[13px] leading-relaxed text-slate-600">{n.body}</span>
                        <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-slate-400">
                          <time dateTime={n.createdAt} title={formatDateTime(n.createdAt)}>{relativeTime(n.createdAt)}</time>
                          <span aria-hidden="true">·</span>
                          <span>{formatDateTime(n.createdAt)}</span>
                        </span>
                        {n.link && (
                          <span className="mt-2 inline-flex items-center gap-1 text-[12px] font-semibold text-blue-700">
                            Open related page <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </span>
                        )}
                      </span>
                    </button>

                    {!n.read && (
                      <div className="flex shrink-0 flex-col justify-center border-l border-slate-100 py-3 pl-2 pr-2 sm:pl-3 sm:pr-3">
                        <button
                          type="button"
                          onClick={() => markOne(n)}
                          className="inline-flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl px-2 text-[11px] font-semibold text-blue-700 transition hover:bg-blue-50 sm:flex-row sm:gap-1.5 sm:px-3"
                          aria-label={`Mark “${n.title}” as read`}
                        >
                          <Check className="h-4 w-4" aria-hidden="true" />
                          <span className="hidden sm:inline">Mark read</span>
                          <span className="sm:hidden">Read</span>
                        </button>
                      </div>
                    )}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200/80 bg-white px-4 py-3.5 text-[12px] leading-relaxed text-slate-500">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
        <p>
          Notifications are personal to your account. In production these will be delivered in real time through Firestore listeners and could also be mirrored to email or push.
        </p>
      </div>
    </div>
  );
}
