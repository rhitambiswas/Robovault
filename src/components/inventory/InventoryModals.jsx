import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  Boxes,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  Hash,
  KeyRound,
  Layers,
  MapPin,
  Pencil,
  Printer,
  QrCode,
  RefreshCcw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Tag,
  Trash2,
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
import {
  createItem,
  damageRemoveItem,
  deleteItem,
  isOutsideRecipient,
  reissueItemQr,
  updateItem,
} from '../../lib/services';
import { useQrScanner } from '../../hooks/useQrScanner';
import { playScanSound, unlockAudio, vibratePattern } from '../bags/BagScanFeedback';
import { activeAllocationsFor, itemStatus, visibleAllocations } from '../../lib/metrics';
import {
  labelMeta,
  manualLookup,
  printQrLabels,
  qrDataUrl,
  qrPayload,
  unitLabelLimit,
  verifyQrPayload,
} from '../../lib/qr';
import { compressImageFile } from '../../lib/images';
import { deleteItemImage, isItemImageStorageReady, uploadItemImage } from '../../lib/itemImages';
import { StickerPreview, useLabelEntries } from './QrSticker';
import { ItemPhotoField } from './ItemPhotoField';
import { ItemImage } from './ItemImage';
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
      itemCode: '',
      name: '',
      category: '',
      trackingType: 'bulk',
      quantityTotal: '1',
      minStock: String(defaultMinStock ?? 5),
      unit: 'pcs',
      location: '',
      condition: 'new',
      weight: '',
      weightUnit: 'g',
      description: '',
    };
  }
  return {
    itemCode: item.itemCode || '',
    name: item.name || '',
    category: item.category || '',
    trackingType: item.trackingType || 'bulk',
    quantityTotal: String(item.quantityTotal ?? 1),
    minStock: String(item.minStock ?? 0),
    unit: item.unit || 'pcs',
    location: item.location || '',
    condition: item.condition || 'good',
    weight: item.weight !== undefined && item.weight !== null ? String(item.weight) : '',
    weightUnit: item.weightUnit === 'kg' ? 'kg' : 'g',
    description: item.description || '',
  };
}

export function useItemForm({ item = null, onSaved } = {}) {
  const state = useStore();
  const { user } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState(() => {
    const base = formFromItem(item, state.settings.defaultMinStock);
    if (!item && !base.itemCode) {
      const max = state.inventory.reduce((m, it) => {
        const n = Number(String(it.itemCode || '').replace(/\D/g, ''));
        return Number.isFinite(n) ? Math.max(m, n) : m;
      }, 1000);
      base.itemCode = `RV-${max + 1}`;
    }
    return base;
  });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [imageData, setImageData] = useState(null);
  const [imagePreview, setImagePreview] = useState(() => item?.imageUrl || '');
  const [imageRemoved, setImageRemoved] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState('');

  const applyImage = async (input) => {
    setImageError('');
    setImageBusy(true);
    try {
      let dataUrl;
      if (typeof input === 'string') {
        if (!/^data:image\/(?:jpeg|png|webp);base64,/i.test(input)) {
          throw new Error('That photo format is not supported.');
        }
        dataUrl = input;
      } else {
        dataUrl = await compressImageFile(input, { maxSize: 1024, quality: 0.86, maxLength: 2000000 });
      }
      setImageData(dataUrl);
      setImagePreview(dataUrl);
      setImageRemoved(false);
    } catch (err) {
      setImageError(err?.message || 'Could not read that photo. Try a JPG, PNG or WebP file.');
    } finally {
      setImageBusy(false);
    }
  };

  const removeImage = () => {
    setImageData(null);
    setImagePreview('');
    setImageRemoved(true);
    setImageError('');
  };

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
    if (!item) {
      const code = String(form.itemCode || '').trim();
      const owner = state.inventory.find(
        (i) => String(i.itemCode || '').trim().toLowerCase() === code.toLowerCase(),
      );
      if (!code) e.itemCode = 'Part number / item code is required.';
      else if (code.length > 40) e.itemCode = 'Keep the part number under 40 characters.';
      else if (code.includes('|')) e.itemCode = 'The part number cannot contain the | character.';
      else if (owner) {
        e.itemCode = `Part number ${code} is already taken by ${owner.name}. Choose a different one.`;
      }
      const weightNum = Number(form.weight);
      if (String(form.weight).trim() === '' || !Number.isFinite(weightNum) || weightNum <= 0) {
        e.weight = 'Enter a product weight greater than 0.';
      }
    } else if (String(form.weight).trim() !== '') {
      const weightNum = Number(form.weight);
      if (!Number.isFinite(weightNum) || weightNum <= 0) e.weight = 'Product weight must be greater than 0.';
    }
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

  const submit = async (event) => {
    event?.preventDefault?.();
    const nextErrors = validate();
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      toast.error('Please fix the highlighted fields.');
      return;
    }
    if (imageData && !isItemImageStorageReady()) {
      setImageError('Photo storage is not set up. Add your Supabase URL and key to the .env file, then restart the app.');
      toast.error('Photo storage is not set up yet.');
      return;
    }
    const individual = form.trackingType === 'individual';
    let imageUrl = item?.imageUrl || '';
    let imagePath = item?.imagePath || '';
    let oldImageToDelete = '';
    if (imageRemoved) {
      if (item?.imagePath) oldImageToDelete = item.imagePath;
      imageUrl = '';
      imagePath = '';
    }
    setSaving(true);
    if (imageData) {
      try {
        const uploaded = await uploadItemImage(
          imageData,
          item?.id || `${String(form.itemCode || form.name || 'item').trim()}-${Date.now()}`,
        );
        if (item?.imagePath && item.imagePath !== uploaded.path) oldImageToDelete = item.imagePath;
        imageUrl = uploaded.url;
        imagePath = uploaded.path;
      } catch (err) {
        setSaving(false);
        const message = err?.message || 'Could not upload the photo. Please try again.';
        setImageError(message);
        toast.error(message);
        return;
      }
    }
    const payload = {
      ...(item ? {} : { itemCode: String(form.itemCode || '').trim() }),
      name: form.name.trim(),
      category: form.category.trim(),
      trackingType: form.trackingType,
      quantityTotal: individual ? 1 : Number(form.quantityTotal),
      minStock: individual ? 0 : Math.max(0, Math.floor(Number(form.minStock) || 0)),
      unit: individual ? 'unit' : form.unit.trim() || 'pcs',
      location: form.location.trim(),
      condition: form.condition,
      description: form.description.trim(),
      ...(String(form.weight).trim() !== ''
        ? { weight: Number(form.weight), weightUnit: form.weightUnit === 'kg' ? 'kg' : 'g' }
        : {}),
      imageUrl,
      imagePath,
    };
    const result = item ? updateItem(item.id, payload, user) : createItem(payload, user);
    setSaving(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    if (oldImageToDelete && oldImageToDelete !== imagePath) deleteItemImage(oldImageToDelete);
    setImageData(null);
    setImageRemoved(false);
    toast.success(item ? `${payload.name} updated` : `${payload.name} added to inventory`);
    onSaved?.(result.item || { ...item, ...payload });
  };

  return {
    form,
    setField,
    errors,
    categories,
    saving,
    submit,
    allocated,
    item,
    imagePreview,
    imageData,
    imageRemoved,
    imageBusy,
    imageError,
    applyImage,
    removeImage,
  };
}

export function ItemFormFields({ formApi }) {
  const { form, setField, errors, categories, allocated, item } = formApi;
  const individual = form.trackingType === 'individual';
  const datalistId = 'rv-category-options';

  return (
    <div className="space-y-5">
      <ItemPhotoField formApi={formApi} />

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

        <Field
          label="Part number / item code"
          htmlFor="item-code"
          required={!item}
          error={errors.itemCode}
          hint={
            item
              ? 'The part number cannot change after QR labels are printed.'
              : 'Pre-filled with the next free code. Edit it before saving if needed.'
          }
        >
          <Input
            id="item-code"
            value={form.itemCode}
            onChange={(e) => setField('itemCode', e.target.value)}
            disabled={Boolean(item)}
            maxLength={40}
            autoComplete="off"
            placeholder="e.g. RV-1001"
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

        <Field
          label="Product weight"
          htmlFor="item-weight"
          required={!item}
          error={errors.weight}
          hint={item ? 'Leave blank to keep the current weight.' : 'Weight of one unit. Required for new items.'}
        >
          <Input
            id="item-weight"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={form.weight}
            onChange={(e) => setField('weight', e.target.value)}
            autoComplete="off"
            placeholder="e.g. 25"
          />
        </Field>

        <Field label="Weight unit" htmlFor="item-weight-unit" required={!item}>
          <Select id="item-weight-unit" value={form.weightUnit} onChange={(e) => setField('weightUnit', e.target.value)}>
            <option value="g">grams (g)</option>
            <option value="kg">kilograms (kg)</option>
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

function ItemPhotoLightbox({ item, open, onClose }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose?.();
      }
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open, onClose]);

  if (!open || !item?.imageUrl) return null;

  return createPortal(
    <div className="fixed inset-0 z-[130] flex flex-col items-center justify-center gap-3 bg-navy-950/85 p-4">
      <button
        type="button"
        className="absolute inset-0 h-full w-full cursor-zoom-out"
        aria-label="Close enlarged photo"
        onClick={onClose}
      />
      <button
        type="button"
        onClick={onClose}
        aria-label="Close dialog"
        className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-xl bg-white/95 text-slate-600 shadow-lift transition hover:bg-white hover:text-navy-900"
      >
        <span aria-hidden="true" className="text-xl leading-none">×</span>
      </button>
      <img
        src={item.imageUrl}
        alt={`Photo of ${item.name}`}
        className="relative z-10 max-h-[82dvh] max-w-[92vw] rounded-2xl object-contain shadow-lift"
      />
      <p className="relative z-10 text-center text-xs font-medium text-white/80">{item.name}</p>
    </div>,
    document.body,
  );
}

export function ItemDetailsModal({ item, open, onClose, onEdit, onShowQr, onArchive, onRestore, onDelete }) {
  const state = useStore();
  const [photoOpen, setPhotoOpen] = useState(false);
  const status = itemStatus(item);
  const statusMeta = STATUS_META[status] || STATUS_META.available;
  const allocated = item.quantityTotal - item.quantityAvailable;
  const activeForItem = visibleAllocations(state.allocations, state.returnRequests)
    .filter((a) => a.itemId === item.id && !a.returnedAt)
    .sort((a, b) => new Date(a.expectedReturnAt) - new Date(b.expectedReturnAt));
  const pctAvailable = item.quantityTotal ? (item.quantityAvailable / item.quantityTotal) * 100 : 0;

  return (
    <>
    <Modal
      open={open}
      onClose={onClose}
      title={item.name}
      description={`${item.itemCode} · ${item.category}`}
      size="lg"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-2">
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
            {onDelete && (
              <Button variant="dangerSoft" size="md" onClick={() => onDelete(item)} className="flex-1 sm:flex-none">
                <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete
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
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500">Available now</p>
              <p className="mt-1 font-display text-3xl font-extrabold leading-none tracking-tight text-navy-900">
                {item.quantityAvailable}
                <span className="ml-1.5 text-sm font-semibold text-slate-400">of {item.quantityTotal} {item.unit}</span>
              </p>
            </div>
            <div className="flex shrink-0 items-start gap-3">
              <QrImage item={item} size={64} className="!rounded-xl border border-slate-200" />
              {item.imageUrl ? (
                <button
                  type="button"
                  onClick={() => setPhotoOpen(true)}
                  aria-label={`Enlarge photo of ${item.name}`}
                  className="group relative block shrink-0 cursor-zoom-in overflow-hidden rounded-xl ring-1 ring-slate-200 transition hover:ring-2 hover:ring-blue-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                >
                  <ItemImage
                    item={item}
                    plain
                    sizeClass="h-32 w-32 sm:h-36 sm:w-36"
                    roundedClass="rounded-xl"
                    iconClass="h-7 w-7"
                  />
                  <span
                    className="pointer-events-none absolute bottom-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-lg bg-navy-950/60 text-white opacity-90 transition group-hover:opacity-100"
                    aria-hidden="true"
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </span>
                </button>
              ) : (
                <ItemImage
                  item={item}
                  plain
                  sizeClass="h-32 w-32 sm:h-36 sm:w-36"
                  roundedClass="rounded-xl"
                  iconClass="h-7 w-7"
                />
              )}
            </div>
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
            [
              'Product weight',
              item.weight !== undefined && item.weight !== null && Number(item.weight) > 0
                ? `${item.weight} ${item.weightUnit === 'kg' ? 'kg' : 'g'}`
                : 'Weight not recorded',
              null,
            ],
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
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-[13px] font-semibold text-navy-900">{a.participantName}</p>
                        {isOutsideRecipient(a) && <Badge tone="violet">Outside team</Badge>}
                      </div>
                      <p className="text-xs text-slate-500">
                        {isOutsideRecipient(a) && a.externalTeam ? `${a.externalTeam} · ` : ''}{a.quantity} {item.unit} · due {formatDateShort(a.expectedReturnAt)}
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
    <ItemPhotoLightbox item={item} open={photoOpen} onClose={() => setPhotoOpen(false)} />
    </>
  );
}

/* --------------------------------------------------------- secure delete */

/**
 * High-friction delete confirmation. The admin must hand-type the exact item
 * name; copy, cut, paste, drag-drop and the context menu are all blocked, and
 * the name shown as the target cannot be selected or copied. The confirm
 * button only unlocks on an exact, case-sensitive match (the service layer
 * re-validates the typed name, admin role and allocation state).
 */
export function SecureDeleteModal({ item, open, onClose, onDeleted }) {
  const state = useStore();
  const { user } = useAuth();
  const toast = useToast();
  const live = item ? state.inventory.find((i) => i.id === item.id) || null : null;
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [blockedNote, setBlockedNote] = useState('');
  const [showTarget, setShowTarget] = useState(true);

  useEffect(() => {
    if (!open) return;
    setTyped('');
    setError('');
    setBlockedNote('');
    setShowTarget(true);
  }, [open, item?.id]);

  if (!live) return null;

  const active = activeAllocationsFor(state.allocations, { itemId: live.id });
  const activeUnits = active.reduce((sum, a) => sum + a.quantity, 0);
  const blockedByAllocation = active.length > 0;
  const matches = typed.trim().length > 0 && typed === live.name;
  const canDelete = matches && !blockedByAllocation;
  const close = () => {
    setTyped('');
    setError('');
    setBlockedNote('');
    onClose?.();
  };

  const blockClipboard = (action) => (event) => {
    event.preventDefault();
    const verb = { paste: 'Pasting', copy: 'Copying', cut: 'Cutting', drop: 'Dropping text' }[action] || 'That action';
    setBlockedNote(`${verb} is disabled for security. Type the item name by hand.`);
  };

  const onKeyDown = (event) => {
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (mod && ['v', 'x', 'c'].includes(key)) {
      event.preventDefault();
      setBlockedNote('Copy, paste and cut shortcuts are disabled for security. Type the item name by hand.');
      return;
    }
    if (event.key === 'Insert' && (event.shiftKey || event.ctrlKey)) {
      event.preventDefault();
      setBlockedNote('Pasting is disabled for security. Type the item name by hand.');
    }
  };

  const confirm = () => {
    if (!canDelete) return;
    const res = deleteItem(live.id, { confirmName: typed }, user);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success(`${live.name} permanently deleted from inventory`);
    onDeleted?.(live);
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Delete inventory item permanently?"
      description={`${live.name} · ${live.itemCode}`}
      size="md"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={close} className="w-full sm:w-auto">
            Cancel, keep item
          </Button>
          <Button variant="danger" onClick={confirm} disabled={!canDelete} className="w-full sm:w-auto">
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Delete permanently
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-2xl border border-rose-200/80 bg-rose-50/70 px-3.5 py-3 text-[13px] leading-relaxed text-rose-900">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" />
          <div>
            <p className="font-semibold">This action cannot be undone.</p>
            <p className="mt-0.5 text-[12.5px]">
              {live.quantityAvailable} {live.unit} in stock will be removed from RoboVault, its QR stickers will stop
              verifying, and it disappears from inventory, label sheets and allocations. Past allocation, return and
              purchase history is kept for the audit trail.
            </p>
          </div>
        </div>

        {blockedByAllocation && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/80 px-3.5 py-3 text-[12.5px] leading-relaxed text-amber-900"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <span className="font-semibold">
                {activeUnits} {live.unit} still allocated to {active.length} {active.length === 1 ? 'person' : 'people'}.
              </span>{' '}
              Process those returns first (QR Scanner or Allocations), then come back to delete this item.
            </span>
          </div>
        )}

        <div>
          <p className="text-[13px] text-slate-600">
            To confirm, type this item name <span className="font-semibold text-navy-900">exactly</span> — capital
            letters, spaces and symbols included:
          </p>
          <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3">
            <code
              aria-label={`Item name to type: ${live.name}`}
              className={cn(
                'select-none break-all font-mono text-[15px] font-bold text-navy-900 transition',
                !showTarget && 'blur-[6px]',
              )}
              onCopy={(e) => e.preventDefault()}
              onCut={(e) => e.preventDefault()}
              onContextMenu={(e) => e.preventDefault()}
              onDragStart={(e) => e.preventDefault()}
            >
              {live.name}
            </code>
            <button
              type="button"
              onClick={() => setShowTarget((v) => !v)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-white hover:text-navy-900"
              aria-label={showTarget ? 'Hide item name' : 'Show item name'}
              title={showTarget ? 'Hide item name' : 'Show item name'}
            >
              {showTarget ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <Field
          label="Type the item name"
          htmlFor="delete-confirm-name"
          hint="Copy, paste, cut and drag-drop are blocked. The delete button unlocks only when the name matches exactly."
          error={
            typed.length > 0 && typed !== live.name
              ? 'Not an exact match yet — check capitals, spaces and spelling.'
              : undefined
          }
        >
          <Input
            id="delete-confirm-name"
            name="rv-delete-confirm-no-autofill"
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
              setError('');
              if (blockedNote) setBlockedNote('');
            }}
            onPaste={blockClipboard('paste')}
            onCopy={blockClipboard('copy')}
            onCut={blockClipboard('cut')}
            onDrop={blockClipboard('drop')}
            onDragStart={(e) => e.preventDefault()}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={onKeyDown}
            placeholder="Type the name here, do not paste"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={120}
          />
        </Field>

        {blockedNote && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium leading-relaxed text-amber-900"
          >
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {blockedNote}
          </div>
        )}

        {matches && !blockedByAllocation && (
          <p className="flex items-center gap-2 rounded-xl bg-teal-50 px-3.5 py-2.5 text-xs font-semibold text-teal-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            Name matches. “Delete permanently” is now unlocked.
          </p>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-3 text-[13px] font-medium leading-relaxed text-rose-700"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {error}
          </div>
        )}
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

        {liveItem.trackingType === 'bulk' && (
          <Button
            variant="outline"
            className="mt-2 w-full"
            onClick={() => {
              onClose();
              navigate(`/admin/labels?items=${liveItem.id}&units=full`);
            }}
          >
            <Layers className="h-4 w-4" aria-hidden="true" />
            Quantity-wise labels — one per unit ({Math.max(1, unitLabelLimit(liveItem))})
          </Button>
        )}
        {liveItem.trackingType === 'bulk' && (
          <p className="mt-2 text-center text-[11.5px] leading-relaxed text-slate-500">
            Shown above is the shared product sticker. Unit-wise labels print one sticker per unit, each with its own
            QR code, seal and backup key, all linked to this item.
          </p>
        )}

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

/* ------------------------------------------------------- damage / remove */

export function DamageRemoveModal({ open, onClose, onDone }) {
  const state = useStore();
  const { user } = useAuth();
  const toast = useToast();
  const [code, setCode] = useState('');
  const [targetId, setTargetId] = useState(null);
  const [fallbackItem, setFallbackItem] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [reasonError, setReasonError] = useState('');
  const [busy, setBusy] = useState(false);
  const lastScanRef = useRef({ text: '', at: 0 });

  const liveItem = targetId ? state.inventory.find((i) => i.id === targetId) || fallbackItem : null;

  function resolveText(raw) {
    const text = String(raw || '').trim();
    if (!text) return { ok: false, error: 'Enter a part number, backup key or item ID.' };
    if (text.startsWith('RVQR|')) {
      const res = verifyQrPayload(
        text,
        (id) => state.inventory.find((i) => i.id === id),
        { deletedItems: state.deletedItems },
      );
      if (!res.ok) return { ok: false, error: res.reason || 'This QR label is not valid.' };
      return { ok: true, item: res.item };
    }
    const found = manualLookup(text, state);
    if (!found) {
      return {
        ok: false,
        error: `No item matches \u201c${text}\u201d. Check the part number (like RV-1001) or backup key (like BK-XXXX-XXXX).`,
      };
    }
    return { ok: true, item: found.item };
  }

  function applyFound(raw) {
    const res = resolveText(raw);
    if (!res.ok) {
      setError(res.error);
      setTargetId(null);
      playScanSound('error');
      vibratePattern('error');
      return;
    }
    setError('');
    setReason('');
    setReasonError('');
    setTargetId(res.item.id);
    setFallbackItem(res.item);
    scanner.stop();
    playScanSound('success');
    vibratePattern('success');
  }

  const scanner = useQrScanner({
    onDetected: (text) => {
      const now = Date.now();
      if (lastScanRef.current.text === text && now - lastScanRef.current.at < 2000) return;
      lastScanRef.current = { text, at: now };
      applyFound(text);
    },
  });

  useEffect(() => {
    if (!open) {
      scanner.stop();
      return;
    }
    unlockAudio();
    setCode('');
    setTargetId(null);
    setFallbackItem(null);
    setReason('');
    setError('');
    setReasonError('');
    setBusy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const close = () => {
    scanner.stop();
    onClose?.();
  };

  const clearTarget = () => {
    setTargetId(null);
    setFallbackItem(null);
    setReason('');
    setError('');
    setReasonError('');
  };

  const submit = (event) => {
    event?.preventDefault?.();
    if (!liveItem) return;
    const cleanReason = reason.trim();
    if (cleanReason.length < 3) {
      setReasonError('Enter a reason (at least 3 characters).');
      return;
    }
    setBusy(true);
    const res = damageRemoveItem(liveItem.id, cleanReason, user);
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      toast.error(res.error);
      return;
    }
    playScanSound('success');
    vibratePattern('success');
    if (res.mode === 'reduced') {
      toast.success(
        `1 ${liveItem.unit || 'unit'} removed from ${liveItem.name} · ${res.remaining} left in stock`,
      );
    } else {
      toast.success(`${liveItem.name} removed from inventory`);
    }
    onDone?.(res);
    close();
  };

  const bulk = liveItem?.trackingType === 'bulk';
  const total = Number(liveItem?.quantityTotal) || 0;
  const available = Number(liveItem?.quantityAvailable) || 0;
  const willReduce = bulk && total > 1;

  return (
    <Modal
      open={open}
      onClose={close}
      title="Damage / remove item"
      description="Scan the item QR label or type its part number or backup key. Then give a reason. The item leaves inventory automatically."
      size="lg"
    >
      {!liveItem ? (
        <div className="space-y-4">
          <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-navy-950">
            <div className="relative aspect-[4/3] w-full">
              <video
                ref={scanner.videoRef}
                muted
                playsInline
                className={cn('h-full w-full object-cover', scanner.status === 'running' ? 'block' : 'hidden')}
              />
              {scanner.status !== 'running' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 p-5 text-center">
                  <QrCode className="h-8 w-8 text-slate-400" aria-hidden="true" />
                  <p className="max-w-xs text-xs leading-relaxed text-slate-300">
                    {scanner.status === 'starting'
                      ? 'Starting camera…'
                      : scanner.status === 'error'
                        ? scanner.error?.message || 'Camera is not available. Use the part number or backup key below.'
                        : 'Point the camera at the item QR sticker.'}
                  </p>
                  {scanner.status !== 'starting' && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        unlockAudio();
                        scanner.start();
                      }}
                    >
                      <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                      {scanner.status === 'error' ? 'Try camera again' : 'Open camera'}
                    </Button>
                  )}
                </div>
              )}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              applyFound(code);
            }}
          >
            <Field
              label="Part number, backup key or item ID"
              htmlFor="dm-code"
              hint="Example: RV-1001, BK-AB12-CD34 or an item ID."
            >
              <div className="flex gap-2">
                <Input
                  id="dm-code"
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="RV-1001 or BK-AB12-CD34"
                  autoComplete="off"
                  className="min-w-0 flex-1"
                />
                <Button type="submit" variant="secondary" className="shrink-0">
                  Find item
                </Button>
              </div>
            </Field>
          </form>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-3 text-[13px] font-medium leading-relaxed text-rose-700"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-4">
            <div className="flex items-start gap-3">
              <ItemImage item={liveItem} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-semibold text-navy-900">{liveItem.name}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {liveItem.itemCode} · {bulk ? 'Bulk tracked' : 'Individual asset'} · {liveItem.location}
                </p>
                <p className="mt-1.5 text-[12.5px] font-semibold text-navy-900">
                  Stock: {available} available / {total} {liveItem.unit || 'unit'}
                </p>
              </div>
            </div>
            <p className="mt-3 flex items-start gap-2 text-[12.5px] leading-relaxed text-rose-800">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {willReduce
                ? `This is bulk stock. Quantity will go from ${total} to ${total - 1} ${liveItem.unit || 'pcs'}.`
                : 'This item will be removed from inventory. Its printed QR labels will stop working.'}
            </p>
          </div>

          <Field label="Reason" htmlFor="dm-reason" required error={reasonError}>
            <Textarea
              id="dm-reason"
              rows={3}
              maxLength={300}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (reasonError) setReasonError('');
              }}
              placeholder="e.g. Motor driver burnt after a short circuit"
            />
          </Field>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-3 text-[13px] font-medium leading-relaxed text-rose-700"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <Button type="button" variant="secondary" onClick={clearTarget} className="w-full sm:w-auto">
              Scan another item
            </Button>
            <Button type="submit" variant="danger" loading={busy} className="w-full sm:w-auto">
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {willReduce ? `Remove 1 ${liveItem.unit || 'unit'}` : 'Remove from inventory'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}
