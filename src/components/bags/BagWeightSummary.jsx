import { AlertTriangle, CheckCircle2, Scale } from 'lucide-react';
import { Badge, Card } from '../ui';
import { formatBagWeight } from '../../lib/bagWeight';

/** Bag weight summary with capacity warning and missing weight list. */
export function BagWeightSummary({ summary, bagName }) {
  if (!summary) {
    return (
      <Card className="p-4 sm:p-5">
        <p className="text-[13px] text-slate-500">Weight summary is not available.</p>
      </Card>
    );
  }
  const unit = summary.displayUnit;
  const stats = [
    { label: 'Empty Bag Weight', value: formatBagWeight(summary.emptyBagWeight, unit), tone: 'bg-blue-50 text-blue-700 ring-blue-600/10' },
    { label: 'Contents Weight', value: formatBagWeight(summary.contentsWeight, unit), tone: 'bg-teal-50 text-teal-700 ring-teal-600/10' },
    { label: 'Approx. Gross Weight', value: formatBagWeight(summary.grossWeight, unit), tone: 'bg-violet-50 text-violet-700 ring-violet-600/10' },
    {
      label: 'Max Load Capacity',
      value: summary.maxLoadCapacity !== null ? formatBagWeight(summary.maxLoadCapacity, unit) : 'No limit',
      tone: 'bg-amber-50 text-amber-700 ring-amber-600/10',
    },
    {
      label: 'Remaining Capacity',
      value: summary.remainingCapacity !== null ? formatBagWeight(summary.remainingCapacity, unit) : 'No limit',
      tone: summary.overweight ? 'bg-rose-50 text-rose-700 ring-rose-600/10' : 'bg-slate-100 text-slate-700 ring-slate-500/10',
    },
  ];

  return (
    <Card className="p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-display text-[15px] font-bold text-navy-900">
          <Scale className="h-4 w-4 text-blue-600" aria-hidden="true" />
          Weight Summary{bagName ? ` — ${bagName}` : ''}
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="slate">{summary.partCount} different part{summary.partCount === 1 ? '' : 's'}</Badge>
          <Badge tone="slate">{summary.totalQuantity} total quantity</Badge>
          {summary.overweight ? (
            <Badge tone="red" dot>Over capacity</Badge>
          ) : (
            <Badge tone="teal" dot>Within capacity</Badge>
          )}
          {summary.hasMissingWeights && <Badge tone="amber" dot>Incomplete weight</Badge>}
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        {stats.map((s) => (
          <div key={s.label} className={`rounded-xl px-3 py-3 ring-1 ring-inset ${s.tone}`}>
            <p className="text-[10.5px] font-bold uppercase tracking-wide opacity-80">{s.label}</p>
            <p className="mt-1 font-display text-[16px] font-bold leading-tight">{s.value}</p>
          </div>
        ))}
      </div>

      {summary.overweight && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p className="text-[12.5px] leading-relaxed">
            <span className="font-bold">Capacity warning.</span> Gross weight exceeds the maximum load capacity by{' '}
            {formatBagWeight(Math.abs(summary.remainingCapacity), unit)}. Remove some parts before moving the bag.
          </p>
        </div>
      )}

      {summary.hasMissingWeights && (
        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-amber-900">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-[12.5px] font-bold">
                Weight is incomplete: {summary.missingWeightParts.length} part{summary.missingWeightParts.length === 1 ? '' : 's'} have no recorded weight.
              </p>
              <ul className="mt-1.5 space-y-0.5 text-[12px]">
                {summary.missingWeightParts.map((p) => (
                  <li key={p.id}>
                    • {p.partName} ({p.partNumber || 'no code'}) × {p.quantity}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {!summary.overweight && !summary.hasMissingWeights && (
        <div className="mt-3 flex items-center gap-2 text-[12.5px] font-semibold text-teal-700">
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          All parts have recorded weights and the bag is within its capacity.
        </div>
      )}
    </Card>
  );
}
