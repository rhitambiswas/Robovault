import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  MapPin,
  Package,
  RotateCcw,
  Undo2,
  User,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  SearchInput,
  buttonClasses,
} from '../../components/ui';
import ReturnRequestModal from '../../components/participant/ReturnRequestModal';
import { useStore } from '../../lib/store';
import { useAuth } from '../../context/AuthContext';
import { allocationStatus } from '../../lib/metrics';
import {
  STATUS_META,
  conditionLabel,
  cn,
  daysBetween,
  dueLabel,
  formatDate,
  formatDateShort,
  relativeTime,
} from '../../lib/utils';

const FILTERS = [
  { value: 'all', label: 'All held' },
  { value: 'active', label: 'Active' },
  { value: 'due_soon', label: 'Due soon' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'return_requested', label: 'Return requested' },
];

export default function MyEquipment() {
  const state = useStore();
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [requestTarget, setRequestTarget] = useState(undefined); // undefined = closed, '' = choose, id = fixed

  const rows = useMemo(() => {
    return state.allocations
      .filter((a) => a.participantId === user.id && !a.returnedAt && a.quantity > 0)
      .map((a) => {
        const item = state.inventory.find((i) => i.id === a.itemId) || null;
        const pendingRequest = state.returnRequests.find((r) => r.allocationId === a.id && r.status === 'pending') || null;
        return {
          ...a,
          item,
          unit: item?.unit || 'units',
          status: allocationStatus(a, state.returnRequests),
          pendingRequest,
          daysLeft: daysBetween(new Date(), new Date(a.expectedReturnAt)),
        };
      })
      .sort((a, b) => new Date(a.expectedReturnAt) - new Date(b.expectedReturnAt));
  }, [state.allocations, state.returnRequests, state.inventory, user.id]);

  const counts = useMemo(() => {
    const c = { all: rows.length, active: 0, due_soon: 0, overdue: 0, return_requested: 0 };
    rows.forEach((r) => {
      if (r.status === 'return_requested') {
        c.return_requested += 1;
        return;
      }
      if (r.status === 'overdue') {
        c.overdue += 1;
        return;
      }
      if (r.status === 'active') {
        c.active += 1;
        if (r.daysLeft <= 3) c.due_soon += 1;
      }
    });
    return c;
  }, [rows]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter === 'active' && r.status !== 'active') return false;
      if (filter === 'due_soon' && !(r.status === 'active' && r.daysLeft <= 3)) return false;
      if (filter === 'overdue' && r.status !== 'overdue') return false;
      if (filter === 'return_requested' && r.status !== 'return_requested') return false;
      if (term) {
        const hay = `${r.itemName} ${r.item?.itemCode || ''} ${r.item?.category || ''} ${r.item?.location || ''} ${r.allocatedByName} ${r.notes || ''}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [rows, filter, search]);

  const hasFilters = filter !== 'all' || search.trim().length > 0;
  const unitsHeld = rows.reduce((s, r) => s + r.quantity, 0);
  const eligibleCount = rows.filter((r) => !r.pendingRequest).length;

  const reset = () => {
    setSearch('');
    setFilter('all');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="My Equipment"
        subtitle="Everything currently allocated to you, with return dates and a quick way to request a return."
        actions={
          <Button
            variant="secondary"
            size="md"
            onClick={() => setRequestTarget('')}
            disabled={eligibleCount === 0}
          >
            <Undo2 className="h-4 w-4" aria-hidden="true" /> Request a return
          </Button>
        }
      />

      {/* Summary strip */}
      <Card className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4 sm:p-5">
        {[
          { label: 'Items held', value: rows.length, icon: Package, tone: 'bg-blue-50 text-blue-600' },
          { label: 'Units held', value: unitsHeld, icon: CheckCircle2, tone: 'bg-teal-50 text-teal-600' },
          {
            label: 'Due soon / overdue',
            value: counts.due_soon + counts.overdue,
            icon: Clock,
            tone: counts.overdue > 0 ? 'bg-rose-50 text-rose-600' : 'bg-amber-50 text-amber-600',
          },
          { label: 'Pending return requests', value: counts.return_requested, icon: Undo2, tone: 'bg-amber-50 text-amber-600' },
        ].map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className="flex items-center gap-3">
            <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', tone)}>
              <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="font-display text-xl font-extrabold leading-none text-navy-900">{value}</p>
              <p className="mt-1 text-[11.5px] leading-tight text-slate-500">{label}</p>
            </div>
          </div>
        ))}
      </Card>

      {/* Filters */}
      <Card className="p-3 sm:p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 lg:pb-0">
            {FILTERS.map((f) => {
              const active = filter === f.value;
              const count = counts[f.value] || 0;
              return (
                <button
                  key={f.value}
                  type="button"
                  onClick={() => setFilter(f.value)}
                  aria-pressed={active}
                  className={cn(
                    'inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[12.5px] font-semibold transition',
                    active ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50',
                  )}
                >
                  {f.label}
                  <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-bold', active ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600')}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search my equipment…"
            className="w-full lg:max-w-xs"
          />
        </div>
        {hasFilters && (
          <div className="mt-2.5 flex items-center justify-between gap-2 px-1 text-xs text-slate-500">
            <p>
              Showing <span className="font-semibold text-navy-900">{filtered.length}</span> of {rows.length} allocated item{rows.length === 1 ? '' : 's'}
            </p>
            <button
              type="button"
              onClick={reset}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-semibold text-blue-700 transition hover:bg-blue-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Clear
            </button>
          </div>
        )}
      </Card>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={hasFilters ? Package : CheckCircle2}
            title={hasFilters ? 'No equipment matches these filters' : rows.length === 0 ? 'No equipment allocated yet' : 'Nothing in this view'}
            description={
              hasFilters
                ? 'Try clearing the search or switching back to “All held”.'
                : 'When the lab admin allocates components to you, they will appear here with their return dates and condition.'
            }
            action={hasFilters ? <Button variant="secondary" size="md" onClick={reset}>Clear filters</Button> : null}
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((a) => {
            const meta = STATUS_META[a.status] || STATUS_META.active;
            const isOverdue = a.status === 'overdue';
            const isDueSoon = a.status === 'active' && a.daysLeft <= 3;
            const pending = Boolean(a.pendingRequest);
            return (
              <Card key={a.id} className="flex flex-col p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className={cn(
                      'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                      isOverdue ? 'bg-rose-50 text-rose-600' : 'bg-blue-50 text-blue-600',
                    )}>
                      {a.item?.trackingType === 'individual' ? <Package className="h-[18px] w-[18px]" aria-hidden="true" /> : <Package className="h-[18px] w-[18px]" aria-hidden="true" />}
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-semibold leading-snug text-navy-900">{a.itemName}</h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {a.item?.itemCode || 'Allocated'} · {a.item?.category || 'Equipment'}
                      </p>
                    </div>
                  </div>
                  <Badge tone={meta.tone} dot>{meta.label}</Badge>
                </div>

                <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
                  <Badge tone="blue">Qty {a.quantity} {a.unit}</Badge>
                  {a.item?.condition && <Badge tone="slate">Condition: {conditionLabel(a.item.condition)}</Badge>}
                  {a.item?.trackingType === 'individual' && <Badge tone="violet">Individual asset</Badge>}
                </div>

                {/* Due highlight */}
                <div className={cn(
                  'mt-3 rounded-xl border px-3.5 py-2.5',
                  isOverdue
                    ? 'border-rose-200 bg-rose-50/70'
                    : pending
                      ? 'border-amber-200 bg-amber-50/60'
                      : isDueSoon
                        ? 'border-amber-200/80 bg-amber-50/50'
                        : 'border-slate-200/80 bg-slate-50/70',
                )}>
                  <div className="flex items-center gap-2">
                    {isOverdue || isDueSoon || pending ? (
                      <AlertTriangle className={cn('h-4 w-4 shrink-0', isOverdue ? 'text-rose-600' : 'text-amber-600')} aria-hidden="true" />
                    ) : (
                      <CalendarDays className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                    )}
                    <p className={cn('text-[12.5px] font-semibold', isOverdue ? 'text-rose-700' : pending ? 'text-amber-800' : isDueSoon ? 'text-amber-800' : 'text-navy-900')}>
                      {isOverdue ? dueLabel(a.expectedReturnAt) : pending ? 'Return request awaiting approval' : dueLabel(a.expectedReturnAt)}
                    </p>
                  </div>
                  <p className="mt-1 text-[12px] text-slate-600">
                    Expected back by {formatDate(a.expectedReturnAt)}
                  </p>
                </div>

                <dl className="mt-3.5 grid grid-cols-2 gap-x-3 gap-y-2.5 text-[12.5px]">
                  <div className="min-w-0">
                    <dt className="text-[11px] text-slate-500">Allocated on</dt>
                    <dd className="mt-0.5 font-medium text-navy-900">{formatDateShort(a.allocatedAt)}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-[11px] text-slate-500">Allocated by</dt>
                    <dd className="mt-0.5 truncate font-medium text-navy-900">{a.allocatedByName}</dd>
                  </div>
                  {a.item?.location && (
                    <div className="col-span-2 flex min-w-0 items-center gap-1.5 text-[12px] text-slate-500">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                      <span className="truncate">Collected from {a.item.location}</span>
                    </div>
                  )}
                  {a.notes && (
                    <div className="col-span-2 rounded-lg bg-slate-50 px-3 py-2 text-[12px] leading-relaxed text-slate-600">
                      <span className="font-semibold text-navy-800">Note:</span> {a.notes}
                    </div>
                  )}
                </dl>

                <div className="mt-auto pt-4">
                  {pending ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-3">
                      <div className="flex items-start gap-2">
                        <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                        <div className="min-w-0">
                          <p className="text-[12.5px] font-semibold text-amber-900">
                            Return request pending · {a.pendingRequest.quantity} {a.unit}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-relaxed text-amber-800/80">
                            “{a.pendingRequest.reason}”
                          </p>
                          <p className="mt-1 text-[11px] text-amber-700/70">Sent {relativeTime(a.pendingRequest.createdAt)}</p>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <Button size="md" variant={isOverdue ? 'dangerSoft' : 'secondary'} className="w-full" onClick={() => setRequestTarget(a.id)}>
                      <Undo2 className="h-4 w-4" aria-hidden="true" /> Request return
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <p className="px-1 text-center text-[11.5px] leading-relaxed text-slate-400">
        Keep items in the same condition you received them. Return requests are reviewed by the lab admin before stock is updated.
      </p>

      {requestTarget !== undefined && (
        <ReturnRequestModal allocationId={requestTarget} onClose={() => setRequestTarget(undefined)} />
      )}
    </div>
  );
}
