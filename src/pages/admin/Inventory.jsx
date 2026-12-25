import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Archive,
  Boxes,
  Eye,
  Package,
  Pencil,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Tag,
  Trash2,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  IconButton,
  Modal,
  PageHeader,
  ProgressBar,
  SearchInput,
  Select,
} from '../../components/ui';
import {
  DamageRemoveModal,
  ItemDetailsModal,
  ItemFormModal,
  QrCodeModal,
  SecureDeleteModal,
} from '../../components/inventory/InventoryModals';
import { ItemImage } from '../../components/inventory/ItemImage';
import AddItem from './AddItem';
import LabelSheet from './LabelSheet';
import { useStore } from '../../lib/store';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { archiveItem, restoreItem } from '../../lib/services';
import { itemStatus } from '../../lib/metrics';
import { STATUS_META, cn, formatDateTime } from '../../lib/utils';
import { canAccess } from '../../lib/permissions';

const STATUS_OPTIONS = [
  { value: 'all', label: 'All availability' },
  { value: 'available', label: 'In stock' },
  { value: 'low', label: 'Low stock' },
  { value: 'out', label: 'Out of stock' },
  { value: 'archived', label: 'Archived' },
];

export default function Inventory() {
  const state = useStore();
  const { user } = useAuth();
  const canEntry = canAccess(user, 'inventory', 'entry');
  const canManage = canAccess(user, 'inventory', 'full');
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const urlQuery = searchParams.get('q') || '';

  const [search, setSearch] = useState(urlQuery);
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');
  const [tracking, setTracking] = useState('all');

  const [detailId, setDetailId] = useState(null);
  const [formState, setFormState] = useState(null); // { item } | null
  const [qrItem, setQrItem] = useState(null);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [damageOpen, setDamageOpen] = useState(false);
  const [labelsState, setLabelsState] = useState({ open: false, ids: null, fromAdded: false });

  useEffect(() => {
    if (urlQuery) {
      setSearch(urlQuery);
      setStatus('all');
      setCategory('all');
      setTracking('all');
    }
  }, [urlQuery]);

  const categories = useMemo(
    () => [...new Set(state.inventory.map((i) => i.category))].sort((a, b) => a.localeCompare(b)),
    [state.inventory],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return state.inventory
      .filter((item) => {
        const st = itemStatus(item);
        if (status === 'archived') {
          if (!item.archived) return false;
        } else {
          if (item.archived) return false;
          if (status !== 'all' && st !== status) return false;
        }
        if (category !== 'all' && item.category !== category) return false;
        if (tracking !== 'all' && item.trackingType !== tracking) return false;
        if (term) {
          const haystack = `${item.name} ${item.itemCode} ${item.category} ${item.location} ${item.description}`.toLowerCase();
          if (!haystack.includes(term)) return false;
        }
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [state.inventory, search, category, status, tracking]);

  const printable = useMemo(() => filtered.filter((i) => !i.archived), [filtered]);
  const detailItem = detailId ? state.inventory.find((i) => i.id === detailId) || null : null;
  const hasFilters = search.trim() || category !== 'all' || status !== 'all' || tracking !== 'all';

  const resetFilters = () => {
    setSearch('');
    setCategory('all');
    setStatus('all');
    setTracking('all');
  };

  const confirmArchive = () => {
    if (!archiveTarget) return;
    const res = archiveItem(archiveTarget.id, user);
    if (res.ok) toast.success(`${archiveTarget.name} archived`);
    else toast.error(res.error);
    setArchiveTarget(null);
  };

  const handleRestore = (item) => {
    const res = restoreItem(item.id, user);
    if (res.ok) toast.success(`${item.name} restored to inventory`);
    else toast.error(res.error);
    setDetailId(null);
  };

  const openDetails = (item) => setDetailId(item.id);
  const openEdit = (item) => {
    setDetailId(null);
    setFormState({ item });
  };
  const openQr = (item) => {
    setDetailId(null);
    setQrItem(item);
  };
  const openArchive = (item) => {
    setDetailId(null);
    setArchiveTarget(item);
  };
  const openDelete = (item) => {
    setDetailId(null);
    setArchiveTarget(null);
    setDeleteTarget(item);
  };

  const visibleUnits = filtered.filter((i) => !i.archived).reduce((s, i) => s + i.quantityAvailable, 0);

  const openLabels = () => {
    setLabelsState({
      open: true,
      ids: printable.length > 0 ? printable.map((i) => i.id) : null,
      fromAdded: false,
    });
  };
  const closeLabels = () => setLabelsState((s) => ({ ...s, open: false }));
  const handleItemsCreated = (ids) => {
    setAddOpen(false);
    setLabelsState({ open: true, ids, fromAdded: true });
  };
  const switchToAddItem = () => {
    setLabelsState((s) => ({ ...s, open: false }));
    setAddOpen(true);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Inventory"
        subtitle="Search, filter and manage every tracked component in the lab."
        actions={
          <>
            <Button variant="secondary" size="md" onClick={openLabels}>
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Print labels</span>
              <span className="sm:hidden">Labels</span>
            </Button>
            {canEntry && (
              <Button variant="primary" size="md" onClick={() => setAddOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add item
              </Button>
            )}
            {canManage && (
              <Button variant="danger" size="md" onClick={() => setDamageOpen(true)}>
                <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Damage / Remove</span>
                <span className="sm:hidden">Damage</span>
              </Button>
            )}
          </>
        }
      />

      {/* Filters */}
      <Card className="p-3 sm:p-4">
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_repeat(3,minmax(0,190px))]">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search name, code, location…"
            className="sm:col-span-2 lg:col-span-1"
          />
          <Select aria-label="Filter by category" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="all">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </Select>
          <Select aria-label="Filter by availability" value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </Select>
          <Select aria-label="Filter by tracking type" value={tracking} onChange={(e) => setTracking(e.target.value)}>
            <option value="all">All tracking types</option>
            <option value="bulk">Bulk quantity</option>
            <option value="individual">Individual asset</option>
          </Select>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <p>
            Showing <span className="font-semibold text-navy-900">{filtered.length}</span> item{filtered.length === 1 ? '' : 's'}
            {status !== 'archived' && (
              <> · <span className="font-semibold text-teal-700">{visibleUnits}</span> units available</>
            )}
          </p>
          {hasFilters && (
            <button type="button" onClick={resetFilters} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-semibold text-blue-700 transition hover:bg-blue-50">
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Clear filters
            </button>
          )}
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={hasFilters ? SlidersHorizontal : Package}
            title={hasFilters ? 'No items match these filters' : 'Your inventory is empty'}
            description={
              hasFilters
                ? 'Try a different search term or clear the filters to see all components.'
                : 'Add your first component to start tracking stock, QR labels and allocations.'
            }
            action={
              hasFilters ? (
                <Button variant="secondary" size="md" onClick={resetFilters}>Clear filters</Button>
              ) : canEntry ? (
                <Button variant="primary" size="md" onClick={() => setAddOpen(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" /> Add item
                </Button>
              ) : null
            }
          />
        </Card>
      ) : (
        <>
          {/* Desktop table */}
          <Card className="hidden overflow-hidden lg:block">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] uppercase tracking-wide text-slate-500">
                    <th className="px-5 py-3 font-semibold">Component</th>
                    <th className="px-4 py-3 font-semibold">Category</th>
                    <th className="px-4 py-3 font-semibold">Stock</th>
                    <th className="px-4 py-3 font-semibold">Location</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((item) => {
                    const st = itemStatus(item);
                    const meta = STATUS_META[st];
                    const pct = item.quantityTotal ? (item.quantityAvailable / item.quantityTotal) * 100 : 0;
                    return (
                      <tr key={item.id} className="group transition-colors hover:bg-slate-50/60">
                        <td className="px-5 py-3">
                          <button type="button" onClick={() => openDetails(item)} className="flex items-center gap-3 text-left">
                            <ItemImage item={item} />
                            <span className="min-w-0">
                              <span className="block truncate font-semibold text-navy-900 group-hover:text-blue-700">{item.name}</span>
                              <span className="block text-xs text-slate-500">
                                {item.itemCode} · {item.trackingType === 'individual' ? 'Individual asset' : 'Bulk tracked'}
                              </span>
                            </span>
                          </button>
                        </td>
                        <td className="px-4 py-3 text-[13px] text-slate-600">{item.category}</td>
                        <td className="px-4 py-3">
                          <div className="w-32">
                            <p className="text-[13px] font-semibold text-navy-900">
                              {item.quantityAvailable} <span className="font-normal text-slate-400">/ {item.quantityTotal} {item.unit}</span>
                            </p>
                            <ProgressBar value={pct} tone={st === 'out' ? 'red' : st === 'low' ? 'amber' : 'teal'} className="mt-1.5" />
                          </div>
                        </td>
                        <td className="max-w-[190px] truncate px-4 py-3 text-[13px] text-slate-600">{item.location}</td>
                        <td className="px-4 py-3">
                          <Badge tone={meta.tone} dot>{meta.label}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <IconButton label="View details" size="iconSm" onClick={() => openDetails(item)}>
                              <Eye className="h-4 w-4" />
                            </IconButton>
                            <IconButton label="View QR label" size="iconSm" onClick={() => openQr(item)}>
                              <QrCode className="h-4 w-4" />
                            </IconButton>
                            {canManage && (
                              <>
                                <IconButton label="Edit item" size="iconSm" onClick={() => openEdit(item)}>
                                  <Pencil className="h-4 w-4" />
                                </IconButton>
                                {item.archived ? (
                                  <IconButton label="Restore item" size="iconSm" onClick={() => handleRestore(item)}>
                                    <RotateCcw className="h-4 w-4" />
                                  </IconButton>
                                ) : (
                                  <IconButton label="Archive item" size="iconSm" onClick={() => openArchive(item)} className="hover:bg-amber-50 hover:text-amber-700">
                                    <Archive className="h-4 w-4" />
                                  </IconButton>
                                )}
                                <IconButton label="Delete item permanently" size="iconSm" onClick={() => openDelete(item)} className="hover:bg-rose-50 hover:text-rose-600">
                                  <Trash2 className="h-4 w-4" />
                                </IconButton>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile cards */}
          <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
            {filtered.map((item) => {
              const st = itemStatus(item);
              const meta = STATUS_META[st];
              const pct = item.quantityTotal ? (item.quantityAvailable / item.quantityTotal) * 100 : 0;
              return (
                <Card key={item.id} className="flex flex-col p-4">
                  <div className="flex items-start gap-3">
                    <ItemImage item={item} />
                    <div className="min-w-0 flex-1">
                      <button type="button" onClick={() => openDetails(item)} className="block w-full text-left">
                        <p className="line-clamp-2 text-[14.5px] font-semibold leading-snug text-navy-900">{item.name}</p>
                      </button>
                      <p className="mt-0.5 text-xs text-slate-500">{item.itemCode} · {item.category}</p>
                    </div>
                    <Badge tone={meta.tone}>{meta.label}</Badge>
                  </div>

                  <div className="mt-3.5 rounded-xl bg-slate-50 px-3 py-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500">Available</span>
                      <span className="font-semibold text-navy-900">
                        {item.quantityAvailable} of {item.quantityTotal} {item.unit}
                      </span>
                    </div>
                    <ProgressBar value={pct} tone={st === 'out' ? 'red' : st === 'low' ? 'amber' : 'teal'} className="mt-2" />
                    <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="truncate">{item.location}</span>
                      <span className="shrink-0">{item.trackingType === 'individual' ? 'Individual asset' : 'Bulk tracked'}</span>
                    </div>
                  </div>

                  <div className="mt-3.5 flex items-center gap-2">
                    <Button variant="secondary" size="md" onClick={() => openDetails(item)} className="flex-1">
                      <Eye className="h-4 w-4" aria-hidden="true" /> Details
                    </Button>
                    <IconButton label="View QR label" variant="secondary" onClick={() => openQr(item)}>
                      <QrCode className="h-4 w-4" />
                    </IconButton>
                    {canManage && (
                      <>
                        <IconButton label="Edit item" variant="secondary" onClick={() => openEdit(item)}>
                          <Pencil className="h-4 w-4" />
                        </IconButton>
                        {item.archived ? (
                          <IconButton label="Restore item" variant="secondary" onClick={() => handleRestore(item)}>
                            <RotateCcw className="h-4 w-4" />
                          </IconButton>
                        ) : (
                          <IconButton label="Archive item" variant="secondary" onClick={() => openArchive(item)}>
                            <Archive className="h-4 w-4" />
                          </IconButton>
                        )}
                      </>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
          <p className="px-1 text-[11px] text-slate-400 lg:hidden">
            {filtered.length} item{filtered.length === 1 ? '' : 's'} · archived items can be restored from the Archived filter.
          </p>
        </>
      )}

      {/* Modals */}
      {detailItem && (
        <ItemDetailsModal
          open
          item={detailItem}
          onClose={() => setDetailId(null)}
          onEdit={openEdit}
          onShowQr={openQr}
          onArchive={openArchive}
          onRestore={handleRestore}
          onDelete={openDelete}
        />
      )}
      {formState && (
        <ItemFormModal open item={formState.item} onClose={() => setFormState(null)} />
      )}
      {qrItem && <QrCodeModal open item={qrItem} onClose={() => setQrItem(null)} />}

      <DamageRemoveModal open={damageOpen} onClose={() => setDamageOpen(false)} />

      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add inventory items"
        description="Register a single component or several at once. Every new item gets a signed QR sticker you can print right away."
        size="xl"
      >
        <AddItem embedded onClose={() => setAddOpen(false)} onCreated={handleItemsCreated} />
      </Modal>

      <Modal
        open={labelsState.open}
        onClose={closeLabels}
        title="QR label sheet"
        description="Pick items, preview the A4 sheet and print secure 30 mm QR stickers."
        size="xl"
      >
        {labelsState.open && (
          <LabelSheet
            key={labelsState.ids ? labelsState.ids.join(',') : `all-${labelsState.fromAdded ? 'added' : 'plain'}`}
            embedded
            initialItemIds={labelsState.ids}
            fromAdded={labelsState.fromAdded}
            onAddItem={switchToAddItem}
          />
        )}
      </Modal>
      <SecureDeleteModal
        open={Boolean(deleteTarget)}
        item={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={confirmArchive}
        title={archiveTarget ? `Archive ${archiveTarget.name}?` : 'Archive item?'}
        description="Archived items are hidden from allocations and default inventory views. You can restore them later from the Archived filter. Items with active allocations cannot be archived."
        confirmLabel="Archive item"
        tone="danger"
      />

      {/* keep last-updated hint available for detail debugging without clutter */}
      <span className="sr-only">
        {detailItem ? `Last updated ${formatDateTime(detailItem.updatedAt)}` : ''}
      </span>
    </div>
  );
}
