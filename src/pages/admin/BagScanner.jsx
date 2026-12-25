import { useEffect, useMemo, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Package, ScanLine } from 'lucide-react';
import { Badge, Button, Card, PageHeader, buttonClasses } from '../../components/ui';
import { useStore } from '../../lib/store';
import { useBagScanner } from '../../hooks/useBagScanner';
import { getBagWeightSummary } from '../../lib/bags';
import { BagQrScanner } from '../../components/bags/BagQrScanner';
import { BagPartAllocation } from '../../components/bags/BagPartAllocation';
import { BagWeightSummary } from '../../components/bags/BagWeightSummary';
import { BagContentsTable } from '../../components/bags/BagContentsTable';
import { unlockAudio } from '../../components/bags/BagScanFeedback';

/**
 * Bag QR Scanner panel.
 * Scanning a valid bag QR switches to part scanning automatically and the
 * camera keeps running for continuous part scans.
 */
export function BagScannerPanel({ onOpenRegister } = {}) {
  const location = useLocation();
  const state = useStore();
  const bagScanner = useBagScanner();
  const { activeBag, selectBag, start, stop, resetBag, status, feedback } = bagScanner;
  const preselectedRef = useRef(false);

  // Auto-start the camera and unlock audio on first user gesture.
  useEffect(() => {
    unlockAudio();
    const onFirstPointer = () => unlockAudio();
    window.addEventListener('pointerdown', onFirstPointer, { once: true, capture: true });
    start();
    return () => {
      window.removeEventListener('pointerdown', onFirstPointer, true);
      stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Optional: open directly with a bag already selected from the details page.
  useEffect(() => {
    if (preselectedRef.current) return;
    const id = location.state?.bagId;
    if (id) {
      preselectedRef.current = true;
      selectBag(id);
    }
  }, [location.state, selectBag]);

  const contents = useMemo(
    () =>
      activeBag
        ? (state.bagContents || [])
          .filter((c) => c.bagId === activeBag.id && !c.returnedAt)
          .sort((a, b) => String(a.allocatedAt || '').localeCompare(String(b.allocatedAt || '')))
        : [],
    [activeBag, state.bagContents],
  );
  const summary = useMemo(
    () => (activeBag ? getBagWeightSummary(activeBag.id, state) : null),
    [activeBag, state],
  );

  const activeBags = (state.bags || []).filter((b) => b.status === 'active');

  return (
    <div className="space-y-5">
      {activeBag ? (
        <Card className="border-teal-200 bg-teal-50 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-teal-600" aria-hidden="true" />
              <div>
                <p className="text-[14px] font-bold text-teal-900">
                  Bag verified: {activeBag.bagName}
                  <Badge tone="teal" className="ml-2">Part scanning active</Badge>
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-teal-700">{activeBag.id}</p>
                <p className="mt-1 text-[12px] leading-relaxed text-teal-800">
                  Scan an inventory part QR code. Each verified part is added to this bag automatically and its weight is recalculated.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to={`/admin/bags/${activeBag.id}`} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
                Open Bag Details
              </Link>
              <Button variant="secondary" size="sm" onClick={resetBag}>
                Change Bag
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <Card className="border-blue-200 bg-blue-50/70 p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <ScanLine className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" aria-hidden="true" />
            <div>
              <p className="text-[13.5px] font-bold text-navy-900">Step 1: Scan a registered bag QR label</p>
              <p className="mt-0.5 text-[12px] leading-relaxed text-slate-600">
                The system verifies the bag QR signature, then automatically switches the camera to inventory part scanning.
                Camera permission is requested automatically. Use manual code entry if the camera is unavailable.
              </p>
            </div>
          </div>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <BagQrScanner scanner={bagScanner} />

          {!activeBag && (
            <Card className="p-4 sm:p-5">
              <h3 className="flex items-center gap-2 font-display text-[14px] font-bold text-navy-900">
                <Package className="h-4 w-4 text-blue-600" aria-hidden="true" /> Or pick a registered bag
              </h3>
              <p className="mt-1 text-[11.5px] text-slate-500">
                Choosing a bag here works the same as scanning its QR label and starts part scanning.
              </p>
              {activeBags.length === 0 ? (
                <div className="mt-3 rounded-xl border border-dashed border-slate-200 px-3.5 py-4 text-center text-[12.5px] text-slate-500">
                  No active bags yet.{' '}
                  {onOpenRegister ? (
                    <button
                      type="button"
                      onClick={onOpenRegister}
                      className="font-semibold text-blue-700 hover:underline"
                    >
                      Register a bag
                    </button>
                  ) : (
                    <Link to="/admin/bag-registration" className="font-semibold text-blue-700 hover:underline">
                      Register a bag
                    </Link>
                  )}
                </div>
              ) : (
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {activeBags.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => selectBag(b.id)}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left transition hover:border-blue-300 hover:bg-blue-50/50"
                    >
                      <span className="block truncate text-[12.5px] font-semibold text-navy-900">{b.bagName}</span>
                      <span className="block truncate text-[10.5px] text-slate-500">{b.bagCategory} · {b.id}</span>
                    </button>
                  ))}
                </div>
              )}
            </Card>
          )}
        </div>

        <div className="space-y-4">
          {activeBag ? (
            <>
              <BagPartAllocation bag={activeBag} />
              {summary && <BagWeightSummary summary={summary} bagName={activeBag.bagName} />}
              <BagContentsTable bag={activeBag} contents={contents} />
            </>
          ) : (
            <Card className="flex h-full min-h-[220px] flex-col items-center justify-center p-8 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <Package className="h-6 w-6" aria-hidden="true" />
              </span>
              <p className="mt-3 text-[13.5px] font-semibold text-navy-900">No bag selected yet</p>
              <p className="mt-1 max-w-xs text-[12px] leading-relaxed text-slate-500">
                Wait for the camera to verify a bag QR code, enter a bag ID in manual entry, or pick a bag from the list.
              </p>
              {status === 'error' && feedback && (
                <p className="mt-3 text-[11.5px] text-rose-600">Camera issue: use manual entry to continue.</p>
              )}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

/** Standalone Scan Bag QR page. */
export default function BagScanner() {
  return (
    <div className="space-y-5">
      <PageHeader
        title="Scan Bag QR"
        subtitle="Scan a bag label to verify it, then the camera switches to part scanning automatically."
        actions={
          <Link to="/admin/bags" className={buttonClasses({ variant: 'secondary', size: 'md' })}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to Bags
          </Link>
        }
      />
      <BagScannerPanel />
    </div>
  );
}
