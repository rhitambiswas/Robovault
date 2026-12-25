import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Building2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Package,
  RotateCcw,
  UserRound,
} from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  SearchInput,
  Select,
  buttonClasses,
} from '../ui';
import { allocationStatus } from '../../lib/metrics';
import { recipientOf } from '../../lib/services';
import { STATUS_META, cn, dueLabel, formatDateShort } from '../../lib/utils';

const VIEWS = [
  { value: 'people', label: 'By person', icon: UserRound },
  { value: 'items', label: 'By item', icon: Package },
];

function holderKey(row) {
  if (row.recipient.type === 'external') {
    const slug = [row.recipient.name, row.recipient.team, row.recipient.contact]
      .map((part) => String(part || '').trim().toLowerCase())
      .join('|');
    return `ext:${slug || row.id}`;
  }
  return `usr:${row.participantId || row.recipient.name}`;
}

function AllocationLine({ row, showHolder, onManage }) {
  const meta = STATUS_META[row.status] || STATUS_META.active;
  const itemMissing = !row.item;
  const external = row.recipient.type === 'external';
  const title = showHolder ? row.recipient.name : row.itemName;
  const subtitle = showHolder
    ? external
      ? [row.recipient.team, row.recipient.contact, row.recipient.idNumber && `ID ${row.recipient.idNumber}`]
        .filter(Boolean)
        .join(' · ')
      : [row.user?.rollNo, row.user?.event].filter(Boolean).join(' · ')
    : `${row.itemCode}${row.notes ? ` · ${row.notes}` : ''}`;
  const canManage = row.active && !itemMissing && onManage;

  return (
    <li
      className={cn(
        'flex flex-col gap-2.5 rounded-xl border border-slate-200/80 bg-white px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between',
        !row.active && 'opacity-75',
      )}
    >
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="break-words text-[13px] font-semibold text-navy-900">{title}</p>
          {showHolder && external && <Badge tone="violet">Outside team</Badge>}
          {showHolder && !external && <Badge tone="slate">Team member</Badge>}
          {itemMissing && <Badge tone="amber">Deleted item</Badge>}
        </div>
        {subtitle && <p className="mt-0.5 break-words text-[11.5px] leading-relaxed text-slate-500">{subtitle}</p>}
        <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
          <span className="font-semibold text-navy-800">{row.quantity} {row.unit}</span>
          {' · '}allocated {formatDateShort(row.allocatedAt)}
          {' · '}
          {row.returnedAt
            ? `returned ${formatDateShort(row.returnedAt)}`
            : `${dueLabel(row.expectedReturnAt)} (${formatDateShort(row.expectedReturnAt)})`}
        </p>
      </div>
      <div className="flex shrink-0 items-center justify-between gap-2 sm:justify-end">
        <Badge tone={meta.tone}>{meta.label}</Badge>
        {canManage && (
          <Button variant="secondary" size="sm" onClick={() => onManage(row.itemId)}>
            Manage <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        )}
      </div>
    </li>
  );
}

/**
 * "Who has what" lookup for the QR Scanner page. Answers two questions:
 *  1. Given a person (team member or outside team), what do they currently hold?
 *  2. Given an item, who holds it and how many units are out?
 * Returned history can be included, and any active allocation can jump
 * straight back into the scanner workflow for that item.
 */
export default function AllocationLookup({ state, onManage }) {
  const [view, setView] = useState('people');
  const [scope, setScope] = useState('active');
  const [typeFilter, setTypeFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(() => new Set());

  const rows = useMemo(
    () =>
      state.allocations.map((a) => {
        const item = state.inventory.find((i) => i.id === a.itemId) || null;
        const recipient = recipientOf(a);
        const user = recipient.type === 'participant'
          ? state.users.find((u) => u.id === a.participantId) || null
          : null;
        return {
          ...a,
          item,
          recipient,
          user,
          status: allocationStatus(a, state.returnRequests),
          unit: item?.unit || 'units',
          itemCode: item?.itemCode || '—',
          active: !a.returnedAt && a.quantity > 0,
        };
      }),
    [state.allocations, state.inventory, state.returnRequests, state.users],
  );

  const stats = useMemo(() => {
    const active = rows.filter((r) => r.active);
    return {
      allocations: active.length,
      units: active.reduce((sum, r) => sum + r.quantity, 0),
      holders: new Set(active.map(holderKey)).size,
      overdue: active.filter((r) => r.status === 'overdue').length,
    };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const term = query.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (scope === 'active' && !r.active) return false;
        if (typeFilter !== 'all' && r.recipient.type !== typeFilter) return false;
        if (term) {
          const hay = [
            r.itemName,
            r.itemCode,
            r.recipient.name,
            r.recipient.team,
            r.recipient.contact,
            r.recipient.idNumber,
            r.notes,
            r.allocatedByName,
            r.user?.rollNo,
            r.user?.event,
            r.user?.team,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(term)) return false;
        }
        return true;
      })
      .sort((a, b) => new Date(b.allocatedAt) - new Date(a.allocatedAt));
  }, [rows, scope, typeFilter, query]);

  const peopleGroups = useMemo(() => {
    const map = new Map();
    filteredRows.forEach((row) => {
      const key = holderKey(row);
      if (!map.has(key)) {
        map.set(key, {
          key: `person:${key}`,
          recipient: row.recipient,
          user: row.user,
          rows: [],
        });
      }
      map.get(key).rows.push(row);
    });
    return [...map.values()]
      .map((group) => {
        const activeRows = group.rows.filter((r) => r.active);
        return {
          ...group,
          activeCount: activeRows.length,
          activeUnits: activeRows.reduce((sum, r) => sum + r.quantity, 0),
          overdueCount: activeRows.filter((r) => r.status === 'overdue').length,
          totalUnits: group.rows.reduce((sum, r) => sum + r.quantity, 0),
        };
      })
      .sort((a, b) => b.activeCount - a.activeCount || a.recipient.name.localeCompare(b.recipient.name));
  }, [filteredRows]);

  const itemGroups = useMemo(() => {
    const map = new Map();
    filteredRows.forEach((row) => {
      const code = row.item?.id || `missing:${row.itemName}`;
      if (!map.has(code)) {
        map.set(code, {
          key: `item:${code}`,
          itemId: row.item?.id || null,
          itemName: row.item?.name || row.itemName,
          itemCode: row.itemCode,
          unit: row.unit,
          rows: [],
        });
      }
      map.get(code).rows.push(row);
    });
    return [...map.values()]
      .map((group) => {
        const activeRows = group.rows.filter((r) => r.active);
        const holderKeys = new Set(activeRows.map(holderKey));
        return {
          ...group,
          activeCount: activeRows.length,
          holders: holderKeys.size,
          activeUnits: activeRows.reduce((sum, r) => sum + r.quantity, 0),
          returnedCount: group.rows.length - activeRows.length,
        };
      })
      .sort((a, b) => b.activeUnits - a.activeUnits || a.itemName.localeCompare(b.itemName));
  }, [filteredRows]);

  const groups = view === 'people' ? peopleGroups : itemGroups;
  const hasFilters = Boolean(query.trim()) || typeFilter !== 'all' || scope !== 'active';

  const toggle = (key) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const resetFilters = () => {
    setQuery('');
    setTypeFilter('all');
    setScope('active');
  };

  const statTiles = [
    { label: 'Active allocations', value: stats.allocations, tone: 'text-navy-900' },
    { label: 'Units out right now', value: stats.units, tone: 'text-blue-700' },
    { label: 'People holding items', value: stats.holders, tone: 'text-teal-700' },
    { label: 'Overdue', value: stats.overdue, tone: stats.overdue > 0 ? 'text-rose-600' : 'text-navy-900' },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {statTiles.map((tile) => (
          <Card key={tile.label} className="p-3.5 sm:p-4">
            <p className="text-[11.5px] font-medium text-slate-500">{tile.label}</p>
            <p className={cn('mt-1 font-display text-2xl font-extrabold leading-none tracking-tight', tile.tone)}>
              {tile.value}
            </p>
          </Card>
        ))}
      </div>

      <Card className="p-3 sm:p-4">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-[auto_190px_190px_minmax(0,1fr)] lg:items-center">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 sm:col-span-2 lg:col-span-1" role="tablist" aria-label="Group allocations">
            {VIEWS.map(({ value, label, icon: Icon }) => {
              const active = view === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setView(value)}
                  className={cn(
                    'inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg px-3.5 text-[12.5px] font-semibold transition',
                    active ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500 hover:text-navy-800',
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </div>

          <Select aria-label="Show active or all allocations" value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="active">Currently allotted</option>
            <option value="all">Include returned history</option>
          </Select>

          <Select aria-label="Filter by recipient type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="all">All recipients</option>
            <option value="participant">Team participants</option>
            <option value="external">Outside team</option>
          </Select>

          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search person, team, item, code…"
            className="sm:col-span-2 lg:col-span-1"
          />
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <p>
            Showing <span className="font-semibold text-navy-900">{filteredRows.length}</span> allocation
            {filteredRows.length === 1 ? '' : 's'}
            {view === 'people'
              ? ` · ${peopleGroups.length} ${peopleGroups.length === 1 ? 'person' : 'people'}`
              : ` · ${itemGroups.length} ${itemGroups.length === 1 ? 'item' : 'items'}`}
            {scope === 'active' ? ' · active only' : ' · active and returned'}
          </p>
          <div className="flex items-center gap-1">
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-semibold text-blue-700 transition hover:bg-blue-50"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Clear filters
              </button>
            )}
            <Link to="/admin/allocations" className={buttonClasses({ variant: 'ghost', size: 'sm', className: '!px-2 text-blue-700' })}>
              Full allocations <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </Card>

      {rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={ClipboardList}
            title="Nothing has been allotted yet"
            description="Allocate an item to a team participant or an outside team member and it will appear here, grouped by person and by item."
            action={
              <Link to="/admin/inventory" className={buttonClasses({ variant: 'primary', size: 'md' })}>
                Open inventory
              </Link>
            }
          />
        </Card>
      ) : groups.length === 0 ? (
        <Card>
          <EmptyState
            icon={ClipboardList}
            title="No allocations match these filters"
            description="Try a different name, item code or switch back to currently allotted items."
            action={
              <Button variant="secondary" size="md" onClick={resetFilters}>
                Clear filters
              </Button>
            }
          />
        </Card>
      ) : view === 'people' ? (
        <div className="space-y-3">
          {peopleGroups.map((group) => {
            const open = expanded.has(group.key);
            const { recipient, user } = group;
            const external = recipient.type === 'external';
            const roleLine = external
              ? [recipient.team, recipient.contact, recipient.idNumber && `ID ${recipient.idNumber}`].filter(Boolean).join(' · ')
              : [user?.rollNo, user?.event, user?.team].filter(Boolean).join(' · ');
            return (
              <Card key={group.key} className="overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggle(group.key)}
                  aria-expanded={open}
                  className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-slate-50/70 sm:px-5"
                >
                  {external ? (
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-violet-50 text-violet-600" aria-hidden="true">
                      <Building2 className="h-[18px] w-[18px]" />
                    </span>
                  ) : (
                    <Avatar name={recipient.name} size="md" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="break-words text-[14px] font-semibold text-navy-900">{recipient.name}</span>
                      <Badge tone={external ? 'violet' : 'slate'}>{external ? 'Outside team' : 'Team member'}</Badge>
                      {group.overdueCount > 0 && <Badge tone="red">{group.overdueCount} overdue</Badge>}
                    </span>
                    {roleLine && <span className="mt-0.5 block break-words text-xs leading-relaxed text-slate-500">{roleLine}</span>}
                    <span className="mt-1 block text-[11.5px] text-slate-500">
                      {group.activeCount > 0 ? (
                        <>
                          <span className="font-semibold text-navy-800">{group.activeCount} {group.activeCount === 1 ? 'item' : 'items'}</span>
                          {' · '}{group.activeUnits} unit{group.activeUnits === 1 ? '' : 's'} currently held
                        </>
                      ) : (
                        'No items currently held'
                      )}
                      {scope === 'all' && group.rows.length > group.activeCount
                        ? ` · ${group.rows.length - group.activeCount} returned`
                        : ''}
                    </span>
                  </span>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400" aria-hidden="true">
                    {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </span>
                </button>
                {open && (
                  <ul className="space-y-2 border-t border-slate-100 bg-slate-50/60 px-3 py-3 sm:px-5">
                    {group.rows.map((row) => (
                      <AllocationLine key={row.id} row={row} showHolder={false} onManage={onManage} />
                    ))}
                  </ul>
                )}
              </Card>
            );
          })}
        </div>
      ) : (
        <div className="space-y-3">
          {itemGroups.map((group) => {
            const open = expanded.has(group.key);
            return (
              <Card key={group.key} className="overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggle(group.key)}
                  aria-expanded={open}
                  className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition hover:bg-slate-50/70 sm:px-5"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600" aria-hidden="true">
                    <Package className="h-[18px] w-[18px]" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[14px] font-semibold text-navy-900">{group.itemName}</span>
                    <span className="mt-0.5 block text-xs text-slate-500">
                      {group.itemCode}
                      {!group.itemId ? ' · deleted from inventory' : ''}
                      {' · '}{group.holders} {group.holders === 1 ? 'holder' : 'holders'}
                      {' · '}<span className="font-semibold text-navy-800">{group.activeUnits} {group.unit}</span> out
                      {group.returnedCount > 0 && scope === 'all' ? ` · ${group.returnedCount} returned` : ''}
                    </span>
                  </span>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400" aria-hidden="true">
                    {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </span>
                </button>
                {open && (
                  <ul className="space-y-2 border-t border-slate-100 bg-slate-50/60 px-3 py-3 sm:px-5">
                    {group.rows.map((row) => (
                      <AllocationLine key={row.id} row={row} showHolder onManage={onManage} />
                    ))}
                  </ul>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
