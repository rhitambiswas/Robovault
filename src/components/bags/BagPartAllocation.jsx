import { useMemo, useState } from 'react';
import { PackagePlus, Search } from 'lucide-react';
import { Badge, Button, Card, Field, Input } from '../ui';
import { useStore } from '../../lib/store';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { allocatePartToBag } from '../../lib/bags';
import { formatWeight, hasPartWeight, normalizeWeightUnit } from '../../lib/bagWeight';
import { playScanSound, vibratePattern } from './BagScanFeedback';

/** Search and assign inventory parts to a bag without scanning. */
export function BagPartAllocation({ bag }) {
  const state = useStore();
  const { user } = useAuth();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null);
  const [qty, setQty] = useState('1');
  const [saving, setSaving] = useState(false);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q.length < 2) return [];
    return (state.inventory || [])
      .filter((i) => !i.archived)
      .filter(
        (i) =>
          String(i.name || '').toLowerCase().includes(q) ||
          String(i.itemCode || '').toLowerCase().includes(q) ||
          String(i.category || '').toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [query, state.inventory]);

  const allocate = (event) => {
    event?.preventDefault?.();
    if (!bag || !selected) return;
    const quantity = selected.trackingType === 'individual' ? 1 : Math.max(1, Math.floor(Number(qty) || 1));
    if (selected.trackingType === 'bulk' && quantity > Number(selected.quantityAvailable || 0)) {
      toast.error(`Only ${selected.quantityAvailable} ${selected.unit || 'pcs'} available in stock.`);
      return;
    }
    setSaving(true);
    const res = allocatePartToBag({ bagId: bag.id, itemId: selected.id, quantity }, user);
    setSaving(false);
    if (!res.ok) {
      playScanSound(res.duplicate ? 'duplicate' : 'error');
      vibratePattern(res.duplicate ? 'duplicate' : 'error');
      toast.error(res.error || 'Could not add this part.');
      return;
    }
    playScanSound('success');
    vibratePattern('success');
    if (res.status === 'merged') {
      toast.error(`${selected.name} is already inside ${bag.bagName}. Quantity is now ${res.quantity}.`);
    } else if (res.missingWeight) {
      toast.success(`${selected.name} added to ${bag.bagName}. Weight not recorded.`);
    } else {
      toast.success(`${selected.name} added to ${bag.bagName}.`);
    }
    setSelected(null);
    setQuery('');
    setQty('1');
  };

  const individual = selected?.trackingType === 'individual';

  return (
    <Card className="p-4 sm:p-5">
      <div className="mb-3 flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
          <PackagePlus className="h-[18px] w-[18px]" aria-hidden="true" />
        </span>
        <div>
          <h3 className="font-display text-[15px] font-bold text-navy-900">Add a part without scanning</h3>
          <p className="text-[11.5px] text-slate-500">
            Search inventory by part name, part number or category, then add it to {bag?.bagName || 'this bag'}.
          </p>
        </div>
      </div>

      <form onSubmit={allocate} className="space-y-3">
        <Field label="Search inventory part" htmlFor="bag-part-search">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <Input
              id="bag-part-search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelected(null);
              }}
              placeholder="Type at least 2 characters, e.g. Arduino or RV-1001"
              autoComplete="off"
              className="pl-9"
            />
          </div>
        </Field>

        {query.trim().length >= 2 && results.length > 0 && (
          <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-white">
            {results.map((it) => {
              const missing = !hasPartWeight(it.weight);
              return (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => {
                    setSelected(it);
                    setQuery(`${it.name} (${it.itemCode})`);
                    setQty('1');
                  }}
                  className="flex w-full items-start justify-between gap-3 border-b border-slate-100 px-3.5 py-2.5 text-left last:border-b-0 hover:bg-slate-50"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold text-navy-900">{it.name}</span>
                    <span className="block text-[11px] text-slate-500">
                      {it.itemCode} · {it.quantityAvailable} {it.unit} available · {it.trackingType === 'individual' ? 'Individual' : 'Bulk'}
                    </span>
                  </span>
                  <Badge tone={missing ? 'amber' : 'slate'}>
                    {missing ? 'Weight not recorded' : formatWeight(it.weight, normalizeWeightUnit(it.weightUnit))}
                  </Badge>
                </button>
              );
            })}
          </div>
        )}

        {query.trim().length >= 2 && results.length === 0 && !selected && (
          <p className="rounded-xl border border-dashed border-slate-200 px-3.5 py-3 text-[12.5px] text-slate-500">
            No active inventory part matches this search.
          </p>
        )}

        {selected && (
          <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[13px] font-bold text-navy-900">{selected.name}</p>
                <p className="text-[11.5px] text-slate-600">
                  Part number: {selected.itemCode} · {selected.quantityAvailable} {selected.unit} available
                </p>
                <p className="text-[11.5px] text-slate-600">
                  Unit weight:{' '}
                  {hasPartWeight(selected.weight)
                    ? formatWeight(selected.weight, normalizeWeightUnit(selected.weightUnit))
                    : 'Weight not recorded'}
                </p>
              </div>
              <Badge tone={selected.trackingType === 'individual' ? 'violet' : 'slate'}>
                {selected.trackingType === 'individual' ? 'Individual asset' : 'Bulk quantity'}
              </Badge>
            </div>

            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end">
              <Field label={individual ? 'Quantity (fixed: 1)' : 'Quantity'} htmlFor="bag-part-qty" className="w-full sm:w-36">
                <Input
                  id="bag-part-qty"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max={individual ? '1' : String(selected.quantityAvailable || 1)}
                  step="1"
                  value={individual ? '1' : qty}
                  onChange={(e) => setQty(e.target.value)}
                  disabled={individual}
                />
              </Field>
              <Button type="submit" size="md" loading={saving} className="sm:mb-0.5">
                Add to bag
              </Button>
            </div>
          </div>
        )}
      </form>
    </Card>
  );
}
