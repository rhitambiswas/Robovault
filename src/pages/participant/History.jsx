import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  History,
  Package,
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
  buttonClasses,
} from '../../components/ui';
import { useStore } from '../../lib/store';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  cn,
  conditionLabel,
  downloadFile,
  formatDate,
  formatDateShort,
  toCsv,
} from '../../lib/utils';

function HistoryStat({ icon: Icon, label, value, sub, tone = 'blue' }) {
  const tones = {
    blue: 'bg-blue-50 text-blue-600',
    teal: 'bg-teal-50 text-teal-600',
    amber: 'bg-amber-50 text-amber-600',
    red: 'bg-rose-50 text-rose-600',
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
      <p className="mt-2 text-[11.5px] leading-snug text-slate-500 sm:text-xs">{sub}</p>
    </Card>
  );
}

export default function HistoryPage() {
  const state = useStore();
  const { user } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');

  const rows = useMemo(() => {
    return state.allocations
      .filter((a) => a.participantId === user.id && a.returnedAt)
      .map((a) => {
        const item = state.inventory.find((i) => i.id === a.itemId) || null;
        const returnedQty = a.returnedQuantity || a.quantity;
        const onTime = new Date(a.returnedAt).getTime() <= new Date(a.expectedReturnAt).getTime();
        const returnedLateBy = Math.max(
          0,
          Math.ceil((new Date(a.returnedAt).getTime() - new Date(a.expectedReturnAt).getTime()) / 86400000),
        );
        return {
          ...a,
          item,
          unit: item?.unit || 'units',
          returnedQty,
          onTime,
          returnedLateBy,
          condition: a.returnCondition || 'good',
        };
      })
      .sort((a, b) => new Date(b.returnedAt) - new Date(a.returnedAt));
  }, [state.allocations, state.inventory, user.id]);

  const counts = useMemo(() => {
    const c = { all: rows.length, onTime: 0, late: 0 };
    rows.forEach((r) => {
      if (r.onTime) c.onTime += 1;
      else c.late += 1;
    });
    return c;
  }, [rows]);

  const stats = useMemo(() => {
    const units = rows.reduce((s, r) => s + r.returnedQty, 0);
    const months = new Map();
    rows.forEach((r) => {
      const d = new Date(r.returnedAt);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      months.set(key, (months.get(key) || 0) + 1);
    });
    const latest = rows[0] || null;
    return { units, months: months.size, latest };
  }, [rows]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (tab === 'on_time' && !r.onTime) return false;
      if (tab === 'late' && r.onTime) return false;
      if (term) {
        const hay = `${r.itemName} ${r.item?.itemCode || ''} ${r.item?.category || ''} ${conditionLabel(r.condition)} ${r.returnedToName || ''} ${r.lastReturnNote || ''}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [rows, tab, search]);

  const hasFilters = tab !== 'all' || search.trim().length > 0;
  const reset = () => {
    setTab('all');
    setSearch('');
  };

  const exportCsv = () => {
    if (filtered.length === 0) {
      toast.info('Nothing to export with the current filters.');
      return;
    }
    const csvRows = [
      ['Returned on', 'Item', 'Item code', 'Category', 'Quantity returned', 'Allocated on', 'Due date', 'Timing', 'Condition on return', 'Handed to', 'Note'],
      ...filtered.map((r) => [
        formatDate(r.returnedAt),
        r.itemName,
        r.item?.itemCode || '',
        r.item?.category || '',
        `${r.returnedQty} ${r.unit}`,
        formatDate(r.allocatedAt),
        formatDate(r.expectedReturnAt),
        r.onTime ? 'On time' : `Late by ${r.returnedLateBy} day${r.returnedLateBy === 1 ? '' : 's'}`,
        conditionLabel(r.condition),
        r.returnedToName || 'Lab admin',
        r.lastReturnNote || '',
      ]),
    ];
    downloadFile('robovault-my-return-history.csv', toCsv(csvRows));
    toast.success(`${filtered.length} return${filtered.length === 1 ? '' : 's'} exported as CSV`);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Allocation History"
        subtitle="A permanent record of every component you have borrowed from the lab, when it was due and how it came back."
        actions={
          <Button variant="secondary" size="md" onClick={exportCsv} disabled={filtered.length === 0}>
            <Download className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Export CSV</span>
            <span className="sm:hidden">Export</span>
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <HistoryStat
          icon={History}
          label="Completed returns"
          value={rows.length}
          sub={rows.length > 0 ? `Across ${stats.months} month${stats.months === 1 ? '' : 's'}` : 'No returns recorded yet'}
          tone="blue"
        />
        <HistoryStat
          icon={Package}
          label="Units handed back"
          value={stats.units}
          sub="Total quantity across all returned items"
          tone="teal"
        />
        <HistoryStat
          icon={CheckCircle2}
          label="Returned on time"
          value={counts.onTime}
          sub={counts.all > 0 ? `${Math.round((counts.onTime / counts.all) * 100)}% of your returns` : 'Nothing returned yet'}
          tone="teal"
        />
        <HistoryStat
          icon={Clock}
          label="Returned late"
          value={counts.late}
          sub={counts.late > 0 ? 'Keep an eye on due dates next time' : 'No late returns on record'}
          tone={counts.late > 0 ? 'amber' : 'teal'}
        />
      </div>

      <Card className="p-3 sm:p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { value: 'all', label: 'All returns', count: counts.all },
              { value: 'on_time', label: 'On time', count: counts.onTime },
              { value: 'late', label: 'Late', count: counts.late },
            ]}
            className="w-full sm:w-fit"
          />
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search returned items…"
            className="w-full lg:max-w-xs"
          />
        </div>
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500">
          <p>
            Showing <span className="font-semibold text-navy-900">{filtered.length}</span> of {rows.length} returned allocation{rows.length === 1 ? '' : 's'}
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
            icon={hasFilters ? History : Package}
            title={hasFilters ? 'No returns match these filters' : 'No completed returns yet'}
            description={
              hasFilters
                ? 'Try a different search term or switch back to “All returns”.'
                : 'Once you hand an allocated item back and the lab admin records the return, it will appear here with its condition and dates.'
            }
            action={
              hasFilters ? (
                <Button variant="secondary" size="md" onClick={reset}>
                  Clear filters
                </Button>
              ) : (
                <Link to="/app/equipment" className={buttonClasses({ variant: 'secondary', size: 'md' })}>
                  View my equipment <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )
            }
          />
        </Card>
      ) : (
        <>
          {/* Desktop table */}
          <Card className="hidden overflow-hidden lg:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] uppercase tracking-wide text-slate-500">
                    <th className="px-5 py-3 font-semibold">Item returned</th>
                    <th className="px-4 py-3 font-semibold">Quantity</th>
                    <th className="px-4 py-3 font-semibold">Allocated → Due</th>
                    <th className="px-4 py-3 font-semibold">Returned on</th>
                    <th className="px-4 py-3 font-semibold">Condition</th>
                    <th className="px-4 py-3 font-semibold">Handed to</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((r) => (
                    <tr key={r.id} className="transition-colors hover:bg-slate-50/60">
                      <td className="max-w-[260px] px-5 py-3.5">
                        <p className="font-semibold leading-snug text-navy-900">{r.itemName}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {r.item?.itemCode || 'Allocated'}{r.item?.category ? ` · ${r.item.category}` : ''}
                        </p>
                        {r.lastReturnNote && (
                          <p className="mt-1 line-clamp-2 text-[11.5px] leading-relaxed text-slate-400">Note: {r.lastReturnNote}</p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-[13px] font-semibold text-navy-900">
                        {r.returnedQty} {r.unit}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-[12.5px] text-slate-600">
                        {formatDateShort(r.allocatedAt)}
                        <span className="mx-1.5 text-slate-300" aria-hidden="true">→</span>
                        {formatDateShort(r.expectedReturnAt)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <p className="text-[13px] font-medium text-navy-900">{formatDate(r.returnedAt)}</p>
                        <p className={cn('mt-0.5 flex items-center gap-1 text-[11.5px] font-medium', r.onTime ? 'text-teal-700' : 'text-amber-700')}>
                          {r.onTime ? (
                            <>
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> On time
                            </>
                          ) : (
                            <>
                              <Clock className="h-3 w-3" aria-hidden="true" /> Late by {r.returnedLateBy} day{r.returnedLateBy === 1 ? '' : 's'}
                            </>
                          )}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge tone={r.condition === 'new' || r.condition === 'good' ? 'teal' : r.condition === 'fair' ? 'amber' : 'red'}>
                          {conditionLabel(r.condition)}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-[13px] text-slate-600">{r.returnedToName || 'Lab admin'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile cards */}
          <ul className="grid gap-3.5 md:grid-cols-2 lg:hidden">
            {filtered.map((r) => (
              <li key={r.id}>
                <Card className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
                        <CheckCircle2 className="h-[18px] w-[18px]" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-[14.5px] font-semibold leading-snug text-navy-900">{r.itemName}</h3>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {r.item?.itemCode || 'Allocated'}{r.item?.category ? ` · ${r.item.category}` : ''}
                        </p>
                      </div>
                    </div>
                    <Badge tone={r.condition === 'new' || r.condition === 'good' ? 'teal' : r.condition === 'fair' ? 'amber' : 'red'}>
                      {conditionLabel(r.condition)}
                    </Badge>
                  </div>

                  <div className="mt-3.5 grid grid-cols-2 gap-2.5 rounded-xl bg-slate-50 p-3 text-[12.5px]">
                    <div>
                      <p className="text-[11px] text-slate-500">Quantity returned</p>
                      <p className="mt-0.5 font-semibold text-navy-900">{r.returnedQty} {r.unit}</p>
                    </div>
                    <div>
                      <p className="flex items-center gap-1 text-[11px] text-slate-500">
                        <CalendarDays className="h-3 w-3" aria-hidden="true" /> Returned on
                      </p>
                      <p className="mt-0.5 font-semibold text-navy-900">{formatDate(r.returnedAt)}</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">Allocated on</p>
                      <p className="mt-0.5 font-medium text-slate-700">{formatDateShort(r.allocatedAt)}</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">Due date</p>
                      <p className="mt-0.5 font-medium text-slate-700">{formatDateShort(r.expectedReturnAt)}</p>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <span className={cn('inline-flex items-center gap-1.5 text-[12px] font-semibold', r.onTime ? 'text-teal-700' : 'text-amber-700')}>
                      {r.onTime ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : <Clock className="h-3.5 w-3.5" aria-hidden="true" />}
                      {r.onTime ? 'Returned on time' : `Late by ${r.returnedLateBy} day${r.returnedLateBy === 1 ? '' : 's'}`}
                    </span>
                    <span className="text-[11.5px] text-slate-400">Handed to {r.returnedToName || 'Lab admin'}</span>
                  </div>

                  {r.lastReturnNote && (
                    <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[12px] leading-relaxed text-slate-600">
                      <span className="font-semibold text-navy-800">Admin note:</span> {r.lastReturnNote}
                    </p>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-4 sm:flex-row sm:items-center sm:px-5">
        <div className="min-w-0">
          <p className="text-[13.5px] font-semibold text-navy-900">Still holding equipment?</p>
          <p className="mt-0.5 text-[12.5px] leading-relaxed text-slate-500">
            Check due dates on your current items or send a return request when you are finished with them.
          </p>
        </div>
        <div className="flex w-full shrink-0 flex-col gap-2 min-[420px]:flex-row sm:w-auto">
          <Link to="/app/equipment" className={buttonClasses({ variant: 'secondary', size: 'md', className: 'w-full sm:w-auto' })}>
            My equipment
          </Link>
          <Link to="/app/requests" className={buttonClasses({ variant: 'primary', size: 'md', className: 'w-full sm:w-auto' })}>
            Return requests <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}
