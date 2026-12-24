import { useMemo } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  ClipboardList,
  Download,
  FileText,
  PackageCheck,
  ReceiptText,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  ProgressBar,
} from '../../components/ui';
import { DonutChart } from '../../components/charts';
import { useStore } from '../../lib/store';
import { useToast } from '../../context/ToastContext';
import {
  aggregate,
  inventoryByCategory,
  itemStatus,
  ledger,
  monthlyFinance,
} from '../../lib/metrics';
import {
  STATUS_META,
  cn,
  downloadFile,
  formatCurrency,
  formatDate,
  formatDateTime,
  relativeTime,
  toCsv,
} from '../../lib/utils';

function ReportStat({ icon: Icon, label, value, sub, tone = 'blue' }) {
  const tones = {
    blue: 'bg-blue-50 text-blue-600',
    teal: 'bg-teal-50 text-teal-600',
    amber: 'bg-amber-50 text-amber-600',
    red: 'bg-rose-50 text-rose-600',
    navy: 'bg-navy-900/[0.06] text-navy-800',
    violet: 'bg-violet-50 text-violet-600',
  };
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[12.5px] font-medium leading-snug text-slate-500 sm:text-[13px]">{label}</p>
        <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', tones[tone])}>
          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
        </span>
      </div>
      <p className="mt-2.5 font-display text-[22px] font-extrabold leading-none tracking-tight text-navy-900 sm:text-[26px]">{value}</p>
      {sub && <p className="mt-2 text-[11.5px] leading-snug text-slate-500 sm:text-xs">{sub}</p>}
    </Card>
  );
}

export default function Reports() {
  const state = useStore();
  const toast = useToast();
  const sym = state.settings.currency;

  const agg = useMemo(() => aggregate(state), [state]);
  const categories = useMemo(() => inventoryByCategory(state.inventory), [state.inventory]);
  const monthly = useMemo(() => monthlyFinance(state.prizes, state.purchases, 6), [state]);
  const ledgerEntries = useMemo(() => ledger(state.prizes, state.purchases), [state.prizes, state.purchases]);

  const stockRows = useMemo(
    () =>
      state.inventory
        .map((item) => {
          const status = itemStatus(item);
          return {
            ...item,
            status,
            allocated: Math.max(0, item.quantityTotal - item.quantityAvailable),
          };
        })
        .sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)),
    [state.inventory],
  );

  const statusCounts = useMemo(() => {
    const counts = { available: 0, low: 0, out: 0 };
    stockRows.forEach((row) => {
      if (row.archived) return;
      counts[row.status] = (counts[row.status] || 0) + 1;
    });
    return counts;
  }, [stockRows]);

  const participantRows = useMemo(() => {
    const now = Date.now();
    return state.users
      .filter((u) => u.role === 'participant')
      .map((p) => {
        const allocs = state.allocations.filter((a) => a.participantId === p.id);
        const active = allocs.filter((a) => !a.returnedAt && a.quantity > 0);
        const overdue = active.filter((a) => new Date(a.expectedReturnAt).getTime() < now);
        const pending = state.returnRequests.filter((r) => r.participantId === p.id && r.status === 'pending');
        const returned = allocs.filter((a) => a.returnedAt);
        return {
          id: p.id,
          name: p.name,
          email: p.email,
          rollNo: p.rollNo,
          team: p.team,
          title: p.title,
          active: p.active,
          heldItems: active.length,
          unitsHeld: active.reduce((s, a) => s + a.quantity, 0),
          overdueCount: overdue.length,
          overdueUnits: overdue.reduce((s, a) => s + a.quantity, 0),
          pendingRequests: pending.length,
          returnedCount: returned.length,
          totalAllocations: allocs.length,
        };
      })
      .sort((a, b) => b.unitsHeld - a.unitsHeld || b.heldItems - a.heldItems || a.name.localeCompare(b.name));
  }, [state.users, state.allocations, state.returnRequests]);

  const financeTotals = useMemo(() => {
    const income = monthly.reduce((s, m) => s + m.income, 0);
    const expense = monthly.reduce((s, m) => s + m.expense, 0);
    return { income, expense, net: income - expense };
  }, [monthly]);

  const topCatTotal = Math.max(1, ...categories.map((c) => c.total));
  const totalItemTypes = statusCounts.available + statusCounts.low + statusCounts.out;

  const exportCsv = (filename, rows, successMessage) => {
    downloadFile(filename, toCsv(rows));
    toast.success(successMessage || `${filename} downloaded`);
  };

  /* ---------------------------------------------------------------- exports */

  const exportStock = () => {
    const rows = [
      ['Item ID', 'Code', 'Name', 'Category', 'Tracking', 'Status', 'Condition', 'Total', 'Allocated', 'Available', 'Min stock', 'Unit', 'Location', 'Archived', 'Last updated'],
      ...stockRows.map((r) => [
        r.id,
        r.itemCode,
        r.name,
        r.category,
        r.trackingType === 'individual' ? 'Individual asset' : 'Bulk quantity',
        (STATUS_META[r.status] || {}).label || r.status,
        r.condition,
        r.quantityTotal,
        r.allocated,
        r.quantityAvailable,
        r.minStock,
        r.unit,
        r.location,
        r.archived ? 'Yes' : 'No',
        formatDateTime(r.updatedAt),
      ]),
    ];
    exportCsv('robovault-inventory-report.csv', rows, 'Inventory report exported');
  };

  const exportCategories = () => {
    const rows = [
      ['Category', 'Item types', 'Total units', 'Allocated units', 'Available units', 'Available %'],
      ...categories.map((c) => [
        c.category,
        c.items,
        c.total,
        c.total - c.available,
        c.available,
        c.total ? Math.round((c.available / c.total) * 100) : 0,
      ]),
    ];
    exportCsv('robovault-category-report.csv', rows, 'Category report exported');
  };

  const exportParticipants = () => {
    const rows = [
      ['Participant', 'Roll / member ID', 'Sub-team', 'Role', 'Email', 'Account', 'Items held', 'Units held', 'Overdue items', 'Overdue units', 'Pending return requests', 'Completed returns', 'Allocations (all time)'],
      ...participantRows.map((p) => [
        p.name,
        p.rollNo,
        p.team,
        p.title,
        p.email,
        p.active ? 'Active' : 'Deactivated',
        p.heldItems,
        p.unitsHeld,
        p.overdueCount,
        p.overdueUnits,
        p.pendingRequests,
        p.returnedCount,
        p.totalAllocations,
      ]),
    ];
    exportCsv('robovault-participant-report.csv', rows, 'Participant report exported');
  };

  const exportMonthly = () => {
    const rows = [
      ['Month', 'Income', 'Spending', 'Net'],
      ...monthly.map((m) => [m.label, m.income, m.expense, m.income - m.expense]),
      ['6-month total', financeTotals.income, financeTotals.expense, financeTotals.net],
    ];
    exportCsv('robovault-monthly-finance.csv', rows, 'Monthly finance report exported');
  };

  const exportLedger = () => {
    const rows = [
      ['Date', 'Type', 'Description', 'Category', 'Vendor / method', 'Amount', 'Note', 'Recorded by'],
      ...ledgerEntries.map((e) => [
        formatDate(e.date),
        e.type === 'income' ? 'Income' : 'Expense',
        e.title,
        e.category,
        e.type === 'income' ? '' : `${e.vendor} (${e.method})`,
        e.type === 'income' ? e.amount : -Math.abs(e.amount),
        e.note || '',
        e.recordedBy || '',
      ]),
    ];
    exportCsv('robovault-finance-ledger.csv', rows, 'Finance ledger exported');
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Reports"
        subtitle="Live operational, inventory and finance summaries for the lab — export any section as CSV for records or review meetings."
        actions={
          <Button variant="secondary" size="md" onClick={exportStock}>
            <Download className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Export stock register</span>
            <span className="sm:hidden">Export stock</span>
          </Button>
        }
      />

      {/* KPI snapshot */}
      <section aria-labelledby="report-snapshot">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="report-snapshot" className="font-display text-[15px] font-bold tracking-tight text-navy-900 sm:text-base">
            Operations snapshot
          </h2>
          <span className="text-[11.5px] text-slate-400">Live demo data · {state.settings.season}</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <ReportStat
            icon={Boxes}
            label="Total inventory units"
            value={agg.totalUnits}
            sub={`${agg.itemTypes} active item types · ${agg.archivedCount} archived`}
            tone="blue"
          />
          <ReportStat
            icon={PackageCheck}
            label="Available units"
            value={agg.availableUnits}
            sub={`${agg.utilization}% of all units are allocated`}
            tone="teal"
          />
          <ReportStat
            icon={ClipboardList}
            label="Active allocations"
            value={agg.activeAllocs.length}
            sub={`${agg.activeAllocUnits} units currently with participants`}
            tone="navy"
          />
          <ReportStat
            icon={AlertTriangle}
            label="Needs attention"
            value={agg.overdueAllocs.length + agg.pendingReturns.length}
            sub={`${agg.overdueAllocs.length} overdue · ${agg.pendingReturns.length} return request${agg.pendingReturns.length === 1 ? '' : 's'} pending`}
            tone={agg.overdueAllocs.length + agg.pendingReturns.length > 0 ? 'red' : 'teal'}
          />
        </div>
      </section>

      {/* Inventory reports */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5 lg:gap-5">
        <Card className="lg:col-span-3">
          <CardHeader
            title="Inventory by category"
            subtitle="Stock levels across every active category"
            icon={BarChart3}
            action={
              <Button variant="secondary" size="sm" onClick={exportCategories}>
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Export CSV</span>
                <span className="sm:hidden">CSV</span>
              </Button>
            }
          />
          <div className="p-4 sm:p-5">
            {categories.length === 0 ? (
              <EmptyState icon={Boxes} title="No active inventory" description="Add inventory items to populate this report." className="py-8" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-[11px] uppercase tracking-wide text-slate-500">
                      <th className="pb-2.5 pr-3 font-semibold">Category</th>
                      <th className="px-3 pb-2.5 text-right font-semibold">Items</th>
                      <th className="px-3 pb-2.5 font-semibold">Stock split</th>
                      <th className="pb-2.5 pl-3 text-right font-semibold">Available</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {categories.map((c) => {
                      const allocated = c.total - c.available;
                      const pct = c.total ? (c.available / c.total) * 100 : 0;
                      return (
                        <tr key={c.category}>
                          <td className="py-3 pr-3">
                            <p className="text-[13px] font-semibold text-navy-900">{c.category}</p>
                            <p className="mt-0.5 text-[11px] text-slate-500">{c.items} type{c.items === 1 ? '' : 's'}</p>
                          </td>
                          <td className="px-3 py-3 text-right text-[13px] tabular-nums text-slate-600">
                            <span className="font-semibold text-navy-900">{c.total}</span>
                            <span className="block text-[11px] text-slate-400">{allocated} allocated</span>
                          </td>
                          <td className="w-[38%] px-3 py-3">
                            <ProgressBar value={(c.total / topCatTotal) * 100} tone={c.available === 0 ? 'red' : pct <= 25 ? 'amber' : 'teal'} />
                            <p className="mt-1.5 text-[11px] text-slate-400">{Math.round(pct)}% available</p>
                          </td>
                          <td className="py-3 pl-3 text-right">
                            <span className={cn('font-display text-[15px] font-extrabold tabular-nums', c.available === 0 ? 'text-rose-600' : 'text-teal-700')}>
                              {c.available}
                            </span>
                            <span className="block text-[11px] text-slate-400">of {c.total} units</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Card>

        <div className="space-y-4 lg:col-span-2 lg:space-y-5">
          <Card>
            <CardHeader
              title="Stock health"
              subtitle="Active item types by availability"
              icon={PackageCheck}
              action={<Badge tone={statusCounts.out > 0 ? 'red' : statusCounts.low > 0 ? 'amber' : 'teal'}>{totalItemTypes} types</Badge>}
            />
            <div className="p-4 sm:p-5">
              <DonutChart
                segments={[
                  { label: 'In stock', value: statusCounts.available, color: '#14B8A6' },
                  { label: 'Low stock', value: statusCounts.low, color: '#F59E0B' },
                  { label: 'Out of stock', value: statusCounts.out, color: '#F43F5E' },
                ]}
                centerValue={totalItemTypes}
                centerLabel="active item types"
                size={156}
              />
              <ul className="mt-4 grid grid-cols-3 gap-2 text-center">
                {[
                  ['available', 'In stock', 'teal'],
                  ['low', 'Low stock', 'amber'],
                  ['out', 'Out of stock', 'red'],
                ].map(([key, label, tone]) => (
                  <li key={key} className="rounded-xl bg-slate-50 px-2 py-2.5">
                    <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
                      <span className={cn('h-2 w-2 rounded-full', tone === 'teal' ? 'bg-teal-500' : tone === 'amber' ? 'bg-amber-500' : 'bg-rose-500')} aria-hidden="true" />
                      {label}
                    </p>
                    <p className="mt-1 font-display text-lg font-extrabold text-navy-900">{statusCounts[key] || 0}</p>
                  </li>
                ))}
              </ul>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Low-stock watchlist"
              subtitle="At or below minimum threshold"
              icon={AlertTriangle}
              action={<Badge tone={agg.lowStock.length > 0 ? 'amber' : 'teal'}>{agg.lowStock.length}</Badge>}
            />
            <div className="p-4 pt-3 sm:p-5 sm:pt-3">
              {agg.lowStock.length === 0 ? (
                <EmptyState icon={PackageCheck} title="Stock levels are healthy" description="Nothing is at or below its minimum threshold." className="py-6" />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {agg.lowStock.slice(0, 6).map((item) => {
                    const out = item.quantityAvailable <= 0;
                    return (
                      <li key={item.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-semibold text-navy-900">{item.name}</p>
                          <p className="mt-0.5 text-[11.5px] text-slate-500">
                            {item.quantityAvailable} of {item.quantityTotal} {item.unit} left · min {item.minStock}
                          </p>
                        </div>
                        <Badge tone={out ? 'red' : 'amber'}>{out ? 'Out' : 'Low'}</Badge>
                      </li>
                    );
                  })}
                </ul>
              )}
              {agg.lowStock.length > 6 && (
                <p className="mt-3 text-[11.5px] text-slate-400">+ {agg.lowStock.length - 6} more in the stock register export</p>
              )}
            </div>
          </Card>
        </div>
      </div>

      {/* Participant report */}
      <Card className="overflow-hidden">
        <CardHeader
          title="Participant allocation report"
          subtitle="Who holds what, overdue exposure and return activity"
          icon={Users}
          action={
            <Button variant="secondary" size="sm" onClick={exportParticipants}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Export CSV</span>
              <span className="sm:hidden">CSV</span>
            </Button>
          }
        />
        <div className="p-4 pt-3 sm:p-5 sm:pt-3">
          {participantRows.length === 0 ? (
            <EmptyState icon={Users} title="No participants yet" description="Add team members to see allocation reporting." className="py-8" />
          ) : (
            <>
              {/* Desktop / tablet table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-[11px] uppercase tracking-wide text-slate-500">
                      <th className="pb-2.5 pr-3 font-semibold">Participant</th>
                      <th className="px-3 pb-2.5 text-right font-semibold">Items held</th>
                      <th className="px-3 pb-2.5 text-right font-semibold">Units held</th>
                      <th className="px-3 pb-2.5 text-right font-semibold">Overdue</th>
                      <th className="px-3 pb-2.5 text-right font-semibold">Pending returns</th>
                      <th className="px-3 pb-2.5 text-right font-semibold">Returned</th>
                      <th className="pb-2.5 pl-3 text-right font-semibold">All time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {participantRows.map((p) => (
                      <tr key={p.id} className="transition-colors hover:bg-slate-50/60">
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-2">
                            <p className="text-[13px] font-semibold text-navy-900">{p.name}</p>
                            {!p.active && <Badge tone="slate">Deactivated</Badge>}
                          </div>
                          <p className="mt-0.5 text-[11.5px] text-slate-500">{p.rollNo} · {p.team || 'General'} · {p.title || 'Team Member'}</p>
                        </td>
                        <td className="px-3 py-3 text-right text-[13px] font-semibold tabular-nums text-navy-900">{p.heldItems}</td>
                        <td className="px-3 py-3 text-right text-[13px] font-semibold tabular-nums text-navy-900">{p.unitsHeld}</td>
                        <td className={cn('px-3 py-3 text-right text-[13px] font-semibold tabular-nums', p.overdueCount > 0 ? 'text-rose-600' : 'text-slate-400')}>
                          {p.overdueCount}
                          {p.overdueUnits > 0 && <span className="block text-[11px] font-normal text-rose-500">{p.overdueUnits} units</span>}
                        </td>
                        <td className={cn('px-3 py-3 text-right text-[13px] font-semibold tabular-nums', p.pendingRequests > 0 ? 'text-amber-700' : 'text-slate-400')}>
                          {p.pendingRequests}
                        </td>
                        <td className="px-3 py-3 text-right text-[13px] tabular-nums text-slate-600">{p.returnedCount}</td>
                        <td className="py-3 pl-3 text-right text-[13px] tabular-nums text-slate-600">{p.totalAllocations}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:hidden">
                {participantRows.map((p) => (
                  <li key={p.id} className="rounded-2xl border border-slate-200/80 bg-white p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-semibold text-navy-900">{p.name}</p>
                        <p className="mt-0.5 truncate text-[11.5px] text-slate-500">{p.rollNo} · {p.team || 'General'}</p>
                      </div>
                      {!p.active && <Badge tone="slate">Inactive</Badge>}
                    </div>
                    <div className="mt-3 grid grid-cols-4 gap-1.5 rounded-xl bg-slate-50 p-2 text-center">
                      {[
                        ['Held', p.unitsHeld],
                        ['Overdue', p.overdueCount],
                        ['Pending', p.pendingRequests],
                        ['Returned', p.returnedCount],
                      ].map(([label, value]) => (
                        <div key={label}>
                          <p className={cn(
                            'font-display text-base font-extrabold tabular-nums',
                            (label === 'Overdue' && value > 0) ? 'text-rose-600' : (label === 'Pending' && value > 0) ? 'text-amber-600' : 'text-navy-900',
                          )}>
                            {value}
                          </p>
                          <p className="text-[10px] text-slate-500">{label}</p>
                        </div>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </Card>

      {/* Finance report */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5 lg:gap-5">
        <Card className="lg:col-span-3">
          <CardHeader
            title="Monthly finance summary"
            subtitle="Income received vs. money spent over the last six months"
            icon={TrendingUp}
            action={
              <Button variant="secondary" size="sm" onClick={exportMonthly}>
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Export CSV</span>
                <span className="sm:hidden">CSV</span>
              </Button>
            }
          />
          <div className="p-4 sm:p-5">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-[11px] uppercase tracking-wide text-slate-500">
                    <th className="pb-2.5 pr-3 font-semibold">Month</th>
                    <th className="px-3 pb-2.5 text-right font-semibold">Income</th>
                    <th className="px-3 pb-2.5 text-right font-semibold">Spending</th>
                    <th className="pb-2.5 pl-3 text-right font-semibold">Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {monthly.map((m) => {
                    const net = m.income - m.expense;
                    return (
                      <tr key={m.key}>
                        <td className="py-3 pr-3 text-[13px] font-semibold text-navy-900">
                          {m.label} <span className="font-normal text-slate-400">{m.year}</span>
                        </td>
                        <td className="px-3 py-3 text-right text-[13px] tabular-nums text-teal-700">
                          {m.income > 0 ? `+${formatCurrency(m.income, sym)}` : '—'}
                        </td>
                        <td className="px-3 py-3 text-right text-[13px] tabular-nums text-slate-700">
                          {m.expense > 0 ? `−${formatCurrency(m.expense, sym)}` : '—'}
                        </td>
                        <td className={cn('py-3 pl-3 text-right text-[13px] font-semibold tabular-nums', net < 0 ? 'text-rose-600' : net > 0 ? 'text-navy-900' : 'text-slate-400')}>
                          {net === 0 ? '—' : `${net > 0 ? '+' : '−'}${formatCurrency(Math.abs(net), sym)}`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 bg-slate-50/70">
                    <td className="py-3 pr-3 text-[12.5px] font-semibold text-slate-600">6-month total</td>
                    <td className="px-3 py-3 text-right text-[13px] font-bold tabular-nums text-teal-700">{formatCurrency(financeTotals.income, sym)}</td>
                    <td className="px-3 py-3 text-right text-[13px] font-bold tabular-nums text-navy-900">{formatCurrency(financeTotals.expense, sym)}</td>
                    <td className={cn('py-3 pl-3 text-right text-[13px] font-bold tabular-nums', financeTotals.net < 0 ? 'text-rose-600' : 'text-navy-900')}>
                      {financeTotals.net < 0 ? '−' : ''}{formatCurrency(Math.abs(financeTotals.net), sym)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </Card>

        <div className="space-y-4 lg:col-span-2 lg:space-y-5">
          <Card className="p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-[15px] font-bold tracking-tight text-navy-900 sm:text-base">All-time funds position</h3>
                <p className="mt-0.5 text-xs text-slate-500">Prize money raised vs. every recorded expense</p>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
                <Wallet className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
            </div>

            <dl className="mt-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-2 text-[13px] text-slate-600">
                  <span className="h-2 w-2 rounded-full bg-teal-500" aria-hidden="true" /> Prize money raised
                </dt>
                <dd className="text-[13.5px] font-semibold tabular-nums text-navy-900">{formatCurrency(agg.totalPrize, sym)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-2 text-[13px] text-slate-600">
                  <span className="h-2 w-2 rounded-full bg-amber-500" aria-hidden="true" /> Total spent
                </dt>
                <dd className="text-[13.5px] font-semibold tabular-nums text-navy-900">{formatCurrency(agg.totalExpenses, sym)}</dd>
              </div>
              <div className="h-px bg-slate-100" />
              <div className="flex items-end justify-between gap-3">
                <dt className="text-[13px] font-semibold text-navy-900">Remaining balance</dt>
                <dd className={cn('font-display text-xl font-extrabold tabular-nums', agg.balance < 0 ? 'text-rose-600' : 'text-teal-700')}>
                  {formatCurrency(agg.balance, sym)}
                </dd>
              </div>
            </dl>

            <div className="mt-4">
              <div className="flex items-center justify-between text-[11.5px] text-slate-500">
                <span>Funds utilised</span>
                <span className="font-semibold text-navy-900">
                  {agg.totalPrize > 0 ? Math.min(100, Math.round((agg.totalExpenses / agg.totalPrize) * 100)) : 0}%
                </span>
              </div>
              <ProgressBar
                value={agg.totalPrize > 0 ? Math.min(100, (agg.totalExpenses / agg.totalPrize) * 100) : 0}
                tone={agg.balance < 0 ? 'red' : 'teal'}
                className="mt-1.5 h-2"
              />
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-[15px] font-bold tracking-tight text-navy-900 sm:text-base">Ledger export</h3>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                  {ledgerEntries.length} entries across {state.prizes.length} income record{state.prizes.length === 1 ? '' : 's'} and {state.purchases.length} purchase{state.purchases.length === 1 ? '' : 's'}.
                </p>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <ReceiptText className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
            </div>
            <Button variant="secondary" size="md" className="mt-4 w-full" onClick={exportLedger} disabled={ledgerEntries.length === 0}>
              <Download className="h-4 w-4" aria-hidden="true" /> Download full ledger (CSV)
            </Button>
            {ledgerEntries.length > 0 && (
              <p className="mt-2.5 text-[11.5px] leading-relaxed text-slate-400">
                Latest entry: {ledgerEntries[0].title} · {relativeTime(ledgerEntries[0].date)}
              </p>
            )}
          </Card>
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200/80 bg-white px-4 py-3.5 text-[12px] leading-relaxed text-slate-500">
        <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        <p>
          Reports read directly from the live workspace. Exports download as CSV files that open in Excel, Google Sheets or Numbers. In production these
          summaries will be generated from Firestore queries.
        </p>
      </div>
    </div>
  );
}
