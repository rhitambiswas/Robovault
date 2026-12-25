import { useCallback, useRef, useState } from 'react';
import { useQrScanner } from './useQrScanner';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getState, useStore } from '../lib/store';
import { bagQrPayload, manualBagLookup, verifyBagQr } from '../lib/bagQr';
import { manualLookup, verifyQrPayload } from '../lib/qr';
import { allocatePartToBag } from '../lib/bags';
import { packItemInCarryLists } from '../lib/services';
import { playScanSound, vibratePattern } from '../components/bags/BagScanFeedback';

/**
 * Bag QR scanner hook.
 *
 * Wraps useQrScanner and adds:
 * - Bag QR verification, then automatic switch to part scanning.
 * - Inventory item QR verification (uses the existing secure item QR system).
 * - Automatic part allocation into the active bag.
 * - Sound, vibration and visual feedback with a per-code cooldown.
 * - Manual code entry fallback.
 */
export function useBagScanner({ onBagVerified, onPartAllocated } = {}) {
  const { user } = useAuth();
  const toast = useToast();
  const state = useStore();

  const [activeBagId, setActiveBagId] = useState(null);
  const [mode, setMode] = useState('bag'); // 'bag' | 'item'
  const [feedback, setFeedback] = useState(null);
  const cooldownRef = useRef({ text: '', at: 0 });

  const activeBag = activeBagId ? (state.bags || []).find((b) => b.id === activeBagId) || null : null;

  const pushFeedback = useCallback((type, message) => {
    playScanSound(type);
    vibratePattern(type);
    setFeedback({ type, message, at: Date.now() });
  }, []);

  const activateBag = useCallback(
    (bag, { silent = false } = {}) => {
      if (!bag || bag.status !== 'active') {
        pushFeedback('error', 'This bag is archived. Its QR label is revoked.');
        toast.error('This bag is archived. Its QR label is revoked.');
        return false;
      }
      setActiveBagId(bag.id);
      setMode('item');
      if (!silent) {
        pushFeedback('success', `Bag verified: ${bag.bagName}. Part scanning is active.`);
        toast.success(`Bag verified: ${bag.bagName}`);
      }
      onBagVerified?.(bag);
      return true;
    },
    [onBagVerified, pushFeedback, toast],
  );

  const runAllocation = useCallback(
    (bag, item, unitCode = null) => {
      const res = allocatePartToBag({ bagId: bag.id, itemId: item.id, quantity: 1 }, user);
      if (!res.ok) {
        pushFeedback(res.duplicate ? 'duplicate' : 'error', res.error || 'Could not add this part.');
        toast.error(res.error || 'Could not add this part.');
        return false;
      }
      // Also mark this item as packed on every open carry list that needs it.
      let carryNote = '';
      try {
        const packedLists = packItemInCarryLists(item.id, { unitCode, quantity: 1 }, user);
        if (packedLists.length > 0) {
          carryNote = ` Things to Carry updated: ${packedLists
            .map((u) => `${u.title} (${u.entry.packedQty}/${u.entry.quantity})`)
            .join(', ')}.`;
        }
      } catch {
        /* carry list sync is best-effort */
      }
      if (res.status === 'merged') {
        const msg = `${item.name} is already inside ${bag.bagName}. Quantity is now ${res.quantity}.${carryNote}`;
        pushFeedback('duplicate', msg);
        toast.error(msg);
      } else {
        const msg = res.missingWeight
          ? `${item.name} (${item.itemCode}) added to ${bag.bagName}. Weight not recorded.${carryNote}`
          : `${item.name} (${item.itemCode}) added to ${bag.bagName}.${carryNote}`;
        pushFeedback('success', msg);
        toast.success(msg);
      }
      onPartAllocated?.(res);
      return true;
    },
    [onPartAllocated, pushFeedback, toast, user],
  );

  const handleDetectedPayload = useCallback(
    (rawText) => {
      const text = String(rawText || '').trim();
      if (!text) return;
      const now = Date.now();
      if (cooldownRef.current.text === text && now - cooldownRef.current.at < 1800) return;
      cooldownRef.current = { text, at: now };

      const st = getState();

      if (text.startsWith('RVBAG|')) {
        const res = verifyBagQr(text, (id) => (st.bags || []).find((b) => b.id === id));
        if (!res.ok) {
          pushFeedback('error', res.reason || 'Invalid bag QR code.');
          toast.error(res.reason || 'Invalid bag QR code.');
          return;
        }
        if (res.bagId === activeBagId) return; // same bag already active
        activateBag(res.bag);
        return;
      }

      if (text.startsWith('RVQR|')) {
        const res = verifyQrPayload(text, (id) => (st.inventory || []).find((i) => i.id === id), {
          deletedItems: st.deletedItems || [],
        });
        if (!res.ok) {
          pushFeedback('error', res.reason || 'Invalid item QR code.');
          toast.error(res.reason || 'Invalid item QR code.');
          return;
        }
        const bag = activeBagId ? (st.bags || []).find((b) => b.id === activeBagId) : null;
        if (!bag || bag.status !== 'active') {
          pushFeedback('error', 'Scan a valid Bag QR code first, then scan the part.');
          toast.error('Scan a valid Bag QR code first, then scan the part.');
          return;
        }
        runAllocation(bag, res.item, res.unitCode || null);
        return;
      }

      pushFeedback('error', 'This is not a RoboVault QR code.');
      toast.error('This is not a RoboVault QR code.');
    },
    [activateBag, activeBagId, pushFeedback, runAllocation, toast],
  );

  const scanner = useQrScanner({ onDetected: handleDetectedPayload });

  /** Manual fallback: accept bag ID/name, part number, item ID or backup key. */
  const submitManualCode = useCallback(
    (rawInput) => {
      const raw = String(rawInput || '').trim();
      if (!raw) return;
      const st = getState();

      if (raw.startsWith('RVBAG|') || raw.startsWith('RVQR|')) {
        cooldownRef.current = { text: '', at: 0 };
        handleDetectedPayload(raw);
        return;
      }

      const bag = manualBagLookup(raw, st.bags || []);
      if (bag) {
        if (bag.status !== 'active') {
          pushFeedback('error', 'This bag is archived. Its QR label is revoked.');
          toast.error('This bag is archived. Its QR label is revoked.');
          return;
        }
        const res = verifyBagQr(bagQrPayload(bag), (id) => (st.bags || []).find((b) => b.id === id));
        if (!res.ok) {
          pushFeedback('error', res.reason || 'Bag QR verification failed.');
          toast.error(res.reason || 'Bag QR verification failed.');
          return;
        }
        activateBag(bag);
        return;
      }

      const found = manualLookup(raw, st);
      if (!found) {
        pushFeedback('error', 'No bag or inventory part matches that code.');
        toast.error('No bag or inventory part matches that code.');
        return;
      }
      const active = activeBagId ? (st.bags || []).find((b) => b.id === activeBagId) : null;
      if (!active || active.status !== 'active') {
        pushFeedback('error', 'Select or scan a valid Bag QR code first, then scan the part.');
        toast.error('Select or scan a valid Bag QR code first, then scan the part.');
        return;
      }
      runAllocation(active, found.item, found.unit ? `U${String(found.unit).padStart(3, '0')}` : null);
    },
    [activateBag, activeBagId, handleDetectedPayload, pushFeedback, runAllocation, toast],
  );

  const selectBag = useCallback(
    (bagId) => {
      const st = getState();
      const bag = (st.bags || []).find((b) => b.id === bagId);
      if (!bag) return false;
      if (bag.status !== 'active') return false;
      setActiveBagId(bag.id);
      setMode('item');
      return true;
    },
    [],
  );

  const resetBag = useCallback(() => {
    setActiveBagId(null);
    setMode('bag');
    setFeedback(null);
    cooldownRef.current = { text: '', at: 0 };
  }, []);

  return {
    ...scanner,
    activeBag,
    activeBagId,
    mode,
    feedback,
    clearFeedback: () => setFeedback(null),
    handleDetectedPayload,
    submitManualCode,
    selectBag,
    resetBag,
  };
}
