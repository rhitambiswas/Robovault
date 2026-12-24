import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Archive,
  Boxes,
  Copy,
  Download,
  Hash,
  KeyRound,
  Layers,
  MapPin,
  Pencil,
  Printer,
  QrCode,
  RefreshCcw,
  RotateCcw,
  ShieldCheck,
  Tag,
  Wrench,
} from 'lucide-react';
import {
  Badge,
  Button,
  ConfirmDialog,
  Field,
  Input,
  Modal,
  Select,
  Textarea,
  ProgressBar,
} from '../ui';
import { useStore } from '../../lib/store';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { createItem, reissueItemQr, updateItem } from '../../lib/services';
import { itemStatus, visibleAllocations } from '../../lib/metrics';
import { labelMeta, printQrLabels, qrDataUrl, qrPayload } from '../../lib/qr';
import { StickerPreview, useLabelEntries } from './QrSticker';
import {
  STATUS_META,
  CONDITIONS,
  CONDITION_LABELS,
  conditionLabel,
  formatDate,
  formatDateShort,
  formatDateTime,
  cn,
} from '../../lib/utils';

/* --------------------------------------------------------------- QR image */

export function QrImage({ item, size = 240, className }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let alive = true;
    qrDataUrl(qrPayload(item), size * 2)
      .then((url) => {
        if (alive) setSrc(url);
      })
      .catch(() => {
        if (alive) setSrc('');
      });
    return () => {
      alive = false;
    };
  }, [item.id, item.qrSalt, size]);

  if (!src) {
    return <div className={cn('animate-pulse rounded-2xl bg-slate-100', className)} style={{ width: size, height: size }} aria-label="Generating QR code" />;
  }
  return <img src={src} alt={`QR code for ${item.name}`} width={size} height={size} className={cn('rounded-2xl bg-white', className)} />;
}

/* ------------------------------------------------------------- item form */

function formFromItem(item, defaultMinStock = 5) {
  if (!item) {
    return {
      name: '',
      category: '',
      trackingType: 'bulk',
      quantityTotal: '1',
      minStock: String(defaultMinStock ?? 5),
      unit: 'pcs',
      location: '',
      condition: 'new',
      description: '',
    };
  }
  return {
    name: item.name || '',
    category: item.category || '',
    trackingType: item.trackingType || 'bulk',
    quantityTotal: String(item.quantityTotal ?? 1),
    minStock: String(item.minStock ?? 0),
    unit: item.unit || 'pcs',
    location: item.location || '',
    condition: item.condition || 'good',
    description: item.description || '',
  };
}

export function useItemForm({ item = null, onSaved } = {}) {
  const state = useStore();
  const { user } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState(() => formFromItem(item, state.settings.defaultMinStock));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const categories = useMemo(
    () => [...new Set(state.inventory.map((i) => i.category))].sort((a, b) => a.localeCompare(b)),
    [state.inventory],
  );
  const allocated = item ? item.quantityTotal - item.quantityAvailable : 0;

  const setField = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };

  const validate = () => {
    const e = {};
    if (form.name.trim().length < 2) e.name = 'Enter an item name (at least 2 characters).';
    if (!form.category.trim()) e.category = 'Choose an existing category or type a new one.';
    if (form.trackingType === 'bulk') {
      const qty = Number(form.quantityTotal);
      if (!Number.isFinite(qty) || qty < 1 || !Number.isInteger(qty)) {
        e.quantityTotal = 'Quantity must be a whole number of at least 1.';
      } else if (item && qty < allocated) {
        e.quantityTotal = `${allocated} unit(s) are allocated, so the total cannot be lower than ${allocated}.`;
      }
      const min = Number(form.minStock);
      if (form.minStock !== '' && (!Number.isFinite(min) || min < 0)) {
        e.minStock = 'Enter 0 or a positive number.';
      }
    }
    return e;
  };

  const submit = (event) => {
    event?.preventDefault?.();
    const nextErrors = validate();
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      toast.error('Please fix the highlighted fields.');
      return;
    }
    const individual = form.trackingType === 'individual';
    const payload = {
      name: form.name.trim(),
      category: form.category.trim(),
      trackingType: form.trackingType,
      quantityTotal: individual ? 1 : Number(form.quantityTotal),
      minStock: individual ? 0 : Math.max(0, Math.floor(Number(form.minStock) || 0)),
      unit: individual ? 'unit' : form.unit.trim() || 'pcs',
      location: form.location.trim(),
      condition: form.condition,
      description: form.description.trim(),
    };
    setSaving(true);
    const result = item ? updateItem(item.id, payload, user) : createItem(payload, user);
    setSaving(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(item ? `${payload.name} updated` : `${payload.name} added to inventory`);
    onSaved?.(result.item || { ...item, ...payload });
  };

  return { form, setField, errors, categories, saving, submit, allocated, item };
}

export function ItemFormFields({ formApi }) {
  const { form, setField, errors, categories, allocated, item } = formApi;
  const individual = form.trackingType === 'individual';
  const datalistId = 'rv-category-options';

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Item name" htmlFor="item-name" required error={errors.name} className="sm:col-span-2">
          <Input
            id="item-name"
            value={form.name}
            onChange={(e) => setField('name', e.target.value)}
            placeholder="e.g. Arduino Uno R3"
            maxLength={80}
            autoComplete="off"
          />
        </Field>

        <Field label="Category" htmlFor="item-category" required error={errors.category} hint="Pick an existing category or type a new one.">
          <Input
            id="item-category"
            list={datalistId}
            value={form.category}
            onChange={(e) => setField('category', e.target.value)}
            placeholder="e.g. Sensors"
            maxLength={50}
            autoComplete="off"
          />
          <datalist id={datalistId}>
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>

        <Field label="Condition" htmlFor="item-condition">
          <Select id="item-condition" value={form.condition} onChange={(e) => setField('condition', e.target.value)}>
            {CONDITIONS.map((c) => (
              <option key={c} value={c}>{CONDITION_LABELS[c]}</option>
            ))}
          </Select>
        </Field>
      </div>

      <div>
        <p className="mb-1.5 text-[13px] font-semibold text-navy-800">Tracking method <span className="text-rose-500">*</span></p>
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Tracking method">
          {[
            { value: 'bulk', icon: Boxes, title: 'Bulk quantity', desc: 'Consumables and parts counted in stock, like sensors or servos.' },
            { value: 'individual', icon: Tag, title: 'Individual asset', desc: 'One serialised unit tracked on its own, like a LiDAR or flight controller.' },
          ].map(({ value, icon: Icon, title, desc }) => {
            const active = form.trackingType === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setField('trackingType', value)}
                className={cn(
                  'flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all',
                  active ? 'border-blue-300 bg-blue-50/60 ring-2 ring-blue-500/15' : 'border-slate-200 bg-white hover:border-slate-300',
                )}
              >
                <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', active ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-500')}>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold text-navy-900">{title}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-slate-500">{desc}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={individual ? 'Quantity (fixed for individual assets)' : 'Total quantity'}
          htmlFor="item-qty"
          required={!individual}
          error={errors.quantityTotal}
          hint={
            individual
              ? 'Individual assets are always tracked as one unit.'
              : item
                ? `${allocated} of ${item.quantityTotal} currently allocated. Available will be recalculated automatically.`
                : 'Initial available stock equals the total quantity.'
          }
        >
          <Input
            id="item-qty"
            type="number"
            inputMode="numeric"
            min="1"
            step="1"
            value={individual ? '1' : form.quantityTotal}
            onChange={(e) => setField('quantityTotal', e.target.value)}
            disabled={individual}
          />
        </Field>

        {individual ? (
          <Field label="Unit" htmlFor="item-unit-disabled">
            <Input id="item-unit-disabled" value="unit" disabled />
          </Field>
        ) : (
          <Field label="Unit" htmlFor="item-unit" hint="pcs, kits, spools, metres…">
            <Input id="item-unit" value={form.unit} onChange={(e) => setField('unit', e.target.value)} placeholder="pcs" maxLength={16} />
          </Field>
        )}

        {!individual && (
          <Field
            label="Low-stock alert threshold"
            htmlFor="item-min"
            error={errors.minStock}
            hint="You'll get an alert when available stock drops to or below this number."
          >
            <Input id="item-min" type="number" inputMode="numeric" min="0" step="1" value={form.minStock} onChange={(e) => setField('minStock', e.target.value)} />
          </Field>
        )}

        <Field label="Storage location" htmlFor="item-location" hint="Rack, bin, cabinet or shelf." className={individual ? 'sm:col-span-1' : ''}>
          <Input id="item-location" value={form.location} onChange={(e) => setField('location', e.target.value)} placeholder="e.g. Rack A · Bin 02" maxLength={60} />
        </Field>

        <Field label="Description / notes" htmlFor="item-desc" className="sm:col-span-2">
          <Textarea
            id="item-desc"
            rows={3}
            value={form.description}
            onChange={(e) => setField('description', e.target.value)}
            placeholder="What is this used for? Any handling notes?"
            maxLength={400}
          />
        </Field>
      </div>
    </div>
  );
}

export function ItemFormModal({ open, onClose, item = null }) {
  const formApi = useItemForm({ item, onSaved: onClose });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={item ? 'Edit item' : 'Add inventory item'}
      description={item ? `${item.itemCode} · changes are logged to the activity trail` : 'A signed QR label is generated automatically once saved.'}
      size="lg"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} className="w-full sm:w-auto">Cancel</Button>
          <Button onClick={formApi.submit} loading={formApi.saving} className="w-full sm:w-auto">
            {item ? 'Save changes' : 'Add item'}
          </Button>
        </div>
      }
    >
      <form onSubmit={formApi.submit} noValidate>
        <ItemFormFields formApi={formApi} />
        <button type="submit" className="hidden" tabIndex={-1} aria-hidden="true" />
      </form>
    </Modal>
  );
}

/* --------------------------------------------------------- item details */

export function ItemDetailsModal({ item, open, onClose, onEdit, onShowQr, onArchive, onRestore }) {
  const state = useStore();
  const status = itemStatus(item);
  const statusMeta = STATUS_META[status] || STATUS_META.available;
  const allocated = item.quantityTotal - item.quantityAvailable;
  const activeForItem = visibleAllocations(state.allocations, state.returnRequests)
    .filter((a) => a.itemId === item.id && !a.returnedAt)
    .sort((a, b) => new Date(a.expectedReturnAt) - new Date(b.expectedReturnAt));
  const pctAvailable = item.quantityTotal ? (item.quantityAvailable / item.quantityTotal) * 100 : 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={item.name}
      description={`${item.itemCode} · ${item.category}`}
      size="lg"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex gap-2">
            <Button variant="secondary" size="md" onClick={() => onShowQr(item)} className="flex-1 sm:flex-none">
              <QrCode className="h-4 w-4" aria-hidden="true" /> QR label
            </Button>
            {item.archived ? (
              <Button variant="outline" size="md" onClick={() => onRestore(item)} className="flex-1 sm:flex-none">
                <RotateCcw className="h-4 w-4" aria-hidden="true" /> Restore
              </Button>
            ) : (
              <Button variant="dangerSoft" size="md" onClick={() => onArchive(item)} className="flex-1 sm:flex-none">
                <Archive className="h-4 w-4" aria-hidden="true" /> Archive
              </Button>
            )}
          </div>
          <Button onClick={() => onEdit(item)} size="md" className="w-full sm:w-auto">
            <Pencil className="h-4 w-4" aria-hidden="true" /> Edit item
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={statusMeta.tone} dot>{statusMeta.label}</Badge>
          <Badge tone={item.trackingType === 'individual' ? 'violet' : 'slate'}>
            {item.trackingType === 'individual' ? 'Individual asset' : 'Bulk tracked'}
          </Badge>
          <Badge tone={item.condition === 'new' ? 'teal' : item.condition === 'needs_repair' ? 'red' : 'slate'}>
            Condition: {conditionLabel(item.condition)}
          </Badge>
        </div>

        {/* Stock card */}
        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-500">Available now</p>
              <p className="mt-1 font-display text-3xl font-extrabold leading-none tracking-tight text-navy-900">
                {item.quantityAvailable}
                <span className="ml-1.5 text-sm font-semibold text-slate-400">of {item.quantityTotal} {item.unit}</span>
              </p>
            </div>
            <QrImage item={item} size={72} className="!rounded-xl border border-slate-200" />
          </div>
          <ProgressBar value={pctAvailable} tone={status === 'out' ? 'red' : status === 'low' ? 'amber' : 'teal'} className="mt-3 h-2" />
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-white px-2 py-2.5 ring-1 ring-slate-200/70">
              <p className="font-display text-lg font-bold text-navy-900">{item.quantityTotal}</p>
              <p className="text-[11px] text-slate-500">Total</p>
            </div>
            <div className="rounded-xl bg-white px-2 py-2.5 ring-1 ring-slate-200/70">
              <p className="font-display text-lg font-bold text-blue-700">{allocated}</p>
              <p className="text-[11px] text-slate-500">Allocated</p>
            </div>
            <div className="rounded-xl bg-white px-2 py-2.5 ring-1 ring-slate-200/70">
              <p className="font-display text-lg font-bold text-teal-700">{item.quantityAvailable}</p>
              <p className="text-[11px] text-slate-500">Available</p>
            </div>
          </div>
        </div>

        {/* Facts */}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3">
          {[
            ['Storage location', item.location, MapPin],
            ['Minimum stock', item.trackingType === 'individual' ? '—' : `${item.minStock} ${item.unit}`, Layers],
            ['Item ID', item.id, Hash],
            ['Added on', formatDate(item.createdAt), null],
            ['Last updated', formatDateTime(item.updatedAt), null],
            ['Condition', conditionLabel(item.condition), Wrench],
          ].map(([label, value, Icon]) => (
            <div key={label} className="min-w-0">
              <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
                {label}
              </dt>
              <dd className="mt-1 break-words text-[13px] font-medium text-navy-900">{value}</dd>
            </div>
          ))}
        </dl>

        {item.description && (
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Description</p>
            <p className="mt-1.5 text-[13.5px] leading-relaxed text-slate-600">{item.description}</p>
          </div>
        )}

        {/* Active allocations */}
        <div>
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold text-navy-900">Currently allocated</h4>
            <span className="text-xs text-slate-500">{activeForItem.length} active</span>
          </div>
          {activeForItem.length === 0 ? (
            <div className="mt-2 rounded-xl border border-dashed border-slate-200 px-4 py-5 text-center text-[13px] text-slate-500">
              No units of this item are allocated right now.
            </div>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white">
              {activeForItem.map((a) => {
                const meta = STATUS_META[a.status] || STATUS_META.active;
                return (
                  <li key={a.id} className="flex items-center gap-3 px-3.5 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-navy-900">{a.participantName}</p>
                      <p className="text-xs text-slate-500">
                        {a.quantity} {item.unit} · due {formatDateShort(a.expectedReturnAt)}
                      </p>
                    </div>
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  );
}

/* --------------------------------------------------------------- QR modal */

export function QrCodeModal({ item, open, onClose }) {
  const state = useStore();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const liveItem = item ? state.inventory.find((i) => i.id === item.id) || item : null;
  const { entries, loading } = useLabelEntries(liveItem ? [liveItem] : []);
  const [confirmReissue, setConfirmReissue] = useState(false);
  const [reissuing, setReissuing] = useState(false);

  if (!liveItem) return null;
  const payload = qrPayload(liveItem);
  const meta = labelMeta(liveItem);
  const entry = entries[0];

  const download = async () => {
    try {
      const url = await qrDataUrl(payload, 720);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${liveItem.itemCode}-${liveItem.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-qr.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast.success('QR code downloaded as PNG');
    } catch {
      toast.error('Could not generate the QR image.');
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(payload);
      toast.success('QR token copied');
    } catch {
      toast.error('Clipboard is unavailable in this browser.');
    }
  };

  const printOne = async () => {
    try {
      await printQrLabels([liveItem], state.settings);
      toast.success('Sticker sent to the print dialog');
    } catch {
      toast.error('Could not prepare the sticker.');
    }
  };

  const reissue = () => {
    setReissuing(true);
    const res = reissueItemQr(liveItem.id, user);
    setReissuing(false);
    setConfirmReissue(false);
    if (res.ok) {
      toast.success('QR label reissued — every earlier sticker for this item is now revoked');
    } else {
      toast.error(res.error);
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Secure QR sticker"
        description={`${liveItem.name} · ${liveItem.itemCode}`}
        size="md"
      >
        <div className="rounded-2xl border border-slate-200 bg-slate-100/70 p-3 sm:p-4">
          {loading || !entry ? (
            <div className="flex flex-col items-center justify-center gap-2.5 py-10 text-center">
              <span className="h-7 w-7 animate-spin rounded-full border-[3px] border-blue-200 border-t-blue-600" aria-hidden="true" />
              <p className="text-xs text-slate-500">Generating signed QR sticker…</p>
            </div>
          ) : (
            <StickerPreview entry={entry} />
          )}
          <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
            <Badge tone="blue" dot>30 mm high</Badge>
            <Badge tone="teal" dot>Auto-width</Badge>
            <Badge tone="violet">Signed · tamper-evident</Badge>
          </div>
        </div>

        <dl className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="min-w-0 rounded-xl border border-teal-200/70 bg-teal-50/50 px-3.5 py-3">
            <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-teal-700">
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" /> Backup key
            </dt>
            <dd className="mt-1 font-mono text-[15px] font-bold tracking-wide text-navy-900">{meta.recoveryKey}</dd>
            <dd className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">
              Printed on the sticker. Type it in QR Scanner if the QR is scratched or damaged.
            </dd>
          </div>
          <div className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3">
            <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Seal ID
            </dt>
            <dd className="mt-1 font-mono text-[15px] font-bold tracking-wide text-navy-900">{meta.sealId}</dd>
            <dd className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">
              Shown after every valid scan so you can confirm the sticker matches this item record.
            </dd>
          </div>
        </dl>

        <div className="mt-3 flex w-full items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">
          <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-slate-600">{payload}</code>
          <button
            type="button"
            onClick={copy}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-white hover:text-navy-900"
            aria-label="Copy QR token"
          >
            <Copy className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2 min-[420px]:grid-cols-3">
          <Button variant="secondary" onClick={download}>
            <Download className="h-4 w-4" aria-hidden="true" /> PNG
          </Button>
          <Button variant="secondary" onClick={printOne}>
            <Printer className="h-4 w-4" aria-hidden="true" /> Print sticker
          </Button>
          <Button
            onClick={() => {
              onClose();
              navigate(`/admin/labels?items=${liveItem.id}`);
            }}
          >
            <Layers className="h-4 w-4" aria-hidden="true" /> Label sheet
          </Button>
        </div>

        <div className="mt-4 flex flex-col gap-2.5 rounded-xl border border-amber-200/70 bg-amber-50/60 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[12px] leading-relaxed text-amber-900">
            <span className="font-semibold">Sticker copied or damaged?</span> Reissuing rotates this item&rsquo;s secret salt. Every sticker printed before the reissue stops verifying.
          </p>
          <Button variant="outline" size="sm" onClick={() => setConfirmReissue(true)} className="shrink-0">
            <RefreshCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reissue QR
          </Button>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmReissue}
        onClose={() => setConfirmReissue(false)}
        onConfirm={reissue}
        loading={reissuing}
        tone="danger"
        title={`Reissue the QR label for ${liveItem.name}?`}
        description="All stickers printed before this moment will fail verification — including the old backup key. Print and stick the new label on the item right away."
        confirmLabel="Reissue label"
      />
    </>
  );
}
