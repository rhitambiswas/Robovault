import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Inbox,
  Undo2,
  XCircle,
} from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Modal,
  PageHeader,
  Select,
  Tabs,
  Textarea,
} from '../../components/ui';
import { useStore } from '../../lib/store';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { reviewReturnRequest } from '../../lib/services';
import { canAccess } from '../../lib/permissions';
import {
  CONDITIONS,
  CONDITION_LABELS,
  STATUS_META,
  conditionLabel,
  dueLabel,
  formatDate,
  formatDateShort,
  relativeTime,
  cn,
} from '../../lib/utils';

function ReviewModal({ request, decision, onClose }) {
  const { user } = useAuth();
  const toast = useToast();
  const approve = decision === 'approve';
  const [condition, setCondition] = useState('good');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = (e) => {
    e?.preventDefault?.();
    setError('');
    if (!approve && note.trim().length < 3) {
      setError('Add a short note so the participant understands why the request was rejected.');
      return;
    }
    if (approve && condition === 'needs_repair' && note.trim().length === 0) {
      // optional, no blocking
    }
    setBusy(true);
    const res = reviewReturnRequest(request.id, approve ? 'approve' : 'reject', user, {
      condition,
      reviewNote: note,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success(res.message || (approve ? 'Return approved and stock updated' : 'Return request rejected'));
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={approve ? 'Approve return request' : 'Reject return request'}
      description={`${request.participantName} · ${request.quantity} × ${request.itemName}`}
      size="md"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} className="w-full sm:w-auto">Cancel</Button>
          <Button variant={approve ? 'teal' : 'danger'} onClick={submit} loading={busy} className="w-full sm:w-auto">
            {approve ? 'Approve & restock' : 'Reject request'}
          </Button>
        </div>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="rounded-2xl bg-slate-50 p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Participant’s reason</p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-slate-700">{request.reason}</p>
          {request.conditionNote && (
            <p className="mt-2 text-xs text-slate-500">Condition note: {request.conditionNote}</p>
          )}
        </div>

        {approve ? (
          <>
            <Field label="Condition of returned units" htmlFor="review-condition" hint="Stock levels increase by the returned quantity as soon as you approve.">
              <Select id="review-condition" value={condition} onChange={(e) => setCondition(e.target.value)}>
                {CONDITIONS.map((c) => (
                  <option key={c} value={c}>{CONDITION_LABELS[c]}</option>
                ))}
              </Select>
            </Field>
            <Field label="Review note (optional)" htmlFor="review-note">
              <Textarea id="review-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Checked and restocked in Rack B." maxLength={200} />
            </Field>
          </>
        ) : (
          <Field label="Reason for rejection" htmlFor="review-note" required error={error}>
            <Textarea id="review-note" rows={3} value={note} onChange={(e) => { setNote(e.target.value); setError(''); }} placeholder="Explain why this return cannot be accepted right now…" maxLength={240} />
          </Field>
        )}

        {approve && error && (
          <div role="alert" className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-3 text-[13px] font-medium text-rose-700">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {error}
          </div>
        )}
        {approve && condition !== 'good' && condition !== 'new' && (
          <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-800">
            The item’s condition will be downgraded to “{conditionLabel(condition)}” so the team knows it needs attention.
          </p>
        )}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}

function RequestCard({ request, allocation, tab, onReview }) {
  const { user } = useAuth();
  const canEntry = canAccess(user, 'returns', 'entry');
  const pending = request.status === 'pending';
  const meta = STATUS_META[request.status] || STATUS_META.pending;
  return (
    <Card className="flex h-full flex-col p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={request.participantName} size="sm" />
          <div className="min-w-0">
            <p className="truncate text-[14px] font-semibold text-navy-900">{request.participantName}</p>
            <p className="text-xs text-slate-500">Requested {relativeTime(request.createdAt)}</p>
          </div>
        </div>
        <Badge tone={meta.tone} dot>{meta.label}</Badge>
      </div>

      <div className="mt-3.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="min-w-0 truncate text-[13.5px] font-semibold text-navy-900">{request.itemName}</p>
          <Badge tone="blue">Qty {request.quantity}</Badge>
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-slate-500">
          {allocation && (
            <>
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" /> Allocated {formatDateShort(allocation.allocatedAt)}
              </span>
              <span className={cn('inline-flex items-center gap-1', !allocation.returnedAt && new Date(allocation.expectedReturnAt) < new Date() ? 'font-medium text-rose-600' : '')}>
                Due {formatDateShort(allocation.expectedReturnAt)} · {dueLabel(allocation.expectedReturnAt)}
              </span>
            </>
          )}
        </div>
      </div>

      <div className="mt-3 space-y-2 text-[13px] leading-relaxed">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Reason</p>
          <p className="mt-0.5 text-slate-700">{request.reason}</p>
        </div>
        {request.conditionNote && (
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Condition note</p>
            <p className="mt-0.5 text-slate-700">{request.conditionNote}</p>
          </div>
        )}
      </div>

      {pending ? (
        canEntry ? (
          <div className="mt-auto grid grid-cols-2 gap-2 pt-4">
            <Button variant="secondary" size="md" onClick={() => onReview(request, 'reject')}>
              <XCircle className="h-4 w-4" aria-hidden="true" /> Reject
            </Button>
            <Button variant="teal" size="md" onClick={() => onReview(request, 'approve')}>
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> Approve
            </Button>
          </div>
        ) : null
      ) : (
        <div className="mt-auto pt-4">
          <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-[12px] leading-relaxed text-slate-600">
            <span className="font-semibold text-navy-800">{request.reviewedBy || 'Admin'}</span> reviewed this on {formatDate(request.reviewedAt)}
            {request.reviewNote ? ` — “${request.reviewNote}”` : ''}
          </div>
        </div>
      )}
    </Card>
  );
}

export default function Returns() {
  const state = useStore();
  const [tab, setTab] = useState('pending');
  const [review, setReview] = useState(null); // { request, decision }

  const rows = useMemo(
    () =>
      [...state.returnRequests].sort((a, b) => {
        const aPending = a.status === 'pending' ? 0 : 1;
        const bPending = b.status === 'pending' ? 0 : 1;
        if (aPending !== bPending) return aPending - bPending;
        return new Date(b.createdAt) - new Date(a.createdAt);
      }),
    [state.returnRequests],
  );

  const pending = rows.filter((r) => r.status === 'pending');
  const history = rows.filter((r) => r.status !== 'pending');
  const list = tab === 'pending' ? pending : tab === 'history' ? history : rows;

  const counts = {
    pending: pending.length,
    history: history.length,
    all: rows.length,
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Returns"
        subtitle="Review return requests from participants, inspect condition and restock approved items."
      />

      <Tabs
        value={tab}
        onChange={setTab}
        className="w-full sm:w-fit"
        tabs={[
          { value: 'pending', label: 'Pending review', count: counts.pending },
          { value: 'history', label: 'Reviewed', count: counts.history },
          { value: 'all', label: 'All requests', count: counts.all },
        ]}
      />

      {list.length === 0 ? (
        <Card>
          <EmptyState
            icon={tab === 'pending' ? ClipboardCheck : Inbox}
            title={tab === 'pending' ? 'No pending return requests' : 'No reviewed requests yet'}
            description={
              tab === 'pending'
                ? 'When participants request to return equipment, they will appear here for approval.'
                : 'Approved and rejected requests will be listed here with their review notes.'
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((r) => (
            <RequestCard
              key={r.id}
              request={r}
              allocation={state.allocations.find((a) => a.id === r.allocationId)}
              tab={tab}
              onReview={(request, decision) => setReview({ request, decision })}
            />
          ))}
        </div>
      )}

      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
            <Undo2 className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-[13.5px] font-semibold text-navy-900">Returning an item in person?</p>
            <p className="mt-0.5 text-[12.5px] leading-relaxed text-slate-500">
              Admins can also record a return directly from the Allocations page or by scanning the item&apos;s QR label. Approved requests update stock automatically.
            </p>
          </div>
        </div>
      </Card>

      {review && (
        <ReviewModal request={review.request} decision={review.decision} onClose={() => setReview(null)} />
      )}
    </div>
  );
}
