import QRCode from 'qrcode';

/**
 * Secure Bag QR helpers.
 *
 * The QR payload only contains public identifiers and a signature derived from
 * the bag's private salt. The signing secret and salt never appear in the QR.
 *
 *   Payload: RVBAG|1|<bagId>|<signature>
 *   Signature: two FNV-1a hashes over "secret|bag|bagId|salt"
 */

const BAG_SECRET = 'robovault::bag::qr::v1';
const BAG_QR_VERSION = '1';
const HUMAN_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function fnv1a(str, seed = 0x811c9dc5) {
  let hash = seed >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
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

/** Signature bound to the bag id and its per-bag secret salt. */
export function signBag(bag) {
  const canonical = `bag|${bag?.id || ''}|${bag?.qrSalt || ''}`;
  const a = fnv1a(`${BAG_SECRET}|${canonical}`);
  const b = fnv1a(`${canonical}|${BAG_SECRET}`, 0x9e3779b9);
  return `${a}${b}`;
}

/** Short public verification identifier printed on the bag label. */
export function bagSealId(bag) {
  return `BS-${grouped(humanCode(`bag-seal|${signBag(bag)}`))}`;
}

/** Recovery code printed on the label for manual lookup if the QR is damaged. */
export function bagRecoveryKey(bag) {
  return `BAG-${grouped(humanCode(`bag-recovery|${bag?.id || ''}|${bag?.qrSalt || ''}`))}`;
}

/** QR payload for a registered bag. */
export function bagQrPayload(bag) {
  return `RVBAG|${BAG_QR_VERSION}|${bag?.id || ''}|${signBag(bag)}`;
}

// Cache rendered bag QR images so labels, reports and lists open instantly.
const bagQrImageCache = new Map();

/** Generate a high-error-correction PNG data URL with a wide quiet zone. */
export async function bagQrDataUrl(bag, size = 1024) {
  const payload = bagQrPayload(bag);
  const key = `${size}|${payload}`;
  const cached = bagQrImageCache.get(key);
  if (cached) return cached;
  const promise = QRCode.toDataURL(payload, {
    errorCorrectionLevel: 'H',
    margin: 4,
    width: size,
    color: { dark: '#000000', light: '#FFFFFF' },
  });
  bagQrImageCache.set(key, promise);
  if (bagQrImageCache.size > 300) {
    bagQrImageCache.delete(bagQrImageCache.keys().next().value);
  }
  promise.catch(() => bagQrImageCache.delete(key));
  return promise;
}

/**
 * Verify a scanned bag QR string.
 * Returns { ok, bagId, bag, sealId, reason, status }.
 */
export function verifyBagQr(text, findBagById) {
  const raw = String(text || '').trim();
  if (!raw) return { ok: false, reason: 'Empty QR code.' };

  const parts = raw.split('|');
  if (parts[0] !== 'RVBAG') return { ok: false, reason: 'This is not a RoboVault bag QR code.' };
  if (parts[1] !== BAG_QR_VERSION) return { ok: false, reason: 'Unsupported bag QR version.' };
  if (parts.length !== 4) return { ok: false, reason: 'This bag QR code is incomplete or has been altered.' };

  const [, , bagId, signature] = parts;
  const bag = typeof findBagById === 'function' ? findBagById(bagId) : null;
  if (!bag) {
    return { ok: false, status: 'unknown_bag', reason: 'The bag in this QR code is not registered.' };
  }
  if (bag.signature !== signature || signBag(bag) !== signature) {
    return {
      ok: false,
      status: 'invalid_signature',
      reason: 'Bag QR verification failed. This label is altered, forged or has been revoked.',
    };
  }
  if (bag.status === 'archived') {
    return {
      ok: false,
      status: 'revoked',
      bagId: bag.id,
      reason: 'This bag is archived and its QR label is revoked.',
    };
  }
  return {
    ok: true,
    bagId: bag.id,
    bag,
    sealId: bagSealId(bag),
  };
}

/** Manual lookup: accept the bag ID or the exact bag name. */
export function manualBagLookup(input, bags = []) {
  const q = String(input || '').trim().toLowerCase();
  if (!q) return null;
  return (
    (bags || []).find((b) => String(b.id || '').toLowerCase() === q) ||
    (bags || []).find((b) => String(b.bagName || '').trim().toLowerCase() === q) ||
    null
  );
}

/* ------------------------------------------------------- printable label */

function escapeHtml(s = '') {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const BAG_LABEL_CSS = `
@page { size: A4 portrait; margin: 10mm; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #FFFFFF; }
.rv-bag-label {
  width: 150mm;
  margin: 0 auto;
  padding: 7mm;
  border: 0.4mm solid #0B1B3A;
  border-radius: 4mm;
  background: #FFFFFF;
  color: #0B1B3A;
  font-family: 'Inter', Arial, Helvetica, sans-serif;
  page-break-inside: avoid;
  break-inside: avoid;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
.rv-bag-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 3.5mm;
  border-bottom: 0.35mm solid #CBD5E1;
}
.rv-bag-brand { font-size: 14pt; font-weight: 800; color: #1D4ED8; letter-spacing: -0.01em; }
.rv-bag-brand span { color: #0F766E; font-size: 8pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.12em; margin-left: 3mm; }
.rv-bag-tag { font-size: 7.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.12em; color: #64748B; }
.rv-bag-body { display: flex; align-items: flex-start; gap: 7mm; padding-top: 5mm; }
.rv-bag-qr {
  flex: 0 0 80mm;
  width: 80mm;
  height: 80mm;
  padding: 0;
  background: #FFFFFF;
  border: 0.3mm solid #E2E8F0;
}
.rv-bag-qr img {
  display: block;
  width: 80mm !important;
  height: 80mm !important;
  max-width: none !important;
  image-rendering: pixelated;
}
.rv-bag-info { flex: 1 1 auto; min-width: 0; }
.rv-bag-label-small { font-size: 7.5pt; font-weight: 700; text-transform: uppercase; letter-spacing: 0.14em; color: #64748B; }
.rv-bag-name { margin-top: 1.5mm; font-size: 20pt; font-weight: 800; line-height: 1.1; color: #0B1B3A; word-break: break-word; }
.rv-bag-id { margin-top: 3mm; font-family: 'Courier New', Courier, monospace; font-size: 11pt; font-weight: 700; color: #0B1B3A; word-break: break-all; }
.rv-bag-meta { margin-top: 4mm; display: flex; flex-direction: column; gap: 2mm; }
.rv-bag-chip {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 2mm;
  padding: 1.6mm 2.5mm;
  border-radius: 2mm;
  background: #ECFDF5;
  border: 0.25mm solid #99F6E4;
  color: #0F766E;
  font-size: 8pt;
  font-weight: 600;
}
.rv-bag-chip b { font-family: 'Courier New', Courier, monospace; font-size: 9pt; color: #0B1B3A; }
.rv-bag-foot {
  margin-top: 5mm;
  padding-top: 3mm;
  border-top: 0.35mm dashed #94A3B8;
  display: flex;
  justify-content: space-between;
  gap: 3mm;
  font-size: 7.5pt;
  font-weight: 600;
  color: #64748B;
}
@media print {
  html, body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .rv-bag-label { box-shadow: none; }
}
`;

/** Build the printable HTML for one bag QR label (QR is exactly 80 mm high). */
export async function buildBagLabelHtml(bag) {
  const dataUrl = await bagQrDataUrl(bag, 1200);
  const label = `
    <div class="rv-bag-label">
      <div class="rv-bag-head">
        <div class="rv-bag-brand">RoboVault<span>Secure Bag</span></div>
        <div class="rv-bag-tag">Bag QR Label</div>
      </div>
      <div class="rv-bag-body">
        <div class="rv-bag-qr"><img src="${dataUrl}" alt="Bag QR code for ${escapeHtml(bag.bagName)}" /></div>
        <div class="rv-bag-info">
          <div class="rv-bag-label-small">Bag Name</div>
          <div class="rv-bag-name">${escapeHtml(bag.bagName || 'Bag')}</div>
          <div class="rv-bag-label-small" style="margin-top:4mm">Bag ID</div>
          <div class="rv-bag-id">${escapeHtml(bag.id)}</div>
          <div class="rv-bag-meta">
            <div class="rv-bag-chip"><span>Security ID</span><b>${bagSealId(bag)}</b></div>
            <div class="rv-bag-chip"><span>Backup key</span><b>${bagRecoveryKey(bag)}</b></div>
          </div>
        </div>
      </div>
      <div class="rv-bag-foot">
        <span>RoboVault Secure Bag Label</span>
        <span>Scan with the RoboVault Bag Scanner</span>
      </div>
    </div>`;
  return `<!doctype html><html><head><meta charset="utf-8" /><title>RoboVault bag label - ${escapeHtml(bag.bagName || bag.id)}</title><style>${BAG_LABEL_CSS}</style></head><body>${label}</body></html>`;
}

/** Print one bag label at physical size (QR = 80 mm) through a hidden iframe. */
export async function printBagQrLabel(bag) {
  const html = await buildBagLabelHtml(bag);
  const existing = document.getElementById('rv-bag-print-frame');
  if (existing) existing.remove();
  const frame = document.createElement('iframe');
  frame.id = 'rv-bag-print-frame';
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
  document.body.appendChild(frame);
  const doc = frame.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();

  await new Promise((resolve) => {
    const img = doc.querySelector('img');
    if (!img || img.complete) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, 1500);
    img.addEventListener(
      'load',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
    img.addEventListener(
      'error',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
  await new Promise((resolve) => setTimeout(resolve, 120));
  try {
    frame.contentWindow.focus();
    frame.contentWindow.print();
  } catch {
    /* print dialog blocked */
  }
  setTimeout(() => frame.remove(), 60000);
}
