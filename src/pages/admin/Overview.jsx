import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  ChevronRight,
  ClipboardList,
  History,
  LogIn,
  Package,
  PackageCheck,
  Plus,
  ScanLine,
  Settings,
  Undo2,
  UserPlus,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  ProgressBar,
  buttonClasses,
} from '../../components/ui';
import { DonutChart, MonthlyBarChart } from '../../components/charts';
import { useStore } from '../../lib/store';
import { useAuth } from '../../context/AuthContext';
import { aggregate, inventoryByCategory, monthlyFinance } from '../../lib/metrics';
import { cn, formatCurrency, formatDateShort, relativeTime } from '../../lib/utils';

const LOG_ICONS = {
  inventory: Package,
  allocation: ClipboardList,
  return: Undo2,
  finance: Wallet,
  participant: UserPlus,
  auth: LogIn,
  system: Settings,
};

const LOG_TONES = {
  inventory: 'bg-blue-50 text-blue-600',
  allocation: 'bg-indigo-50 text-indigo-600',
  return: 'bg-teal-50 text-teal-600',
  finance: 'bg-amber-50 text-amber-600',
  participant: 'bg-violet-50 text-violet-600',
  auth: 'bg-slate-100 text-slate-600',
  system: 'bg-slate-100 text-slate-600',
};

function StatCard({ icon: Icon, label, value, sub, tone = 'blue', to, delay = 0 }) {
  const tones = {
    blue: 'bg-blue-50 text-blue-600',
    teal: 'bg-teal-50 text-teal-600',
    amber: 'bg-amber-50 text-amber-600',
    navy: 'bg-navy-900/[0.06] text-navy-800',
    red: 'bg-rose-50 text-rose-600',
    violet: 'bg-violet-50 text-violet-600',
  };
  const body = (
    <Card className="h-full p-4 transition-all duration-200 group-hover:-translate-y-0.5 group-hover:border-slate-300 group-hover:shadow-lift sm:p-5">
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
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay, ease: [0.22, 1, 0.36, 1] }}
      className="group h-full"
    >
      {to ? (
        <Link to={to} className="block h-full rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 focus-visible:ring-offset-2">
          {body}
        </Link>
      ) : (
        body
      )}
    </motion.div>
  );
}

export default function Overview() {
  const state = useStore();
  const { user } = useAuth();
  const agg = useMemo(() => aggregate(state), [state]);
  const categories = useMemo(() => inventoryByCategory(state.inventory), [state.inventory]);
  const monthly = useMemo(() => monthlyFinance(state.prizes, state.purchases, 6), [state]);
  const sym = state.settings.currency;

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = user?.name?.split(' ')[0] || 'Admin';

  const today = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

  const stats = [
    {
      label: 'Total inventory',
      value: agg.totalUnits,
      sub: `${agg.itemTypes} item types tracked`,
      icon: Package,
      tone: 'blue',
      to: '/admin/inventory',
    },
    {
      label: 'Available inventory',
      value: agg.availableUnits,
      sub: `${agg.utilization}% of all units are allocated`,
      icon: PackageCheck,
      tone: 'teal',
      to: '/admin/inventory?q=',
    },
    {
      label: 'Allocated inventory',
      value: agg.allocatedUnits,
      sub: `${agg.activeAllocs.length} active allocations`,
      icon: ClipboardList,
      tone: 'navy',
      to: '/admin/allocations',
    },
    {
      label: 'Registered participants',
      value: agg.participants.length,
      sub:
        agg.pendingApprovals.length > 0
          ? `${agg.pendingApprovals.length} pending approval · ${agg.activeParticipants.length} active`
          : `${agg.activeParticipants.length} active accounts`,
      icon: Users,
      tone: agg.pendingApprovals.length > 0 ? 'amber' : 'violet',
      to: '/admin/participants',
    },
    {
      label: 'Pending returns',
      value: agg.pendingReturns.length,
      sub: `${agg.pendingReturnUnits} unit${agg.pendingReturnUnits === 1 ? '' : 's'} awaiting review`,
      icon: Undo2,
      tone: 'amber',
      to: '/admin/returns',
    },
    {
      label: 'Prize money balance',
      value: formatCurrency(agg.balance, sym),
      sub: `${formatCurrency(agg.totalPrize, sym)} total raised`,
      icon: Wallet,
      tone: 'teal',
      to: '/admin/finance',
    },
    {
      label: 'Total expenses',
      value: formatCurrency(agg.totalExpenses, sym),
      sub: `${state.purchases.length} purchases recorded`,
      icon: Wrench,
      tone: 'amber',
      to: '/admin/purchases',
    },
    {
      label: 'Low-stock items',
      value: agg.lowStock.length,
      sub: agg.overdueAllocs.length > 0 ? `${agg.overdueAllocs.length} overdue allocation${agg.overdueAllocs.length === 1 ? '' : 's'}` : 'No overdue allocations',
      icon: AlertTriangle,
      tone: agg.lowStock.length > 0 ? 'red' : 'teal',
      to: '/admin/inventory',
    },
  ];

  const sixMonthIncome = monthly.reduce((s, m) => s + m.income, 0);
  const sixMonthExpense = monthly.reduce((s, m) => s + m.expense, 0);
  const maxCat = Math.max(1, ...categories.map((c) => c.total));

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title={`${greeting}, ${firstName}`}
        subtitle={`${today} · Here's what's happening across ${state.settings.teamName}.`}
        actions={
          <>
            <Link to="/admin/add-item" className={buttonClasses({ variant: 'secondary', size: 'md' })}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Add item
            </Link>
            <Link to="/admin/scan" className={buttonClasses({ variant: 'primary', size: 'md' })}>
              <ScanLine className="h-4 w-4" aria-hidden="true" /> Scan QR
            </Link>
          </>
        }
      />

      {/* Pending participant approvals alert */}
      {agg.pendingApprovals.length > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <UserPlus className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[14px] font-bold text-navy-900">
                {agg.pendingApprovals.length} new participant{agg.pendingApprovals.length === 1 ? '' : 's'} waiting for approval
              </p>
              <p className="mt-0.5 text-[12.5px] text-amber-900/90">
                Review and activate pending accounts before they can sign in to RoboVault.
              </p>
            </div>
          </div>
          <Link to="/admin/participants" className={buttonClasses({ variant: 'primary', size: 'sm', className: 'shrink-0 self-start sm:self-auto' })}>
            Review requests <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {stats.map((s, i) => (
          <StatCard key={s.label} {...s} delay={i * 0.03} />
        ))}
      </div>

      {/* Analytics */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-5">
        <Card>
          <CardHeader
            title="Inventory analytics"
            subtitle="Stock health across all active items"
            icon={BarChart3}
            action={<Badge tone="blue">{agg.utilization}% allocated</Badge>}
          />
          <div className="grid grid-cols-1 gap-5 p-4 sm:p-5 xl:grid-cols-[auto_minmax(0,1fr)] xl:items-center">
            <div className="flex flex-col items-center">
              <DonutChart
                segments={[
                  { label: 'Available', value: agg.availableUnits, color: '#14B8A6' },
                  { label: 'Allocated', value: agg.allocatedUnits, color: '#2563EB' },
                ]}
                centerValue={agg.totalUnits}
                centerLabel="total units"
                size={164}
              />
              <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs">
                <span className="flex items-center gap-1.5 text-slate-600">
                  <span className="h-2 w-2 rounded-full bg-teal-500" aria-hidden="true" />
                  Available <span className="font-semibold text-navy-900">{agg.availableUnits}</span>
                </span>
                <span className="flex items-center gap-1.5 text-slate-600">
                  <span className="h-2 w-2 rounded-full bg-blue-600" aria-hidden="true" />
                  Allocated <span className="font-semibold text-navy-900">{agg.allocatedUnits}</span>
                </span>
              </div>
            </div>

            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-400">Stock by category</p>
              <ul className="mt-3 space-y-3">
                {categories.slice(0, 5).map((c) => (
                  <li key={c.category}>
                    <div className="flex items-center justify-between gap-3 text-[12.5px]">
                      <span className="truncate font-medium text-navy-800">{c.category}</span>
                      <span className="shrink-0 tabular-nums text-slate-500">
                        <span className="font-semibold text-navy-900">{c.available}</span> / {c.total}
                      </span>
                    </div>
                    <ProgressBar value={(c.available / c.total) * 100} tone={c.available === 0 ? 'red' : c.available / c.total <= 0.25 ? 'amber' : 'blue'} className="mt-1.5" />
                  </li>
                ))}
              </ul>
              {categories.length > 5 && (
                <p className="mt-3 text-[11.5px] text-slate-400">+ {categories.length - 5} more categories in Reports</p>
              )}
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Financial analytics"
            subtitle="Prize money received vs money spent, last 6 months"
            icon={Wallet}
            action={<Badge tone={agg.balance >= 0 ? 'teal' : 'red'}>{formatCurrency(agg.balance, sym, true)} left</Badge>}
          />
          <div className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-4 text-xs text-slate-600">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-blue-600" aria-hidden="true" /> Income
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-teal-400" aria-hidden="true" /> Spending
                </span>
              </div>
              <span className="text-[11px] text-slate-400">Amounts in {sym}</span>
            </div>
            <div className="mt-2">
              <MonthlyBarChart data={monthly} currency={sym} height={196} />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-slate-50 px-3.5 py-3">
                <p className="text-[11px] font-medium text-slate-500">Income · 6 months</p>
                <p className="mt-1 font-display text-lg font-extrabold tracking-tight text-navy-900">{formatCurrency(sixMonthIncome, sym)}</p>
              </div>
              <div className="rounded-xl bg-slate-50 px-3.5 py-3">
                <p className="text-[11px] font-medium text-slate-500">Spending · 6 months</p>
                <p className="mt-1 font-display text-lg font-extrabold tracking-tight text-navy-900">{formatCurrency(sixMonthExpense, sym)}</p>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Activity + low stock */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-5">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Recent activity"
            subtitle="Latest actions across inventory, allocations and finance"
            icon={History}
            action={
              <Link to="/admin/logs" className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-50">
                View all <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            }
          />
          <div className="px-4 pb-3 pt-2 sm:px-5 sm:pb-4">
            {state.logs.length === 0 ? (
              <EmptyState icon={History} title="No activity yet" description="Actions you take will show up here." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {state.logs.slice(0, 6).map((log) => {
                  const Icon = LOG_ICONS[log.type] || History;
                  return (
                    <li key={log.id} className="flex items-start gap-3 py-3 first:pt-2">
                      <span className={cn('mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', LOG_TONES[log.type] || LOG_TONES.system)}>
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[13.5px] font-semibold leading-snug text-navy-900">{log.action}</p>
                        <p className="mt-0.5 line-clamp-2 text-[12.5px] leading-relaxed text-slate-600">{log.detail}</p>
                        <p className="mt-1 text-[11px] text-slate-400">
                          {log.actorName} · {relativeTime(log.createdAt)}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Low-stock alerts"
            subtitle="At or below minimum threshold"
            icon={AlertTriangle}
            action={<Badge tone={agg.lowStock.length > 0 ? 'amber' : 'teal'}>{agg.lowStock.length}</Badge>}
          />
          <div className="px-4 pb-4 pt-2 sm:px-5">
            {agg.lowStock.length === 0 ? (
              <EmptyState
                icon={PackageCheck}
                title="All stock levels are healthy"
                description="Nothing is at or below its minimum threshold right now."
                className="py-8"
              />
            ) : (
              <ul className="divide-y divide-slate-100">
                {agg.lowStock.slice(0, 5).map((item) => (
                  <li key={item.id} className="flex items-center gap-3 py-3 first:pt-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-semibold text-navy-900">{item.name}</p>
                      <p className="mt-0.5 text-[11.5px] text-slate-500">
                        {item.quantityAvailable} {item.unit} left · min {item.minStock} · {item.location}
                      </p>
                      <ProgressBar
                        value={item.quantityTotal ? (item.quantityAvailable / item.quantityTotal) * 100 : 0}
                        tone={item.quantityAvailable <= 0 ? 'red' : 'amber'}
                        className="mt-2"
                      />
                    </div>
                    <Badge tone={item.quantityAvailable <= 0 ? 'red' : 'amber'}>
                      {item.quantityAvailable <= 0 ? 'Out' : 'Low'}
                    </Badge>
                    <Link
                      to={`/admin/inventory?q=${encodeURIComponent(item.name)}`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-navy-900"
                      aria-label={`Open ${item.name} in inventory`}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {state.purchases.length > 0 && agg.lowStock.length > 0 && (
              <p className="mt-2 border-t border-slate-100 pt-3 text-[11.5px] text-slate-400">
                Last purchase: {state.purchases[0].title} on {formatDateShort(state.purchases[0].date)}
              </p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
