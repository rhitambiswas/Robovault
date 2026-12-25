import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BellRing,
  Building2,
  CalendarDays,
  CheckCircle2,
  Cloud,
  Coins,
  Database,
  ExternalLink,
  Globe,
  HardDrive,
  Info,
  LogOut,
  Mail,
  RotateCcw,
  Save,
  ShieldCheck,
  User,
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
  Select,
  Switch,
  buttonClasses,
} from '../../components/ui';
import { useStore, resetDemoData } from '../../lib/store';
import { seedSampleDataToFirestore } from '../../lib/firestoreSync';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { updateSettings } from '../../lib/services';
import { canAccess } from '../../lib/permissions';
import { cn, formatDateTime } from '../../lib/utils';

const CURRENCIES = [
  { value: 'INR', label: 'INR — Indian Rupee (₹)' },
  { value: 'USD', label: 'USD — US Dollar ($)' },
  { value: 'EUR', label: 'EUR — Euro (€)' },
  { value: 'GBP', label: 'GBP — British Pound (£)' },
];

const TOGGLES = [
  {
    key: 'lowStockAlerts',
    label: 'Low-stock alerts',
    description: 'Notify admins when available stock drops to or below an item’s minimum threshold.',
    icon: BellRing,
  },
  {
    key: 'returnReminders',
    label: 'Return reminders',
    description: 'Flag overdue allocations and highlight upcoming due dates on dashboards.',
    icon: CalendarDays,
  },
  {
    key: 'weeklyDigest',
    label: 'Weekly summary digest',
    description: 'Queue a weekly roll-up of allocations, returns and spending for the admin workspace.',
    icon: Mail,
  },
];

function formFromSettings(settings) {
  return {
    teamName: settings.teamName || '',
    season: settings.season || '',
    currency: settings.currency || 'INR',
    defaultMinStock: String(settings.defaultMinStock ?? 5),
  };
}

export default function Settings() {
  const state = useStore();
  const settings = state.settings;
  const { user, logout } = useAuth();
  const canManage = canAccess(user, 'settings', 'full');
  const toast = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState(() => formFromSettings(settings));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const isLive = state.version === 'firestore';
  const settingsRef = useRef(settings);
  const topFormRef = useRef(null);

  // Keep the draft in sync when settings change elsewhere (e.g. reset), but never
  // overwrite profile fields the admin is actively editing.
  useEffect(() => {
    const prev = settingsRef.current;
    if (prev === settings) return;
    setForm((current) => {
      const untouched =
        current.teamName === prev.teamName &&
        current.season === prev.season &&
        current.currency === prev.currency &&
        String(current.defaultMinStock) === String(prev.defaultMinStock);
      return untouched ? formFromSettings(settings) : current;
    });
    settingsRef.current = settings;
  }, [settings]);

  const dirty = useMemo(() => {
    const base = formFromSettings(settings);
    return (
      form.teamName.trim() !== base.teamName.trim() ||
      form.season.trim() !== base.season.trim() ||
      form.currency !== base.currency ||
      String(Number(form.defaultMinStock)) !== String(Number(base.defaultMinStock))
    );
  }, [form, settings]);

  const setField = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };

  const validate = () => {
    const next = {};
    if (form.teamName.trim().length < 2) next.teamName = 'Enter a workspace or team name (at least 2 characters).';
    if (form.season.trim().length < 2) next.season = 'Enter a season label, e.g. 2026–27.';
    const min = Number(form.defaultMinStock);
    if (form.defaultMinStock === '' || !Number.isFinite(min) || min < 0 || !Number.isInteger(min)) {
      next.defaultMinStock = 'Enter a whole number of 0 or more.';
    }
    return next;
  };

  const submitProfile = (e) => {
    e?.preventDefault?.();
    const next = validate();
    if (Object.keys(next).length > 0) {
      setErrors(next);
      toast.error('Please fix the highlighted fields.');
      return;
    }
    setSaving(true);
    const res = updateSettings(
      {
        teamName: form.teamName.trim(),
        season: form.season.trim(),
        currency: form.currency,
        defaultMinStock: Math.max(0, Math.floor(Number(form.defaultMinStock))),
      },
      user,
    );
    setSaving(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success('Workspace settings saved');
  };

  const discard = () => {
    setForm(formFromSettings(settings));
    setErrors({});
    toast.info('Unsaved changes discarded');
  };

  const toggleSetting = (toggle, next) => {
    const res = updateSettings({ [toggle.key]: next }, user);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`${toggle.label} turned ${next ? 'on' : 'off'}`);
  };

  const confirmReset = () => {
    const fresh = resetDemoData();
    settingsRef.current = fresh.settings;
    setForm(formFromSettings(fresh.settings));
    setErrors({});
    setResetOpen(false);
    toast.success('Demo data restored to the original seed');
  };

  const handleSeedFirestore = async () => {
    setSeeding(true);
    try {
      await seedSampleDataToFirestore(user);
      toast.success('Sample inventory, finance records and settings loaded into Firestore');
    } catch (err) {
      toast.error(err?.message || 'Unable to load sample data into Firestore');
    } finally {
      setSeeding(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const activeToggles = TOGGLES.filter((t) => settings[t.key]).length;

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Settings"
        subtitle="Configure your workspace identity, currency display, stock defaults and alert preferences."
        actions={
          canManage ? (
            <Button type="submit" form="workspace-settings-form" size="md" loading={saving} disabled={!dirty || saving}>
              <Save className="h-4 w-4" aria-hidden="true" />
              Save changes
            </Button>
          ) : null
        }
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        {/* --------------------------------------------------------- Left column */}
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader
              title="Workspace profile"
              subtitle="Shown across dashboards, printed QR labels and reports."
              icon={Building2}
              action={dirty ? <Badge tone="amber" dot>Unsaved changes</Badge> : <Badge tone="teal" dot>Saved</Badge>}
            />
            <form id="workspace-settings-form" onSubmit={submitProfile} className="space-y-4 p-4 sm:p-5" noValidate>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Team / workspace name"
                  htmlFor="set-team"
                  required
                  error={errors.teamName}
                  hint="Appears on dashboards and printed QR label sheets."
                  className="sm:col-span-2"
                >
                  <Input
                    id="set-team"
                    value={form.teamName}
                    onChange={(e) => setField('teamName', e.target.value)}
                    placeholder="e.g. RoboVault Robotics Lab"
                    maxLength={60}
                    autoComplete="off"
                  />
                </Field>

                <Field label="Season / academic year" htmlFor="set-season" required error={errors.season} hint="Used in dashboard headings and reports.">
                  <Input
                    id="set-season"
                    value={form.season}
                    onChange={(e) => setField('season', e.target.value)}
                    placeholder="e.g. 2026–27"
                    maxLength={30}
                    autoComplete="off"
                  />
                </Field>

                <Field
                  label="Display currency"
                  htmlFor="set-currency"
                  hint="Changes the symbol and formatting only — recorded amounts are not converted."
                >
                  <Select id="set-currency" value={form.currency} onChange={(e) => setField('currency', e.target.value)}>
                    {CURRENCIES.map((c) => (
                      <option key={c.value} value={c.value}>{c.label}</option>
                    ))}
                  </Select>
                </Field>

                <Field
                  label="Default low-stock threshold"
                  htmlFor="set-min-stock"
                  error={errors.defaultMinStock}
                  hint="Suggested for new bulk items on the Add Item form. Existing items keep their own threshold."
                  className="sm:col-span-2 sm:max-w-xs"
                >
                  <Input
                    id="set-min-stock"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    step="1"
                    value={form.defaultMinStock}
                    onChange={(e) => setField('defaultMinStock', e.target.value)}
                  />
                </Field>
              </div>

              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs leading-relaxed text-slate-500">
                  {dirty ? 'You have unsaved changes to your workspace profile.' : 'Workspace profile is up to date.'}
                </p>
                {canManage && (
                  <div className="flex flex-col gap-2 min-[420px]:flex-row">
                    <Button variant="secondary" size="md" onClick={discard} disabled={!dirty || saving}>
                      Discard
                    </Button>
                    <Button type="submit" size="md" loading={saving} disabled={!dirty || saving}>
                      <Save className="h-4 w-4" aria-hidden="true" /> Save changes
                    </Button>
                  </div>
                )}
              </div>
            </form>
          </Card>

          <Card>
            <CardHeader
              title="Alerts & reminders"
              subtitle="Choose which operational notifications the workspace should raise."
              icon={BellRing}
              action={<Badge tone="blue">{activeToggles} of {TOGGLES.length} on</Badge>}
            />
            <ul className="divide-y divide-slate-100 px-4 pb-2 sm:px-5">
              {TOGGLES.map((toggle) => {
                const Icon = toggle.icon;
                return (
                  <li key={toggle.key} className="py-4 first:pt-3">
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
                        <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <Switch
                          checked={Boolean(settings[toggle.key])}
                          onChange={(next) => toggleSetting(toggle, next)}
                          label={toggle.label}
                          description={toggle.description}
                          disabled={!canManage}
                        />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="border-t border-slate-100 px-4 py-3 text-[11.5px] leading-relaxed text-slate-400 sm:px-5">
              Toggle changes apply immediately and are written to the activity log.
            </p>
          </Card>

          <Card>
            <CardHeader
              title={isLive ? 'Firestore data' : 'Demo data'}
              subtitle={
                isLive
                  ? 'Live workspace synced with Cloud Firestore (project: robovault-3096a).'
                  : 'Everything in this workspace is stored locally in your browser for now.'
              }
              icon={Database}
            />
            <div className="p-4 sm:p-5">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  ['Inventory items', state.inventory.length],
                  ['Participants', state.users.filter((u) => u.role === 'participant').length],
                  ['Allocations', state.allocations.length],
                  ['Activity entries', state.logs.length],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl bg-slate-50 px-3 py-2.5 text-center">
                    <p className="font-display text-lg font-extrabold text-navy-900">{value}</p>
                    <p className="mt-0.5 text-[11px] leading-tight text-slate-500">{label}</p>
                  </div>
                ))}
              </div>

              {isLive ? (
                <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-blue-100 bg-blue-50/50 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-semibold text-navy-900">Load sample inventory &amp; finance data</p>
                    <p className="mt-0.5 text-[12.5px] leading-relaxed text-slate-600">
                      Populates your Firestore database with starter robotics items, prize money records, purchases and workspace settings. Existing user accounts are not modified.
                    </p>
                  </div>
                  <Button variant="secondary" size="md" loading={seeding} onClick={handleSeedFirestore} className="shrink-0">
                    <Cloud className="h-4 w-4" aria-hidden="true" /> Load sample data
                  </Button>
                </div>
              ) : (
                <div className="mt-4 flex flex-col gap-3 rounded-2xl border border-rose-100 bg-rose-50/50 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-semibold text-navy-900">Reset demo data</p>
                    <p className="mt-0.5 text-[12.5px] leading-relaxed text-slate-600">
                      Restores the original seeded inventory, participants, allocations, return requests, finance records, notifications and logs. Items and entries you added will be removed.
                    </p>
                  </div>
                  <Button variant="dangerSoft" size="md" onClick={() => setResetOpen(true)} className="shrink-0">
                    <RotateCcw className="h-4 w-4" aria-hidden="true" /> Reset demo data
                  </Button>
                </div>
              )}
            </div>
          </Card>
        </div>

        {/* -------------------------------------------------------- Right column */}
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader title="Signed-in account" subtitle="Your administrator profile for this session." icon={User} />
            <div className="p-4 sm:p-5">
              <div className="flex items-center gap-3.5">
                <Avatar name={user?.name} size="lg" tone="blue" />
                <div className="min-w-0">
                  <p className="truncate font-display text-[16px] font-bold text-navy-900">{user?.name}</p>
                  <p className="truncate text-[12.5px] text-slate-500">{user?.email}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Badge tone="navy">{user?.role === 'admin' ? 'Administrator' : 'Staff access'}</Badge>
                    <Badge tone="teal" dot>Active</Badge>
                  </div>
                </div>
              </div>

              <dl className="mt-4 space-y-2.5 rounded-xl bg-slate-50 p-3.5 text-[12.5px]">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Title</dt>
                  <dd className="text-right font-medium text-navy-900">{user?.title || 'Team Administrator'}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Workspace</dt>
                  <dd className="truncate text-right font-medium text-navy-900">{settings.teamName}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-500">Session since</dt>
                  <dd className="text-right font-medium text-navy-900">{formatDateTime(user?.createdAt)}</dd>
                </div>
              </dl>

              <Button variant="secondary" size="md" className="mt-4 w-full" onClick={handleLogout}>
                <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
              </Button>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Backend status"
              subtitle={isLive ? 'Connected to Firebase Authentication and Cloud Firestore.' : 'Running in demo mode until Firebase is connected.'}
              icon={Cloud}
            />
            <div className="space-y-3 p-4 sm:p-5">
              {[
                {
                  icon: ShieldCheck,
                  label: 'Authentication',
                  value: isLive ? 'Firebase Auth · Email/Password' : 'Demo accounts · local session',
                  tone: isLive ? 'teal' : 'amber',
                  badge: isLive ? 'Live' : 'Demo',
                },
                {
                  icon: HardDrive,
                  label: 'Database',
                  value: isLive ? 'Cloud Firestore · live sync' : 'Browser localStorage',
                  tone: isLive ? 'teal' : 'amber',
                  badge: isLive ? 'Live' : 'Demo',
                },
                {
                  icon: Cloud,
                  label: 'Firebase project',
                  value: 'robovault-3096a',
                  tone: 'blue',
                  badge: 'Connected',
                },
              ].map(({ icon: Icon, label, value, tone, badge }) => (
                <div key={label} className="flex items-start gap-3 rounded-xl border border-slate-200/80 p-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
                    <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
                    <p className="mt-0.5 text-[13px] font-semibold text-navy-900">{value}</p>
                  </div>
                  <Badge tone={tone}>{badge}</Badge>
                </div>
              ))}

              <div className="flex items-start gap-2.5 rounded-xl bg-blue-50/70 px-3.5 py-3 text-[12.5px] leading-relaxed text-blue-900">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
                <span>
                  <strong className="font-semibold">Admin approval enforced.</strong> Deploy the included <code className="rounded bg-white/70 px-1 py-0.5 font-mono text-[11px]">firestore.rules</code> file in Firebase Console → Firestore → Rules so new participants stay pending until approved.
                </span>
              </div>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
                <Globe className="h-[18px] w-[18px]" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[13.5px] font-semibold text-navy-900">Public website</p>
                <p className="mt-0.5 text-[12.5px] leading-relaxed text-slate-500">
                  View the RoboVault landing page, features and security overview as visitors see it.
                </p>
                <Link to="/" className={buttonClasses({ variant: 'ghost', size: 'sm', className: 'mt-2 -ml-2 !text-blue-700' })}>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /> Open landing page
                </Link>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        onConfirm={confirmReset}
        title="Reset all demo data?"
        description="This replaces the entire workspace with the original seed: inventory, participants, allocations, return requests, finance records, notifications, activity logs and settings. Changes you made in this browser will be lost. Your admin session stays signed in."
        confirmLabel="Reset demo data"
        tone="danger"
      />
    </div>
  );
}
