import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Building2,
  CheckCircle2,
  Clock,
  History,
  Info,
  MapPin,
  Package,
  PackageCheck,
  ShieldCheck,
  Trophy,
  Undo2,
} from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  ProgressBar,
  buttonClasses,
} from '../../components/ui';
import ReturnRequestModal from '../../components/participant/ReturnRequestModal';
import { useStore } from '../../lib/store';
import { useAuth } from '../../context/AuthContext';
import { allocationStatus, carryListStats, notificationsFor } from '../../lib/metrics';
import { eventMeta, eventTone } from '../../lib/events';
import { markNotificationRead } from '../../lib/services';
import { levelMeta, modulesWithAccess } from '../../lib/permissions';
import {
  STATUS_META,
  cn,
  conditionLabel,
  daysBetween,
  dueLabel,
  formatDateShort,
  relativeTime,
} from '../../lib/utils';

const NOTIF_META = {
  alert: { icon: AlertTriangle, wrap: 'bg-rose-50 text-rose-600' },
  warning: { icon: Clock, wrap: 'bg-amber-50 text-amber-600' },
  success: { icon: CheckCircle2, wrap: 'bg-teal-50 text-teal-600' },
  info: { icon: Info, wrap: 'bg-blue-50 text-blue-600' },
};

function StatCard({ icon: Icon, label, value, sub, tone = 'blue' }) {
  const tones = {
    blue: 'bg-blue-50 text-blue-600',
    teal: 'bg-teal-50 text-teal-600',
    amber: 'bg-amber-50 text-amber-600',
    red: 'bg-rose-50 text-rose-600',
    navy: 'bg-navy-900/[0.06] text-navy-800',
  };
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[12.5px] font-medium leading-snug text-slate-500 sm:text-[13px]">{label}</p>
        <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', tones[tone])}>
          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
        </span>
      </div>
      <p className="mt-2.5 font-display text-[24px] font-extrabold leading-none tracking-tight text-navy-900 sm:text-[28px]">{value}</p>
      {sub && <p className="mt-2 text-[11.5px] leading-snug text-slate-500 sm:text-xs">{sub}</p>}
    </Card>
  );
}

export default function ParticipantDashboard() {
  const state = useStore();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [requestOpen, setRequestOpen] = useState(false);

  const data = useMemo(() => {
    const allocs = state.allocations
      .filter((a) => a.participantId === user.id)
      .map((a) => ({
        ...a,
        status: allocationStatus(a, state.returnRequests),
        item: state.inventory.find((i) => i.id === a.itemId) || null,
        daysLeft: daysBetween(new Date(), new Date(a.expectedReturnAt)),
      }));
    const active = allocs
      .filter((a) => !a.returnedAt && a.quantity > 0)
      .sort((a, b) => new Date(a.expectedReturnAt) - new Date(b.expectedReturnAt));
    const returned = allocs
      .filter((a) => Boolean(a.returnedAt))
      .sort((a, b) => new Date(b.returnedAt) - new Date(a.returnedAt));
    const requests = state.returnRequests
      .filter((r) => r.participantId === user.id)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const notifications = notificationsFor(state, user);
    return {
      active,
      returned,
      requests,
      notifications,
      pendingRequests: requests.filter((r) => r.status === 'pending'),
      unread: notifications.filter((n) => !n.read).length,
      unitsHeld: active.reduce((s, a) => s + a.quantity, 0),
      returnedUnits: returned.reduce((s, a) => s + (a.returnedQuantity || a.quantity), 0),
    };
  }, [state, user]);

  const { active, returned, requests, notifications, pendingRequests } = data;
  const overdue = active.filter((a) => a.daysLeft < 0 && a.status !== 'return_requested');
  const dueSoon = active.filter((a) => a.daysLeft >= 0 && a.daysLeft <= 3 && a.status === 'active');
  const attentionCount = overdue.length + dueSoon.length;

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = user?.name?.split(' ')[0] || 'there';
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

  const staffModules = useMemo(
    () => (user?.role === 'admin' ? [] : modulesWithAccess(user)),
    [user],
  );

  const openNotification = (n) => {
    if (!n.read) markNotificationRead(n.id);
    if (n.link) navigate(n.link);
  };

  const assignedEvent = user?.event || '';
  const assignedEventMeta = eventMeta(assignedEvent);
  const eventCarryLists = useMemo(() => {
    const all = state.carryLists || [];
    if (!assignedEvent) return all.slice(0, 1);
    const needle = assignedEvent.toLowerCase();
    return all.filter((l) => String(l.event || '').toLowerCase() === needle);
  }, [state.carryLists, assignedEvent]);

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title={`${greeting}, ${firstName}`}
        subtitle={`${today}${user?.team ? ` · ${user.team} sub-team` : ''}${user?.rollNo ? ` · ${user.rollNo}` : ''}`}
        avatar={<Avatar name={user?.name} photo={user?.photoUrl || user?.photo} size="lg" tone="teal" className="ring-2 ring-white shadow-soft" />}
        actions={
          <>
            <Button variant="secondary" size="md" onClick={() => setRequestOpen(true)}>
              <Undo2 className="h-4 w-4" aria-hidden="true" /> Request return
            </Button>
            <Link to="/app/equipment" className={buttonClasses({ variant: 'primary', size: 'md' })}>
              My equipment <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </>
        }
      />

      {/* Admin tools given by the main admin */}
      {staffModules.length > 0 && (
        <Card className="p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <ShieldCheck className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-blue-700">Admin tools</p>
              <h2 className="mt-0.5 font-display text-[16px] font-bold text-navy-900">Your staff access</h2>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-slate-600">
                The main admin gave you access to these sections. Only these sections appear in your workspace.
              </p>
            </div>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {staffModules.map((mod) => (
              <Link
                key={mod.key}
                to={mod.path}
                className="flex min-h-[52px] items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[13px] font-semibold text-navy-900 shadow-soft transition hover:border-blue-300 hover:bg-blue-50"
              >
                <span className="min-w-0 truncate">{mod.label}</span>
                <Badge tone={mod.level === 'full' ? 'teal' : mod.level === 'entry' ? 'blue' : 'slate'} className="shrink-0">
                  {levelMeta(mod.level)?.label || mod.level}
                </Badge>
              </Link>
            ))}
          </div>
        </Card>
      )}

      {/* Assigned event (shows event name, college name & location) */}
      {assignedEvent && (
        <Card className="relative overflow-hidden border-blue-100 bg-gradient-to-br from-blue-50/80 via-white to-teal-50/70 p-4 sm:p-5">
          <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3.5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm shadow-blue-600/25">
                <Trophy className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-blue-700">Your event</p>
                <h2 className="mt-0.5 font-display text-[19px] font-extrabold leading-tight tracking-tight text-navy-900 sm:text-[22px]">
                  {assignedEvent}
                </h2>
                {eventCarryLists.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-navy-900">
                      <Building2 className="h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
                      {eventCarryLists[0].collegeName}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-slate-600">
                      <MapPin className="h-4 w-4 shrink-0 text-teal-600" aria-hidden="true" />
                      {eventCarryLists[0].collegeLocation}
                    </span>
                  </div>
                )}
                <p className="mt-1 max-w-xl text-[12.5px] leading-relaxed text-slate-600">
                  {assignedEventMeta?.tagline || 'Your lab admin has assigned you to this event.'}
                </p>
              </div>
            </div>
            <Badge tone={eventTone(assignedEvent)} dot className="shrink-0 self-start sm:self-center">
              You are playing this event
            </Badge>
          </div>
        </Card>
      )}

      {/* Event carry list (college, location & packing progress) */}
      {eventCarryLists.length > 0 && (
        <div className="grid gap-3 md:grid-cols-2">
          {eventCarryLists.map((list) => {
            const st = carryListStats(list);
            return (
              <Card key={list.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-teal-700">
                      <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Things to Carry
                    </p>
                    <h3 className="mt-1 truncate font-display text-[15.5px] font-bold text-navy-900">{list.title}</h3>
                    <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-navy-800">
                      <Building2 className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
                      <span className="truncate">{list.collegeName}</span>
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-teal-600" aria-hidden="true" />
                      <span className="truncate">{list.collegeLocation}</span>
                    </p>
                  </div>
                  <Badge tone={st.isComplete ? 'teal' : 'amber'}>
                    {st.isComplete ? 'Ready' : `${st.unpackedTypes} left`}
                  </Badge>
                </div>
                <div className="mt-3">
                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className="text-slate-500">
                      {st.packedTypes}/{st.totalTypes} items packed
                    </span>
                    <span className="font-bold text-navy-900">{st.percent}%</span>
                  </div>
                  <ProgressBar value={st.percent} tone={st.isComplete ? 'teal' : 'blue'} className="mt-1.5" />
                </div>
                <Link
                  to="/app/carry"
                  className={buttonClasses({ variant: 'secondary', size: 'sm', className: 'mt-3 w-full' })}
                >
                  View packing list <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </Card>
            );
          })}
        </div>
      )}

      {/* Overdue banner */}
      {overdue.length > 0 && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-2xl border border-rose-200 bg-rose-50/70 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
        >
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-navy-900">
                {overdue.length} item{overdue.length === 1 ? ' is' : 's are'} past the return date
              </p>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-slate-600">
                {overdue.slice(0, 2).map((a) => `${a.quantity} × ${a.itemName}`).join(', ')}
                {overdue.length > 2 ? ` and ${overdue.length - 2} more` : ''}. Hand them back to the lab or send a return request.
              </p>
            </div>
          </div>
          <Link
            to="/app/equipment"
            className={buttonClasses({
              variant: 'secondary',
              size: 'md',
              className: 'shrink-0 border-rose-200 bg-white text-rose-700 hover:bg-rose-50 sm:w-auto',
            })}
          >
            Review equipment <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      )}

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard
          icon={Package}
          label="Equipment held"
          value={active.length}
          sub={`${data.unitsHeld} unit${data.unitsHeld === 1 ? '' : 's'} currently with you`}
          tone="blue"
        />
        <StatCard
          icon={Clock}
          label="Due soon or overdue"
          value={attentionCount}
          sub={
            attentionCount > 0
              ? `${overdue.length} overdue · ${dueSoon.length} due within 3 days`
              : 'Nothing due in the next 3 days'
          }
          tone={overdue.length > 0 ? 'red' : dueSoon.length > 0 ? 'amber' : 'teal'}
        />
        <StatCard
          icon={Undo2}
          label="Pending return requests"
          value={pendingRequests.length}
          sub={pendingRequests.length > 0 ? 'Awaiting admin review' : 'No requests awaiting review'}
          tone="amber"
        />
        <StatCard
          icon={CheckCircle2}
          label="Returned all time"
          value={returned.length}
          sub={`${data.returnedUnits} unit${data.returnedUnits === 1 ? '' : 's'} handed back`}
          tone="teal"
        />
      </div>

      {/* Main grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-5">
        {/* My equipment */}
        <Card className="lg:col-span-2">
          <CardHeader
            title="My equipment"
            subtitle="Items currently allocated to you, soonest due first"
            icon={Package}
            action={
              <Link
                to="/app/equipment"
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-50"
              >
                View all <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            }
          />
          <div className="p-4 pt-3 sm:p-5 sm:pt-3">
            {active.length === 0 ? (
              <EmptyState
                icon={Package}
                title="No equipment allocated right now"
                description="When the lab admin allocates components to you, they will show up here with their return dates."
                className="py-8"
              />
            ) : (
              <ul className="divide-y divide-slate-100">
                {active.slice(0, 4).map((a) => {
                  const meta = STATUS_META[a.status] || STATUS_META.active;
                  const overdueRow = a.daysLeft < 0 && a.status !== 'return_requested';
                  const urgency =
                    overdueRow || a.daysLeft <= 0
                      ? 100
                      : a.status === 'return_requested'
                        ? 65
                        : Math.max(14, Math.min(92, ((7 - Math.min(7, a.daysLeft)) / 7) * 100));
                  return (
                    <li key={a.id} className="flex items-start gap-3 py-3.5 first:pt-1">
                      <span className={cn(
                        'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                        overdueRow ? 'bg-rose-50 text-rose-600' : 'bg-blue-50 text-blue-600',
                      )}>
                        <Package className="h-[18px] w-[18px]" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[13.5px] font-semibold leading-snug text-navy-900">{a.itemName}</p>
                            <p className="mt-0.5 text-[11.5px] text-slate-500">
                              {a.quantity} {a.item?.unit || 'unit(s)'} · {a.item?.itemCode || 'Allocated'}
                              {a.item?.location ? ` · ${a.item.location}` : ''}
                            </p>
                          </div>
                          <Badge tone={meta.tone} dot>{meta.label}</Badge>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px]">
                          <span className={cn('font-medium', overdueRow ? 'text-rose-600' : a.daysLeft <= 3 && a.status === 'active' ? 'text-amber-700' : 'text-slate-500')}>
                            Due {formatDateShort(a.expectedReturnAt)} · {dueLabel(a.expectedReturnAt)}
                          </span>
                          {a.status === 'return_requested' && (
                            <span className="text-amber-700">Return request under review</span>
                          )}
                        </div>
                        <ProgressBar
                          value={urgency}
                          tone={overdueRow ? 'red' : a.status === 'return_requested' ? 'amber' : 'blue'}
                          className="mt-2"
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            {active.length > 4 && (
              <Link
                to="/app/equipment"
                className="mt-2 flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-slate-50 text-[12.5px] font-semibold text-navy-800 transition hover:bg-slate-100"
              >
                View all {active.length} items <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>
        </Card>

        {/* Return requests */}
        <Card>
          <CardHeader
            title="Return requests"
            subtitle="Your latest requests and their review status"
            icon={Undo2}
            action={
              <Link
                to="/app/requests"
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-50"
              >
                View all <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            }
          />
          <div className="p-4 pt-3 sm:p-5 sm:pt-3">
            {requests.length === 0 ? (
              <EmptyState
                icon={Undo2}
                title="No return requests yet"
                description="Need to hand something back? Send a return request and your admin will review it."
                action={
                  <Button variant="secondary" size="sm" onClick={() => setRequestOpen(true)}>
                    Request a return
                  </Button>
                }
                className="py-6"
              />
            ) : (
              <ul className="space-y-2.5">
                {requests.slice(0, 3).map((r) => {
                  const meta = STATUS_META[r.status] || STATUS_META.pending;
                  return (
                    <li key={r.id} className="rounded-xl border border-slate-200/80 bg-white p-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 text-[13px] font-semibold leading-snug text-navy-900">
                          {r.quantity} × {r.itemName}
                        </p>
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </div>
                      <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-slate-500">{r.reason}</p>
                      <p className="mt-1.5 text-[11px] text-slate-400">Requested {relativeTime(r.createdAt)}</p>
                      {r.status === 'rejected' && r.reviewNote && (
                        <p className="mt-2 rounded-lg bg-rose-50 px-2.5 py-2 text-[11.5px] leading-relaxed text-rose-700">
                          {r.reviewNote}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Card>
      </div>

      {/* Second row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-5">
        {/* Notifications */}
        <Card className="lg:col-span-2">
          <CardHeader
            title="Recent notifications"
            subtitle={data.unread > 0 ? `${data.unread} unread update${data.unread === 1 ? '' : 's'}` : 'You are all caught up'}
            icon={Bell}
            action={
              <Link
                to="/app/notifications"
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-50"
              >
                View all <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            }
          />
          <div className="p-4 pt-3 sm:p-5 sm:pt-3">
            {notifications.length === 0 ? (
              <EmptyState
                icon={Bell}
                title="No notifications yet"
                description="Alerts about allocations, due dates and return reviews will appear here."
                className="py-8"
              />
            ) : (
              <ul className="divide-y divide-slate-100">
                {notifications.slice(0, 4).map((n) => {
                  const meta = NOTIF_META[n.type] || NOTIF_META.info;
                  const Icon = meta.icon;
                  return (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => openNotification(n)}
                        className="flex w-full items-start gap-3 rounded-xl px-1 py-3 text-left transition hover:bg-slate-50"
                      >
                        <span className={cn('mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', meta.wrap)}>
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-start justify-between gap-2">
                            <span className={cn('text-[13.5px] leading-snug text-navy-900', n.read ? 'font-medium' : 'font-semibold')}>
                              {n.title}
                            </span>
                            {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-blue-600" aria-label="Unread" />}
                          </span>
                          <span className="mt-0.5 line-clamp-2 block text-[12.5px] leading-relaxed text-slate-600">{n.body}</span>
                          <span className="mt-1 block text-[11px] text-slate-400">{relativeTime(n.createdAt)}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Card>

        {/* Recently returned */}
        <Card>
          <CardHeader
            title="Recently returned"
            subtitle="Your latest completed returns"
            icon={History}
            action={
              <Link
                to="/app/history"
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-50"
              >
                History <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            }
          />
          <div className="p-4 pt-3 sm:p-5 sm:pt-3">
            {returned.length === 0 ? (
              <EmptyState
                icon={History}
                title="No returns yet"
                description="Completed returns will be listed here so you always have a record."
                className="py-6"
              />
            ) : (
              <ul className="space-y-2.5">
                {returned.slice(0, 3).map((a) => (
                  <li key={a.id} className="flex items-center gap-3 rounded-xl bg-slate-50 px-3 py-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-600">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-navy-900">{a.returnedQuantity || a.quantity} × {a.itemName}</p>
                      <p className="text-[11.5px] text-slate-500">
                        {formatDateShort(a.returnedAt)} · {conditionLabel(a.returnCondition)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>

      {requestOpen && <ReturnRequestModal onClose={() => setRequestOpen(false)} />}
    </div>
  );
}
