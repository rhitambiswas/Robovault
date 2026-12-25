import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, EyeOff, ShieldAlert, Trash2 } from 'lucide-react';
import { Button, Field, Input, Modal } from '../ui';
import { useStore } from '../../lib/store';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { deleteBag } from '../../lib/bags';
import { cn } from '../../lib/utils';

/**
 * High-friction delete confirmation for a bag. The admin must hand-type the
 * exact bag name; copy, cut, paste, drag-drop and the context menu are blocked,
 * and the name shown as the target cannot be selected or copied. The confirm
 * button only unlocks on an exact, case-sensitive match.
 */
export function BagDeleteModal({ bag, open, onClose, onDeleted }) {
  const state = useStore();
  const { user } = useAuth();
  const toast = useToast();
  const live = bag ? (state.bags || []).find((b) => b.id === bag.id) || null : null;
  const contents = live
    ? (state.bagContents || []).filter((c) => c.bagId === live.id && !c.returnedAt)
    : [];
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [blockedNote, setBlockedNote] = useState('');
  const [showTarget, setShowTarget] = useState(true);

  useEffect(() => {
    if (!open) return;
    setTyped('');
    setError('');
    setBlockedNote('');
    setShowTarget(true);
  }, [open, bag?.id]);

  if (!live) return null;

  const blockedByContents = contents.length > 0;
  const matches = typed.trim().length > 0 && typed === live.bagName;
  const canDelete = matches && !blockedByContents;
  const close = () => {
    setTyped('');
    setError('');
    setBlockedNote('');
    onClose?.();
  };

  const blockClipboard = (action) => (event) => {
    event.preventDefault();
    const verb = { paste: 'Pasting', copy: 'Copying', cut: 'Cutting', drop: 'Dropping text' }[action] || 'That action';
    setBlockedNote(`${verb} is disabled for security. Type the bag name by hand.`);
  };

  const onKeyDown = (event) => {
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (mod && ['v', 'x', 'c'].includes(key)) {
      event.preventDefault();
      setBlockedNote('Copy, paste and cut shortcuts are disabled for security. Type the bag name by hand.');
      return;
    }
    if (event.key === 'Insert' && (event.shiftKey || event.ctrlKey)) {
      event.preventDefault();
      setBlockedNote('Pasting is disabled for security. Type the bag name by hand.');
    }
  };

  const confirm = () => {
    if (!canDelete) return;
    const res = deleteBag(live.id, { confirmName: typed }, user);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success(`${live.bagName} permanently deleted`);
    onDeleted?.(live);
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Delete bag permanently?"
      description={`${live.bagName} · ${live.id}`}
      size="md"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={close} className="w-full sm:w-auto">
            Cancel, keep bag
          </Button>
          <Button variant="danger" onClick={confirm} disabled={!canDelete} className="w-full sm:w-auto">
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Delete permanently
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-2xl border border-rose-200/80 bg-rose-50/70 px-3.5 py-3 text-[13px] leading-relaxed text-rose-900">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" aria-hidden="true" />
          <div>
            <p className="font-semibold">This action cannot be undone.</p>
            <p className="mt-0.5 text-[12.5px]">
              The bag will be removed from RoboVault, its QR label will stop verifying, and it disappears from the bag
              list, label printing and PDF reports. Past bag audit history is kept for the audit trail.
            </p>
          </div>
        </div>

        {blockedByContents && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/80 px-3.5 py-3 text-[12.5px] leading-relaxed text-amber-900"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <span className="font-semibold">
                {contents.length} part{contents.length === 1 ? '' : 's'} still inside this bag.
              </span>{' '}
              Remove or transfer all parts first, then come back to delete this bag.
            </span>
          </div>
        )}

        <div>
          <p className="text-[13px] text-slate-600">
            To confirm, type this bag name <span className="font-semibold text-navy-900">exactly</span> — capital
            letters, spaces and symbols included:
          </p>
          <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3">
            <code
              aria-label={`Bag name to type: ${live.bagName}`}
              className={cn(
                'select-none break-all font-mono text-[15px] font-bold text-navy-900 transition',
                !showTarget && 'blur-[6px]',
              )}
              onCopy={(e) => e.preventDefault()}
              onCut={(e) => e.preventDefault()}
              onContextMenu={(e) => e.preventDefault()}
              onDragStart={(e) => e.preventDefault()}
            >
              {live.bagName}
            </code>
            <button
              type="button"
              onClick={() => setShowTarget((v) => !v)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-white hover:text-navy-900"
              aria-label={showTarget ? 'Hide bag name' : 'Show bag name'}
              title={showTarget ? 'Hide bag name' : 'Show bag name'}
            >
              {showTarget ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <Field
          label="Type the bag name"
          htmlFor="delete-bag-confirm-name"
          hint="Copy, paste, cut and drag-drop are blocked. The delete button unlocks only when the name matches exactly."
          error={
            typed.length > 0 && typed !== live.bagName
              ? 'Not an exact match yet — check capitals, spaces and spelling.'
              : undefined
          }
        >
          <Input
            id="delete-bag-confirm-name"
            name="rv-delete-bag-confirm-no-autofill"
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
              setError('');
              if (blockedNote) setBlockedNote('');
            }}
            onPaste={blockClipboard('paste')}
            onCopy={blockClipboard('copy')}
            onCut={blockClipboard('cut')}
            onDrop={blockClipboard('drop')}
            onDragStart={(e) => e.preventDefault()}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={onKeyDown}
            placeholder="Type the bag name here, do not paste"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={120}
          />
        </Field>

        {blockedNote && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium leading-relaxed text-amber-900"
          >
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {blockedNote}
          </div>
        )}

        {matches && !blockedByContents && (
          <p className="flex items-center gap-2 rounded-xl bg-teal-50 px-3.5 py-2.5 text-xs font-semibold text-teal-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            Name matches. &ldquo;Delete permanently&rdquo; is now unlocked.
          </p>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-3 text-[13px] font-medium leading-relaxed text-rose-700"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {error}
          </div>
        )}
      </div>
    </Modal>
  );
}
