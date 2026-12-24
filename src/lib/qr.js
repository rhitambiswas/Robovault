import QRCode from 'qrcode';

// Demo signing secret. When Cloud Functions are connected, token signing and
// verification move server-side and this file only renders/verifies through it.
const DEMO_SECRET = 'robovault::demo::qr::v2';

// A4 sticker sheet: two 30 mm-high stickers per row, eight rows per page.
export const LABELS_PER_SHEET = 16;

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

/**
 * Signature bound to the item id, item code and per-item secret salt.
 * Reissuing an item rotates qrSalt, which immediately invalidates old labels.
 */
export function signItem(item) {
  const canonical = `v2|${item.id}|${item.itemCode || ''}|${item.qrSalt || ''}`;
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
export function sealId(item) {
  return grouped(humanCode(`seal|${signItem(item)}`));
}

/** Recovery key printed on the label so a damaged QR can still be identified. */
export function recoveryKey(item) {
  return `BK-${grouped(humanCode(`recovery|${item.id}|${item.qrSalt || ''}`))}`;
}

export function qrPayload(item) {
  return `RVQR|2|${item.id}|${item.itemCode || ''}|${signItem(item)}`;
}

export function labelMeta(item) {
  return {
    payload: qrPayload(item),
    sealId: sealId(item),
    recoveryKey: recoveryKey(item),
  };
}

/**
 * Verify a scanned QR string. Returns { ok, itemId, item, sealId, reason }.
 * The signature is recomputed from the stored item, so edited, forged or
 * revoked (reissued) labels are rejected.
 */
export function verifyQrPayload(text, findItemById) {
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
  if (parts[1] !== '2') return { ok: false, reason: 'Unsupported QR label version.' };
  if (parts.length !== 5) return { ok: false, reason: 'This QR label is incomplete or has been altered.' };
  const [, , itemId, itemCode, signature] = parts;
  const item = findItemById(itemId);
  if (!item) return { ok: false, reason: 'The item in this QR code no longer exists.' };
  if ((item.itemCode || '') !== itemCode) {
    return {
      ok: false,
      reason: 'This label does not match the item’s current record. Reissue the QR label from Inventory.',
    };
  }
  const expected = signItem(item);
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
    sealId: sealId(item),
    recoveryKey: recoveryKey(item),
  };
}

export async function qrDataUrl(payload, size = 260) {
  return QRCode.toDataURL(payload, {
    // High error correction keeps the label readable through scratches and scuffs.
    errorCorrectionLevel: 'Q',
    margin: 1,
    width: size,
    color: { dark: '#0B1B3A', light: '#FFFFFF' },
  });
}

/**
 * Manual lookup used when the camera is unavailable or the QR is damaged.
 * Accepts item ID, printed item code, exact item name, or the backup key
 * printed on the sticker (with or without its "BK-" prefix).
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
    return { item: direct, by };
  }

  const viaKey = inventory.find((i) => {
    const key = normalizeCode(recoveryKey(i));
    return key === norm || (norm.length === 8 && key.slice(2) === norm);
  });
  return viaKey ? { item: viaKey, by: 'backup key' } : null;
}

export function resolveManualCode(input, state) {
  return manualLookup(input, state)?.item || null;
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
 * Markup for one 30 mm-high sticker. Width (length) grows with the item name
 * and location between 84 mm and 95 mm, so two stickers always fit an A4 row.
 */
export function labelHtml(entry) {
  const { item, dataUrl } = entry || {};
  if (!item || !dataUrl) return '';
  const meta = labelMeta(item);
  return `<div class="rv-label" data-code="${escapeHtml(item.itemCode)}">
    <div class="rv-label-qr"><img src="${dataUrl}" alt="QR label for ${escapeHtml(item.itemCode)}" /></div>
    <div class="rv-label-info">
      <div class="rv-label-main">
        <div class="rv-label-top"><span class="rv-label-brand">RoboVault</span><span class="rv-label-secure">&#9670; Secure seal</span></div>
        <div class="rv-label-name">${escapeHtml(item.name)}</div>
        <div class="rv-label-code">${escapeHtml(item.itemCode)} <span class="rv-label-loc">&#183; ${escapeHtml(item.location || 'Unassigned')}</span></div>
      </div>
      <div class="rv-label-foot">
        <div class="rv-label-backup">Backup key <b>${meta.recoveryKey}</b></div>
        <div class="rv-label-bottom"><span>Seal <b>${meta.sealId}</b></span><span>Backup if QR damaged</span></div>
      </div>
    </div>
    <div class="rv-label-edge" aria-hidden="true"><span>RoboVault &#183; Secure Seal &#183; Signed QR &#183; Reissue if Tampered &#183;</span></div>
  </div>`;
}

export async function buildLabelEntries(items = []) {
  return Promise.all(
    items.map(async (item) => ({
      item,
      dataUrl: await qrDataUrl(qrPayload(item), 480),
    })),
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
export async function buildLabelSheetHtml(items = [], settings = {}) {
  const entries = await buildLabelEntries(items);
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
 * mobile). Every item lands in the same A4 sheet layout, 16 labels per page.
 */
export async function printQrLabels(items, settings = {}) {
  if (!items || items.length === 0) return 0;
  const html = await buildLabelSheetHtml(items, settings);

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
  return items.length;
}
