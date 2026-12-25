import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Building2,
  CameraOff,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  Keyboard,
  Loader2,
  Package,
  RotateCcw,
  ScanLine,
  ShieldCheck,
  SwitchCamera,
  UserRound,
} from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Checkbox,
  EmptyState,
  Input,
  SearchInput,
  Select,
  buttonClasses,
} from '../ui';
import CameraErrorCard from './CameraErrorCard';
import { useQrScanner } from '../../hooks/useQrScanner';
import { playScanSound, unlockAudio, vibratePattern } from '../bags/BagScanFeedback';
import { allocationStatus } from '../../lib/metrics';
import {
  isMemberQrPayload,
  manualLookup,
  manualMemberLookup,
  memberBackupKey,
  verifyMemberQrPayload,
  verifyQrPayload,
} from '../../lib/qr';
import { getState } from '../../lib/store';
import { recipientOf } from '../../lib/services';
import { STATUS_META, cn, dueLabel, formatDateShort } from '../../lib/utils';

const VIEWS = [
  { value: 'people', label: 'By person', icon: UserRound },
  { value: 'items', label: 'By item', icon: Package },
];

function padUnit(unit) {
  return String(unit).padStart(3, '0');
}

function holderKey(row) {
  if (row.recipient.type === 'external') {
    const slug = [row.recipient.name, row.recipient.team, row.recipient.contact]
      .map((part) => String(part || '').trim().toLowerCase())
      .join('|');
    return `ext:${slug || row.id}`;
  }
  return `usr:${row.participantId || row.recipient.name}`;
}

function roleLineFor(recipient, user) {
  if (recipient.type === 'external') {
    return [recipient.team, recipient.contact, recipient.idNumber && `ID ${recipient.idNumber}`]
      .filter(Boolean)
      .join(' · ');
  }
  return [user?.rollNo, user?.event, user?.team].filter(Boolean).join(' · ');
}

function AllocationLine({ row, showHolder, onManage }) {
  const meta = STATUS_META[row.status] || STATUS_META.active;
  const itemMissing = !row.item;
  const external = row.recipient.type === 'external';
  const title = showHolder ? row.recipient.name : row.itemName;
  const subtitle = showHolder
    ? roleLineFor(row.recipient, row.user)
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

/** One person currently holding the scanned item; opens everything they hold. */
function HolderRow({ group, unit, onViewAll }) {
  const { recipient, user } = group;
  const external = recipient.type === 'external';
  const roleLine = roleLineFor(recipient, user);
  const dueText = group.overdueCount > 0
    ? group.earliestDue
      ? `Overdue · was due ${formatDateShort(group.earliestDue)}`
      : 'Overdue'
    : `${dueLabel(group.earliestDue)} (${formatDateShort(group.earliestDue)})`;

  return (
    <li>
      <button
        type="button"
        onClick={onViewAll}
        aria-label={`View all ${group.totalItems} item${group.totalItems === 1 ? '' : 's'} allocated to ${recipient.name}`}
        className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-left transition hover:border-blue-300 hover:bg-blue-50/40 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/15"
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
            <span className="break-words text-[13.5px] font-semibold text-navy-900">{recipient.name}</span>
            <Badge tone={external ? 'violet' : 'slate'}>{external ? 'Outside team' : 'Team member'}</Badge>
            {group.overdueCount > 0 && <Badge tone="red">Overdue</Badge>}
          </span>
          {roleLine && <span className="mt-0.5 block break-words text-[11.5px] leading-relaxed text-slate-500">{roleLine}</span>}
          <span className="mt-1 block text-[11.5px] leading-relaxed text-slate-500">
            Holding <span className="font-semibold text-navy-800">{group.quantity} {unit}</span> · {dueText}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className="inline-flex items-center gap-0.5 rounded-lg bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-700">
            All {group.totalItems} item{group.totalItems === 1 ? '' : 's'}
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="text-[10.5px] text-slate-400">{group.totalUnits} unit{group.totalUnits === 1 ? '' : 's'} held in total</span>
        </span>
      </button>
    </li>
  );
}

/**
 * "Who has what" lookup for the QR Scanner page. Answers three questions:
 *  1. Scan / type a sticker: who is holding this item right now?
 *  2. For a holder: every other item currently allocated to that person.
 *  3. Given a person or item directly: grouped, searchable allocation lists.
 */
export default function AllocationLookup({ state, onManage }) {
  const [view, setView] = useState('people');
  const [scope, setScope] = useState('active');
  const [typeFilter, setTypeFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(() => new Set());

  // ---- QR scanner state -------------------------------------------------
  // scanResult: { itemId, unit, source: 'qr' | 'manual' }
  // personScan: { userId, source: 'qr' | 'manual' } when a member ID card is scanned
  const [scanResult, setScanResult] = useState(null);
  const [personScan, setPersonScan] = useState(null);
  const [scanError, setScanError] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [manualError, setManualError] = useState('');
  const [selectedHolder, setSelectedHolder] = useState(null);
  const [includeReturnedForPerson, setIncludeReturnedForPerson] = useState(false);
  const lastValidRef = useRef('');
  const lastInvalidRef = useRef({ text: '', at: 0 });
  const scanErrorTimer = useRef(null);

  const flashScanError = useCallback((message) => {
    setScanError(message);
    if (scanErrorTimer.current) clearTimeout(scanErrorTimer.current);
    scanErrorTimer.current = setTimeout(() => setScanError(''), 4000);
    playScanSound('error');
    vibratePattern('error');
  }, []);

  const showScanResult = useCallback((item, unit, source) => {
    // Remember this sticker so the camera loop does not keep re-applying the
    // same scan while it stays in view (which would close the person drill-down).
    // Manual lookups are not pinned: if the camera is resumed and sees the same
    // label, the result is upgraded to "QR verified".
    if (source === 'qr') {
      playScanSound('success');
      vibratePattern('success');
    }
    lastValidRef.current =
      source === 'qr' ? `${item.id}:${unit || 'base'}:${item.qrSalt || ''}` : '';
    lastInvalidRef.current = { text: '', at: 0 };
    setScanError('');
    setManualError('');
    setPersonScan(null);
    setSelectedHolder(null);
    setIncludeReturnedForPerson(false);
    setScanResult((prev) => {
      if (
        prev &&
        prev.itemId === item.id &&
        (prev.unit || null) === (unit || null) &&
        prev.source === source
      ) {
        return prev;
      }
      return { itemId: item.id, unit: unit || null, source, at: Date.now() };
    });
  }, []);

  const showMemberScan = useCallback((member, source) => {
    if (source === 'qr') {
      playScanSound('success');
      vibratePattern('success');
    }
    lastValidRef.current =
      source === 'qr' ? `member:${member.id}:${member.idCardSalt || 'base'}` : '';
    lastInvalidRef.current = { text: '', at: 0 };
    setScanError('');
    setManualError('');
    setScanResult(null);
    setSelectedHolder(null);
    setIncludeReturnedForPerson(false);
    setPersonScan((prev) => {
      if (prev && prev.userId === member.id && prev.source === source) return prev;
      return { userId: member.id, source, at: Date.now() };
    });
  }, []);

  const handleDetected = useCallback(
    (text) => {
      const current = getState();
      const res = verifyQrPayload(
        text,
        (id) => current.inventory.find((i) => i.id === id),
        { deletedItems: current.deletedItems },
      );
      if (res.ok) {
        const identity = `${res.item.id}:${res.unit || 'base'}:${res.item.qrSalt || ''}`;
        if (lastValidRef.current === identity) return;
        showScanResult(res.item, res.unit || null, 'qr');
        return;
      }
      if (res.status === 'deleted_item') {
        const now = Date.now();
        const last = lastInvalidRef.current;
        if (last.text === text && now - last.at < 2500) return;
        lastInvalidRef.current = { text, at: now };
        const dText = res.deletedAt ? new Date(res.deletedAt).toLocaleString('en-IN') : 'unknown date';
        flashScanError(`${res.itemName} (${res.itemCode}) was removed from inventory on ${dText}.`);
        return;
      }
      // Member ID cards use a separate signed payload (RVQR|M1|...). Scanning
      // one opens everything allocated to that member.
      if (isMemberQrPayload(text)) {
        const memberRes = verifyMemberQrPayload(
          text,
          (id) => current.users.find((u) => u.id === id),
          { canceledIdCards: current.canceledIdCards },
        );
        if (memberRes.ok) {
          const identity = `member:${memberRes.user.id}:${memberRes.user.idCardSalt || 'base'}`;
          if (lastValidRef.current === identity) return;
          showMemberScan(memberRes.user, 'qr');
          return;
        }
        const now = Date.now();
        const last = lastInvalidRef.current;
        if (last.text === text && now - last.at < 2500) return;
        lastInvalidRef.current = { text, at: now };
        if (memberRes.status === 'canceled_id') {
          const cText = memberRes.canceledAt ? new Date(memberRes.canceledAt).toLocaleString('en-IN') : 'unknown date';
          flashScanError(`ID card for ${memberRes.memberName} was canceled on ${cText}.`);
          return;
        }
        flashScanError(memberRes.reason);
        return;
      }
      const now = Date.now();
      const last = lastInvalidRef.current;
      if (last.text === text && now - last.at < 2500) return;
      lastInvalidRef.current = { text, at: now };
      flashScanError(res.reason);
    },
    [flashScanError, showMemberScan, showScanResult],
  );

  const {
    videoRef,
    status: camStatus,
    error: camError,
    start: startCamera,
    stop: stopCamera,
    switchCamera,
    facing,
    permission,
  } = useQrScanner({ onDetected: handleDetected });

  // The camera starts when "Who has what" opens and is released on unmount
  // (switching back to Scan & allocate).
  useEffect(() => {
    unlockAudio();
    startCamera();
  }, [startCamera]);

  // After a denial, resume by itself as soon as the site permission is
  // switched back to Allow in the browser's site controls.
  useEffect(() => {
    if (camStatus === 'error' && camError?.code === 'denied' && permission === 'granted') {
      startCamera();
    }
  }, [camStatus, camError, permission, startCamera]);

  // Older browsers without the Permissions API: when the admin comes back to
  // this window after enabling the camera, ask again and resume scanning.
  useEffect(() => {
    if (camStatus !== 'error' || camError?.code !== 'denied' || permission !== 'unknown') {
      return undefined;
    }
    const retry = () => {
      if (document.visibilityState === 'visible') startCamera();
    };
    window.addEventListener('focus', retry);
    document.addEventListener('visibilitychange', retry);
    return () => {
      window.removeEventListener('focus', retry);
      document.removeEventListener('visibilitychange', retry);
    };
  }, [camStatus, camError, permission, startCamera]);

  useEffect(
    () => () => {
      if (scanErrorTimer.current) clearTimeout(scanErrorTimer.current);
    },
    [],
  );

  const submitManual = (e) => {
    e.preventDefault();
    const value = manualCode.trim();
    if (!value) {
      setManualError('Enter a backup key, item code, name or member ID.');
      return;
    }
    const current = getState();
    if (value.toUpperCase().startsWith('RVQR|M1|')) {
      const res = verifyMemberQrPayload(
        value,
        (id) => current.users.find((u) => u.id === id),
        { canceledIdCards: current.canceledIdCards },
      );
      if (!res.ok) {
        const suffix =
          res.status === 'canceled_id' && res.canceledAt
            ? ` (Canceled ${new Date(res.canceledAt).toLocaleString('en-IN')})`
            : '';
        setManualError(`${res.reason}${suffix}`);
        return;
      }
      setManualCode('');
      stopCamera();
      showMemberScan(res.user, 'manual');
      return;
    }
    if (value.toUpperCase().startsWith('RVQR|')) {
      const res = verifyQrPayload(
        value,
        (id) => current.inventory.find((i) => i.id === id),
        { deletedItems: current.deletedItems },
      );
      if (!res.ok) {
        const suffix =
          res.status === 'deleted_item' && res.deletedAt
            ? ` (Deleted ${new Date(res.deletedAt).toLocaleString('en-IN')})`
            : '';
        setManualError(`${res.reason}${suffix}`);
        return;
      }
      setManualCode('');
      // Pause the camera so a sticker still in view cannot overwrite this lookup.
      stopCamera();
      showScanResult(res.item, res.unit || null, 'manual');
      return;
    }
    const found = manualLookup(value, current);
    if (!found) {
      const member = manualMemberLookup(value, current);
      if (member) {
        setManualCode('');
        stopCamera();
        showMemberScan(member.user, 'manual');
        return;
      }
      setManualError(
        `No item or member matches “${value}”. Check a backup key (like BK-AB12-CD34 or MB-AB12-CD34), item code (like RV-1026), member ID or exact name.`,
      );
      return;
    }
    setManualCode('');
    // Pause the camera so a sticker still in view cannot overwrite this lookup.
    stopCamera();
    showScanResult(found.item, found.unit || null, 'manual');
  };

  // ---- allocation rows --------------------------------------------------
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

  // ---- scanned item + holders ------------------------------------------
  const scannedItem = scanResult
    ? state.inventory.find((i) => i.id === scanResult.itemId) || null
    : null;
  const scannedUnit = scanResult?.unit || null;

  // ---- member ID card scan ---------------------------------------------
  const scannedPerson = useMemo(
    () =>
      personScan
        ? state.users.find((u) => u.id === personScan.userId && u.role === 'participant') || null
        : null,
    [personScan, state.users],
  );

  const scannedPersonRows = useMemo(() => {
    if (!scannedPerson) return [];
    return rows
      .filter((r) => r.recipient.type === 'participant' && r.participantId === scannedPerson.id)
      .sort((a, b) => {
        if (a.active !== b.active) return a.active ? -1 : 1;
        return new Date(b.allocatedAt) - new Date(a.allocatedAt);
      });
  }, [rows, scannedPerson]);
  const scannedPersonActive = useMemo(
    () => scannedPersonRows.filter((r) => r.active),
    [scannedPersonRows],
  );
  const scannedPersonActiveUnits = scannedPersonActive.reduce((sum, r) => sum + r.quantity, 0);
  const scannedPersonReturnedCount = scannedPersonRows.length - scannedPersonActive.length;
  const scannedPersonShown = includeReturnedForPerson ? scannedPersonRows : scannedPersonActive;

  const itemRows = useMemo(
    () => (scannedItem ? rows.filter((r) => r.itemId === scannedItem.id) : []),
    [rows, scannedItem],
  );
  const itemActiveRows = useMemo(() => itemRows.filter((r) => r.active), [itemRows]);
  const itemReturnedRows = useMemo(
    () =>
      itemRows
        .filter((r) => !r.active)
        .sort((a, b) => new Date(b.returnedAt || b.allocatedAt) - new Date(a.returnedAt || a.allocatedAt)),
    [itemRows],
  );

  const itemHolderGroups = useMemo(() => {
    const activeByHolder = new Map();
    rows.forEach((r) => {
      if (!r.active) return;
      const key = holderKey(r);
      const entry = activeByHolder.get(key) || { items: 0, units: 0 };
      entry.items += 1;
      entry.units += r.quantity;
      activeByHolder.set(key, entry);
    });

    const map = new Map();
    itemActiveRows.forEach((row) => {
      const key = holderKey(row);
      if (!map.has(key)) {
        map.set(key, {
          key,
          recipient: row.recipient,
          user: row.user,
          quantity: 0,
          overdueCount: 0,
          earliestDue: row.expectedReturnAt,
          items: activeByHolder.get(key)?.items || 1,
          units: activeByHolder.get(key)?.units || row.quantity,
        });
      }
      const group = map.get(key);
      group.quantity += row.quantity;
      if (row.status === 'overdue') group.overdueCount += 1;
      if (new Date(row.expectedReturnAt) < new Date(group.earliestDue)) {
        group.earliestDue = row.expectedReturnAt;
      }
    });
    return [...map.values()]
      .map((group) => ({ ...group, totalItems: group.items, totalUnits: group.units }))
      .sort((a, b) => b.quantity - a.quantity || a.recipient.name.localeCompare(b.recipient.name));
  }, [itemActiveRows, rows]);

  const selectedPerson = useMemo(() => {
    if (!selectedHolder) return null;
    const personRows = rows
      .filter((r) => holderKey(r) === selectedHolder)
      .sort((a, b) => {
        if (a.active !== b.active) return a.active ? -1 : 1;
        return new Date(b.allocatedAt) - new Date(a.allocatedAt);
      });
    if (personRows.length === 0) return null;
    return {
      key: selectedHolder,
      recipient: personRows[0].recipient,
      user: personRows[0].user,
      rows: personRows,
    };
  }, [rows, selectedHolder]);

  const personActiveRows = selectedPerson ? selectedPerson.rows.filter((r) => r.active) : [];
  const personActiveUnits = personActiveRows.reduce((sum, r) => sum + r.quantity, 0);
  const personReturnedCount = selectedPerson ? selectedPerson.rows.length - personActiveRows.length : 0;
  const personShownRows = selectedPerson
    ? includeReturnedForPerson
      ? selectedPerson.rows
      : personActiveRows
    : [];

  // ---- existing grouped lookup -----------------------------------------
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

  const sourceLabel =
    scanResult?.source === 'qr'
      ? 'QR verified'
      : scannedUnit
        ? 'Backup key matched'
        : 'Item matched';

  const memberScanPanel = !scannedPerson ? (
    <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-2xl border border-dashed border-amber-200 bg-amber-50/50 px-5 py-8 text-center">
      <AlertTriangle className="h-6 w-6 text-amber-600" aria-hidden="true" />
      <p className="mt-2 text-sm font-semibold text-navy-900">That member is no longer on the team</p>
      <p className="mt-1 max-w-sm text-[12.5px] leading-relaxed text-slate-500">
        The ID card was valid when scanned, but the member record has since been removed. Scan another card
        or search below.
      </p>
    </div>
  ) : (
    <div className="min-w-0">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-700 ring-1 ring-inset ring-teal-600/10">
        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
        {personScan?.source === 'qr' ? 'Member QR verified' : 'Member looked up'}
      </span>

      <div className="mt-3 flex items-start gap-3">
        {scannedPerson.photo ? (
          <img
            src={scannedPerson.photo}
            alt=""
            className="h-11 w-11 shrink-0 rounded-full object-cover ring-1 ring-slate-200"
          />
        ) : (
          <Avatar name={scannedPerson.name} size="lg" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="break-words font-display text-[18px] font-extrabold leading-snug tracking-tight text-navy-900">
              {scannedPerson.name}
            </h3>
            <Badge tone="slate">Team member</Badge>
            {!scannedPerson.active && <Badge tone="amber">Inactive account</Badge>}
          </div>
          {[scannedPerson.rollNo, scannedPerson.title, scannedPerson.team, scannedPerson.event]
            .filter(Boolean)
            .join(' · ') && (
            <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-500">
              {[scannedPerson.rollNo, scannedPerson.title, scannedPerson.team, scannedPerson.event]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
            Backup key{' '}
            <span className="font-mono font-semibold text-slate-700">{memberBackupKey(scannedPerson)}</span>
          </p>
        </div>
      </div>

      <p className="mt-3 text-[12px] leading-relaxed text-slate-600">
        <span className="font-semibold text-navy-900">
          {scannedPersonActive.length} {scannedPersonActive.length === 1 ? 'item' : 'items'}
        </span>{' '}
        currently allocated · {scannedPersonActiveUnits} unit{scannedPersonActiveUnits === 1 ? '' : 's'} out
        {scannedPersonReturnedCount > 0
          ? ` · ${scannedPersonReturnedCount} returned earlier`
          : ''}
      </p>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11.5px] font-semibold uppercase tracking-wide text-slate-500">
          {includeReturnedForPerson ? 'All allocations' : 'Currently allocated'}
        </p>
        {scannedPersonReturnedCount > 0 && (
          <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-[12px] font-medium text-slate-600">
            <Checkbox
              checked={includeReturnedForPerson}
              onChange={setIncludeReturnedForPerson}
              aria-label={`Include returned items for ${scannedPerson.name}`}
            />
            Include returned ({scannedPersonReturnedCount})
          </label>
        )}
      </div>

      {scannedPersonShown.length === 0 ? (
        <p className="mt-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3.5 py-4 text-center text-[12.5px] leading-relaxed text-slate-500">
          No items are currently allocated to {scannedPerson.name}.
        </p>
      ) : (
        <ul className="mt-2 space-y-2">
          {scannedPersonShown.map((row) => (
            <AllocationLine key={row.id} row={row} showHolder={false} onManage={onManage} />
          ))}
        </ul>
      )}
    </div>
  );

  const scanResultPanel = personScan ? memberScanPanel : !scanResult ? (
    <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-5 py-8 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-blue-600 shadow-soft ring-1 ring-slate-200">
        <ScanLine className="h-5 w-5" aria-hidden="true" />
      </span>
      <p className="mt-3 text-sm font-semibold text-navy-900">No label or card scanned yet</p>
      <p className="mt-1 max-w-sm text-[12.5px] leading-relaxed text-slate-500">
        Hold a RoboVault QR sticker in front of the camera to see who is holding that item, or scan a
        member ID card to open everything that member holds. Tap a name to see all of their items.
      </p>
    </div>
  ) : !scannedItem ? (
    <div className="flex h-full min-h-[240px] flex-col items-center justify-center rounded-2xl border border-dashed border-amber-200 bg-amber-50/50 px-5 py-8 text-center">
      <AlertTriangle className="h-6 w-6 text-amber-600" aria-hidden="true" />
      <p className="mt-2 text-sm font-semibold text-navy-900">That item is no longer in inventory</p>
      <p className="mt-1 max-w-sm text-[12.5px] leading-relaxed text-slate-500">
        The label was valid when scanned, but the item has since been removed. Scan another sticker or
        search below.
      </p>
    </div>
  ) : selectedPerson ? (
    <div className="min-w-0">
      <button
        type="button"
        onClick={() => setSelectedHolder(null)}
        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-1.5 text-[12.5px] font-semibold text-blue-700 transition hover:bg-blue-50"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to {scannedItem.name}
      </button>

      <div className="mt-2 flex items-start gap-3">
        {selectedPerson.recipient.type === 'external' ? (
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-violet-50 text-violet-600" aria-hidden="true">
            <Building2 className="h-5 w-5" />
          </span>
        ) : (
          <Avatar name={selectedPerson.recipient.name} size="md" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="break-words font-display text-[18px] font-extrabold leading-snug tracking-tight text-navy-900">
              {selectedPerson.recipient.name}
            </h3>
            <Badge tone={selectedPerson.recipient.type === 'external' ? 'violet' : 'slate'}>
              {selectedPerson.recipient.type === 'external' ? 'Outside team' : 'Team member'}
            </Badge>
          </div>
          {roleLineFor(selectedPerson.recipient, selectedPerson.user) && (
            <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-500">
              {roleLineFor(selectedPerson.recipient, selectedPerson.user)}
            </p>
          )}
          <p className="mt-1 text-[12px] leading-relaxed text-slate-600">
            <span className="font-semibold text-navy-900">
              {personActiveRows.length} {personActiveRows.length === 1 ? 'item' : 'items'}
            </span>{' '}
            currently allocated · {personActiveUnits} unit{personActiveUnits === 1 ? '' : 's'} out
            {personReturnedCount > 0 ? ` · ${personReturnedCount} returned earlier` : ''}
          </p>
        </div>
      </div>

      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11.5px] font-semibold uppercase tracking-wide text-slate-500">
          {includeReturnedForPerson ? 'All allocations' : 'All allocated items'}
        </p>
        {personReturnedCount > 0 && (
          <label className="flex min-h-[36px] cursor-pointer items-center gap-2 text-[12px] font-medium text-slate-600">
            <Checkbox
              checked={includeReturnedForPerson}
              onChange={setIncludeReturnedForPerson}
              aria-label={`Include returned items for ${selectedPerson.recipient.name}`}
            />
            Include returned ({personReturnedCount})
          </label>
        )}
      </div>

      {personShownRows.length === 0 ? (
        <p className="mt-2 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3.5 py-4 text-center text-[12.5px] leading-relaxed text-slate-500">
          No items are currently allocated to {selectedPerson.recipient.name}.
        </p>
      ) : (
        <ul className="mt-2 space-y-2">
          {personShownRows.map((row) => (
            <AllocationLine key={row.id} row={row} showHolder={false} onManage={onManage} />
          ))}
        </ul>
      )}
    </div>
  ) : (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-teal-700 ring-1 ring-inset ring-teal-600/10">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          {sourceLabel}
          {scannedUnit ? ` · Unit ${padUnit(scannedUnit)}` : ''}
        </span>
        {!scannedItem.archived && onManage && (
          <Button variant="outline" size="sm" onClick={() => onManage(scannedItem.id)}>
            Allocate / return <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        )}
      </div>

      <div className="mt-3 flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600" aria-hidden="true">
          <Package className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h3 className="break-words font-display text-[18px] font-extrabold leading-snug tracking-tight text-navy-900">
            {scannedItem.name}
          </h3>
          <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-500">
            {scannedItem.itemCode} · {scannedItem.category}
            {scannedItem.location ? ` · ${scannedItem.location}` : ''}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {scannedUnit && <Badge tone="blue" dot>Unit {padUnit(scannedUnit)}</Badge>}
            {scannedItem.archived && <Badge tone="slate">Archived</Badge>}
            <Badge tone={scannedItem.quantityAvailable > 0 ? 'teal' : 'red'}>
              {scannedItem.quantityAvailable} of {scannedItem.quantityTotal} {scannedItem.unit} in stock
            </Badge>
            {itemActiveRows.length > 0 && (
              <Badge tone="amber">
                {scannedItem.quantityTotal - scannedItem.quantityAvailable} {scannedItem.unit} allocated
              </Badge>
            )}
          </div>
        </div>
      </div>

      <div className="mt-4">
        {itemHolderGroups.length > 0 ? (
          <>
            <p className="text-[11.5px] font-semibold uppercase tracking-wide text-slate-500">
              Currently held by {itemHolderGroups.length} {itemHolderGroups.length === 1 ? 'person' : 'people'}
            </p>
            {scannedUnit && (
              <p className="mt-1 text-[11.5px] leading-relaxed text-slate-500">
                Unit labels identify the bulk stock. Allocations are recorded per item, so everyone holding
                this item is listed below.
              </p>
            )}
            <ul className="mt-2 space-y-2">
              {itemHolderGroups.map((group) => (
                <HolderRow
                  key={group.key}
                  group={group}
                  unit={scannedItem.unit}
                  onViewAll={() => {
                    setSelectedHolder(group.key);
                    setIncludeReturnedForPerson(false);
                  }}
                />
              ))}
            </ul>
          </>
        ) : (
          <div className="flex items-start gap-2.5 rounded-xl border border-teal-200/70 bg-teal-50/60 px-3.5 py-3 text-[12.5px] leading-relaxed text-teal-900">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" aria-hidden="true" />
            <span>
              <span className="font-semibold">Nobody is holding this item right now.</span>{' '}
              {scannedItem.quantityAvailable} {scannedItem.unit}
              {scannedItem.quantityAvailable === 1 ? ' is' : ' are'} in stock
              {scannedItem.location ? ` at ${scannedItem.location}` : ''}.
            </span>
          </div>
        )}

        {itemReturnedRows.length > 0 && (
          <p className="mt-3 text-[11.5px] leading-relaxed text-slate-500">
            Last returned by{' '}
            <span className="font-semibold text-navy-800">{itemReturnedRows[0].recipient.name}</span> on{' '}
            {formatDateShort(itemReturnedRows[0].returnedAt)}
            {itemReturnedRows.length > 1 ? ` · ${itemReturnedRows.length} past allocations` : ''}.
          </p>
        )}
      </div>
    </div>
  );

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

      {/* ------------------------------------------- QR scanner for lookup */}
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 font-display text-[15px] font-bold text-navy-900">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <ScanLine className="h-4 w-4" aria-hidden="true" />
              </span>
              Scan a sticker or member ID to find a holder
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Scan a RoboVault QR label to see who is holding that item, or scan a member ID card to open
              everything that member holds. Tap a name to see all of their allocated items.
            </p>
          </div>
          {camStatus === 'running' && (
            <Button variant="secondary" size="sm" onClick={() => stopCamera()}>
              <CameraOff className="h-4 w-4" aria-hidden="true" /> Pause camera
            </Button>
          )}
        </div>

        <div className="grid gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
          {/* camera + manual fallback */}
          <div className="min-w-0 space-y-2.5">
            <div
              className={cn(
                'relative w-full overflow-hidden rounded-2xl bg-navy-950',
                camStatus === 'error' ? 'min-h-[240px]' : 'aspect-[4/3]',
              )}
            >
              <video
                ref={videoRef}
                playsInline
                muted
                aria-label="Camera preview for scanning QR labels in Who has what"
                className={cn(
                  'pointer-events-none h-full w-full object-cover transition-opacity duration-300',
                  camStatus === 'running' ? 'opacity-100' : 'opacity-0',
                  camStatus === 'error' && 'absolute inset-0',
                )}
              />

              {camStatus === 'running' && (
                <>
                  <div
                    className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_35%,rgba(7,18,40,0.5)_100%)]"
                    aria-hidden="true"
                  />
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="relative aspect-square h-[62%] max-h-[220px] min-h-[110px]">
                      <span className="absolute left-0 top-0 h-7 w-7 rounded-tl-2xl border-l-4 border-t-4 border-teal-300" />
                      <span className="absolute right-0 top-0 h-7 w-7 rounded-tr-2xl border-r-4 border-t-4 border-teal-300" />
                      <span className="absolute bottom-0 left-0 h-7 w-7 rounded-bl-2xl border-b-4 border-l-4 border-teal-300" />
                      <span className="absolute bottom-0 right-0 h-7 w-7 rounded-br-2xl border-b-4 border-r-4 border-teal-300" />
                      <span className="absolute inset-x-3 h-0.5 animate-scanline rounded-full bg-teal-300 shadow-[0_0_18px_3px_rgba(45,212,191,0.75)]" />
                    </div>
                  </div>

                  <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-1 text-[10.5px] font-semibold text-white backdrop-blur">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-teal-400" aria-hidden="true" />
                    {facing === 'environment' ? 'Rear camera' : 'Front camera'} · Scanning
                  </div>

                  <button
                    type="button"
                    onClick={switchCamera}
                    className="absolute right-2.5 top-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/65 active:scale-95"
                    aria-label="Switch camera"
                    title="Switch camera"
                  >
                    <SwitchCamera className="h-5 w-5" />
                  </button>

                  <div className="pointer-events-none absolute inset-x-3 bottom-2.5 flex justify-center">
                    <span className="rounded-full bg-black/50 px-3 py-1 text-center text-[10.5px] font-medium text-white backdrop-blur">
                      Hold a QR sticker or member ID inside the frame
                    </span>
                  </div>
                </>
              )}

              {camStatus === 'starting' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center px-5 text-center text-white">
                  <Loader2 className="h-6 w-6 animate-spin text-teal-300" aria-hidden="true" />
                  <p className="mt-2 text-[13px] font-semibold">Starting camera…</p>
                  <p className="mt-1 text-[11.5px] text-navy-200">Allow camera access if your browser asks.</p>
                </div>
              )}

              {camStatus === 'idle' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center px-5 text-center text-white">
                  <CameraOff className="h-6 w-6 text-slate-300" aria-hidden="true" />
                  <p className="mt-2 text-[13px] font-semibold">Camera paused</p>
                  <p className="mt-1 text-[11.5px] text-navy-200">Resume to scan QR stickers.</p>
                  <Button size="sm" variant="white" className="mt-3" onClick={() => startCamera()}>
                    <ScanLine className="h-4 w-4" aria-hidden="true" /> Resume scanning
                  </Button>
                </div>
              )}

              {camStatus === 'error' && camError && (
                <div className="flex min-h-[240px] items-center justify-center">
                  <CameraErrorCard
                    error={camError}
                    permission={permission}
                    onAllow={() => startCamera()}
                    tone="dark"
                    compact
                  />
                </div>
              )}
            </div>

            {scanError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12px] font-medium leading-relaxed text-rose-700"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  <strong className="font-semibold">QR rejected.</strong> {scanError}
                </span>
              </div>
            )}

            <form onSubmit={submitManual} noValidate className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
              <label htmlFor="lookup-manual-code" className="flex items-center gap-1.5 text-[12px] font-semibold text-navy-800">
                <Keyboard className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                QR damaged or camera blocked?
              </label>
              <div className="mt-2 flex flex-col gap-2 min-[380px]:flex-row">
                <Input
                  id="lookup-manual-code"
                  value={manualCode}
                  onChange={(e) => {
                    setManualCode(e.target.value);
                    if (manualError) setManualError('');
                  }}
                  placeholder="Backup key, code, member ID or name"
                  autoComplete="off"
                  className="min-w-0 flex-1"
                />
                <Button type="submit" variant="secondary" size="md" className="shrink-0">
                  Look up
                </Button>
              </div>
              {manualError && (
                <p role="alert" className="mt-2 text-[12px] font-medium leading-relaxed text-rose-700">
                  {manualError}
                </p>
              )}
            </form>
          </div>

          {/* scan result */}
          <div className="min-w-0">{scanResultPanel}</div>
        </div>
      </Card>

      {/* ------------------------------------------ filters + grouped lists */}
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
            const roleLine = roleLineFor(recipient, user);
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
                  <ul className="space-y-2 border-t border-slate-100 bg-slate-50/60 px-3 py-2.5 sm:px-5">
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
