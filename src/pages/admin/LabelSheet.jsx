import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Layers,
  Minus,
  Plus,
  Printer,
  QrCode,
  RefreshCcw,
  Ruler,
  ShieldCheck,
  Tag,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  EmptyState,
  PageHeader,
  SearchInput,
  buttonClasses,
} from '../../components/ui';
import {
  StickerSheetPreview,
  StickerStyles,
  useLabelEntries,
} from '../../components/inventory/QrSticker';
import { useStore } from '../../lib/store';
import { useToast } from '../../context/ToastContext';
import {
  LABELS_PER_SHEET,
  MAX_UNIT_LABELS,
  printQrLabels,
  unitLabelLimit,
} from '../../lib/qr';
import { cn } from '../../lib/utils';

const SECURITY_POINTS = [
  {
    icon: ShieldCheck,
    title: 'Signed QR code',
    body: 'Every code is signed with the item code, item id and a per-item secret salt. Quantity-wise stickers also bind a unit number, so every unit is unique. Edited, forged or revoked codes fail verification.',
  },
  {
    icon: Ruler,
    title: '3 cm secure sticker',
    body: 'Height is fixed at 30 mm and the length grows with the item details. A microtext edge and unique seal ID make casual copying easier to spot.',
  },
  {
    icon: KeyRound,
    title: 'Backup key if QR is damaged',
    body: 'Every sticker prints a BK-XXXX-XXXX backup key and item code — unit-wise stickers each get their own key. Type either in the QR Scanner to identify the component without the QR.',
  },
  {
    icon: RefreshCcw,
    title: 'Revoke and reissue',
    body: 'Reissuing an item’s QR label rotates its salt. Every sticker printed before the reissue — shared and unit-wise — stops verifying immediately.',
  },
];

export default function LabelSheet({ embedded = false, initialItemIds = null, fromAdded: fromAddedProp = false, onAddItem } = {}) {
  const state = useStore();
  const toast = useToast();
  const [searchParams] = useSearchParams();

  const activeItems = useMemo(
    () =>
      state.inventory
        .filter((item) => !item.archived)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [state.inventory],
  );

  const rawItems = embedded
    ? (Array.isArray(initialItemIds) ? initialItemIds.join(',') : initialItemIds)
    : searchParams.get('items');
  const fromAdded = embedded ? fromAddedProp : searchParams.get('source') === 'added';
  const unitsMode = embedded ? null : searchParams.get('units');

  const requestedIds = useMemo(() => {
    if (rawItems === null) return null;
    const ids = rawItems
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
    return ids.length ? new Set(ids) : null;
  }, [rawItems]);

  const [selected, setSelected] = useState(() => {
    if (requestedIds) {
      const valid = new Set(activeItems.filter((i) => requestedIds.has(i.id)).map((i) => i.id));
      if (valid.size > 0) return valid;
    }
    return new Set(activeItems.map((i) => i.id));
  });

  // Unit-wise labels: itemId -> number of unique unit stickers (absent = one shared product label).
  const [unitCounts, setUnitCounts] = useState(() => {
    const init = {};
    if (unitsMode === 'full') {
      activeItems.forEach((item) => {
        if (item.trackingType !== 'bulk') return;
        if (requestedIds && !requestedIds.has(item.id)) return;
        if (!requestedIds && !selected.has(item.id)) return;
        const limit = Math.max(1, unitLabelLimit(item));
        if (requestedIds) init[item.id] = limit;
      });
    }
    return init;
  });
  const [query, setQuery] = useState('');
  const [printing, setPrinting] = useState(false);

  const previewRef = useRef(null);
  const [previewScale, setPreviewScale] = useState(1);

  useEffect(() => {
    const el = previewRef.current;
    if (!el) return undefined;
    const update = () => {
      const width = el.clientWidth;
      if (width > 0) setPreviewScale(Math.min(1, Math.max(0.45, width / 794)));
    };
    update();
    let observer;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(update);
      observer.observe(el);
    }
    window.addEventListener('resize', update);
    return () => {
      if (observer) observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  const selectedItems = useMemo(
    () => activeItems.filter((item) => selected.has(item.id)),
    [activeItems, selected],
  );

  const filteredItems = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return activeItems;
    return activeItems.filter((item) =>
      `${item.name} ${item.itemCode} ${item.category} ${item.location}`.toLowerCase().includes(term),
    );
  }, [activeItems, query]);

  // Label specs: `{ item, unit }` for each unique unit sticker, plain shared specs otherwise.
  const specs = useMemo(() => {
    const out = [];
    selectedItems.forEach((item) => {
      const rawCount = unitCounts[item.id];
      if (item.trackingType === 'bulk' && rawCount) {
        const limit = Math.max(1, unitLabelLimit(item));
        const count = Math.max(1, Math.min(limit, Math.floor(Number(rawCount) || 1)));
        for (let unit = 1; unit <= count; unit += 1) out.push({ item, unit });
      } else {
        out.push({ item, unit: null });
      }
    });
    return out;
  }, [selectedItems, unitCounts]);

  const totalLabels = specs.length;
  const unitWiseLabels = specs.filter((spec) => spec.unit).length;
  const sheetCount = Math.max(1, Math.ceil(totalLabels / LABELS_PER_SHEET));
  const selectedBulkItems = selectedItems.filter((item) => item.trackingType === 'bulk');

  const { entries, loading } = useLabelEntries(specs);

  const toggle = (id) => {
    const removing = selected.has(id);
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    if (removing) {
      setUnitCounts((prev) => {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }
  };

  const selectAll = () => setSelected(new Set(activeItems.map((i) => i.id)));
  const clearAll = () => {
    setSelected(new Set());
    setUnitCounts({});
  };

  const unitMax = (item) => Math.max(1, unitLabelLimit(item));

  const enableUnits = (item, enabled) => {
    setUnitCounts((prev) => {
      const next = { ...prev };
      if (enabled) next[item.id] = unitMax(item);
      else delete next[item.id];
      return next;
    });
  };

  const setUnitCount = (item, value) => {
    const max = unitMax(item);
    const n = Math.max(1, Math.min(max, Math.floor(Number(value) || 1)));
    setUnitCounts((prev) => ({ ...prev, [item.id]: n }));
  };

  const enableUnitsForAllBulk = () => {
    setUnitCounts((prev) => {
      const next = { ...prev };
      selectedBulkItems.forEach((item) => {
        next[item.id] = unitMax(item);
      });
      return next;
    });
  };

  const singleLabelForAll = () => setUnitCounts({});

  const allBulkAreUnitWise =
    selectedBulkItems.length > 0 &&
    selectedBulkItems.every((item) => Boolean(unitCounts[item.id]));

  const print = async () => {
    if (totalLabels === 0) {
      toast.error('Select at least one item to print.');
      return;
    }
    setPrinting(true);
    try {
      const count = await printQrLabels(specs, state.settings);
      const sheets = Math.max(1, Math.ceil(count / LABELS_PER_SHEET));
      toast.success(
        `${count} label${count === 1 ? '' : 's'} laid out on ${sheets} A4 sheet${sheets === 1 ? '' : 's'} — print dialog opened`,
      );
    } catch {
      toast.error('Could not prepare the label sheet.');
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div className="space-y-5">
      <StickerStyles />
      {!embedded && (
        <PageHeader
          title="QR label sheet"
          subtitle="Print secure 30 mm QR stickers for every component. Choose one product label or a unique quantity-wise label for every unit of bulk stock — all placed together on an A4 sheet layout."
          actions={
            <Link to="/admin/inventory" className={buttonClasses({ variant: 'secondary', size: 'md' })}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Inventory
            </Link>
          }
        />
      )}

      {fromAdded && (
        <div className="flex items-start gap-3 rounded-2xl border border-teal-200/80 bg-teal-50/70 px-4 py-3.5 text-[13px] leading-relaxed text-teal-900">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" aria-hidden="true" />
          <p>
            <span className="font-semibold">New items added.</span> Their signed QR labels are selected
            and laid out below. For bulk stock, tick{' '}
            <span className="font-semibold">Quantity-wise unique labels</span> to print one unique sticker per
            unit.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
        {/* ------------------------------------------------------ item picker */}
        <div className="min-w-0">
          <Card>
            <CardHeader
              title="Choose items"
              subtitle={`${selectedItems.length} of ${activeItems.length} active item${activeItems.length === 1 ? '' : 's'} selected · ${totalLabels} label${totalLabels === 1 ? '' : 's'}`}
              icon={Tag}
            />
            <div className="space-y-3 p-4 pt-3 sm:p-5 sm:pt-3">
              <SearchInput
                value={query}
                onChange={setQuery}
                placeholder="Search items, codes, locations…"
              />
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={selectAll}
                  disabled={selected.size === activeItems.length || activeItems.length === 0}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                >
                  Select all ({activeItems.length})
                </button>
                <button
                  type="button"
                  onClick={clearAll}
                  disabled={selected.size === 0}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-navy-900 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                >
                  Clear
                </button>
              </div>

              {selectedBulkItems.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-violet-200/70 bg-violet-50/60 px-2.5 py-2">
                  <span className="inline-flex items-center gap-1.5 px-1 text-[11px] font-semibold text-violet-900">
                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                    Bulk items:
                  </span>
                  <button
                    type="button"
                    onClick={enableUnitsForAllBulk}
                    disabled={allBulkAreUnitWise}
                    className="inline-flex min-h-[34px] items-center rounded-lg border border-violet-200 bg-white px-2.5 text-[11.5px] font-semibold text-violet-800 transition hover:border-violet-300 hover:bg-violet-50 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    One label per unit
                  </button>
                  <button
                    type="button"
                    onClick={singleLabelForAll}
                    disabled={selectedBulkItems.every((item) => !unitCounts[item.id])}
                    className="inline-flex min-h-[34px] items-center rounded-lg border border-slate-200 bg-white px-2.5 text-[11.5px] font-semibold text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Single label each
                  </button>
                </div>
              )}

              {activeItems.length === 0 ? (
                <EmptyState
                  icon={QrCode}
                  title="No active items"
                  description="Add inventory items first, then come back to print their secure labels."
                  action={
                    embedded ? (
                      <Button variant="primary" size="md" onClick={() => onAddItem?.()}>
                        Add item
                      </Button>
                    ) : (
                      <Link
                        to="/admin/add-item"
                        className={buttonClasses({ variant: 'primary', size: 'md' })}
                      >
                        Add item
                      </Link>
                    )
                  }
                  className="py-8"
                />
              ) : filteredItems.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-[13px] text-slate-500">
                  No items match “{query.trim()}”.
                </p>
              ) : (
                <ul className="max-h-[520px] space-y-1.5 overflow-y-auto pr-0.5">
                  {filteredItems.map((item) => {
                    const checked = selected.has(item.id);
                    const bulk = item.trackingType === 'bulk';
                    const limit = bulk ? unitMax(item) : 0;
                    const unitsOn = bulk && checked && Boolean(unitCounts[item.id]);
                    const unitCount = unitsOn
                      ? Math.max(1, Math.min(limit, Math.floor(Number(unitCounts[item.id]) || 1)))
                      : 0;
                    const capped = bulk && item.quantityTotal > MAX_UNIT_LABELS;
                    return (
                      <li key={item.id}>
                        <div
                          className={cn(
                            'rounded-xl border transition',
                            checked
                              ? 'border-blue-200 bg-blue-50/60'
                              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60',
                          )}
                        >
                          <label className="flex min-h-[56px] cursor-pointer items-start gap-3 px-3 py-2.5">
                            <Checkbox
                              checked={checked}
                              onChange={() => toggle(item.id)}
                              className="mt-0.5"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[13px] font-semibold leading-snug text-navy-900">
                                {item.name}
                              </span>
                              <span className="mt-0.5 block truncate text-[11.5px] text-slate-500">
                                {item.itemCode} · {item.category}
                              </span>
                              <span className="mt-0.5 block truncate text-[11px] text-slate-400">
                                {item.location || 'Unassigned'}
                              </span>
                            </span>
                            <Badge tone={item.trackingType === 'individual' ? 'violet' : 'slate'}>
                              {item.trackingType === 'individual' ? 'Asset' : `Bulk · ${item.quantityTotal}`}
                            </Badge>
                          </label>

                          {bulk && checked && (
                            <div className="border-t border-blue-100/90 px-3 pb-3 pt-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-[12px] font-semibold text-navy-900">
                                  <Checkbox
                                    checked={unitsOn}
                                    onChange={(next) => enableUnits(item, next)}
                                    aria-label={`Quantity-wise unique labels for ${item.name}`}
                                  />
                                  <Layers className="h-3.5 w-3.5 text-violet-600" aria-hidden="true" />
                                  Quantity-wise unique labels
                                </label>
                                {unitsOn ? (
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-[11px] text-slate-500">Units</span>
                                    <div className="flex items-center overflow-hidden rounded-lg border border-slate-200 bg-white">
                                      <button
                                        type="button"
                                        onClick={() => setUnitCount(item, unitCount - 1)}
                                        disabled={unitCount <= 1}
                                        className="flex h-9 w-9 items-center justify-center text-slate-600 transition hover:bg-slate-50 disabled:opacity-40"
                                        aria-label={`Decrease unit labels for ${item.name}`}
                                      >
                                        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                                      </button>
                                      <input
                                        type="number"
                                        inputMode="numeric"
                                        min="1"
                                        max={limit}
                                        value={unitCount}
                                        onChange={(e) => setUnitCount(item, e.target.value)}
                                        aria-label={`Number of unit-wise labels for ${item.name}`}
                                        className="h-9 w-11 border-x border-slate-200 bg-white text-center text-[12.5px] font-bold text-navy-900 focus:outline-none"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => setUnitCount(item, unitCount + 1)}
                                        disabled={unitCount >= limit}
                                        className="flex h-9 w-9 items-center justify-center text-slate-600 transition hover:bg-slate-50 disabled:opacity-40"
                                        aria-label={`Increase unit labels for ${item.name}`}
                                      >
                                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                      </button>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => setUnitCount(item, limit)}
                                      disabled={unitCount >= limit}
                                      className="inline-flex min-h-[36px] items-center rounded-lg px-2 text-[11.5px] font-semibold text-blue-700 transition hover:bg-blue-100/60 disabled:opacity-40"
                                    >
                                      All {limit}
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-[11px] text-slate-500">Off · prints 1 product label</span>
                                )}
                              </div>
                              {unitsOn && (
                                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                                  Unit 001–{String(unitCount).padStart(3, '0')} · each sticker gets its own QR, seal and
                                  backup key. All {unitCount} resolve to this item when scanned.
                                  {capped ? ` Capped at ${MAX_UNIT_LABELS} units per batch.` : ''}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </Card>
        </div>

        {/* --------------------------------------------------------- preview */}
        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader
              title="A4 sheet preview"
              subtitle={
                totalLabels > 0
                  ? `${totalLabels} label${totalLabels === 1 ? '' : 's'}${unitWiseLabels > 0 ? ` (${unitWiseLabels} unit-wise)` : ''} · ${sheetCount} A4 sheet${sheetCount === 1 ? '' : 's'}`
                  : 'Pick items to build the sheet'
              }
              icon={Layers}
              action={
                <Button
                  size="md"
                  onClick={print}
                  loading={printing}
                  disabled={totalLabels === 0 || loading}
                >
                  <Printer className="h-4 w-4" aria-hidden="true" />
                  Print sheet
                </Button>
              }
            />
            <div className="px-4 pb-4 pt-3 sm:px-5 sm:pb-5 sm:pt-3">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <Badge tone="blue" dot>30 mm high</Badge>
                <Badge tone="teal" dot>Auto-width</Badge>
                {unitWiseLabels > 0 && <Badge tone="violet" dot>{unitWiseLabels} unique unit labels</Badge>}
                <Badge tone="slate">Up to {LABELS_PER_SHEET} labels per A4</Badge>
              </div>

              <div className="min-w-0 rounded-2xl border border-slate-200 bg-slate-100/80 p-3 sm:p-4">
                <div ref={previewRef} className="min-w-0">
                  {totalLabels === 0 ? (
                    <EmptyState
                      icon={QrCode}
                      title="No labels selected"
                      description="Tick items on the left to place their secure QR stickers on this sheet."
                      className="py-10"
                    />
                  ) : loading ? (
                    <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
                      <span
                        className="h-8 w-8 animate-spin rounded-full border-[3px] border-blue-200 border-t-blue-600"
                        aria-hidden="true"
                      />
                      <p className="text-[12.5px] text-slate-500">
                        Generating {totalLabels} signed QR sticker{totalLabels === 1 ? '' : 's'}…
                      </p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <StickerSheetPreview entries={entries} scale={previewScale} />
                    </div>
                  )}
                </div>
              </div>

              <p className="mt-3 text-[11.5px] leading-relaxed text-slate-500">
                Print at <span className="font-semibold text-slate-700">100% scale</span> on A4 sticker
                paper and cut along the sticker edges. Each sticker is 30 mm high and its length adapts
                to the item details. Up to {LABELS_PER_SHEET} stickers share one sheet; extra labels
                continue on the next page automatically. On a phone, swipe the preview sideways to
                inspect it.
              </p>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <h3 className="flex items-center gap-2 font-display text-[15px] font-bold text-navy-900">
              <ShieldCheck className="h-4 w-4 text-blue-600" aria-hidden="true" /> Built into every
              sticker
            </h3>
            <dl className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {SECURITY_POINTS.map(({ icon: Icon, title, body }) => (
                <div
                  key={title}
                  className="flex min-w-0 gap-3 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-blue-600 ring-1 ring-slate-200">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <dt className="text-[13px] font-semibold leading-snug text-navy-900">{title}</dt>
                    <dd className="mt-1 text-[12px] leading-relaxed text-slate-500">{body}</dd>
                  </div>
                </div>
              ))}
            </dl>
            <p className="mt-3.5 rounded-xl bg-amber-50/70 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-amber-900">
              Physical note: any printed QR can be photographed. This sticker makes tampering evident
              and lets you revoke a copied label by reissuing it. For stronger protection, print on
              tamper-evident label stock and reissue immediately if a sticker looks lifted or damaged.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}
