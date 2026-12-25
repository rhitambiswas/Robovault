import { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CalendarDays,
  CheckCircle2,
  Circle,
  MapPin,
  Package,
  PackageCheck,
  Printer,
  QrCode,
  Search,
  Trophy,
  Users,
} from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  ProgressBar,
  SearchInput,
  Select,
} from '../../components/ui';
import { useStore } from '../../lib/store';
import { useToast } from '../../context/ToastContext';
import { allocationStatus, carryListStats } from '../../lib/metrics';
import {
  memberBackupKey,
  memberQrPayload,
  qrDataUrl,
  qrPayload,
} from '../../lib/qr';
import { EVENT_NAMES, eventTone } from '../../lib/events';
import {
  STATUS_META,
  cn,
  conditionLabel,
  formatDate,
  formatDateShort,
  formatDateTime,
} from '../../lib/utils';

function escapeHtml(s = '') {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ----------------------------------------------------- PDF Color Coding Map */

const TEAM_PALETTES = [
  { name: 'blue', bg: '#EFF6FF', border: '#93C5FD', accent: '#1D4ED8', pillBg: '#DBEAFE', pillFg: '#1E40AF' },
  { name: 'violet', bg: '#F5F3FF', border: '#C4B5FD', accent: '#6D28D9', pillBg: '#EDE9FE', pillFg: '#5B21B6' },
  { name: 'teal', bg: '#F0FDFA', border: '#5EEAD4', accent: '#0F766E', pillBg: '#CCFBF1', pillFg: '#115E59' },
  { name: 'amber', bg: '#FFFBEB', border: '#FCD34D', accent: '#B45309', pillBg: '#FEF3C7', pillFg: '#92400E' },
  { name: 'rose', bg: '#FFF1F2', border: '#FDA4AF', accent: '#BE123C', pillBg: '#FFE4E6', pillFg: '#9F1239' },
  { name: 'emerald', bg: '#ECFDF5', border: '#6EE7B7', accent: '#047857', pillBg: '#D1FAE5', pillFg: '#065F46' },
];

function teamColor(teamName = '') {
  const key = String(teamName || '').toLowerCase();
  if (key.includes('electr') || key.includes('pcb') || key.includes('embed')) return TEAM_PALETTES[1]; // violet
  if (key.includes('vision') || key.includes('camera') || key.includes('ai')) return TEAM_PALETTES[2]; // teal
  if (key.includes('mech') || key.includes('design') || key.includes('fab')) return TEAM_PALETTES[3]; // amber
  if (key.includes('power') || key.includes('batt')) return TEAM_PALETTES[4]; // rose
  if (key.includes('soft') || key.includes('firm') || key.includes('code')) return TEAM_PALETTES[0]; // blue
  if (key.includes('drone') || key.includes('auto')) return TEAM_PALETTES[5]; // emerald
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  return TEAM_PALETTES[hash % TEAM_PALETTES.length];
}

function categoryColor(catName = '') {
  const key = String(catName || '').toLowerCase();
  if (key.includes('micro') || key.includes('single board') || key.includes('driver') || key.includes('flight')) {
    return { bar: '#7C3AED', bg: '#EDE9FE', fg: '#5B21B6', label: 'Electronics' };
  }
  if (key.includes('sensor') || key.includes('camera') || key.includes('vision')) {
    return { bar: '#0891B2', bg: '#CFFAFE', fg: '#155E75', label: 'Sensors / Vision' };
  }
  if (key.includes('power') || key.includes('batt') || key.includes('charg')) {
    return { bar: '#D97706', bg: '#FEF3C7', fg: '#92400E', label: 'Power' };
  }
  if (key.includes('motor') || key.includes('actuat') || key.includes('servo')) {
    return { bar: '#E11D48', bg: '#FFE4E6', fg: '#9F1239', label: 'Motors / Actuators' };
  }
  if (key.includes('mech') || key.includes('fab') || key.includes('tool') || key.includes('kit')) {
    return { bar: '#059669', bg: '#D1FAE5', fg: '#065F46', label: 'Mechanical / Tools' };
  }
  return { bar: '#2563EB', bg: '#DBEAFE', fg: '#1E40AF', label: 'General' };
}

function conditionColor(cond = '') {
  if (cond === 'new') return { bg: '#D1FAE5', fg: '#065F46' };
  if (cond === 'good') return { bg: '#CCFBF1', fg: '#115E59' };
  if (cond === 'fair') return { bg: '#FEF3C7', fg: '#92400E' };
  if (cond === 'needs_repair') return { bg: '#FFE4E6', fg: '#9F1239' };
  return { bg: '#F1F5F9', fg: '#475569' };
}

function statusPillColor(status = '') {
  if (status === 'overdue') return { bg: '#FFE4E6', fg: '#BE123C', border: '#FDA4AF' };
  if (status === 'return_requested') return { bg: '#FEF3C7', fg: '#92400E', border: '#FCD34D' };
  if (status === 'returned') return { bg: '#CCFBF1', fg: '#0F766E', border: '#5EEAD4' };
  return { bg: '#DBEAFE', fg: '#1D4ED8', border: '#93C5FD' };
}

function QrThumb({ payload, alt, size = 76 }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let alive = true;
    qrDataUrl(payload, size * 3)
      .then((url) => {
        if (alive) setSrc(url);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [payload, size]);

  if (!src) {
    return (
      <div
        className="flex shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-300"
        style={{ width: size, height: size }}
      >
        <QrCode className="h-5 w-5" aria-hidden="true" />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      className="shrink-0 rounded-lg border border-slate-200 bg-white p-1"
      style={{ width: size, height: size, imageRendering: 'pixelated' }}
    />
  );
}

/* ------------------------------------------- Full Color-Coded PDF Exporter */

async function printEventManifestPdf({ eventName, teamName, rows, carryLists, toast, events = null }) {
  const showEventCol = Array.isArray(events) && events.length > 0;
  const itemQrCache = new Map();
  const getItemQr = async (item) => {
    if (!item) return '';
    if (!itemQrCache.has(item.id)) {
      itemQrCache.set(item.id, await qrDataUrl(qrPayload(item), 240));
    }
    return itemQrCache.get(item.id);
  };

  const renderedParticipants = await Promise.all(
    rows.map(async (row) => {
      const memberQr = await qrDataUrl(memberQrPayload(row.participant), 260);
      const allocs = await Promise.all(
        row.allocations.map(async (a) => ({
          ...a,
          qr: await getItemQr(a.item),
        })),
      );
      return { ...row, memberQr, allocations: allocs };
    }),
  );

  const renderedCarry = await Promise.all(
    carryLists.map(async (list) => {
      const items = await Promise.all(
        (list.items || []).map(async (entry) => {
          const invItem = entry.invItem || null;
          return {
            ...entry,
            qr: invItem ? await getItemQr(invItem) : '',
            category: invItem?.category || '',
            location: invItem?.location || '',
            condition: invItem?.condition || '',
            description: invItem?.description || '',
          };
        }),
      );
      // Sort Not Packed FIRST so team immediately spots missing gear, then Packed.
      items.sort((a, b) => {
        const aDone = (Number(a.packedQty) || 0) >= a.quantity ? 1 : 0;
        const bDone = (Number(b.packedQty) || 0) >= b.quantity ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        return String(a.category || '').localeCompare(String(b.category || '')) || a.itemName.localeCompare(b.itemName);
      });
      return { ...list, items };
    }),
  );

  // Build consolidated master parts summary across participants + carry lists.
  const masterMap = new Map();
  const ensureMaster = (key, seed) => {
    if (!masterMap.has(key)) {
      masterMap.set(key, {
        itemId: key,
        itemName: seed.itemName || 'Unknown',
        itemCode: seed.itemCode || '—',
        category: seed.category || 'General',
        location: seed.location || '—',
        unit: seed.unit || 'pcs',
        qr: seed.qr || '',
        allocatedQty: 0,
        carryQty: 0,
        carryPacked: 0,
        holders: new Set(),
      });
    }
    return masterMap.get(key);
  };

  renderedParticipants.forEach((row) => {
    row.allocations.forEach((a) => {
      const m = ensureMaster(a.itemId || a.itemName, {
        itemName: a.itemName,
        itemCode: a.item?.itemCode,
        category: a.item?.category,
        location: a.item?.location,
        unit: a.item?.unit,
        qr: a.qr,
      });
      m.allocatedQty += Number(a.quantity) || 0;
      m.holders.add(`${row.participant.name} (${a.quantity})`);
    });
  });

  renderedCarry.forEach((list) => {
    list.items.forEach((entry) => {
      const m = ensureMaster(entry.itemId || entry.itemName, {
        itemName: entry.itemName,
        itemCode: entry.itemCode,
        category: entry.category,
        location: entry.location,
        unit: entry.unit,
        qr: entry.qr,
      });
      m.carryQty += Number(entry.quantity) || 0;
      m.carryPacked += Math.min(Number(entry.quantity) || 0, Number(entry.packedQty) || 0);
    });
  });

  const masterParts = [...masterMap.values()].sort(
    (a, b) => a.category.localeCompare(b.category) || a.itemName.localeCompare(b.itemName),
  );

  // Aggregate KPI totals
  const primaryVenue = renderedCarry[0] || null;
  const totalUnits = rows.reduce((sum, r) => sum + r.unitsHeld, 0);
  const overdueCount = rows.reduce(
    (sum, r) => sum + r.allocations.filter((a) => a.status === 'overdue').length,
    0,
  );
  const totalCarryTypes = renderedCarry.reduce((s, l) => s + (l.items?.length || 0), 0);
  const packedCarryTypes = renderedCarry.reduce(
    (s, l) => s + (l.items || []).filter((i) => (Number(i.packedQty) || 0) >= i.quantity).length,
    0,
  );
  const pendingCarryTypes = Math.max(0, totalCarryTypes - packedCarryTypes);
  const generated = formatDateTime(new Date().toISOString());
  const eventLine = showEventCol
    ? `Events: <b>${events.map((e) => escapeHtml(e)).join(' · ')}</b>`
    : primaryVenue
      ? `🏫 College: <b>${escapeHtml(primaryVenue.collegeName)}</b> · 📍 Location: <b>${escapeHtml(primaryVenue.collegeLocation)}</b>${primaryVenue.eventDate ? ` · 📅 Date: <b>${escapeHtml(formatDate(primaryVenue.eventDate))}</b>` : ''}`
      : 'Venue: Link a carry list in Things to Carry to display college & location.';

  // Quick Index rows
  const directoryRows = renderedParticipants
    .map((row, idx) => {
      const p = row.participant;
      const tc = teamColor(p.team);
      const ov = row.allocations.filter((a) => a.status === 'overdue').length;
      return `
      <tr>
        <td style="text-align:center;font-weight:800;color:#475569">${idx + 1}</td>
        <td>
          <span class="team-dot" style="background:${tc.accent}"></span>
          <b style="color:#0B1B3A">${escapeHtml(p.name)}</b>
          <span class="muted" style="margin-left:4px">${escapeHtml(p.rollNo || '')}</span>
        </td>
        ${showEventCol ? `<td><span class="chip" style="background:#EEF2FF;color:#3730A3;border-color:#C7D2FE">${escapeHtml(row.eventName || '—')}</span></td>` : ''}
        <td>
          <span class="chip" style="background:${tc.pillBg};color:${tc.pillFg};border-color:${tc.border}">${escapeHtml(p.team || 'General')}</span>
        </td>
        <td class="muted">${escapeHtml(p.phone || p.email || '—')}</td>
        <td style="text-align:center;font-weight:700">${row.allocations.length}</td>
        <td style="text-align:center;font-weight:800;color:#1D4ED8">${row.unitsHeld}</td>
        <td>
          ${
            ov > 0
              ? `<span class="pill" style="background:#FFE4E6;color:#BE123C;border-color:#FDA4AF">${ov} Overdue</span>`
              : row.allocations.length > 0
                ? `<span class="pill" style="background:#CCFBF1;color:#0F766E;border-color:#5EEAD4">Active</span>`
                : `<span class="pill" style="background:#F1F5F9;color:#475569;border-color:#CBD5E1">No items</span>`
          }
        </td>
      </tr>`;
    })
    .join('');

  // Section 1: Detailed color-coded Participant Cards with ID QR + Part QRs
  const participantSections = renderedParticipants
    .map((row, idx) => {
      const p = row.participant;
      const tc = teamColor(p.team);
      const ov = row.allocations.filter((a) => a.status === 'overdue').length;

      return `
      <section class="member-card" style="border-color:${tc.border};border-left:5px solid ${tc.accent}">
        <div class="member-head" style="background:${tc.bg};border-bottom-color:${tc.border}">
          <div class="member-id-qr" style="border-color:${tc.border}">
            <img src="${row.memberQr}" alt="ID QR for ${escapeHtml(p.name)}" />
            <div class="qr-cap" style="color:${tc.accent}">${escapeHtml(memberBackupKey(p))}</div>
          </div>
          <div class="member-meta">
            <div class="meta-top">
              ${row.eventName ? `<span class="chip" style="background:#EEF2FF;color:#3730A3;border-color:#C7D2FE">🎯 ${escapeHtml(row.eventName)}</span>` : ''}
              <span class="chip" style="background:${tc.accent};color:#FFFFFF;border-color:${tc.accent}">#${idx + 1} · ${escapeHtml(p.team || 'General')}</span>
              ${p.rollNo ? `<span class="chip" style="background:#FFFFFF;color:#0B1B3A;border-color:#CBD5E1">ID: ${escapeHtml(p.rollNo)}</span>` : ''}
              ${ov > 0 ? `<span class="chip" style="background:#FFE4E6;color:#BE123C;border-color:#FDA4AF">⚠ ${ov} Overdue</span>` : ''}
              ${!p.active ? `<span class="chip" style="background:#E2E8F0;color:#475569;border-color:#94A3B8">Inactive</span>` : ''}
            </div>
            <h2>${escapeHtml(p.name)}</h2>
            <p class="member-sub">
              ${p.title ? `<b>${escapeHtml(p.title)}</b> · ` : ''}
              ${p.phone ? `📞 ${escapeHtml(p.phone)} · ` : ''}
              ✉ ${escapeHtml(p.email || '—')}
            </p>
            <p class="member-count" style="color:${tc.accent}">
              Carrying <b>${row.allocations.length}</b> item type(s) · <b>${row.unitsHeld}</b> total unit(s)
              ${p.idCardCanceledAt ? ` · <span style="color:#BE123C;font-weight:800">ID CARD CANCELED (${escapeHtml(formatDateShort(p.idCardCanceledAt))})</span>` : ''}
            </p>
          </div>
        </div>
        ${
          row.allocations.length === 0
            ? `<div class="empty-row">No equipment currently allocated to this participant.</div>`
            : `<table>
                <thead>
                  <tr>
                    <th style="width:58px">Part QR</th>
                    <th>Part Name, Code &amp; Details</th>
                    <th>Category / Storage</th>
                    <th style="width:74px">Condition</th>
                    <th style="width:66px;text-align:center">Qty</th>
                    <th style="width:86px">Allocated / Due</th>
                    <th style="width:82px">Status</th>
                  </tr>
                </thead>
                <tbody>
                  ${row.allocations
                    .map((a) => {
                      const cc = categoryColor(a.item?.category);
                      const cd = conditionColor(a.item?.condition);
                      const sc = statusPillColor(a.status);
                      return `
                    <tr>
                      <td class="qr-cell" style="border-left:4px solid ${cc.bar}">
                        ${a.qr ? `<img src="${a.qr}" alt="QR ${escapeHtml(a.item?.itemCode || '')}" />` : '—'}
                      </td>
                      <td>
                        <div class="part-name">${escapeHtml(a.itemName)}</div>
                        <div class="part-code"><b>${escapeHtml(a.item?.itemCode || '—')}</b>${a.item?.description ? ` · ${escapeHtml(a.item.description.slice(0, 72))}${a.item.description.length > 72 ? '…' : ''}` : ''}</div>
                        ${a.notes ? `<div class="part-note">Note: ${escapeHtml(a.notes)}</div>` : ''}
                      </td>
                      <td>
                        <span class="chip" style="background:${cc.bg};color:${cc.fg};border-color:${cc.bar}40">${escapeHtml(a.item?.category || 'General')}</span>
                        <div class="muted" style="margin-top:3px">📍 ${escapeHtml(a.item?.location || 'Unassigned')}</div>
                      </td>
                      <td>
                        <span class="pill" style="background:${cd.bg};color:${cd.fg};border-color:${cd.fg}25">${escapeHtml(a.item?.condition ? conditionLabel(a.item.condition) : '—')}</span>
                      </td>
                      <td style="text-align:center">
                        <b style="font-size:12px;color:#0B1B3A">${a.quantity}</b>
                        <div class="muted">${escapeHtml(a.item?.unit || 'pcs')}</div>
                      </td>
                      <td>
                        <div class="muted">Out: ${escapeHtml(formatDateShort(a.allocatedAt))}</div>
                        <div style="font-weight:700;color:${a.status === 'overdue' ? '#BE123C' : '#0B1B3A'}">Due: ${escapeHtml(formatDateShort(a.expectedReturnAt))}</div>
                      </td>
                      <td>
                        <span class="pill" style="background:${sc.bg};color:${sc.fg};border-color:${sc.border}">${escapeHtml((STATUS_META[a.status] || STATUS_META.active).label)}</span>
                      </td>
                    </tr>`;
                    })
                    .join('')}
                </tbody>
              </table>`
        }
      </section>`;
    })
    .join('');

  // Section 2: Complete Event Carry Lists (Color-coded Packed Teal vs Not Packed Amber)
  const carrySections = renderedCarry
    .map((list) => {
      const st = carryListStats(list);
      const headerGrad = st.isComplete
        ? 'linear-gradient(135deg,#065F46,#0D9488)'
        : 'linear-gradient(135deg,#0E7490,#2563EB)';
      return `
      <section class="carry-card">
        <div class="carry-head" style="background:${headerGrad}">
          <div>
            <div class="carry-kicker">Event Carry List · ${escapeHtml(list.event)}</div>
            <h3>${escapeHtml(list.title)}</h3>
            <p class="carry-sub">
              🏫 <b>${escapeHtml(list.collegeName)}</b> · 📍 <b>${escapeHtml(list.collegeLocation)}</b>
              ${list.eventDate ? ` · 📅 <b>${escapeHtml(formatDate(list.eventDate))}</b>` : ''}
            </p>
            ${list.notes ? `<p class="carry-note">Notes: ${escapeHtml(list.notes)}</p>` : ''}
          </div>
          <div class="carry-progress-box">
            <div class="carry-pct">${st.percent}%</div>
            <div class="carry-pct-sub">${st.packedTypes}/${st.totalTypes} Packed</div>
            <div class="carry-bar"><div class="carry-bar-fill" style="width:${st.percent}%"></div></div>
          </div>
        </div>
        <div class="carry-strip">
          <span><b style="color:#0F766E">● ${st.packedTypes} Packed</b></span>
          <span><b style="color:#B45309">● ${st.unpackedTypes} Not Packed</b></span>
          <span><b style="color:#1D4ED8">${st.packedUnits} / ${st.totalUnits} Total Units</b></span>
          <span style="margin-left:auto;color:#64748B">Status: <b style="color:#0B1B3A;text-transform:uppercase">${escapeHtml(list.status || 'packing')}</b></span>
        </div>
        ${
          list.items.length === 0
            ? `<div class="empty-row">No items in this carry list.</div>`
            : `<table>
                <thead>
                  <tr>
                    <th style="width:58px">Part QR</th>
                    <th>Part Name, Code &amp; Scanned Units</th>
                    <th>Category / Storage</th>
                    <th style="width:94px;text-align:center">Packed / Qty</th>
                    <th style="width:110px">Packed Info</th>
                    <th style="width:94px">Status</th>
                  </tr>
                </thead>
                <tbody>
                  ${list.items
                    .map((entry) => {
                      const packed = (Number(entry.packedQty) || 0) >= entry.quantity;
                      const cc = categoryColor(entry.category);
                      const stripe = packed ? '#0D9488' : '#D97706';
                      const rowBg = packed ? '#F0FDFA' : '#FFFBEB';
                      return `
                      <tr style="background:${rowBg}">
                        <td class="qr-cell" style="border-left:4px solid ${stripe}">
                          ${entry.qr ? `<img src="${entry.qr}" alt="QR ${escapeHtml(entry.itemCode)}" />` : '—'}
                        </td>
                        <td>
                          <div class="part-name">${escapeHtml(entry.itemName)}</div>
                          <div class="part-code"><b>${escapeHtml(entry.itemCode)}</b>${entry.description ? ` · ${escapeHtml(entry.description.slice(0, 64))}${entry.description.length > 64 ? '…' : ''}` : ''}</div>
                          ${entry.packedUnits?.length ? `<div class="unit-chips">${entry.packedUnits.map((u) => `<span>${escapeHtml(u)}</span>`).join('')}</div>` : ''}
                        </td>
                        <td>
                          <span class="chip" style="background:${cc.bg};color:${cc.fg};border-color:${cc.bar}40">${escapeHtml(entry.category || 'General')}</span>
                          <div class="muted" style="margin-top:3px">📍 ${escapeHtml(entry.location || '—')}</div>
                        </td>
                        <td style="text-align:center">
                          <b style="font-size:12px;color:${packed ? '#0F766E' : '#B45309'}">${Number(entry.packedQty) || 0} / ${entry.quantity}</b>
                          <div class="muted">${escapeHtml(entry.unit || 'pcs')}</div>
                        </td>
                        <td>
                          ${
                            entry.packedAt
                              ? `<div style="font-weight:600;color:#0F766E">${escapeHtml(entry.packedBy || 'Admin')}</div><div class="muted">${escapeHtml(formatDateShort(entry.packedAt))}</div>`
                              : `<span class="muted">Awaiting scan</span>`
                          }
                        </td>
                        <td>
                          ${
                            packed
                              ? `<span class="pill" style="background:#0D9488;color:#FFFFFF;border-color:#0D9488">✓ PACKED</span>`
                              : `<span class="pill" style="background:#FEF3C7;color:#92400E;border-color:#F59E0B">○ NOT PACKED</span>`
                          }
                        </td>
                      </tr>`;
                    })
                    .join('')}
                </tbody>
              </table>`
        }
      </section>`;
    })
    .join('');

  // Section 3: Master Consolidated Parts Roll-Up
  const masterSection = masterParts.length
    ? `
    <section class="master-card">
      <table>
        <thead>
          <tr>
            <th style="width:54px">QR</th>
            <th>Part Name &amp; Code</th>
            <th>Category / Storage</th>
            <th style="width:68px;text-align:center">With Team</th>
            <th style="width:74px;text-align:center">Carry List</th>
            <th style="width:66px;text-align:center">Total</th>
            <th>Assigned Holders</th>
          </tr>
        </thead>
        <tbody>
          ${masterParts
            .map((m) => {
              const cc = categoryColor(m.category);
              const total = m.allocatedQty + m.carryQty;
              return `
              <tr>
                <td class="qr-cell" style="border-left:4px solid ${cc.bar}">
                  ${m.qr ? `<img src="${m.qr}" alt="QR ${escapeHtml(m.itemCode)}" style="width:40px;height:40px" />` : '—'}
                </td>
                <td>
                  <div class="part-name">${escapeHtml(m.itemName)}</div>
                  <div class="part-code">${escapeHtml(m.itemCode)}</div>
                </td>
                <td>
                  <span class="chip" style="background:${cc.bg};color:${cc.fg};border-color:${cc.bar}40">${escapeHtml(m.category)}</span>
                  <div class="muted" style="margin-top:2px">📍 ${escapeHtml(m.location)}</div>
                </td>
                <td style="text-align:center;font-weight:700;color:#1D4ED8">${m.allocatedQty}</td>
                <td style="text-align:center;font-weight:700;color:#0F766E">${m.carryQty > 0 ? `${m.carryPacked}/${m.carryQty}` : '—'}</td>
                <td style="text-align:center;font-weight:800;color:#0B1B3A">${total} ${escapeHtml(m.unit)}</td>
                <td class="muted">${m.holders.size > 0 ? escapeHtml([...m.holders].join(', ')) : 'Carry kit only'}</td>
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>
    </section>`
    : '';

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(eventName)} — Color-Coded Event Manifest PDF</title>
  <style>
    @page { size: A4 portrait; margin: 9mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: 'Inter', Arial, Helvetica, sans-serif;
      color: #0B1B3A;
      background: #FFFFFF;
      font-size: 10px;
      line-height: 1.38;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    /* Cover Header */
    .doc-header {
      border-radius: 12px;
      padding: 15px 18px;
      background: linear-gradient(135deg, #0B1B3A 0%, #1E3A8A 62%, #0F766E 100%);
      color: #FFFFFF;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      margin-bottom: 10px;
    }
    .doc-kicker {
      font-size: 8.5px;
      font-weight: 800;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: #5EEAD4;
    }
    h1 { margin: 3px 0 5px; font-size: 21px; font-weight: 800; color: #FFFFFF; letter-spacing: -0.02em; }
    .doc-sub { margin: 0; font-size: 10.5px; color: #E2E8F0; }
    .doc-sub b { color: #FFFFFF; }
    .doc-stamp { margin: 4px 0 0; font-size: 8.5px; color: #94A3B8; }
    .doc-stats { display: flex; gap: 6px; flex-wrap: nowrap; }
    .stat-box {
      border-radius: 8px;
      padding: 7px 9px;
      text-align: center;
      min-width: 62px;
      background: rgba(255,255,255,0.12);
      border: 1px solid rgba(255,255,255,0.22);
    }
    .stat-box b { display: block; font-size: 15px; color: #FFFFFF; line-height: 1.1; }
    .stat-box span { font-size: 7.5px; color: #CBD5E1; text-transform: uppercase; font-weight: 700; letter-spacing: 0.04em; }
    .stat-teal { background: rgba(20,184,166,0.28); border-color: rgba(94,234,212,0.5); }
    .stat-amber { background: rgba(245,158,11,0.30); border-color: rgba(252,211,77,0.55); }
    .stat-red { background: rgba(244,63,94,0.36); border-color: rgba(253,164,175,0.65); }

    /* Color Legend Bar */
    .legend {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 12px;
      padding: 7px 11px;
      border: 1px solid #CBD5E1;
      border-radius: 8px;
      background: #F8FAFC;
      margin-bottom: 11px;
      font-size: 8.5px;
      font-weight: 600;
      color: #334155;
    }
    .legend-title { font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #0B1B3A; margin-right: 4px; }
    .legend-item { display: inline-flex; align-items: center; gap: 4px; }
    .dot { width: 8px; height: 8px; border-radius: 999px; display: inline-block; }

    /* Section Headers */
    .section-band {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 6px 11px;
      border-radius: 7px;
      color: #FFFFFF;
      font-size: 9.5px;
      font-weight: 800;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      margin: 13px 0 8px;
      break-after: avoid;
      page-break-after: avoid;
    }
    .band-blue { background: linear-gradient(90deg, #1E3A8A, #2563EB); }
    .band-violet { background: linear-gradient(90deg, #4C1D95, #7C3AED); }
    .band-teal { background: linear-gradient(90deg, #115E59, #0D9488); }
    .band-slate { background: linear-gradient(90deg, #0F172A, #334155); }

    /* Index table */
    .index-card, .master-card {
      border: 1px solid #CBD5E1;
      border-radius: 9px;
      overflow: hidden;
      margin-bottom: 10px;
    }

    /* Participant Cards */
    .member-card {
      border: 1.2px solid #CBD5E1;
      border-radius: 10px;
      margin-bottom: 11px;
      overflow: hidden;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .member-head {
      display: flex;
      gap: 12px;
      align-items: center;
      padding: 9px 12px;
      border-bottom: 1px solid #CBD5E1;
    }
    .member-id-qr {
      text-align: center;
      flex-shrink: 0;
      background: #FFFFFF;
      border: 1px solid #CBD5E1;
      border-radius: 8px;
      padding: 3px;
    }
    .member-id-qr img {
      width: 66px; height: 66px; display: block;
      image-rendering: pixelated;
    }
    .qr-cap { font-family: 'Courier New', monospace; font-size: 7px; font-weight: 800; margin-top: 2px; }
    .meta-top { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 3px; }
    .member-meta h2 { margin: 0 0 2px; font-size: 14.5px; font-weight: 800; color: #0B1B3A; }
    .member-sub { margin: 0; font-size: 9.5px; color: #334155; }
    .member-count { margin: 3px 0 0; font-size: 9.5px; }

    /* Carry List Cards */
    .carry-card {
      border: 1.2px solid #5EEAD4;
      border-radius: 10px;
      margin-bottom: 12px;
      overflow: hidden;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .carry-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding: 11px 13px;
      color: #FFFFFF;
    }
    .carry-kicker { font-size: 8px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.12em; color: #A7F3D0; }
    .carry-head h3 { margin: 2px 0; font-size: 14px; font-weight: 800; color: #FFFFFF; }
    .carry-sub { margin: 0; font-size: 9.5px; color: #E2E8F0; }
    .carry-note { margin: 4px 0 0; font-size: 8.5px; color: #CCFBF1; font-style: italic; }
    .carry-progress-box {
      min-width: 118px;
      text-align: center;
      background: rgba(255,255,255,0.14);
      border: 1px solid rgba(255,255,255,0.28);
      border-radius: 8px;
      padding: 6px 9px;
    }
    .carry-pct { font-size: 16px; font-weight: 800; line-height: 1; }
    .carry-pct-sub { font-size: 8px; color: #E2E8F0; margin: 2px 0 4px; font-weight: 700; }
    .carry-bar { height: 5px; border-radius: 99px; background: rgba(255,255,255,0.25); overflow: hidden; }
    .carry-bar-fill { height: 100%; background: #5EEAD4; }
    .carry-strip {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 6px 12px;
      background: #F8FAFC;
      border-bottom: 1px solid #CBD5E1;
      font-size: 9px;
    }

    /* Tables */
    table { width: 100%; border-collapse: collapse; }
    th {
      text-align: left;
      font-size: 7.8px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #334155;
      background: #F1F5F9;
      padding: 5.5px 7px;
      border-bottom: 1px solid #CBD5E1;
    }
    td { padding: 5.5px 7px; border-bottom: 1px solid #E2E8F0; vertical-align: middle; font-size: 9px; }
    tr:last-child td { border-bottom: 0; }
    .qr-cell { text-align: center; }
    .qr-cell img {
      width: 46px; height: 46px; display: block; margin: 0 auto;
      background: #FFFFFF; border: 1px solid #CBD5E1; border-radius: 4px; padding: 2px;
      image-rendering: pixelated;
    }
    .part-name { font-weight: 700; font-size: 10px; color: #0B1B3A; }
    .part-code, .muted { font-size: 8px; color: #64748B; }
    .part-note { font-size: 8px; color: #1D4ED8; font-style: italic; margin-top: 2px; }
    .unit-chips { display: flex; flex-wrap: wrap; gap: 3px; margin-top: 3px; }
    .unit-chips span {
      background: #DBEAFE; color: #1E40AF; border-radius: 3px;
      padding: 1px 4px; font-family: 'Courier New', monospace; font-size: 7.5px; font-weight: 700;
    }
    .chip {
      display: inline-block; padding: 1.5px 6px; border-radius: 999px;
      font-size: 7.8px; font-weight: 800; border: 1px solid transparent; white-space: nowrap;
    }
    .pill {
      display: inline-block; padding: 2px 6.5px; border-radius: 999px;
      font-size: 7.8px; font-weight: 800; border: 1px solid transparent; white-space: nowrap;
    }
    .team-dot { display: inline-block; width: 7px; height: 7px; border-radius: 99px; margin-right: 4px; }
    .empty-row { padding: 10px 12px; font-size: 9.5px; color: #64748B; font-style: italic; }
    .page-break-before { break-before: page; page-break-before: always; }
    .footer {
      margin-top: 14px; padding-top: 6px; border-top: 1px dashed #CBD5E1;
      font-size: 8px; color: #64748B; text-align: center;
    }
  </style>
</head>
<body>
  <header class="doc-header">
    <div>
      <div class="doc-kicker">${escapeHtml(teamName || 'RoboVault Robotics Lab')} · Complete Color-Coded Event Manifest</div>
      <h1>${escapeHtml(eventName)}</h1>
      <p class="doc-sub">${eventLine}</p>
      <p class="doc-stamp">Generated ${escapeHtml(generated)} · Every QR code in this manifest is signed &amp; lifetime unique.</p>
    </div>
    <div class="doc-stats">
      <div class="stat-box"><b>${rows.length}</b><span>Members</span></div>
      <div class="stat-box"><b>${totalUnits}</b><span>Units Out</span></div>
      ${overdueCount > 0 ? `<div class="stat-box stat-red"><b>${overdueCount}</b><span>Overdue</span></div>` : ''}
      <div class="stat-box stat-teal"><b>${packedCarryTypes}</b><span>Packed</span></div>
      <div class="stat-box stat-amber"><b>${pendingCarryTypes}</b><span>Pending</span></div>
    </div>
  </header>

  <div class="legend">
    <span class="legend-title">Color Guide:</span>
    <span class="legend-item"><span class="dot" style="background:#7C3AED"></span> Electronics / Boards</span>
    <span class="legend-item"><span class="dot" style="background:#0891B2"></span> Sensors / Vision</span>
    <span class="legend-item"><span class="dot" style="background:#D97706"></span> Power / Pending Pack</span>
    <span class="legend-item"><span class="dot" style="background:#E11D48"></span> Motors / Overdue</span>
    <span class="legend-item"><span class="dot" style="background:#059669"></span> Mechanical / Tools</span>
    <span class="legend-item"><span class="dot" style="background:#0D9488"></span> Packed &amp; Ready</span>
    <span class="legend-item"><span class="dot" style="background:#1D4ED8"></span> Software / Active</span>
  </div>

  <div class="section-band band-blue">
    <span>Quick Directory Index — All Participants (${rows.length})</span>
    <span>At-a-Glance Overview</span>
  </div>
  <section class="index-card">
    ${
      rows.length === 0
        ? `<div class="empty-row">No participants assigned to this event.</div>`
        : `<table>
            <thead>
              <tr>
                <th style="width:28px;text-align:center">#</th>
                <th>Member Name &amp; ID</th>
                ${showEventCol ? '<th>Event</th>' : ''}
                <th>Sub-team</th>
                <th>Contact</th>
                <th style="width:52px;text-align:center">Parts</th>
                <th style="width:52px;text-align:center">Units</th>
                <th style="width:82px">Status</th>
              </tr>
            </thead>
            <tbody>${directoryRows}</tbody>
          </table>`
    }
  </section>

  <div class="section-band band-violet">
    <span>Section 1 — Participants &amp; Assigned Parts (ID QR + Part QR Codes)</span>
    <span>${rows.length} Members · ${totalUnits} Units</span>
  </div>
  ${participantSections || '<p class="empty-row">No participants assigned to this event.</p>'}

  ${
    carrySections
      ? `<div class="section-band band-teal">
          <span>Section 2 — Event Carry Lists (Not Packed Listed First)</span>
          <span>${packedCarryTypes}/${totalCarryTypes} Packed</span>
        </div>
        ${carrySections}`
      : ''
  }

  ${
    masterSection
      ? `<div class="section-band band-slate">
          <span>Section 3 — Master Consolidated Parts Summary (Entire Event)</span>
          <span>${masterParts.length} Unique Part Types</span>
        </div>
        ${masterSection}`
      : ''
  }

  <p class="footer">RoboVault · Complete Color-Coded Event Manifest · Tip: Enable “Background graphics” in Print settings if colors do not appear.</p>
</body>
</html>`;

  const existing = document.getElementById('rv-manifest-frame');
  if (existing) existing.remove();
  const frame = document.createElement('iframe');
  frame.id = 'rv-manifest-frame';
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
  document.body.appendChild(frame);
  const doc = frame.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();

  await new Promise((resolve) => {
    const imgs = Array.from(doc.images || []);
    if (imgs.length === 0) return resolve();
    let pending = imgs.length;
    const timer = setTimeout(resolve, 2500);
    const done = () => {
      pending -= 1;
      if (pending <= 0) {
        clearTimeout(timer);
        resolve();
      }
    };
    imgs.forEach((img) => {
      if (img.complete) done();
      else {
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
      }
    });
  });
  await new Promise((r) => setTimeout(r, 150));

  try {
    frame.contentWindow.focus();
    frame.contentWindow.print();
    toast?.success('Color PDF opened — enable "Background graphics" in print settings if needed');
  } catch {
    toast?.error('Unable to open print dialog.');
  }
  setTimeout(() => frame.remove(), 60000);
}

/* ------------------------------------------------------------------- Page */

export default function EventRoster() {
  const state = useStore();
  const toast = useToast();

  // Gather all events from catalog + participants + carry lists.
  const allEvents = useMemo(() => {
    const set = new Set(EVENT_NAMES);
    state.users.forEach((u) => u.role === 'participant' && u.event && set.add(u.event));
    (state.carryLists || []).forEach((l) => l.event && set.add(l.event));
    return [...set];
  }, [state.users, state.carryLists]);

  const [selectedEvent, setSelectedEvent] = useState(() => allEvents[0] || 'Robo Soccer');
  const [sortBy, setSortBy] = useState('team'); // team | name | roll | items
  const [search, setSearch] = useState('');
  const [printing, setPrinting] = useState(false);
  const [printingAll, setPrintingAll] = useState(false);

  const eventCounts = useMemo(() => {
    const map = {};
    allEvents.forEach((ev) => {
      const needle = ev.toLowerCase();
      map[ev] = state.users.filter(
        (u) => u.role === 'participant' && String(u.event || '').trim().toLowerCase() === needle,
      ).length;
    });
    return map;
  }, [allEvents, state.users]);

  const eventCarryLists = useMemo(() => {
    const needle = selectedEvent.toLowerCase();
    return (state.carryLists || [])
      .filter((l) => String(l.event || '').trim().toLowerCase() === needle)
      .map((l) => ({
        ...l,
        items: (l.items || []).map((entry) => ({
          ...entry,
          invItem: state.inventory.find((i) => i.id === entry.itemId) || null,
        })),
      }));
  }, [state.carryLists, state.inventory, selectedEvent]);

  const participantRows = useMemo(() => {
    const needle = selectedEvent.toLowerCase();
    const term = search.trim().toLowerCase();

    const rows = state.users
      .filter(
        (u) => u.role === 'participant' && String(u.event || '').trim().toLowerCase() === needle,
      )
      .map((p) => {
        const allocations = state.allocations
          .filter((a) => a.participantId === p.id && !a.returnedAt && a.quantity > 0)
          .map((a) => ({
            ...a,
            status: allocationStatus(a, state.returnRequests),
            item: state.inventory.find((i) => i.id === a.itemId) || null,
          }))
          .sort((a, b) => {
            const c = String(a.item?.category || '').localeCompare(String(b.item?.category || ''));
            return c !== 0 ? c : a.itemName.localeCompare(b.itemName);
          });
        return {
          participant: p,
          allocations,
          unitsHeld: allocations.reduce((s, a) => s + a.quantity, 0),
        };
      })
      .filter((row) => {
        if (!term) return true;
        const p = row.participant;
        const itemsText = row.allocations.map((a) => `${a.itemName} ${a.item?.itemCode || ''}`).join(' ');
        return `${p.name} ${p.rollNo} ${p.team} ${p.email} ${itemsText}`.toLowerCase().includes(term);
      });

    return rows.sort((a, b) => {
      if (sortBy === 'name') return a.participant.name.localeCompare(b.participant.name);
      if (sortBy === 'roll') return String(a.participant.rollNo || '').localeCompare(String(b.participant.rollNo || ''));
      if (sortBy === 'items') return b.unitsHeld - a.unitsHeld || a.participant.name.localeCompare(b.participant.name);
      const t = String(a.participant.team || 'zzz').localeCompare(String(b.participant.team || 'zzz'));
      return t !== 0 ? t : a.participant.name.localeCompare(b.participant.name);
    });
  }, [state.users, state.allocations, state.returnRequests, state.inventory, selectedEvent, sortBy, search]);

  const totalUnits = participantRows.reduce((s, r) => s + r.unitsHeld, 0);
  const primaryVenue = eventCarryLists[0] || null;

  const handlePrint = async () => {
    setPrinting(true);
    try {
      await printEventManifestPdf({
        eventName: selectedEvent,
        teamName: state.settings.teamName,
        rows: participantRows,
        carryLists: eventCarryLists,
        toast,
      });
    } finally {
      setPrinting(false);
    }
  };

  const handlePrintAll = async () => {
    setPrintingAll(true);
    try {
      const events = allEvents.length ? allEvents : EVENT_NAMES;
      const rows = [];
      const carryLists = [];
      events.forEach((ev) => {
        const needle = ev.toLowerCase();
        const evRows = state.users
          .filter((u) => u.role === 'participant' && String(u.event || '').trim().toLowerCase() === needle)
          .map((p) => {
            const allocations = state.allocations
              .filter((a) => a.participantId === p.id && !a.returnedAt && a.quantity > 0)
              .map((a) => ({
                ...a,
                status: allocationStatus(a, state.returnRequests),
                item: state.inventory.find((i) => i.id === a.itemId) || null,
              }))
              .sort((a, b) => {
                const c = String(a.item?.category || '').localeCompare(String(b.item?.category || ''));
                return c !== 0 ? c : a.itemName.localeCompare(b.itemName);
              });
            return {
              participant: p,
              eventName: ev,
              allocations,
              unitsHeld: allocations.reduce((s, a) => s + a.quantity, 0),
            };
          })
          .sort((a, b) => a.participant.name.localeCompare(b.participant.name));
        rows.push(...evRows);
        const lists = (state.carryLists || [])
          .filter((l) => String(l.event || '').trim().toLowerCase() === needle)
          .map((l) => ({
            ...l,
            items: (l.items || []).map((entry) => ({
              ...entry,
              invItem: state.inventory.find((i) => i.id === entry.itemId) || null,
            })),
          }));
        carryLists.push(...lists);
      });
      await printEventManifestPdf({
        eventName: `All Events Manifest (${events.length} events)`,
        events,
        teamName: state.settings.teamName,
        rows,
        carryLists,
        toast,
      });
    } finally {
      setPrintingAll(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Event Manifest & Roster"
                subtitle="Systematically view participants by event, who carries which part, and export a full color-coded PDF with Member ID QR and Part QR codes. Export one event or every event in a single PDF."
        actions={
          <>
            <Button size="md" variant="secondary" loading={printingAll} onClick={handlePrintAll}>
              <Printer className="h-4 w-4" aria-hidden="true" /> Export All Events PDF
            </Button>
            <Button size="md" loading={printing} onClick={handlePrint}>
              <Printer className="h-4 w-4" aria-hidden="true" /> Export Color PDF
            </Button>
          </>
        }
      />

      {/* Event selector pills */}
      <div className="flex flex-wrap gap-2">
        {allEvents.map((ev) => {
          const active = ev === selectedEvent;
          return (
            <button
              key={ev}
              type="button"
              onClick={() => setSelectedEvent(ev)}
              className={cn(
                'inline-flex min-h-[40px] items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-all',
                active
                  ? 'border-blue-600 bg-blue-600 text-white shadow-sm shadow-blue-600/25'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50',
              )}
            >
              <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
              {ev}
              <span
                className={cn(
                  'rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none',
                  active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600',
                )}
              >
                {eventCounts[ev] || 0}
              </span>
            </button>
          );
        })}
      </div>

      {/* Event overview & venue header */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <Badge tone={eventTone(selectedEvent)} dot>{selectedEvent}</Badge>
            <h2 className="mt-2 font-display text-xl font-extrabold text-navy-900">
              {primaryVenue ? primaryVenue.collegeName : 'Venue not set yet'}
            </h2>
            {primaryVenue ? (
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-teal-600" aria-hidden="true" />
                  {primaryVenue.collegeLocation}
                </span>
                {primaryVenue.eventDate && (
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                    {formatDate(primaryVenue.eventDate)}
                  </span>
                )}
              </div>
            ) : (
              <p className="mt-1 text-xs text-slate-500">
                Create a carry list under <strong>Things to Carry</strong> to attach a college name and location to this event.
              </p>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-center">
              <p className="font-display text-lg font-extrabold text-navy-900">{participantRows.length}</p>
              <p className="text-[10.5px] text-slate-500">Members</p>
            </div>
            <div className="rounded-xl bg-blue-50 px-3.5 py-2.5 text-center">
              <p className="font-display text-lg font-extrabold text-blue-800">{totalUnits}</p>
              <p className="text-[10.5px] text-blue-700">Units carried</p>
            </div>
            <div className="rounded-xl bg-teal-50 px-3.5 py-2.5 text-center">
              <p className="font-display text-lg font-extrabold text-teal-800">{eventCarryLists.length}</p>
              <p className="text-[10.5px] text-teal-700">Carry lists</p>
            </div>
          </div>
        </div>

        <div className="mt-4 grid gap-2.5 border-t border-slate-100 pt-4 sm:grid-cols-[minmax(0,1fr)_200px]">
          <SearchInput value={search} onChange={setSearch} placeholder="Search member name, ID, sub-team, or part…" />
          <Select value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sort participants">
            <option value="team">Sort by Sub-team → Name</option>
            <option value="name">Sort by Name (A–Z)</option>
            <option value="roll">Sort by Roll / Member ID</option>
            <option value="items">Sort by Units Carried</option>
          </Select>
        </div>
      </Card>

      {/* Systematic Participant Roster Cards */}
      {participantRows.length === 0 ? (
        <Card>
          <EmptyState
            icon={search ? Search : Users}
            title="No participants for this event"
            description="Assign participants to this event from the Participants page to see their ID QR and carried parts here."
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {participantRows.map((row) => {
            const p = row.participant;
            return (
              <Card key={p.id} className="overflow-hidden">
                <div className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3.5">
                    <div className="text-center">
                      <QrThumb payload={memberQrPayload(p)} alt={`ID QR for ${p.name}`} size={72} />
                      <p className="mt-1 font-mono text-[9.5px] font-bold text-slate-600">{memberBackupKey(p)}</p>
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Avatar name={p.name} size="sm" tone="teal" />
                        <h3 className="font-display text-base font-extrabold text-navy-900">{p.name}</h3>
                        {p.rollNo && <Badge tone="slate">{p.rollNo}</Badge>}
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        {p.team || 'General'} · {p.title || 'Team Member'}
                        {p.phone ? ` · ${p.phone}` : ''}
                      </p>
                      <p className="mt-0.5 text-[11.5px] text-slate-500">{p.email}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge tone={row.unitsHeld > 0 ? 'blue' : 'slate'}>
                      {row.allocations.length} part{row.allocations.length === 1 ? '' : 's'} · {row.unitsHeld} unit{row.unitsHeld === 1 ? '' : 's'}
                    </Badge>
                  </div>
                </div>

                {row.allocations.length === 0 ? (
                  <p className="px-4 py-4 text-xs text-slate-500">No equipment currently allocated to {p.name}.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[680px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-100 bg-white text-[10.5px] uppercase tracking-wide text-slate-400">
                          <th className="px-4 py-2.5 font-semibold">Part QR</th>
                          <th className="px-3 py-2.5 font-semibold">Part Name &amp; Code</th>
                          <th className="px-3 py-2.5 font-semibold">Category / Storage</th>
                          <th className="px-3 py-2.5 font-semibold">Condition</th>
                          <th className="px-3 py-2.5 font-semibold">Qty</th>
                          <th className="px-3 py-2.5 font-semibold">Due Date</th>
                          <th className="px-3 py-2.5 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {row.allocations.map((a) => {
                          const meta = STATUS_META[a.status] || STATUS_META.active;
                          return (
                            <tr key={a.id} className="hover:bg-slate-50/50">
                              <td className="px-4 py-2.5">
                                {a.item ? (
                                  <QrThumb payload={qrPayload(a.item)} alt={`QR for ${a.itemName}`} size={52} />
                                ) : (
                                  <span className="text-slate-300">—</span>
                                )}
                              </td>
                              <td className="px-3 py-2.5">
                                <p className="font-semibold text-navy-900">{a.itemName}</p>
                                <p className="text-[11px] text-slate-500">
                                  {a.item?.itemCode || '—'}
                                  {a.notes ? ` · ${a.notes}` : ''}
                                </p>
                              </td>
                              <td className="px-3 py-2.5">
                                <p className="text-navy-800">{a.item?.category || '—'}</p>
                                <p className="text-[11px] text-slate-400">{a.item?.location || '—'}</p>
                              </td>
                              <td className="px-3 py-2.5 text-slate-600">
                                {a.item?.condition ? conditionLabel(a.item.condition) : '—'}
                              </td>
                              <td className="px-3 py-2.5 font-bold text-navy-900">
                                {a.quantity} {a.item?.unit || 'pcs'}
                              </td>
                              <td className="px-3 py-2.5 text-slate-600">{formatDateShort(a.expectedReturnAt)}</td>
                              <td className="px-3 py-2.5">
                                <Badge tone={meta.tone}>{meta.label}</Badge>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Event Carry Lists Summary */}
      {eventCarryLists.length > 0 && (
        <div className="space-y-4">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-navy-900">
            <PackageCheck className="h-4 w-4 text-teal-600" aria-hidden="true" />
            Event Carry Lists
          </h3>
          {eventCarryLists.map((list) => {
            const st = carryListStats(list);
            return (
              <Card key={list.id} className="overflow-hidden">
                <CardHeader
                  title={list.title}
                  subtitle={`${list.collegeName} · ${list.collegeLocation}`}
                  icon={Building2}
                  action={<Badge tone={st.isComplete ? 'teal' : 'amber'}>{st.packedTypes}/{st.totalTypes} packed</Badge>}
                />
                <div className="px-4 pb-2 pt-2 sm:px-5">
                  <ProgressBar value={st.percent} tone={st.isComplete ? 'teal' : 'blue'} />
                </div>
                <ul className="divide-y divide-slate-100 px-4 pb-3 sm:px-5">
                  {(list.items || []).map((entry) => {
                    const packed = (Number(entry.packedQty) || 0) >= entry.quantity;
                    return (
                      <li key={entry.itemId} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="flex min-w-0 items-center gap-3">
                          {entry.invItem ? (
                            <QrThumb payload={qrPayload(entry.invItem)} alt={`QR for ${entry.itemName}`} size={44} />
                          ) : (
                            <Package className="h-5 w-5 text-slate-300" />
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-semibold text-navy-900">{entry.itemName}</p>
                            <p className="text-[11px] text-slate-500">
                              {entry.itemCode} · {Number(entry.packedQty) || 0}/{entry.quantity} {entry.unit}
                            </p>
                          </div>
                        </div>
                        <Badge tone={packed ? 'teal' : 'amber'}>
                          {packed ? (
                            <>
                              <CheckCircle2 className="mr-1 h-3 w-3" /> Packed
                            </>
                          ) : (
                            <>
                              <Circle className="mr-1 h-3 w-3" /> Not packed
                            </>
                          )}
                        </Badge>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
