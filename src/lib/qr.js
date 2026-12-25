import QRCode from 'qrcode';

// Demo signing secret. When Cloud Functions are connected, token signing and
// verification move server-side and this file only renders/verifies through it.
// Kept at v2 so stickers printed before unit-wise labels existed still verify.
const DEMO_SECRET = 'robovault::demo::qr::v2';

// A4 sticker sheet: two 30 mm-high stickers per row, eight rows per page.
export const LABELS_PER_SHEET = 16;

// Sanity cap so a huge stock quantity cannot lock up the browser generating
// thousands of QR bitmaps in one go.
export const MAX_UNIT_LABELS = 300;

// Ambiguous characters (0/O, 1/I) are left out so backup keys can be read
// from a damaged or dirty label without guesswork.
const HUMAN_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function fnv1a(str, seed = 0x811c9dc5) {
  let hash = seed >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/** Unit code printed on quantity-wise stickers, e.g. U003. */
export function unitCode(unit) {
  return `U${String(unit).padStart(3, '0')}`;
}

/** Maximum number of unit-wise labels that can exist for an item. */
export function unitLabelLimit(item) {
  if (!item || item.trackingType !== 'bulk') return 0;
  const qty = Math.floor(Number(item.quantityTotal) || 0);
  return Math.max(0, Math.min(qty, MAX_UNIT_LABELS));
}

/**
 * Signature bound to the item id, item code and per-item secret salt.
 * When `unit` is given (quantity-wise labels for bulk stock) the signature
 * also binds the unit number, so every unit sticker is unique and cannot be
 * swapped with another unit, while still verifying to the same item.
 * Reissuing an item rotates qrSalt, which immediately invalidates all labels
 * for that item — shared and unit-wise alike.
 */
export function signItem(item, unit = null) {
  const canonical = unit
    ? `v3|${item.id}|${item.itemCode || ''}|${item.qrSalt || ''}|${unitCode(unit)}`
    : `v2|${item.id}|${item.itemCode || ''}|${item.qrSalt || ''}`;
  const a = fnv1a(`${DEMO_SECRET}|${canonical}`);
  const b = fnv1a(`${canonical}|${DEMO_SECRET}`, 0x9e3779b9);
  return `${a}${b}`;
}

function humanCode(input, length = 8) {
  let x = (parseInt(fnv1a(input), 16) ^ parseInt(fnv1a(`${input}|rv`, 0x9e3779b9), 16)) >>> 0;
  let out = '';
  for (let i = 0; i < length; i += 1) {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    out += HUMAN_ALPHABET[x % HUMAN_ALPHABET.length];
  }
  return out;
}

const grouped = (code) => `${code.slice(0, 4)}-${code.slice(4, 8)}`;
const normalizeCode = (value) => String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Public, human-readable seal printed on the sticker and shown after scanning. */
export function sealId(item, unit = null) {
  return grouped(humanCode(`seal|${signItem(item, unit)}`));
}

/** Recovery key printed on the label so a damaged QR can still be identified. */
export function recoveryKey(item, unit = null) {
  const base = `recovery|${item.id}|${item.qrSalt || ''}`;
  return `BK-${grouped(humanCode(unit ? `${base}|${unitCode(unit)}` : base))}`;
}

/**
 * QR payload. Without a unit it is the shared v2 product sticker; with a unit
 * it is a v3 unit-wise sticker whose signature, seal and backup key are unique.
 */
export function qrPayload(item, unit = null) {
  if (unit) {
    return `RVQR|3|${item.id}|${item.itemCode || ''}|${unitCode(unit)}|${signItem(item, unit)}`;
  }
  return `RVQR|2|${item.id}|${item.itemCode || ''}|${signItem(item)}`;
}

export function labelMeta(item, unit = null) {
  return {
    payload: qrPayload(item, unit),
    sealId: sealId(item, unit),
    recoveryKey: recoveryKey(item, unit),
    unit: unit || null,
    unitCode: unit ? unitCode(unit) : null,
  };
}

/**
 * Generate a cryptographically strong, lifetime-unique salt token so no two
 * QR codes ever collide across item creations, deletions or card reissues.
 */
export function generateUniqueSalt(prefix = 'qr', existingSalts = new Set()) {
  const randomPart = () => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID().replace(/-/g, '');
    }
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint8Array(16);
      crypto.getRandomValues(buf);
      return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
    }
    return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}_${Math.random().toString(36).slice(2, 12)}`;
  };
  let candidate = `${prefix}_${randomPart()}`;
  let attempts = 0;
  while (existingSalts.has(candidate) && attempts < 25) {
    candidate = `${prefix}_${randomPart()}`;
    attempts += 1;
  }
  return candidate;
}

/**
 * Verify a scanned QR string. Returns { ok, itemId, item, sealId, recoveryKey,
 * unit, reason }. When `options.deletedItems` is passed, scanning a deleted
 * item's QR returns { ok: false, status: 'deleted_item', deletedAt, deletedBy,
 * itemName, itemCode, reason }.
 */
export function verifyQrPayload(text, findItemById, options = {}) {
  const raw = String(text || '').trim();
  if (!raw) return { ok: false, reason: 'Empty QR code.' };
  const parts = raw.split('|');
  if (parts[0] !== 'RVQR') return { ok: false, reason: 'This is not a RoboVault QR label.' };
  if (parts[1] === '1') {
    return {
      ok: false,
      reason: 'This sticker uses an older QR format. Reissue the label from Inventory and replace it.',
    };
  }
  if (parts[1] !== '2' && parts[1] !== '3') {
    return { ok: false, reason: 'Unsupported QR label version.' };
  }
  const expectedLen = parts[1] === '3' ? 6 : 5;
  if (parts.length !== expectedLen) {
    return { ok: false, reason: 'This QR label is incomplete or has been altered.' };
  }
  const [, version, itemId, itemCode] = parts;
  let unit = null;
  let signature = parts[4];
  if (version === '3') {
    const match = /^U(\d{3})$/.exec(parts[4] || '');
    const unitNumber = match ? Number(match[1]) : 0;
    if (!match || unitNumber < 1) {
      return { ok: false, reason: 'This unit sticker has an invalid unit number and has been altered.' };
    }
    unit = unitNumber;
    signature = parts[5];
  }

  const deletedItems = Array.isArray(options?.deletedItems) ? options.deletedItems : [];
  const item = findItemById(itemId);
  if (!item) {
    const tomb = deletedItems.find(
      (d) =>
        d.itemId === itemId ||
        (d.signature && d.signature === signature) ||
        (d.itemCode && d.itemCode === itemCode && d.qrSalt && signItem({ id: d.itemId, itemCode: d.itemCode, qrSalt: d.qrSalt }, unit) === signature),
    );
    if (tomb) {
      return {
        ok: false,
        status: 'deleted_item',
        itemId: tomb.itemId,
        itemCode: tomb.itemCode || itemCode,
        itemName: tomb.itemName || 'Deleted item',
        deletedAt: tomb.deletedAt || null,
        deletedBy: tomb.deletedBy || '',
        reason: `${tomb.itemName || 'This item'} (${tomb.itemCode || itemCode}) was removed from inventory.`,
      };
    }
    return { ok: false, reason: 'The item in this QR code no longer exists.' };
  }
  if ((item.itemCode || '') !== itemCode) {
    return {
      ok: false,
      reason: 'This label does not match the item’s current record. Reissue the QR label from Inventory.',
    };
  }
  const expected = signItem(item, unit);
  if (expected !== signature) {
    return {
      ok: false,
      reason: 'QR signature verification failed. This label is altered, forged or has been revoked.',
    };
  }
  return {
    ok: true,
    itemId: item.id,
    item,
    sealId: sealId(item, unit),
    recoveryKey: recoveryKey(item, unit),
    unit,
    unitCode: unit ? unitCode(unit) : null,
  };
}

// Cache rendered QR images so repeated views (lists, modal reopen, PDF) are instant.
const qrImageCache = new Map();

export async function qrDataUrl(payload, size = 260) {
  const key = `${size}|${payload}`;
  const cached = qrImageCache.get(key);
  if (cached) return cached;
  const promise = QRCode.toDataURL(payload, {
    // High error correction keeps the label readable through scratches and scuffs.
    errorCorrectionLevel: 'Q',
    margin: 1,
    width: size,
    color: { dark: '#0B1B3A', light: '#FFFFFF' },
  });
  qrImageCache.set(key, promise);
  if (qrImageCache.size > 600) {
    const firstKey = qrImageCache.keys().next().value;
    qrImageCache.delete(firstKey);
  }
  promise.catch(() => qrImageCache.delete(key));
  return promise;
}

function keyMatches(key, norm) {
  const clean = normalizeCode(key);
  return clean === norm || (norm.length === 8 && clean.slice(2) === norm);
}

/**
 * Manual lookup used when the camera is unavailable or the QR is damaged.
 * Accepts item ID, printed item code, exact item name, or the backup key
 * printed on the sticker (with or without its "BK-" prefix). Unit-wise
 * stickers carry their own backup key; that key identifies both the item and
 * the exact unit.
 */
export function manualLookup(input, state) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  const q = raw.toLowerCase();
  const norm = normalizeCode(raw);
  const inventory = state?.inventory || [];

  const direct = inventory.find(
    (i) =>
      i.id.toLowerCase() === q ||
      i.itemCode.toLowerCase() === q ||
      i.name.toLowerCase() === q,
  );
  if (direct) {
    const by =
      direct.id.toLowerCase() === q
        ? 'item ID'
        : direct.itemCode.toLowerCase() === q
          ? 'item code'
          : 'item name';
    return { item: direct, by, unit: null };
  }

  // Shared product sticker backup key.
  for (const item of inventory) {
    if (keyMatches(recoveryKey(item), norm)) return { item, by: 'backup key', unit: null };
  }

  // Quantity-wise sticker backup key: search every unit that could have been
  // printed for bulk-tracked stock.
  for (const item of inventory) {
    const limit = unitLabelLimit(item);
    for (let u = 1; u <= limit; u += 1) {
      if (keyMatches(recoveryKey(item, u), norm)) return { item, by: 'backup key', unit: u };
    }
  }
  return null;
}

export function resolveManualCode(input, state) {
  return manualLookup(input, state)?.item || null;
}

/* ------------------------------------------------------- member ID card QR */

const MEMBER_SALT_FALLBACK = 'base';

/** Effective secret salt for a member's ID card QR (rotates on reissue). */
export function memberCardSalt(user) {
  return String(user?.idCardSalt || MEMBER_SALT_FALLBACK);
}

/** Stable identity of the member QR payload; changes when the card is reissued. */
export function memberCardQrKey(user) {
  return `${user?.id || ''}:${user?.rollNo || ''}:${memberCardSalt(user)}`;
}

/**
 * Signature bound to the member's id, printed member ID and card salt.
 * Reissuing an ID card rotates idCardSalt, which invalidates every card
 * printed before the reissue.
 */
export function signMemberCard(user) {
  const canonical = `m1|${user?.id || ''}|${user?.rollNo || ''}|${memberCardSalt(user)}`;
  const a = fnv1a(`${DEMO_SECRET}|${canonical}`);
  const b = fnv1a(`${canonical}|${DEMO_SECRET}`, 0x9e3779b9);
  return `${a}${b}`;
}

/** Public seal printed on the back/bottom of the ID card. */
export function memberSealId(user) {
  return `MS-${grouped(humanCode(`member-seal|${signMemberCard(user)}`))}`;
}

/** Backup key printed on the ID card so a damaged QR can still be identified. */
export function memberBackupKey(user) {
  const base = `member-recovery|${user?.id || ''}|${memberCardSalt(user)}`;
  return `MB-${grouped(humanCode(base))}`;
}

/** Signed QR payload carried on the member's ID card (version M1). */
export function memberQrPayload(user) {
  const roll = encodeURIComponent(String(user?.rollNo || ''));
  return `RVQR|M1|${user?.id || ''}|${roll}|${signMemberCard(user)}`;
}

export function isMemberQrPayload(text) {
  return String(text || '').trim().startsWith('RVQR|M1|');
}

/**
 * Verify a scanned member ID card QR. Returns { ok, user, userId, backupKey,
 * sealId, rollNo, reason }. When `options.canceledIdCards` is passed, scanning
 * a revoked or reissued card returns { ok: false, status: 'canceled_id',
 * canceledAt, canceledBy, memberName, rollNo, cancelReason, reason }.
 */
export function verifyMemberQrPayload(text, findUserById, options = {}) {
  const raw = String(text || '').trim();
  if (!raw.startsWith('RVQR|')) return { ok: false, reason: 'This is not a RoboVault QR code.' };
  const parts = raw.split('|');
  if (parts[1] !== 'M1') return { ok: false, reason: 'This is not a RoboVault member ID QR code.' };
  if (parts.length !== 5) {
    return { ok: false, reason: 'This ID card QR code is incomplete or has been altered.' };
  }
  const [, , userId, encodedRoll, signature] = parts;
  let rollNo = '';
  try {
    rollNo = decodeURIComponent(encodedRoll || '');
  } catch {
    return { ok: false, reason: 'This ID card QR code is incomplete or has been altered.' };
  }

  const canceledIdCards = Array.isArray(options?.canceledIdCards) ? options.canceledIdCards : [];
  const matchCanceled = () =>
    canceledIdCards.find(
      (c) =>
        c.signature === signature ||
        (c.userId === userId && c.salt && signMemberCard({ id: userId, rollNo: c.rollNo || rollNo, idCardSalt: c.salt }) === signature),
    );

  const user = findUserById(userId);
  if (!user) {
    const canceled = matchCanceled();
    if (canceled) {
      return {
        ok: false,
        status: 'canceled_id',
        userId: canceled.userId,
        memberName: canceled.memberName || 'Member',
        rollNo: canceled.rollNo || rollNo,
        canceledAt: canceled.canceledAt || null,
        canceledBy: canceled.canceledBy || '',
        cancelReason: canceled.reason || 'ID card canceled',
        reason: `ID card for ${canceled.memberName || 'this member'} was canceled.`,
      };
    }
    return { ok: false, reason: 'The member in this ID card no longer exists.' };
  }
  if (user.role !== 'participant') {
    return { ok: false, reason: 'This QR code is not a member ID card.' };
  }

  const canceledEntry = matchCanceled();
  if (canceledEntry) {
    return {
      ok: false,
      status: 'canceled_id',
      userId: user.id,
      memberName: user.name || canceledEntry.memberName,
      rollNo: user.rollNo || canceledEntry.rollNo || rollNo,
      canceledAt: canceledEntry.canceledAt || null,
      canceledBy: canceledEntry.canceledBy || '',
      cancelReason: canceledEntry.reason || 'Card replaced / canceled',
      reason: `This ID card for ${user.name} has been canceled.`,
    };
  }

  if (user.idCardCanceledAt && signMemberCard(user) === signature) {
    return {
      ok: false,
      status: 'canceled_id',
      userId: user.id,
      memberName: user.name,
      rollNo: user.rollNo || rollNo,
      canceledAt: user.idCardCanceledAt,
      canceledBy: user.idCardCanceledBy || '',
      cancelReason: user.idCardCancelReason || 'Card canceled by administrator',
      reason: `ID card for ${user.name} has been canceled.`,
    };
  }

  if ((user.rollNo || '') !== rollNo) {
    return {
      ok: false,
      reason: 'This ID card does not match the member’s current record. Reissue the card from ID Cards.',
    };
  }
  if (signMemberCard(user) !== signature) {
    return {
      ok: false,
      reason: 'ID card signature verification failed. This card is altered, forged or has been revoked.',
    };
  }
  return {
    ok: true,
    user,
    userId: user.id,
    backupKey: memberBackupKey(user),
    sealId: memberSealId(user),
    rollNo,
  };
}

/**
 * Manual member lookup used when the ID card QR is damaged or the camera is
 * unavailable. Accepts the printed backup key (MB-XXXX-XXXX), the member ID
 * / roll number, email address or exact full name.
 */
export function manualMemberLookup(input, state) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  const q = raw.toLowerCase();
  const norm = normalizeCode(raw);
  const members = (state?.users || []).filter((u) => u.role === 'participant');

  const direct = members.find(
    (u) =>
      (u.rollNo || '').trim().toLowerCase() === q ||
      (u.email || '').trim().toLowerCase() === q ||
      (u.name || '').trim().toLowerCase() === q,
  );
  if (direct) {
    const by = (direct.rollNo || '').trim().toLowerCase() === q
      ? 'member ID'
      : (direct.email || '').trim().toLowerCase() === q
        ? 'email'
        : 'name';
    return { user: direct, by };
  }

  const byKey = members.find((u) => keyMatches(memberBackupKey(u), norm));
  if (byKey) return { user: byKey, by: 'backup key' };
  return null;
}

/* ------------------------------------------------------------ sticker markup */

function escapeHtml(s = '') {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const STICKER_CSS = `
.rv-label {
  box-sizing: border-box;
  position: relative;
  display: inline-flex;
  flex: 0 0 auto;
  align-items: stretch;
  gap: 2.2mm;
  height: 30mm;
  width: max-content;
  min-width: 62mm;
  max-width: 95mm;
  padding: 1.55mm 1.35mm 1.55mm 1.7mm;
  border: 0.3mm solid #0B1B3A;
  border-radius: 2.4mm;
  background-color: #FFFFFF;
  background-image:
    repeating-linear-gradient(45deg, rgba(37, 99, 235, 0.055) 0, rgba(37, 99, 235, 0.055) 0.18mm, transparent 0.18mm, transparent 1.5mm),
    repeating-linear-gradient(-45deg, rgba(13, 148, 136, 0.045) 0, rgba(13, 148, 136, 0.045) 0.18mm, transparent 0.18mm, transparent 1.5mm);
  color: #0B1B3A;
  font-family: 'Inter Variable', 'Inter', Arial, Helvetica, sans-serif;
  overflow: hidden;
  break-inside: avoid;
  page-break-inside: avoid;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
.rv-label,
.rv-label * { box-sizing: border-box; }
.rv-label * { margin: 0; padding: 0; }
.rv-label-qr {
  flex: 0 0 25mm;
  width: 25mm;
  height: 25mm;
  margin: 0.55mm 0 0;
  padding: 0.55mm;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #FFFFFF;
  border: 0.25mm solid #CBD5E1;
  border-radius: 1.4mm;
}
.rv-label-qr img { display: block; width: 100%; height: 100%; image-rendering: pixelated; }
.rv-label-info {
  flex: 0 1 auto;
  width: max-content;
  min-width: 30mm;
  max-width: 58mm;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  padding: 0.35mm 0 0.25mm;
  overflow: hidden;
}
.rv-label-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1.5mm;
  font-size: 4.3pt;
  font-weight: 800;
  line-height: 1;
  letter-spacing: 0.13em;
  text-transform: uppercase;
  white-space: nowrap;
}
.rv-label-brand { color: #1D4ED8; }
.rv-label-secure { color: #0F766E; }
.rv-label-name {
  margin-top: 0.75mm;
  font-family: 'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', 'Inter', Arial, sans-serif;
  font-size: 8.6pt;
  font-weight: 800;
  line-height: 1.12;
  letter-spacing: -0.01em;
  color: #0B1B3A;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.rv-label-code {
  margin-top: 0.65mm;
  font-size: 6.3pt;
  font-weight: 700;
  line-height: 1.15;
  color: #334155;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rv-label-unit {
  display: inline-block;
  margin-right: 0.7mm;
  padding: 0.25mm 0.9mm;
  border-radius: 0.8mm;
  background: #DBEAFE;
  color: #1D4ED8;
  font-size: 5.8pt;
  font-weight: 800;
  letter-spacing: 0.02em;
  vertical-align: 0.1mm;
}
.rv-label-loc { font-weight: 500; color: #64748B; }
.rv-label-backup {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 0.8mm;
  max-width: 100%;
  padding: 0.45mm 1mm;
  border: 0.2mm solid #99F6E4;
  border-radius: 1mm;
  background: #ECFDF5;
  color: #0F766E;
  font-size: 5.4pt;
  font-weight: 600;
  line-height: 1.05;
  white-space: nowrap;
}
.rv-label-backup b {
  font-family: 'Courier New', Courier, monospace;
  font-size: 6.3pt;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: #0B1B3A;
}
.rv-label-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1mm;
  margin-top: 0.55mm;
  color: #64748B;
  font-size: 4.2pt;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  white-space: nowrap;
}
.rv-label-bottom b {
  font-family: 'Courier New', Courier, monospace;
  font-size: 4.8pt;
  letter-spacing: 0.02em;
  color: #0B1B3A;
}
.rv-label-edge {
  flex: 0 0 2.6mm;
  width: 2.6mm;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-left: 0.25mm dashed #94A3B8;
  padding-left: 0.5mm;
}
.rv-label-edge span {
  writing-mode: vertical-rl;
  transform: rotate(180deg);
  font-size: 3.05pt;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.15em;
  text-transform: uppercase;
  white-space: nowrap;
  color: rgba(11, 27, 58, 0.55);
}
.rv-sheet {
  box-sizing: border-box;
  width: 210mm;
  min-height: 297mm;
  padding: 8mm;
  display: flex;
  flex-wrap: wrap;
  align-content: flex-start;
  gap: 3mm;
  background: #FFFFFF;
  color: #0B1B3A;
  overflow: hidden;
  break-after: page;
  page-break-after: always;
}
.rv-sheet:last-child { break-after: auto; page-break-after: auto; }
.rv-sheet--preview {
  border: 1px solid #E2E8F0;
  box-shadow: 0 18px 40px -26px rgba(11, 27, 58, 0.32);
}
@media print {
  @page { size: A4 portrait; margin: 0; }
  html, body {
    margin: 0 !important;
    padding: 0 !important;
    background: #FFFFFF !important;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .rv-sheet {
    margin: 0 !important;
    border: 0 !important;
    border-radius: 0 !important;
    box-shadow: none !important;
  }
}
`;

export function labelSheetCss() {
  return STICKER_CSS;
}

/**
 * Normalise a label spec: either a plain item (shared v2 sticker) or
 * `{ item, unit }` (unit-wise v3 sticker for one bulk unit).
 */
export function normalizeLabelSpec(spec) {
  if (spec && spec.item) return { item: spec.item, unit: spec.unit || null };
  return { item: spec, unit: null };
}

/** Stable React/DOM key for a label entry or spec. */
export function labelKey(spec) {
  const { item, unit } = normalizeLabelSpec(spec);
  return `${item?.id || 'unknown'}:${unit ? `u${unit}` : 'base'}`;
}

/**
 * Markup for one 30 mm-high sticker. Width (length) grows with the item name
 * and location between 62 mm and 95 mm, so two stickers always fit an A4 row.
 * Unit-wise stickers print their unit number and carry their own seal and
 * backup key, so each label on a bulk batch is unique.
 */
export function labelHtml(entry) {
  const { item, dataUrl, unit = null } = entry || {};
  if (!item || !dataUrl) return '';
  const meta = entry.meta || labelMeta(item, unit);
  const unitBadge = meta.unit ? `<span class="rv-label-unit">Unit ${String(meta.unit).padStart(3, '0')}</span>` : '';
  const altSuffix = meta.unit ? ` unit ${String(meta.unit).padStart(3, '0')}` : '';
  return `<div class="rv-label" data-code="${escapeHtml(item.itemCode)}"${meta.unit ? ` data-unit="${meta.unitCode}"` : ''}>
    <div class="rv-label-qr"><img src="${dataUrl}" alt="QR label for ${escapeHtml(item.itemCode)}${altSuffix}" /></div>
    <div class="rv-label-info">
      <div class="rv-label-main">
        <div class="rv-label-top"><span class="rv-label-brand">RoboVault</span><span class="rv-label-secure">&#9670; Secure seal</span></div>
        <div class="rv-label-name">${escapeHtml(item.name)}</div>
        <div class="rv-label-code">${unitBadge}${escapeHtml(item.itemCode)} <span class="rv-label-loc">&#183; ${escapeHtml(item.location || 'Unassigned')}</span></div>
      </div>
      <div class="rv-label-foot">
        <div class="rv-label-backup">Backup key <b>${meta.recoveryKey}</b></div>
        <div class="rv-label-bottom"><span>Seal <b>${meta.sealId}</b></span><span>Backup if QR damaged</span></div>
      </div>
    </div>
    <div class="rv-label-edge" aria-hidden="true"><span>RoboVault &#183; Secure Seal &#183; Signed QR &#183; Reissue if Tampered &#183;</span></div>
  </div>`;
}

export async function buildLabelEntries(specs = []) {
  return Promise.all(
    specs.map(async (spec) => {
      const { item, unit } = normalizeLabelSpec(spec);
      const meta = labelMeta(item, unit);
      return {
        key: labelKey({ item, unit }),
        item,
        unit,
        meta,
        dataUrl: await qrDataUrl(meta.payload, 480),
      };
    }),
  );
}

export function chunkLabels(entries = [], perSheet = LABELS_PER_SHEET) {
  const pages = [];
  for (let i = 0; i < entries.length; i += perSheet) {
    pages.push(entries.slice(i, i + perSheet));
  }
  return pages;
}

/**
 * Full printable A4 document containing every sticker, paged 16 per sheet.
 * Exported separately from printing so it can be inspected or tested.
 */
export async function buildLabelSheetHtml(specs = [], settings = {}) {
  const entries = await buildLabelEntries(specs);
  const pages = chunkLabels(entries, LABELS_PER_SHEET);
  const body = pages
    .map(
      (page) =>
        `<section class="rv-sheet">${page.map((entry) => labelHtml(entry, settings)).join('')}</section>`,
    )
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8" /><title>RoboVault — QR label sheet</title><style>${STICKER_CSS}</style></head><body>${body}</body></html>`;
}

/**
 * Print stickers through a hidden iframe (avoids popup blockers and works on
 * mobile). `specs` accepts plain items (one shared sticker each) or
 * `{ item, unit }` objects (unique unit-wise stickers), 16 labels per page.
 */
export async function printQrLabels(specs, settings = {}) {
  if (!specs || specs.length === 0) return 0;
  const entries = await buildLabelEntries(specs);
  if (entries.length === 0) return 0;
  const pages = chunkLabels(entries, LABELS_PER_SHEET);
  const body = pages
    .map(
      (page) =>
        `<section class="rv-sheet">${page.map((entry) => labelHtml(entry, settings)).join('')}</section>`,
    )
    .join('');
  const html = `<!doctype html><html><head><meta charset="utf-8" /><title>RoboVault — QR label sheet</title><style>${STICKER_CSS}</style></head><body>${body}</body></html>`;

  const existing = document.getElementById('rv-print-frame');
  if (existing) existing.remove();
  const frame = document.createElement('iframe');
  frame.id = 'rv-print-frame';
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
  document.body.appendChild(frame);
  const doc = frame.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();

  // Wait for the embedded QR images to decode before handing off to print.
  await new Promise((resolve) => {
    const imgs = Array.from(doc.images || []);
    if (imgs.length === 0) {
      resolve();
      return;
    }
    let pending = imgs.length;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const timer = setTimeout(finish, 1500);
    const done = () => {
      pending -= 1;
      if (pending <= 0) {
        clearTimeout(timer);
        finish();
      }
    };
    imgs.forEach((img) => {
      if (img.complete) {
        done();
        return;
      }
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
    });
  });
  await new Promise((resolve) => setTimeout(resolve, 120));

  try {
    frame.contentWindow.focus();
    frame.contentWindow.print();
  } catch {
    /* print dialog cancelled or blocked */
  }
  setTimeout(() => frame.remove(), 60000);
  return entries.length;
}
