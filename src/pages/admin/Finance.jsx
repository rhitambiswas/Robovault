import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Plus,
  ReceiptText,
  TrendingDown,
  TrendingUp,
  Trophy,
  Wallet,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  ProgressBar,
  Select,
  Tabs,
  Textarea,
} from '../../components/ui';
import { MonthlyBarChart } from '../../components/charts';
import { useStore } from '../../lib/store';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { addPrizeMoney, recordPurchase } from '../../lib/services';
import { canAccess } from '../../lib/permissions';
import { aggregate, ledger, monthlyFinance } from '../../lib/metrics';
import {
  cn,
  downloadFile,
  formatCurrency,
  formatDate,
  formatDateShort,
  toCsv,
  toInputDate,
} from '../../lib/utils';

const PRIZE_CATEGORIES = ['Competition', 'Grant', 'Sponsorship', 'Donation', 'Other'];
const PURCHASE_CATEGORIES = ['Components', 'Single Board Computers', 'Sensors', 'Power', 'Mechanical', 'Fabrication', 'Tools', 'Events', 'Travel', 'Consumables', 'Other'];
const PAYMENT_METHODS = ['UPI', 'Card', 'Net Banking', 'Cash', 'Other'];

function PrizeModal({ onClose }) {
  const { user } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({
    source: '',
    category: 'Competition',
    amount: '',
    date: toInputDate(new Date()),
    note: '',
  });
  const [error, setError] = useState('');
  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setError('');
  };
  const submit = (e) => {
    e.preventDefault();
    const res = addPrizeMoney({ ...form, amount: Number(form.amount) }, user);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success(`${res.entry.source} added to the ledger`);
    onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Add prize money"
      description="Record competition winnings, grants or sponsorships as income."
      size="md"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} className="w-full sm:w-auto">Cancel</Button>
          <Button onClick={submit} className="w-full sm:w-auto">
            <Plus className="h-4 w-4" aria-hidden="true" /> Add income
          </Button>
        </div>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Prize or source name" htmlFor="prize-source" required>
          <Input id="prize-source" value={form.source} onChange={(e) => set('source', e.target.value)} placeholder="e.g. National Robotics Championship — 1st place" maxLength={90} autoComplete="off" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category" htmlFor="prize-category">
            <Select id="prize-category" value={form.category} onChange={(e) => set('category', e.target.value)}>
              {PRIZE_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label="Amount" htmlFor="prize-amount" required>
            <Input id="prize-amount" type="number" inputMode="decimal" min="1" step="1" value={form.amount} onChange={(e) => set('amount', e.target.value)} placeholder="0" />
          </Field>
          <Field label="Date received" htmlFor="prize-date" required className="sm:col-span-2">
            <Input id="prize-date" type="date" value={form.date} onChange={(e) => set('date', e.target.value)} />
          </Field>
        </div>
        <Field label="Note (optional)" htmlFor="prize-note">
          <Textarea id="prize-note" rows={2} value={form.note} onChange={(e) => set('note', e.target.value)} placeholder="Event, round or reference details…" maxLength={200} />
        </Field>
        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-3 text-[13px] font-medium text-rose-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {error}
          </div>
        )}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}

export function PurchaseModal({ onClose }) {
  const state = useStore();
  const { user } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({
    title: '',
    vendor: '',
    category: 'Components',
    amount: '',
    quantity: '1',
    date: toInputDate(new Date()),
    paymentMethod: 'UPI',
    itemId: '',
    note: '',
  });
  const [error, setError] = useState('');
  const items = useMemo(
    () => state.inventory.filter((i) => !i.archived).sort((a, b) => a.name.localeCompare(b.name)),
    [state.inventory],
  );
  const linked = form.itemId ? items.find((i) => i.id === form.itemId) : null;
  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setError('');
  };
  const submit = (e) => {
    e.preventDefault();
    const res = recordPurchase(
      { ...form, amount: Number(form.amount), quantity: Number(form.quantity), itemId: form.itemId || null },
      user,
    );
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success(
      res.restocked
        ? `${form.title.trim()} recorded · ${Number(form.quantity)} ${res.restocked.item.unit} added to ${res.restocked.item.name}`
        : `${form.title.trim()} recorded as an expense`,
    );
    onClose();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Record purchase"
      description="Log a component purchase or team expense. Link an inventory item to restock it automatically."
      size="lg"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} className="w-full sm:w-auto">Cancel</Button>
          <Button onClick={submit} className="w-full sm:w-auto">
            <ReceiptText className="h-4 w-4" aria-hidden="true" /> Record purchase
          </Button>
        </div>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Purchase title" htmlFor="pur-title" required className="sm:col-span-2">
            <Input id="pur-title" value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. HC-SR04 Ultrasonic Sensors" maxLength={90} autoComplete="off" />
          </Field>
          <Field label="Vendor / payee" htmlFor="pur-vendor" required>
            <Input id="pur-vendor" value={form.vendor} onChange={(e) => set('vendor', e.target.value)} placeholder="e.g. Robu Electronics" maxLength={60} autoComplete="off" />
          </Field>
          <Field label="Category" htmlFor="pur-category">
            <Select id="pur-category" value={form.category} onChange={(e) => set('category', e.target.value)}>
              {PURCHASE_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label="Amount" htmlFor="pur-amount" required>
            <Input id="pur-amount" type="number" inputMode="decimal" min="1" step="1" value={form.amount} onChange={(e) => set('amount', e.target.value)} placeholder="0" />
          </Field>
          <Field label="Quantity" htmlFor="pur-qty" hint="Used when restocking a linked item.">
            <Input id="pur-qty" type="number" inputMode="numeric" min="1" step="1" value={form.quantity} onChange={(e) => set('quantity', e.target.value)} />
          </Field>
          <Field label="Purchase date" htmlFor="pur-date" required>
            <Input id="pur-date" type="date" value={form.date} onChange={(e) => set('date', e.target.value)} />
          </Field>
          <Field label="Payment method" htmlFor="pur-method">
            <Select id="pur-method" value={form.paymentMethod} onChange={(e) => set('paymentMethod', e.target.value)}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </Select>
          </Field>
        </div>

        <Field
          label="Restock an inventory item (optional)"
          htmlFor="pur-item"
          hint={linked ? `Saving will add ${Math.max(1, Number(form.quantity) || 1)} ${linked.unit} to ${linked.name} (currently ${linked.quantityAvailable} available).` : 'Leave as “Expense only” for travel, fees and other non-inventory costs.'}
        >
          <Select id="pur-item" value={form.itemId} onChange={(e) => set('itemId', e.target.value)}>
            <option value="">Expense only — don’t touch inventory</option>
            {items.map((it) => (
              <option key={it.id} value={it.id}>{it.name} · {it.itemCode}</option>
            ))}
          </Select>
        </Field>

        <Field label="Note (optional)" htmlFor="pur-note">
          <Textarea id="pur-note" rows={2} value={form.note} onChange={(e) => set('note', e.target.value)} placeholder="Invoice number, purpose or justification…" maxLength={200} />
        </Field>

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-3 text-[13px] font-medium text-rose-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {error}
          </div>
        )}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}

function FinanceStat({ icon: Icon, label, value, sub, tone = 'blue' }) {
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

export default function Finance() {
  const { user } = useAuth();
  const canEntry = canAccess(user, 'finance', 'entry');
  const state = useStore();
  const sym = state.settings.currency;
  const agg = useMemo(() => aggregate(state), [state]);
  const monthly = useMemo(() => monthlyFinance(state.prizes, state.purchases, 6), [state]);
  const entries = useMemo(() => ledger(state.prizes, state.purchases), [state.prizes, state.purchases]);

  const [ledgerTab, setLedgerTab] = useState('all');
  const [prizeOpen, setPrizeOpen] = useState(false);
  const [purchaseOpen, setPurchaseOpen] = useState(false);

  const thisMonth = monthly[monthly.length - 1] || { income: 0, expense: 0 };
  const filteredEntries = entries.filter((e) => ledgerTab === 'all' || e.type === ledgerTab);

  const spendingByCategory = useMemo(() => {
    const map = new Map();
    state.purchases.forEach((p) => {
      const cur = map.get(p.category) || { category: p.category, amount: 0, count: 0 };
      cur.amount += Number(p.amount) || 0;
      cur.count += 1;
      map.set(p.category, cur);
    });
    return [...map.values()].sort((a, b) => b.amount - a.amount);
  }, [state.purchases]);
  const maxSpend = Math.max(1, ...spendingByCategory.map((c) => c.amount));

  const exportLedger = () => {
    const rows = [
      ['Date', 'Type', 'Description', 'Category', 'Vendor / Method', 'Amount', 'Note', 'Recorded by'],
      ...entries.map((e) => [
        formatDate(e.date),
        e.type === 'income' ? 'Income' : 'Expense',
        e.title,
        e.category,
        e.type === 'income' ? '—' : `${e.vendor} (${e.method})`,
        Math.abs(e.amount),
        e.note,
        e.recordedBy,
      ]),
    ];
    downloadFile('robovault-finance-ledger.csv', toCsv(rows));
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Finance"
        subtitle="Prize money, purchases and the remaining balance — every entry in one auditable ledger."
        actions={
          canEntry ? (
            <>
              <Button variant="secondary" size="md" onClick={() => setPurchaseOpen(true)}>
                <ReceiptText className="h-4 w-4" aria-hidden="true" /> Record purchase
              </Button>
              <Button size="md" onClick={() => setPrizeOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" /> Add prize money
              </Button>
            </>
          ) : null
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <FinanceStat
          icon={Trophy}
          label="Total prize money"
          value={formatCurrency(agg.totalPrize, sym)}
          sub={`${state.prizes.length} income entr${state.prizes.length === 1 ? 'y' : 'ies'} recorded`}
          tone="teal"
        />
        <FinanceStat
          icon={ReceiptText}
          label="Total expenses"
          value={formatCurrency(agg.totalExpenses, sym)}
          sub={`${state.purchases.length} purchases across ${spendingByCategory.length} categories`}
          tone="amber"
        />
        <FinanceStat
          icon={Wallet}
          label="Remaining balance"
          value={formatCurrency(agg.balance, sym)}
          sub={agg.totalPrize > 0 ? `${Math.round((agg.balance / agg.totalPrize) * 100)}% of prize money remains` : 'No income recorded yet'}
          tone="blue"
        />
        <FinanceStat
          icon={thisMonth.expense > 0 ? TrendingDown : TrendingUp}
          label="This month"
          value={formatCurrency(thisMonth.expense, sym)}
          sub={`spent this month · ${formatCurrency(thisMonth.income, sym)} received`}
          tone="navy"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3 lg:gap-5">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Monthly cash flow"
            subtitle="Prize money received vs purchases and expenses, last 6 months"
            icon={TrendingUp}
            action={
              <div className="hidden items-center gap-3 text-[11px] text-slate-500 sm:flex">
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-blue-600" aria-hidden="true" />Income</span>
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-teal-400" aria-hidden="true" />Spending</span>
              </div>
            }
          />
          <div className="p-4 sm:p-5">
            <MonthlyBarChart data={monthly} currency={sym} height={230} />
            <div className="mt-3 grid grid-cols-2 gap-3 sm:hidden">
              <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                <p className="flex items-center gap-1.5 text-[11px] text-slate-500"><span className="h-2 w-2 rounded-full bg-blue-600" aria-hidden="true" />Income · 6 mo</p>
                <p className="mt-1 font-display text-base font-extrabold text-navy-900">{formatCurrency(monthly.reduce((s, m) => s + m.income, 0), sym)}</p>
              </div>
              <div className="rounded-xl bg-slate-50 px-3 py-2.5">
                <p className="flex items-center gap-1.5 text-[11px] text-slate-500"><span className="h-2 w-2 rounded-full bg-teal-400" aria-hidden="true" />Spent · 6 mo</p>
                <p className="mt-1 font-display text-base font-extrabold text-navy-900">{formatCurrency(monthly.reduce((s, m) => s + m.expense, 0), sym)}</p>
              </div>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Spending by category" subtitle="Where the team’s money is going" icon={ReceiptText} />
          <div className="p-4 sm:p-5">
            {spendingByCategory.length === 0 ? (
              <EmptyState icon={ReceiptText} title="No purchases yet" description="Record a purchase to see the category breakdown." className="py-6" />
            ) : (
              <ul className="space-y-3.5">
                {spendingByCategory.slice(0, 6).map((c, i) => (
                  <li key={c.category}>
                    <div className="flex items-center justify-between gap-3 text-[12.5px]">
                      <span className="truncate font-medium text-navy-800">{c.category}</span>
                      <span className="shrink-0 font-semibold tabular-nums text-navy-900">{formatCurrency(c.amount, sym)}</span>
                    </div>
                    <ProgressBar value={(c.amount / maxSpend) * 100} tone={i === 0 ? 'teal' : 'blue'} className="mt-1.5" />
                    <p className="mt-1 text-[11px] text-slate-400">{c.count} purchase{c.count === 1 ? '' : 's'} · {Math.round((c.amount / Math.max(1, agg.totalExpenses)) * 100)}% of spending</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>
      </div>

      {/* Ledger */}
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 px-4 pt-4 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:pt-5">
          <div>
            <h3 className="font-display text-[15px] font-bold tracking-tight text-navy-900 sm:text-base">Transaction ledger</h3>
            <p className="mt-0.5 text-xs text-slate-500 sm:text-[13px]">
              {entries.length} entries · income {formatCurrency(agg.totalPrize, sym)} · expenses {formatCurrency(agg.totalExpenses, sym)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Tabs
              value={ledgerTab}
              onChange={setLedgerTab}
              tabs={[
                { value: 'all', label: 'All' },
                { value: 'income', label: 'Income' },
                { value: 'expense', label: 'Expenses' },
              ]}
            />
            <Button variant="secondary" size="sm" onClick={exportLedger}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" /> Export CSV
            </Button>
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <EmptyState icon={Wallet} title="No entries yet" description="Add prize money or record a purchase to start the ledger." className="py-10" />
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
            {filteredEntries.map((e) => {
              const income = e.type === 'income';
              return (
                <li key={e.id} className="flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-slate-50/60 sm:px-5">
                  <span className={cn('mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', income ? 'bg-teal-50 text-teal-600' : 'bg-amber-50 text-amber-600')}>
                    {income ? <ArrowDownLeft className="h-[18px] w-[18px]" aria-hidden="true" /> : <ArrowUpRight className="h-[18px] w-[18px]" aria-hidden="true" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-semibold leading-snug text-navy-900">{e.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                      {e.category} · {formatDate(e.date)}
                      {income ? '' : ` · ${e.vendor} · ${e.method}`}
                    </p>
                    {e.note && <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">{e.note}</p>}
                    <p className="mt-1 text-[11px] text-slate-400">Recorded by {e.recordedBy}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={cn('whitespace-nowrap text-[13.5px] font-bold tabular-nums', income ? 'text-teal-700' : 'text-navy-900')}>
                      {income ? '+' : '−'}{formatCurrency(Math.abs(e.amount), sym)}
                    </p>
                    <Badge tone={income ? 'teal' : 'amber'} className="mt-1.5">{income ? 'Income' : 'Expense'}</Badge>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {prizeOpen && <PrizeModal onClose={() => setPrizeOpen(false)} />}
      {purchaseOpen && <PurchaseModal onClose={() => setPurchaseOpen(false)} />}
    </div>
  );
}
