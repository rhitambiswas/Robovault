import { useState } from 'react';
import { ScanLine } from 'lucide-react';
import { Badge, Button, Card, Field, Input } from '../ui';
import { BagCameraScanner } from './BagCameraScanner';
import { BagScanFeedback } from './BagScanFeedback';

/** Scanner panel: camera, status hint, visual feedback and manual entry. */
export function BagQrScanner({ scanner }) {
  const { activeBag, mode, feedback, clearFeedback, submitManualCode, status } = scanner;
  const [manual, setManual] = useState('');

  const overlayText = activeBag
    ? `Scan an inventory part QR to add it to ${activeBag.bagName}`
    : 'Scan a RoboVault Bag QR label to start';

  const handleManual = (event) => {
    event.preventDefault();
    const value = manual.trim();
    if (!value) return;
    submitManualCode(value);
    setManual('');
  };

  return (
    <div className="space-y-4">
      <Card className="p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <ScanLine className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[13px] font-bold text-navy-900">
                {mode === 'item' && activeBag ? 'Step 2 — Scan inventory parts' : 'Step 1 — Scan bag QR'}
              </p>
              <p className="text-[11px] text-slate-500">
                {mode === 'item' && activeBag
                  ? 'Camera stays active. Scan each part QR code to add it.'
                  : 'After the bag is verified, part scanning starts automatically.'}
              </p>
            </div>
          </div>
          <Badge tone={status === 'running' ? 'teal' : status === 'error' ? 'red' : 'slate'} dot>
            {status === 'running' ? 'Camera active' : status === 'starting' ? 'Starting' : status === 'error' ? 'Camera error' : 'Camera idle'}
          </Badge>
        </div>

        <BagCameraScanner scanner={scanner} overlayText={overlayText} />
      </Card>

      {feedback && <BagScanFeedback feedback={feedback} onDismiss={clearFeedback} />}

      <Card className="p-4 sm:p-5">
        <form onSubmit={handleManual} className="space-y-3">
          <Field
            label="Manual code entry"
            htmlFor="bag-manual-code"
            hint="Use this when the camera is unavailable. Enter a bag ID, bag name, part number, item ID or backup key."
          >
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="bag-manual-code"
                value={manual}
                onChange={(e) => setManual(e.target.value)}
                placeholder="e.g. bag_ab12cd34, RV-1001, BAG-XXXX-XXXX"
                autoComplete="off"
                maxLength={160}
              />
              <Button type="submit" variant="secondary" size="md">
                Check code
              </Button>
            </div>
          </Field>
        </form>
      </Card>
    </div>
  );
}
