import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  Hash,
  Info,
  LogOut,
  Mail,
  Package,
  Pencil,
  Phone,
  Save,
  ShieldCheck,
  Trophy,
  Undo2,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  Field,
  Input,
  PageHeader,
  buttonClasses,
} from '../../components/ui';
import { useStore } from '../../lib/store';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { updateOwnProfile } from '../../lib/services';
import { eventMeta, eventTone } from '../../lib/events';
import { cn, formatDate } from '../../lib/utils';

function formFromUser(user) {
  return {
    name: user?.name || '',
    phone: user?.phone || '',
    rollNo: user?.rollNo || '',
    team: user?.team || '',
    title: user?.title || '',
  };
}

export default function Profile() {
  const state = useStore();
  const { user, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(() => formFromUser(user));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);

  // Keep the draft in sync with the store while not actively editing.
  useEffect(() => {
    if (!editing && user) {
      setForm(formFromUser(user));
      setErrors({});
    }
  }, [editing, user]);

  const stats = useMemo(() => {
    const allocs = state.allocations.filter((a) => a.participantId === user.id);
    const active = allocs.filter((a) => !a.returnedAt && a.quantity > 0);
    const returned = allocs.filter((a) => a.returnedAt);
    const pending = state.returnRequests.filter((r) => r.participantId === user.id && r.status === 'pending');
    return {
      activeItems: active.length,
      unitsHeld: active.reduce((s, a) => s + a.quantity, 0),
      returned: returned.length,
      pending: pending.length,
    };
  }, [state.allocations, state.returnRequests, user.id]);

  const setField = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };

  const startEdit = () => {
    setForm(formFromUser(user));
    setErrors({});
    setEditing(true);
  };

  const cancelEdit = () => {
    setForm(formFromUser(user));
    setErrors({});
    setEditing(false);
  };

  const validate = () => {
    const next = {};
    const name = form.name.trim();
    if (name.length < 2) next.name = 'Enter your full name (at least 2 characters).';
    if (name.length > 60) next.name = 'Keep your name under 60 characters.';
    const phone = form.phone.trim();
    if (phone && (phone.replace(/\D/g, '').length < 7 || phone.replace(/\D/g, '').length > 15)) {
      next.phone = 'Enter a valid phone number (7–15 digits) or leave it blank.';
    }
    if (form.rollNo.trim().length > 20) next.rollNo = 'Keep your roll / member ID under 20 characters.';
    if (form.team.trim().length > 40) next.team = 'Keep your sub-team name under 40 characters.';
    if (form.title.trim().length > 50) next.title = 'Keep your role title under 50 characters.';
    return next;
  };

  const submit = (e) => {
    e?.preventDefault?.();
    const next = validate();
    if (Object.keys(next).length > 0) {
      setErrors(next);
      toast.error('Please fix the highlighted fields.');
      return;
    }
    setSaving(true);
    const res = updateOwnProfile(user.id, {
      name: form.name.trim(),
      phone: form.phone.trim(),
      rollNo: form.rollNo.trim(),
      team: form.team.trim(),
      title: form.title.trim(),
    });
    setSaving(false);
    if (!res.ok) {
      setErrors({ form: res.error });
      toast.error(res.error);
      return;
    }
    setEditing(false);
    toast.success('Profile updated');
  };

  const confirmLogout = () => {
    setLogoutOpen(false);
    logout();
    navigate('/login', { replace: true });
  };

  const dirty = useMemo(() => {
    if (!user) return false;
    const base = formFromUser(user);
    return (
      form.name.trim() !== base.name.trim() ||
      form.phone.trim() !== base.phone.trim() ||
      form.rollNo.trim() !== base.rollNo.trim() ||
      form.team.trim() !== base.team.trim() ||
      form.title.trim() !== base.title.trim()
    );
  }, [form, user]);

  if (!user) return null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Profile"
        subtitle="Your participant identity in the lab workspace — keep your contact details and sub-team up to date for the admin."
        actions={
          editing ? (
            <>
              <Button variant="secondary" size="md" onClick={cancelEdit} disabled={saving}>
                <X className="h-4 w-4" aria-hidden="true" /> Cancel
              </Button>
              <Button type="submit" form="profile-form" size="md" loading={saving} disabled={!dirty || saving}>
                <Save className="h-4 w-4" aria-hidden="true" /> Save profile
              </Button>
            </>
          ) : (
            <Button variant="secondary" size="md" onClick={startEdit}>
              <Pencil className="h-4 w-4" aria-hidden="true" /> Edit profile
            </Button>
          )
        }
      />

      {/* Identity card */}
      <Card className="overflow-hidden">
        <div className="relative border-b border-slate-100 bg-gradient-to-br from-blue-50 via-white to-teal-50/60 px-4 py-5 sm:px-6 sm:py-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-4">
              <Avatar name={user.name} size="xl" tone="blue" className="ring-4 ring-white shadow-card" />
              <div className="min-w-0">
                <h2 className="truncate font-display text-xl font-extrabold tracking-tight text-navy-900 sm:text-2xl">{user.name}</h2>
                <p className="mt-0.5 truncate text-[13.5px] text-slate-600">
                  {user.title || 'Team Member'}{user.team ? ` · ${user.team} sub-team` : ''}
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <Badge tone="blue" dot>Participant</Badge>
                  <Badge tone="teal" dot>{user.active ? 'Active account' : 'Deactivated'}</Badge>
                  {user.rollNo && <Badge tone="slate">{user.rollNo}</Badge>}
                  {user.event && <Badge tone={eventTone(user.event)} dot>{user.event}</Badge>}
                </div>
              </div>
            </div>

            <div className="grid shrink-0 grid-cols-2 gap-2 sm:min-w-[230px]">
              <div className="rounded-xl border border-white/80 bg-white/80 px-3 py-2.5 text-center shadow-soft backdrop-blur">
                <p className="font-display text-lg font-extrabold leading-none text-navy-900">{stats.unitsHeld}</p>
                <p className="mt-1 text-[10.5px] font-medium text-slate-500">Units held now</p>
              </div>
              <div className="rounded-xl border border-white/80 bg-white/80 px-3 py-2.5 text-center shadow-soft backdrop-blur">
                <p className="font-display text-lg font-extrabold leading-none text-navy-900">{stats.returned}</p>
                <p className="mt-1 text-[10.5px] font-medium text-slate-500">Returns completed</p>
              </div>
            </div>
          </div>
        </div>

        <dl className="grid gap-x-6 gap-y-4 p-4 sm:grid-cols-2 sm:p-6 lg:grid-cols-3 xl:grid-cols-5">
          {[
            {
              icon: Trophy,
              label: 'Assigned event',
              value: user.event || 'Not assigned yet',
              note: eventMeta(user.event)?.tagline || 'Your lab admin assigns the event you play.',
            },
            { icon: Mail, label: 'Email address', value: user.email, note: 'Used to sign in — contact your admin to change it.' },
            { icon: Phone, label: 'Phone', value: user.phone || 'Not added yet', note: 'For return reminders from the lab.' },
            { icon: Hash, label: 'Roll / member ID', value: user.rollNo || 'Not added yet', note: 'Used on allocation sheets and reports.' },
            { icon: CalendarDays, label: 'Member since', value: formatDate(user.createdAt), note: 'When your participant account was added.' },
          ].map(({ icon: Icon, label, value, note }) => (
            <div key={label} className="min-w-0">
              <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {label}
              </dt>
              <dd className="mt-1 truncate text-[13.5px] font-semibold text-navy-900">{value}</dd>
              <dd className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">{note}</dd>
            </div>
          ))}
        </dl>
      </Card>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        {/* ---------------------------------------------------------- Left column */}
        <div className="min-w-0 space-y-5">
          {editing ? (
            <Card>
              <CardHeader
                title="Edit your details"
                subtitle="Changes update your name across allocations, return requests and history right away."
                icon={User}
                action={<Badge tone={dirty ? 'amber' : 'slate'} dot>{dirty ? 'Unsaved changes' : 'No changes'}</Badge>}
              />
              <form id="profile-form" onSubmit={submit} className="space-y-4 p-4 sm:p-5" noValidate>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Full name" htmlFor="pf-name" required error={errors.name} className="sm:col-span-2">
                    <Input
                      id="pf-name"
                      value={form.name}
                      onChange={(e) => setField('name', e.target.value)}
                      placeholder="e.g. Priya Sharma"
                      maxLength={60}
                      autoComplete="name"
                    />
                  </Field>

                  <Field label="Email address" htmlFor="pf-email" hint="Sign-in email is managed by your team admin.">
                    <Input id="pf-email" value={user.email} disabled readOnly />
                  </Field>

                  <Field label="Phone number" htmlFor="pf-phone" error={errors.phone} hint="Optional. Include country code if helpful.">
                    <Input
                      id="pf-phone"
                      type="tel"
                      inputMode="tel"
                      value={form.phone}
                      onChange={(e) => setField('phone', e.target.value)}
                      placeholder="+91 98111 20345"
                      maxLength={24}
                      autoComplete="tel"
                    />
                  </Field>

                  <Field label="Roll / member ID" htmlFor="pf-roll" error={errors.rollNo} hint="e.g. RV-014">
                    <Input
                      id="pf-roll"
                      value={form.rollNo}
                      onChange={(e) => setField('rollNo', e.target.value)}
                      placeholder="RV-014"
                      maxLength={20}
                      autoComplete="off"
                    />
                  </Field>

                  <Field label="Sub-team" htmlFor="pf-team" error={errors.team} hint="Which part of the robot do you work on?">
                    <Input
                      id="pf-team"
                      value={form.team}
                      onChange={(e) => setField('team', e.target.value)}
                      placeholder="e.g. Mechanical"
                      maxLength={40}
                      autoComplete="off"
                    />
                  </Field>

                  <Field label="Role / title" htmlFor="pf-title" error={errors.title} hint="e.g. Robotics Lead" className="sm:col-span-2">
                    <Input
                      id="pf-title"
                      value={form.title}
                      onChange={(e) => setField('title', e.target.value)}
                      placeholder="e.g. Embedded Engineer"
                      maxLength={50}
                      autoComplete="organization-title"
                    />
                  </Field>
                </div>

                {errors.form && (
                  <div role="alert" className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-3 text-[13px] font-medium leading-relaxed text-rose-700">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    {errors.form}
                  </div>
                )}

                <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 min-[420px]:flex-row min-[420px]:justify-end">
                  <Button variant="secondary" size="md" onClick={cancelEdit} disabled={saving} className="w-full min-[420px]:w-auto">
                    Cancel
                  </Button>
                  <Button type="submit" size="md" loading={saving} disabled={!dirty || saving} className="w-full min-[420px]:w-auto">
                    <Save className="h-4 w-4" aria-hidden="true" /> Save profile
                  </Button>
                </div>
              </form>
            </Card>
          ) : (
            <>
              <Card>
                <CardHeader
                  title="Personal details"
                  subtitle="What the lab admin sees on allocations and reports."
                  icon={User}
                  action={
                    <Button variant="secondary" size="sm" onClick={startEdit}>
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
                    </Button>
                  }
                />
                <dl className="divide-y divide-slate-100 px-4 pb-2 sm:px-5">
                  {[
                    { icon: User, label: 'Full name', value: user.name },
                    { icon: Mail, label: 'Email address', value: user.email },
                    { icon: Phone, label: 'Phone', value: user.phone || 'Not added yet' },
                    { icon: Hash, label: 'Roll / member ID', value: user.rollNo || 'Not added yet' },
                    { icon: Users, label: 'Sub-team', value: user.team || 'Not assigned yet' },
                    { icon: Briefcase, label: 'Role / title', value: user.title || 'Team Member' },
                  ].map(({ icon: Icon, label, value }) => (
                    <div key={label} className="flex items-start gap-3 py-3.5">
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</dt>
                        <dd className="mt-0.5 break-words text-[13.5px] font-medium text-navy-900">{value}</dd>
                      </div>
                    </div>
                  ))}
                </dl>
                <p className="border-t border-slate-100 px-4 py-3 text-[11.5px] leading-relaxed text-slate-400 sm:px-5">
                  Need to change your sign-in email or password? Ask your team admin — account credentials are managed from the admin workspace.
                </p>
              </Card>

              {/* Activity shortcuts */}
              <Card>
                <CardHeader
                  title="My activity"
                  subtitle="Jump straight to the things assigned to you."
                  icon={Package}
                />
                <div className="grid gap-2.5 p-4 sm:grid-cols-3 sm:p-5">
                  {[
                    {
                      to: '/app/equipment',
                      icon: Package,
                      label: 'My equipment',
                      value: stats.activeItems,
                      sub: `${stats.unitsHeld} unit${stats.unitsHeld === 1 ? '' : 's'} held`,
                      tone: 'bg-blue-50 text-blue-600',
                    },
                    {
                      to: '/app/requests',
                      icon: Undo2,
                      label: 'Return requests',
                      value: stats.pending,
                      sub: stats.pending > 0 ? 'Awaiting review' : 'None pending',
                      tone: 'bg-amber-50 text-amber-600',
                    },
                    {
                      to: '/app/history',
                      icon: CheckCircle2,
                      label: 'Return history',
                      value: stats.returned,
                      sub: 'Completed returns',
                      tone: 'bg-teal-50 text-teal-600',
                    },
                  ].map(({ to, icon: Icon, label, value, sub, tone }) => (
                    <Link
                      key={to}
                      to={to}
                      className="group flex min-h-[96px] flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 transition hover:border-blue-200 hover:bg-blue-50/30"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className={cn('flex h-9 w-9 items-center justify-center rounded-xl', tone)}>
                          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                        </span>
                        <ArrowRight className="h-4 w-4 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-blue-600" aria-hidden="true" />
                      </div>
                      <div>
                        <p className="font-display text-lg font-extrabold leading-none text-navy-900">{value}</p>
                        <p className="mt-1 text-[12px] font-semibold text-navy-900">{label}</p>
                        <p className="text-[11px] text-slate-500">{sub}</p>
                      </div>
                    </Link>
                  ))}
                </div>
              </Card>
            </>
          )}
        </div>

        {/* --------------------------------------------------------- Right column */}
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader title="Account & access" subtitle="Your role and demo sign-in details." icon={ShieldCheck} />
            <div className="space-y-3 p-4 sm:p-5">
              <dl className="space-y-2.5 rounded-xl bg-slate-50 p-3.5 text-[12.5px]">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Role</dt>
                  <dd><Badge tone="blue">Participant</Badge></dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Account status</dt>
                  <dd><Badge tone="teal" dot>Active</Badge></dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Sign-in method</dt>
                  <dd className="text-right font-medium text-navy-900">
                    {state.version === 'firestore' ? 'Firebase Auth' : 'Demo account (local)'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Added to workspace</dt>
                  <dd className="text-right font-medium text-navy-900">{formatDate(user.createdAt)}</dd>
                </div>
              </dl>

              <div className="flex items-start gap-2.5 rounded-xl bg-blue-50/70 px-3.5 py-3 text-[12.5px] leading-relaxed text-blue-900">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
                <span>
                  You can only see your own allocations, return requests and notifications. Admins manage inventory and approve returns.
                </span>
              </div>

              <Button variant="secondary" size="md" className="w-full !text-rose-600 hover:!bg-rose-50" onClick={() => setLogoutOpen(true)}>
                <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
              </Button>
            </div>
          </Card>

          <Card>
            <CardHeader title="Workspace" subtitle="The lab you are part of in RoboVault." icon={Building2} />
            <div className="p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
                  <Users className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-navy-900">{state.settings.teamName}</p>
                  <p className="mt-0.5 text-[12.5px] text-slate-500">Season {state.settings.season}</p>
                </div>
              </div>

              <dl className="mt-4 space-y-2.5 text-[12.5px]">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Workspace admin</dt>
                  <dd className="text-right font-medium text-navy-900">
                    {state.users.find((u) => u.role === 'admin')?.name || 'Team Administrator'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Currency</dt>
                  <dd className="text-right font-medium text-navy-900">{state.settings.currency}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Account created</dt>
                  <dd className="text-right font-medium text-navy-900">{formatDate(user.createdAt)}</dd>
                </div>
              </dl>

              <Link
                to="/app/notifications"
                className={buttonClasses({ variant: 'ghost', size: 'md', className: 'mt-3 w-full !justify-between !px-3' })}
              >
                <span className="inline-flex items-center gap-2">
                  <Clock className="h-4 w-4 text-slate-400" aria-hidden="true" /> View my notifications
                </span>
                <ArrowRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
              </Link>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
                <ShieldCheck className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[13.5px] font-semibold text-navy-900">
                  {state.version === 'firestore' ? 'Synced with Firestore' : 'Demo workspace'}
                </p>
                <p className="mt-0.5 text-[12.5px] leading-relaxed text-slate-500">
                  {state.version === 'firestore'
                    ? 'Profile updates are saved directly to your Firestore user document in real time.'
                    : 'This build stores your profile locally in the browser.'}
                </p>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={logoutOpen}
        onClose={() => setLogoutOpen(false)}
        onConfirm={confirmLogout}
        title="Sign out of RoboVault?"
        description="You will be returned to the login screen. Your demo workspace data stays saved in this browser."
        confirmLabel="Sign out"
        tone="danger"
      />
    </div>
  );
}
