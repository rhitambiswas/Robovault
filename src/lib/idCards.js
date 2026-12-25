import QRCode from 'qrcode';
import { initials } from './utils';
import {
  memberBackupKey,
  memberCardQrKey,
  memberQrPayload,
  memberSealId,
} from './qr';

// CR80 / ISO/IEC 7810 ID-1 card, the same shape as a bank or access card.
export const ID_CARD_WIDTH_MM = 85.6;
export const ID_CARD_HEIGHT_MM = 54;
export const ID_CARDS_PER_SHEET = 10; // 2 columns × 5 rows on A4 portrait
export const MAX_ID_CARD_TERMS = 6;
export const MAX_ID_CARD_TERM_LENGTH = 200;

export const DEFAULT_TEAM_NAME = 'RoboVault Robotics Lab';

export const DEFAULT_ID_CARD_TERMS = [
  'This ID card is the property of {team} and must be carried to every team activity, lab session and competition.',
  'The card is non-transferable. Do not lend it or share its QR code or backup key with anyone.',
  'Report a lost, stolen or damaged card to the team administrator immediately so the old QR code can be cancelled and reissued.',
  'All equipment issued against this card remains the property of {team} and must be returned on or before the due date in working condition.',
  'Any misuse, tampering or unauthorised access may lead to disciplinary action and cancellation of lab and event access.',
];

const DEFAULT_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><path d="M5 9.5 7.2 5h9.6L19 9.5V18a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 18V9.5Z" fill="#2563EB"/><rect x="8" y="11" width="8" height="5.2" rx="2.2" fill="#FFFFFF"/><circle cx="10" cy="13.6" r="1.05" fill="#0B1B3A"/><circle cx="14" cy="13.6" r="1.05" fill="#0B1B3A"/><path d="M12 5V2.8" stroke="#0D9488" strokeWidth="1.8" strokeLinecap="round"/><circle cx="12" cy="2.4" r="1.25" fill="#2DD4BF"/></svg>`;

export function defaultTeamLogoDataUrl() {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(DEFAULT_LOGO_SVG)}`;
}

function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cleanLines(raw) {
  return String(raw || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/** Raw terms shown in the editor: one condition per line, `{team}` kept. */
export function draftIdCardTerms(settings) {
  const raw = String(settings?.idCardTerms || '').trim();
  if (!raw) return DEFAULT_ID_CARD_TERMS.join('\n');
  return cleanLines(raw).slice(0, MAX_ID_CARD_TERMS).join('\n');
}

/** Normalised draft used to compare saved vs unsaved settings. */
export function normalizeTermsDraft(raw) {
  return cleanLines(raw).slice(0, MAX_ID_CARD_TERMS).join('\n');
}

/** Terms ready to print: numbers stripped, `{team}` replaced, capped. */
export function resolveIdCardTerms(settings) {
  const raw = String(settings?.idCardTerms || '').trim();
  const lines = raw ? cleanLines(raw) : DEFAULT_ID_CARD_TERMS;
  const team = String(settings?.teamName || '').trim() || DEFAULT_TEAM_NAME;
  return lines
    .slice(0, MAX_ID_CARD_TERMS)
    .map((line) => line.replace(/^\s*\d+\s*[.)]\s*/, '').replace(/\{team\}/gi, team));
}

function teamLogoSrc(settings) {
  const custom = String(settings?.teamLogo || '').trim();
  return /^data:image\//i.test(custom) ? custom : defaultTeamLogoDataUrl();
}

function memberPhotoSrc(member) {
  // A photo uploaded for the card wins. Otherwise the card shows the
  // member's profile avatar (Supabase link), cropped into the square box.
  const photo = String(member?.photo || '').trim();
  if (/^data:image\/(?:png|jpeg|webp);base64,/i.test(photo)) return photo;
  const avatar = String(member?.photoUrl || '').trim();
  return /^https:\/\//i.test(avatar) ? avatar : '';
}

function cardFields(member, settings) {
  return {
    teamName: String(settings?.teamName || '').trim() || DEFAULT_TEAM_NAME,
    season: String(settings?.season || '').trim() || '2026–27',
    name: String(member?.name || 'Team Member').trim() || 'Team Member',
    role: String(member?.title || '').trim() || 'Team Member',
    subTeam: String(member?.team || '').trim() || 'General',
    event: String(member?.event || '').trim() || 'Team member',
    rollNo: String(member?.rollNo || '').trim() || '—',
    initials: initials(member?.name || '') || 'RV',
  };
}

function logoHtml(src, small = false) {
  return `<div class="rv-id-logo${small ? ' rv-id-logo--sm' : ''}"><img src="${escapeHtml(src)}" alt="" /></div>`;
}

function cardFrontHtml(entry, settings) {
  const { member, dataUrl } = entry || {};
  const f = cardFields(member, settings);
  const logo = teamLogoSrc(settings);
  const backupKey = entry?.backupKey || memberBackupKey(member);
  const sealId = entry?.sealId || memberSealId(member);
  const photo = memberPhotoSrc(member);
  const photoHtml = photo
    ? `<img class="rv-id-photo-img" src="${escapeHtml(photo)}" alt="" />`
    : `<div class="rv-id-monogram"><b>${escapeHtml(f.initials)}</b><span>${escapeHtml(f.subTeam)}</span></div>`;

  return `<div class="rv-id-card rv-id-card--front">
  <div class="rv-id-front-head">
    <div class="rv-id-brand">
      ${logoHtml(logo)}
      <div class="rv-id-brandtext">
        <div class="rv-id-team">${escapeHtml(f.teamName)}</div>
        <div class="rv-id-kicker">Member Identity Card</div>
      </div>
    </div>
    <div class="rv-id-season"><b>${escapeHtml(f.season)}</b><span>Season</span></div>
  </div>
  <div class="rv-id-front-body">
    <div class="rv-id-photo${photo ? ' rv-id-photo--has-img' : ''}">${photoHtml}</div>
    <div class="rv-id-info">
      <div class="rv-id-name">${escapeHtml(f.name)}</div>
      <div class="rv-id-role">${escapeHtml(f.role)}</div>
      <div class="rv-id-meta">
        <div class="rv-id-meta-row"><dt>ID No.</dt><dd class="rv-id-mono">${escapeHtml(f.rollNo)}</dd></div>
        <div class="rv-id-meta-row"><dt>Sub-team</dt><dd>${escapeHtml(f.subTeam)}</dd></div>
        <div class="rv-id-meta-row"><dt>Event</dt><dd>${escapeHtml(f.event)}</dd></div>
      </div>
    </div>
    <div class="rv-id-qrbox">
      <div class="rv-id-qr"><img src="${escapeHtml(dataUrl || '')}" alt="Secure QR code for ${escapeHtml(f.name)}" /></div>
      <div class="rv-id-qr-cap">Scan to verify</div>
      <div class="rv-id-backup"><span>Backup key</span><b>${escapeHtml(backupKey)}</b></div>
    </div>
  </div>
  <div class="rv-id-front-foot">
    <b>Secure QR</b>
    <span>Seal ${escapeHtml(sealId)}</span>
    <span class="rv-id-foot-find">If found, return to ${escapeHtml(f.teamName)}</span>
  </div>
</div>`;
}

function cardBackHtml(entry, settings) {
  const { member } = entry || {};
  const f = cardFields(member, settings);
  const logo = teamLogoSrc(settings);
  const terms = resolveIdCardTerms(settings);
  const totalChars = terms.reduce((sum, term) => sum + term.length, 0);
  const dense = terms.length > 5 || totalChars > 780;
  const termsHtml = terms
    .map((term) => `<li>${escapeHtml(term)}</li>`)
    .join('');

  return `<div class="rv-id-card rv-id-card--back${dense ? ' rv-id-card--dense' : ''}">
  <div class="rv-id-back-head">
    <div class="rv-id-back-brand">
      ${logoHtml(logo, true)}
      <div class="rv-id-back-brandtext">
        <div class="rv-id-back-team">${escapeHtml(f.teamName)}</div>
        <div class="rv-id-back-sub">Member ID · ${escapeHtml(f.rollNo)}</div>
      </div>
    </div>
    <div class="rv-id-back-title">Terms &amp; Conditions</div>
  </div>
  <div class="rv-id-back-body">
    <div class="rv-id-terms-head"><span>Cardholder agreement</span><i></i></div>
    <ol class="rv-id-terms">${termsHtml}</ol>
  </div>
  <div class="rv-id-back-foot">
    <div class="rv-id-back-footcol"><span>Issued to</span><b>${escapeHtml(f.name)}</b></div>
    <div class="rv-id-back-footcol rv-id-back-footcol--right"><span>If found, return to</span><b>${escapeHtml(f.teamName)}</b></div>
  </div>
</div>`;
}

/** Markup for one ID card, shared by the live A4 preview and the print sheet. */
export function cardHtml(entry, side = 'front', settings = {}) {
  if (!entry) return '';
  return side === 'back' ? cardBackHtml(entry, settings) : cardFrontHtml(entry, settings);
}

export function chunkIdCardEntries(entries = [], perSheet = ID_CARDS_PER_SHEET) {
  const pages = [];
  for (let i = 0; i < entries.length; i += perSheet) pages.push(entries.slice(i, i + perSheet));
  return pages;
}

/**
 * Place one page of cards into its ten A4 slots. Back sheets swap each pair
 * of columns so that, when the sheet is flipped along its long edge, every
 * back lines up with its front.
 */
export function arrangeSheetCells(page = [], side = 'front') {
  const cells = Array.from({ length: ID_CARDS_PER_SHEET }, (_, index) => page[index] || null);
  if (side === 'back') {
    for (let i = 0; i < cells.length; i += 2) {
      const left = cells[i];
      cells[i] = cells[i + 1];
      cells[i + 1] = left;
    }
  }
  return cells;
}

export function sheetHtml(page, side, settings) {
  const cells = arrangeSheetCells(page, side);
  const content = cells
    .map((entry) =>
      entry
        ? `<div class="rv-id-cell">${cardHtml(entry, side, settings)}</div>`
        : '<div class="rv-id-cell rv-id-cell--empty"></div>',
    )
    .join('');
  return `<section class="rv-id-sheet">${content}</section>`;
}

/**
 * Build the complete printable HTML for one or more A4 sheets.
 * side: 'both' interleaves front/back per sheet for automatic duplex;
 * 'front' or 'back' prints single-sided sets.
 */
export function buildIdCardDocumentHtml(entries = [], settings = {}, side = 'both', { extraCss = '', baseHref = '' } = {}) {
  const pages = chunkIdCardEntries(entries, ID_CARDS_PER_SHEET);
  const sheets = [];
  pages.forEach((page) => {
    if (side === 'front' || side === 'both') sheets.push(sheetHtml(page, 'front', settings));
    if (side === 'back' || side === 'both') sheets.push(sheetHtml(page, 'back', settings));
  });
  const label =
    side === 'both' ? 'ID cards — front + back' : side === 'back' ? 'ID cards — backs' : 'ID cards — fronts';
  const base = baseHref ? `<base href="${escapeHtml(baseHref)}" />` : '';
  return `<!doctype html><html><head><meta charset="utf-8" />${base}<title>RoboVault — ${escapeHtml(label)}</title><style>${extraCss}${ID_CARD_CSS}</style></head><body class="rv-id-doc">${sheets.join('')}</body></html>`;
}

/** Generate the signed QR image + identifiers for each member. */
export async function buildMemberQrMap(members = []) {
  const pairs = await Promise.all(
    members.map(async (member) => {
      const payload = memberQrPayload(member);
      const dataUrl = await QRCode.toDataURL(payload, {
        errorCorrectionLevel: 'Q',
        margin: 1,
        width: 420,
        color: { dark: '#0B1B3A', light: '#FFFFFF' },
      });
      return [
        memberCardQrKey(member),
        {
          payload,
          dataUrl,
          backupKey: memberBackupKey(member),
          sealId: memberSealId(member),
        },
      ];
    }),
  );
  return Object.fromEntries(pairs);
}

/** Combined entries for callers that do not need incremental caching. */
export async function buildIdCardEntries(members = []) {
  const map = await buildMemberQrMap(members);
  return members
    .map((member) => {
      const qr = map[memberCardQrKey(member)];
      return qr ? { ...qr, key: memberCardQrKey(member), member } : null;
    })
    .filter(Boolean);
}

function collectFontFacesCss() {
  let css = '';
  try {
    for (const sheet of Array.from(document.styleSheets || [])) {
      let rules;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      if (!rules) continue;
      for (const rule of Array.from(rules)) {
        if ((rule.cssText || '').startsWith('@font-face')) css += `${rule.cssText}\n`;
      }
    }
  } catch {
    /* fall back to system fonts */
  }
  return css;
}

/**
 * Print the ID cards through a hidden iframe (works on mobile, avoids popup
 * blockers). `entries` are built with the signed QR data URLs. Returns
 * { cards, sheets, pages }.
 */
export async function printIdCards(entries, settings = {}, side = 'both') {
  if (!Array.isArray(entries) || entries.length === 0) return { cards: 0, sheets: 0, pages: 0 };
  const pages = chunkIdCardEntries(entries, ID_CARDS_PER_SHEET);
  const totalPages = side === 'both' ? pages.length * 2 : pages.length;
  const html = buildIdCardDocumentHtml(entries, settings, side, {
    extraCss: collectFontFacesCss(),
    baseHref: `${window.location.origin}/`,
  });

  const existing = document.getElementById('rv-id-print-frame');
  if (existing) existing.remove();
  const frame = document.createElement('iframe');
  frame.id = 'rv-id-print-frame';
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
  document.body.appendChild(frame);
  const doc = frame.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();

  // Wait for QR, photo and logo images to decode before opening the dialog.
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
  return { cards: entries.length, sheets: pages.length, pages: totalPages };
}

/* --------------------------------------------------------------- card styles */

export function idCardCss() {
  return ID_CARD_CSS;
}

const ID_CARD_CSS = `
.rv-id-sheet {
  box-sizing: border-box;
  width: 210mm;
  height: 297mm;
  padding: 8mm;
  display: grid;
  grid-template-columns: 85.6mm 85.6mm;
  grid-template-rows: 54mm 54mm 54mm 54mm 54mm;
  column-gap: 22.8mm;
  row-gap: 2.75mm;
  align-content: start;
  justify-content: start;
  background: #FFFFFF;
  color: #0B1B3A;
  overflow: hidden;
  break-after: page;
  page-break-after: always;
}
.rv-id-sheet:last-child { break-after: auto; page-break-after: auto; }
.rv-id-sheet--preview {
  border: 1px solid #E2E8F0;
  box-shadow: 0 18px 40px -26px rgba(11, 27, 58, 0.32);
}
.rv-id-sheet, .rv-id-sheet * { box-sizing: border-box; }
.rv-id-cell { width: 85.6mm; height: 54mm; position: relative; }
.rv-id-sheet--preview .rv-id-cell--empty {
  border: 0.25mm dashed #CBD5E1;
  border-radius: 3.2mm;
  background: rgba(248, 250, 252, 0.7);
}
.rv-id-sheet--preview .rv-id-card { box-shadow: 0 0.6mm 1.6mm rgba(11, 27, 58, 0.16); }
.rv-id-single { display: inline-block; }
.rv-id-single .rv-id-card { box-shadow: 0 0.8mm 2.4mm rgba(11, 27, 58, 0.2); }

.rv-id-card {
  box-sizing: border-box;
  position: relative;
  width: 85.6mm;
  height: 54mm;
  border: 0.25mm solid #CBD5E1;
  border-radius: 3.2mm;
  overflow: hidden;
  background: #FFFFFF;
  color: #0B1B3A;
  font-family: 'Inter Variable', 'Inter', 'Segoe UI', Arial, Helvetica, sans-serif;
  font-size: 5pt;
  font-weight: 400;
  line-height: 1.2;
  text-align: left;
  letter-spacing: normal;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
  break-inside: avoid;
  page-break-inside: avoid;
}
.rv-id-card *, .rv-id-card *::before, .rv-id-card *::after {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}
.rv-id-card img { display: block; }

/* -------------------------------------------------------------------- front */
.rv-id-card--front { background: linear-gradient(180deg, #FFFFFF 0%, #F6F9FF 100%); }
.rv-id-front-head {
  position: relative;
  height: 11.4mm;
  padding: 0 2.8mm;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 2mm;
  color: #FFFFFF;
  background-color: #0B1B3A;
  background-image:
    repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.055) 0, rgba(255, 255, 255, 0.055) 0.22mm, transparent 0.22mm, transparent 2.1mm),
    linear-gradient(118deg, #071228 0%, #0B1B3A 46%, #12316A 100%);
}
.rv-id-front-head::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 0.8mm;
  background: linear-gradient(90deg, #2563EB 0%, #2DD4BF 65%, #99F6E4 100%);
}
.rv-id-brand { position: relative; z-index: 1; display: flex; align-items: center; gap: 2mm; flex: 1 1 auto; min-width: 0; }
.rv-id-brandtext { min-width: 0; flex: 1 1 auto; }
.rv-id-logo {
  flex: 0 0 8.2mm;
  width: 8.2mm;
  height: 8.2mm;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0.9mm;
  border-radius: 1.7mm;
  background: #FFFFFF;
  box-shadow: 0 0.3mm 0.9mm rgba(0, 0, 0, 0.25);
  overflow: hidden;
}
.rv-id-logo--sm { flex: 0 0 5.8mm; width: 5.8mm; height: 5.8mm; padding: 0.7mm; border-radius: 1.25mm; }
.rv-id-logo img { width: 100%; height: 100%; object-fit: contain; }
.rv-id-team {
  font-family: 'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', 'Inter', 'Segoe UI', Arial, sans-serif;
  font-size: 7.1pt;
  font-weight: 800;
  line-height: 1.1;
  color: #FFFFFF;
  letter-spacing: 0.005em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rv-id-kicker {
  margin-top: 0.65mm;
  font-size: 3.45pt;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: #99F6E4;
  white-space: nowrap;
}
.rv-id-season { position: relative; z-index: 1; flex: 0 0 auto; text-align: right; }
.rv-id-season b {
  display: block;
  font-family: 'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', 'Inter', Arial, sans-serif;
  font-size: 6pt;
  font-weight: 800;
  line-height: 1;
  letter-spacing: 0.02em;
  color: #FFFFFF;
  white-space: nowrap;
}
.rv-id-season span {
  display: block;
  margin-top: 0.75mm;
  font-size: 3.1pt;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.15em;
  text-transform: uppercase;
  color: #93C5FD;
  white-space: nowrap;
}

.rv-id-front-body {
  position: relative;
  height: 38.9mm;
  padding: 1.8mm 2.8mm 1.5mm;
  display: flex;
  align-items: center;
  gap: 2.3mm;
  background-color: #FFFFFF;
  background-image:
    radial-gradient(circle at 86% 26%, rgba(37, 99, 235, 0.07), transparent 42%),
    linear-gradient(180deg, #FFFFFF 0%, #F7FAFF 100%);
}
.rv-id-photo {
  position: relative;
  flex: 0 0 20mm;
  width: 20mm;
  height: 26.2mm;
  border-radius: 1.8mm;
  border: 0.3mm solid #BFDBFE;
  background-color: #EFF6FF;
  background-image: linear-gradient(150deg, #EFF6FF 0%, #DBEAFE 55%, #CCFBF1 100%);
  overflow: hidden;
}
.rv-id-photo::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 1.5mm;
  box-shadow: inset 0 0 0 0.25mm rgba(255, 255, 255, 0.55);
  pointer-events: none;
}
.rv-id-photo-img { width: 100%; height: 100%; object-fit: cover; }
.rv-id-monogram {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 1.2mm;
  text-align: center;
}
.rv-id-monogram::before {
  content: '';
  position: absolute;
  width: 15.5mm;
  height: 15.5mm;
  border-radius: 50%;
  border: 0.3mm solid rgba(37, 99, 235, 0.22);
  background: rgba(255, 255, 255, 0.42);
}
.rv-id-monogram b {
  position: relative;
  font-family: 'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', 'Inter', 'Segoe UI', Arial, sans-serif;
  font-size: 18pt;
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.03em;
  color: #1D4ED8;
}
.rv-id-monogram span {
  position: relative;
  display: block;
  max-width: 16mm;
  margin-top: 1.1mm;
  font-size: 3.1pt;
  font-weight: 800;
  line-height: 1;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #0F766E;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.rv-id-info {
  flex: 1 1 auto;
  min-width: 0;
  height: 26.2mm;
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  padding-top: 0.25mm;
}
.rv-id-name {
  font-family: 'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', 'Inter', 'Segoe UI', Arial, sans-serif;
  font-size: 9.4pt;
  font-weight: 800;
  line-height: 1.08;
  letter-spacing: -0.015em;
  color: #0B1B3A;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.rv-id-role {
  margin-top: 0.75mm;
  font-size: 5.4pt;
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: 0.01em;
  color: #1D4ED8;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rv-id-meta {
  margin-top: auto;
  padding-top: 1.25mm;
  border-top: 0.2mm solid #E2E8F0;
  display: flex;
  flex-direction: column;
  gap: 0.8mm;
}
.rv-id-meta-row { display: flex; align-items: baseline; gap: 1.1mm; min-width: 0; }
.rv-id-meta-row dt {
  flex: 0 0 10.6mm;
  font-size: 3.15pt;
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: #64748B;
  white-space: nowrap;
}
.rv-id-meta-row dd {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 5.45pt;
  font-weight: 700;
  line-height: 1.2;
  color: #1E293B;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rv-id-meta-row dd.rv-id-mono {
  font-family: 'Courier New', Courier, monospace;
  font-size: 6.1pt;
  font-weight: 700;
  letter-spacing: 0.02em;
  color: #0B1B3A;
}

.rv-id-qrbox {
  flex: 0 0 17.8mm;
  width: 17.8mm;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}
.rv-id-qr {
  width: 17.2mm;
  height: 17.2mm;
  padding: 0.65mm;
  background: #FFFFFF;
  border: 0.25mm solid #BFDBFE;
  border-radius: 1.5mm;
  box-shadow: 0 0.25mm 0.8mm rgba(37, 99, 235, 0.12);
}
.rv-id-qr img { width: 100%; height: 100%; object-fit: contain; image-rendering: pixelated; }
.rv-id-qr-cap {
  margin-top: 0.8mm;
  font-size: 3.05pt;
  font-weight: 800;
  line-height: 1;
  letter-spacing: 0.13em;
  text-transform: uppercase;
  color: #64748B;
  white-space: nowrap;
}
.rv-id-backup {
  margin-top: 1.05mm;
  width: 100%;
  padding: 0.55mm 0.5mm 0.5mm;
  border: 0.2mm solid #99F6E4;
  border-radius: 1mm;
  background: #ECFDF5;
  text-align: center;
}
.rv-id-backup span {
  display: block;
  font-size: 2.85pt;
  font-weight: 800;
  line-height: 1;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #0F766E;
  white-space: nowrap;
}
.rv-id-backup b {
  display: block;
  margin-top: 0.4mm;
  font-family: 'Courier New', Courier, monospace;
  font-size: 5.5pt;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.015em;
  color: #0B1B3A;
  white-space: nowrap;
}
.rv-id-front-foot {
  height: 3.2mm;
  padding: 0 2.8mm;
  display: flex;
  align-items: center;
  gap: 1.2mm;
  background: #0B1B3A;
  color: rgba(255, 255, 255, 0.72);
  font-size: 2.85pt;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  white-space: nowrap;
  overflow: hidden;
}
.rv-id-front-foot b { color: #99F6E4; font-weight: 800; }
.rv-id-foot-find {
  margin-left: auto;
  min-width: 0;
  color: rgba(255, 255, 255, 0.78);
  overflow: hidden;
  text-overflow: ellipsis;
}

/* --------------------------------------------------------------------- back */
.rv-id-card--back { background: linear-gradient(180deg, #FFFFFF 0%, #F8FAFC 100%); }
.rv-id-back-head {
  position: relative;
  height: 8.6mm;
  padding: 0 2.8mm;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 2mm;
  color: #FFFFFF;
  background-color: #0B1B3A;
  background-image:
    repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.05) 0, rgba(255, 255, 255, 0.05) 0.22mm, transparent 0.22mm, transparent 2.1mm),
    linear-gradient(118deg, #071228 0%, #0B1B3A 52%, #12316A 100%);
}
.rv-id-back-head::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 0.55mm;
  background: linear-gradient(90deg, #2563EB 0%, #2DD4BF 70%, #99F6E4 100%);
}
.rv-id-back-brand {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 1.6mm;
  flex: 1 1 auto;
  min-width: 0;
}
.rv-id-back-brandtext { min-width: 0; flex: 1 1 auto; }
.rv-id-back-team {
  font-family: 'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', 'Inter', 'Segoe UI', Arial, sans-serif;
  font-size: 5.9pt;
  font-weight: 800;
  line-height: 1.1;
  color: #FFFFFF;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rv-id-back-sub {
  margin-top: 0.5mm;
  font-size: 3.05pt;
  font-weight: 700;
  line-height: 1;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #99F6E4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rv-id-back-title {
  position: relative;
  z-index: 1;
  flex: 0 0 auto;
  font-family: 'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', 'Inter', 'Segoe UI', Arial, sans-serif;
  font-size: 5.4pt;
  font-weight: 800;
  line-height: 1.1;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  color: #FFFFFF;
  white-space: nowrap;
}
.rv-id-back-body {
  position: relative;
  height: 38.2mm;
  padding: 2mm 3mm 1.5mm;
  overflow: hidden;
  background-color: #FFFFFF;
  background-image:
    radial-gradient(circle at 100% 100%, rgba(13, 148, 136, 0.08), transparent 46%),
    linear-gradient(180deg, #FFFFFF 0%, #F8FAFC 100%);
}
.rv-id-back-body::before {
  content: '';
  position: absolute;
  inset: 0;
  background-image: repeating-linear-gradient(135deg, rgba(37, 99, 235, 0.032) 0, rgba(37, 99, 235, 0.032) 0.2mm, transparent 0.2mm, transparent 2.4mm);
  pointer-events: none;
}
.rv-id-back-body::after {
  content: '';
  position: absolute;
  right: -9mm;
  bottom: -12mm;
  width: 34mm;
  height: 34mm;
  border-radius: 50%;
  border: 2.4mm solid rgba(37, 99, 235, 0.035);
  pointer-events: none;
}
.rv-id-terms-head {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 1.5mm;
  margin-bottom: 1.35mm;
}
.rv-id-terms-head span {
  font-size: 3.3pt;
  font-weight: 800;
  line-height: 1;
  letter-spacing: 0.15em;
  text-transform: uppercase;
  color: #1D4ED8;
  white-space: nowrap;
}
.rv-id-terms-head i { flex: 1 1 auto; height: 0.2mm; background: #DBEAFE; }
.rv-id-terms {
  position: relative;
  z-index: 1;
  list-style: none;
  counter-reset: rvterm;
}
.rv-id-terms li {
  position: relative;
  padding-left: 3.2mm;
  counter-increment: rvterm;
  font-size: 4.25pt;
  font-weight: 500;
  line-height: 1.33;
  color: #334155;
  overflow-wrap: break-word;
}
.rv-id-terms li + li { margin-top: 0.85mm; }
.rv-id-terms li::before {
  content: counter(rvterm);
  position: absolute;
  left: 0;
  top: 0.04mm;
  width: 2.35mm;
  height: 2.35mm;
  border-radius: 50%;
  background: #DBEAFE;
  color: #1D4ED8;
  font-size: 3pt;
  font-weight: 800;
  line-height: 2.35mm;
  text-align: center;
}
.rv-id-card--dense .rv-id-terms li { font-size: 3.75pt; line-height: 1.3; }
.rv-id-card--dense .rv-id-terms li + li { margin-top: 0.55mm; }
.rv-id-back-foot {
  height: 6.7mm;
  padding: 0 3mm;
  display: flex;
  align-items: center;
  gap: 2.5mm;
  border-top: 0.25mm solid #E2E8F0;
  background: #F1F5F9;
}
.rv-id-back-footcol { flex: 1 1 0; min-width: 0; }
.rv-id-back-footcol--right { text-align: right; border-left: 0.25mm solid #E2E8F0; padding-left: 2.5mm; }
.rv-id-back-footcol span {
  display: block;
  font-size: 2.95pt;
  font-weight: 800;
  line-height: 1;
  letter-spacing: 0.13em;
  text-transform: uppercase;
  color: #64748B;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.rv-id-back-footcol b {
  display: block;
  margin-top: 0.55mm;
  font-family: 'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', 'Inter', 'Segoe UI', Arial, sans-serif;
  font-size: 5pt;
  font-weight: 800;
  line-height: 1.1;
  color: #0B1B3A;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* -------------------------------------------------------------------- print */
@media print {
  @page { size: A4 portrait; margin: 0; }
  html { margin: 0 !important; padding: 0 !important; background: #FFFFFF !important; }
  body.rv-id-doc {
    margin: 0 !important;
    padding: 0 !important;
    background: #FFFFFF !important;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  body.rv-id-doc .rv-id-sheet {
    margin: 0 !important;
    border: 0 !important;
    border-radius: 0 !important;
    box-shadow: none !important;
  }
}
`;
