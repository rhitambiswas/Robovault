import { useMemo } from 'react';
import {
  Bell,
  CheckCircle2,
  ClipboardList,
  LayoutDashboard,
  Package,
  QrCode,
  ScanLine,
  Search,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { useStore } from '../../lib/store';
import {
  activeAllocationsFor,
  aggregate,
  allocationStatus,
  inventoryByCategory,
  itemStatus,
  ledger,
  monthlyFinance,
  notificationsFor,
  visibleAllocations,
} from '../../lib/metrics';
import { MonthlyBarChart } from '../charts';
import { formatCurrency, formatDateShort, initials, dueLabel, STATUS_META, cn } from '../../lib/utils';

export function AppWindow({ label = 'app.robovault.in', children, className, bodyClassName }) {
  return (
    <div className={cn('overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lift', className)}>
      <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/90 px-3 py-2.5 sm:px-4">
        <span className="flex gap-1.5" aria-hidden="true">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
          <span className="h-2.5 w-2.5 rounded-full bg-teal-400" />
        </span>
        <span className="mx-auto flex max-w-[70%] items-center gap-1.5 truncate rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-medium text-slate-500">
          <ShieldCheck className="h-3 w-3 shrink-0 text-teal-500" aria-hidden="true" />
          <span className="truncate">{label}</span>
        </span>
        <span className="w-10" aria-hidden="true" />
      </div>
      <div className={cn('bg-[#F5F7FB]', bodyClassName)}>{children}</div>
    </div>
  );
}

/* Small shared pieces used inside previews */

function PreviewStat({ label, value, sub, tone = 'blue', icon: Icon }) {
  const tones = {
    blue: 'bg-blue-50 text-blue-600',
    teal: 'bg-teal-50 text-teal-600',
    amber: 'bg-amber-50 text-amber-600',
    navy: 'bg-navy-900/5 text-navy-800',
  };
  return (
    <div className="rounded-xl border border-slate-200/80 bg-white p-2.5 shadow-sm sm:p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-[10px] font-medium text-slate-500 sm:text-[11px]">{label}</p>
        {Icon && (
          <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-lg', tones[tone])}>
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        )}
      </div>
      <p className="mt-1.5 font-display text-base font-extrabold tracking-tight text-navy-900 sm:text-xl">{value}</p>
      {sub && <p className="mt-0.5 truncate text-[10px] text-slate-500">{sub}</p>}
    </div>
  );
}

function MiniStatus({ status }) {
  const meta = STATUS_META[status] || STATUS_META.active;
  const tones = {
    blue: 'bg-blue-50 text-blue-700',
    teal: 'bg-teal-50 text-teal-700',
    amber: 'bg-amber-50 text-amber-700',
    red: 'bg-rose-50 text-rose-700',
    slate: 'bg-slate-100 text-slate-600',
  };
  return (
    <span className={cn('inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[9.5px] font-semibold sm:text-[10px]', tones[meta.tone])}>
      {meta.label}
    </span>
  );
}

function initialsColor(name) {
  const palette = ['bg-blue-100 text-blue-700', 'bg-teal-100 text-teal-700', 'bg-violet-100 text-violet-700', 'bg-amber-100 text-amber-700'];
  const hash = [...String(name)].reduce((a, c) => a + c.charCodeAt(0), 0);
  return palette[hash % palette.length];
}

/* ------------------------------------------------------------ Hero preview */

export function HeroDashboardPreview() {
  const state = useStore();
  const agg = useMemo(() => aggregate(state), [state]);
  const monthly = useMemo(() => monthlyFinance(state.prizes, state.purchases, 6), [state]);
  const recent = useMemo(() => visibleAllocations(state.allocations, state.returnRequests).slice(0, 4), [state]);
  const low = agg.lowStock.slice(0, 3);
  const sym = state.settings.currency;

  const nav = [
    ['Overview', LayoutDashboard, true],
    ['Inventory', Package, false],
    ['QR Scanner', ScanLine, false],
    ['Allocations', ClipboardList, false],
    ['Finance', Wallet, false],
    ['Participants', Users, false],
  ];

  return (
    <AppWindow label="app.robovault.in/admin/overview">
      <div className="flex">
        {/* Sidebar (hidden on very small preview widths) */}
        <aside className="hidden w-36 shrink-0 flex-col bg-navy-900 p-2.5 text-white sm:flex lg:w-44 lg:p-3">
          <div className="mb-3 flex items-center gap-1.5 px-1 pt-1">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-blue-500">
              <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="font-display text-[11px] font-bold tracking-tight lg:text-xs">RoboVault</span>
          </div>
          <div className="space-y-0.5">
            {nav.map(([label, Icon, active]) => (
              <div
                key={label}
                className={cn(
                  'flex items-center gap-2 rounded-lg px-2 py-1.5 text-[10px] font-medium lg:text-[11px]',
                  active ? 'bg-white/10 text-white' : 'text-white/55',
                )}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {label}
              </div>
            ))}
          </div>
          <div className="mt-auto hidden rounded-lg bg-white/5 p-2 lg:block">
            <p className="text-[10px] font-semibold text-white/90">Season {state.settings.season}</p>
            <p className="mt-0.5 text-[9px] leading-snug text-white/45">{state.settings.teamName}</p>
          </div>
        </aside>

        {/* Main */}
        <div className="min-w-0 flex-1 p-2.5 sm:p-3.5 lg:p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-display text-sm font-bold tracking-tight text-navy-900 sm:text-base">Overview</p>
              <p className="hidden truncate text-[10px] text-slate-500 sm:block">Here&apos;s what&apos;s happening across the lab today.</p>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[10px] text-slate-400 md:flex">
                <Search className="h-3 w-3" aria-hidden="true" /> Search inventory…
              </span>
              <span className="relative flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500">
                <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-rose-500" />
              </span>
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-100 text-[9px] font-bold text-blue-700">AK</span>
            </div>
          </div>

          <div className="mt-2.5 grid grid-cols-2 gap-2 lg:grid-cols-4">
            <PreviewStat label="Available stock" value={agg.availableUnits} sub={`${agg.itemTypes} item types`} tone="teal" icon={Package} />
            <PreviewStat label="Allocated" value={agg.allocatedUnits} sub={`${agg.activeAllocs.length} active allocations`} tone="blue" icon={ClipboardList} />
            <PreviewStat label="Participants" value={agg.activeParticipants.length} sub="Active accounts" tone="navy" icon={Users} />
            <PreviewStat label="Prize balance" value={formatCurrency(agg.balance, sym, true)} sub={`${formatCurrency(agg.totalExpenses, sym, true)} spent`} tone="amber" icon={Wallet} />
          </div>

          <div className="mt-2.5 grid grid-cols-1 gap-2 lg:grid-cols-5">
            <div className="rounded-xl border border-slate-200/80 bg-white p-2.5 shadow-sm sm:p-3 lg:col-span-3">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold text-navy-900">Income vs spending</p>
                <span className="flex items-center gap-2 text-[9px] text-slate-500">
                  <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-blue-600" />Income</span>
                  <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-teal-400" />Spent</span>
                </span>
              </div>
              <div className="mt-1">
                <MonthlyBarChart data={monthly} currency={sym} height={138} />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white p-2.5 shadow-sm sm:p-3 lg:col-span-2">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold text-navy-900">Low-stock alerts</p>
                <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-700">{agg.lowStock.length}</span>
              </div>
              <div className="mt-2 space-y-1.5">
                {low.map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5">
                    <span className="min-w-0 truncate text-[10px] font-medium text-navy-800">{item.name}</span>
                    <span className="shrink-0 text-[10px] font-bold text-amber-700">
                      {item.quantityAvailable}/{item.minStock} min
                    </span>
                  </div>
                ))}
                {low.length === 0 && <p className="py-4 text-center text-[10px] text-slate-500">All stock levels healthy.</p>}
              </div>
            </div>
          </div>

          <div className="mt-2.5 rounded-xl border border-slate-200/80 bg-white p-2.5 shadow-sm sm:p-3">
            <p className="text-[11px] font-semibold text-navy-900">Recent allocations</p>
            <div className="mt-1.5 divide-y divide-slate-100">
              {recent.map((a) => (
                <div key={a.id} className="flex items-center gap-2 py-1.5">
                  <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[8.5px] font-bold', initialsColor(a.participantName))}>
                    {initials(a.participantName)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[10.5px] font-semibold text-navy-900">
                      {a.itemName} <span className="font-medium text-slate-500">× {a.quantity}</span>
                    </p>
                    <p className="truncate text-[9.5px] text-slate-500">
                      {a.participantName} · {formatDateShort(a.allocatedAt)}
                    </p>
                  </div>
                  <span className="hidden sm:block"><MiniStatus status={a.status} /></span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </AppWindow>
  );
}

/* ----------------------------------------------------------- Admin preview */

export function AdminPreview() {
  const state = useStore();
  const agg = useMemo(() => aggregate(state), [state]);
  const monthly = useMemo(() => monthlyFinance(state.prizes, state.purchases, 6), [state]);
  const categories = useMemo(() => inventoryByCategory(state.inventory).slice(0, 4), [state]);
  const sym = state.settings.currency;
  const maxCat = Math.max(1, ...categories.map((c) => c.total));

  return (
    <div className="p-3 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-display text-base font-bold text-navy-900 sm:text-lg">Admin overview</p>
          <p className="text-[11px] text-slate-500">Live snapshot of inventory and finances</p>
        </div>
        <span className="rounded-full bg-teal-50 px-2.5 py-1 text-[10px] font-semibold text-teal-700">Synced just now</span>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <PreviewStat label="Total units" value={agg.totalUnits} sub={`${agg.itemTypes} item types`} icon={Package} />
        <PreviewStat label="Available" value={agg.availableUnits} sub={`${agg.utilization}% utilisation`} tone="teal" icon={CheckCircle2} />
        <PreviewStat label="Active allocations" value={agg.activeAllocs.length} sub={`${agg.pendingReturns.length} pending returns`} icon={ClipboardList} />
        <PreviewStat label="Prize balance" value={formatCurrency(agg.balance, sym, true)} sub={`${formatCurrency(agg.totalPrize, sym, true)} raised`} tone="amber" icon={Wallet} />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-navy-900">Monthly cash flow</p>
            <span className="flex items-center gap-2 text-[9.5px] text-slate-500">
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-blue-600" />Income</span>
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-teal-400" />Spent</span>
            </span>
          </div>
          <div className="mt-2">
            <MonthlyBarChart data={monthly} currency={sym} height={170} />
          </div>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
          <p className="text-xs font-semibold text-navy-900">Stock by category</p>
          <div className="mt-3 space-y-3">
            {categories.map((c) => (
              <div key={c.category}>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="truncate font-medium text-navy-800">{c.category}</span>
                  <span className="shrink-0 text-slate-500">{c.available} / {c.total}</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-blue-600" style={{ width: `${(c.total / maxCat) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 rounded-lg bg-blue-50/70 px-3 py-2 text-[10.5px] leading-relaxed text-blue-800">
            {agg.lowStock.length} item{agg.lowStock.length === 1 ? '' : 's'} at or below minimum stock. {agg.overdueAllocs.length} allocation{agg.overdueAllocs.length === 1 ? '' : 's'} overdue.
          </div>
        </div>
      </div>
    </div>
  );
}

/* --------------------------------------------------------- Inventory view */

export function InventoryPreview() {
  const state = useStore();
  const items = state.inventory.filter((i) => !i.archived).slice(0, 5);
  return (
    <div className="p-3 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-display text-base font-bold text-navy-900 sm:text-lg">Inventory</p>
          <p className="text-[11px] text-slate-500">Search, filter and track every component</p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-[10.5px] font-semibold text-white">
          + Add item
        </span>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[10.5px] text-slate-400">
          <Search className="h-3 w-3 shrink-0" aria-hidden="true" /> Search items, codes, locations…
        </span>
        <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[10.5px] font-medium text-slate-600">All categories</span>
        <span className="hidden rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[10.5px] font-medium text-slate-600 sm:inline">In stock</span>
      </div>

      {/* Desktop table */}
      <div className="mt-3 hidden overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-sm sm:block">
        <table className="w-full text-left text-[11px]">
          <thead className="bg-slate-50/80 text-[10px] uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2 font-semibold">Component</th>
              <th className="px-3 py-2 font-semibold">Category</th>
              <th className="px-3 py-2 font-semibold">Available</th>
              <th className="px-3 py-2 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((it) => {
              const st = itemStatus(it);
              return (
                <tr key={it.id}>
                  <td className="px-3 py-2">
                    <p className="font-semibold text-navy-900">{it.name}</p>
                    <p className="text-[10px] text-slate-500">{it.itemCode} · {it.trackingType === 'individual' ? 'Individual asset' : 'Bulk tracked'}</p>
                  </td>
                  <td className="px-3 py-2 text-slate-600">{it.category}</td>
                  <td className="px-3 py-2 font-semibold text-navy-900">{it.quantityAvailable} <span className="font-normal text-slate-400">/ {it.quantityTotal}</span></td>
                  <td className="px-3 py-2"><MiniStatus status={st} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <div className="mt-3 space-y-2 sm:hidden">
        {items.slice(0, 4).map((it) => (
          <div key={it.id} className="rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-navy-900">{it.name}</p>
                <p className="text-[10px] text-slate-500">{it.itemCode} · {it.location}</p>
              </div>
              <MiniStatus status={itemStatus(it)} />
            </div>
            <div className="mt-2 flex items-center justify-between text-[10.5px]">
              <span className="text-slate-500">Available</span>
              <span className="font-semibold text-navy-900">{it.quantityAvailable} of {it.quantityTotal} {it.unit}</span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-blue-600" style={{ width: `${(it.quantityAvailable / Math.max(1, it.quantityTotal)) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ----------------------------------------------------------- Scanner mock */

export function ScannerPreview() {
  const state = useStore();
  const item = state.inventory.find((i) => i.id === 'itm_sg90') || state.inventory[0];
  return (
    <div className="p-3 sm:p-5">
      <div className="grid gap-3 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <p className="font-display text-base font-bold text-navy-900 sm:text-lg">QR Scanner</p>
          <p className="mt-0.5 text-[11px] text-slate-500">Point your camera at a RoboVault label</p>
          <div className="relative mt-3 aspect-[4/3] overflow-hidden rounded-2xl bg-navy-950">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_30%,rgba(37,99,235,0.35),transparent_55%),radial-gradient(circle_at_75%_70%,rgba(45,212,191,0.25),transparent_50%)]" />
            <div className="absolute left-1/2 top-1/2 h-32 w-32 -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/10 sm:h-36 sm:w-36">
              <span className="absolute -left-0.5 -top-0.5 h-6 w-6 rounded-tl-xl border-l-[3px] border-t-[3px] border-teal-300" />
              <span className="absolute -right-0.5 -top-0.5 h-6 w-6 rounded-tr-xl border-r-[3px] border-t-[3px] border-teal-300" />
              <span className="absolute -bottom-0.5 -left-0.5 h-6 w-6 rounded-bl-xl border-b-[3px] border-l-[3px] border-teal-300" />
              <span className="absolute -bottom-0.5 -right-0.5 h-6 w-6 rounded-br-xl border-b-[3px] border-r-[3px] border-teal-300" />
              <span className="absolute inset-x-2 h-0.5 animate-scanline rounded-full bg-teal-300 shadow-[0_0_16px_2px_rgba(45,212,191,0.8)]" />
            </div>
            <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-medium text-white backdrop-blur">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-teal-400" /> Rear camera · Scanning
            </div>
            <div className="absolute inset-x-3 bottom-3 flex items-center justify-between">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur">
                <ScanLine className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="rounded-full bg-white/10 px-3 py-1.5 text-[10px] font-medium text-white backdrop-blur">Align QR inside the frame</span>
            </div>
          </div>
        </div>

        <div className="flex flex-col">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-3 shadow-sm sm:p-4">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-teal-50 text-teal-600">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-[11px] font-bold text-teal-700">QR verified</p>
                <p className="text-[10px] text-slate-500">Signed token validated</p>
              </div>
            </div>
            <div className="mt-3 rounded-xl bg-slate-50 p-3">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Component found</p>
              <p className="mt-1 font-display text-sm font-bold text-navy-900 sm:text-base">{item.name}</p>
              <p className="mt-0.5 text-[10.5px] text-slate-500">{item.itemCode} · {item.location}</p>
              <div className="mt-2.5 flex items-center justify-between rounded-lg bg-white px-2.5 py-2 text-[10.5px]">
                <span className="text-slate-500">Available now</span>
                <span className="font-bold text-teal-700">{item.quantityAvailable} {item.unit}</span>
              </div>
            </div>
            <div className="mt-3 grid gap-2">
              <div className="flex items-center justify-between rounded-lg border border-slate-200 px-2.5 py-2 text-[10.5px]">
                <span className="text-slate-500">Allocate to</span>
                <span className="font-semibold text-navy-900">Priya Sharma</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-200 px-2.5 py-2 text-[10.5px]">
                <span className="text-slate-500">Quantity</span>
                <span className="font-semibold text-navy-900">2 {item.unit}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <span className="flex items-center justify-center rounded-lg bg-blue-600 py-2 text-[10.5px] font-semibold text-white">Allocate</span>
                <span className="flex items-center justify-center rounded-lg border border-slate-200 bg-white py-2 text-[10.5px] font-semibold text-navy-800">Process return</span>
              </div>
            </div>
          </div>
          <p className="mt-2 px-1 text-[10px] leading-relaxed text-slate-500">
            Preview of the scanner workflow. The live scanner uses your device camera, torch and camera switching where supported.
          </p>
        </div>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------- Finance view */

export function FinancePreview() {
  const state = useStore();
  const agg = useMemo(() => aggregate(state), [state]);
  const monthly = useMemo(() => monthlyFinance(state.prizes, state.purchases, 6), [state]);
  const rows = useMemo(() => ledger(state.prizes, state.purchases).slice(0, 4), [state]);
  const sym = state.settings.currency;
  return (
    <div className="p-3 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-display text-base font-bold text-navy-900 sm:text-lg">Finance</p>
          <p className="text-[11px] text-slate-500">Prize money, purchases and a running balance</p>
        </div>
        <div className="flex gap-1.5">
          <span className="rounded-lg bg-blue-600 px-2.5 py-1.5 text-[10px] font-semibold text-white">+ Prize money</span>
          <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-semibold text-navy-800">+ Record purchase</span>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <PreviewStat label="Total prize money" value={formatCurrency(agg.totalPrize, sym, true)} icon={Wallet} />
        <PreviewStat label="Total expenses" value={formatCurrency(agg.totalExpenses, sym, true)} tone="amber" icon={ClipboardList} />
        <PreviewStat label="Remaining balance" value={formatCurrency(agg.balance, sym, true)} tone="teal" icon={CheckCircle2} />
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-navy-900">Monthly cash flow</p>
            <span className="flex items-center gap-2 text-[9.5px] text-slate-500">
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-blue-600" />Income</span>
              <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-teal-400" />Spent</span>
            </span>
          </div>
          <div className="mt-2">
            <MonthlyBarChart data={monthly} currency={sym} height={165} />
          </div>
        </div>
        <div className="rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
          <p className="text-xs font-semibold text-navy-900">Recent ledger entries</p>
          <div className="mt-2 divide-y divide-slate-100">
            {rows.map((r) => (
              <div key={r.id} className="flex items-center gap-2 py-2">
                <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold', r.type === 'income' ? 'bg-teal-50 text-teal-600' : 'bg-amber-50 text-amber-600')}>
                  {r.type === 'income' ? '+' : '−'}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-semibold text-navy-900">{r.title}</p>
                  <p className="truncate text-[9.5px] text-slate-500">{r.category} · {formatDateShort(r.date)}</p>
                </div>
                <span className={cn('shrink-0 text-[11px] font-bold', r.type === 'income' ? 'text-teal-700' : 'text-navy-900')}>
                  {r.type === 'income' ? '+' : '−'}{formatCurrency(Math.abs(r.amount), sym)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------- Participant view */

export function ParticipantPreview() {
  const state = useStore();
  const user = state.users.find((u) => u.id === 'usr_priya') || state.users.find((u) => u.role === 'participant');
  const allocs = useMemo(() => {
    if (!user) return [];
    const ids = new Set(activeAllocationsFor(state.allocations, { participantId: user.id }).map((a) => a.id));
    return visibleAllocations(state.allocations, state.returnRequests)
      .filter((a) => ids.has(a.id))
      .sort((a, b) => new Date(a.expectedReturnAt) - new Date(b.expectedReturnAt));
  }, [state, user]);
  const notifs = useMemo(() => notificationsFor(state, user).filter((n) => !n.read).length, [state, user]);
  const overdue = allocs.filter((a) => a.status === 'overdue').length;
  const pending = state.returnRequests.filter((r) => r.participantId === user?.id && r.status === 'pending').length;

  return (
    <div className="p-3 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-display text-sm font-bold text-navy-900 sm:text-base">Hi, {user?.name?.split(' ')[0]} 👋</p>
          <p className="truncate text-[10.5px] text-slate-500">{user?.title} · {user?.rollNo}</p>
        </div>
        <span className="flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-[10px] font-semibold text-blue-700">
          <Bell className="h-3 w-3" aria-hidden="true" /> {notifs} new
        </span>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <PreviewStat label="Items held" value={allocs.length} sub="Active allocations" icon={Package} />
        <PreviewStat label="Overdue" value={overdue} sub="Needs attention" tone="amber" icon={ClipboardList} />
        <PreviewStat label="Return requests" value={pending} sub="Awaiting review" tone="teal" icon={CheckCircle2} />
      </div>
      <div className="mt-3">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-navy-900">My equipment</p>
          <span className="text-[10px] font-semibold text-blue-600">View all</span>
        </div>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {allocs.slice(0, 4).map((a) => (
            <div key={a.id} className="rounded-xl border border-slate-200/80 bg-white p-3 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[11.5px] font-semibold text-navy-900">{a.itemName}</p>
                  <p className="text-[10px] text-slate-500">{formatDateShort(a.allocatedAt)} · Qty {a.quantity}</p>
                </div>
                <MiniStatus status={a.status} />
              </div>
              <div className="mt-2 flex items-center justify-between rounded-lg bg-slate-50 px-2 py-1.5 text-[10px]">
                <span className="text-slate-500">{a.status === 'overdue' ? 'Was due' : 'Return by'}</span>
                <span className={cn('font-semibold', a.status === 'overdue' ? 'text-rose-600' : 'text-navy-800')}>
                  {formatDateShort(a.expectedReturnAt)} · {dueLabel(a.expectedReturnAt)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export const PREVIEW_TABS = [
  { value: 'admin', label: 'Admin dashboard', description: 'Live stock, allocation, return and finance health for the whole lab.', icon: LayoutDashboard, Component: AdminPreview },
  { value: 'inventory', label: 'Inventory management', description: 'Searchable, filterable inventory with clear stock, status and location.', icon: Package, Component: InventoryPreview },
  { value: 'scanner', label: 'QR scanner', description: 'Camera-based scanning with signed QR verification, allocation and returns.', icon: ScanLine, Component: ScannerPreview },
  { value: 'finance', label: 'Finance dashboard', description: 'Prize money, purchases and balance tracked in an auditable ledger.', icon: Wallet, Component: FinancePreview },
  { value: 'participant', label: 'Participant dashboard', description: 'A focused view where members see only their own equipment and requests.', icon: Users, Component: ParticipantPreview },
];

export { Settings };
