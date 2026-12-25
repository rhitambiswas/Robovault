import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays,
  Download,
  PackagePlus,
  Plus,
  ReceiptText,
  RotateCcw,
  ShoppingCart,
  TrendingDown,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  SearchInput,
  Select,
  buttonClasses,
} from '../../components/ui';
import { PurchaseModal } from './Finance';
import { useStore } from '../../lib/store';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { canAccess } from '../../lib/permissions';
import {
  cn,
  downloadFile,
  formatCurrency,
  formatDate,
  formatDateShort,
  startOfDay,
  toCsv,
} from '../../lib/utils';

const PAYMENT_METHODS = ['UPI', 'Card', 'Net Banking', 'Cash', 'Other'];

function SpendStat({ icon: Icon, label, value, sub, tone = 'blue' }) {
  const tones = {
    blue: 'bg-blue-50 text-blue-600',
    teal: 'bg-teal-50 text-teal-600',
    amber: 'bg-amber-50 text-amber-600',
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
      <p className="mt-2.5 font-display text-[22px] font-extrabold leading-none tracking-tight text-navy-900 sm:text-[26px]">{value}</p>
      {sub && <p className="mt-2 text-[11.5px] leading-snug text-slate-500 sm:text-xs">{sub}</p>}
    </Card>
  );
}

export default function Purchases() {
  const state = useStore();
  const { user } = useAuth();
  const canEntry = canAccess(user, 'purchases', 'entry') || canAccess(user, 'finance', 'entry');
  const toast = useToast();
  const sym = state.settings.currency;

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [method, setMethod] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const purchases = useMemo(
    () =>
      state.purchases
        .map((p) => ({
          ...p,
          item: p.itemId ? state.inventory.find((i) => i.id === p.itemId) || null : null,
        }))
        .sort((a, b) => new Date(b.date) - new Date(a.date)),
    [state.purchases, state.inventory],
  );

  const categories = useMemo(
    () => [...new Set(purchases.map((p) => p.category).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [purchases],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const fromTime = from ? startOfDay(from).getTime() : null;
    const toTime = to ? startOfDay(to).getTime() + 86400000 - 1 : null;
    return purchases.filter((p) => {
      if (category !== 'all' && p.category !== category) return false;
      if (method !== 'all' && p.paymentMethod !== method) return false;
      const t = new Date(p.date).getTime();
      if (fromTime && t < fromTime) return false;
      if (toTime && t > toTime) return false;
      if (term) {
        const hay = `${p.title} ${p.vendor} ${p.category} ${p.paymentMethod} ${p.note} ${p.item?.name || ''} ${p.recordedBy || ''}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [purchases, search, category, method, from, to]);

  const summary = useMemo(() => {
    const total = purchases.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const linked = purchases.filter((p) => p.itemId).length;
    const largest = purchases.reduce((m, p) => (Number(p.amount) > (m?.amount || 0) ? p : m), null);
    const topVendorMap = new Map();
    purchases.forEach((p) => {
      topVendorMap.set(p.vendor, (topVendorMap.get(p.vendor) || 0) + (Number(p.amount) || 0));
    });
    const topVendor = [...topVendorMap.entries()].sort((a, b) => b[1] - a[1])[0] || null;
    return { total, linked, largest, topVendor };
  }, [purchases]);

  const filteredTotal = filtered.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const hasFilters = search.trim() || category !== 'all' || method !== 'all' || from || to;

  const reset = () => {
    setSearch('');
    setCategory('all');
    setMethod('all');
    setFrom('');
    setTo('');
  };

  const exportCsv = () => {
    if (filtered.length === 0) {
      toast.info('Nothing to export with the current filters.');
      return;
    }
    const rows = [
      ['Date', 'Purchase', 'Vendor', 'Category', 'Amount', 'Quantity', 'Payment method', 'Linked inventory item', 'Note', 'Recorded by'],
      ...filtered.map((p) => [
        formatDate(p.date),
        p.title,
        p.vendor,
        p.category,
        Number(p.amount) || 0,
        p.quantity || 1,
        p.paymentMethod,
        p.item ? `${p.item.name} (${p.item.itemCode})` : '',
        p.note || '',
        p.recordedBy || '',
      ]),
    ];
    downloadFile('robovault-purchases.csv', toCsv(rows));
    toast.success(`${filtered.length} purchase${filtered.length === 1 ? '' : 's'} exported as CSV`);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Purchases"
        subtitle="Every component bought, vendor paid and stock restocked — tied directly to the finance ledger."
        actions={
          <>
            <Button variant="secondary" size="md" onClick={exportCsv}>
              <Download className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Export CSV</span>
              <span className="sm:hidden">Export</span>
            </Button>
            {canEntry && (
              <Button size="md" onClick={() => setModalOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" /> Record purchase
              </Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <SpendStat
          icon={TrendingDown}
          label="Total spent"
          value={formatCurrency(summary.total, sym)}
          sub={`Across ${purchases.length} purchase${purchases.length === 1 ? '' : 's'}`}
          tone="amber"
        />
        <SpendStat
          icon={ShoppingCart}
          label="Purchases logged"
          value={purchases.length}
          sub={summary.topVendor ? `Top vendor: ${summary.topVendor[0]}` : 'No vendors yet'}
          tone="blue"
        />
        <SpendStat
          icon={PackagePlus}
          label="Stock restocks"
          value={summary.linked}
          sub="Purchases linked to inventory items"
          tone="teal"
        />
        <SpendStat
          icon={ReceiptText}
          label="Largest purchase"
          value={summary.largest ? formatCurrency(summary.largest.amount, sym) : formatCurrency(0, sym)}
          sub={summary.largest ? summary.largest.title : 'Record a purchase to see it here'}
          tone="navy"
        />
      </div>

      <Card className="p-3 sm:p-4">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,190px)_minmax(0,170px)_minmax(0,160px)_minmax(0,160px)]">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search item, vendor, note…"
            className="sm:col-span-2 xl:col-span-1"
          />
          <Select aria-label="Filter by category" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="all">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </Select>
          <Select aria-label="Filter by payment method" value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="all">All payment methods</option>
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </Select>
          <div className="relative">
            <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <Input
              type="date"
              aria-label="Purchases from date"
              value={from}
              max={to || undefined}
              onChange={(e) => setFrom(e.target.value)}
              className="pl-9 !text-[13px]"
            />
          </div>
          <div className="relative">
            <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <Input
              type="date"
              aria-label="Purchases until date"
              value={to}
              min={from || undefined}
              onChange={(e) => setTo(e.target.value)}
              className="pl-9 !text-[13px]"
            />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <p>
            Showing <span className="font-semibold text-navy-900">{filtered.length}</span> of {purchases.length} purchases
            {filtered.length > 0 && (
              <> · <span className="font-semibold text-amber-700">{formatCurrency(filteredTotal, sym)}</span> in view</>
            )}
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
            icon={hasFilters ? ShoppingCart : ReceiptText}
            title={hasFilters ? 'No purchases match these filters' : 'No purchases recorded yet'}
            description={
              hasFilters
                ? 'Try a different search term, category or date range.'
                : 'Record a component purchase to track spending and optionally restock an inventory item automatically.'
            }
            action={
              hasFilters ? (
                <Button variant="secondary" size="md" onClick={reset}>Clear filters</Button>
              ) : (
                canEntry && (
                  <Button size="md" onClick={() => setModalOpen(true)}>
                    <Plus className="h-4 w-4" aria-hidden="true" /> Record purchase
                  </Button>
                )
              )
            }
          />
        </Card>
      ) : (
        <>
          {/* Desktop table */}
          <Card className="hidden overflow-hidden lg:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] uppercase tracking-wide text-slate-500">
                    <th className="px-5 py-3 font-semibold">Purchase</th>
                    <th className="px-4 py-3 font-semibold">Vendor</th>
                    <th className="px-4 py-3 font-semibold">Category</th>
                    <th className="px-4 py-3 font-semibold">Date</th>
                    <th className="px-4 py-3 font-semibold">Inventory impact</th>
                    <th className="px-4 py-3 text-right font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((p) => (
                    <tr key={p.id} className="transition-colors hover:bg-slate-50/60">
                      <td className="max-w-[260px] px-5 py-3.5">
                        <p className="font-semibold leading-snug text-navy-900">{p.title}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {p.paymentMethod}{p.note ? ` · ${p.note}` : ''}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">Recorded by {p.recordedBy || 'Admin'}</p>
                      </td>
                      <td className="px-4 py-3.5 text-[13px] text-slate-700">{p.vendor}</td>
                      <td className="px-4 py-3.5">
                        <Badge tone="slate">{p.category}</Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-[13px] text-slate-600">{formatDate(p.date)}</td>
                      <td className="px-4 py-3.5">
                        {p.item ? (
                          <Link
                            to={`/admin/inventory?q=${encodeURIComponent(p.item.name)}`}
                            className="inline-flex flex-col rounded-lg text-left transition hover:text-blue-700"
                          >
                            <span className="max-w-[190px] truncate text-[13px] font-medium text-navy-800">+{p.quantity || 1} {p.item.unit} · {p.item.name}</span>
                            <span className="text-[11px] text-teal-700">Restocked automatically</span>
                          </Link>
                        ) : (
                          <span className="text-xs text-slate-400">Expense only</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right font-display text-[15px] font-extrabold tabular-nums text-navy-900">
                        {formatCurrency(p.amount, sym)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-slate-200 bg-slate-50/70">
                    <td colSpan={5} className="px-5 py-3 text-[12.5px] font-semibold text-slate-600">
                      Total in view ({filtered.length})
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-display text-base font-extrabold tabular-nums text-navy-900">
                      {formatCurrency(filteredTotal, sym)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>

          {/* Mobile cards */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:hidden">
            {filtered.map((p) => (
              <Card key={p.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[14.5px] font-semibold leading-snug text-navy-900">{p.title}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{p.vendor}</p>
                  </div>
                  <p className="shrink-0 whitespace-nowrap font-display text-[16px] font-extrabold tabular-nums text-navy-900">
                    {formatCurrency(p.amount, sym)}
                  </p>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <Badge tone="slate">{p.category}</Badge>
                  <Badge tone="blue">{p.paymentMethod}</Badge>
                  <span className="text-[11.5px] text-slate-500">{formatDateShort(p.date)}</span>
                </div>

                {p.note && <p className="mt-2.5 line-clamp-2 text-[12.5px] leading-relaxed text-slate-600">{p.note}</p>}

                <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2.5 text-[11.5px]">
                  {p.item ? (
                    <>
                      <span className="min-w-0 truncate font-medium text-teal-700">
                        Restocked +{p.quantity || 1} {p.item.unit} · {p.item.name}
                      </span>
                      <Link
                        to={`/admin/inventory?q=${encodeURIComponent(p.item.name)}`}
                        className="shrink-0 font-semibold text-blue-700"
                      >
                        View
                      </Link>
                    </>
                  ) : (
                    <span className="text-slate-500">Expense only · no stock change</span>
                  )}
                </div>
                <p className="mt-2 text-[11px] text-slate-400">Recorded by {p.recordedBy || 'Admin'}</p>
              </Card>
            ))}
          </div>
        </>
      )}

      <p className="text-center text-xs text-slate-400">
        Looking for prize money, balance and the full ledger?{' '}
        <Link to="/admin/finance" className={buttonClasses({ variant: 'ghost', size: 'xs', className: '!px-2 align-middle' })}>
          Open Finance
        </Link>
      </p>

      {modalOpen && <PurchaseModal onClose={() => setModalOpen(false)} />}
    </div>
  );
}
