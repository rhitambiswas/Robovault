import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Info,
  Layers,
  Plus,
  QrCode,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Field,
  Input,
  PageHeader,
  Select,
  buttonClasses,
} from '../../components/ui';
import { ItemFormFields, useItemForm } from '../../components/inventory/InventoryModals';
import { useStore } from '../../lib/store';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { createItem } from '../../lib/services';
import { CONDITIONS, CONDITION_LABELS, cn } from '../../lib/utils';

const TIPS = [
  'Use clear, searchable names — “Arduino Uno R3” beats “board 2”.',
  'Pick the storage location you would look in first: rack, bin or cabinet.',
  'Set a low-stock threshold so the dashboard warns you before a part runs out.',
  'Choose individual tracking only for valuable single assets like LiDAR or flight controllers.',
];

const NEXT_STEPS = [
  { icon: QrCode, title: 'Signed QR sticker', desc: 'A secure 30 mm QR label is generated automatically for every new item.' },
  { icon: Layers, title: 'All labels on one sheet', desc: 'When you add several items, their stickers are placed together on one printable A4 page.' },
  { icon: ShieldCheck, title: 'Audit trail entry', desc: 'Each addition is written to the activity log with your name and time.' },
  { icon: Sparkles, title: 'Ready to allocate', desc: 'The new items become available in the scanner, allocations and reports.' },
];

const MAX_BULK = 20;

let draftSeq = 0;
const emptyDraft = () => ({
  key: `draft-${(draftSeq += 1)}`,
  itemCode: '',
  name: '',
  category: '',
  trackingType: 'bulk',
  quantityTotal: '1',
  minStock: '',
  unit: 'pcs',
  location: '',
  condition: 'new',
  weight: '',
  weightUnit: 'g',
});

/** Next free part number, counting saved items and rows in this batch. */
function nextPartNumber(inventory, drafts) {
  const codes = [...inventory.map((i) => i.itemCode), ...drafts.map((d) => d.itemCode)];
  const max = codes.reduce((m, code) => {
    const n = Number(String(code || '').replace(/\D/g, ''));
    return Number.isFinite(n) ? Math.max(m, n) : m;
  }, 1000);
  return `RV-${max + 1}`;
}

function validateDraft(d, inventory = [], drafts = [], index = 0) {
  const e = {};
  const code = String(d.itemCode || '').trim();
  if (!code) e.itemCode = 'Part number is required.';
  else if (code.length > 40) e.itemCode = 'Keep the part number under 40 characters.';
  else if (code.includes('|')) e.itemCode = 'The part number cannot contain the | character.';
  else if (inventory.some((i) => String(i.itemCode || '').trim().toLowerCase() === code.toLowerCase())) {
    const owner = inventory.find((i) => String(i.itemCode || '').trim().toLowerCase() === code.toLowerCase());
    e.itemCode = `Part number ${code} is already taken by ${owner?.name || 'another item'}.`;
  } else if (
    drafts.some((o, i) => i !== index && String(o.itemCode || '').trim().toLowerCase() === code.toLowerCase())
  ) {
    e.itemCode = `Part number ${code} is used by another row in this list.`;
  }
  if (d.name.trim().length < 2) e.name = 'Enter an item name (at least 2 characters).';
  if (!d.category.trim()) e.category = 'Category is required.';
  // Weight is mandatory for new items
  if (String(d.weight ?? '').trim() === '' || !Number.isFinite(Number(d.weight)) || Number(d.weight) <= 0) {
    e.weight = 'Enter a product weight greater than 0.';
  }
  if (d.trackingType === 'bulk') {
    const qty = Number(d.quantityTotal);
    if (!Number.isInteger(qty) || qty < 1) e.quantityTotal = 'Whole number, at least 1.';
    if (d.minStock !== '' && (!Number.isFinite(Number(d.minStock)) || Number(d.minStock) < 0)) {
      e.minStock = 'Enter 0 or more.';
    }
  }
  return e;
}

function BulkItemCard({ draft, index, total, categories, errors, onChange, onRemove }) {
  const individual = draft.trackingType === 'individual';
  return (
    <div
      id={`bulk-item-${index}`}
      className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 transition-colors focus-within:border-blue-200 focus-within:bg-white"
    >
      <div className="mb-3.5 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-[12px] font-bold text-white">
            {index + 1}
          </span>
          <p className="truncate text-[13px] font-semibold text-navy-900">
            {draft.name.trim() || `New item ${index + 1}`}
          </p>
          {Object.values(errors || {}).some(Boolean) && (
            <Badge tone="red">Needs attention</Badge>
          )}
        </div>
        <button
          type="button"
          onClick={onRemove}
          disabled={total <= 1}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-slate-500 transition hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-500"
          aria-label={`Remove item ${index + 1}`}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" /> Remove
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Item name" htmlFor={`bulk-name-${index}`} required error={errors?.name} className="sm:col-span-2">
          <Input
            id={`bulk-name-${index}`}
            value={draft.name}
            onChange={(e) => onChange('name', e.target.value)}
            placeholder="e.g. Arduino Uno R3"
            maxLength={80}
            autoComplete="off"
          />
        </Field>

        <Field
          label="Part number / item code"
          htmlFor={`bulk-code-${index}`}
          required
          error={errors?.itemCode}
          hint="Auto-generated. Change it if needed — it must be unique."
        >
          <Input
            id={`bulk-code-${index}`}
            value={draft.itemCode}
            onChange={(e) => onChange('itemCode', e.target.value)}
            placeholder="e.g. RV-1004"
            maxLength={40}
            autoComplete="off"
          />
        </Field>

        <Field label="Category" htmlFor={`bulk-category-${index}`} required error={errors?.category}>
          <Input
            id={`bulk-category-${index}`}
            list="rv-bulk-category-options"
            value={draft.category}
            onChange={(e) => onChange('category', e.target.value)}
            placeholder="e.g. Sensors"
            maxLength={50}
            autoComplete="off"
          />
        </Field>

        <Field label="Condition" htmlFor={`bulk-condition-${index}`}>
          <Select
            id={`bulk-condition-${index}`}
            value={draft.condition}
            onChange={(e) => onChange('condition', e.target.value)}
          >
            {CONDITIONS.map((c) => (
              <option key={c} value={c}>{CONDITION_LABELS[c]}</option>
            ))}
          </Select>
        </Field>

        <Field label="Tracking method" htmlFor={`bulk-tracking-${index}`}>
          <Select
            id={`bulk-tracking-${index}`}
            value={draft.trackingType}
            onChange={(e) => onChange('trackingType', e.target.value)}
          >
            <option value="bulk">Bulk quantity</option>
            <option value="individual">Individual asset</option>
          </Select>
        </Field>

        <Field label="Storage location" htmlFor={`bulk-location-${index}`}>
          <Input
            id={`bulk-location-${index}`}
            value={draft.location}
            onChange={(e) => onChange('location', e.target.value)}
            placeholder="e.g. Rack A · Bin 02"
            maxLength={60}
            autoComplete="off"
          />
        </Field>

        <Field
          label={individual ? 'Quantity (fixed)' : 'Quantity'}
          htmlFor={`bulk-qty-${index}`}
          required={!individual}
          error={errors?.quantityTotal}
        >
          <Input
            id={`bulk-qty-${index}`}
            type="number"
            inputMode="numeric"
            min="1"
            step="1"
            value={individual ? '1' : draft.quantityTotal}
            onChange={(e) => onChange('quantityTotal', e.target.value)}
            disabled={individual}
          />
        </Field>

        {individual ? (
          <Field label="Unit" htmlFor={`bulk-unit-${index}`}>
            <Input id={`bulk-unit-${index}`} value="unit" disabled />
          </Field>
        ) : (
          <Field label="Unit" htmlFor={`bulk-unit-${index}`}>
            <Input
              id={`bulk-unit-${index}`}
              value={draft.unit}
              onChange={(e) => onChange('unit', e.target.value)}
              placeholder="pcs"
              maxLength={16}
              autoComplete="off"
            />
          </Field>
        )}

        <Field label="Product Weight" htmlFor={`bulk-weight-${index}`} required error={errors?.weight}>
          <Input
            id={`bulk-weight-${index}`}
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={draft.weight}
            onChange={(e) => onChange('weight', e.target.value)}
            autoComplete="off"
            placeholder="e.g. 25"
          />
          <small className="text-[10px] text-slate-500">Weight of one unit</small>
        </Field>

        <Field label="Weight Unit" htmlFor={`bulk-weight-unit-${index}`} required>
          <Select
            id={`bulk-weight-unit-${index}`}
            value={draft.weightUnit}
            onChange={(e) => onChange('weightUnit', e.target.value)}
          >
            <option value="g">grams (g)</option>
            <option value="kg">kilograms (kg)</option>
          </Select>
        </Field>

        {!individual && (
          <Field
            label="Low-stock threshold"
            htmlFor={`bulk-min-${index}`}
            error={errors?.minStock}
            className="sm:col-span-2"
          >
            <Input
              id={`bulk-min-${index}`}
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              value={draft.minStock}
              onChange={(e) => onChange('minStock', e.target.value)}
              placeholder="0"
            />
          </Field>
        )}
      </div>
    </div>
  );
}

export default function AddItem({ embedded = false, onClose, onCreated } = {}) {
  const navigate = useNavigate();
  const state = useStore();
  const { user } = useAuth();
  const toast = useToast();

  const [mode, setMode] = useState('single');

  // ---- single item flow
  const formApi = useItemForm({
    onSaved: (saved) => {
      if (embedded) onCreated?.([saved.id]);
      else navigate(`/admin/labels?items=${saved.id}&source=added`);
    },
  });

  // ---- bulk flow
  const [drafts, setDrafts] = useState(() => [
    { ...emptyDraft(), itemCode: nextPartNumber(state.inventory, []) },
  ]);
  const [draftErrors, setDraftErrors] = useState(() => [{}]);
  const [bulkSaving, setBulkSaving] = useState(false);
  const [addedIds, setAddedIds] = useState([]);
  const listTopRef = useRef(null);

  const categories = useMemo(
    () => [...new Set(state.inventory.map((i) => i.category))].sort((a, b) => a.localeCompare(b)),
    [state.inventory],
  );

  const updateDraft = (index, key, value) => {
    setDrafts((prev) =>
      prev.map((d, i) => {
        if (i !== index) return d;
        if (key === 'trackingType') {
          return value === 'individual'
            ? { ...d, trackingType: 'individual', quantityTotal: '1', unit: 'unit', minStock: '' }
            : { ...d, trackingType: 'bulk', quantityTotal: '1', unit: d.unit === 'unit' ? 'pcs' : d.unit || 'pcs' };
        }
        return { ...d, [key]: value };
      }),
    );
    setDraftErrors((prev) =>
      prev.map((e, i) => (i === index && e?.[key] ? { ...e, [key]: undefined } : e)),
    );
  };

  const addDraft = () => {
    if (drafts.length >= MAX_BULK) {
      toast.error(`You can add up to ${MAX_BULK} items at once.`);
      return;
    }
    setDrafts((prev) => [
      ...prev,
      { ...emptyDraft(), itemCode: nextPartNumber(state.inventory, prev) },
    ]);
    setDraftErrors((prev) => [...prev, {}]);
    setTimeout(() => {
      const nextIndex = drafts.length;
      document.getElementById(`bulk-name-${nextIndex}`)?.focus();
    }, 40);
  };

  const removeDraft = (index) => {
    setDrafts((prev) => prev.filter((_, i) => i !== index));
    setDraftErrors((prev) => prev.filter((_, i) => i !== index));
  };

  const submitBulk = (event) => {
    event?.preventDefault?.();
    const nextErrors = drafts.map((d, index) => validateDraft(d, state.inventory, drafts, index));
    const firstBad = nextErrors.findIndex((e) => Object.keys(e).length > 0);
    if (firstBad !== -1) {
      setDraftErrors(nextErrors);
      toast.error('Please fix the highlighted fields.');
      document.getElementById(`bulk-item-${firstBad}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    setBulkSaving(true);
    const created = [];
    const failed = [];
    drafts.forEach((d, index) => {
      const individual = d.trackingType === 'individual';
      const res = createItem(
        {
          itemCode: d.itemCode.trim(),
          name: d.name.trim(),
          category: d.category.trim(),
          trackingType: d.trackingType,
          quantityTotal: individual ? 1 : Number(d.quantityTotal),
          minStock: individual ? 0 : Math.max(0, Math.floor(Number(d.minStock) || 0)),
          unit: individual ? 'unit' : d.unit.trim() || 'pcs',
          location: d.location.trim(),
          condition: d.condition,
          description: '',
          weight: Number(d.weight),
          weightUnit: d.weightUnit === 'kg' ? 'kg' : 'g',
        },
        user,
      );
      if (res.ok) created.push(res.item);
      else failed.push({ draft: d, error: res.error, index });
    });
    setBulkSaving(false);

    if (failed.length === 0) {
      toast.success(
        `${created.length} item${created.length === 1 ? '' : 's'} added — QR labels are ready to print`,
      );
      if (embedded) onCreated?.(created.map((i) => i.id));
      else navigate(`/admin/labels?items=${created.map((i) => i.id).join(',')}&source=added`);
      return;
    }

    if (created.length === 0) {
      toast.error(failed[0].error || 'Could not add the items.');
      return;
    }

    // Partial success: keep only the drafts that failed so admin can retry,
    // and offer a direct link to print labels for the items that were added.
    setAddedIds((prev) => [...prev, ...created.map((i) => i.id)]);
    setDrafts(failed.map((f) => f.draft));
    setDraftErrors(failed.map((f) => ({ name: f.error })));
    toast.error(
      `${created.length} item${created.length === 1 ? '' : 's'} added, ${failed.length} could not be saved: ${failed[0].error}`,
    );
  };

  const bulkTotalUnits = drafts.reduce((sum, d) => {
    const qty = d.trackingType === 'individual' ? 1 : Math.floor(Number(d.quantityTotal) || 0);
    return sum + Math.max(0, qty);
  }, 0);

  return (
    <div className="space-y-5">
      {!embedded && (
        <PageHeader
          title="Add inventory items"
          subtitle="Register a single component or several at once. Every new item gets a signed QR sticker you can print right away."
          actions={
            <Link to="/admin/inventory" className={buttonClasses({ variant: 'secondary', size: 'md' })}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to inventory
            </Link>
          }
        />
      )}

      {/* Mode switch */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="inline-flex w-full rounded-2xl border border-slate-200 bg-white p-1 shadow-soft sm:w-auto"
          role="tablist"
          aria-label="How many items to add"
        >
          {[
            { value: 'single', label: 'Single item', desc: 'One detailed item' },
            { value: 'bulk', label: 'Multiple items', desc: 'Add several at once' },
          ].map((tab) => {
            const active = mode === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMode(tab.value)}
                className={cn(
                  'flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-semibold transition sm:flex-none',
                  active
                    ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/25'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-navy-900',
                )}
              >
                {tab.value === 'bulk' ? (
                  <Layers className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Plus className="h-4 w-4" aria-hidden="true" />
                )}
                {tab.label}
              </button>
            );
          })}
        </div>
        <p className="text-xs leading-relaxed text-slate-500">
          {mode === 'bulk'
            ? 'Add several items in one go — their QR labels are placed together on one printable sheet.'
            : 'Add one item with all its details, then print its secure QR sticker.'}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        {mode === 'single' ? (
          <Card>
            <CardHeader title="Item details" subtitle="Fields marked with * are required." />
            <form onSubmit={formApi.submit} noValidate className="px-4 pb-4 pt-4 sm:px-5 sm:pb-5">
              <ItemFormFields formApi={formApi} />
              <div className="mt-6 flex flex-col-reverse gap-2 border-t border-slate-100 pt-5 sm:flex-row sm:justify-end">
                {embedded ? (
                  <Button type="button" variant="secondary" size="md" onClick={onClose}>
                    Cancel
                  </Button>
                ) : (
                  <Link to="/admin/inventory" className={buttonClasses({ variant: 'secondary', size: 'md' })}>
                    Cancel
                  </Link>
                )}
                <Button type="submit" loading={formApi.saving} className="w-full sm:w-auto">
                  Add item &amp; create QR label
                </Button>
              </div>
            </form>
          </Card>
        ) : (
          <Card>
            <CardHeader
              title="Multiple items"
              subtitle={`Fill in each row. Rows marked * are required. Up to ${MAX_BULK} items per batch.`}
              icon={Layers}
              action={
                <Badge tone="blue">
                  {drafts.length} item{drafts.length === 1 ? '' : 's'} · {bulkTotalUnits} unit{bulkTotalUnits === 1 ? '' : 's'}
                </Badge>
              }
            />
            <form onSubmit={submitBulk} noValidate className="px-4 pb-4 pt-4 sm:px-5 sm:pb-5">
              {addedIds.length > 0 && (
                <div className="mb-4 flex flex-col gap-2.5 rounded-2xl border border-teal-200 bg-teal-50/70 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="flex items-start gap-2 text-[12.5px] leading-relaxed text-teal-900">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" aria-hidden="true" />
                    <span>
                      <span className="font-semibold">
                        {addedIds.length} item{addedIds.length === 1 ? '' : 's'} already added.
                      </span>{' '}
                      Their QR labels are ready to print on one sheet.
                    </span>
                  </p>
                  {embedded ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => onCreated?.(addedIds)}
                      className="shrink-0 border-teal-200 bg-white text-teal-800 hover:bg-teal-50"
                    >
                      <QrCode className="h-3.5 w-3.5" aria-hidden="true" /> Open QR labels
                    </Button>
                  ) : (
                    <Link
                      to={`/admin/labels?items=${addedIds.join(',')}&source=added`}
                      className={buttonClasses({
                        variant: 'secondary',
                        size: 'sm',
                        className: 'shrink-0 border-teal-200 bg-white text-teal-800 hover:bg-teal-50',
                      })}
                    >
                      <QrCode className="h-3.5 w-3.5" aria-hidden="true" /> Open QR labels
                    </Link>
                  )}
                </div>
              )}

              <datalist id="rv-bulk-category-options">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>

              <div ref={listTopRef} className="space-y-3.5">
                {drafts.map((draft, index) => (
                  <BulkItemCard
                    key={draft.key}
                    draft={draft}
                    index={index}
                    total={drafts.length}
                    categories={categories}
                    errors={draftErrors[index]}
                    onChange={(key, value) => updateDraft(index, key, value)}
                    onRemove={() => removeDraft(index)}
                  />
                ))}
              </div>

              <button
                type="button"
                onClick={addDraft}
                disabled={drafts.length >= MAX_BULK}
                className="mt-3.5 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-blue-300 bg-blue-50/40 text-[13px] font-semibold text-blue-700 transition hover:border-blue-400 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus className="h-4 w-4" aria-hidden="true" /> Add another item
              </button>

              <div className="mt-5 flex flex-col-reverse gap-2 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
                <p className="flex items-center gap-1.5 text-xs text-slate-500">
                  <QrCode className="h-3.5 w-3.5 shrink-0 text-blue-600" aria-hidden="true" />
                  All {drafts.length} QR label{drafts.length === 1 ? '' : 's'} will be placed on the same sheet.
                </p>
                <div className="flex flex-col-reverse gap-2 sm:flex-row">
                  <Link to="/admin/inventory" className={buttonClasses({ variant: 'secondary', size: 'md' })}>
                    Cancel
                  </Link>
                  <Button type="submit" loading={bulkSaving} className="w-full sm:w-auto">
                    Add {drafts.length} item{drafts.length === 1 ? '' : 's'} &amp; create QR labels
                  </Button>
                </div>
              </div>
            </form>
          </Card>
        )}

        <div className="space-y-4">
          <Card className="p-4 sm:p-5">
            <h3 className="flex items-center gap-2 font-display text-[15px] font-bold text-navy-900">
              <Info className="h-4 w-4 text-blue-600" aria-hidden="true" /> Good to know
            </h3>
            <ul className="mt-3 space-y-3">
              {TIPS.map((tip) => (
                <li key={tip} className="flex gap-2.5 text-[13px] leading-relaxed text-slate-600">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-500" aria-hidden="true" />
                  {tip}
                </li>
              ))}
            </ul>
          </Card>

          <Card className="p-4 sm:p-5">
            <h3 className="font-display text-[15px] font-bold text-navy-900">What happens when you save</h3>
            <ul className="mt-3 space-y-3.5">
              {NEXT_STEPS.map(({ icon: Icon, title, desc }) => (
                <li key={title} className="flex gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-[13px] font-semibold text-navy-900">{title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{desc}</p>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
