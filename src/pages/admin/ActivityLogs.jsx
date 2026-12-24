import { useEffect, useMemo, useState } from 'react';
import {
  ClipboardList,
  Download,
  History,
  LogIn,
  Package,
  RotateCcw,
  Settings,
  Undo2,
  UserPlus,
  Wallet,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  SearchInput,
} from '../../components/ui';
import { useStore } from '../../lib/store';
import { useToast } from '../../context/ToastContext';
import {
  cn,
  downloadFile,
  formatDateTime,
  relativeTime,
  toCsv,
} from '../../lib/utils';

const TYPE_META = {
  inventory: { label: 'Inventory', icon: Package, wrap: 'bg-blue-50 text-blue-600' },
  allocation: { label: 'Allocations', icon: ClipboardList, wrap: 'bg-indigo-50 text-indigo-600' },
  return: { label: 'Returns', icon: Undo2, wrap: 'bg-teal-50 text-teal-600' },
  finance: { label: 'Finance', icon: Wallet, wrap: 'bg-amber-50 text-amber-600' },
  participant: { label: 'Participants', icon: UserPlus, wrap: 'bg-violet-50 text-violet-600' },
  auth: { label: 'Sign-ins', icon: LogIn, wrap: 'bg-slate-100 text-slate-600' },
  system: { label: 'System', icon: Settings, wrap: 'bg-navy-900/[0.06] text-navy-800' },
};

const FILTER_ORDER = ['all', 'inventory', 'allocation', 'return', 'finance', 'participant', 'auth', 'system'];
const PAGE_SIZE = 25;

export default function ActivityLogs() {
  const state = useStore();
  const toast = useToast();
  const [type, setType] = useState('all');
  const [search, setSearch] = useState('');
  const [visible, setVisible] = useState(PAGE_SIZE);

  useEffect(() => {
    setVisible(PAGE_SIZE);
  }, [type, search]);

  const logs = useMemo(
    () => [...(state.logs || [])].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
    [state.logs],
  );

  const counts = useMemo(() => {
    const c = { all: logs.length };
    logs.forEach((log) => {
      c[log.type] = (c[log.type] || 0) + 1;
    });
    return c;
  }, [logs]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (type !== 'all' && log.type !== type) return false;
      if (term) {
        const hay = `${log.action} ${log.detail} ${log.actorName} ${TYPE_META[log.type]?.label || log.type}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [logs, type, search]);

  const hasFilters = type !== 'all' || search.trim().length > 0;
  const reset = () => {
    setType('all');
    setSearch('');
  };

  const exportCsv = () => {
    if (filtered.length === 0) {
      toast.info('No activity to export with the current filters.');
      return;
    }
    const rows = [
      ['Timestamp', 'Type', 'Action', 'Detail', 'Actor'],
      ...filtered.map((log) => [
        formatDateTime(log.createdAt),
        TYPE_META[log.type]?.label || log.type,
        log.action,
        log.detail,
        log.actorName,
      ]),
    ];
    downloadFile('robovault-activity-logs.csv', toCsv(rows));
    toast.success(`${filtered.length} activit${filtered.length === 1 ? 'y' : 'ies'} exported`);
  };

  const shown = filtered.slice(0, visible);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Activity Logs"
        subtitle="A chronological audit trail of every inventory change, allocation, return, finance entry and sign-in."
        actions={
          <Button variant="secondary" size="md" onClick={exportCsv}>
            <Download className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Export CSV</span>
            <span className="sm:hidden">Export</span>
          </Button>
        }
      />

      <Card className="p-3 sm:p-4">
        <div className="flex flex-col gap-3">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search action, detail or team member…"
            className="w-full sm:max-w-md"
          />
          <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {FILTER_ORDER.map((key) => {
              const active = type === key;
              const meta = TYPE_META[key];
              const count = counts[key] || 0;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setType(key)}
                  aria-pressed={active}
                  className={cn(
                    'inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[12.5px] font-semibold transition',
                    active
                      ? 'border-blue-300 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50',
                  )}
                >
                  {meta?.label || 'All activity'}
                  <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-bold', active ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600')}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500">
          <p>
            Showing <span className="font-semibold text-navy-900">{filtered.length}</span> of {logs.length} logged action{logs.length === 1 ? '' : 's'}
            {hasFilters ? ' matching your filters' : ''}
          </p>
          {hasFilters && (
            <button
              type="button"
              onClick={reset}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-semibold text-blue-700 transition hover:bg-blue-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Clear filters
            </button>
          )}
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={History}
            title={hasFilters ? 'No activity matches these filters' : 'No activity logged yet'}
            description={
              hasFilters
                ? 'Try a different keyword or choose another activity type.'
                : 'Allocations, returns, inventory edits, finance entries and sign-ins will appear here as they happen.'
            }
            action={hasFilters ? <Button variant="secondary" size="md" onClick={reset}>Clear filters</Button> : null}
          />
        </Card>
      ) : (
        <>
          {/* Desktop table-like timeline */}
          <Card className="hidden overflow-hidden md:block">
            <div className="hidden grid-cols-[minmax(0,1fr)_180px_170px] gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 lg:grid">
              <span>Activity</span>
              <span>Actor</span>
              <span className="text-right">When</span>
            </div>
            <ul className="divide-y divide-slate-100">
              {shown.map((log) => {
                const meta = TYPE_META[log.type] || TYPE_META.system;
                const Icon = meta.icon;
                return (
                  <li key={log.id} className="flex items-start gap-3.5 px-5 py-3.5 transition-colors hover:bg-slate-50/60">
                    <span className={cn('mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', meta.wrap)}>
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[13.5px] font-semibold leading-snug text-navy-900">{log.action}</p>
                        <Badge tone="slate" className="!px-2 !py-0.5 !text-[10px]">{meta.label}</Badge>
                      </div>
                      <p className="mt-1 text-[13px] leading-relaxed text-slate-600">{log.detail}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-slate-400 lg:hidden">
                        <span className="font-medium text-slate-500">{log.actorName}</span>
                        <time dateTime={log.createdAt}>{relativeTime(log.createdAt)}</time>
                      </div>
                    </div>
                    <div className="hidden w-[180px] shrink-0 lg:block">
                      <p className="truncate text-[13px] font-medium text-navy-800">{log.actorName}</p>
                      <p className="text-[11.5px] text-slate-400">Team member</p>
                    </div>
                    <div className="hidden w-[170px] shrink-0 text-right lg:block">
                      <time dateTime={log.createdAt} className="block text-[12.5px] font-medium text-navy-800">
                        {relativeTime(log.createdAt)}
                      </time>
                      <span className="mt-0.5 block text-[11px] text-slate-400">{formatDateTime(log.createdAt)}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>

          {/* Mobile timeline */}
          <ul className="space-y-2.5 md:hidden">
            {shown.map((log) => {
              const meta = TYPE_META[log.type] || TYPE_META.system;
              const Icon = meta.icon;
              return (
                <li key={log.id} className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-card">
                  <div className="flex items-start gap-3">
                    <span className={cn('mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', meta.wrap)}>
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[13.5px] font-semibold leading-snug text-navy-900">{log.action}</p>
                        <span className="shrink-0 whitespace-nowrap text-[11px] text-slate-400">{relativeTime(log.createdAt)}</span>
                      </div>
                      <p className="mt-1 text-[12.5px] leading-relaxed text-slate-600">{log.detail}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <Badge tone="slate" className="!px-2 !py-0.5 !text-[10px]">{meta.label}</Badge>
                        <span className="text-[11px] text-slate-400">by {log.actorName}</span>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="flex flex-col items-center gap-2 pt-1">
            <p className="text-xs text-slate-500">
              Showing {shown.length} of {filtered.length} activit{filtered.length === 1 ? 'y' : 'ies'}
            </p>
            {visible < filtered.length && (
              <Button variant="secondary" size="md" onClick={() => setVisible((v) => v + PAGE_SIZE)}>
                Load {Math.min(PAGE_SIZE, filtered.length - visible)} more
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
