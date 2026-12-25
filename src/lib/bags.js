import { getState, mutate } from './store';
import { fsDelete, fsSet, fsUpdate } from './firestoreSync';
import { generateUniqueSalt, qrPayload, sealId } from './qr';
import { bagSealId, signBag } from './bagQr';
import {
  calculateBagWeight,
  hasPartWeight,
  normalizeWeightUnit,
} from './bagWeight';
import { uid } from './utils';
import { accessDeniedMessage, canAccess } from './permissions';

const nowIso = () => new Date().toISOString();

function noAccess(actor, level) {
  return { ok: false, error: accessDeniedMessage(actor, 'bags', level) };
}

function actorName(actor) {
  return actor?.name || 'System';
}

function collectIssuedBagSalts(state) {
  const used = new Set();
  (state.bags || []).forEach((b) => b.qrSalt && used.add(b.qrSalt));
  (state.bagAuditLogs || []).forEach((l) => l.qrSalt && used.add(l.qrSalt));
  return used;
}

function makeAuditLog(entry) {
  return {
    id: uid('blog'),
    createdAt: nowIso(),
    ...entry,
  };
}

function withAudit(state, log) {
  return [log, ...(state.bagAuditLogs || [])].slice(0, 500);
}

function parseNumber(value) {
  if (value === null || value === undefined || value === '') return NaN;
  return Number(value);
}

function validateBagInput(input, bags, excludeId = null) {
  const name = String(input.bagName || '').trim();
  const category = String(input.bagCategory || '').trim();
  const height = parseNumber(input.bagHeight);
  const width = parseNumber(input.bagWidth);
  const length = parseNumber(input.bagLength);
  const emptyWeight = parseNumber(input.emptyBagWeight);
  const rawCapacity = input.maxLoadCapacity;
  const hasCapacity = rawCapacity !== null && rawCapacity !== undefined && rawCapacity !== '';
  const maxCapacity = hasCapacity ? parseNumber(rawCapacity) : null;

  if (name.length < 2) return { error: 'Bag name is required (at least 2 characters).' };
  if (name.length > 100) return { error: 'Keep the bag name under 100 characters.' };
  if (!category) return { error: 'Bag category is required.' };
  if (!Number.isFinite(height) || height <= 0) return { error: 'Bag height must be a positive number.' };
  if (!Number.isFinite(width) || width <= 0) return { error: 'Bag width must be a positive number.' };
  if (!Number.isFinite(length) || length <= 0) return { error: 'Bag length must be a positive number.' };
  if (!Number.isFinite(emptyWeight) || emptyWeight < 0) return { error: 'Empty bag weight must be 0 or more.' };
  if (maxCapacity !== null && (!Number.isFinite(maxCapacity) || maxCapacity < 0)) {
    return { error: 'Maximum load capacity must be 0 or more.' };
  }
  const duplicate = (bags || []).find(
    (b) => b.id !== excludeId && b.status !== 'archived' && String(b.bagName || '').trim().toLowerCase() === name.toLowerCase(),
  );
  if (duplicate) {
    return { error: `A bag named "${duplicate.bagName}" already exists. Use a different name.` };
  }

  return {
    value: {
      bagName: name,
      bagCategory: category,
      bagHeight: height,
      bagWidth: width,
      bagLength: length,
      dimensionUnit: String(input.dimensionUnit || 'cm').trim() || 'cm',
      emptyBagWeight: emptyWeight,
      weightUnit: normalizeWeightUnit(input.weightUnit),
      maxLoadCapacity: maxCapacity,
      bagDescription: String(input.bagDescription || '').trim(),
      bagCondition: String(input.bagCondition || 'new').trim() || 'new',
    },
  };
}

/* ------------------------------------------------------------ registration */

/** Register a new bag and generate its unique secure QR identity. */
export function createBag(input, actor) {
  if (!canAccess(actor, 'bags', 'entry')) return noAccess(actor, 'entry');
  const state = getState();
  const { value, error } = validateBagInput(input, state.bags || []);
  if (error) return { ok: false, error };

  const timestamp = nowIso();
  const qrSalt = generateUniqueSalt('bag', collectIssuedBagSalts(state));
  const bag = {
    id: uid('bag'),
    ...value,
    qrSalt,
    status: 'active',
    registrationDate: timestamp,
    registeredBy: actorName(actor),
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  bag.signature = signBag(bag);
  bag.sealId = bagSealId(bag);

  const log = makeAuditLog({
    targetId: bag.id,
    type: 'bag',
    action: 'Bag registered',
    detail: `${bag.bagName} (${bag.id}) registered by ${actorName(actor)}.`,
    actorName: actorName(actor),
  });

  mutate((s) => ({
    ...s,
    bags: [bag, ...(s.bags || [])],
    bagAuditLogs: withAudit(s, log),
  }));

  fsSet('bags', bag.id, bag);
  fsSet('bagAuditLogs', log.id, log);
  fsSet('qrRegistry', uid('qrr'), {
    id: uid('qrr'),
    issuedAt: timestamp,
    type: 'bag',
    targetId: bag.id,
    salt: qrSalt,
    signature: bag.signature,
    sealId: bag.sealId,
  });

  return { ok: true, bag };
}

/** Update a bag's descriptive fields (QR identity is never changed here). */
export function updateBag(bagId, input, actor) {
  if (!canAccess(actor, 'bags', 'full')) return noAccess(actor, 'full');
  const state = getState();
  const bag = (state.bags || []).find((b) => b.id === bagId);
  if (!bag) return { ok: false, error: 'Bag not found.' };
  const { value, error } = validateBagInput(input, state.bags || [], bagId);
  if (error) return { ok: false, error };

  const updated = { ...bag, ...value, updatedAt: nowIso() };
  const log = makeAuditLog({
    targetId: bag.id,
    type: 'bag',
    action: 'Bag updated',
    detail: `${updated.bagName} (${bagId}) details were updated by ${actorName(actor)}.`,
    actorName: actorName(actor),
  });

  mutate((s) => ({
    ...s,
    bags: (s.bags || []).map((b) => (b.id === bagId ? updated : b)),
    bagAuditLogs: withAudit(s, log),
  }));

  fsSet('bags', bagId, updated);
  fsSet('bagAuditLogs', log.id, log);
  return { ok: true, bag: updated };
}

/** Archive a bag. Blocked while parts are still inside. */
export function archiveBag(bagId, actor) {
  if (!canAccess(actor, 'bags', 'full')) return noAccess(actor, 'full');
  const state = getState();
  const bag = (state.bags || []).find((b) => b.id === bagId);
  if (!bag) return { ok: false, error: 'Bag not found.' };
  if (bag.status === 'archived') return { ok: true, bag };

  const activeContents = (state.bagContents || []).filter((c) => c.bagId === bagId && !c.returnedAt);
  if (activeContents.length > 0) {
    return { ok: false, error: 'Remove or transfer all parts before archiving this bag.' };
  }

  const timestamp = nowIso();
  const archived = { ...bag, status: 'archived', archivedAt: timestamp, updatedAt: timestamp };
  const log = makeAuditLog({
    targetId: bag.id,
    type: 'bag',
    action: 'Bag archived',
    detail: `${bag.bagName} (${bagId}) was archived by ${actorName(actor)}. Its QR label is now revoked.`,
    actorName: actorName(actor),
  });

  mutate((s) => ({
    ...s,
    bags: (s.bags || []).map((b) => (b.id === bagId ? archived : b)),
    bagAuditLogs: withAudit(s, log),
  }));

  fsSet('bags', bagId, archived);
  fsSet('bagAuditLogs', log.id, log);
  return { ok: true, bag: archived };
}

/**
 * Permanently delete a bag. Deliberately strict:
 *  - only administrators,
 *  - every part must already be removed or transferred out of the bag,
 *  - the caller must type the bag name exactly (the UI blocks copy/paste).
 * The bag audit history is kept for the audit trail.
 */
export function deleteBag(bagId, confirmation = {}, actor) {
  if (!canAccess(actor, 'bags', 'full')) return noAccess(actor, 'full');
  const state = getState();
  const bag = (state.bags || []).find((b) => b.id === bagId);
  if (!bag) return { ok: false, error: 'Bag not found.' };

  const activeContents = (state.bagContents || []).filter((c) => c.bagId === bagId && !c.returnedAt);
  if (activeContents.length > 0) {
    return { ok: false, error: 'Remove or transfer all parts before deleting this bag.' };
  }

  const typed = String(confirmation?.confirmName ?? '').trim();
  if (!typed) return { ok: false, error: 'Type the bag name to confirm deletion.' };
  if (typed !== bag.bagName) {
    return { ok: false, error: 'The typed name does not match the bag name exactly. Nothing was deleted.' };
  }

  const timestamp = nowIso();
  const log = makeAuditLog({
    targetId: bag.id,
    type: 'bag',
    action: 'Bag deleted permanently',
    detail: `${bag.bagName} (${bagId}) was permanently deleted by ${actorName(actor)}. Its QR label no longer verifies.`,
    actorName: actorName(actor),
  });
  const contentIds = (state.bagContents || []).filter((c) => c.bagId === bagId).map((c) => c.id);

  mutate((s) => ({
    ...s,
    bags: (s.bags || []).filter((b) => b.id !== bagId),
    bagContents: (s.bagContents || []).filter((c) => c.bagId !== bagId),
    bagAuditLogs: withAudit(s, log),
  }));

  fsDelete('bags', bagId);
  contentIds.forEach((id) => fsDelete('bagContents', id));
  fsSet('bagAuditLogs', log.id, log);
  return { ok: true, bag };
}

/** Rotate the bag QR salt. Old labels stop verifying immediately. */
export function reissueBagQr(bagId, actor) {
  if (!canAccess(actor, 'bags', 'full')) return noAccess(actor, 'full');
  const state = getState();
  const bag = (state.bags || []).find((b) => b.id === bagId);
  if (!bag) return { ok: false, error: 'Bag not found.' };
  if (bag.status === 'archived') return { ok: false, error: 'Restore the bag before reissuing its QR label.' };

  const qrSalt = generateUniqueSalt('bag', collectIssuedBagSalts(state));
  const updated = { ...bag, qrSalt, updatedAt: nowIso() };
  updated.signature = signBag(updated);
  updated.sealId = bagSealId(updated);

  const log = makeAuditLog({
    targetId: bag.id,
    type: 'bag',
    action: 'Bag QR reissued',
    detail: `QR label for ${bag.bagName} (${bagId}) was reissued. Earlier labels no longer verify.`,
    actorName: actorName(actor),
  });

  mutate((s) => ({
    ...s,
    bags: (s.bags || []).map((b) => (b.id === bagId ? updated : b)),
    bagAuditLogs: withAudit(s, log),
  }));

  fsSet('bags', bagId, updated);
  fsSet('bagAuditLogs', log.id, log);
  return { ok: true, bag: updated };
}

/* ------------------------------------------------------------------ reads */

export function getBag(bagId) {
  return (getState().bags || []).find((b) => b.id === bagId) || null;
}

export function listBags() {
  return [...(getState().bags || [])].sort((a, b) =>
    String(b.registrationDate || '').localeCompare(String(a.registrationDate || '')),
  );
}

export function getBagContents(bagId) {
  return (getState().bagContents || [])
    .filter((c) => c.bagId === bagId && !c.returnedAt)
    .sort((a, b) => String(a.allocatedAt || '').localeCompare(String(b.allocatedAt || '')));
}

export function getBagAuditLogs(bagId, limit = 100) {
  return (getState().bagAuditLogs || [])
    .filter((l) => l.targetId === bagId)
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .slice(0, limit);
}

/** Compute the live weight summary for a bag (uses current contents). */
export function getBagWeightSummary(bagId, stateOverride = null) {
  const state = stateOverride || getState();
  const bag = (state.bags || []).find((b) => b.id === bagId);
  if (!bag) return null;
  const contents = (state.bagContents || []).filter((c) => c.bagId === bagId && !c.returnedAt);
  const summary = calculateBagWeight({ bag, contents, inventory: state.inventory || [] });
  return { ...summary, bagId, bagName: bag.bagName };
}

/* -------------------------------------------------------------- allocation */

function recalcSummary(state, bagId) {
  const bag = (state.bags || []).find((b) => b.id === bagId);
  if (!bag) return null;
  const contents = (state.bagContents || []).filter((c) => c.bagId === bagId && !c.returnedAt);
  return calculateBagWeight({ bag, contents, inventory: state.inventory || [] });
}

/**
 * Assign an inventory part to a bag.
 *
 * - Individual items: one unit only, blocked if already inside any bag.
 * - Bulk items: quantity is limited by available stock. Scanning the same part
 *   again into the same bag increases its quantity when stock allows.
 * - Missing part weights are allowed, but flagged as incomplete.
 */
export function allocatePartToBag({ bagId, itemId, quantity = 1, unit = null }, actor) {
  if (!canAccess(actor, 'bags', 'entry')) return noAccess(actor, 'entry');
  const state = getState();
  const bag = (state.bags || []).find((b) => b.id === bagId);
  if (!bag) return { ok: false, error: 'Bag not found.' };
  if (bag.status !== 'active') return { ok: false, error: 'This bag is archived. Restore it before adding parts.' };

  const item = (state.inventory || []).find((i) => i.id === itemId);
  if (!item) return { ok: false, error: 'Inventory item not found.' };
  if (item.archived) return { ok: false, error: `${item.name} is archived. Restore it before adding it to a bag.` };

  const trackingType = item.trackingType === 'individual' ? 'individual' : 'bulk';
  const requested = trackingType === 'individual' ? 1 : Math.max(1, Math.floor(Number(quantity) || 1));
  const activeContents = state.bagContents || [];
  const sameBagRow = activeContents.find((c) => c.bagId === bagId && c.itemId === itemId && !c.returnedAt);

  if (trackingType === 'individual') {
    if (sameBagRow) {
      return {
        ok: false,
        duplicate: true,
        error: `${item.name} (${item.itemCode}) is already inside ${bag.bagName}.`,
      };
    }
    const otherBagRow = activeContents.find((c) => c.itemId === itemId && !c.returnedAt && c.bagId !== bagId);
    if (otherBagRow) {
      const otherBag = (state.bags || []).find((b) => b.id === otherBagRow.bagId);
      return {
        ok: false,
        duplicate: true,
        error: `${item.name} is already assigned to ${otherBag?.bagName || 'another bag'}. Remove it there first.`,
      };
    }
  } else {
    if (sameBagRow) {
      if (item.quantityAvailable < requested) {
        return {
          ok: false,
          duplicate: true,
          error: `Only ${item.quantityAvailable} ${item.unit || 'pcs'} of ${item.name} are available.`,
        };
      }
      const nextQty = Number(sameBagRow.quantity || 0) + requested;
      const timestamp = nowIso();
      const updatedRow = { ...sameBagRow, quantity: nextQty, updatedAt: timestamp };
      const nextItem = {
        ...item,
        quantityAvailable: Math.max(0, Number(item.quantityAvailable || 0) - requested),
        updatedAt: timestamp,
      };
      const log = makeAuditLog({
        targetId: bagId,
        type: 'allocation',
        action: 'Part quantity increased',
        detail: `${item.name} (${item.itemCode}) quantity in ${bag.bagName} increased by ${requested} to ${nextQty}.`,
        actorName: actorName(actor),
      });
      let summary = null;
      mutate((s) => {
        const bagContents = (s.bagContents || []).map((c) => (c.id === sameBagRow.id ? updatedRow : c));
        const inventory = (s.inventory || []).map((i) => (i.id === item.id ? nextItem : i));
        summary = recalcSummary({ ...s, bagContents, inventory }, bagId);
        return {
          ...s,
          bagContents,
          inventory,
          bags: (s.bags || []).map((b) =>
            b.id === bagId
              ? { ...b, contentsWeight: summary.contentsWeight, grossWeight: summary.grossWeight, updatedAt: timestamp }
              : b,
          ),
          bagAuditLogs: withAudit(s, log),
        };
      });
      fsSet('bagContents', updatedRow.id, updatedRow);
      fsSet('inventory', item.id, nextItem);
      fsUpdate('bags', bagId, {
        contentsWeight: summary.contentsWeight,
        grossWeight: summary.grossWeight,
        updatedAt: timestamp,
      });
      fsSet('bagAuditLogs', log.id, log);
      return { ok: true, status: 'merged', content: updatedRow, quantity: nextQty, item, bag };
    }
  }

  if (item.quantityAvailable < requested) {
    return { ok: false, error: `Only ${item.quantityAvailable} ${item.unit || 'pcs'} of ${item.name} are available in stock.` };
  }

  const timestamp = nowIso();
  const unitWeight = hasPartWeight(item.weight) ? Number(item.weight) : null;
  const unitWeightUnit = normalizeWeightUnit(item.weightUnit);
  const qrUnit = trackingType === 'bulk' && unit ? unit : null;
  let partQrPayload = '';
  let partQrSeal = '';
  try {
    partQrPayload = qrPayload(item, qrUnit);
    partQrSeal = sealId(item, qrUnit);
  } catch {
    partQrPayload = '';
    partQrSeal = '';
  }

  const content = {
    id: uid('bagcnt'),
    bagId,
    bagName: bag.bagName,
    itemId: item.id,
    partNumber: item.itemCode || '',
    partName: item.name || '',
    partQrPayload,
    partQrSeal,
    unitWeight,
    unitWeightUnit,
    weight: unitWeight,
    quantity: requested,
    trackingType,
    unit: item.unit || (trackingType === 'individual' ? 'unit' : 'pcs'),
    allocatedAt: timestamp,
    allocatedBy: actorName(actor),
    returnedAt: null,
  };
  const missingWeight = unitWeight === null;
  const log = makeAuditLog({
    targetId: bagId,
    type: 'allocation',
    action: 'Part allocated to bag',
    detail: `${requested} x ${item.name} (${item.itemCode}) allocated to ${bag.bagName}.${missingWeight ? ' Weight not recorded.' : ''}`,
    actorName: actorName(actor),
  });
  const nextItem = {
    ...item,
    quantityAvailable: Math.max(0, Number(item.quantityAvailable || 0) - requested),
    updatedAt: timestamp,
  };

  let summary = null;
  mutate((s) => {
    const bagContents = [...(s.bagContents || []), content];
    const inventory = (s.inventory || []).map((i) => (i.id === item.id ? nextItem : i));
    summary = recalcSummary({ ...s, bagContents, inventory }, bagId);
    return {
      ...s,
      bagContents,
      inventory,
      bags: (s.bags || []).map((b) =>
        b.id === bagId
          ? { ...b, contentsWeight: summary.contentsWeight, grossWeight: summary.grossWeight, updatedAt: timestamp }
          : b,
      ),
      bagAuditLogs: withAudit(s, log),
    };
  });

  fsSet('bagContents', content.id, content);
  fsSet('inventory', item.id, nextItem);
  fsUpdate('bags', bagId, {
    contentsWeight: summary.contentsWeight,
    grossWeight: summary.grossWeight,
    updatedAt: timestamp,
  });
  fsSet('bagAuditLogs', log.id, log);

  return { ok: true, status: 'allocated', content, quantity: requested, item, bag, missingWeight };
}

/** Remove a part (or some of its quantity) from a bag and restore stock. */
export function removeBagContent(contentId, actor, removeQty = null) {
  if (!canAccess(actor, 'bags', 'entry')) return noAccess(actor, 'entry');
  const state = getState();
  const content = (state.bagContents || []).find((c) => c.id === contentId && !c.returnedAt);
  if (!content) return { ok: false, error: 'Bag content not found or already removed.' };

  const bag = (state.bags || []).find((b) => b.id === content.bagId);
  const qty = Math.max(1, Math.floor(Number(removeQty) || Number(content.quantity) || 1));
  const removeAll = qty >= Number(content.quantity || 0);
  const timestamp = nowIso();
  const inventoryItem = (state.inventory || []).find((i) => i.id === content.itemId);
  const restoredQty = Math.min(qty, Number(content.quantity || 0));

  const nextItem = inventoryItem
    ? {
      ...inventoryItem,
      quantityAvailable: Math.min(
        Number(inventoryItem.quantityTotal ?? Number(inventoryItem.quantityAvailable) + restoredQty),
        Number(inventoryItem.quantityAvailable || 0) + restoredQty,
      ),
      updatedAt: timestamp,
    }
    : null;

  const updatedRow = removeAll
    ? { ...content, returnedAt: timestamp, removedBy: actorName(actor) }
    : { ...content, quantity: Number(content.quantity) - restoredQty, updatedAt: timestamp };

  const log = makeAuditLog({
    targetId: content.bagId,
    type: 'removal',
    action: removeAll ? 'Part removed from bag' : 'Part quantity removed from bag',
    detail: `${restoredQty} x ${content.partName} (${content.partNumber}) removed from ${bag?.bagName || content.bagId} by ${actorName(actor)}.`,
    actorName: actorName(actor),
  });

  mutate((s) => {
    const bagContents = (s.bagContents || []).map((c) => (c.id === contentId ? updatedRow : c));
    const inventory = nextItem ? (s.inventory || []).map((i) => (i.id === nextItem.id ? nextItem : i)) : s.inventory;
    const summary = recalcSummary({ ...s, bagContents, inventory }, content.bagId);
    return {
      ...s,
      bagContents,
      inventory,
      bags: summary
        ? (s.bags || []).map((b) =>
          b.id === content.bagId
            ? { ...b, contentsWeight: summary.contentsWeight, grossWeight: summary.grossWeight, updatedAt: timestamp }
            : b,
        )
        : s.bags,
      bagAuditLogs: withAudit(s, log),
    };
  });

  fsSet('bagContents', contentId, updatedRow);
  if (nextItem) fsSet('inventory', nextItem.id, nextItem);
  fsSet('bagAuditLogs', log.id, log);
  if (bag) {
    const fresh = getBag(content.bagId);
    const freshContents = getBagContents(content.bagId);
    const summary = calculateBagWeight({ bag: fresh || bag, contents: freshContents, inventory: getState().inventory || [] });
    fsUpdate('bags', content.bagId, {
      contentsWeight: summary.contentsWeight,
      grossWeight: summary.grossWeight,
      updatedAt: timestamp,
    });
  }

  return { ok: true, removed: restoredQty, content: updatedRow };
}

/** Move a part (all or part of its quantity) from one bag to another. */
export function transferBagContent(contentId, toBagId, actor) {
  if (!canAccess(actor, 'bags', 'entry')) return noAccess(actor, 'entry');
  const state = getState();
  const content = (state.bagContents || []).find((c) => c.id === contentId && !c.returnedAt);
  if (!content) return { ok: false, error: 'Bag content not found.' };
  if (content.bagId === toBagId) return { ok: false, error: 'Choose a different destination bag.' };
  const targetBag = (state.bags || []).find((b) => b.id === toBagId);
  if (!targetBag) return { ok: false, error: 'Destination bag not found.' };
  if (targetBag.status !== 'active') return { ok: false, error: 'Destination bag is archived.' };

  const qty = Math.max(1, Math.floor(Number(content.quantity) || 1));
  if (content.trackingType === 'individual') {
    const duplicate = (state.bagContents || []).find(
      (c) => c.bagId === toBagId && c.itemId === content.itemId && !c.returnedAt,
    );
    if (duplicate) return { ok: false, error: `${content.partName} is already inside ${targetBag.bagName}.` };
  }

  const timestamp = nowIso();
  const existingTarget = (state.bagContents || []).find(
    (c) => c.bagId === toBagId && c.itemId === content.itemId && !c.returnedAt,
  );
  const newRow = {
    ...content,
    id: uid('bagcnt'),
    bagId: toBagId,
    bagName: targetBag.bagName,
    quantity: qty,
    allocatedAt: timestamp,
    allocatedBy: actorName(actor),
    returnedAt: null,
    transferredFromBagId: content.bagId,
  };
  const sourceRow = { ...content, returnedAt: timestamp, transferredToBagId: toBagId, removedBy: actorName(actor) };

  const logs = [
    makeAuditLog({
      targetId: content.bagId,
      type: 'transfer',
      action: 'Part transferred out',
      detail: `${qty} x ${content.partName} transferred from ${content.bagName || content.bagId} to ${targetBag.bagName} by ${actorName(actor)}.`,
      actorName: actorName(actor),
    }),
    makeAuditLog({
      targetId: toBagId,
      type: 'transfer',
      action: 'Part transferred in',
      detail: `${qty} x ${content.partName} transferred from ${content.bagName || content.bagId} by ${actorName(actor)}.`,
      actorName: actorName(actor),
    }),
  ];

  let summaries = {};
  mutate((s) => {
    let bagContents = (s.bagContents || []).map((c) => (c.id === contentId ? sourceRow : c));
    if (existingTarget) {
      bagContents = bagContents.map((c) =>
        c.id === existingTarget.id ? { ...c, quantity: Number(c.quantity) + qty, updatedAt: timestamp } : c,
      );
      fsSet('bagContents', existingTarget.id, { ...existingTarget, quantity: Number(existingTarget.quantity) + qty, updatedAt: timestamp });
    } else {
      bagContents = [...bagContents, newRow];
      fsSet('bagContents', newRow.id, newRow);
    }
    summaries = {
      [content.bagId]: recalcSummary({ ...s, bagContents }, content.bagId),
      [toBagId]: recalcSummary({ ...s, bagContents }, toBagId),
    };
    return {
      ...s,
      bagContents,
      bags: (s.bags || []).map((b) => {
        const sum = summaries[b.id];
        return sum ? { ...b, contentsWeight: sum.contentsWeight, grossWeight: sum.grossWeight, updatedAt: timestamp } : b;
      }),
      bagAuditLogs: [...logs, ...(s.bagAuditLogs || [])].slice(0, 500),
    };
  });

  fsSet('bagContents', contentId, sourceRow);
  logs.forEach((log) => fsSet('bagAuditLogs', log.id, log));
  if (summaries[content.bagId]) {
    fsUpdate('bags', content.bagId, {
      contentsWeight: summaries[content.bagId].contentsWeight,
      grossWeight: summaries[content.bagId].grossWeight,
      updatedAt: timestamp,
    });
  }
  if (summaries[toBagId]) {
    fsUpdate('bags', toBagId, {
      contentsWeight: summaries[toBagId].contentsWeight,
      grossWeight: summaries[toBagId].grossWeight,
      updatedAt: timestamp,
    });
  }

  return { ok: true, fromBagId: content.bagId, toBagId, quantity: qty };
}

/** Data snapshot used by the PDF report. */
export function exportBagForPdf(bagId) {
  const state = getState();
  const bag = (state.bags || []).find((b) => b.id === bagId);
  if (!bag) return null;
  const contents = (state.bagContents || [])
    .filter((c) => c.bagId === bagId && !c.returnedAt)
    .sort((a, b) => String(a.allocatedAt || '').localeCompare(String(b.allocatedAt || '')));
  const summary = calculateBagWeight({ bag, contents, inventory: state.inventory || [] });
  return {
    bag,
    contents,
    inventory: state.inventory || [],
    summary,
    generatedAt: nowIso(),
  };
}
