import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  Info,
  RotateCcw,
  Undo2,
  XCircle,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  Tabs,
} from '../../components/ui';
import ReturnRequestModal from '../../components/participant/ReturnRequestModal';
import { useStore } from '../../lib/store';
import { useAuth } from '../../context/AuthContext';
import {
  STATUS_META,
  cn,
  dueLabel,
  formatDate,
  formatDateShort,
  relativeTime,
} from '../../lib/utils';

const STATUS_STYLES = {
  pending: {
    wrap: 'border-amber-200 bg-amber-50/60',
    icon: Clock,
    iconWrap: 'bg-white text-amber-600',
    title: 'Waiting for admin review',
    note: 'Your request is in the admin’s Returns queue. You will be notified once it is approved or rejected.',
    titleColor: 'text-amber-900',
  },
  completed: {
    wrap: 'border-teal-200 bg-teal-50/60',
    icon: CheckCircle2,
    iconWrap: 'bg-white text-teal-600',
    title: 'Return completed',
    note: 'The return was approved and the units were added back to lab stock.',
    titleColor: 'text-teal-900',
  },
  approved: {
    wrap: 'border-teal-200 bg-teal-50/60',
    icon: CheckCircle2,
    iconWrap: 'bg-white text-teal-600',
    title: 'Return approved',
    note: 'The admin approved this return request.',
    titleColor: 'text-teal-900',
  },
  rejected: {
    wrap: 'border-rose-200 bg-rose-50/60',
    icon: XCircle,
    iconWrap: 'bg-white text-rose-600',
    title: 'Return request rejected',
    note: 'Your admin could not approve this return. See their note below.',
    titleColor: 'text-rose-900',
  },
};

export default function ReturnRequests() {
  const state = useStore();
  const { user } = useAuth();
  const [tab, setTab] = useState('all');
  const [modal, setModal] = useState(null); // null closed | '' choose | allocationId

  const myRequests = useMemo(
    () =>
      state.returnRequests
        .filter((r) => r.participantId === user.id)
        .map((r) => {
          const allocation = state.allocations.find((a) => a.id === r.allocationId) || null;
          const item = state.inventory.find((i) => i.id === r.itemId) || null;
          return { ...r, allocation, item, unit: item?.unit || 'units' };
        })
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
    [state.returnRequests, state.allocations, state.inventory, user.id],
  );

  const eligibleAllocations = useMemo(
    () =>
      state.allocations.filter((a) => {
        if (a.participantId !== user.id) return false;
        if (a.returnedAt || a.quantity <= 0) return false;
        return !state.returnRequests.some((r) => r.allocationId === a.id && r.status === 'pending');
      }),
    [state.allocations, state.returnRequests, user.id],
  );

  const counts = useMemo(() => {
    const c = { all: myRequests.length, pending: 0, completed: 0, rejected: 0 };
    myRequests.forEach((r) => {
      if (r.status === 'pending') c.pending += 1;
      else if (r.status === 'rejected') c.rejected += 1;
      else c.completed += 1;
    });
    return c;
  }, [myRequests]);

  const filtered = useMemo(() => {
    if (tab === 'all') return myRequests;
    if (tab === 'completed') return myRequests.filter((r) => r.status === 'completed' || r.status === 'approved');
    return myRequests.filter((r) => r.status === tab);
  }, [myRequests, tab]);

  const completedUnits = myRequests
    .filter((r) => r.status === 'completed' || r.status === 'approved')
    .reduce((s, r) => s + (r.processedQuantity || r.quantity), 0);

  const canRequestAgain = (r) => {
    if (r.status !== 'rejected' || !r.allocation) return false;
    if (r.allocation.returnedAt || r.allocation.quantity <= 0) return false;
    return !state.returnRequests.some((other) => other.allocationId === r.allocationId && other.status === 'pending');
  };

  const emptyCopy = {
    all: { title: 'No return requests yet', description: 'When you request to return an allocated item, it will be listed here with its review status.' },
    pending: { title: 'No requests awaiting review', description: 'You have no pending return requests right now.' },
    completed: { title: 'No completed returns yet', description: 'Approved returns will appear here with the admin’s review note.' },
    rejected: { title: 'No rejected requests', description: 'Any return request your admin cannot approve will appear here with their reason.' },
  }[tab];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Return Requests"
        subtitle="Ask the lab admin to take back equipment you no longer need and follow every request through review."
        actions={
          <Button size="md" onClick={() => setModal('')} disabled={eligibleAllocations.length === 0}>
            <Undo2 className="h-4 w-4" aria-hidden="true" /> New return request
          </Button>
        }
      />

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[
          { label: 'Pending review', value: counts.pending, icon: Clock, tone: 'bg-amber-50 text-amber-600', sub: 'Awaiting admin action' },
          { label: 'Completed returns', value: counts.completed, icon: CheckCircle2, tone: 'bg-teal-50 text-teal-600', sub: `${completedUnits} unit${completedUnits === 1 ? '' : 's'} handed back` },
          { label: 'Rejected requests', value: counts.rejected, icon: XCircle, tone: 'bg-rose-50 text-rose-600', sub: counts.rejected > 0 ? 'See admin notes below' : 'None rejected' },
          { label: 'Total requests', value: counts.all, icon: Undo2, tone: 'bg-blue-50 text-blue-600', sub: `${myRequests.length} request${myRequests.length === 1 ? '' : 's'} sent` },
        ].map(({ label, value, icon: Icon, tone, sub }) => (
          <Card key={label} className="p-4 sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <p className="text-[12.5px] font-medium leading-snug text-slate-500 sm:text-[13px]">{label}</p>
              <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', tone)}>
                <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
            </div>
            <p className="mt-2.5 font-display text-[24px] font-extrabold leading-none tracking-tight text-navy-900 sm:text-[28px]">{value}</p>
            <p className="mt-2 text-[11.5px] leading-snug text-slate-500 sm:text-xs">{sub}</p>
          </Card>
        ))}
      </div>

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'all', label: 'All', count: counts.all },
          { value: 'pending', label: 'Pending', count: counts.pending },
          { value: 'completed', label: 'Completed', count: counts.completed },
          { value: 'rejected', label: 'Rejected', count: counts.rejected },
        ]}
        className="w-full sm:w-fit"
      />

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={tab === 'pending' ? CheckCircle2 : tab === 'rejected' ? XCircle : Undo2}
            title={emptyCopy.title}
            description={emptyCopy.description}
            action={
              tab === 'all' && eligibleAllocations.length > 0 ? (
                <Button variant="secondary" size="md" onClick={() => setModal('')}>
                  <Undo2 className="h-4 w-4" aria-hidden="true" /> Request a return
                </Button>
              ) : tab === 'pending' && eligibleAllocations.length > 0 ? (
                <Button variant="secondary" size="md" onClick={() => setModal('')}>
                  <Undo2 className="h-4 w-4" aria-hidden="true" /> Request a return
                </Button>
              ) : null
            }
          />
        </Card>
      ) : (
        <ul className="space-y-4">
          {filtered.map((r) => {
            const meta = STATUS_META[r.status] || STATUS_META.pending;
            const style = STATUS_STYLES[r.status] || STATUS_STYLES.pending;
            const StyleIcon = style.icon;
            const overdueAllocation = r.allocation && !r.allocation.returnedAt && new Date(r.allocation.expectedReturnAt) < new Date();
            return (
              <li key={r.id}>
                <Card className="overflow-hidden">
                  <div className="p-4 sm:p-5">
                    {/* Top */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-[16px] font-bold leading-snug tracking-tight text-navy-900 sm:text-[17px]">
                            {r.quantity} × {r.itemName}
                          </h3>
                          <Badge tone={meta.tone} dot>{meta.label}</Badge>
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          Requested {relativeTime(r.createdAt)} · {formatDate(r.createdAt)}
                          {r.item?.itemCode ? ` · ${r.item.itemCode}` : ''}
                        </p>
                      </div>
                      {canRequestAgain(r) && (
                        <Button variant="secondary" size="sm" onClick={() => setModal(r.allocationId)}>
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Request again
                        </Button>
                      )}
                    </div>

                    {/* Allocation facts */}
                    {r.allocation && (
                      <div className="mt-3.5 grid grid-cols-2 gap-2.5 rounded-xl bg-slate-50 p-3.5 text-[12.5px] sm:grid-cols-4">
                        <div>
                          <p className="text-[11px] text-slate-500">Allocated</p>
                          <p className="mt-0.5 font-semibold text-navy-900">{formatDateShort(r.allocation.allocatedAt)}</p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500">Original quantity</p>
                          <p className="mt-0.5 font-semibold text-navy-900">{r.allocation.quantity} {r.unit}</p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-500">Requested return</p>
                          <p className="mt-0.5 font-semibold text-navy-900">{r.quantity} {r.unit}</p>
                        </div>
                        <div>
                          <p className="flex items-center gap-1 text-[11px] text-slate-500">
                            <CalendarDays className="h-3 w-3" aria-hidden="true" />
                            {r.allocation.returnedAt ? 'Returned on' : 'Due date'}
                          </p>
                          <p className={cn('mt-0.5 font-semibold', overdueAllocation ? 'text-rose-700' : 'text-navy-900')}>
                            {r.allocation.returnedAt ? formatDateShort(r.allocation.returnedAt) : formatDateShort(r.allocation.expectedReturnAt)}
                            {!r.allocation.returnedAt && (
                              <span className={cn('ml-1.5 text-[11px] font-medium', overdueAllocation ? 'text-rose-600' : 'text-slate-500')}>
                                {dueLabel(r.allocation.expectedReturnAt)}
                              </span>
                            )}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Reason + condition note */}
                    <div className="mt-3.5 grid gap-3 text-[13px] leading-relaxed sm:grid-cols-2">
                      <div className="rounded-xl border border-slate-200/80 bg-white p-3.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Your reason</p>
                        <p className="mt-1.5 text-slate-700">{r.reason}</p>
                      </div>
                      <div className="rounded-xl border border-slate-200/80 bg-white p-3.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Condition note</p>
                        <p className="mt-1.5 text-slate-700">{r.conditionNote || 'No condition note added.'}</p>
                      </div>
                    </div>

                    {/* Review status panel */}
                    <div className={cn('mt-3.5 flex items-start gap-3 rounded-xl border p-3.5', style.wrap)}>
                      <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl shadow-soft', style.iconWrap)}>
                        <StyleIcon className="h-[18px] w-[18px]" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                          <p className={cn('text-[13px] font-semibold', style.titleColor)}>{style.title}</p>
                          {r.reviewedAt && (
                            <p className="text-[11.5px] text-slate-500">
                              {r.reviewedBy || 'Admin'} · {formatDate(r.reviewedAt)}
                            </p>
                          )}
                        </div>
                        <p className="mt-1 text-[12.5px] leading-relaxed text-slate-600">{style.note}</p>
                        {r.reviewNote && (
                          <p className="mt-2 rounded-lg bg-white/80 px-3 py-2 text-[12.5px] leading-relaxed text-slate-700">
                            <span className="font-semibold text-navy-900">Admin note:</span> {r.reviewNote}
                          </p>
                        )}
                        {r.status === 'pending' && (
                          <p className="mt-1.5 text-[11.5px] leading-relaxed text-amber-800/80">
                            Keep the item safe until your admin confirms the physical return. You will get a notification when it is reviewed.
                          </p>
                        )}
                        {r.status === 'completed' && r.processedQuantity && r.processedQuantity !== r.quantity && (
                          <p className="mt-1.5 text-[11.5px] text-slate-500">
                            {r.processedQuantity} of {r.quantity} requested units were accepted in this return.
                          </p>
                        )}
                      </div>
                    </div>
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
          A return request does not change stock on its own. Once the admin approves it, the returned quantity is added back to available inventory and your
          record is updated for everyone’s audit trail.
        </p>
      </div>

      {eligibleAllocations.length === 0 && myRequests.length === 0 && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50 px-4 py-3.5 text-[12px] leading-relaxed text-slate-500">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <p>You have no equipment allocated right now, so there is nothing to request a return for.</p>
        </div>
      )}

      {modal !== null && <ReturnRequestModal allocationId={modal} onClose={() => setModal(null)} />}
    </div>
  );
}
