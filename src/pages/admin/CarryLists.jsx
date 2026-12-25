import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  Circle,
  Flashlight,
  FlashlightOff,
  Keyboard,
  Loader2,
  MapPin,
  Minus,
  Package,
  PackageCheck,
  Pencil,
  Plus,
  QrCode,
  RotateCcw,
  ScanLine,
  SwitchCamera,
  Trash2,
  Trophy,
  Truck,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  ProgressBar,
  SearchInput,
  Select,
  Textarea,
} from '../../components/ui';
import CameraErrorCard from '../../components/inventory/CameraErrorCard';
import { useQrScanner } from '../../hooks/useQrScanner';
import { playScanSound, unlockAudio, vibratePattern } from '../../components/bags/BagScanFeedback';
import { getState, useStore } from '../../lib/store';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  addCarryItem,
  createCarryList,
  deleteCarryList,
  packCarryItem,
  removeCarryItem,
  unpackCarryItem,
  updateCarryItemQty,
  updateCarryList,
} from '../../lib/services';
import { carryListStats } from '../../lib/metrics';
import { manualLookup, verifyQrPayload } from '../../lib/qr';
import { EVENT_NAMES, eventTone } from '../../lib/events';
import { cn, formatDate, formatDateShort, formatDateTime, relativeTime, toInputDate } from '../../lib/utils';

const STATUS_BADGE = {
  packing: { tone: 'amber', label: 'Packing' },
  ready: { tone: 'teal', label: 'All Packed · Ready' },
  dispatched: { tone: 'blue', label: 'Dispatched' },
};

function vibrate(pattern, type = 'error') {
  try {
    playScanSound(type);
    vibratePattern(type);
  } catch {
    /* feedback unavailable */
  }
}

/* ----------------------------------------------------- Create / Edit modal */

function CarryListFormModal({ existing, onClose, onSaved }) {
  const { user } = useAuth();
  const toast = useToast();
  const isEdit = Boolean(existing);
  const [form, setForm] = useState({
    title: existing?.title || '',
    event: existing?.event || EVENT_NAMES[0] || '',
    customEvent: '',
    collegeName: existing?.collegeName || '',
    collegeLocation: existing?.collegeLocation || '',
    eventDate: existing?.eventDate ? toInputDate(existing.eventDate) : '',
    notes: existing?.notes || '',
  });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const isCustomEvent = form.event === '__custom__';
  const resolvedEvent = isCustomEvent ? form.customEvent.trim() : form.event.trim();

  const set = (key, val) => {
    setForm((f) => ({ ...f, [key]: val }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const submit = (e) => {
    e?.preventDefault?.();
    const next = {};
    if (!resolvedEvent) next.event = 'Select or enter an event name.';
    if (form.collegeName.trim().length < 2) next.collegeName = 'Enter the college or venue name.';
    if (form.collegeLocation.trim().length < 2) next.collegeLocation = 'Enter the college location.';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    const payload = {
      title: form.title.trim(),
      event: resolvedEvent,
      collegeName: form.collegeName.trim(),
      collegeLocation: form.collegeLocation.trim(),
      eventDate: form.eventDate ? `${form.eventDate}T12:00:00` : '',
      notes: form.notes.trim(),
    };
    const res = isEdit ? updateCarryList(existing.id, payload, user) : createCarryList(payload, user);
    setSaving(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(isEdit ? 'Carry list updated' : 'Carry list created');
    onSaved?.(res.list);
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={isEdit ? 'Edit carry list' : 'New carry list'}
      description="Choose the event, participating college, and location. You can pick items and scan QR stickers right after."
      size="md"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button onClick={submit} loading={saving} className="w-full sm:w-auto">
            {isEdit ? 'Save changes' : 'Create carry list'}
          </Button>
        </div>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Event" htmlFor="cl-event" required error={errors.event}>
          <Select id="cl-event" value={form.event} onChange={(e) => set('event', e.target.value)}>
            <option value="" disabled>
              Select an event…
            </option>
            {existing?.event && !EVENT_NAMES.includes(existing.event) && (
              <option value={existing.event}>{existing.event}</option>
            )}
            {EVENT_NAMES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
            <option value="__custom__">Other (custom event)…</option>
          </Select>
        </Field>

        {isCustomEvent && (
          <Field label="Custom event name" htmlFor="cl-custom-event" required>
            <Input
              id="cl-custom-event"
              value={form.customEvent}
              onChange={(e) => set('customEvent', e.target.value)}
              placeholder="e.g. TechFest RoboMaze"
              maxLength={60}
            />
          </Field>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="College / venue name" htmlFor="cl-college" required error={errors.collegeName}>
            <Input
              id="cl-college"
              icon={Building2}
              value={form.collegeName}
              onChange={(e) => set('collegeName', e.target.value)}
              placeholder="e.g. IIT Kharagpur"
              maxLength={80}
            />
          </Field>

          <Field label="College location" htmlFor="cl-location" required error={errors.collegeLocation}>
            <Input
              id="cl-location"
              icon={MapPin}
              value={form.collegeLocation}
              onChange={(e) => set('collegeLocation', e.target.value)}
              placeholder="e.g. Kharagpur, West Bengal"
              maxLength={100}
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="List name (optional)" htmlFor="cl-title" hint="Defaults to Event — College.">
            <Input
              id="cl-title"
              value={form.title}
              onChange={(e) => set('title', e.target.value)}
              placeholder="e.g. Finals Travel Kit"
              maxLength={80}
            />
          </Field>
          <Field label="Event date (optional)" htmlFor="cl-date">
            <Input id="cl-date" type="date" value={form.eventDate} onChange={(e) => set('eventDate', e.target.value)} />
          </Field>
        </div>

        <Field label="Packing notes (optional)" htmlFor="cl-notes">
          <Textarea
            id="cl-notes"
            rows={2}
            value={form.notes}
            onChange={(e) => set('notes', e.target.value)}
            placeholder="Special handling instructions, battery safety bag reminders, reporting time…"
            maxLength={300}
          />
        </Field>
      </form>
    </Modal>
  );
}

/* ----------------------------------------------------- QR Packing Scanner */

function PackingScanner({ list, user, onClose }) {
  const toast = useToast();
  const [scanResult, setScanResult] = useState(null); // { tone, title, message, item, unitCode, canAdd }
  const [manual, setManual] = useState('');
  const [manualError, setManualError] = useState('');
  const lastScanRef = useRef({ key: '', at: 0 });
  const stats = carryListStats(list);

  const processItem = useCallback(
    (item, unitCode = null) => {
      const res = packCarryItem(list.id, item.id, { quantity: 1, unitCode }, user);
      if (res.notInList) {
        vibrate([30, 50, 30], 'error');
        setScanResult({
          tone: 'red',
          title: 'Not on this carry list',
          message: `${item.name} (${item.itemCode}) is not listed for ${list.event} at ${list.collegeName}.`,
          item,
          unitCode,
          canAdd: true,
        });
        return;
      }
      if (res.duplicateUnit) {
        vibrate([25, 30, 25], 'duplicate');
        setScanResult({
          tone: 'amber',
          title: 'Unit already packed',
          message: `${item.name} (${unitCode}) was already scanned and packed (${res.entry.packedQty}/${res.entry.quantity}).`,
          item,
          unitCode,
        });
        return;
      }
      if (res.alreadyPacked) {
        vibrate([25, 30, 25], 'duplicate');
        setScanResult({
          tone: 'amber',
          title: 'Already fully packed',
          message: `${item.name} already has all ${res.entry.quantity} ${item.unit} marked as packed.`,
          item,
          unitCode,
        });
        return;
      }
      if (!res.ok) {
        setScanResult({
          tone: 'red',
          title: 'Could not pack item',
          message: res.error,
          item,
        });
        return;
      }

      vibrate(80, 'success');
      const isComplete = res.entry.packedQty >= res.entry.quantity;
      toast.success(
        isComplete
          ? `${item.name} fully packed (${res.entry.packedQty}/${res.entry.quantity})`
          : `Packed ${item.name} (${res.entry.packedQty}/${res.entry.quantity})`,
      );
      setScanResult({
        tone: 'teal',
        title: isComplete ? 'Packed!' : 'Unit packed!',
        message: `${item.name}${unitCode ? ` (${unitCode})` : ''} — ${res.entry.packedQty} of ${res.entry.quantity} ${item.unit} packed.${res.allPacked ? ' Entire carry list is now ready!' : ''}`,
        item,
        unitCode,
      });
    },
    [list.id, list.event, list.collegeName, user, toast],
  );

  const handleDetected = useCallback(
    (text) => {
      const current = getState();
      const res = verifyQrPayload(
        text,
        (id) => current.inventory.find((i) => i.id === id),
        { deletedItems: current.deletedItems },
      );
      const now = Date.now();
      const key = res.ok ? `${res.item.id}:${res.unitCode || 'base'}` : text;
      if (lastScanRef.current.key === key && now - lastScanRef.current.at < 2000) return;
      lastScanRef.current = { key, at: now };

      if (!res.ok) {
        vibrate([30, 40, 30], 'error');
        if (res.status === 'deleted_item') {
          setScanResult({
            tone: 'red',
            title: 'Item removed from inventory',
            message: `${res.itemName} (${res.itemCode}) was deleted on ${res.deletedAt ? formatDateTime(res.deletedAt) : 'Unknown date'}${res.deletedBy ? ` by ${res.deletedBy}` : ''}.`,
          });
          return;
        }
        setScanResult({ tone: 'red', title: 'Invalid QR code', message: res.reason });
        return;
      }
      processItem(res.item, res.unitCode || null);
    },
    [processItem],
  );

  const scanner = useQrScanner({ onDetected: handleDetected });
  const { videoRef, status, error, start, stop, switchCamera, torchSupported, torchOn, toggleTorch, facing } = scanner;

  useEffect(() => {
    unlockAudio();
    start();
    return () => stop();
  }, [start, stop]);

  const onManualSubmit = (e) => {
    e.preventDefault();
    setManualError('');
    const found = manualLookup(manual, getState());
    if (!found) {
      setManualError('No item matched that code, item name, or backup key.');
      return;
    }
    processItem(found.item, found.unit ? `U${String(found.unit).padStart(3, '0')}` : null);
    setManual('');
  };

  const addAndPack = () => {
    if (!scanResult?.item) return;
    const item = scanResult.item;
    const addRes = addCarryItem(list.id, { itemId: item.id, quantity: 1 }, user);
    if (!addRes.ok) {
      toast.error(addRes.error);
      return;
    }
    packCarryItem(list.id, item.id, { quantity: 1, unitCode: scanResult.unitCode || null }, user);
    toast.success(`${item.name} added to list and marked packed`);
    setScanResult({
      tone: 'teal',
      title: 'Added & packed!',
      message: `${item.name} was added to ${list.title} and marked as packed.`,
      item,
    });
  };

  return (
    <Card className="overflow-hidden border-blue-200 bg-blue-50/20">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-100 bg-white px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
            <ScanLine className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h3 className="font-display text-sm font-bold text-navy-900 sm:text-[15px]">QR Packing Scanner</h3>
            <p className="text-xs text-slate-500">
              {stats.packedTypes}/{stats.totalTypes} items packed · {stats.packedUnits}/{stats.totalUnits} units packed
            </p>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={onClose}>
          Close scanner
        </Button>
      </div>

      <div className="grid gap-4 p-4 lg:grid-cols-[1.05fr_1fr] lg:p-5">
        {/* Camera box */}
        <div className="space-y-3">
          {status === 'error' ? (
            <CameraErrorCard error={error} onRetry={start} />
          ) : (
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-navy-950">
              <video ref={videoRef} playsInline muted autoPlay className="h-full w-full object-cover" />
              {status === 'starting' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-navy-950/80 text-white">
                  <Loader2 className="h-6 w-6 animate-spin text-blue-400" aria-hidden="true" />
                  <p className="text-xs font-medium text-navy-200">Starting camera…</p>
                </div>
              )}
              {status === 'running' && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="h-48 w-48 rounded-2xl border-2 border-teal-300/90 shadow-[0_0_0_9999px_rgba(11,27,58,0.35)]" />
                </div>
              )}
              <div className="absolute bottom-3 right-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!torchSupported) {
                      toast.info('Flashlight is not available on this camera or browser. Use a mobile rear camera over HTTPS for torch support.');
                      return;
                    }
                    toggleTorch();
                  }}
                  aria-pressed={torchOn}
                  aria-label={torchOn ? 'Turn off flashlight' : 'Turn on flashlight'}
                  title={torchSupported ? (torchOn ? 'Turn off flashlight' : 'Turn on flashlight') : 'Flashlight (requires supported mobile camera)'}
                  className={cn(
                    'flex h-10 w-10 items-center justify-center rounded-xl backdrop-blur transition',
                    torchOn
                      ? 'bg-amber-400 text-navy-900 shadow-lg shadow-amber-400/40'
                      : torchSupported
                        ? 'bg-navy-950/75 text-white hover:bg-navy-900'
                        : 'bg-navy-950/55 text-white/60 hover:bg-navy-900',
                  )}
                >
                  {torchOn ? <Flashlight className="h-4 w-4" /> : <FlashlightOff className="h-4 w-4" />}
                </button>
                <button
                  type="button"
                  onClick={switchCamera}
                  aria-label={`Switch camera (current: ${facing})`}
                  className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-950/75 text-white backdrop-blur transition hover:bg-navy-900"
                >
                  <SwitchCamera className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {/* Manual fallback */}
          <form onSubmit={onManualSubmit} className="flex gap-2">
            <div className="min-w-0 flex-1">
              <Input
                icon={Keyboard}
                value={manual}
                onChange={(e) => {
                  setManual(e.target.value);
                  if (manualError) setManualError('');
                }}
                placeholder="Item code (RV-1001) or backup key…"
              />
            </div>
            <Button type="submit" size="md">
              Pack
            </Button>
          </form>
          {manualError && <p className="text-xs font-medium text-rose-600">{manualError}</p>}
        </div>

        {/* Live status panel */}
        <div className="flex flex-col gap-3">
          {scanResult ? (
            <div
              className={cn(
                'rounded-2xl border p-4',
                scanResult.tone === 'teal' && 'border-teal-200 bg-teal-50/80 text-teal-950',
                scanResult.tone === 'amber' && 'border-amber-200 bg-amber-50/80 text-amber-950',
                scanResult.tone === 'red' && 'border-rose-200 bg-rose-50/80 text-rose-950',
              )}
            >
              <div className="flex items-start gap-3">
                <span
                  className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl',
                    scanResult.tone === 'teal' && 'bg-teal-100 text-teal-700',
                    scanResult.tone === 'amber' && 'bg-amber-100 text-amber-700',
                    scanResult.tone === 'red' && 'bg-rose-100 text-rose-700',
                  )}
                >
                  {scanResult.tone === 'teal' ? (
                    <CheckCircle2 className="h-5 w-5" />
                  ) : (
                    <AlertTriangle className="h-5 w-5" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-display text-base font-bold">{scanResult.title}</p>
                  <p className="mt-0.5 text-[13px] leading-relaxed">{scanResult.message}</p>
                  {scanResult.canAdd && (
                    <Button size="sm" variant="teal" className="mt-3" onClick={addAndPack}>
                      <Plus className="h-3.5 w-3.5" /> Add to list &amp; mark packed
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-8 text-center">
              <QrCode className="h-8 w-8 text-slate-400" aria-hidden="true" />
              <p className="mt-2 text-sm font-semibold text-navy-900">Ready to scan</p>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500">
                Point the camera at an item QR sticker (or enter its code / backup key) to mark it packed.
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3 text-center">
              <p className="font-display text-2xl font-extrabold text-teal-800">{stats.packedTypes}</p>
              <p className="text-[11.5px] font-semibold text-teal-700">Packed items</p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-center">
              <p className="font-display text-2xl font-extrabold text-amber-800">{stats.unpackedTypes}</p>
              <p className="text-[11.5px] font-semibold text-amber-700">Not packed</p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-navy-900">Overall packing progress</span>
              <span className="font-bold text-blue-700">{stats.percent}%</span>
            </div>
            <ProgressBar
              value={stats.percent}
              tone={stats.isComplete ? 'teal' : 'blue'}
              className="mt-2"
            />
          </div>
        </div>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------- Page */

export default function CarryLists() {
  const state = useStore();
  const { user } = useAuth();
  const toast = useToast();
  const lists = state.carryLists || [];

  const [selectedId, setSelectedId] = useState(() => lists[0]?.id || null);
  const [search, setSearch] = useState('');
  const [itemFilter, setItemFilter] = useState('all'); // all | unpacked | packed
  const [scannerOpen, setScannerOpen] = useState(false);
  const [formState, setFormState] = useState(null); // { existing: null | list }
  const [deleteTarget, setDeleteTarget] = useState(null);

  // Add-item bar state
  const [pickItemId, setPickItemId] = useState('');
  const [pickQty, setPickQty] = useState(1);

  const selected = useMemo(() => {
    if (!selectedId) return lists[0] || null;
    return lists.find((l) => l.id === selectedId) || lists[0] || null;
  }, [lists, selectedId]);

  useEffect(() => {
    if (selected && selected.id !== selectedId) setSelectedId(selected.id);
  }, [selected, selectedId]);

  const filteredLists = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return lists;
    return lists.filter((l) =>
      `${l.title} ${l.event} ${l.collegeName} ${l.collegeLocation}`.toLowerCase().includes(term),
    );
  }, [lists, search]);

  const activeInventory = useMemo(
    () => state.inventory.filter((i) => !i.archived).sort((a, b) => a.name.localeCompare(b.name)),
    [state.inventory],
  );

  const selectedStats = selected ? carryListStats(selected) : null;

  const visibleItems = useMemo(() => {
    if (!selected) return [];
    const items = selected.items || [];
    if (itemFilter === 'packed') return items.filter((i) => (Number(i.packedQty) || 0) >= i.quantity);
    if (itemFilter === 'unpacked') return items.filter((i) => (Number(i.packedQty) || 0) < i.quantity);
    return items;
  }, [selected, itemFilter]);

  const handleAddItem = (e) => {
    e.preventDefault();
    if (!selected || !pickItemId) return;
    const res = addCarryItem(selected.id, { itemId: pickItemId, quantity: pickQty }, user);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success('Item added to carry list');
    setPickItemId('');
    setPickQty(1);
  };

  const handleStatusChange = (status) => {
    if (!selected) return;
    const res = updateCarryList(selected.id, { status }, user);
    if (res.ok) toast.success(`Status updated to ${STATUS_BADGE[status]?.label || status}`);
    else toast.error(res.error);
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const res = deleteCarryList(deleteTarget.id, user);
    if (res.ok) {
      toast.success('Carry list deleted');
      if (selectedId === deleteTarget.id) setSelectedId(null);
    } else {
      toast.error(res.error);
    }
    setDeleteTarget(null);
    setScannerOpen(false);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Things to Carry"
        subtitle="Build event packing lists with college & venue details, then scan QR labels to check what is packed or still missing."
        actions={
          <Button size="md" onClick={() => setFormState({ existing: null })}>
            <Plus className="h-4 w-4" aria-hidden="true" /> New carry list
          </Button>
        }
      />

      {lists.length === 0 ? (
        <Card>
          <EmptyState
            icon={PackageCheck}
            title="No carry lists yet"
            description="Create a carry list for an upcoming event, choose the college and location, add the equipment to carry, and scan QR codes while packing."
            action={
              <Button size="md" onClick={() => setFormState({ existing: null })}>
                <Plus className="h-4 w-4" aria-hidden="true" /> Create first carry list
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[340px_minmax(0,1fr)]">
          {/* -------------------------------------------------- List column */}
          <div className="space-y-3">
            <SearchInput value={search} onChange={setSearch} placeholder="Search event, college, location…" />

            <div className="space-y-2.5">
              {filteredLists.map((list) => {
                const st = carryListStats(list);
                const active = selected?.id === list.id;
                const badge = STATUS_BADGE[list.status] || STATUS_BADGE.packing;
                return (
                  <button
                    key={list.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(list.id);
                      setScannerOpen(false);
                    }}
                    className={cn(
                      'w-full rounded-2xl border p-4 text-left transition-all',
                      active
                        ? 'border-blue-300 bg-blue-50/60 shadow-soft ring-2 ring-blue-500/15'
                        : 'border-slate-200/80 bg-white hover:border-slate-300',
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <Badge tone={eventTone(list.event)} dot>
                        {list.event}
                      </Badge>
                      <Badge tone={badge.tone}>{badge.label}</Badge>
                    </div>
                    <h3 className="mt-2.5 font-display text-[15px] font-bold leading-snug text-navy-900">
                      {list.title}
                    </h3>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                      <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                      <span className="truncate font-medium">{list.collegeName}</span>
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                      <span className="truncate">{list.collegeLocation}</span>
                    </p>
                    <div className="mt-3">
                      <div className="flex items-center justify-between text-[11.5px]">
                        <span className="text-slate-500">
                          {st.packedTypes}/{st.totalTypes} packed
                        </span>
                        <span className={cn('font-bold', st.isComplete ? 'text-teal-700' : 'text-navy-900')}>
                          {st.percent}%
                        </span>
                      </div>
                      <ProgressBar value={st.percent} tone={st.isComplete ? 'teal' : 'blue'} className="mt-1.5" />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ------------------------------------------------ Detail column */}
          {selected && (
            <div className="min-w-0 space-y-4">
              <Card className="p-4 sm:p-5">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={eventTone(selected.event)} dot>
                        <Trophy className="mr-1 h-3 w-3" aria-hidden="true" />
                        {selected.event}
                      </Badge>
                      <Badge tone={(STATUS_BADGE[selected.status] || STATUS_BADGE.packing).tone}>
                        {(STATUS_BADGE[selected.status] || STATUS_BADGE.packing).label}
                      </Badge>
                    </div>
                    <h2 className="mt-2.5 font-display text-xl font-extrabold tracking-tight text-navy-900 sm:text-2xl">
                      {selected.title}
                    </h2>
                    <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-slate-600">
                      <span className="inline-flex items-center gap-1.5 font-medium text-navy-800">
                        <Building2 className="h-4 w-4 text-blue-600" aria-hidden="true" />
                        {selected.collegeName}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="h-4 w-4 text-teal-600" aria-hidden="true" />
                        {selected.collegeLocation}
                      </span>
                      {selected.eventDate && (
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarDays className="h-4 w-4 text-slate-400" aria-hidden="true" />
                          {formatDate(selected.eventDate)}
                        </span>
                      )}
                    </div>
                    {selected.notes && (
                      <p className="mt-2.5 rounded-xl bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
                        {selected.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button
                      variant={scannerOpen ? 'secondary' : 'primary'}
                      size="md"
                      onClick={() => setScannerOpen((v) => !v)}
                    >
                      <ScanLine className="h-4 w-4" aria-hidden="true" />
                      {scannerOpen ? 'Hide scanner' : 'Scan QR to pack'}
                    </Button>
                    <Button
                      variant="secondary"
                      size="icon"
                      onClick={() => setFormState({ existing: selected })}
                      aria-label="Edit carry list"
                      title="Edit carry list"
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="dangerSoft"
                      size="icon"
                      onClick={() => setDeleteTarget(selected)}
                      aria-label="Delete carry list"
                      title="Delete carry list"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {/* Progress summary */}
                <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl bg-slate-50 p-3 text-center">
                    <p className="font-display text-xl font-extrabold text-navy-900">{selectedStats.totalTypes}</p>
                    <p className="text-[11px] text-slate-500">Item types</p>
                  </div>
                  <div className="rounded-xl bg-teal-50 p-3 text-center">
                    <p className="font-display text-xl font-extrabold text-teal-800">{selectedStats.packedTypes}</p>
                    <p className="text-[11px] font-medium text-teal-700">Packed</p>
                  </div>
                  <div className="rounded-xl bg-amber-50 p-3 text-center">
                    <p className="font-display text-xl font-extrabold text-amber-800">{selectedStats.unpackedTypes}</p>
                    <p className="text-[11px] font-medium text-amber-700">Not packed</p>
                  </div>
                  <div className="rounded-xl bg-blue-50 p-3 text-center">
                    <p className="font-display text-xl font-extrabold text-blue-800">{selectedStats.percent}%</p>
                    <p className="text-[11px] font-medium text-blue-700">
                      {selectedStats.packedUnits}/{selectedStats.totalUnits} units
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <Truck className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    <span>Trip status:</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(STATUS_BADGE).map(([key, meta]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleStatusChange(key)}
                        className={cn(
                          'min-h-[34px] rounded-full border px-3 text-xs font-semibold transition',
                          selected.status === key
                            ? 'border-blue-300 bg-blue-50 text-blue-700'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
                        )}
                      >
                        {meta.label}
                      </button>
                    ))}
                  </div>
                </div>
              </Card>

              {scannerOpen && (
                <PackingScanner list={selected} user={user} onClose={() => setScannerOpen(false)} />
              )}

              {/* Add item bar */}
              <Card className="p-4">
                <form onSubmit={handleAddItem} className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_110px_auto]">
                  <Select
                    aria-label="Choose inventory item to add"
                    value={pickItemId}
                    onChange={(e) => setPickItemId(e.target.value)}
                  >
                    <option value="">Select an inventory item to carry…</option>
                    {activeInventory.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.name} ({it.itemCode}) · {it.quantityAvailable} avail
                      </option>
                    ))}
                  </Select>
                  <Input
                    type="number"
                    min="1"
                    inputMode="numeric"
                    aria-label="Quantity to carry"
                    value={pickQty}
                    onChange={(e) => setPickQty(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                  />
                  <Button type="submit" disabled={!pickItemId}>
                    <Plus className="h-4 w-4" aria-hidden="true" /> Add item
                  </Button>
                </form>
              </Card>

              {/* Checklist */}
              <Card>
                <CardHeader
                  title="Packing checklist"
                  subtitle="Green items are packed. Amber items still need to be packed or scanned."
                  icon={PackageCheck}
                  action={
                    <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
                      {[
                        ['all', `All (${selectedStats.totalTypes})`],
                        ['unpacked', `Not packed (${selectedStats.unpackedTypes})`],
                        ['packed', `Packed (${selectedStats.packedTypes})`],
                      ].map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setItemFilter(key)}
                          className={cn(
                            'rounded-lg px-2.5 py-1.5 text-[11.5px] font-semibold transition',
                            itemFilter === key
                              ? 'bg-white text-navy-900 shadow-soft'
                              : 'text-slate-500 hover:text-navy-800',
                          )}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  }
                />

                {visibleItems.length === 0 ? (
                  <EmptyState
                    icon={Package}
                    title={
                      (selected.items || []).length === 0
                        ? 'No items selected yet'
                        : itemFilter === 'packed'
                          ? 'Nothing packed yet'
                          : 'Everything is packed!'
                    }
                    description={
                      (selected.items || []).length === 0
                        ? 'Use the picker above to choose equipment to carry for this event.'
                        : itemFilter === 'packed'
                          ? 'Scan an item QR code or click Pack to start checking items off.'
                          : 'All items in this carry list are packed and ready to go.'
                    }
                    className="py-10"
                  />
                ) : (
                  <ul className="divide-y divide-slate-100 px-4 pb-3 pt-2 sm:px-5">
                    {visibleItems.map((entry) => {
                      const packedQty = Number(entry.packedQty) || 0;
                      const isPacked = packedQty >= entry.quantity;
                      return (
                        <li
                          key={entry.itemId}
                          className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="flex min-w-0 items-start gap-3">
                            <span
                              className={cn(
                                'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                                isPacked ? 'bg-teal-50 text-teal-600' : 'bg-amber-50 text-amber-600',
                              )}
                            >
                              {isPacked ? <CheckCircle2 className="h-5 w-5" /> : <Circle className="h-5 w-5" />}
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="truncate text-[14px] font-semibold text-navy-900">
                                  {entry.itemName}
                                </p>
                                <Badge tone={isPacked ? 'teal' : 'amber'}>
                                  {isPacked ? 'Packed' : 'Not packed'}
                                </Badge>
                              </div>
                              <p className="mt-0.5 text-xs text-slate-500">
                                {entry.itemCode} ·{' '}
                                <span className="font-semibold text-navy-800">
                                  {packedQty} / {entry.quantity} {entry.unit}
                                </span>
                                {entry.packedAt ? ` · packed ${relativeTime(entry.packedAt)}` : ''}
                                {entry.packedBy ? ` by ${entry.packedBy}` : ''}
                              </p>
                              {Array.isArray(entry.packedUnits) && entry.packedUnits.length > 0 && (
                                <div className="mt-1.5 flex flex-wrap gap-1">
                                  {entry.packedUnits.map((u) => (
                                    <span
                                      key={u}
                                      className="rounded-md bg-blue-50 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-blue-700"
                                    >
                                      {u}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
                            {/* Adjust target qty */}
                            <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                              <button
                                type="button"
                                onClick={() =>
                                  updateCarryItemQty(selected.id, entry.itemId, Math.max(1, entry.quantity - 1), user)
                                }
                                className="flex h-7 w-7 items-center justify-center rounded-md text-slate-600 hover:bg-white"
                                aria-label="Decrease required quantity"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="min-w-[28px] text-center text-xs font-bold text-navy-900">
                                {entry.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateCarryItemQty(selected.id, entry.itemId, entry.quantity + 1, user)
                                }
                                className="flex h-7 w-7 items-center justify-center rounded-md text-slate-600 hover:bg-white"
                                aria-label="Increase required quantity"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>

                            {isPacked ? (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => unpackCarryItem(selected.id, entry.itemId, user)}
                              >
                                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Unpack
                              </Button>
                            ) : (
                              <>
                                {entry.quantity > 1 && (
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => packCarryItem(selected.id, entry.itemId, { quantity: 1 }, user)}
                                  >
                                    +1
                                  </Button>
                                )}
                                <Button
                                  variant="teal"
                                  size="sm"
                                  onClick={() =>
                                    packCarryItem(
                                      selected.id,
                                      entry.itemId,
                                      { quantity: entry.quantity, setExact: true },
                                      user,
                                    )
                                  }
                                >
                                  <Check className="h-3.5 w-3.5" aria-hidden="true" /> Pack all
                                </Button>
                              </>
                            )}

                            <button
                              type="button"
                              onClick={() => removeCarryItem(selected.id, entry.itemId, user)}
                              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                              aria-label={`Remove ${entry.itemName}`}
                              title="Remove from list"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>
            </div>
          )}
        </div>
      )}

      {formState && (
        <CarryListFormModal
          existing={formState.existing}
          onClose={() => setFormState(null)}
          onSaved={(list) => setSelectedId(list.id)}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        tone="danger"
        title={deleteTarget ? `Delete "${deleteTarget.title}"?` : ''}
        description="This removes the event carry list and its packing progress. Inventory stock counts are not affected."
        confirmLabel="Delete carry list"
      />
    </div>
  );
}
