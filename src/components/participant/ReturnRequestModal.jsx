import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  Info,
  Minus,
  Package,
  Plus,
  Undo2,
} from 'lucide-react';
import {
  Badge,
  Button,
  Field,
  Modal,
  Select,
  Textarea,
} from '../ui';
import { useStore } from '../../lib/store';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { createReturnRequest } from '../../lib/services';
import { allocationStatus } from '../../lib/metrics';
import {
  STATUS_META,
  cn,
  dueLabel,
  formatDate,
  formatDateShort,
} from '../../lib/utils';

/**
 * Lets a participant request a return for one of their active allocations.
 * Requests go to the admin Returns queue for approval.
 */
export default function ReturnRequestModal({ allocationId = '', onClose }) {
  const state = useStore();
  const { user } = useAuth();
  const toast = useToast();
  const fixed = Boolean(allocationId);

  const eligible = useMemo(() => {
    return state.allocations
      .filter((a) => {
        if (a.participantId !== user?.id) return false;
        if (a.returnedAt || a.quantity <= 0) return false;
        const pending = state.returnRequests.some((r) => r.allocationId === a.id && r.status === 'pending');
        return !pending;
      })
      .sort((a, b) => new Date(a.expectedReturnAt) - new Date(b.expectedReturnAt));
  }, [state.allocations, state.returnRequests, user?.id]);

  const initialId = useMemo(() => {
    if (fixed && eligible.some((a) => a.id === allocationId)) return allocationId;
    return eligible.length === 1 ? eligible[0].id : '';
  }, [fixed, allocationId, eligible]);

  const [selectedId, setSelectedId] = useState(initialId);
  const [qty, setQty] = useState('1');
  const [reason, setReason] = useState('');
  const [conditionNote, setConditionNote] = useState('');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const selected = eligible.find((a) => a.id === selectedId) || null;
  const max = selected?.quantity || 1;
  const item = selected ? state.inventory.find((i) => i.id === selected.itemId) : null;
  const pendingForItem = selected
    ? state.returnRequests.some((r) => r.allocationId === selected.id && r.status === 'pending')
    : false;

  const quantityNumber = Math.floor(Number(qty) || 0);
  const setQuantity = (value) => {
    const raw = Math.floor(Number(value) || 0);
    if (!Number.isFinite(raw)) return;
    setQty(String(Math.max(1, Math.min(max, raw))));
    setErrors((e) => ({ ...e, quantity: undefined }));
  };

  const pickAllocation = (id) => {
    setSelectedId(id);
    setQty('1');
    setErrors({});
  };

  const submit = (e) => {
    e?.preventDefault?.();
    const next = {};
    if (!selected) next.allocation = 'Choose which equipment you want to return.';
    if (selected && (quantityNumber < 1 || quantityNumber > max)) {
      next.quantity = `Enter a quantity between 1 and ${max}.`;
    }
    if (reason.trim().length < 5) next.reason = 'Add a short reason (at least 5 characters) so your admin can review it.';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    const res = createReturnRequest(
      {
        allocationId: selected.id,
        quantity: quantityNumber,
        reason: reason.trim(),
        conditionNote: conditionNote.trim(),
      },
      user,
    );
    setSaving(false);
    if (!res.ok) {
      setErrors({ form: res.error });
      toast.error(res.error);
      return;
    }
    toast.success(`Return request for ${res.request.quantity} × ${res.request.itemName} sent for review`);
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Request a return"
      description="Tell the admin what you are returning and why. Stock is updated after they approve it."
      size="md"
      footer={
        eligible.length === 0 ? (
          <Button variant="secondary" size="md" onClick={onClose} className="w-full sm:w-auto">Close</Button>
        ) : (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={onClose} className="w-full sm:w-auto">Cancel</Button>
            <Button onClick={submit} loading={saving} disabled={!selected} className="w-full sm:w-auto">
              <Undo2 className="h-4 w-4" aria-hidden="true" /> Send return request
            </Button>
          </div>
        )
      }
    >
      {eligible.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-slate-200 px-4 py-8 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
            <Package className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="mt-3 text-sm font-semibold text-navy-900">Nothing eligible to return</p>
          <p className="mt-1 max-w-xs text-[13px] leading-relaxed text-slate-500">
            {fixed
              ? 'This item already has a pending return request, or it has been returned already.'
              : 'You have no active equipment without a pending return request right now.'}
          </p>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          {fixed && selected ? (
            <div className="rounded-2xl border border-teal-200/70 bg-teal-50/50 p-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-700">Returning</p>
                  <p className="mt-0.5 text-[14.5px] font-semibold leading-snug text-navy-900">{selected.itemName}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {selected.quantity} {item?.unit || 'units'} held · due {formatDateShort(selected.expectedReturnAt)}
                  </p>
                </div>
                <Badge tone="teal">{item?.itemCode || 'Allocated'}</Badge>
              </div>
            </div>
          ) : (
            <Field label="Equipment to return" htmlFor="rr-allocation" required error={errors.allocation}>
              <Select id="rr-allocation" value={selectedId} onChange={(e) => pickAllocation(e.target.value)}>
                <option value="">Select an allocated item…</option>
                {eligible.map((a) => {
                  const meta = STATUS_META[allocationStatus(a, state.returnRequests)] || STATUS_META.active;
                  return (
                    <option key={a.id} value={a.id}>
                      {a.itemName} · {a.quantity} held · {meta.label}
                    </option>
                  );
                })}
              </Select>
            </Field>
          )}

          {selected && (
            <>
              <div className="grid gap-2.5 rounded-2xl bg-slate-50 p-3.5 text-[12.5px] sm:grid-cols-3">
                <div>
                  <p className="text-[11px] text-slate-500">Quantity held</p>
                  <p className="mt-0.5 font-semibold text-navy-900">{selected.quantity} {item?.unit || 'units'}</p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500">Allocated on</p>
                  <p className="mt-0.5 font-semibold text-navy-900">{formatDate(selected.allocatedAt)}</p>
                </div>
                <div>
                  <p className="flex items-center gap-1 text-[11px] text-slate-500">
                    <CalendarDays className="h-3 w-3" aria-hidden="true" /> Expected return
                  </p>
                  <p className="mt-0.5 font-semibold text-navy-900">
                    {formatDate(selected.expectedReturnAt)}
                    <span className={cn('ml-1.5 text-[11px] font-medium', new Date(selected.expectedReturnAt) < new Date() ? 'text-rose-600' : 'text-slate-500')}>
                      {dueLabel(selected.expectedReturnAt)}
                    </span>
                  </p>
                </div>
              </div>

              {pendingForItem ? (
                <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3.5 py-3 text-[12.5px] leading-relaxed text-amber-800">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  You already have a pending return request for this item. You will be notified once the admin reviews it.
                </p>
              ) : (
                <>
                  <div>
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <p className="text-[13px] font-semibold text-navy-800">
                        Quantity to return <span className="text-rose-500">*</span>
                      </p>
                      {max > 1 && (
                        <div className="flex items-center gap-1.5">
                          {[1, max].filter((v, i, arr) => arr.indexOf(v) === i).map((v) => (
                            <button
                              key={v}
                              type="button"
                              onClick={() => setQuantity(v)}
                              className={cn(
                                'min-h-[32px] rounded-full border px-2.5 text-[11px] font-semibold transition',
                                quantityNumber === v
                                  ? 'border-blue-300 bg-blue-50 text-blue-700'
                                  : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50',
                              )}
                            >
                              {v === max ? `All ${max}` : '1'}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-1.5 shadow-soft">
                      <button
                        type="button"
                        onClick={() => setQuantity(quantityNumber - 1)}
                        disabled={quantityNumber <= 1}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-navy-900 transition hover:bg-slate-200 disabled:opacity-40"
                        aria-label="Decrease quantity to return"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <div className="min-w-0 flex-1 text-center">
                        <input
                          type="number"
                          inputMode="numeric"
                          min="1"
                          max={max}
                          value={qty}
                          onChange={(e) => setQty(e.target.value)}
                          onBlur={() => setQuantity(qty)}
                          aria-label="Quantity to return"
                          className="w-full border-0 bg-transparent p-0 text-center font-display text-xl font-extrabold text-navy-900 focus:outline-none"
                        />
                        <p className="text-[11px] text-slate-500">of {max} {item?.unit || 'units'} held</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setQuantity(quantityNumber + 1)}
                        disabled={quantityNumber >= max}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-navy-900 transition hover:bg-slate-200 disabled:opacity-40"
                        aria-label="Increase quantity to return"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                    {errors.quantity && (
                      <p className="mt-1.5 flex items-start gap-1 text-xs font-medium text-rose-600">
                        <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {errors.quantity}
                      </p>
                    )}
                    {quantityNumber < max && quantityNumber >= 1 && (
                      <p className="mt-1.5 text-[11.5px] leading-relaxed text-slate-500">
                        Partial return: {max - quantityNumber} {item?.unit || 'unit(s)'} will stay allocated to you.
                      </p>
                    )}
                  </div>

                  <Field label="Reason for return" htmlFor="rr-reason" required error={errors.reason} hint="e.g. no longer needed for the current build, or found a fault during testing.">
                    <Textarea
                      id="rr-reason"
                      rows={3}
                      value={reason}
                      onChange={(e) => {
                        setReason(e.target.value);
                        setErrors((err) => ({ ...err, reason: undefined }));
                      }}
                      placeholder="Tell the admin why you are returning this item…"
                      maxLength={300}
                    />
                  </Field>

                  <Field label="Condition note (optional)" htmlFor="rr-condition" hint="Anything the admin should check when you hand it back.">
                    <Textarea
                      id="rr-condition"
                      rows={2}
                      value={conditionNote}
                      onChange={(e) => setConditionNote(e.target.value)}
                      placeholder="e.g. Works fine, one mounting screw missing."
                      maxLength={200}
                    />
                  </Field>

                  <p className="flex items-start gap-2 rounded-xl bg-blue-50/70 px-3.5 py-3 text-[12.5px] leading-relaxed text-blue-900">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
                    Your admin will review this request. You keep the item until they approve it and record the physical return.
                  </p>
                </>
              )}
            </>
          )}

          {errors.form && (
            <div role="alert" className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-3 text-[13px] font-medium leading-relaxed text-rose-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {errors.form}
            </div>
          )}

          <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
        </form>
      )}
    </Modal>
  );
}
