import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Minus,
  Plus,
  RotateCcw,
  Undo2,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  SearchInput,
  Select,
  Textarea,
} from '../../components/ui';
import { useStore } from '../../lib/store';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { isOutsideRecipient, processReturn, recipientOf } from '../../lib/services';
import { allocationStatus, findItem } from '../../lib/metrics';
import {
  CONDITIONS,
  CONDITION_LABELS,
  STATUS_META,
  cn,
  dueLabel,
  formatDate,
  formatDateShort,
  startOfDay,
  toInputDate,
} from '../../lib/utils';

const RETURN_CONDITIONS = CONDITIONS;

export function ProcessReturnModal({ allocation, onClose }) {
  const state = useStore();
  const { user } = useAuth();
  const toast = useToast();
  const [qty, setQty] = useState(allocation.quantity);
  const [condition, setCondition] = useState('good');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setQty(allocation.quantity);
  }, [allocation.id, allocation.quantity]);

  const item = findItem(state, allocation.itemId);
  const max = allocation.quantity;

  const submit = (e) => {
    e.preventDefault();
    setError('');
    const amount = Math.floor(Number(qty) || 0);
    if (amount < 1 || amount > max) {
      setError(`Enter a quantity between 1 and ${max}.`);
      return;
    }
    const res = processReturn({ allocationId: allocation.id, quantity: amount, condition, note }, user);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success(res.message);
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Record a return"
      description={`${allocation.participantName} · ${allocation.itemName}`}
      size="md"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} className="w-full sm:w-auto">Cancel</Button>
          <Button onClick={submit} className="w-full sm:w-auto">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Confirm return
          </Button>
        </div>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        {isOutsideRecipient(allocation) && (
          <div className="rounded-xl border border-violet-200/80 bg-violet-50/60 px-3.5 py-3 text-[12.5px] leading-relaxed text-violet-900">
            <p className="flex flex-wrap items-center gap-1.5 font-semibold">
              Outside team member
              <Badge tone="violet">{allocation.externalName || allocation.participantName}</Badge>
            </p>
            <p className="mt-1">
              {[allocation.externalTeam, allocation.externalContact, allocation.externalId && `ID ${allocation.externalId}`]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5 rounded-2xl bg-slate-50 p-3.5 text-[13px]">
          <div>
            <p className="text-[11px] text-slate-500">Item</p>
            <p className="mt-0.5 font-semibold text-navy-900">{allocation.itemName}</p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Allocated</p>
            <p className="mt-0.5 font-semibold text-navy-900">{formatDate(allocation.allocatedAt)}</p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Held now</p>
            <p className="mt-0.5 font-semibold text-navy-900">{max} {item?.unit || 'units'}</p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500">Due</p>
            <p className="mt-0.5 font-semibold text-navy-900">
              {formatDate(allocation.expectedReturnAt)}
              {!allocation.returnedAt && new Date(allocation.expectedReturnAt) < new Date() && (
                <span className="ml-1.5 font-medium text-rose-600">({dueLabel(allocation.expectedReturnAt)})</span>
              )}
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-navy-800">Quantity returned</p>
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-soft">
              <button
                type="button"
                onClick={() => setQty((q) => Math.max(1, Number(q) - 1))}
                disabled={Number(qty) <= 1}
                className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-navy-900 transition hover:bg-slate-200 disabled:opacity-40"
                aria-label="Decrease quantity"
              >
                <Minus className="h-4 w-4" />
              </button>
              <div className="flex-1 text-center">
                <input
                  type="number"
                  min="1"
                  max={max}
                  value={qty}
                  onChange={(e) => setQty(Math.max(1, Math.min(max, Math.floor(Number(e.target.value) || 1))))}
                  aria-label="Quantity returned"
                  className="w-full border-0 bg-transparent p-0 text-center font-display text-xl font-extrabold text-navy-900 focus:outline-none"
                />
                <p className="text-[11px] text-slate-500">of {max} held</p>
              </div>
              <button
                type="button"
                onClick={() => setQty((q) => Math.min(max, Number(q) + 1))}
                disabled={Number(qty) >= max}
                className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-navy-900 transition hover:bg-slate-200 disabled:opacity-40"
                aria-label="Increase quantity"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
          <Field label="Condition on return" htmlFor="return-condition">
            <Select id="return-condition" value={condition} onChange={(e) => setCondition(e.target.value)}>
              {RETURN_CONDITIONS.map((c) => (
                <option key={c} value={c}>{CONDITION_LABELS[c]}</option>
              ))}
            </Select>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
              {condition === 'good' || condition === 'new'
                ? 'Units go back to available stock in working condition.'
                : 'The item’s condition is downgraded so the team knows it needs attention.'}
            </p>
          </Field>
        </div>

        <Field label="Return note (optional)" htmlFor="return-note">
          <Textarea
            id="return-note"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Anything worth recording about this return…"
            maxLength={200}
          />
        </Field>

        {Number(qty) < max && (
          <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-800">
            Partial return: {max - Number(qty)} {item?.unit || 'unit(s)'} will remain allocated to {allocation.participantName}.
          </p>
        )}

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-3 text-[13px] font-medium leading-relaxed text-rose-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {error}
          </div>
        )}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}

const STATUS_FILTERS = [
  { value: 'all', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'return_requested', label: 'Return requested' },
  { value: 'returned', label: 'Returned' },
];

export default function Allocations() {
  const state = useStore();
  const [search, setSearch] = useState('');
  const [participantId, setParticipantId] = useState('all');
  const [status, setStatus] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [returning, setReturning] = useState(null);

  const rows = useMemo(() => {
    return state.allocations
      .map((a) => {
        const item = state.inventory.find((i) => i.id === a.itemId);
        return {
          ...a,
          recipient: recipientOf(a),
          status: allocationStatus(a, state.returnRequests),
          unit: item?.unit || 'pcs',
          itemCode: item?.itemCode || '—',
        };
      })
      .sort((a, b) => new Date(b.allocatedAt) - new Date(a.allocatedAt));
  }, [state.allocations, state.inventory, state.returnRequests]);

  const participants = useMemo(
    () => state.users.filter((u) => u.role === 'participant').sort((a, b) => a.name.localeCompare(b.name)),
    [state.users],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const fromTime = from ? startOfDay(from).getTime() : null;
    const toTime = to ? startOfDay(to).getTime() + 86400000 - 1 : null;
    return rows.filter((r) => {
      if (participantId !== 'all' && r.participantId !== participantId) return false;
      if (status !== 'all' && r.status !== status) return false;
      const t = new Date(r.allocatedAt).getTime();
      if (fromTime && t < fromTime) return false;
      if (toTime && t > toTime) return false;
      if (term) {
        const hay = `${r.itemName} ${r.itemCode} ${r.participantName} ${r.allocatedByName} ${r.recipient.team} ${r.recipient.contact} ${r.recipient.idNumber}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [rows, search, participantId, status, from, to]);

  const counts = useMemo(() => {
    const c = { active: 0, overdue: 0, return_requested: 0, returned: 0 };
    rows.forEach((r) => {
      c[r.status] = (c[r.status] || 0) + 1;
    });
    return c;
  }, [rows]);

  const hasFilters = search.trim() || participantId !== 'all' || status !== 'all' || from || to;
  const reset = () => {
    setSearch('');
    setParticipantId('all');
    setStatus('all');
    setFrom('');
    setTo('');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Allocations"
        subtitle="Every item checked out to a team participant or an outside team member, with due dates and return status."
      />

      {/* Quick status chips */}
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {STATUS_FILTERS.map((f) => {
          const active = status === f.value;
          const count = f.value === 'all' ? rows.length : counts[f.value] || 0;
          return (
            <button
              key={f.value}
              type="button"
              onClick={() => setStatus(f.value)}
              className={cn(
                'inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[12.5px] font-semibold transition',
                active ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300',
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

      <Card className="p-3 sm:p-4">
        <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,190px)_minmax(0,170px)_minmax(0,160px)_minmax(0,160px)]">
          <SearchInput value={search} onChange={setSearch} placeholder="Search item, person, team, allocator…" className="sm:col-span-2 xl:col-span-1" />
          <Select aria-label="Filter by participant" value={participantId} onChange={(e) => setParticipantId(e.target.value)}>
            <option value="all">All participants</option>
            {participants.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </Select>
          <Select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUS_FILTERS.map((f) => (
              <option key={f.value} value={f.value}>{f.label}</option>
            ))}
          </Select>
          <div className="relative">
            <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <Input type="date" aria-label="Allocated from date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="pl-9 !text-[13px]" />
          </div>
          <div className="relative">
            <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <Input type="date" aria-label="Allocated until date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="pl-9 !text-[13px]" />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <p>
            Showing <span className="font-semibold text-navy-900">{filtered.length}</span> of {rows.length} allocations
            {from || to ? <> · allocated {from ? `from ${formatDate(from)}` : ''} {to ? `to ${formatDate(to)}` : ''}</> : null}
          </p>
          {hasFilters && (
            <button type="button" onClick={reset} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-semibold text-blue-700 transition hover:bg-blue-50">
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Clear filters
            </button>
          )}
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={ClipboardList}
            title={hasFilters ? 'No allocations match these filters' : 'No allocations yet'}
            description={hasFilters ? 'Try widening the date range or clearing the filters.' : 'Scan a QR label or open an item to allocate equipment to a participant.'}
            action={hasFilters ? <Button variant="secondary" size="md" onClick={reset}>Clear filters</Button> : <Link to="/admin/scan" className="inline-flex min-h-[44px] items-center rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white">Open QR scanner</Link>}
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
                    <th className="px-5 py-3 font-semibold">Component</th>
                    <th className="px-4 py-3 font-semibold">Participant</th>
                    <th className="px-4 py-3 font-semibold">Qty</th>
                    <th className="px-4 py-3 font-semibold">Allocated</th>
                    <th className="px-4 py-3 font-semibold">Return date</th>
                    <th className="hidden px-4 py-3 font-semibold 2xl:table-cell">Allocated by</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((r) => {
                    const meta = STATUS_META[r.status] || STATUS_META.active;
                    const overdue = r.status === 'overdue';
                    return (
                      <tr key={r.id} className="transition-colors hover:bg-slate-50/60">
                        <td className="px-5 py-3">
                          <p className="font-semibold text-navy-900">{r.itemName}</p>
                          <p className="text-xs text-slate-500">{r.itemCode}</p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-[13px] font-medium text-navy-800">{r.participantName}</p>
                            {r.recipient.type === 'external' && <Badge tone="violet">Outside team</Badge>}
                          </div>
                          {r.recipient.type === 'external' && (
                            <p className="mt-0.5 max-w-[220px] truncate text-xs text-slate-500">
                              {[r.recipient.team, r.recipient.contact].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-[13px] font-semibold text-navy-900">
                          {r.quantity} <span className="font-normal text-slate-400">{r.unit}</span>
                        </td>
                        <td className="px-4 py-3 text-[13px] text-slate-600">{formatDate(r.allocatedAt)}</td>
                        <td className="px-4 py-3">
                          {r.returnedAt ? (
                            <>
                              <p className="text-[13px] font-medium text-navy-800">{formatDate(r.returnedAt)}</p>
                              <p className="text-xs text-teal-700">Returned{r.returnCondition ? ` · ${CONDITION_LABELS[r.returnCondition] || r.returnCondition}` : ''}</p>
                            </>
                          ) : (
                            <>
                              <p className={cn('text-[13px] font-medium', overdue ? 'text-rose-700' : 'text-navy-800')}>{formatDate(r.expectedReturnAt)}</p>
                              <p className={cn('text-xs', overdue ? 'font-medium text-rose-600' : 'text-slate-500')}>{dueLabel(r.expectedReturnAt)}</p>
                            </>
                          )}
                        </td>
                        <td className="hidden px-4 py-3 text-[13px] text-slate-600 2xl:table-cell">{r.allocatedByName}</td>
                        <td className="px-4 py-3">
                          <Badge tone={meta.tone} dot>{meta.label}</Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {r.status === 'returned' ? (
                            <span className="text-xs text-slate-400">Completed</span>
                          ) : (
                            <Button variant="secondary" size="sm" onClick={() => setReturning(r)}>
                              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" /> Record return
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile / tablet cards */}
          <div className="grid gap-3 md:grid-cols-2 lg:hidden">
            {filtered.map((r) => {
              const meta = STATUS_META[r.status] || STATUS_META.active;
              const overdue = r.status === 'overdue';
              return (
                <Card key={r.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[14.5px] font-semibold leading-snug text-navy-900">{r.itemName}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        {r.itemCode} · {r.participantName}
                        {r.recipient.type === 'external' && <Badge tone="violet">Outside team</Badge>}
                      </p>
                      {r.recipient.type === 'external' && (
                        <p className="mt-0.5 break-words text-[11.5px] text-slate-500">
                          {[r.recipient.team, r.recipient.contact].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>
                    <Badge tone={meta.tone} dot>{meta.label}</Badge>
                  </div>

                  <dl className="mt-3.5 grid grid-cols-2 gap-x-3 gap-y-2.5 rounded-xl bg-slate-50 p-3 text-[12.5px]">
                    <div>
                      <dt className="text-[11px] text-slate-500">Quantity</dt>
                      <dd className="mt-0.5 font-semibold text-navy-900">{r.quantity} {r.unit}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Allocated on</dt>
                      <dd className="mt-0.5 font-medium text-navy-800">{formatDateShort(r.allocatedAt)}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">{r.returnedAt ? 'Returned on' : 'Return date'}</dt>
                      <dd className={cn('mt-0.5 font-medium', overdue && !r.returnedAt ? 'text-rose-700' : 'text-navy-800')}>
                        {r.returnedAt ? formatDateShort(r.returnedAt) : formatDateShort(r.expectedReturnAt)}
                        {!r.returnedAt && <span className={cn('ml-1.5 text-[11px]', overdue ? 'text-rose-600' : 'text-slate-500')}>· {dueLabel(r.expectedReturnAt)}</span>}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-slate-500">Allocated by</dt>
                      <dd className="mt-0.5 truncate font-medium text-navy-800">{r.allocatedByName}</dd>
                    </div>
                  </dl>

                  {r.status !== 'returned' && (
                    <Button variant="secondary" size="md" className="mt-3 w-full" onClick={() => setReturning(r)}>
                      <Undo2 className="h-4 w-4" aria-hidden="true" /> Record return
                    </Button>
                  )}
                  {r.status === 'returned' && (
                    <p className="mt-3 text-center text-xs text-slate-400">
                      Returned {formatDate(r.returnedAt)}{r.returnCondition ? ` · ${CONDITION_LABELS[r.returnCondition] || r.returnCondition}` : ''}
                    </p>
                  )}
                </Card>
              );
            })}
          </div>
        </>
      )}

      {returning && <ProcessReturnModal allocation={returning} onClose={() => setReturning(null)} />}
    </div>
  );
}
