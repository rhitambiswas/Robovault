import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { bagQrDataUrl, bagSealId } from './bagQr';
import { exportBagForPdf } from './bags';
import { formatWeight, resolvePartUnitWeight } from './bagWeight';
import { qrPayload } from './qr';
import { formatDate } from './utils';

async function qrPng(payload, size = 320) {
  return QRCode.toDataURL(payload, {
    errorCorrectionLevel: 'Q',
    margin: 2,
    width: size,
    color: { dark: '#000000', light: '#FFFFFF' },
  });
}

function moneyRoundRect(doc, x, y, w, h, r, fill, stroke = null) {
  if (typeof doc.roundedRect === 'function') {
    doc.roundedRect(x, y, w, h, r, r, stroke ? 'FD' : 'F');
  } else {
    doc.rect(x, y, w, h, stroke ? 'FD' : 'F');
  }
}

function drawStatBox(doc, x, y, w, h, label, value, rgb) {
  doc.setFillColor(...rgb.bg);
  doc.setDrawColor(...rgb.border);
  doc.setLineWidth(0.3);
  moneyRoundRect(doc, x, y, w, h, 2.5, true, true);
  doc.setTextColor(...rgb.text);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.text(String(label).toUpperCase(), x + 3, y + 4.2);
  doc.setFontSize(11);
  doc.text(String(value), x + 3, y + h - 3.2);
}

/**
 * Generate and download a colourful multi-page PDF report for a bag.
 * Page 1 = bag overview with bag QR.
 * Pages 2+ = every allocated part with its own QR code.
 * Final section/page = summary and missing-weight warnings.
 */
export async function generateBagPdf(bagId) {
  const data = exportBagForPdf(bagId);
  if (!data) throw new Error('Bag not found.');
  const { bag, contents, summary, generatedAt } = data;
  const unit = summary.displayUnit;
  const doc = new jsPDF({ orientation: 'p', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const margin = 12;

  /* ------------------------------------------------------------ page 1 */
  // Colourful top band
  doc.setFillColor(11, 27, 58);
  doc.rect(0, 0, pageW, 30, 'F');
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 30, pageW, 2.2, 'F');
  doc.setFillColor(13, 148, 136);
  doc.rect(0, 32.2, pageW * 0.62, 1.4, 'F');
  doc.setFillColor(139, 92, 246);
  doc.rect(pageW * 0.62, 32.2, pageW * 0.38, 1.4, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text('RoboVault', margin, 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(191, 219, 254);
  doc.text('Bag Management System — Secure Bag Report', margin, 21);
  doc.setFontSize(8);
  doc.setTextColor(226, 232, 240);
  doc.text(`Report generated: ${formatDate(generatedAt)}`, pageW - margin, 14, { align: 'right' });
  doc.text(`Seal: ${bagSealId(bag)}`, pageW - margin, 20, { align: 'right' });

  // Overview card
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  moneyRoundRect(doc, margin, 42, pageW - margin * 2, 78, 4, true, true);

  // Bag QR on the right of the card
  const bagQr = await bagQrDataUrl(bag, 640);
  doc.addImage(bagQr, 'PNG', pageW - margin - 62, 48, 56, 56);
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.text('SCAN TO VERIFY BAG', pageW - margin - 34, 109, { align: 'center' });

  // Bag text details on the left of the card
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(37, 99, 235);
  doc.text('BAG OVERVIEW', margin + 6, 50);

  doc.setFontSize(17);
  doc.setTextColor(11, 27, 58);
  doc.text(String(bag.bagName || 'Bag'), margin + 6, 59);

  const dims = `${bag.bagHeight} x ${bag.bagWidth} x ${bag.bagLength} ${bag.dimensionUnit || 'cm'}`;
  const fields = [
    ['Bag ID', bag.id],
    ['Category', bag.bagCategory || '—'],
    ['Dimensions', dims],
    ['Empty Bag Weight', formatWeight(summary.emptyBagWeight, unit)],
    ['Maximum Capacity', summary.maxLoadCapacity !== null ? formatWeight(summary.maxLoadCapacity, unit) : 'No limit'],
    ['Bag Condition', String(bag.bagCondition || 'good').replace(/_/g, ' ')],
    ['Registered By', bag.registeredBy || 'System'],
    ['Registration Date', formatDate(bag.registrationDate)],
  ];
  let fy = 66;
  fields.forEach(([label, value]) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(100, 116, 139);
    doc.text(label.toUpperCase(), margin + 6, fy);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.4);
    doc.setTextColor(30, 41, 59);
    const val = String(value);
    doc.text(val.length > 52 ? `${val.slice(0, 49)}...` : val, margin + 6, fy + 4.2);
    fy += 9.4;
  });

  // Weight stat boxes
  const boxW = (pageW - margin * 2 - 9) / 4;
  const boxes = [
    { label: 'Empty Bag', value: formatWeight(summary.emptyBagWeight, unit), rgb: { bg: [239, 246, 255], border: [147, 197, 253], text: [29, 78, 216] } },
    { label: 'Contents', value: formatWeight(summary.contentsWeight, unit), rgb: { bg: [240, 253, 250], border: [153, 246, 228], text: [15, 118, 110] } },
    { label: 'Gross Weight', value: formatWeight(summary.grossWeight, unit), rgb: { bg: [245, 243, 255], border: [196, 181, 253], text: [109, 40, 217] } },
    {
      label: 'Remaining',
      value: summary.remainingCapacity !== null ? formatWeight(Math.max(0, summary.remainingCapacity), unit) : 'No limit',
      rgb: summary.overweight
        ? { bg: [255, 241, 242], border: [253, 164, 175], text: [190, 18, 60] }
        : { bg: [255, 251, 235], border: [253, 230, 138], text: [180, 83, 9] },
    },
  ];
  const statY = 126;
  boxes.forEach((b, i) => drawStatBox(doc, margin + i * (boxW + 3), statY, boxW, 19, b.label, b.value, b.rgb));

  // Counts row
  const countY = 151;
  drawStatBox(
    doc, margin, countY, (pageW - margin * 2 - 3) / 2, 17,
    'Number of different parts', String(summary.partCount),
    { bg: [238, 242, 255], border: [165, 180, 252], text: [67, 56, 202] },
  );
  drawStatBox(
    doc, margin + (pageW - margin * 2 + 3) / 2, countY, (pageW - margin * 2 - 3) / 2, 17,
    'Total quantity of parts', String(summary.totalQuantity),
    { bg: [236, 254, 255], border: [165, 243, 252], text: [14, 116, 144] },
  );

  if (summary.overweight) {
    doc.setFillColor(255, 228, 230);
    doc.setDrawColor(225, 29, 72);
    doc.setLineWidth(0.35);
    moneyRoundRect(doc, margin, 174, pageW - margin * 2, 13, 2.5, true, true);
    doc.setTextColor(190, 18, 60);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.text('CAPACITY WARNING: Bag gross weight exceeds its maximum load capacity.', margin + 4, 182.3);
  }
  if (summary.hasMissingWeights) {
    const warnY = summary.overweight ? 190 : 174;
    doc.setFillColor(254, 243, 199);
    doc.setDrawColor(217, 119, 6);
    doc.setLineWidth(0.35);
    moneyRoundRect(doc, margin, warnY, pageW - margin * 2, 13, 2.5, true, true);
    doc.setTextColor(146, 64, 14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.6);
    doc.text(
      `INCOMPLETE WEIGHT: ${summary.missingWeightParts.length} part(s) have no recorded weight (see summary).`,
      margin + 4,
      warnY + 8.3,
    );
  }

  if (bag.bagDescription) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(100, 116, 139);
    doc.text('DESCRIPTION', margin, 212);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    doc.text(doc.splitTextToSize(bag.bagDescription, pageW - margin * 2), margin, 217);
  }

  doc.setDrawColor(226, 232, 240);
  doc.line(margin, pageH - 14, pageW - margin, pageH - 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(148, 163, 184);
  doc.text('RoboVault — Secure Bag Management & QR Tracking', margin, pageH - 9);
  doc.text('Page 1', pageW - margin, pageH - 9, { align: 'right' });

  /* ----------------------------------------------------- parts pages */
  let y = 0;
  if (contents.length > 0) {
    doc.addPage();

    const drawPartsHeader = () => {
      doc.setFillColor(37, 99, 235);
      doc.rect(0, 0, pageW, 18, 'F');
      doc.setFillColor(13, 148, 136);
      doc.rect(0, 18, pageW * 0.5, 1.4, 'F');
      doc.setFillColor(139, 92, 246);
      doc.rect(pageW * 0.5, 18, pageW * 0.5, 1.4, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text(`Bag Contents — ${bag.bagName}`, margin, 11.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.text(bag.id, pageW - margin, 11.5, { align: 'right' });
      y = 26;
    };
    drawPartsHeader();

    const rowH = 36;
    const palette = [
      { bg: [239, 246, 255], border: [147, 197, 253], accent: [37, 99, 235] },
      { bg: [240, 253, 250], border: [153, 246, 228], accent: [13, 148, 136] },
      { bg: [245, 243, 255], border: [196, 181, 253], accent: [124, 58, 237] },
      { bg: [255, 251, 235], border: [253, 230, 138], accent: [217, 119, 6] },
    ];

    for (let i = 0; i < contents.length; i += 1) {
      if (y + rowH > pageH - 16) {
        doc.addPage();
        drawPartsHeader();
      }
      const part = contents[i];
      const item = (data.inventory || []).find((it) => it.id === part.itemId);
      const resolved = resolvePartUnitWeight(part, item);
      const qty = Number(part.quantity) || 0;
      const totalWeight = resolved.missing
        ? null
        : (Number(resolved.weight) * qty * (resolved.unit === 'kg' ? 1000 : 1)) / (unit === 'kg' ? 1000 : 1);
      const pal = palette[i % palette.length];

      doc.setFillColor(...pal.bg);
      doc.setDrawColor(...pal.border);
      doc.setLineWidth(0.35);
      moneyRoundRect(doc, margin, y, pageW - margin * 2, rowH - 3, 3, true, true);
      doc.setFillColor(...pal.accent);
      doc.rect(margin, y + 2, 1.8, rowH - 7, 'F');

      // QR code
      const payload = part.partQrPayload || (item ? qrPayload(item) : '');
      if (payload) {
        try {
          const qr = await qrPng(payload, 300);
          doc.setFillColor(255, 255, 255);
          doc.setDrawColor(...pal.border);
          moneyRoundRect(doc, margin + 4, y + 2.2, 28, 28, 1.5, true, true);
          doc.addImage(qr, 'PNG', margin + 5, y + 3.2, 26, 26);
        } catch {
          /* skip QR if generation fails */
        }
      }

      const tx = margin + 37;
      doc.setTextColor(...pal.accent);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text(`#${i + 1}  ${String(part.partName || 'Unnamed part').slice(0, 46)}`, tx, y + 7);

      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text('PART NUMBER', tx, y + 12.2);
      doc.text('QUANTITY', tx + 58, y + 12.2);
      doc.text('UNIT WEIGHT', tx + 82, y + 12.2);
      doc.text('TOTAL WEIGHT', tx + 112, y + 12.2);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(15, 23, 42);
      doc.text(String(part.partNumber || item?.itemCode || '—'), tx, y + 17.2);
      doc.text(`${qty} ${part.unit || 'pcs'}`, tx + 58, y + 17.2);
      doc.text(resolved.missing ? 'Not recorded' : formatWeight(resolved.weight, resolved.unit), tx + 82, y + 17.2);
      doc.text(totalWeight === null ? 'Not recorded' : formatWeight(totalWeight, unit), tx + 112, y + 17.2);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(100, 116, 139);
      doc.text(`Allocated: ${formatDate(part.allocatedAt)}  •  By: ${part.allocatedBy || 'System'}`, tx, y + 23.2);
      if (part.partQrSeal) doc.text(`QR seal: ${part.partQrSeal}`, tx, y + 27.2);
      if (!payload) doc.text('QR code not available for this part.', tx, y + 30.4);

      y += rowH;
    }
  }

  /* ------------------------------------------------------------ summary */
  if (contents.length === 0 || y + 70 > pageH - 16) {
    doc.addPage();
    y = 20;
  }
  const sy = contents.length === 0 ? 20 : y + 6;
  doc.setFillColor(11, 27, 58);
  doc.rect(margin, sy, pageW - margin * 2, 12, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('BAG SUMMARY', margin + 4, sy + 7.8);

  const summaryRows = [
    ['Total number of different parts', String(summary.partCount)],
    ['Total quantity of parts', String(summary.totalQuantity)],
    ['Empty bag weight', formatWeight(summary.emptyBagWeight, unit)],
    ['Total contents weight', formatWeight(summary.contentsWeight, unit) + (summary.hasMissingWeights ? ' (incomplete)' : '')],
    ['Gross bag weight', formatWeight(summary.grossWeight, unit) + (summary.hasMissingWeights ? ' (incomplete)' : '')],
    ['Maximum load capacity', summary.maxLoadCapacity !== null ? formatWeight(summary.maxLoadCapacity, unit) : 'No limit'],
    ['Remaining load capacity', summary.remainingCapacity !== null ? formatWeight(summary.remainingCapacity, unit) : 'No limit'],
  ];
  let ry = sy + 18;
  summaryRows.forEach(([label, value], idx) => {
    if (idx % 2 === 0) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, ry - 4.5, pageW - margin * 2, 7.5, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.8);
    doc.setTextColor(71, 85, 105);
    doc.text(label, margin + 4, ry);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(value, pageW - margin - 4, ry, { align: 'right' });
    ry += 7.5;
  });

  if (summary.overweight) {
    ry += 2;
    doc.setFillColor(255, 228, 230);
    doc.setDrawColor(225, 29, 72);
    moneyRoundRect(doc, margin, ry, pageW - margin * 2, 12, 2.5, true, true);
    doc.setTextColor(190, 18, 60);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.text('WARNING: Gross weight exceeds the maximum load capacity.', margin + 4, ry + 7.5);
    ry += 16;
  }

  if (summary.hasMissingWeights) {
    ry += 2;
    const listHeight = 12 + summary.missingWeightParts.length * 5.5;
    doc.setFillColor(254, 243, 199);
    doc.setDrawColor(217, 119, 6);
    moneyRoundRect(doc, margin, ry, pageW - margin * 2, listHeight, 2.5, true, true);
    doc.setTextColor(146, 64, 14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.text('MISSING WEIGHT WARNINGS', margin + 4, ry + 6.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    summary.missingWeightParts.forEach((p, idx) => {
      doc.text(
        `- ${p.partName} (${p.partNumber || 'no code'}) x ${p.quantity}: weight not recorded`,
        margin + 4,
        ry + 12.5 + idx * 5.5,
      );
    });
    ry += listHeight + 4;
  }

  doc.setProperties({ title: `RoboVault Bag Report - ${bag.bagName}`, subject: 'RoboVault Bag Report' });
  const safeName = String(bag.bagName || bag.id).replace(/[^a-z0-9-_]+/gi, '_');
  doc.save(`RoboVault_Bag_${safeName}_${bag.id}.pdf`);
  return { ok: true, partCount: summary.partCount };
}
