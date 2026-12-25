import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  ClipboardList,
  Flashlight,
  FlashlightOff,
  Info,
  Keyboard,
  Loader2,
  Minus,
  Plus,
  QrCode,
  ScanLine,
  ShieldCheck,
  SwitchCamera,
  Undo2,
  UserPlus,
  UserRound,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  Input,
  PageHeader,
  ProgressBar,
  Select,
  Textarea,
  Field,
  buttonClasses,
} from '../../components/ui';
import AllocationLookup from '../../components/inventory/AllocationLookup';
import CameraErrorCard from '../../components/inventory/CameraErrorCard';
import { useQrScanner } from '../../hooks/useQrScanner';
import { getState, useStore } from '../../lib/store';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { verifyQrPayload, manualLookup } from '../../lib/qr';
import { allocateItem, isOutsideRecipient, processReturn, recipientOf } from '../../lib/services';
import { activeAllocationsFor, allocationStatus, itemStatus } from '../../lib/metrics';
import {
  CONDITIONS,
  CONDITION_LABELS,
  STATUS_META,
  addDays,
  cn,
  conditionLabel,
  dueLabel,
  formatDate,
  formatDateShort,
  toInputDate,
} from '../../lib/utils';

const RETURN_CONDITIONS = ['new', 'good', 'fair', 'needs_repair'];

function vibrate(pattern) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* haptics unavailable */
  }
}

/* -------------------------------------------------------------- Allocate */

function AllocatePanel({ item, participants, user, onBack, onDone }) {
  const toast = useToast();
  const [recipientType, setRecipientType] = useState('participant');
  const [participantId, setParticipantId] = useState('');
  const [extName, setExtName] = useState('');
  const [extTeam, setExtTeam] = useState('');
  const [extContact, setExtContact] = useState('');
  const [extId, setExtId] = useState('');
  const [qty, setQty] = useState(1);
  const [due, setDue] = useState(() => toInputDate(addDays(new Date(), 7)));
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const max = Math.max(0, item.quantityAvailable);
  const today = toInputDate(new Date());
  const outside = recipientType === 'external';

  const clampQty = (value) => Math.max(1, Math.min(Math.max(1, max), Math.floor(Number(value) || 1)));

  const clearError = () => {
    if (error) setError('');
  };

  const submit = (e) => {
    e.preventDefault();
    setError('');
    if (!outside && !participantId) {
      setError('Select the participant receiving this equipment.');
      return;
    }
    if (outside) {
      if (extName.trim().length < 2) {
        setError('Enter the outside member’s full name.');
        return;
      }
      if (extTeam.trim().length < 2) {
        setError('Enter their team, college or organisation.');
        return;
      }
      if (extContact.trim().length < 5 || !/[0-9@]/.test(extContact.trim())) {
        setError('Enter a valid phone number or email for the outside member.');
        return;
      }
    }
    if (!due) {
      setError('Choose an expected return date.');
      return;
    }
    const dueDate = new Date(`${due}T17:00:00`);
    if (Number.isNaN(dueDate.getTime())) {
      setError('The return date is not valid.');
      return;
    }
    const payload = outside
      ? {
        itemId: item.id,
        recipientType: 'external',
        external: {
          name: extName.trim(),
          team: extTeam.trim(),
          contact: extContact.trim(),
          idNumber: extId.trim(),
        },
        quantity: qty,
        expectedReturnAt: dueDate.toISOString(),
        notes,
      }
      : {
        itemId: item.id,
        recipientType: 'participant',
        participantId,
        quantity: qty,
        expectedReturnAt: dueDate.toISOString(),
        notes,
      };
    const res = allocateItem(payload, user);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    const remaining = item.quantityAvailable - qty;
    const recipient = recipientOf(res.allocation);
    const nameWithTag = recipient.type === 'external' ? `${recipient.name} (outside team)` : recipient.name;
    toast.success(`${qty} × ${item.name} allocated to ${nameWithTag}`);
    onDone({
      type: 'allocate',
      outside: recipient.type === 'external',
      title: 'Allocation confirmed',
      message: `${qty} × ${item.name} is now allocated to ${nameWithTag}.`,
      details: [
        ['Allocated to', nameWithTag],
        ...(recipient.type === 'external' ? [['Team / organisation', recipient.team], ['Contact', recipient.contact]] : []),
        ['Quantity', `${qty} ${item.unit}`],
        ['Expected return', formatDate(res.allocation.expectedReturnAt)],
        ['Stock remaining', `${remaining} ${item.unit}`],
      ],
    });
  };

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={onBack}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-navy-800 transition hover:bg-slate-50"
          aria-label="Back to item details"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div className="min-w-0">
          <h2 className="font-display text-[17px] font-bold leading-snug tracking-tight text-navy-900">Allocate {item.name}</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {item.itemCode} · {max} {item.unit} available
          </p>
        </div>
      </div>

      <form onSubmit={submit} className="mt-4 space-y-4" noValidate>
        <div>
          <p id="alloc-recipient-type-label" className="mb-1.5 text-[13px] font-semibold text-navy-800">
            Who is receiving this? <span className="text-rose-500">*</span>
          </p>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-labelledby="alloc-recipient-type-label">
            {[
              { value: 'participant', label: 'Team participant', desc: 'Registered member', icon: UserRound },
              { value: 'external', label: 'Outside team', desc: 'Guest / other team', icon: Building2 },
            ].map(({ value, label, desc, icon: Icon }) => {
              const active = recipientType === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setRecipientType(value);
                    clearError();
                  }}
                  className={cn(
                    'flex min-h-[56px] items-center gap-2.5 rounded-xl border p-2.5 text-left transition-all',
                    active
                      ? 'border-blue-300 bg-blue-50/70 ring-2 ring-blue-500/15'
                      : 'border-slate-200 bg-white hover:border-slate-300',
                  )}
                >
                  <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', active ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500')}>
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className={cn('block text-[12.5px] font-semibold leading-tight', active ? 'text-blue-800' : 'text-navy-900')}>{label}</span>
                    <span className="mt-0.5 block text-[10.5px] leading-tight text-slate-500">{desc}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {outside ? (
          <div className="space-y-4 rounded-2xl border border-violet-200/80 bg-violet-50/40 p-3.5 sm:p-4">
            <div className="flex items-start gap-2 rounded-xl bg-white/70 px-3 py-2.5 text-[12px] leading-relaxed text-violet-900 ring-1 ring-violet-100">
              <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" aria-hidden="true" />
              <span>
                For members of another team, college or guest visitors. Their details are stored with the allocation so the item can be traced and returned at the desk. They don’t get an app login.
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Full name" htmlFor="alloc-ext-name" required>
                <Input
                  id="alloc-ext-name"
                  value={extName}
                  onChange={(e) => {
                    setExtName(e.target.value);
                    clearError();
                  }}
                  placeholder="e.g. Ishan Verma"
                  maxLength={80}
                  autoComplete="off"
                />
              </Field>
              <Field label="Team / college / organisation" htmlFor="alloc-ext-team" required>
                <Input
                  id="alloc-ext-team"
                  value={extTeam}
                  onChange={(e) => {
                    setExtTeam(e.target.value);
                    clearError();
                  }}
                  placeholder="e.g. NIT Rourkela · Team Vega"
                  maxLength={80}
                  autoComplete="off"
                />
              </Field>
              <Field label="Phone or email" htmlFor="alloc-ext-contact" required hint="Used to follow up if the item is overdue.">
                <Input
                  id="alloc-ext-contact"
                  value={extContact}
                  onChange={(e) => {
                    setExtContact(e.target.value);
                    clearError();
                  }}
                  placeholder="e.g. +91 98765 43210"
                  maxLength={80}
                  autoComplete="off"
                />
              </Field>
              <Field label="ID / roll number (optional)" htmlFor="alloc-ext-id">
                <Input
                  id="alloc-ext-id"
                  value={extId}
                  onChange={(e) => setExtId(e.target.value)}
                  placeholder="College ID, roll no or pass no"
                  maxLength={40}
                  autoComplete="off"
                />
              </Field>
            </div>
          </div>
        ) : (
          <Field label="Participant" htmlFor="alloc-participant" required>
            <Select
              id="alloc-participant"
              value={participantId}
              onChange={(e) => {
                setParticipantId(e.target.value);
                clearError();
              }}
            >
              <option value="">Select a participant…</option>
              {participants.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.rollNo}
                </option>
              ))}
            </Select>
          </Field>
        )}

        <div>
          <p className="mb-1.5 text-[13px] font-semibold text-navy-800">
            Quantity <span className="text-rose-500">*</span>
          </p>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-1.5 shadow-soft">
            <button
              type="button"
              onClick={() => setQty((q) => clampQty(q - 1))}
              disabled={qty <= 1}
              className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-navy-900 transition hover:bg-slate-200 disabled:opacity-40"
              aria-label="Decrease quantity"
            >
              <Minus className="h-4 w-4" />
            </button>
            <div className="flex-1 text-center">
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max={max}
                value={qty}
                onChange={(e) => setQty(clampQty(e.target.value))}
                aria-label="Quantity"
                className="w-full border-0 bg-transparent p-0 text-center font-display text-xl font-extrabold text-navy-900 focus:outline-none focus:ring-0"
              />
              <p className="text-[11px] text-slate-500">of {max} {item.unit} available</p>
            </div>
            <button
              type="button"
              onClick={() => setQty((q) => clampQty(q + 1))}
              disabled={qty >= max}
              className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-navy-900 transition hover:bg-slate-200 disabled:opacity-40"
              aria-label="Increase quantity"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        </div>

        <Field label="Expected return date" htmlFor="alloc-due" required>
          <Input
            id="alloc-due"
            type="date"
            min={today}
            value={due}
            onChange={(e) => {
              setDue(e.target.value);
              setError('');
            }}
          />
          <div className="mt-2 flex flex-wrap gap-2">
            {[3, 7, 14, 30].map((d) => {
              const val = toInputDate(addDays(new Date(), d));
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDue(val)}
                  className={cn(
                    'min-h-[36px] rounded-full border px-3 text-xs font-semibold transition',
                    due === val ? 'border-blue-300 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
                  )}
                >
                  In {d} days
                </button>
              );
            })}
          </div>
        </Field>

        <Field label="Notes (optional)" htmlFor="alloc-notes">
          <Textarea
            id="alloc-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={outside ? 'Purpose — e.g. borrowed for a workshop at another college…' : 'Project, sub-team or purpose…'}
            maxLength={200}
          />
        </Field>

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-3 text-[13px] font-medium leading-relaxed text-rose-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {error}
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 pt-1 min-[420px]:flex-row">
          <Button variant="secondary" size="lg" onClick={onBack} className="min-[420px]:flex-1">
            Back
          </Button>
          <Button type="submit" size="lg" className="flex-1" disabled={max <= 0}>
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            Confirm allocation
          </Button>
        </div>
      </form>
    </Card>
  );
}

/* ---------------------------------------------------------------- Return */

function ReturnPanel({ item, allocations, returnRequests, user, onBack, onDone }) {
  const toast = useToast();
  const [allocId, setAllocId] = useState(allocations.length === 1 ? allocations[0].id : '');
  const [qty, setQty] = useState(allocations.length === 1 ? allocations[0].quantity : 1);
  const [condition, setCondition] = useState('good');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const selected = allocations.find((a) => a.id === allocId) || null;

  const pick = (a) => {
    setAllocId(a.id);
    setQty(a.quantity);
    setError('');
  };

  const submit = (e) => {
    e.preventDefault();
    setError('');
    if (!selected) {
      setError('Select the allocation being returned.');
      return;
    }
    const amount = Math.floor(Number(qty) || 0);
    if (amount < 1 || amount > selected.quantity) {
      setError(`Enter a quantity between 1 and ${selected.quantity}.`);
      return;
    }
    const res = processReturn({ allocationId: selected.id, quantity: amount, condition, note }, user);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success('Return recorded and stock updated');
    onDone({
      type: 'return',
      outside: isOutsideRecipient(selected),
      title: 'Return processed',
      message: res.message,
      details: [
        ['Returned by', selected.participantName],
        ...(isOutsideRecipient(selected) ? [['Recipient type', 'Outside team']] : []),
        ['Quantity returned', `${amount} ${item.unit}`],
        ['Condition on return', conditionLabel(condition)],
        ['Available stock now', `${item.quantityAvailable + amount} ${item.unit}`],
      ],
    });
  };

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={onBack}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-navy-800 transition hover:bg-slate-50"
          aria-label="Back to item details"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <div className="min-w-0">
          <h2 className="font-display text-[17px] font-bold leading-snug tracking-tight text-navy-900">Process a return</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {item.name} · {allocations.length} active allocation{allocations.length === 1 ? '' : 's'}
          </p>
        </div>
      </div>

      <form onSubmit={submit} className="mt-4 space-y-4" noValidate>
        <div>
          <p className="mb-1.5 text-[13px] font-semibold text-navy-800">
            Who is returning it? <span className="text-rose-500">*</span>
          </p>
          <div className="space-y-2" role="radiogroup" aria-label="Select allocation">
            {allocations.map((a) => {
              const st = allocationStatus(a, returnRequests);
              const meta = STATUS_META[st] || STATUS_META.active;
              const active = allocId === a.id;
              return (
                <button
                  key={a.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => pick(a)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-all',
                    active ? 'border-blue-300 bg-blue-50/60 ring-2 ring-blue-500/15' : 'border-slate-200 bg-white hover:border-slate-300',
                  )}
                >
                  <span className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2', active ? 'border-blue-600' : 'border-slate-300')}>
                    {active && <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[13.5px] font-semibold text-navy-900">{a.participantName}</span>
                      {isOutsideRecipient(a) && <Badge tone="violet">Outside team</Badge>}
                    </span>
                    {isOutsideRecipient(a) && (
                      <span className="block truncate text-[11.5px] text-slate-500">
                        {[a.externalTeam, a.externalContact].filter(Boolean).join(' · ')}
                      </span>
                    )}
                    <span className="block text-xs text-slate-500">
                      {a.quantity} {item.unit} · allocated {formatDateShort(a.allocatedAt)} · {dueLabel(a.expectedReturnAt)}
                    </span>
                  </span>
                  <Badge tone={meta.tone}>{meta.label}</Badge>
                </button>
              );
            })}
          </div>
        </div>

        {selected && (
          <>
            {isOutsideRecipient(selected) && (
              <div className="rounded-xl border border-violet-200/80 bg-violet-50/60 px-3.5 py-3 text-[12.5px] leading-relaxed text-violet-900">
                <p className="font-semibold">Outside team member</p>
                <p className="mt-0.5">
                  {[selected.externalTeam, selected.externalContact, selected.externalId].filter(Boolean).join(' · ')}
                </p>
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-1.5 text-[13px] font-semibold text-navy-800">
                  Quantity returned <span className="text-rose-500">*</span>
                </p>
                <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-soft">
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.max(1, Math.floor(Number(q) || 1) - 1))}
                    disabled={Number(qty) <= 1}
                    className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-navy-900 transition hover:bg-slate-200 disabled:opacity-40"
                    aria-label="Decrease returned quantity"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <div className="flex-1 text-center">
                    <input
                      type="number"
                      inputMode="numeric"
                      min="1"
                      max={selected.quantity}
                      value={qty}
                      onChange={(e) => {
                        const v = Math.max(1, Math.min(selected.quantity, Math.floor(Number(e.target.value) || 1)));
                        setQty(v);
                      }}
                      aria-label="Returned quantity"
                      className="w-full border-0 bg-transparent p-0 text-center font-display text-xl font-extrabold text-navy-900 focus:outline-none"
                    />
                    <p className="text-[11px] text-slate-500">of {selected.quantity} held</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQty((q) => Math.min(selected.quantity, Math.floor(Number(q) || 0) + 1))}
                    disabled={Number(qty) >= selected.quantity}
                    className="flex h-11 w-11 items-center justify-center rounded-lg bg-slate-100 text-navy-900 transition hover:bg-slate-200 disabled:opacity-40"
                    aria-label="Increase returned quantity"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <Field label="Condition on return" htmlFor="ret-condition" required>
                <Select id="ret-condition" value={condition} onChange={(e) => setCondition(e.target.value)}>
                  {RETURN_CONDITIONS.map((c) => (
                    <option key={c} value={c}>{CONDITION_LABELS[c]}</option>
                  ))}
                </Select>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                  {condition === 'good' || condition === 'new'
                    ? 'Returns to available stock in working condition.'
                    : 'Item condition is downgraded so the team knows it needs attention.'}
                </p>
              </Field>
            </div>

            <Field label="Return note (optional)" htmlFor="ret-note">
              <Textarea
                id="ret-note"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Anything the team should know about this return…"
                maxLength={200}
              />
            </Field>
          </>
        )}

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-3 text-[13px] font-medium leading-relaxed text-rose-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {error}
          </div>
        )}

        <div className="flex flex-col-reverse gap-2 pt-1 min-[420px]:flex-row">
          <Button variant="secondary" size="lg" onClick={onBack} className="min-[420px]:flex-1">
            Back
          </Button>
          <Button type="submit" size="lg" className="flex-1" disabled={!selected}>
            <Undo2 className="h-4 w-4" aria-hidden="true" />
            Mark as returned
          </Button>
        </div>
      </form>
    </Card>
  );
}

/* --------------------------------------------------------------- Success */

function SuccessPanel({ success, onScanAnother, onBackToItem, backLabel }) {
  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-col items-center text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-teal-600">
          <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
        </span>
        <h2 className="mt-3 font-display text-xl font-extrabold tracking-tight text-navy-900">{success.title}</h2>
        <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-slate-600">{success.message}</p>
      </div>

      {success.details?.length > 0 && (
        <dl className="mt-5 divide-y divide-slate-100 rounded-2xl bg-slate-50 px-4">
          {success.details.map(([label, value]) => (
            <div key={label} className="flex items-center justify-between gap-3 py-2.5">
              <dt className="text-xs text-slate-500">{label}</dt>
              <dd className="text-right text-[13px] font-semibold text-navy-900">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="mt-5 space-y-2">
        <Button size="lg" className="w-full" onClick={onScanAnother}>
          <ScanLine className="h-4 w-4" aria-hidden="true" />
          Scan next item
        </Button>
        {onBackToItem && (
          <Button variant="secondary" size="md" className="w-full" onClick={onBackToItem}>
            <QrCode className="h-4 w-4" aria-hidden="true" />
            {backLabel || 'Back to item'}
          </Button>
        )}
        <Link to="/admin/inventory" className={buttonClasses({ variant: 'ghost', size: 'md', className: 'w-full' })}>
          Go to inventory
        </Link>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------ Main page */

export default function Scanner() {
  const state = useStore();
  const { user } = useAuth();
  const toast = useToast();

  const [tab, setTab] = useState('scan'); // scan | lookup
  const [phase, setPhase] = useState('scan'); // scan | found | allocate | return | success
  const [itemId, setItemId] = useState(null);
  const [scannedUnit, setScannedUnit] = useState(null);
  const [success, setSuccess] = useState(null);
  const [recent, setRecent] = useState([]);
  const [invalid, setInvalid] = useState('');
  const [manual, setManual] = useState('');
  const [manualError, setManualError] = useState('');
  const invalidTimer = useRef(null);
  const lastInvalidRef = useRef({ text: '', at: 0 });

  const activeAllocationCount = useMemo(
    () => state.allocations.filter((a) => !a.returnedAt && a.quantity > 0).length,
    [state.allocations],
  );
  const item = itemId ? state.inventory.find((i) => i.id === itemId) || null : null;
  const activeAllocs = useMemo(
    () => (item ? activeAllocationsFor(state.allocations, { itemId: item.id }) : []),
    [state.allocations, item],
  );
  const participants = useMemo(
    () => state.users.filter((u) => u.role === 'participant' && u.active).sort((a, b) => a.name.localeCompare(b.name)),
    [state.users],
  );

  const flashInvalid = useCallback((message) => {
    setInvalid(message);
    if (invalidTimer.current) clearTimeout(invalidTimer.current);
    invalidTimer.current = setTimeout(() => setInvalid(''), 3500);
    vibrate([25, 40, 25]);
  }, []);

  const handleDetected = (text) => {
    const current = getState();
    const res = verifyQrPayload(text, (id) => current.inventory.find((i) => i.id === id));
    if (!res.ok) {
      const last = lastInvalidRef.current;
      const now = Date.now();
      if (last.text === text && now - last.at < 2500) return;
      lastInvalidRef.current = { text, at: now };
      flashInvalid(res.reason);
      return;
    }
    if (res.item.archived) {
      flashInvalid(`${res.item.name} is archived. Restore it from inventory before allocating.`);
      return;
    }
    vibrate(70);
    setInvalid('');
    setItemId(res.item.id);
    setScannedUnit(res.unit || null);
    setSuccess(null);
    setPhase('found');
  };

  const scanner = useQrScanner({ onDetected: handleDetected });
  const {
    videoRef,
    status,
    error,
    start,
    stop,
    switchCamera,
    torchSupported,
    torchOn,
    toggleTorch,
    facing,
    permission,
  } = scanner;

  const scanningNow = tab === 'scan' && phase === 'scan';

  // Start the camera only while the Scan tab is open in the scan phase;
  // release it during lookups and every other workflow phase.
  useEffect(() => {
    if (scanningNow) start();
    else stop();
  }, [scanningNow, start, stop]);

  // If the admin turned the camera back on from the browser's site controls
  // after a denial, resume scanning automatically without another tap.
  useEffect(() => {
    if (scanningNow && status === 'error' && error?.code === 'denied' && permission === 'granted') {
      start();
    }
  }, [scanningNow, status, error, permission, start]);

  // Browsers without the Permissions API (older Safari) cannot tell us when
  // the camera was re-enabled. When the admin returns to this window after a
  // denial, ask again so the browser can show its permission popup.
  useEffect(() => {
    if (!scanningNow || status !== 'error' || error?.code !== 'denied' || permission !== 'unknown') {
      return undefined;
    }
    const retry = () => {
      if (document.visibilityState === 'visible') start();
    };
    window.addEventListener('focus', retry);
    document.addEventListener('visibilitychange', retry);
    return () => {
      window.removeEventListener('focus', retry);
      document.removeEventListener('visibilitychange', retry);
    };
  }, [scanningNow, status, error, permission, start]);

  useEffect(
    () => () => {
      if (invalidTimer.current) clearTimeout(invalidTimer.current);
    },
    [],
  );

  const resetToScan = () => {
    setItemId(null);
    setScannedUnit(null);
    setSuccess(null);
    setInvalid('');
    setManual('');
    setManualError('');
    setPhase('scan');
  };

  const submitManual = (e) => {
    e.preventDefault();
    const value = manual.trim();
    if (!value) {
      setManualError('Enter the backup key from the sticker (like BK-AB12-CD34), the printed item code, or the item ID.');
      return;
    }
    const current = getState();
    const found = manualLookup(value, current);
    if (!found) {
      setManualError(`No item matches “${value}”. Check the backup key, item code (like RV-1026) or item ID printed on the sticker.`);
      return;
    }
    if (found.item.archived) {
      setManualError(`${found.item.name} is archived. Restore it from inventory before allocating.`);
      return;
    }
    setManualError('');
    setManual('');
    vibrate(50);
    setItemId(found.item.id);
    setScannedUnit(found.unit || null);
    setSuccess(null);
    setPhase('found');
  };

  const finishWorkflow = (payload) => {
    const currentItem = itemId ? getState().inventory.find((i) => i.id === itemId) : null;
    const detail = (label) => payload.details?.find(([key]) => key === label)?.[1] || '';
    const participantName = detail('Allocated to') || detail('Returned by') || detail('Participant');
    setRecent((list) =>
      [
        {
          id: `${Date.now()}-${Math.random()}`,
          type: payload.type,
          outside: Boolean(payload.outside),
          itemName: currentItem?.name || 'Item',
          participantName,
          at: Date.now(),
        },
        ...list,
      ].slice(0, 5),
    );
    setSuccess(payload);
    setPhase('success');
  };

  const openFromLookup = (targetItemId) => {
    setTab('scan');
    setItemId(targetItemId);
    setScannedUnit(null);
    setSuccess(null);
    setInvalid('');
    setManual('');
    setManualError('');
    setPhase('found');
  };

  const st = item ? itemStatus(item) : null;
  const stMeta = st ? STATUS_META[st] : null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="QR Scanner"
        subtitle="Scan a signed QR label to allocate equipment to team members or outside teams, process returns, and check who has what."
        actions={
          <Link to="/admin/inventory" className={buttonClasses({ variant: 'secondary', size: 'md' })}>
            <QrCode className="h-4 w-4" aria-hidden="true" /> Inventory
          </Link>
        }
      />

      {/* Mode switch: scanner workflow vs allocation lookup */}
      <div
        className="inline-flex w-full rounded-2xl border border-slate-200 bg-white p-1 shadow-soft sm:w-auto"
        role="tablist"
        aria-label="Scanner mode"
      >
        {[
          { value: 'scan', label: 'Scan & allocate', icon: ScanLine, count: null },
          { value: 'lookup', label: 'Who has what', icon: ClipboardList, count: activeAllocationCount },
        ].map(({ value, label, icon: Icon, count }) => {
          const active = tab === value;
          return (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(value)}
              className={cn(
                'inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-semibold transition sm:flex-none',
                active
                  ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/25'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-navy-900',
              )}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {label}
              {count !== null && (
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none',
                    active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600',
                  )}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {tab === 'lookup' && (
        <AllocationLookup state={state} onManage={openFromLookup} />
      )}

      <div className={cn('grid gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]', tab !== 'scan' && 'hidden')}>
        {/* ------------------------------------------------ Camera */}
        <div className="space-y-4">
          <Card className="overflow-hidden">
            <div
              className={cn(
                'relative w-full overflow-hidden bg-navy-950',
                phase === 'scan' && status === 'error' && error
                  ? 'min-h-[300px]'
                  : 'aspect-[4/3] sm:aspect-[16/10] lg:aspect-[4/3]',
              )}
            >
              <video
                ref={videoRef}
                playsInline
                muted
                aria-label="Camera preview for QR scanning"
                className={cn(
                  'pointer-events-none h-full w-full object-cover transition-opacity duration-300',
                  phase === 'scan' && status === 'running' ? 'opacity-100' : 'opacity-0',
                  phase === 'scan' && status === 'error' && error && 'absolute inset-0',
                )}
              />

              {/* Live scanning overlay */}
              {phase === 'scan' && status === 'running' && (
                <>
                  <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_35%,rgba(7,18,40,0.5)_100%)]" aria-hidden="true" />
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="relative aspect-square h-[62%] max-h-[300px] min-h-[140px]">
                      <span className="absolute left-0 top-0 h-8 w-8 rounded-tl-2xl border-l-4 border-t-4 border-teal-300" />
                      <span className="absolute right-0 top-0 h-8 w-8 rounded-tr-2xl border-r-4 border-t-4 border-teal-300" />
                      <span className="absolute bottom-0 left-0 h-8 w-8 rounded-bl-2xl border-b-4 border-l-4 border-teal-300" />
                      <span className="absolute bottom-0 right-0 h-8 w-8 rounded-br-2xl border-b-4 border-r-4 border-teal-300" />
                      <span className="absolute inset-x-3 h-0.5 animate-scanline rounded-full bg-teal-300 shadow-[0_0_18px_3px_rgba(45,212,191,0.75)]" />
                    </div>
                  </div>

                  <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-[11px] font-semibold text-white backdrop-blur">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-teal-400" aria-hidden="true" />
                    {facing === 'environment' ? 'Rear camera' : 'Front camera'} · Scanning
                  </div>

                  <div className="absolute right-3 top-2.5 flex gap-2">
                    <button
                      type="button"
                      onClick={switchCamera}
                      className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/65 active:scale-95"
                      aria-label="Switch camera"
                      title="Switch camera"
                    >
                      <SwitchCamera className="h-5 w-5" />
                    </button>
                    {torchSupported && (
                      <button
                        type="button"
                        onClick={toggleTorch}
                        aria-pressed={torchOn}
                        className={cn(
                          'flex h-11 w-11 items-center justify-center rounded-full backdrop-blur transition active:scale-95',
                          torchOn ? 'bg-amber-400 text-navy-900' : 'bg-black/45 text-white hover:bg-black/65',
                        )}
                        aria-label={torchOn ? 'Turn flashlight off' : 'Turn flashlight on'}
                        title={torchOn ? 'Turn flashlight off' : 'Turn flashlight on'}
                      >
                        {torchOn ? <Flashlight className="h-5 w-5" /> : <FlashlightOff className="h-5 w-5" />}
                      </button>
                    )}
                  </div>

                  <div className="pointer-events-none absolute inset-x-4 bottom-3 flex justify-center">
                    <span className="rounded-full bg-black/50 px-3.5 py-1.5 text-[11px] font-medium text-white backdrop-blur">
                      Align the QR label inside the frame
                    </span>
                  </div>
                </>
              )}

              {/* Starting */}
              {phase === 'scan' && status === 'starting' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center text-white">
                  <Loader2 className="h-7 w-7 animate-spin text-teal-300" aria-hidden="true" />
                  <p className="mt-3 text-sm font-semibold">Starting camera…</p>
                  <p className="mt-1 text-xs text-navy-200">Allow camera access if your browser asks.</p>
                </div>
              )}

              {/* Error / permission denied — tapping "Allow camera access" re-opens the browser prompt */}
              {phase === 'scan' && status === 'error' && error && (
                <div className="relative z-10 flex min-h-[300px] items-center justify-center">
                  <CameraErrorCard
                    error={error}
                    permission={permission}
                    onAllow={() => start()}
                    tone="dark"
                    compact
                  />
                </div>
              )}

              {/* Paused during workflows */}
              {phase !== 'scan' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center text-white">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-teal-300">
                    <QrCode className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <p className="mt-3 font-display text-[15px] font-bold">Camera paused</p>
                  <p className="mt-1 max-w-xs text-xs leading-relaxed text-navy-200">
                    Finish the workflow to continue. You can scan the next item as soon as you are done.
                  </p>
                </div>
              )}
            </div>

            {phase === 'scan' && invalid && (
              <div role="alert" className="flex items-start gap-2.5 border-t border-rose-100 bg-rose-50 px-4 py-3 text-[13px] font-medium leading-relaxed text-rose-700">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  <strong className="font-semibold">QR rejected.</strong> {invalid}
                </span>
              </div>
            )}
            {phase === 'scan' && status === 'error' && (
              <div className="flex items-start gap-2.5 border-t border-slate-100 bg-slate-50 px-4 py-3 text-[12.5px] leading-relaxed text-slate-600">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
                <span>
                  No camera? You can still verify an item with its printed backup key, item code or ID using manual entry in the panel below.
                </span>
              </div>
            )}
          </Card>

          {/* Active allocation hint while scanning */}
          {phase === 'scan' && recent.length > 0 && (
            <Card className="p-4">
              <p className="text-[13px] font-semibold text-navy-900">Recent scans this session</p>
              <ul className="mt-2.5 space-y-2">
                {recent.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 rounded-xl bg-slate-50 px-3 py-2.5">
                    <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', r.type === 'allocate' ? 'bg-blue-50 text-blue-600' : 'bg-teal-50 text-teal-600')}>
                      {r.type === 'allocate' ? <UserPlus className="h-4 w-4" aria-hidden="true" /> : <Undo2 className="h-4 w-4" aria-hidden="true" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-navy-900">{r.itemName}</p>
                      <p className="truncate text-[11.5px] text-slate-500">
                        {r.type === 'allocate' ? 'Allocated to' : 'Returned by'} {r.participantName}
                        {r.outside ? ' · outside team' : ''}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] text-slate-400">
                      {new Date(r.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        {/* --------------------------------------------- Workflow column */}
        <div className="min-w-0 space-y-4">
          {phase === 'scan' && (
            <>
              <Card className="p-4 sm:p-5">
                <h2 className="flex items-center gap-2 font-display text-[15px] font-bold text-navy-900">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                    <Keyboard className="h-4 w-4" aria-hidden="true" />
                  </span>
                  Item damaged or camera blocked?
                </h2>
                <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500">
                  Type the backup key printed on the sticker (like BK-AB12-CD34), the item code (like RV-1026), the item ID or the exact item name.
                </p>
                <form onSubmit={submitManual} className="mt-3 flex flex-col gap-2 min-[420px]:flex-row" noValidate>
                  <Input
                    value={manual}
                    onChange={(e) => {
                      setManual(e.target.value);
                      setManualError('');
                    }}
                    placeholder="e.g. BK-AB12-CD34 or RV-1026"
                    aria-label="Backup key, item code, ID or name"
                    autoComplete="off"
                    autoCapitalize="characters"
                    className="flex-1"
                  />
                  <Button type="submit" size="md" className="shrink-0">
                    Find item
                  </Button>
                </form>
                {manualError && (
                  <p role="alert" className="mt-2 flex items-start gap-1.5 text-xs font-medium leading-relaxed text-rose-600">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {manualError}
                  </p>
                )}
              </Card>

              <Card className="p-4 sm:p-5">
                <h2 className="flex items-center gap-2 font-display text-[15px] font-bold text-navy-900">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
                    <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  </span>
                  Secure QR verification
                </h2>
                <ol className="mt-3 space-y-3">
                  {[
                    'Point the camera at the QR label on the bin, box or hardware. The rear camera is used by default.',
                    'RoboVault checks the label’s signed token before revealing anything. Random or edited QR codes are rejected.',
                    'Review the item, then allocate it to a team participant or an outside team member — or process a return for an active holder.',
                  ].map((text, i) => (
                    <li key={text} className="flex gap-3 text-[13px] leading-relaxed text-slate-600">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-navy-900 text-[11px] font-bold text-white">{i + 1}</span>
                      {text}
                    </li>
                  ))}
                </ol>
                <p className="mt-4 rounded-xl bg-slate-50 px-3.5 py-2.5 text-[12px] leading-relaxed text-slate-500">
                  Works on phones and laptops over HTTPS. On phones, allow camera permission the first time you scan.
                </p>
              </Card>
            </>
          )}

          {phase === 'found' && item && (
            <Card className="p-4 sm:p-5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-teal-50 text-teal-600">
                  <CheckCircle2 className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[13px] font-bold text-teal-700">
                    QR verified · {scannedUnit ? `unit ${String(scannedUnit).padStart(3, '0')} identified` : 'item identified'}
                  </p>
                  <p className="text-[11.5px] text-slate-500">
                    {scannedUnit ? 'Unique unit sticker · signed RoboVault token accepted' : 'Signed RoboVault token accepted'}
                  </p>
                </div>
              </div>

              <h2 className="mt-4 font-display text-xl font-extrabold leading-snug tracking-tight text-navy-900">{item.name}</h2>
              <p className="mt-1 text-[13px] text-slate-500">
                {item.itemCode} · {item.category}
              </p>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {scannedUnit && <Badge tone="blue" dot>Unit {String(scannedUnit).padStart(3, '0')}</Badge>}
                {stMeta && <Badge tone={stMeta.tone} dot>{stMeta.label}</Badge>}
                <Badge tone={item.trackingType === 'individual' ? 'violet' : 'slate'}>
                  {item.trackingType === 'individual' ? 'Individual asset' : 'Bulk tracked'}
                </Badge>
                <Badge tone="slate">Condition: {conditionLabel(item.condition)}</Badge>
              </div>

              <div className="mt-4 rounded-2xl bg-slate-50 p-3.5">
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <p className="text-xs text-slate-500">Available to allocate</p>
                    <p className="font-display text-2xl font-extrabold leading-tight text-navy-900">
                      {item.quantityAvailable} <span className="text-sm font-semibold text-slate-400">of {item.quantityTotal} {item.unit}</span>
                    </p>
                  </div>
                  <p className="text-right text-xs leading-relaxed text-slate-500">
                    {activeAllocs.reduce((s, a) => s + a.quantity, 0)} {item.unit} allocated
                    <br />
                    {item.location}
                  </p>
                </div>
                <ProgressBar
                  value={item.quantityTotal ? (item.quantityAvailable / item.quantityTotal) * 100 : 0}
                  tone={st === 'out' ? 'red' : st === 'low' ? 'amber' : 'teal'}
                  className="mt-3 h-2"
                />
              </div>

              {item.description && <p className="mt-3 text-[13px] leading-relaxed text-slate-600">{item.description}</p>}

              <div className="mt-5 space-y-2">
                <Button
                  size="lg"
                  className="w-full"
                  disabled={item.quantityAvailable <= 0}
                  onClick={() => setPhase('allocate')}
                >
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  Allocate this item
                </Button>
                {item.quantityAvailable <= 0 && (
                  <p className="text-center text-xs leading-relaxed text-amber-700">
                    {activeAllocs.length > 0
                      ? 'Everything is allocated right now — process a return below to restock.'
                      : 'No units available. Update stock from the inventory page.'}
                  </p>
                )}
                <Button
                  variant="secondary"
                  size="lg"
                  className="w-full"
                  disabled={activeAllocs.length === 0}
                  onClick={() => setPhase('return')}
                >
                  <Undo2 className="h-4 w-4" aria-hidden="true" />
                  Process a return{activeAllocs.length > 0 ? ` · ${activeAllocs.length} active` : ''}
                </Button>
                <Button variant="ghost" size="md" className="w-full" onClick={resetToScan}>
                  <ScanLine className="h-4 w-4" aria-hidden="true" />
                  Scan another item
                </Button>
              </div>
            </Card>
          )}

          {phase === 'allocate' && item && (
            <AllocatePanel
              item={item}
              participants={participants}
              user={user}
              onBack={() => setPhase('found')}
              onDone={finishWorkflow}
            />
          )}

          {phase === 'return' && item && activeAllocs.length > 0 && (
            <ReturnPanel
              item={item}
              allocations={activeAllocs}
              returnRequests={state.returnRequests}
              user={user}
              onBack={() => setPhase('found')}
              onDone={finishWorkflow}
            />
          )}

          {phase === 'return' && item && activeAllocs.length === 0 && (
            <Card className="p-5 text-center">
              <p className="text-sm font-semibold text-navy-900">Nothing to return</p>
              <p className="mt-1 text-[13px] text-slate-500">This item has no active allocations right now.</p>
              <Button variant="secondary" size="md" className="mt-4" onClick={() => setPhase('found')}>
                Back to item
              </Button>
            </Card>
          )}

          {phase === 'success' && success && (
            <SuccessPanel
              success={success}
              onScanAnother={resetToScan}
              onBackToItem={success.type === 'allocate' ? () => { setSuccess(null); setPhase('found'); } : null}
              backLabel="Back to item"
            />
          )}
        </div>
      </div>
    </div>
  );
}
