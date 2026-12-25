import { useMemo, useState } from 'react';
import {
  Building2,
  CalendarDays,
  CheckCircle2,
  Circle,
  MapPin,
  PackageCheck,
  Trophy,
} from 'lucide-react';
import {
  Badge,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  ProgressBar,
} from '../../components/ui';
import { useStore } from '../../lib/store';
import { useAuth } from '../../context/AuthContext';
import { carryListStats } from '../../lib/metrics';
import { eventTone } from '../../lib/events';
import { cn, formatDate, relativeTime } from '../../lib/utils';

const STATUS_BADGE = {
  packing: { tone: 'amber', label: 'Packing in progress' },
  ready: { tone: 'teal', label: 'All packed · Ready' },
  dispatched: { tone: 'blue', label: 'Dispatched' },
};

export default function ParticipantCarryLists() {
  const state = useStore();
  const { user } = useAuth();
  const allLists = state.carryLists || [];

  const [scope, setScope] = useState(user?.event ? 'mine' : 'all'); // mine | all

  const myEventNeedle = String(user?.event || '').trim().toLowerCase();

  const visibleLists = useMemo(() => {
    const sorted = [...allLists].sort((a, b) => {
      const aMatch = myEventNeedle && a.event.toLowerCase() === myEventNeedle ? 1 : 0;
      const bMatch = myEventNeedle && b.event.toLowerCase() === myEventNeedle ? 1 : 0;
      if (aMatch !== bMatch) return bMatch - aMatch;
      return String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''));
    });
    if (scope === 'mine' && myEventNeedle) {
      return sorted.filter((l) => l.event.toLowerCase() === myEventNeedle);
    }
    return sorted;
  }, [allLists, scope, myEventNeedle]);

  const myEventCount = useMemo(
    () => (myEventNeedle ? allLists.filter((l) => l.event.toLowerCase() === myEventNeedle).length : 0),
    [allLists, myEventNeedle],
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Things to Carry"
        subtitle="See which college and location your team is heading to, and check which event items are packed or still pending."
        actions={
          myEventNeedle ? (
            <div className="flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setScope('mine')}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-xs font-semibold transition',
                  scope === 'mine' ? 'bg-white text-navy-900 shadow-soft' : 'text-slate-500 hover:text-navy-800',
                )}
              >
                My event ({myEventCount})
              </button>
              <button
                type="button"
                onClick={() => setScope('all')}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-xs font-semibold transition',
                  scope === 'all' ? 'bg-white text-navy-900 shadow-soft' : 'text-slate-500 hover:text-navy-800',
                )}
              >
                All events ({allLists.length})
              </button>
            </div>
          ) : null
        }
      />

      {visibleLists.length === 0 ? (
        <Card>
          <EmptyState
            icon={PackageCheck}
            title="No carry list published yet"
            description={
              scope === 'mine' && allLists.length > 0
                ? `No carry list is set up for ${user.event} yet. Switch to "All events" to see other team trips.`
                : 'Your team admin will publish the packing list, participating college, and location here before the event.'
            }
          />
        </Card>
      ) : (
        <div className="space-y-5">
          {visibleLists.map((list) => {
            const st = carryListStats(list);
            const badge = STATUS_BADGE[list.status] || STATUS_BADGE.packing;
            const packedItems = (list.items || []).filter((i) => (Number(i.packedQty) || 0) >= i.quantity);
            const pendingItems = (list.items || []).filter((i) => (Number(i.packedQty) || 0) < i.quantity);
            const isMine = myEventNeedle && list.event.toLowerCase() === myEventNeedle;

            return (
              <Card key={list.id} className={cn('overflow-hidden', isMine && 'border-blue-200')}>
                <div className="border-b border-slate-100 bg-gradient-to-br from-blue-50/70 via-white to-teal-50/40 p-4 sm:p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={eventTone(list.event)} dot>
                          <Trophy className="mr-1 h-3 w-3" aria-hidden="true" />
                          {list.event}
                        </Badge>
                        {isMine && <Badge tone="blue">Your event</Badge>}
                        <Badge tone={badge.tone}>{badge.label}</Badge>
                      </div>
                      <h2 className="mt-2.5 font-display text-lg font-extrabold text-navy-900 sm:text-xl">
                        {list.title}
                      </h2>
                      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-slate-600">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-navy-900">
                          <Building2 className="h-4 w-4 text-blue-600" aria-hidden="true" />
                          {list.collegeName}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="h-4 w-4 text-teal-600" aria-hidden="true" />
                          {list.collegeLocation}
                        </span>
                        {list.eventDate && (
                          <span className="inline-flex items-center gap-1.5">
                            <CalendarDays className="h-4 w-4 text-slate-400" aria-hidden="true" />
                            {formatDate(list.eventDate)}
                          </span>
                        )}
                      </div>
                      {list.notes && (
                        <p className="mt-2.5 rounded-xl border border-slate-200/70 bg-white/80 px-3 py-2 text-xs leading-relaxed text-slate-600">
                          {list.notes}
                        </p>
                      )}
                    </div>

                    <div className="shrink-0 sm:min-w-[170px] sm:text-right">
                      <p className="font-display text-2xl font-extrabold leading-none text-navy-900">{st.percent}%</p>
                      <p className="mt-1 text-xs text-slate-500">
                        {st.packedUnits} / {st.totalUnits} units packed
                      </p>
                      <ProgressBar
                        value={st.percent}
                        tone={st.isComplete ? 'teal' : 'blue'}
                        className="mt-2"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 p-4 sm:p-5 md:grid-cols-2">
                  {/* Packed */}
                  <div className="rounded-2xl border border-teal-100 bg-teal-50/40 p-3.5">
                    <div className="flex items-center justify-between gap-2 pb-2.5">
                      <h3 className="flex items-center gap-1.5 text-sm font-bold text-teal-900">
                        <CheckCircle2 className="h-4 w-4 text-teal-600" aria-hidden="true" />
                        Packed
                      </h3>
                      <Badge tone="teal">{packedItems.length}</Badge>
                    </div>
                    {packedItems.length === 0 ? (
                      <p className="text-xs text-slate-500">No items packed yet.</p>
                    ) : (
                      <ul className="space-y-2">
                        {packedItems.map((item) => (
                          <li key={item.itemId} className="rounded-xl bg-white px-3 py-2 shadow-soft">
                            <p className="text-[13px] font-semibold text-navy-900">{item.itemName}</p>
                            <p className="text-[11.5px] text-slate-500">
                              {item.packedQty} / {item.quantity} {item.unit}
                              {item.packedAt ? ` · packed ${relativeTime(item.packedAt)}` : ''}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* Not packed */}
                  <div className="rounded-2xl border border-amber-100 bg-amber-50/40 p-3.5">
                    <div className="flex items-center justify-between gap-2 pb-2.5">
                      <h3 className="flex items-center gap-1.5 text-sm font-bold text-amber-900">
                        <Circle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                        Not packed yet
                      </h3>
                      <Badge tone="amber">{pendingItems.length}</Badge>
                    </div>
                    {pendingItems.length === 0 ? (
                      <p className="text-xs font-medium text-teal-700">All items are packed and ready!</p>
                    ) : (
                      <ul className="space-y-2">
                        {pendingItems.map((item) => (
                          <li key={item.itemId} className="rounded-xl bg-white px-3 py-2 shadow-soft">
                            <p className="text-[13px] font-semibold text-navy-900">{item.itemName}</p>
                            <p className="text-[11.5px] text-slate-500">
                              {Number(item.packedQty) || 0} / {item.quantity} {item.unit} packed ·{' '}
                              <span className="font-semibold text-amber-700">
                                {Math.max(0, item.quantity - (Number(item.packedQty) || 0))} remaining
                              </span>
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
