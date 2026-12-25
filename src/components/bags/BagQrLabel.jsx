import { useEffect, useState } from 'react';
import { Loader2, Printer } from 'lucide-react';
import { Button } from '../ui';
import { useToast } from '../../context/ToastContext';
import {
  bagQrDataUrl,
  bagRecoveryKey,
  bagSealId,
  printBagQrLabel,
} from '../../lib/bagQr';

/**
 * Printable bag QR label preview.
 * The QR image prints at exactly 80 mm x 80 mm (8 cm high) with a quiet zone
 * and high error correction. Printing uses a hidden iframe at physical size.
 */
export function BagQrLabel({ bag, showPrintButton = true }) {
  const [dataUrl, setDataUrl] = useState('');
  const [printing, setPrinting] = useState(false);
  const toast = useToast();

  useEffect(() => {
    let alive = true;
    if (!bag) return undefined;
    setDataUrl('');
    bagQrDataUrl(bag, 900)
      .then((url) => {
        if (alive) setDataUrl(url);
      })
      .catch(() => {
        if (alive) setDataUrl('');
      });
    return () => {
      alive = false;
    };
  }, [bag?.id, bag?.qrSalt]);

  if (!bag) return null;

  const handlePrint = async () => {
    setPrinting(true);
    try {
      await printBagQrLabel(bag);
      toast.success('Bag QR label is ready to print. Set print scale to 100% for an 8 cm QR code.');
    } catch {
      toast.error('Could not open the print view. Please try again.');
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="mx-auto w-full max-w-[520px] rounded-2xl border border-slate-200 bg-white p-5 shadow-soft">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <p className="font-display text-lg font-extrabold tracking-tight text-blue-700">
            RoboVault
            <span className="ml-2 text-[10px] font-bold uppercase tracking-[0.14em] text-teal-700">Secure Bag</span>
          </p>
          <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Bag QR Label</p>
        </div>
        <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row sm:items-start">
          <div className="shrink-0 rounded-lg border border-slate-200 bg-white">
            {dataUrl ? (
              <img
                src={dataUrl}
                alt={`Bag QR code for ${bag.bagName}`}
                style={{ width: '80mm', height: '80mm', maxWidth: '100%' }}
                className="block"
              />
            ) : (
              <div style={{ width: '80mm', height: '80mm', maxWidth: '100%' }} className="flex items-center justify-center bg-slate-50">
                <Loader2 className="h-6 w-6 animate-spin text-slate-400" aria-hidden="true" />
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Bag Name</p>
            <p className="mt-1 break-words font-display text-xl font-extrabold leading-tight text-navy-900">{bag.bagName}</p>
            <p className="mt-3 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">Bag ID</p>
            <p className="mt-0.5 break-all font-mono text-[12px] font-bold text-navy-900">{bag.id}</p>
            <div className="mt-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-[11px] font-semibold text-teal-800">
                <span>Security ID</span>
                <b className="font-mono text-[11.5px] text-navy-900">{bagSealId(bag)}</b>
              </div>
              <div className="flex items-center justify-between gap-2 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-[11px] font-semibold text-teal-800">
                <span>Backup key</span>
                <b className="font-mono text-[11.5px] text-navy-900">{bagRecoveryKey(bag)}</b>
              </div>
            </div>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-dashed border-slate-300 pt-3 text-[10px] font-semibold text-slate-500">
          <span>RoboVault Secure Bag Label</span>
          <span>QR height: 80 mm</span>
        </div>
      </div>

      {showPrintButton && (
        <div className="flex flex-col items-center gap-1.5">
          <Button variant="primary" size="md" onClick={handlePrint} loading={printing}>
            <Printer className="h-4 w-4" aria-hidden="true" /> Print 8 cm Bag QR Label
          </Button>
          <p className="max-w-md text-center text-[11.5px] leading-relaxed text-slate-500">
            In the print dialog, keep scale at 100% (do not use "fit to page") so the QR code prints at exactly 8 cm.
          </p>
        </div>
      )}
    </div>
  );
}
