import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Archive, FileText, Layers, Package, Plus, Printer, QrCode, ScanLine, Trash2 } from 'lucide-react';
import { Badge, Button, Card, PageHeader, SearchInput, Select } from '../../components/ui';
import { useStore } from '../../lib/store';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { archiveBag, getBagWeightSummary } from '../../lib/bags';
import { printBagQrLabel } from '../../lib/bagQr';
import { BagDimensions } from '../../components/bags/BagDimensions';
import { BagPdfReport } from '../../components/bags/BagPdfReport';
import { BagDeleteModal } from '../../components/bags/BagDeleteModal';
import { BagRegistrationForm } from '../../components/bags/BagRegistrationForm';
import { BagScannerPanel } from './BagScanner';
import { formatDate, cn } from '../../lib/utils';

const TABS = [
  { key: 'all', label: 'All Bags', icon: QrCode },
  { key: 'register', label: 'Register New Bag', icon: Plus },
  { key: 'scanner', label: 'Scan Bag QR', icon: ScanLine },
  { key: 'contents', label: 'Bag Contents', icon: Layers },
  { key: 'reports', label: 'Bag Reports', icon: FileText },
];

const TAB_COPY = {
  all: 'View every registered bag, its parts and weight status.',
  register: 'Register a bag before it can hold inventory parts. A secure QR code is generated on save.',
  scanner: 'Scan a bag label to verify it, then the camera switches to part scanning automatically.',
  contents: 'See every bag and the parts inside each one.',
  reports: 'Download the colourful PDF report for a registered bag.',
};

const LIST_MODES = new Set(['all', 'contents', 'reports']);

/**
 * Admin Bag Management page. One page holds all bag tools and the left menu
 * shows one Bag Management button. The initialTab prop keeps the old routes
 * (/admin/bag-registration, /admin/bag-scanner, …) working.
 */
export default function Bags({ initialTab = 'all', mode = null }) {
  const state = useStore();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const startTab = mode || initialTab || 'all';
  const [tab, setTab] = useState(TABS.some((t) => t.key === startTab) ? startTab : 'all');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [printingId, setPrintingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  // Open the scanner tab directly when arriving from a bag details page.
  useEffect(() => {
    if (location.state?.bagId) setTab('scanner');
  }, [location.state]);

  const contentsByBag = useMemo(() => {
    const map = new Map();
    (state.bagContents || []).forEach((c) => {
      if (c.returnedAt) return;
      if (!map.has(c.bagId)) map.set(c.bagId, []);
      map.get(c.bagId).push(c);
    });
    return map;
  }, [state.bagContents]);

  const bags = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...(state.bags || [])]
      .sort((a, b) => String(b.registrationDate || '').localeCompare(String(a.registrationDate || '')))
      .filter((b) => {
        if (statusFilter !== 'all' && (b.status || 'active') !== statusFilter) return false;
        if (!q) return true;
        return (
          String(b.bagName || '').toLowerCase().includes(q) ||
          String(b.id || '').toLowerCase().includes(q) ||
          String(b.bagCategory || '').toLowerCase().includes(q)
        );
      });
  }, [state.bags, query, statusFilter]);

  const handlePrint = async (bag) => {
    setPrintingId(bag.id);
    try {
      await printBagQrLabel(bag);
      toast.success('Bag QR label is ready to print. Keep scale at 100% for an 8 cm QR code.');
    } catch {
      toast.error('Could not open the print view. Please try again.');
    } finally {
      setPrintingId(null);
    }
  };

  const handleArchive = (bag) => {
    if (!window.confirm(`Archive ${bag.bagName}? Its QR label will be revoked.`)) return;
    const res = archiveBag(bag.id, user);
    if (res.ok) toast.success('Bag archived.');
    else toast.error(res.error || 'Could not archive the bag.');
  };

  const listMode = LIST_MODES.has(tab) ? tab : 'all';

  return (
    <div className="space-y-5">
      <PageHeader title="Bag Management" subtitle={TAB_COPY[tab] || TAB_COPY.all} />

      <div
        role="tablist"
        aria-label="Bag Management sections"
        className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-sm"
      >
        {TABS.map(({ key, label, icon: Icon }) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(key)}
              className={cn(
                'inline-flex min-h-[40px] items-center gap-2 rounded-xl px-3.5 text-[12.5px] font-semibold transition',
                active
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-navy-900',
              )}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>

      {tab === 'register' && (
        <div className="mx-auto w-full max-w-3xl">
          <BagRegistrationForm onClose={() => setTab('all')} />
        </div>
      )}

      {tab === 'scanner' && <BagScannerPanel onOpenRegister={() => setTab('register')} />}

      {LIST_MODES.has(tab) && (
        <Card className="p-4 sm:p-5">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_200px]">
            <SearchInput
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search bag name, ID or category…"
            />
            <Select aria-label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </Select>
          </div>

          {bags.length === 0 ? (
            <div className="mt-4 rounded-2xl border border-dashed border-slate-200 p-8 text-center text-slate-500">
              <Package className="mx-auto mb-3 h-10 w-10 text-slate-300" aria-hidden="true" />
              <p className="text-[13.5px] font-semibold text-navy-900">
                {(state.bags || []).length === 0 ? 'No bags registered yet.' : 'No bags match the current filters.'}
              </p>
              {(state.bags || []).length === 0 && (
                <p className="mt-1 text-[12.5px]">
                  Register a bag to generate its secure QR code and start adding parts.{' '}
                  <button
                    type="button"
                    onClick={() => setTab('register')}
                    className="font-semibold text-blue-700 hover:underline"
                  >
                    Register New Bag
                  </button>
                </p>
              )}
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200/80">
              <table className="w-full min-w-[900px] text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-left text-[10px] uppercase tracking-wide text-slate-500">
                    <th className="px-3 py-3 font-semibold">Bag</th>
                    <th className="px-3 py-3 font-semibold">Category</th>
                    <th className="px-3 py-3 font-semibold">Dimensions</th>
                    <th className="px-3 py-3 font-semibold">Empty Weight</th>
                    <th className="px-3 py-3 font-semibold">Gross / Capacity</th>
                    {listMode === 'contents' && <th className="px-3 py-3 font-semibold">Parts</th>}
                    <th className="px-3 py-3 font-semibold">Status</th>
                    <th className="px-3 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {bags.map((bag) => {
                    const summary = getBagWeightSummary(bag.id, state);
                    const contents = contentsByBag.get(bag.id) || [];
                    return (
                      <tr key={bag.id} className="border-b last:border-b-0 hover:bg-slate-50/60">
                        <td className="px-3 py-3">
                          <button
                            type="button"
                            onClick={() => navigate(`/admin/bags/${bag.id}`)}
                            className="block max-w-[220px] truncate text-left text-[13px] font-bold text-blue-700 hover:text-blue-800"
                          >
                            {bag.bagName}
                          </button>
                          <p className="mt-0.5 max-w-[220px] truncate font-mono text-[10.5px] text-slate-400">{bag.id}</p>
                        </td>
                        <td className="px-3 py-3 text-[12.5px] text-navy-900">{bag.bagCategory || '—'}</td>
                        <td className="px-3 py-3 text-[12.5px] text-navy-900">
                          <BagDimensions bag={bag} />
                        </td>
                        <td className="px-3 py-3 text-[12.5px] text-navy-900">
                          {summary ? `${summary.emptyBagWeight} ${summary.displayUnit}` : '—'}
                        </td>
                        <td className="px-3 py-3 text-[12.5px] text-navy-900">
                          {summary ? (
                            <>
                              <span className="font-semibold">{summary.grossWeight.toFixed(2).replace(/\.00$/, '')} {summary.displayUnit}</span>
                              <span className="text-slate-400">
                                {' '}/ {summary.maxLoadCapacity !== null ? `${summary.maxLoadCapacity} ${summary.displayUnit}` : 'No limit'}
                              </span>
                              {summary.overweight && <Badge tone="red" className="ml-1.5">Over</Badge>}
                              {summary.hasMissingWeights && <Badge tone="amber" className="ml-1.5">Incomplete</Badge>}
                            </>
                          ) : '—'}
                        </td>
                        {listMode === 'contents' && (
                          <td className="px-3 py-3 text-[12.5px] text-navy-900">
                            {contents.length} part{contents.length === 1 ? '' : 's'}
                          </td>
                        )}
                        <td className="px-3 py-3">
                          <Badge tone={bag.status === 'active' ? 'teal' : 'slate'} dot>
                            {bag.status === 'active' ? 'Active' : 'Archived'}
                          </Badge>
                          <p className="mt-1 text-[10.5px] text-slate-400">{formatDate(bag.registrationDate)}</p>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <Button variant="secondary" size="sm" onClick={() => navigate(`/admin/bags/${bag.id}`)}>
                              View
                            </Button>
                            {listMode !== 'reports' && (
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handlePrint(bag)}
                                loading={printingId === bag.id}
                                disabled={bag.status !== 'active'}
                              >
                                <Printer className="h-3.5 w-3.5" aria-hidden="true" /> Print Label
                              </Button>
                            )}
                            <BagPdfReport
                              bagId={bag.id}
                              variant="outline"
                              size="sm"
                              label={listMode === 'reports' ? 'Download PDF' : 'PDF'}
                            />
                            {listMode === 'reports' && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => handlePrint(bag)}
                                loading={printingId === bag.id}
                                disabled={bag.status !== 'active'}
                              >
                                <Printer className="h-3.5 w-3.5" aria-hidden="true" /> Label
                              </Button>
                            )}
                            {bag.status === 'active' && (
                              <Button variant="dangerSoft" size="sm" onClick={() => handleArchive(bag)}>
                                <Archive className="h-3.5 w-3.5" aria-hidden="true" /> Archive
                              </Button>
                            )}
                            <Button variant="dangerSoft" size="sm" onClick={() => setDeleteTarget(bag)}>
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <BagDeleteModal
        open={Boolean(deleteTarget)}
        bag={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={() => setDeleteTarget(null)}
      />
    </div>
  );
}
