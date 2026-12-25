import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { ArrowDown, ArrowUp, ArrowUpDown, Eye, MoveRight, QrCode, Trash2 } from 'lucide-react';
import { Badge, Button, Card, Input, Modal, SearchInput, Select } from '../ui';
import { useStore } from '../../lib/store';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { removeBagContent, transferBagContent } from '../../lib/bags';
import {
  formatWeight,
  normalizeWeightUnit,
  resolvePartUnitWeight,
} from '../../lib/bagWeight';
import { formatDate, formatDateTime } from '../../lib/utils';

function PartQrImage({ payload, alt, size = 180 }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let alive = true;
    if (!payload) {
      setSrc('');
      return undefined;
    }
    QRCode.toDataURL(payload, { errorCorrectionLevel: 'Q', margin: 2, width: size * 2, color: { dark: '#000000', light: '#FFFFFF' } })
      .then((url) => {
        if (alive) setSrc(url);
      })
      .catch(() => {
        if (alive) setSrc('');
      });
    return () => {
      alive = false;
    };
  }, [payload, size]);
  if (!payload) {
    return <div className="flex h-44 w-44 items-center justify-center rounded-xl bg-slate-100 text-xs text-slate-500">QR not available</div>;
  }
  if (!src) {
    return <div className="h-44 w-44 animate-pulse rounded-xl bg-slate-100" aria-label="Generating QR code" />;
  }
  return <img src={src} alt={alt || 'Part QR code'} width={size} height={size} className="h-44 w-44 rounded-xl border border-slate-200 bg-white" />;
}

/** Bag contents table with search, filter, sorting and part details. */
export function BagContentsTable({ bag, contents = [] }) {
  const state = useStore();
  const { user } = useAuth();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all'); // all | missing | bulk | individual
  const [sortKey, setSortKey] = useState('serial');
  const [sortDir, setSortDir] = useState('asc');
  const [detailRow, setDetailRow] = useState(null);
  const [transferRow, setTransferRow] = useState(null);
  const [transferBagId, setTransferBagId] = useState('');

  const inventory = state.inventory || [];

  const rows = useMemo(() => {
    const inventoryById = new Map(inventory.map((i) => [i.id, i]));
    return contents.map((content, idx) => {
      const item = inventoryById.get(content.itemId);
      const resolved = resolvePartUnitWeight(content, item);
      const qty = Number(content.quantity) || 0;
      const unitWeight = resolved.missing ? null : Number(resolved.weight);
      const unitWeightUnit = normalizeWeightUnit(resolved.unit);
      const totalWeight = unitWeight === null ? null : unitWeight * qty;
      return {
        serial: idx + 1,
        content,
        item,
        resolved,
        qty,
        unitWeight,
        unitWeightUnit,
        totalWeight,
        unitStr: unitWeight === null ? 'Weight not recorded' : formatWeight(unitWeight, unitWeightUnit),
        totalStr: totalWeight === null ? 'Weight not recorded' : formatWeight(totalWeight, unitWeightUnit),
      };
    });
  }, [contents, inventory]);

  const visibleRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = rows.filter((r) => {
      if (!q) return true;
      return (
        String(r.content.partName || '').toLowerCase().includes(q) ||
        String(r.content.partNumber || '').toLowerCase().includes(q) ||
        String(r.content.partQrSeal || '').toLowerCase().includes(q) ||
        String(r.content.allocatedBy || '').toLowerCase().includes(q)
      );
    });
    if (typeFilter === 'missing') list = list.filter((r) => r.resolved.missing);
    if (typeFilter === 'bulk') list = list.filter((r) => r.content.trackingType !== 'individual');
    if (typeFilter === 'individual') list = list.filter((r) => r.content.trackingType === 'individual');
    const dir = sortDir === 'asc' ? 1 : -1;
    const val = (r) => {
      switch (sortKey) {
        case 'partNumber':
          return String(r.content.partNumber || '').toLowerCase();
        case 'partName':
          return String(r.content.partName || '').toLowerCase();
        case 'quantity':
          return r.qty;
        case 'unitWeight':
          return r.unitWeight === null ? -1 : r.unitWeight;
        case 'totalWeight':
          return r.totalWeight === null ? -1 : r.totalWeight;
        default:
          return r.serial;
      }
    };
    return [...list].sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      return String(va).localeCompare(String(vb)) * dir;
    });
  }, [query, rows, sortKey, sortDir, typeFilter]);

  const toggleSort = (key) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const SortHeader = ({ label, colKey, className = '' }) => {
    const active = sortKey === colKey;
    const Icon = !active ? ArrowUpDown : sortDir === 'asc' ? ArrowUp : ArrowDown;
    return (
      <th className={`px-3 py-3 font-semibold ${className}`}>
        <button type="button" onClick={() => toggleSort(colKey)} className="inline-flex items-center gap-1 hover:text-navy-900">
          {label}
          <Icon className={`h-3 w-3 ${active ? 'text-blue-600' : 'text-slate-300'}`} aria-hidden="true" />
        </button>
      </th>
    );
  };

  const handleRemove = (row) => {
    if (!window.confirm(`Remove ${row.qty} × ${row.content.partName} from ${bag.bagName}?`)) return;
    const res = removeBagContent(row.content.id, user);
    if (res.ok) toast.success(`${row.qty} × ${row.content.partName} removed from ${bag.bagName}.`);
    else toast.error(res.error || 'Could not remove the part.');
  };

  const handleTransfer = (event) => {
    event.preventDefault();
    if (!transferRow || !transferBagId) return;
    const res = transferBagContent(transferRow.content.id, transferBagId, user);
    if (res.ok) {
      toast.success(`${transferRow.content.partName} transferred to the selected bag.`);
      setTransferRow(null);
      setTransferBagId('');
    } else {
      toast.error(res.error || 'Could not transfer the part.');
    }
  };

  const otherBags = (state.bags || []).filter((b) => b.id !== bag.id && b.status === 'active');

  return (
    <Card className="p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-[15px] font-bold text-navy-900">Bag Contents</h3>
          <p className="text-[11.5px] text-slate-500">
            {contents.length} part{contents.length === 1 ? '' : 's'} inside {bag.bagName}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="blue">{rows.length} different parts</Badge>
          <Badge tone="slate">{rows.reduce((s, r) => s + r.qty, 0)} total quantity</Badge>
        </div>
      </div>

      <div className="mb-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_200px]">
        <SearchInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search part name, number, seal or admin…" />
        <Select aria-label="Filter parts" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          <option value="all">All parts</option>
          <option value="missing">Missing weight</option>
          <option value="bulk">Bulk items</option>
          <option value="individual">Individual assets</option>
        </Select>
      </div>

      {visibleRows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-[13px] text-slate-500">
          {contents.length === 0 ? 'No parts have been added to this bag yet.' : 'No parts match the current search or filter.'}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200/80">
          <table className="w-full min-w-[880px] text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-left text-[10px] uppercase tracking-wide text-slate-500">
                <SortHeader label="S.No" colKey="serial" />
                <th className="px-3 py-3 font-semibold">Part QR</th>
                <SortHeader label="Part Number" colKey="partNumber" />
                <SortHeader label="Part Name" colKey="partName" />
                <SortHeader label="Quantity" colKey="quantity" />
                <SortHeader label="Unit Weight" colKey="unitWeight" />
                <SortHeader label="Total Weight" colKey="totalWeight" />
                <th className="px-3 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((r) => (
                <tr key={r.content.id} className="border-b last:border-b-0 hover:bg-slate-50/60">
                  <td className="px-3 py-3 text-[12px] font-semibold text-slate-600">{r.serial}</td>
                  <td className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => setDetailRow(r)}
                      className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-blue-700 hover:text-blue-800"
                    >
                      <QrCode className="h-3.5 w-3.5" aria-hidden="true" /> View QR
                    </button>
                  </td>
                  <td className="px-3 py-3 text-[12.5px] font-medium text-navy-900">{r.content.partNumber || '—'}</td>
                  <td className="max-w-[220px] truncate px-3 py-3 text-[12.5px] text-navy-900" title={r.content.partName}>
                    {r.content.partName || '—'}
                  </td>
                  <td className="px-3 py-3 text-[12.5px] text-navy-900">
                    {r.qty} <span className="text-slate-400">{r.content.unit || ''}</span>
                  </td>
                  <td className={`px-3 py-3 text-[12px] ${r.resolved.missing ? 'font-semibold text-amber-700' : 'text-navy-900'}`}>{r.unitStr}</td>
                  <td className={`px-3 py-3 text-[12px] ${r.resolved.missing ? 'font-semibold text-amber-700' : 'font-semibold text-navy-900'}`}>{r.totalStr}</td>
                  <td className="px-3 py-3">
                    <div className="flex justify-end gap-1.5">
                      <Button variant="secondary" size="sm" onClick={() => setDetailRow(r)}>
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Details
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setTransferRow(r);
                          setTransferBagId('');
                        }}
                        disabled={otherBags.length === 0}
                      >
                        <MoveRight className="h-3.5 w-3.5" aria-hidden="true" /> Transfer
                      </Button>
                      <Button variant="dangerSoft" size="sm" onClick={() => handleRemove(r)}>
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Remove
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Part details modal */}
      <Modal
        open={Boolean(detailRow)}
        onClose={() => setDetailRow(null)}
        title={detailRow?.content.partName || 'Part details'}
        description={detailRow ? `${detailRow.content.partNumber} · ${detailRow.content.trackingType === 'individual' ? 'Individual asset' : 'Bulk item'}` : ''}
        size="md"
      >
        {detailRow && (
          <div className="flex flex-col gap-4 sm:flex-row">
            <div className="shrink-0">
              <PartQrImage payload={detailRow.content.partQrPayload} alt={`QR code for ${detailRow.content.partName}`} />
              <p className="mt-2 text-center font-mono text-[11px] text-slate-500">
                {detailRow.content.partQrSeal || 'No seal recorded'}
              </p>
            </div>
            <dl className="grid flex-1 grid-cols-2 gap-x-3 gap-y-3 text-[12.5px]">
              {[
                ['Serial number', detailRow.serial],
                ['Part ID', detailRow.content.itemId],
                ['Part number', detailRow.content.partNumber || '—'],
                ['Part name', detailRow.content.partName || '—'],
                ['Quantity', `${detailRow.qty} ${detailRow.content.unit || ''}`],
                ['Unit weight', detailRow.unitStr],
                ['Total weight', detailRow.totalStr],
                ['Allocated on', formatDateTime(detailRow.content.allocatedAt)],
                ['Allocated by', detailRow.content.allocatedBy || 'System'],
                ['Bag', `${bag.bagName} (${bag.id})`],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{label}</dt>
                  <dd className="mt-0.5 break-words font-medium text-navy-900">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </Modal>

      {/* Transfer modal */}
      <Modal
        open={Boolean(transferRow)}
        onClose={() => setTransferRow(null)}
        title="Transfer part to another bag"
        description={transferRow ? `${transferRow.qty} × ${transferRow.content.partName} will move out of ${bag.bagName}.` : ''}
        size="sm"
      >
        {transferRow && (
          <form onSubmit={handleTransfer} className="space-y-4">
            <div>
              <label htmlFor="bag-transfer-target" className="mb-1 block text-[12.5px] font-semibold text-navy-800">
                Destination bag
              </label>
              <Select id="bag-transfer-target" value={transferBagId} onChange={(e) => setTransferBagId(e.target.value)} required>
                <option value="">Choose a bag…</option>
                {otherBags.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.bagName} ({b.id})
                  </option>
                ))}
              </Select>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="md" onClick={() => setTransferRow(null)}>
                Cancel
              </Button>
              <Button type="submit" size="md" disabled={!transferBagId}>
                Transfer part
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </Card>
  );
}
