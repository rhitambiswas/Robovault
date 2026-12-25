import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  KeyRound,
  Mail,
  MapPin,
  PackageCheck,
  Phone,
  RotateCcw,
  Search,
  ShieldCheck,
  Trophy,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Drawer,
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
import {
  approveParticipant,
  createParticipant,
  rejectParticipant,
  setParticipantActive,
  setParticipantPermissions,
  updateParticipant,
} from '../../lib/services';
import { ADMIN_MODULES, ACCESS_LEVELS, canAccess, levelMeta, modulesWithAccess, normalizePermissions } from '../../lib/permissions';
import CaptchaField, { makeCaptchaCode } from '../../components/security/CaptchaField';
import { carryListStats, visibleAllocations } from '../../lib/metrics';
import {
  STATUS_META,
  cn,
  dueLabel,
  formatDate,
  formatDateShort,
  relativeTime,
} from '../../lib/utils';
import { EVENT_NAMES, eventMeta, eventTone } from '../../lib/events';

function accountBadge(p) {
  if (p.approvalStatus === 'pending_verification') return { tone: 'blue', label: 'Awaiting email verification', short: 'Unverified' };
  if (p.approvalStatus === 'pending') return { tone: 'amber', label: 'Pending approval', short: 'Pending' };
  if (p.approvalStatus === 'rejected') return { tone: 'red', label: 'Declined', short: 'Declined' };
  if (p.active) return { tone: 'teal', label: 'Active account', short: 'Active' };
  return { tone: 'slate', label: 'Deactivated', short: 'Inactive' };
}

function RejectParticipantModal({ participant, onClose }) {
  const { user } = useAuth();
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = (e) => {
    e?.preventDefault?.();
    setSaving(true);
    const res = rejectParticipant(participant.id, reason, user);
    setSaving(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`${participant.name}'s request was declined`);
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Decline ${participant.name}?`}
      description="They will not be able to sign in unless you approve or reactivate them later."
      size="sm"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} className="w-full sm:w-auto">Cancel</Button>
          <Button variant="danger" onClick={submit} loading={saving} className="w-full sm:w-auto">
            Decline request
          </Button>
        </div>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        <Field label="Reason (optional)" htmlFor="reject-reason" hint="Shown to the participant if they try to sign in.">
          <Textarea
            id="reject-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Not registered on the robotics team roster for this season."
            rows={3}
            maxLength={200}
          />
        </Field>
      </form>
    </Modal>
  );
}

/* ---------------------------------------------------------- participant form */

function ParticipantFormModal({ participant, onClose }) {
  const { user } = useAuth();
  const toast = useToast();
  const isEdit = Boolean(participant);
  const initialCustomEvent =
    participant?.event && !EVENT_NAMES.includes(participant.event) ? participant.event : '';
  const [form, setForm] = useState({
    name: participant?.name || '',
    email: participant?.email || '',
    phone: participant?.phone || '',
    rollNo: participant?.rollNo || '',
    team: participant?.team || '',
    title: participant?.title || '',
    event: participant?.event || '',
  });
  const [customEvent, setCustomEvent] = useState(initialCustomEvent);
  const [eventCustom, setEventCustom] = useState(Boolean(initialCustomEvent));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const submit = (e) => {
    e?.preventDefault?.();
    const next = {};
    if (form.name.trim().length < 2) next.name = 'Enter the participant’s full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) next.email = 'Enter a valid email address.';
    const phoneDigits = form.phone.replace(/\D/g, '');
    const phoneChanged = form.phone.trim() !== String(participant?.phone || '').trim();
    if (phoneChanged && phoneDigits.length !== 10) next.phone = 'Enter a 10-digit mobile number.';
    const resolvedEvent = eventCustom ? customEvent.trim() : form.event.trim();
    if (!resolvedEvent) next.event = eventCustom ? 'Enter the custom event name.' : 'Choose the event this participant will play.';
    else if (resolvedEvent.length > 60) next.event = 'Keep the event name under 60 characters.';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    const payload = { ...form, phone: phoneDigits, event: resolvedEvent };
    if (!isEdit) delete payload.rollNo;
    const res = isEdit ? updateParticipant(participant.id, payload, user) : createParticipant(payload, user);
    setSaving(false);
    if (!res.ok) {
      toast.error(res.error);
      const lower = res.error.toLowerCase();
      setErrors(lower.includes('email') ? { email: res.error } : lower.includes('event') ? { event: res.error } : {});
      return;
    }
    toast.success(
      isEdit
        ? `${form.name.trim()} updated`
        : `${form.name.trim()} added · member ID ${res.user?.rollNo || 'allotted'}`,
    );
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={isEdit ? 'Edit participant' : 'Add participant'}
      description={
        isEdit
          ? 'Changes apply to their profile and existing records.'
          : 'Creates a pre-approved participant profile in Firestore.'
      }
      size="md"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} className="w-full sm:w-auto">Cancel</Button>
          <Button onClick={submit} loading={saving} className="w-full sm:w-auto">
            {isEdit ? 'Save changes' : 'Create participant'}
          </Button>
        </div>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Full name" htmlFor="pf-name" required error={errors.name}>
          <Input id="pf-name" value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Ishita Verma" maxLength={60} autoComplete="off" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Email address" htmlFor="pf-email" required error={errors.email}>
            <Input id="pf-email" type="email" inputMode="email" value={form.email} onChange={(e) => set('email', e.target.value)} placeholder="name@robovault.demo" autoComplete="off" />
          </Field>
          <Field label="Mobile number" htmlFor="pf-phone" error={errors.phone} hint="10 digits.">
            <Input
              id="pf-phone"
              type="tel"
              inputMode="numeric"
              value={form.phone}
              onChange={(e) => set('phone', e.target.value.replace(/\D/g, '').slice(0, 10))}
              placeholder="10-digit mobile number"
              maxLength={10}
              autoComplete="off"
            />
          </Field>
          {isEdit ? (
            <Field label="Roll / member ID" htmlFor="pf-roll" hint="Allotted by the system.">
              <Input id="pf-roll" value={form.rollNo || 'Will be allotted'} disabled readOnly />
            </Field>
          ) : (
            <Field label="Roll / member ID" htmlFor="pf-roll" hint="Allotted by the system when you save.">
              <Input id="pf-roll" value="Auto" disabled readOnly />
            </Field>
          )}
          <Field label="Sub-team" htmlFor="pf-team" hint="Assigned by the admin.">
            <Input id="pf-team" value={form.team} onChange={(e) => set('team', e.target.value)} placeholder="e.g. Electronics" maxLength={40} autoComplete="off" />
          </Field>
          <Field
            label="Event"
            htmlFor="pf-event"
            required
            error={errors.event}
            hint="Shown on the participant's dashboard and profile."
          >
            <Select
              id="pf-event"
              value={eventCustom ? '__custom__' : form.event}
              onChange={(e) => {
                const value = e.target.value;
                if (value === '__custom__') {
                  setEventCustom(true);
                  set('event', '');
                } else {
                  setEventCustom(false);
                  setCustomEvent('');
                  set('event', value);
                }
              }}
            >
              <option value="" disabled>Select an event…</option>
              {EVENT_NAMES.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
              <option value="__custom__">Other (custom event)…</option>
            </Select>
          </Field>
          {eventCustom && (
            <Field label="Custom event name" htmlFor="pf-event-custom" required error={errors.event}>
              <Input
                id="pf-event-custom"
                value={customEvent}
                onChange={(e) => {
                  setCustomEvent(e.target.value);
                  setErrors((err) => ({ ...err, event: undefined }));
                }}
                placeholder="e.g. TechFest RoboMaze"
                maxLength={60}
                autoComplete="off"
              />
            </Field>
          )}
          <Field label="Role in team" htmlFor="pf-title" className="sm:col-span-2">
            <Input id="pf-title" value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Firmware Developer" maxLength={40} autoComplete="off" />
          </Field>
        </div>
        {!isEdit && (
          <p className="rounded-xl bg-blue-50/70 px-3.5 py-3 text-xs leading-relaxed text-blue-900">
            For self-service sign-in, participants should register using the <strong className="font-semibold">Create account</strong> tab on the login screen. Their request will appear here for one-click approval.
          </p>
        )}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}

/* -------------------------------------------------------- admin access modal */

function StaffAccessModal({ participant, onClose }) {
  const { user } = useAuth();
  const toast = useToast();
  const initial = normalizePermissions(participant?.permissions);
  const [levels, setLevels] = useState(() => {
    const map = {};
    ADMIN_MODULES.forEach((mod) => {
      map[mod.key] = initial[mod.key] || '';
    });
    return map;
  });
  const [captchaCode, setCaptchaCode] = useState(() => makeCaptchaCode());
  const [captchaInput, setCaptchaInput] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const changed = ADMIN_MODULES.some((mod) => (levels[mod.key] || '') !== (initial[mod.key] || ''));
  const assignedCount = ADMIN_MODULES.filter((mod) => levels[mod.key]).length;

  const refreshCaptcha = () => {
    setCaptchaCode(makeCaptchaCode());
    setCaptchaInput('');
  };

  const clearAll = () => {
    const map = {};
    ADMIN_MODULES.forEach((mod) => {
      map[mod.key] = '';
    });
    setLevels(map);
    setError('');
    refreshCaptcha();
  };

  const submit = (e) => {
    e?.preventDefault?.();
    setError('');
    if (!changed) {
      setError('Change at least one section before you save.');
      return;
    }
    if (!captchaInput.trim() || captchaInput.trim().toUpperCase() !== captchaCode) {
      setError('The CAPTCHA code is wrong. Type the new code and try again.');
      setCaptchaCode(makeCaptchaCode());
      setCaptchaInput('');
      return;
    }
    const next = {};
    ADMIN_MODULES.forEach((mod) => {
      if (levels[mod.key]) next[mod.key] = levels[mod.key];
    });
    setSaving(true);
    const res = setParticipantPermissions(participant.id, next, user);
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success(
      Object.keys(next).length
        ? `Admin access updated for ${participant.name}`
        : `Admin access removed from ${participant.name}`,
    );
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Admin access · ${participant.name}`}
      description="Choose which admin sections this participant can see. Only the sections with access appear in their workspace."
      size="lg"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <Button variant="secondary" onClick={onClose} className="w-full sm:w-auto">Cancel</Button>
          <div className="flex flex-col gap-2 sm:flex-row">
            {assignedCount > 0 && (
              <Button variant="dangerSoft" onClick={clearAll} className="w-full sm:w-auto">
                Remove all access
              </Button>
            )}
            <Button onClick={submit} loading={saving} disabled={!changed} className="w-full sm:w-auto">
              Save access
            </Button>
          </div>
        </div>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="space-y-2.5">
          {ADMIN_MODULES.map((mod) => {
            const value = levels[mod.key] || '';
            return (
              <div
                key={mod.key}
                className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="text-[13.5px] font-semibold text-navy-900">{mod.label}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{mod.description}</p>
                </div>
                <div className="w-full shrink-0 sm:w-[170px]">
                  <Select
                    aria-label={`${mod.label} access level`}
                    value={value}
                    onChange={(e) => {
                      const value2 = e.target.value;
                      setLevels((prev) => ({ ...prev, [mod.key]: value2 }));
                      setError('');
                    }}
                  >
                    <option value="">No access</option>
                    {ACCESS_LEVELS.map((lvl) => (
                      <option key={lvl.key} value={lvl.key}>{lvl.label}</option>
                    ))}
                  </Select>
                </div>
              </div>
            );
          })}
        </div>

        <div className="rounded-xl bg-slate-50 px-3.5 py-3 text-xs leading-relaxed text-slate-600">
          <p><strong className="font-semibold text-navy-900">View only</strong> can open and read the section.</p>
          <p><strong className="font-semibold text-navy-900">Entry only</strong> can add new records and do daily actions.</p>
          <p><strong className="font-semibold text-navy-900">Total control</strong> can add, edit and delete.</p>
        </div>

        <CaptchaField
          code={captchaCode}
          input={captchaInput}
          onInputChange={(v) => {
            setCaptchaInput(v);
            setError('');
          }}
          onRefresh={() => {
            refreshCaptcha();
            setError('');
          }}
          error={error}
          id="staff-access-captcha"
        />
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------ detail drawer */

function ParticipantDrawer({
  participant,
  summary,
  onClose,
  onEdit,
  onToggleActive,
  onApprove,
  onReject,
  onManageAccess,
  toggling,
}) {
  const state = useStore();
  const { user } = useAuth();
  const canEntry = canAccess(user, 'participants', 'entry');
  const canFull = canAccess(user, 'participants', 'full');
  const isMainAdmin = user?.role === 'admin';
  const status = accountBadge(participant);
  const isUnverified = participant.approvalStatus === 'pending_verification';
  const isPending = participant.approvalStatus === 'pending';
  const isRejected = participant.approvalStatus === 'rejected';
  const activeAllocs = useMemo(() => {
    return visibleAllocations(state.allocations, state.returnRequests)
      .filter((a) => a.participantId === participant.id && !a.returnedAt && a.quantity > 0)
      .sort((a, b) => new Date(a.expectedReturnAt) - new Date(b.expectedReturnAt));
  }, [state.allocations, state.returnRequests, participant.id]);

  const history = useMemo(
    () =>
      state.allocations
        .filter((a) => a.participantId === participant.id && a.returnedAt)
        .sort((a, b) => new Date(b.returnedAt) - new Date(a.returnedAt))
        .slice(0, 6),
    [state.allocations, participant.id],
  );

  const requests = useMemo(
    () =>
      state.returnRequests
        .filter((r) => r.participantId === participant.id)
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
        .slice(0, 4),
    [state.returnRequests, participant.id],
  );

  const accessModules = useMemo(() => modulesWithAccess(participant), [participant]);

  const eventCarryLists = useMemo(() => {
    const needle = String(participant.event || '').trim().toLowerCase();
    if (!needle) return [];
    return (state.carryLists || []).filter(
      (l) => String(l.event || '').trim().toLowerCase() === needle,
    );
  }, [state.carryLists, participant.event]);

  return (
    <Drawer
      open
      onClose={onClose}
      title="Participant details"
      width="sm:max-w-lg"
      footer={
        isPending || isUnverified ? (
          canEntry ? (
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
              <Button variant="dangerSoft" onClick={() => onReject(participant)} className="w-full sm:w-auto">
                <X className="h-4 w-4" aria-hidden="true" /> Decline request
              </Button>
              <Button variant="teal" onClick={() => onApprove(participant)} className="w-full sm:w-auto">
                <Check className="h-4 w-4" aria-hidden="true" /> {isUnverified ? 'Approve anyway' : 'Approve & activate'}
              </Button>
            </div>
          ) : null
        ) : (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
            {canFull && (
              <Button
                variant={participant.active && !isRejected ? 'dangerSoft' : 'outline'}
                onClick={() => onToggleActive(participant)}
                loading={toggling}
                className="w-full sm:w-auto"
              >
                {participant.active && !isRejected ? (
                  <UserX className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                )}
                {participant.active && !isRejected
                  ? 'Deactivate account'
                  : isRejected
                    ? 'Approve & activate'
                    : 'Reactivate account'}
              </Button>
            )}
            {canFull && (
              <Button onClick={() => onEdit(participant)} className="w-full sm:w-auto">Edit details</Button>
            )}
          </div>
        )
      }
    >
      <div className="space-y-5">
        <div className="flex items-center gap-3.5">
          <Avatar name={participant.name} size="xl" />
          <div className="min-w-0">
            <h3 className="font-display text-lg font-bold leading-tight text-navy-900">{participant.name}</h3>
            <p className="mt-0.5 text-[13px] text-slate-500">{participant.title || 'Team Member'} · {participant.team || 'General'}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Badge tone={status.tone} dot>{status.label}</Badge>
              {participant.rollNo && <Badge tone="slate">{participant.rollNo}</Badge>}
              {participant.event && (
                <Badge tone={eventTone(participant.event)} dot>{participant.event}</Badge>
              )}
            </div>
          </div>
        </div>

        {isUnverified && (
          <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-3 text-[12.5px] leading-relaxed text-blue-900">
            <Mail className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
            This participant has not verified their email address yet. Once they click the link in their inbox, their account will move to the pending approval queue.
          </div>
        )}

        {isPending && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-[12.5px] leading-relaxed text-amber-900">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
            Email verified! This participant is waiting for administrator approval. Approve their account to let them sign in.
          </div>
        )}

        {isRejected && (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-[12.5px] leading-relaxed text-rose-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
            <span>
              This registration request was declined.
              {participant.rejectionReason ? ` Reason: ${participant.rejectionReason}` : ''}
            </span>
          </div>
        )}

        {!isUnverified && !isPending && !isRejected && !participant.active && (
          <div className="flex items-start gap-2.5 rounded-xl bg-amber-50 px-3.5 py-3 text-[12.5px] leading-relaxed text-amber-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            This account is deactivated and cannot sign in. Their allocation history is kept for audit purposes.
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {[
            ['Items held', summary.activeAllocs.length],
            ['Units held', summary.unitsHeld],
            ['Pending returns', summary.pendingReqs],
            ['All time', summary.historyCount],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 text-center">
              <p className="font-display text-xl font-extrabold text-navy-900">{value}</p>
              <p className="mt-0.5 text-[11px] leading-tight text-slate-500">{label}</p>
            </div>
          ))}
        </div>

        <dl className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200/80 p-4 text-[13px] sm:grid-cols-2">
          <div className="flex min-w-0 items-start gap-2.5">
            <Mail className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <div className="min-w-0">
              <dt className="text-[11px] text-slate-500">Email</dt>
              <dd className="break-all font-medium text-navy-900">{participant.email}</dd>
            </div>
          </div>
          <div className="flex min-w-0 items-start gap-2.5">
            <Phone className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <div className="min-w-0">
              <dt className="text-[11px] text-slate-500">Phone</dt>
              <dd className="font-medium text-navy-900">{participant.phone || 'Not provided'}</dd>
            </div>
          </div>
          <div className="flex min-w-0 items-start gap-2.5 sm:col-span-2">
            <Trophy className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <div className="min-w-0">
              <dt className="text-[11px] text-slate-500">Event</dt>
              <dd className="font-medium text-navy-900">
                {participant.event || 'Not assigned'}
                {eventMeta(participant.event)?.tagline && (
                  <span className="mt-0.5 block text-[12px] font-normal leading-relaxed text-slate-500">
                    {eventMeta(participant.event).tagline}
                  </span>
                )}
              </dd>
            </div>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-[11px] text-slate-500">Member since</dt>
            <dd className="mt-0.5 font-medium text-navy-900">{formatDate(participant.createdAt)}</dd>
          </div>
        </dl>

        <div>
          <div className="flex items-center justify-between gap-2">
            <h4 className="flex items-center gap-1.5 text-sm font-semibold text-navy-900">
              <ShieldCheck className="h-4 w-4 text-blue-600" aria-hidden="true" />
              Admin access
            </h4>
            {isMainAdmin && (
              <Button variant="secondary" size="sm" onClick={() => onManageAccess(participant)}>
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" /> Manage access
              </Button>
            )}
          </div>
          {accessModules.length === 0 ? (
            <p className="mt-2 rounded-xl border border-dashed border-slate-200 px-4 py-4 text-center text-[13px] text-slate-500">
              No admin access given. This participant sees only their normal workspace.
            </p>
          ) : (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {accessModules.map((mod) => (
                <Badge key={mod.key} tone={mod.level === 'full' ? 'teal' : mod.level === 'entry' ? 'blue' : 'slate'}>
                  {mod.label} · {levelMeta(mod.level)?.label || mod.level}
                </Badge>
              ))}
            </div>
          )}
        </div>

        {eventCarryLists.length > 0 && (
          <div className="space-y-2">
            <h4 className="flex items-center gap-1.5 text-sm font-semibold text-navy-900">
              <PackageCheck className="h-4 w-4 text-teal-600" aria-hidden="true" />
              Event venue &amp; carry list
            </h4>
            {eventCarryLists.map((list) => {
              const st = carryListStats(list);
              return (
                <div key={list.id} className="rounded-xl border border-blue-100 bg-blue-50/40 p-3.5 text-[12.5px]">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-navy-900">{list.title}</p>
                      <p className="mt-1 flex items-center gap-1.5 text-navy-800">
                        <Building2 className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
                        {list.collegeName}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 text-slate-600">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-teal-600" aria-hidden="true" />
                        {list.collegeLocation}
                      </p>
                    </div>
                    <Badge tone={st.isComplete ? 'teal' : 'amber'}>
                      {st.packedTypes}/{st.totalTypes} packed
                    </Badge>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div>
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-navy-900">Assigned components</h4>
            <span className="text-xs text-slate-500">{activeAllocs.length} active</span>
          </div>
          {activeAllocs.length === 0 ? (
            <p className="mt-2 rounded-xl border border-dashed border-slate-200 px-4 py-4 text-center text-[13px] text-slate-500">
              No equipment is currently assigned to this participant.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {activeAllocs.map((a) => {
                const meta = STATUS_META[a.status] || STATUS_META.active;
                return (
                  <li key={a.id} className="rounded-xl border border-slate-200/80 bg-white p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-semibold text-navy-900">{a.itemName}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {a.quantity} allocated {formatDateShort(a.allocatedAt)} · {dueLabel(a.expectedReturnAt)}
                        </p>
                      </div>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {requests.length > 0 && (
          <div>
            <h4 className="text-sm font-semibold text-navy-900">Return requests</h4>
            <ul className="mt-2 space-y-2">
              {requests.map((r) => {
                const meta = STATUS_META[r.status] || STATUS_META.pending;
                return (
                  <li key={r.id} className="rounded-xl border border-slate-200/80 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 text-[13px] font-semibold text-navy-900">
                        {r.quantity} × {r.itemName}
                      </p>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">{r.reason}</p>
                    <p className="mt-1 text-[11px] text-slate-400">{relativeTime(r.createdAt)}</p>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <div>
          <h4 className="text-sm font-semibold text-navy-900">Allocation history</h4>
          {history.length === 0 ? (
            <p className="mt-2 rounded-xl border border-dashed border-slate-200 px-4 py-4 text-center text-[13px] text-slate-500">
              No completed allocations yet.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200/80">
              {history.map((a) => (
                <li key={a.id} className="flex items-center gap-3 px-3.5 py-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-500" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-navy-900">{a.quantity} × {a.itemName}</p>
                    <p className="text-[11.5px] text-slate-500">Returned {formatDateShort(a.returnedAt)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Drawer>
  );
}

/* -------------------------------------------------------------------- page */

export default function Participants() {
  const state = useStore();
  const { user } = useAuth();
  const canEntry = canAccess(user, 'participants', 'entry');
  const canFull = canAccess(user, 'participants', 'full');
  const toast = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [eventFilter, setEventFilter] = useState('all');
  const [detailId, setDetailId] = useState(null);
  const [formState, setFormState] = useState(null); // { participant: null | user }
  const [toggleTarget, setToggleTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [accessTarget, setAccessTarget] = useState(null);
  const [toggling, setToggling] = useState(false);

  const participants = useMemo(
    () => state.users.filter((u) => u.role === 'participant').sort((a, b) => a.name.localeCompare(b.name)),
    [state.users],
  );

  const eventOptions = useMemo(() => {
    const custom = [
      ...new Set(
        participants
          .map((p) => String(p.event || '').trim())
          .filter((e) => e && !EVENT_NAMES.includes(e)),
      ),
    ].sort((a, b) => a.localeCompare(b));
    return [...EVENT_NAMES, ...custom];
  }, [participants]);

  const pendingApprovals = useMemo(
    () =>
      participants
        .filter((p) => p.approvalStatus === 'pending')
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))),
    [participants],
  );

  const summaries = useMemo(() => {
    const map = {};
    participants.forEach((p) => {
      map[p.id] = { activeAllocs: [], historyCount: 0, pendingReqs: 0, unitsHeld: 0 };
    });
    state.allocations.forEach((a) => {
      const s = map[a.participantId];
      if (!s) return;
      s.historyCount += 1;
      if (!a.returnedAt && a.quantity > 0) {
        s.activeAllocs.push(a);
        s.unitsHeld += a.quantity;
      }
    });
    state.returnRequests.forEach((r) => {
      const s = map[r.participantId];
      if (s && r.status === 'pending') s.pendingReqs += 1;
    });
    return map;
  }, [participants, state.allocations, state.returnRequests]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return participants.filter((p) => {
      if (statusFilter === 'unverified' && p.approvalStatus !== 'pending_verification') return false;
      if (statusFilter === 'pending' && p.approvalStatus !== 'pending') return false;
      if (statusFilter === 'rejected' && p.approvalStatus !== 'rejected') return false;
      if (statusFilter === 'active' && (!p.active || p.approvalStatus === 'pending' || p.approvalStatus === 'pending_verification' || p.approvalStatus === 'rejected')) return false;
      if (statusFilter === 'inactive' && (p.active || p.approvalStatus === 'pending' || p.approvalStatus === 'pending_verification' || p.approvalStatus === 'rejected')) return false;
      if (eventFilter !== 'all' && (p.event || '') !== eventFilter) return false;
      if (term) {
        const hay = `${p.name} ${p.email} ${p.rollNo} ${p.team} ${p.title} ${p.phone} ${p.event || ''}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [participants, search, statusFilter, eventFilter]);

  const unverifiedCount = participants.filter((p) => p.approvalStatus === 'pending_verification').length;

  const detail = detailId ? participants.find((p) => p.id === detailId) || null : null;

  const handleApprove = (participant) => {
    const res = approveParticipant(participant.id, user);
    if (res.ok) toast.success(`${participant.name} approved and activated`);
    else toast.error(res.error);
  };

  const confirmToggle = () => {
    if (!toggleTarget) return;
    setToggling(true);
    const next = !toggleTarget.active || toggleTarget.approvalStatus === 'rejected';
    const res = setParticipantActive(toggleTarget.id, next, user);
    setToggling(false);
    if (res.ok) toast.success(`${toggleTarget.name} ${next ? 'activated' : 'deactivated'}`);
    else toast.error(res.error);
    setToggleTarget(null);
  };

  const toggleTargetSummary = toggleTarget ? summaries[toggleTarget.id] : null;
  const activeCount = participants.filter(
    (p) => p.active && (!p.approvalStatus || p.approvalStatus === 'approved'),
  ).length;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Participants"
        subtitle="Approve new sign-ups, manage team accounts, see who holds what and control sign-in access."
        actions={
          canEntry ? (
            <Button size="md" onClick={() => setFormState({ participant: null })}>
              <UserPlus className="h-4 w-4" aria-hidden="true" /> Add participant
            </Button>
          ) : null
        }
      />

      {pendingApprovals.length > 0 && (
        <Card className="overflow-hidden border-amber-200/90 bg-amber-50/40">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/70 bg-amber-50 px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                <Clock className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="font-display text-sm font-bold text-navy-900">
                  Pending approval requests
                </h2>
                <p className="text-xs text-amber-800">
                  New participants cannot sign in until you approve and activate their account.
                </p>
              </div>
            </div>
            <Badge tone="amber" dot>{pendingApprovals.length} awaiting review</Badge>
          </div>

          <ul className="divide-y divide-amber-200/60">
            {pendingApprovals.map((p) => (
              <li
                key={p.id}
                className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
              >
                <button
                  type="button"
                  onClick={() => setDetailId(p.id)}
                  className="flex min-w-0 items-start gap-3 text-left"
                >
                  <Avatar name={p.name} size="md" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-[14px] font-semibold text-navy-900 hover:text-blue-700">
                        {p.name}
                      </p>
                      {p.event && (
                        <Badge tone={eventTone(p.event)} dot>{p.event}</Badge>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-600">
                      {p.email}
                      {p.rollNo ? ` · ${p.rollNo}` : ''}
                      {p.team ? ` · ${p.team}` : ''}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Requested {relativeTime(p.createdAt)}
                      {p.phone ? ` · ${p.phone}` : ''}
                    </p>
                  </div>
                </button>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    variant="dangerSoft"
                    size="sm"
                    onClick={() => setRejectTarget(p)}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" /> Decline
                  </Button>
                  <Button
                    variant="teal"
                    size="sm"
                    onClick={() => handleApprove(p)}
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" /> Approve &amp; activate
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="p-3 sm:p-4">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,170px)_minmax(0,220px)]">
          <SearchInput value={search} onChange={setSearch} placeholder="Search name, email, roll number, event…" />
          <Select aria-label="Filter by event" value={eventFilter} onChange={(e) => setEventFilter(e.target.value)}>
            <option value="all">All events</option>
            {eventOptions.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </Select>
          <Select aria-label="Filter by account status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All accounts</option>
            <option value="pending">Pending approval ({pendingApprovals.length})</option>
            <option value="unverified">Awaiting email verification ({unverifiedCount})</option>
            <option value="active">Active</option>
            <option value="inactive">Deactivated</option>
            <option value="rejected">Declined</option>
          </Select>
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Showing <span className="font-semibold text-navy-900">{filtered.length}</span> of {participants.length} participants ·
          {' '}<span className="font-semibold text-teal-700">{activeCount}</span> active
          {pendingApprovals.length > 0 ? (
            <>
              {' '}· <span className="font-semibold text-amber-700">{pendingApprovals.length}</span> pending approval
            </>
          ) : null}
          {eventFilter !== 'all' ? ` · Event: ${eventFilter}` : ''}
        </p>
      </Card>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={search || statusFilter !== 'all' || eventFilter !== 'all' ? Search : Users}
            title="No participants found"
            description={search || statusFilter !== 'all' || eventFilter !== 'all' ? 'Try a different search term, event or account filter.' : 'Add your first team member to start allocating equipment.'}
            action={
              canEntry ? (
                <Button size="md" onClick={() => setFormState({ participant: null })}>
                  <UserPlus className="h-4 w-4" aria-hidden="true" /> Add participant
                </Button>
              ) : null
            }
          />
        </Card>
      ) : (
        <>
          {/* Desktop table */}
          <Card className="hidden overflow-hidden lg:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] uppercase tracking-wide text-slate-500">
                    <th className="px-5 py-3 font-semibold">Participant</th>
                    <th className="px-4 py-3 font-semibold">Event</th>
                    <th className="px-4 py-3 font-semibold">Sub-team / role</th>
                    <th className="px-4 py-3 font-semibold">Holding now</th>
                    <th className="px-4 py-3 font-semibold">Pending returns</th>
                    <th className="px-4 py-3 font-semibold">Account</th>
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((p) => {
                    const s = summaries[p.id];
                    const status = accountBadge(p);
                    const isUnverified = p.approvalStatus === 'pending_verification';
                    const isPending = p.approvalStatus === 'pending';
                    const isRejected = p.approvalStatus === 'rejected';
                    return (
                      <tr key={p.id} className="transition-colors hover:bg-slate-50/60">
                        <td className="px-5 py-3">
                          <button type="button" onClick={() => setDetailId(p.id)} className="flex items-center gap-3 text-left">
                            <Avatar name={p.name} size="sm" />
                            <span className="min-w-0">
                              <span className="block truncate font-semibold text-navy-900 hover:text-blue-700">{p.name}</span>
                              <span className="block truncate text-xs text-slate-500">{p.rollNo ? `${p.rollNo} · ` : ''}{p.email}</span>
                            </span>
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          {p.event ? (
                            <Badge tone={eventTone(p.event)} dot>{p.event}</Badge>
                          ) : (
                            <span className="text-xs text-slate-400">Not assigned</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-[13px] font-medium text-navy-800">{p.team || 'General'}</p>
                          <p className="text-xs text-slate-500">{p.title || 'Team Member'}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-[13px] font-semibold text-navy-900">{s.activeAllocs.length} item{s.activeAllocs.length === 1 ? '' : 's'}</p>
                          <p className="text-xs text-slate-500">{s.unitsHeld} unit{s.unitsHeld === 1 ? '' : 's'} held</p>
                        </td>
                        <td className="px-4 py-3">
                          {s.pendingReqs > 0 ? <Badge tone="amber">{s.pendingReqs} pending</Badge> : <span className="text-xs text-slate-400">None</span>}
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={status.tone} dot>{status.short}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            {isPending ? (
                              <>
                                <Button variant="secondary" size="sm" onClick={() => setDetailId(p.id)}>
                                  View
                                </Button>
                                {canEntry && (
                                  <>
                                    <Button variant="dangerSoft" size="sm" onClick={() => setRejectTarget(p)}>
                                      Decline
                                    </Button>
                                    <Button variant="teal" size="sm" onClick={() => handleApprove(p)}>
                                      Approve
                                    </Button>
                                  </>
                                )}
                              </>
                            ) : isUnverified ? (
                              <Button variant="secondary" size="sm" onClick={() => setDetailId(p.id)}>
                                View status
                              </Button>
                            ) : (
                              <>
                                <Button variant="secondary" size="sm" onClick={() => setDetailId(p.id)}>
                                  View
                                </Button>
                                {canFull && (
                                  <Button
                                    variant={p.active && !isRejected ? 'ghost' : 'outline'}
                                    size="sm"
                                    onClick={() => setToggleTarget(p)}
                                  >
                                    {p.active && !isRejected ? 'Deactivate' : 'Activate'}
                                  </Button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile cards */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:hidden">
            {filtered.map((p) => {
              const s = summaries[p.id];
              const status = accountBadge(p);
              const isUnverified = p.approvalStatus === 'pending_verification';
              const isPending = p.approvalStatus === 'pending';
              const isRejected = p.approvalStatus === 'rejected';
              return (
                <Card key={p.id} className="p-4">
                  <div className="flex items-start gap-3">
                    <Avatar name={p.name} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <button type="button" onClick={() => setDetailId(p.id)} className="block text-left">
                            <p className="truncate text-[14.5px] font-semibold text-navy-900">{p.name}</p>
                          </button>
                          <p className="mt-0.5 truncate text-xs text-slate-500">
                            {p.rollNo ? `${p.rollNo} · ` : ''}{p.title || 'Team Member'}
                          </p>
                        </div>
                        <Badge tone={status.tone} dot>{status.short}</Badge>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <span className="min-w-0 max-w-full truncate text-xs text-slate-500">{p.team || 'General'} · {p.email}</span>
                      </div>
                      {p.event && (
                        <div className="mt-2">
                          <Badge tone={eventTone(p.event)} dot>{p.event}</Badge>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-3.5 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center">
                    <div>
                      <p className="font-display text-base font-extrabold text-navy-900">{s.activeAllocs.length}</p>
                      <p className="text-[10.5px] text-slate-500">Items held</p>
                    </div>
                    <div>
                      <p className="font-display text-base font-extrabold text-navy-900">{s.unitsHeld}</p>
                      <p className="text-[10.5px] text-slate-500">Units held</p>
                    </div>
                    <div>
                      <p className={cn('font-display text-base font-extrabold', s.pendingReqs > 0 ? 'text-amber-600' : 'text-navy-900')}>{s.pendingReqs}</p>
                      <p className="text-[10.5px] text-slate-500">Pending returns</p>
                    </div>
                  </div>

                  <div className="mt-3 flex gap-2">
                    {isPending ? (
                      <>
                        <Button variant="secondary" size="md" className="flex-1" onClick={() => setDetailId(p.id)}>
                          View
                        </Button>
                        {canEntry && (
                          <>
                            <Button variant="dangerSoft" size="md" className="flex-1" onClick={() => setRejectTarget(p)}>
                              Decline
                            </Button>
                            <Button variant="teal" size="md" className="flex-1" onClick={() => handleApprove(p)}>
                              Approve
                            </Button>
                          </>
                        )}
                      </>
                    ) : isUnverified ? (
                      <Button variant="secondary" size="md" className="flex-1" onClick={() => setDetailId(p.id)}>
                        View verification status
                      </Button>
                    ) : (
                      <>
                        <Button variant="secondary" size="md" className="flex-1" onClick={() => setDetailId(p.id)}>
                          View details
                        </Button>
                        {canFull && (
                          <Button variant={p.active && !isRejected ? 'ghost' : 'outline'} size="md" className="flex-1" onClick={() => setToggleTarget(p)}>
                            {p.active && !isRejected ? 'Deactivate' : 'Activate'}
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {detail && (
        <ParticipantDrawer
          participant={detail}
          summary={summaries[detail.id] || { activeAllocs: [], historyCount: 0, pendingReqs: 0, unitsHeld: 0 }}
          onClose={() => setDetailId(null)}
          onEdit={(p) => setFormState({ participant: p })}
          onToggleActive={(p) => setToggleTarget(p)}
          onApprove={(p) => handleApprove(p)}
          onReject={(p) => setRejectTarget(p)}
          onManageAccess={(p) => setAccessTarget(p)}
          toggling={toggling}
        />
      )}

      {formState && (
        <ParticipantFormModal participant={formState.participant} onClose={() => setFormState(null)} />
      )}

      {accessTarget && (
        <StaffAccessModal participant={accessTarget} onClose={() => setAccessTarget(null)} />
      )}

      {rejectTarget && (
        <RejectParticipantModal participant={rejectTarget} onClose={() => setRejectTarget(null)} />
      )}

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onClose={() => setToggleTarget(null)}
        onConfirm={confirmToggle}
        loading={toggling}
        tone={toggleTarget?.active && toggleTarget?.approvalStatus !== 'rejected' ? 'danger' : 'primary'}
        title={
          toggleTarget
            ? toggleTarget.active && toggleTarget.approvalStatus !== 'rejected'
              ? `Deactivate ${toggleTarget.name}?`
              : `Activate ${toggleTarget.name}?`
            : ''
        }
        description={
          toggleTarget?.active && toggleTarget?.approvalStatus !== 'rejected'
            ? `They will no longer be able to sign in or receive new allocations.${toggleTargetSummary?.activeAllocs.length
              ? ` They still hold ${toggleTargetSummary.unitsHeld} unit(s) across ${toggleTargetSummary.activeAllocs.length} allocation(s) — those stay on record until returned.`
              : ''
            }`
            : 'Their account will be approved and able to sign in again and receive new allocations.'
        }
        confirmLabel={
          toggleTarget?.active && toggleTarget?.approvalStatus !== 'rejected'
            ? 'Deactivate account'
            : 'Activate account'
        }
      />
    </div>
  );
}
