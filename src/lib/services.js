import { getState, mutate } from './store';
import { allocationStatus, activeAllocationsFor } from './metrics';
import { fsDelete, fsSet, fsSetSettings, fsUpdate } from './firestoreSync';
import {
  generateUniqueSalt,
  memberCardSalt,
  memberSealId,
  sealId,
  signItem,
  signMemberCard,
} from './qr';
import { uid } from './utils';
import { DEMO_PASSWORD } from './seed';
import {
  ADMIN_MODULES,
  ACCESS_LEVELS,
  accessDeniedMessage,
  canAccess,
  canAnyAccess,
  normalizePermissions,
} from './permissions';
import { deleteItemImage } from './itemImages';

/** Collect all QR salts ever issued in memory to guarantee lifetime uniqueness. */
function collectIssuedSalts(state) {
  const used = new Set();
  (state.inventory || []).forEach((i) => i.qrSalt && used.add(i.qrSalt));
  (state.deletedItems || []).forEach((d) => d.qrSalt && used.add(d.qrSalt));
  (state.users || []).forEach((u) => u.idCardSalt && used.add(u.idCardSalt));
  (state.canceledIdCards || []).forEach((c) => c.salt && used.add(c.salt));
  (state.qrRegistry || []).forEach((r) => r.salt && used.add(r.salt));
  return used;
}

function addQrRegistryEntry(state, entry) {
  const record = {
    id: uid('qrr'),
    issuedAt: nowIso(),
    ...entry,
  };
  fsSet('qrRegistry', record.id, record);
  return [record, ...(state.qrRegistry || [])];
}

/**
 * Service layer. Every function validates input, updates local reactive state
 * optimistically, and persists changes to Firestore when connected.
 */

const nowIso = () => new Date().toISOString();

// Permission helpers for delegated staff access.
function noAccess(actor, modules, level) {
  const target = Array.isArray(modules) ? modules[0] : modules;
  return { ok: false, error: accessDeniedMessage(actor, target, level) };
}

function actorName(actor) {
  return actor?.name || 'System';
}

function addLog(state, entry) {
  const log = {
    id: uid('log'),
    createdAt: nowIso(),
    ...entry,
  };
  fsSet('logs', log.id, log);
  return [log, ...state.logs].slice(0, 400);
}

function addNotification(state, entry) {
  const notif = {
    id: uid('ntf'),
    createdAt: nowIso(),
    read: false,
    type: 'info',
    link: '',
    ...entry,
  };
  fsSet('notifications', notif.id, notif);
  return [notif, ...state.notifications];
}

// ------------------------------------------------------------------ auth
export function recordLogin(user) {
  if (!user) return;
  mutate((s) => ({
    ...s,
    logs: addLog(s, {
      type: 'auth',
      action: 'Signed in',
      detail: `${user.name} signed in as ${user.role === 'admin' ? 'administrator' : 'participant'}.`,
      actorName: user.name,
    }),
  }));
}

export function authenticate(email, password) {
  const state = getState();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const user = state.users.find((u) => u.email.toLowerCase() === cleanEmail);
  if (!user) return { ok: false, error: 'No account found with that email address.' };
  if (user.password !== password) return { ok: false, error: 'Incorrect password. Please try again.' };
  if (user.approvalStatus === 'pending') return { ok: false, error: 'Your account is awaiting admin approval.' };
  if (user.approvalStatus === 'rejected') return { ok: false, error: 'Your account request was declined by the admin.' };
  if (!user.active) return { ok: false, error: 'This account has been deactivated. Contact your team admin.' };
  recordLogin(user);
  return { ok: true, user };
}

export function recordLogout(user) {
  if (!user) return;
  mutate((s) => ({
    ...s,
    logs: addLog(s, {
      type: 'auth',
      action: 'Signed out',
      detail: `${user.name} signed out.`,
      actorName: user.name,
    }),
  }));
}

// ------------------------------------------------------------- inventory
function nextItemCode(state) {
  const max = state.inventory.reduce((m, it) => {
    const n = Number(String(it.itemCode || '').replace(/\D/g, ''));
    return Number.isFinite(n) ? Math.max(m, n) : m;
  }, 1000);
  return `RV-${max + 1}`;
}

/** Next free team member ID, e.g. RV-053. Allocated by the system only. */
function nextMemberId(state, excludeId = null) {
  const codes = state.users
    .filter((u) => u.id !== excludeId)
    .map((u) => String(u.rollNo || '').trim())
    .filter(Boolean);
  let max = 99;
  codes.forEach((code) => {
    const m = /^RV-(\d+)$/i.exec(code);
    if (m) max = Math.max(max, Number(m[1]));
  });
  const used = new Set(codes.map((c) => c.toLowerCase()));
  let n = max + 1;
  while (used.has(`rv-${n}`) || used.has(`rv-${String(n).padStart(3, '0')}`)) n += 1;
  return `RV-${String(n).padStart(3, '0')}`;
}

export function createItem(input, actor) {
  if (!canAccess(actor, 'inventory', 'entry')) return noAccess(actor, 'inventory', 'entry');
  const name = String(input.name || '').trim();
  const category = String(input.category || '').trim();
  if (name.length < 2) return { ok: false, error: 'Item name is required.' };
  if (!category) return { ok: false, error: 'Please choose or enter a category.' };

  // Part number / item code: optional override; auto-generated when left blank.
  const stateNow = getState();
  const requestedCode = String(input.itemCode || '').trim();
  if (requestedCode) {
    if (requestedCode.length > 40) return { ok: false, error: 'Keep the part number under 40 characters.' };
    if (requestedCode.includes('|')) return { ok: false, error: 'The part number cannot contain the | character.' };
    if (stateNow.inventory.some((i) => String(i.itemCode || '').toLowerCase() === requestedCode.toLowerCase())) {
      return { ok: false, error: `An item with part number ${requestedCode} already exists.` };
    }
  }

  // Product weight is mandatory for every new inventory item.
  const rawWeight = input.weight;
  const weightValue = Number(rawWeight);
  if (
    rawWeight === '' ||
    rawWeight === null ||
    rawWeight === undefined ||
    !Number.isFinite(weightValue) ||
    weightValue <= 0
  ) {
    return { ok: false, error: 'Product weight is required and must be more than 0.' };
  }
  const weightUnit = input.weightUnit === 'kg' ? 'kg' : 'g';

  const trackingType = input.trackingType === 'individual' ? 'individual' : 'bulk';
  const total = trackingType === 'individual' ? 1 : Math.max(1, Math.floor(Number(input.quantityTotal) || 0));
  if (trackingType === 'bulk' && (!Number.isFinite(Number(input.quantityTotal)) || Number(input.quantityTotal) < 1)) {
    return { ok: false, error: 'Quantity must be at least 1.' };
  }
  const minStock = Math.max(0, Math.floor(Number(input.minStock) || 0));
  let created = null;
  mutate((s) => {
    const usedSalts = collectIssuedSalts(s);
    const qrSalt = generateUniqueSalt('salt', usedSalts);
    const itemCode = requestedCode || nextItemCode(s);
    created = {
      id: uid('itm'),
      itemCode,
      name,
      category,
      trackingType,
      quantityTotal: total,
      quantityAvailable: total,
      minStock,
      location: String(input.location || '').trim() || 'Unassigned',
      condition: input.condition || 'new',
      unit: String(input.unit || '').trim() || (trackingType === 'individual' ? 'unit' : 'pcs'),
      description: String(input.description || '').trim(),
      weight: weightValue,
      weightUnit,
      imageUrl: String(input.imageUrl || '').trim(),
      imagePath: String(input.imagePath || '').trim(),
      qrSalt,
      archived: false,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    const qrRegistry = addQrRegistryEntry(s, {
      type: 'item',
      targetId: created.id,
      itemCode,
      salt: qrSalt,
      signature: signItem(created),
      sealId: sealId(created),
    });
    return {
      ...s,
      inventory: [created, ...s.inventory],
      qrRegistry,
      logs: addLog(s, {
        type: 'inventory',
        action: 'Item added',
        detail: `${total} × ${name} (${created.itemCode}) added to inventory.`,
        actorName: actorName(actor),
      }),
      notifications: addNotification(s, {
        audience: 'admin',
        title: 'Inventory item added',
        body: `${name} (${created.itemCode}) is now tracked in RoboVault.`,
        type: 'success',
        link: '/admin/inventory',
      }),
    };
  });
  if (created) fsSet('inventory', created.id, created);
  return { ok: true, item: created };
}

/**
 * Damage / remove one unit of stock from inventory.
 *  - Bulk items: quantity goes down by 1. The item is removed when the last unit goes.
 *  - Individual assets: the item is removed from inventory (its QR is revoked).
 * A reason is required and written to the activity log.
 */
export function damageRemoveItem(itemId, reason, actor) {
  if (!canAccess(actor, 'inventory', 'full')) return noAccess(actor, 'inventory', 'full');
  const state = getState();
  const item = state.inventory.find((i) => i.id === itemId);
  if (!item) return { ok: false, error: 'Item not found.' };
  const cleanReason = String(reason || '').trim();
  if (cleanReason.length < 3) {
    return { ok: false, error: 'Enter a reason for the damage or removal (at least 3 characters).' };
  }
  if (cleanReason.length > 300) return { ok: false, error: 'Keep the reason under 300 characters.' };
  const timestamp = nowIso();
  const actorLabel = actorName(actor);
  const isBulk = item.trackingType === 'bulk';
  const total = Math.max(0, Number(item.quantityTotal) || 0);
  const available = Math.max(0, Number(item.quantityAvailable) || 0);
  const unitLabel = item.unit || 'unit';

  if (isBulk && total > 1) {
    if (available < 1) {
      return {
        ok: false,
        error: `No free units of ${item.name} are left. ${total - available} ${unitLabel} are allocated — process those returns first.`,
      };
    }
    const nextTotal = total - 1;
    const nextAvailable = Math.max(0, available - 1);
    const patch = { quantityTotal: nextTotal, quantityAvailable: nextAvailable, updatedAt: timestamp };
    fsUpdate('inventory', itemId, patch);
    mutate((s) => ({
      ...s,
      inventory: s.inventory.map((it) => (it.id === itemId ? { ...it, ...patch } : it)),
      logs: addLog(s, {
        type: 'inventory',
        action: 'Damage / remove',
        detail: `1 ${unitLabel} of ${item.name} (${item.itemCode}) was removed from stock. Quantity ${total} → ${nextTotal}. Reason: ${cleanReason}`,
        actorName: actorLabel,
      }),
    }));
    return { ok: true, mode: 'reduced', item: { ...item, ...patch }, remaining: nextTotal };
  }

  // Last unit of a bulk item, or an individual asset: remove the item itself.
  const active = activeAllocationsFor(state.allocations, { itemId });
  if (active.length > 0) {
    const units = active.reduce((sum, a) => sum + a.quantity, 0);
    return {
      ok: false,
      error: `${units} ${unitLabel} of ${item.name} are still allocated. Process those returns before removing it.`,
    };
  }
  const tombstone = {
    id: uid('del'),
    itemId: item.id,
    itemCode: item.itemCode || '',
    itemName: item.name,
    category: item.category || '',
    qrSalt: item.qrSalt || '',
    signature: signItem(item),
    sealId: sealId(item),
    deletedAt: timestamp,
    deletedBy: actorLabel,
    deleteReason: cleanReason,
  };
  fsSet('deletedItems', tombstone.id, tombstone);
  fsDelete('inventory', itemId);
  if (item.imagePath) deleteItemImage(item.imagePath);
  mutate((s) => ({
    ...s,
    inventory: s.inventory.filter((it) => it.id !== itemId),
    deletedItems: [tombstone, ...(s.deletedItems || [])],
    logs: addLog(s, {
      type: 'inventory',
      action: 'Damage / remove',
      detail: `${item.name} (${item.itemCode}) was removed from inventory. Reason: ${cleanReason}`,
      actorName: actorLabel,
    }),
  }));
  return { ok: true, mode: 'removed', item, tombstone };
}

export function updateItem(itemId, input, actor) {
  if (!canAccess(actor, 'inventory', 'full')) return noAccess(actor, 'inventory', 'full');
  const state = getState();
  const item = state.inventory.find((i) => i.id === itemId);
  if (!item) return { ok: false, error: 'Item not found.' };
  const name = String(input.name ?? item.name).trim();
  const category = String(input.category ?? item.category).trim();
  if (name.length < 2) return { ok: false, error: 'Item name is required.' };
  if (!category) return { ok: false, error: 'Category is required.' };

  const allocated = item.quantityTotal - item.quantityAvailable;
  const trackingType = input.trackingType === 'individual' ? 'individual' : input.trackingType === 'bulk' ? 'bulk' : item.trackingType;
  let total = trackingType === 'individual' ? 1 : Math.floor(Number(input.quantityTotal ?? item.quantityTotal) || 0);
  if (trackingType === 'bulk' && total < 1) return { ok: false, error: 'Quantity must be at least 1.' };
  if (total < allocated) {
    return { ok: false, error: `${allocated} unit(s) are currently allocated. Total cannot be lower than allocated stock.` };
  }
  if (trackingType === 'individual' && allocated > 1) {
    return { ok: false, error: 'Cannot switch to individual tracking while more than one unit is allocated.' };
  }
  const minStock = Math.max(0, Math.floor(Number(input.minStock ?? item.minStock) || 0));

  // Weight is optional when editing legacy items, but must be valid when provided.
  let weight = item.weight;
  let weightUnit = item.weightUnit === 'kg' ? 'kg' : 'g';
  if (input.weight !== undefined && input.weight !== null && String(input.weight).trim() !== '') {
    const w = Number(input.weight);
    if (!Number.isFinite(w) || w <= 0) return { ok: false, error: 'Product weight must be more than 0.' };
    weight = w;
  }
  if (input.weightUnit !== undefined) weightUnit = input.weightUnit === 'kg' ? 'kg' : 'g';

  mutate((s) => {
    const updatedItem = {
      ...item,
      name,
      category,
      trackingType,
      quantityTotal: total,
      quantityAvailable: Math.max(0, total - allocated),
      minStock,
      location: String(input.location ?? item.location).trim() || 'Unassigned',
      condition: input.condition ?? item.condition,
      unit: String(input.unit ?? item.unit).trim() || (trackingType === 'individual' ? 'unit' : 'pcs'),
      description: String(input.description ?? item.description).trim(),
      ...(weight !== undefined && weight !== null ? { weight } : {}),
      weightUnit,
      ...(input.imageUrl !== undefined ? { imageUrl: String(input.imageUrl || '').trim() } : {}),
      ...(input.imagePath !== undefined ? { imagePath: String(input.imagePath || '').trim() } : {}),
      updatedAt: nowIso(),
    };
    fsSet('inventory', itemId, updatedItem);
    const next = s.inventory.map((it) => (it.id === itemId ? updatedItem : it));
    s.allocations.filter((a) => a.itemId === itemId).forEach((a) => fsUpdate('allocations', a.id, { itemName: name }));
    s.returnRequests.filter((r) => r.itemId === itemId).forEach((r) => fsUpdate('returnRequests', r.id, { itemName: name }));
    return {
      ...s,
      inventory: next,
      allocations: s.allocations.map((a) => (a.itemId === itemId ? { ...a, itemName: name } : a)),
      returnRequests: s.returnRequests.map((r) => (r.itemId === itemId ? { ...r, itemName: name } : r)),
      logs: addLog(s, {
        type: 'inventory',
        action: 'Item updated',
        detail: `${name} (${item.itemCode}) details were updated.`,
        actorName: actorName(actor),
      }),
    };
  });
  return { ok: true };
}

export function archiveItem(itemId, actor) {
  if (!canAccess(actor, 'inventory', 'full')) return noAccess(actor, 'inventory', 'full');
  const state = getState();
  const item = state.inventory.find((i) => i.id === itemId);
  if (!item) return { ok: false, error: 'Item not found.' };
  if (item.archived) return { ok: true };
  const active = activeAllocationsFor(state.allocations, { itemId });
  if (active.length > 0) {
    return { ok: false, error: `${active.reduce((s, a) => s + a.quantity, 0)} unit(s) are still allocated. Process returns before archiving.` };
  }
  const timestamp = nowIso();
  fsUpdate('inventory', itemId, { archived: true, updatedAt: timestamp });
  mutate((s) => ({
    ...s,
    inventory: s.inventory.map((it) => (it.id === itemId ? { ...it, archived: true, updatedAt: timestamp } : it)),
    logs: addLog(s, {
      type: 'inventory',
      action: 'Item archived',
      detail: `${item.name} (${item.itemCode}) was archived.`,
      actorName: actorName(actor),
    }),
  }));
  return { ok: true };
}

export function restoreItem(itemId, actor) {
  if (!canAccess(actor, 'inventory', 'full')) return noAccess(actor, 'inventory', 'full');
  const item = getState().inventory.find((i) => i.id === itemId);
  if (!item) return { ok: false, error: 'Item not found.' };
  const timestamp = nowIso();
  fsUpdate('inventory', itemId, { archived: false, updatedAt: timestamp });
  mutate((s) => ({
    ...s,
    inventory: s.inventory.map((it) => (it.id === itemId ? { ...it, archived: false, updatedAt: timestamp } : it)),
    logs: addLog(s, {
      type: 'inventory',
      action: 'Item restored',
      detail: `${item.name} (${item.itemCode}) was restored to active inventory.`,
      actorName: actorName(actor),
    }),
  }));
  return { ok: true };
}

/**
 * Rotate an item's QR salt. Every sticker printed before this call stops
 * verifying; the caller prints and sticks the newly generated label.
 */
export function reissueItemQr(itemId, actor) {
  if (!canAccess(actor, 'inventory', 'full')) return noAccess(actor, 'inventory', 'full');
  const state = getState();
  const item = state.inventory.find((i) => i.id === itemId);
  if (!item) return { ok: false, error: 'Item not found.' };
  const qrSalt = generateUniqueSalt('salt', collectIssuedSalts(state));
  const updated = { ...item, qrSalt, updatedAt: nowIso() };
  fsSet('inventory', itemId, updated);
  mutate((s) => ({
    ...s,
    inventory: s.inventory.map((it) => (it.id === itemId ? updated : it)),
    qrRegistry: addQrRegistryEntry(s, {
      type: 'item',
      targetId: updated.id,
      itemCode: updated.itemCode,
      salt: qrSalt,
      signature: signItem(updated),
      sealId: sealId(updated),
    }),
    logs: addLog(s, {
      type: 'inventory',
      action: 'QR label reissued',
      detail: `QR label for ${item.name} (${item.itemCode}) was reissued. Earlier stickers no longer verify.`,
      actorName: actorName(actor),
    }),
  }));
  return { ok: true, item: updated };
}

/**
 * Permanently delete an inventory item. Deliberately strict:
 *  - only administrators,
 *  - every allocated unit must already be returned,
 *  - the caller must type the item name exactly (the UI blocks copy/paste).
 * Historical allocations, returns and purchases keep their stored itemName /
 * item snapshot so the audit trail is never broken by a deletion.
 */
export function deleteItem(itemId, confirmation = {}, actor) {
  if (!canAccess(actor, 'inventory', 'full')) return noAccess(actor, 'inventory', 'full');
  const state = getState();
  const item = state.inventory.find((i) => i.id === itemId);
  if (!item) return { ok: false, error: 'Item not found.' };
  const active = activeAllocationsFor(state.allocations, { itemId });
  if (active.length > 0) {
    const units = active.reduce((sum, a) => sum + a.quantity, 0);
    return {
      ok: false,
      error: `${units} ${item.unit} still allocated to ${active.length} recipient${active.length === 1 ? '' : 's'}. Process those returns before deleting ${item.name}.`,
    };
  }
  const typed = String(confirmation?.confirmName ?? '').trim();
  if (!typed) return { ok: false, error: 'Type the item name to confirm deletion.' };
  if (typed !== item.name) {
    return { ok: false, error: 'The typed name does not match the item name exactly. Nothing was deleted.' };
  }
  const deletedAt = nowIso();
  const tombstone = {
    id: uid('del'),
    itemId: item.id,
    itemCode: item.itemCode || '',
    itemName: item.name,
    category: item.category || '',
    qrSalt: item.qrSalt || '',
    signature: signItem(item),
    sealId: sealId(item),
    deletedAt,
    deletedBy: actorName(actor),
  };
  fsSet('deletedItems', tombstone.id, tombstone);
  fsDelete('inventory', itemId);
  if (item.imagePath) deleteItemImage(item.imagePath);
  mutate((s) => ({
    ...s,
    inventory: s.inventory.filter((it) => it.id !== itemId),
    deletedItems: [tombstone, ...(s.deletedItems || [])],
    logs: addLog(s, {
      type: 'inventory',
      action: 'Item deleted',
      detail: `${item.name} (${item.itemCode}) was permanently deleted from inventory by ${actorName(actor)}.`,
      actorName: actorName(actor),
    }),
  }));
  return { ok: true, item, tombstone };
}

// ------------------------------------------------------------ allocations
/** True when an allocation was made to someone outside the team roster. */
export function isOutsideRecipient(allocation) {
  return allocation?.recipientType === 'external';
}

/**
 * Normalised recipient details for display in Scanner, Allocations, Returns
 * and item details. Works for both team participants and outside members.
 */
export function recipientOf(allocation) {
  if (!allocation) {
    return { type: 'participant', label: 'Team participant', name: 'Unknown', team: '', contact: '', idNumber: '' };
  }
  if (isOutsideRecipient(allocation)) {
    return {
      type: 'external',
      label: 'Outside team',
      name: allocation.externalName || allocation.participantName || 'Outside member',
      team: allocation.externalTeam || '',
      contact: allocation.externalContact || '',
      idNumber: allocation.externalId || '',
    };
  }
  return {
    type: 'participant',
    label: 'Team participant',
    name: allocation.participantName || 'Unknown',
    team: '',
    contact: '',
    idNumber: '',
  };
}

/**
 * Allocate stock to a team participant (by participantId) or to an outside
 * team member (recipientType: 'external' + external: { name, team, contact, idNumber }).
 */
export function allocateItem(
  { itemId, participantId, recipientType, external, quantity, expectedReturnAt, notes },
  actor,
) {
  if (!canAnyAccess(actor, ['scanner', 'allocations'], 'entry')) return noAccess(actor, ['scanner', 'allocations'], 'entry');
  const state = getState();
  const item = state.inventory.find((i) => i.id === itemId);
  if (!item || item.archived) return { ok: false, error: 'Item is not available for allocation.' };

  const outside = recipientType === 'external' || Boolean(external);
  let recipient;
  if (outside) {
    const name = String(external?.name || '').trim();
    const team = String(external?.team || '').trim();
    const contact = String(external?.contact || '').trim();
    const idNumber = String(external?.idNumber || '').trim();
    if (name.length < 2) return { ok: false, error: 'Enter the outside member’s full name.' };
    if (name.length > 80) return { ok: false, error: 'Keep the outside member’s name under 80 characters.' };
    if (team.length < 2) return { ok: false, error: 'Enter their team, college or organisation.' };
    if (team.length > 80) return { ok: false, error: 'Keep the team or organisation under 80 characters.' };
    if (contact.length < 5 || !/[0-9@]/.test(contact)) {
      return { ok: false, error: 'Enter a valid phone number or email so the item can be traced back.' };
    }
    if (contact.length > 80) return { ok: false, error: 'Keep the contact under 80 characters.' };
    if (idNumber.length > 40) return { ok: false, error: 'Keep the ID / roll number under 40 characters.' };
    recipient = { external: true, name, team, contact, idNumber, participantId: null };
  } else {
    const participant = state.users.find((u) => u.id === participantId && u.role === 'participant');
    if (!participant) return { ok: false, error: 'Select a participant.' };
    if (!participant.active) return { ok: false, error: 'This participant account is deactivated.' };
    recipient = { external: false, name: participant.name, participantId: participant.id };
  }

  const qty = Math.floor(Number(quantity) || 0);
  if (qty < 1) return { ok: false, error: 'Quantity must be at least 1.' };
  if (qty > item.quantityAvailable) {
    return { ok: false, error: `Only ${item.quantityAvailable} ${item.unit} available in stock.` };
  }
  if (!expectedReturnAt || Number.isNaN(new Date(expectedReturnAt).getTime())) {
    return { ok: false, error: 'Choose an expected return date.' };
  }
  const due = new Date(expectedReturnAt);
  due.setHours(17, 0, 0, 0);
  const created = {
    id: uid('alc'),
    itemId: item.id,
    itemName: item.name,
    recipientType: recipient.external ? 'external' : 'participant',
    participantId: recipient.participantId,
    participantName: recipient.name,
    ...(recipient.external
      ? {
        externalName: recipient.name,
        externalTeam: recipient.team,
        externalContact: recipient.contact,
        externalId: recipient.idNumber,
      }
      : {}),
    quantity: qty,
    allocatedAt: nowIso(),
    expectedReturnAt: due.toISOString(),
    returnedAt: null,
    returnedQuantity: 0,
    allocatedById: actor.id,
    allocatedByName: actorName(actor),
    returnCondition: null,
    notes: String(notes || '').trim(),
  };
  mutate((s) => {
    const nextItem = {
      ...item,
      quantityAvailable: item.quantityAvailable - qty,
      updatedAt: nowIso(),
    };
    fsSet('inventory', item.id, nextItem);
    fsSet('allocations', created.id, created);
    // Outside members do not have a RoboVault login, so only team participants
    // receive an in-app notification.
    let notifications = recipient.participantId
      ? addNotification(s, {
        audience: recipient.participantId,
        title: 'Equipment allocated',
        body: `${qty} × ${item.name} was allocated to you. Due ${due.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}.`,
        type: 'success',
        link: '/app/equipment',
      })
      : s.notifications;
    if (nextItem.quantityAvailable <= nextItem.minStock) {
      notifications = addNotification({ ...s, notifications }, {
        audience: 'admin',
        title: nextItem.quantityAvailable <= 0 ? 'Out of stock' : 'Low stock alert',
        body: `${item.name} now has ${nextItem.quantityAvailable} ${item.unit} available (minimum ${item.minStock}).`,
        type: 'alert',
        link: '/admin/inventory',
      });
    }
    const recipientNote = recipient.external ? ` (outside team · ${recipient.team})` : '';
    return {
      ...s,
      inventory: s.inventory.map((it) => (it.id === item.id ? nextItem : it)),
      allocations: [created, ...s.allocations],
      notifications,
      logs: addLog(s, {
        type: 'allocation',
        action: recipient.external ? 'Item allocated to outside member' : 'Item allocated',
        detail: `${qty} × ${item.name} allocated to ${recipient.name}${recipientNote}.`,
        actorName: actorName(actor),
      }),
    };
  });
  return { ok: true, allocation: created, item, outside };
}

/**
 * Process a physical return (full or partial) of an allocation.
 */
export function processReturn({ allocationId, quantity, condition = 'good', note = '' }, actor, options = {}) {
  if (!canAnyAccess(actor, ['returns', 'scanner', 'allocations'], 'entry')) return noAccess(actor, ['returns', 'scanner', 'allocations'], 'entry');
  const state = getState();
  const allocation = state.allocations.find((a) => a.id === allocationId);
  if (!allocation) return { ok: false, error: 'Allocation not found.' };
  if (allocation.returnedAt) return { ok: false, error: 'This allocation is already fully returned.' };
  const qty = Math.floor(Number(quantity) || 0);
  if (qty < 1 || qty > allocation.quantity) {
    return { ok: false, error: `Quantity must be between 1 and ${allocation.quantity}.` };
  }
  const item = state.inventory.find((i) => i.id === allocation.itemId);
  const participant = state.users.find((u) => u.id === allocation.participantId);
  const full = qty === allocation.quantity;
  const timestamp = nowIso();
  const conditionRank = { new: 3, good: 2, fair: 1, needs_repair: 0 };
  const nextCondition =
    item && conditionRank[condition] < conditionRank[item.condition] ? condition : item?.condition;

  mutate((s) => {
    const allocations = s.allocations.map((a) => {
      if (a.id !== allocationId) return a;
      const updated = {
        ...a,
        quantity: full ? a.quantity : a.quantity - qty,
        returnedQuantity: (a.returnedQuantity || 0) + qty,
        returnedAt: full ? timestamp : null,
        returnCondition: condition,
        returnedToName: actorName(actor),
        lastReturnNote: String(note || '').trim(),
      };
      fsSet('allocations', a.id, updated);
      return updated;
    });
    const inventory = s.inventory.map((it) => {
      if (it.id !== allocation.itemId) return it;
      const updated = {
        ...it,
        quantityAvailable: Math.min(it.quantityTotal, it.quantityAvailable + qty),
        condition: nextCondition || it.condition,
        updatedAt: timestamp,
      };
      fsSet('inventory', it.id, updated);
      return updated;
    });
    const returnRequests = s.returnRequests.map((r) => {
      if (options.requestId && r.id === options.requestId) {
        const updated = {
          ...r,
          status: 'completed',
          reviewedBy: actorName(actor),
          reviewedAt: timestamp,
          reviewNote: String(note || '').trim() || 'Return processed.',
          processedQuantity: qty,
        };
        fsSet('returnRequests', r.id, updated);
        return updated;
      }
      if (!options.requestId && full && r.allocationId === allocationId && r.status === 'pending') {
        const updated = {
          ...r,
          status: 'completed',
          reviewedBy: actorName(actor),
          reviewedAt: timestamp,
          reviewNote: 'Return processed at desk.',
          processedQuantity: qty,
        };
        fsSet('returnRequests', r.id, updated);
        return updated;
      }
      return r;
    });
    const notifications = allocation.participantId
      ? addNotification(s, {
        audience: allocation.participantId,
        title: 'Return processed',
        body: `${qty} × ${allocation.itemName} marked as returned (${condition.replace('_', ' ')} condition).`,
        type: 'success',
        link: '/app/history',
      })
      : s.notifications;
    return {
      ...s,
      allocations,
      inventory,
      returnRequests,
      notifications,
      logs: addLog(s, {
        type: 'return',
        action: 'Return processed',
        detail: `${qty} × ${allocation.itemName} returned by ${allocation.participantName} (${condition.replace('_', ' ')}).`,
        actorName: actorName(actor),
      }),
    };
  });
  return {
    ok: true,
    message: full
      ? `${allocation.participantName} returned all ${qty} × ${allocation.itemName}. Stock updated.`
      : `${qty} × ${allocation.itemName} returned. ${allocation.quantity - qty} still with ${allocation.participantName}.`,
    participant,
  };
}

// --------------------------------------------------------- return requests
export function createReturnRequest({ allocationId, quantity, reason, conditionNote }, user) {
  if (!user) return { ok: false, error: 'You must be signed in.' };
  const state = getState();
  const allocation = state.allocations.find((a) => a.id === allocationId);
  if (!allocation || allocation.participantId !== user.id) {
    return { ok: false, error: 'Allocation not found.' };
  }
  if (allocation.returnedAt) return { ok: false, error: 'This allocation is already returned.' };
  const duplicate = state.returnRequests.some(
    (r) => r.allocationId === allocationId && r.status === 'pending',
  );
  if (duplicate) return { ok: false, error: 'You already have a pending return request for this item.' };
  const qty = Math.floor(Number(quantity) || 0);
  if (qty < 1 || qty > allocation.quantity) {
    return { ok: false, error: `Choose a quantity between 1 and ${allocation.quantity}.` };
  }
  const text = String(reason || '').trim();
  if (text.length < 5) return { ok: false, error: 'Tell the admin why you are returning this item.' };
  const created = {
    id: uid('rr'),
    allocationId,
    itemId: allocation.itemId,
    itemName: allocation.itemName,
    participantId: user.id,
    participantName: user.name,
    quantity: qty,
    reason: text,
    conditionNote: String(conditionNote || '').trim(),
    status: 'pending',
    createdAt: nowIso(),
    reviewedBy: null,
    reviewedAt: null,
    reviewNote: '',
  };
  fsSet('returnRequests', created.id, created);
  mutate((s) => ({
    ...s,
    returnRequests: [created, ...s.returnRequests],
    logs: addLog(s, {
      type: 'return',
      action: 'Return requested',
      detail: `${user.name} requested return of ${qty} × ${allocation.itemName}.`,
      actorName: user.name,
    }),
    notifications: addNotification(s, {
      audience: 'admin',
      title: 'New return request',
      body: `${user.name} requested to return ${qty} × ${allocation.itemName}.`,
      type: 'warning',
      link: '/admin/returns',
    }),
  }));
  return { ok: true, request: created };
}

export function reviewReturnRequest(requestId, decision, actor, extra = {}) {
  if (!canAccess(actor, 'returns', 'entry')) return noAccess(actor, 'returns', 'entry');
  const state = getState();
  const req = state.returnRequests.find((r) => r.id === requestId);
  if (!req) return { ok: false, error: 'Request not found.' };
  if (req.status !== 'pending') return { ok: false, error: 'This request has already been reviewed.' };
  const note = String(extra.reviewNote || '').trim();

  if (decision === 'approve') {
    const allocation = state.allocations.find((a) => a.id === req.allocationId);
    if (!allocation || allocation.returnedAt) {
      const reviewedAt = nowIso();
      const reviewNote = note || 'Allocation already returned.';
      fsUpdate('returnRequests', requestId, {
        status: 'completed',
        reviewedBy: actorName(actor),
        reviewedAt,
        reviewNote,
      });
      mutate((s) => ({
        ...s,
        returnRequests: s.returnRequests.map((r) =>
          r.id === requestId
            ? { ...r, status: 'completed', reviewedBy: actorName(actor), reviewedAt, reviewNote }
            : r,
        ),
      }));
      return { ok: true, message: 'Request marked completed because the allocation was already returned.' };
    }
    const qty = Math.min(req.quantity, allocation.quantity);
    return processReturn(
      { allocationId: allocation.id, quantity: qty, condition: extra.condition || 'good', note: note || 'Approved return request.' },
      actor,
      { requestId },
    );
  }

  if (decision === 'reject') {
    if (note.length < 3) return { ok: false, error: 'Add a short note explaining the rejection.' };
    const reviewedAt = nowIso();
    fsUpdate('returnRequests', requestId, {
      status: 'rejected',
      reviewedBy: actorName(actor),
      reviewedAt,
      reviewNote: note,
    });
    mutate((s) => ({
      ...s,
      returnRequests: s.returnRequests.map((r) =>
        r.id === requestId
          ? { ...r, status: 'rejected', reviewedBy: actorName(actor), reviewedAt, reviewNote: note }
          : r,
      ),
      notifications: addNotification(s, {
        audience: req.participantId,
        title: 'Return request rejected',
        body: `Your return request for ${req.quantity} × ${req.itemName} was rejected: ${note}`,
        type: 'alert',
        link: '/app/requests',
      }),
      logs: addLog(s, {
        type: 'return',
        action: 'Return request rejected',
        detail: `${req.participantName}'s return request for ${req.quantity} × ${req.itemName} was rejected.`,
        actorName: actorName(actor),
      }),
    }));
    return { ok: true, message: 'Return request rejected and participant notified.' };
  }
  return { ok: false, error: 'Unknown decision.' };
}

// ----------------------------------------------------------- participants
export function createParticipant(input, actor) {
  if (!canAccess(actor, 'participants', 'entry')) return noAccess(actor, 'participants', 'entry');
  const name = String(input.name || '').trim();
  const email = String(input.email || '').trim().toLowerCase();
  if (name.length < 2) return { ok: false, error: 'Full name is required.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'Enter a valid email address.' };
  const event = String(input.event || '').trim();
  if (!event) return { ok: false, error: 'Choose the event this participant will play.' };
  if (event.length > 60) return { ok: false, error: 'Keep the event name under 60 characters.' };
  const state = getState();
  if (state.users.some((u) => u.email.toLowerCase() === email)) {
    return { ok: false, error: 'An account with this email already exists.' };
  }
  const created = {
    id: uid('usr'),
    role: 'participant',
    name,
    email,
    password: String(input.password || DEMO_PASSWORD),
    phone: String(input.phone || '').trim(),
    rollNo: nextMemberId(state),
    team: String(input.team || '').trim() || 'General',
    title: String(input.title || '').trim() || 'Team Member',
    event,
    active: true,
    approvalStatus: 'approved',
    approvedAt: nowIso(),
    approvedBy: actorName(actor),
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  fsSet('users', created.id, created);
  mutate((s) => ({
    ...s,
    users: [...s.users, created],
    logs: addLog(s, {
      type: 'participant',
      action: 'Participant added',
      detail: `${name} (${created.rollNo}) added to the team for ${event}.`,
      actorName: actorName(actor),
    }),
  }));
  return { ok: true, user: created };
}

export function updateParticipant(userId, patch, actor) {
  if (!canAccess(actor, 'participants', 'full')) return noAccess(actor, 'participants', 'full');
  const state = getState();
  const user = state.users.find((u) => u.id === userId && u.role === 'participant');
  if (!user) return { ok: false, error: 'Participant not found.' };
  const name = String(patch.name ?? user.name).trim();
  const email = String(patch.email ?? user.email).trim().toLowerCase();
  if (name.length < 2) return { ok: false, error: 'Full name is required.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: 'Enter a valid email address.' };
  const event = String(patch.event ?? user.event ?? '').trim();
  if (!event) return { ok: false, error: 'Choose the event this participant will play.' };
  if (event.length > 60) return { ok: false, error: 'Keep the event name under 60 characters.' };
  if (state.users.some((u) => u.id !== userId && u.email.toLowerCase() === email)) {
    return { ok: false, error: 'Another account already uses this email.' };
  }
  const eventChanged = event !== (user.event || '');
  const rollNo = String(patch.rollNo ?? user.rollNo ?? '').trim() || nextMemberId(state, userId);
  const updatedPatch = {
    name,
    email,
    phone: String(patch.phone ?? user.phone).trim(),
    rollNo,
    team: String(patch.team ?? user.team).trim(),
    title: String(patch.title ?? user.title).trim(),
    event,
    updatedAt: nowIso(),
  };
  fsUpdate('users', userId, updatedPatch);
  mutate((s) => {
    s.allocations.filter((a) => a.participantId === userId).forEach((a) => fsUpdate('allocations', a.id, { participantName: name }));
    s.returnRequests.filter((r) => r.participantId === userId).forEach((r) => fsUpdate('returnRequests', r.id, { participantName: name }));
    return {
      ...s,
      users: s.users.map((u) => (u.id === userId ? { ...u, ...updatedPatch } : u)),
      allocations: s.allocations.map((a) => (a.participantId === userId ? { ...a, participantName: name } : a)),
      returnRequests: s.returnRequests.map((r) => (r.participantId === userId ? { ...r, participantName: name } : r)),
      logs: addLog(s, {
        type: 'participant',
        action: eventChanged ? 'Participant event updated' : 'Participant updated',
        detail: eventChanged
          ? `${name}'s profile was updated and their event is now ${event}.`
          : `${name}'s profile was updated.`,
        actorName: actorName(actor),
      }),
    };
  });
  return { ok: true };
}

// ------------------------------------------------------- ID cards & photos
const ID_CARD_IMAGE_RE = /^data:image\/(?:jpeg|png|webp);base64,[a-z0-9+/=]+$/i;
const MAX_ID_CARD_IMAGE_LENGTH = 520000;
const MAX_TERMS_LINES = 6;
const MAX_TERM_LENGTH = 200;

/** Save or clear a participant's ID card photo (compressed data URL). */
export function updateParticipantPhoto(userId, photo, actor) {
  if (!canAnyAccess(actor, ['id-cards', 'participants'], 'full')) return noAccess(actor, ['id-cards', 'participants'], 'full');
  const state = getState();
  const user = state.users.find((u) => u.id === userId && u.role === 'participant');
  if (!user) return { ok: false, error: 'Participant not found.' };
  const clean = String(photo || '').trim();
  if (clean) {
    if (!ID_CARD_IMAGE_RE.test(clean)) {
      return { ok: false, error: 'That photo format is not supported. Choose a JPG, PNG or WebP image.' };
    }
    if (clean.length > MAX_ID_CARD_IMAGE_LENGTH) {
      return { ok: false, error: 'That photo is too large for the card. Choose a smaller image.' };
    }
  }
  const patch = { photo: clean, updatedAt: nowIso() };
  fsUpdate('users', userId, patch);
  mutate((s) => ({
    ...s,
    users: s.users.map((u) => (u.id === userId ? { ...u, ...patch } : u)),
    logs: addLog(s, {
      type: 'participant',
      action: clean ? 'Member photo updated' : 'Member photo removed',
      detail: clean
        ? `${user.name}'s photo was updated for their ID card.`
        : `${user.name}'s ID card photo was removed.`,
      actorName: actorName(actor),
    }),
  }));
  return { ok: true };
}

/**
 * Rotate a member's card secret. Every ID card printed before the reissue
 * stops verifying immediately and a fresh signed QR is generated.
 */
export function reissueParticipantIdCard(userId, actor) {
  if (!canAccess(actor, 'id-cards', 'full')) return noAccess(actor, 'id-cards', 'full');
  const state = getState();
  const user = state.users.find((u) => u.id === userId && u.role === 'participant');
  if (!user) return { ok: false, error: 'Participant not found.' };
  const timestamp = nowIso();

  // Archive the previous card so scanning it shows "ID card canceled" + date.
  const canceledRecord = {
    id: uid('cid'),
    userId: user.id,
    memberName: user.name,
    rollNo: user.rollNo || '',
    salt: memberCardSalt(user),
    signature: signMemberCard(user),
    sealId: memberSealId(user),
    canceledAt: timestamp,
    canceledBy: actorName(actor),
    reason: 'Reissued / replaced with a new ID card',
  };
  fsSet('canceledIdCards', canceledRecord.id, canceledRecord);

  const newSalt = generateUniqueSalt('card', collectIssuedSalts(state));
  const patch = {
    idCardSalt: newSalt,
    idCardIssuedAt: timestamp,
    idCardIssuedBy: actorName(actor),
    idCardCanceledAt: '',
    idCardCanceledBy: '',
    idCardCancelReason: '',
    updatedAt: timestamp,
  };
  const nextUser = { ...user, ...patch };
  fsUpdate('users', userId, patch);
  mutate((s) => ({
    ...s,
    users: s.users.map((u) => (u.id === userId ? nextUser : u)),
    canceledIdCards: [canceledRecord, ...(s.canceledIdCards || [])],
    qrRegistry: addQrRegistryEntry(s, {
      type: 'member',
      targetId: user.id,
      rollNo: user.rollNo || '',
      salt: newSalt,
      signature: signMemberCard(nextUser),
      sealId: memberSealId(nextUser),
    }),
    logs: addLog(s, {
      type: 'participant',
      action: 'ID card reissued',
      detail: `${user.name}'s ID card QR was reissued. Cards printed earlier are canceled and show the cancel date.`,
      actorName: actorName(actor),
    }),
  }));
  return { ok: true };
}

/**
 * Explicitly cancel/revoke a member's current ID card without immediately issuing a new one.
 * Scanning the canceled card displays "ID card is canceled" along with the cancel date.
 */
export function cancelParticipantIdCard(userId, actor, reason = 'Canceled by administrator') {
  if (!canAccess(actor, 'id-cards', 'full')) return noAccess(actor, 'id-cards', 'full');
  const state = getState();
  const user = state.users.find((u) => u.id === userId && u.role === 'participant');
  if (!user) return { ok: false, error: 'Participant not found.' };
  const timestamp = nowIso();
  const cleanReason = String(reason || '').trim() || 'Canceled by administrator';

  const canceledRecord = {
    id: uid('cid'),
    userId: user.id,
    memberName: user.name,
    rollNo: user.rollNo || '',
    salt: memberCardSalt(user),
    signature: signMemberCard(user),
    sealId: memberSealId(user),
    canceledAt: timestamp,
    canceledBy: actorName(actor),
    reason: cleanReason,
  };
  fsSet('canceledIdCards', canceledRecord.id, canceledRecord);

  const patch = {
    idCardCanceledAt: timestamp,
    idCardCanceledBy: actorName(actor),
    idCardCancelReason: cleanReason,
    updatedAt: timestamp,
  };
  fsUpdate('users', userId, patch);
  mutate((s) => ({
    ...s,
    users: s.users.map((u) => (u.id === userId ? { ...u, ...patch } : u)),
    canceledIdCards: [canceledRecord, ...(s.canceledIdCards || [])],
    logs: addLog(s, {
      type: 'participant',
      action: 'ID card canceled',
      detail: `${user.name}'s ID card was canceled by ${actorName(actor)}. Reason: ${cleanReason}.`,
      actorName: actorName(actor),
    }),
  }));
  return { ok: true, canceledRecord };
}

/** Save the team logo and/or back-of-card terms used by ID card printing. */
export function updateIdCardDesign(patch = {}, actor) {
  if (!canAnyAccess(actor, ['id-cards', 'settings'], 'full')) return noAccess(actor, ['id-cards', 'settings'], 'full');
  const state = getState();
  const next = {};
  if (patch.teamLogo !== undefined) {
    const logo = String(patch.teamLogo || '').trim();
    if (logo) {
      if (!ID_CARD_IMAGE_RE.test(logo)) {
        return { ok: false, error: 'That logo format is not supported. Choose a JPG, PNG or WebP image.' };
      }
      if (logo.length > MAX_ID_CARD_IMAGE_LENGTH) {
        return { ok: false, error: 'That logo is too large. Choose a smaller image.' };
      }
    }
    next.teamLogo = logo;
  }
  if (patch.idCardTerms !== undefined) {
    const lines = String(patch.idCardTerms || '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length === 0) return { ok: false, error: 'Add at least one term, or reset the default conditions.' };
    if (lines.length > MAX_TERMS_LINES) {
      return { ok: false, error: `Keep the terms to ${MAX_TERMS_LINES} conditions or fewer.` };
    }
    if (lines.some((line) => line.length > MAX_TERM_LENGTH)) {
      return { ok: false, error: `Each condition must be ${MAX_TERM_LENGTH} characters or fewer.` };
    }
    next.idCardTerms = lines.join('\n');
  }
  if (Object.keys(next).length === 0) return { ok: false, error: 'Nothing to save.' };
  const nextSettings = { ...state.settings, ...next };
  fsSetSettings(nextSettings);
  mutate((s) => ({
    ...s,
    settings: nextSettings,
    logs: addLog(s, {
      type: 'system',
      action: 'ID card design updated',
      detail: 'Team logo or card terms were updated for member ID cards.',
      actorName: actorName(actor),
    }),
  }));
  return { ok: true };
}

export function approveParticipant(userId, actor) {
  if (!canAccess(actor, 'participants', 'entry')) return noAccess(actor, 'participants', 'entry');
  const state = getState();
  const user = state.users.find((u) => u.id === userId && u.role === 'participant');
  if (!user) return { ok: false, error: 'Participant not found.' };
  const timestamp = nowIso();
  const assignedId = String(user.rollNo || '').trim() ? '' : nextMemberId(state);
  const memberId = assignedId || user.rollNo;
  const patch = {
    active: true,
    approvalStatus: 'approved',
    ...(assignedId ? { rollNo: assignedId } : {}),
    approvedAt: timestamp,
    approvedBy: actorName(actor),
    rejectionReason: '',
    updatedAt: timestamp,
  };
  fsUpdate('users', userId, patch);
  mutate((s) => ({
    ...s,
    users: s.users.map((u) => (u.id === userId ? { ...u, ...patch } : u)),
    notifications: addNotification(s, {
      audience: userId,
      title: 'Account approved',
      body: `Welcome to RoboVault! Your account was approved by ${actorName(actor)}. Your member ID is ${memberId}.`,
      type: 'success',
      link: '/app',
    }),
    logs: addLog(s, {
      type: 'participant',
      action: 'Account approved',
      detail: `${user.name} (${user.email}) was approved and activated by ${actorName(actor)}${assignedId ? ` · member ID ${assignedId} allotted` : ''}.`,
      actorName: actorName(actor),
    }),
  }));
  return { ok: true };
}

export function rejectParticipant(userId, reason, actor) {
  if (!canAccess(actor, 'participants', 'entry')) return noAccess(actor, 'participants', 'entry');
  const state = getState();
  const user = state.users.find((u) => u.id === userId && u.role === 'participant');
  if (!user) return { ok: false, error: 'Participant not found.' };
  const timestamp = nowIso();
  const cleanReason = String(reason || '').trim();
  const patch = {
    active: false,
    approvalStatus: 'rejected',
    rejectedAt: timestamp,
    rejectedBy: actorName(actor),
    rejectionReason: cleanReason,
    updatedAt: timestamp,
  };
  fsUpdate('users', userId, patch);
  mutate((s) => ({
    ...s,
    users: s.users.map((u) => (u.id === userId ? { ...u, ...patch } : u)),
    logs: addLog(s, {
      type: 'participant',
      action: 'Account declined',
      detail: `${user.name} (${user.email}) registration request was declined.${cleanReason ? ` Reason: ${cleanReason}` : ''}`,
      actorName: actorName(actor),
    }),
  }));
  return { ok: true };
}

export function setParticipantActive(userId, active, actor) {
  if (!canAccess(actor, 'participants', 'full')) return noAccess(actor, 'participants', 'full');
  const state = getState();
  const user = state.users.find((u) => u.id === userId && u.role === 'participant');
  if (!user) return { ok: false, error: 'Participant not found.' };
  const timestamp = nowIso();
  const patch = active
    ? {
      active: true,
      approvalStatus: 'approved',
      approvedAt: user.approvedAt || timestamp,
      approvedBy: user.approvedBy || actorName(actor),
      rejectionReason: '',
      updatedAt: timestamp,
    }
    : { active: false, updatedAt: timestamp };
  fsUpdate('users', userId, patch);
  mutate((s) => ({
    ...s,
    users: s.users.map((u) => (u.id === userId ? { ...u, ...patch } : u)),
    logs: addLog(s, {
      type: 'participant',
      action: active ? 'Account activated' : 'Account deactivated',
      detail: `${user.name}'s account was ${active ? 'activated' : 'deactivated'}.`,
      actorName: actorName(actor),
    }),
  }));
  return { ok: true };
}

/**
 * Main admin gives or removes delegated admin access for a participant.
 * permissions is a clean map like { finance: 'view', scanner: 'entry' }.
 * An empty map removes all admin access.
 */
export function setParticipantPermissions(userId, permissions, actor) {
  if (!actor || actor.role !== 'admin') {
    return { ok: false, error: 'Only the main administrator can change staff access.' };
  }
  const state = getState();
  const target = state.users.find((u) => u.id === userId && u.role === 'participant');
  if (!target) return { ok: false, error: 'Participant not found.' };
  const clean = normalizePermissions(permissions);
  const previous = normalizePermissions(target.permissions);
  const nextKeys = Object.keys(clean);
  const prevKeys = Object.keys(previous);
  const same =
    nextKeys.length === prevKeys.length && nextKeys.every((key) => clean[key] === previous[key]);
  if (same) return { ok: true, unchanged: true, permissions: clean };

  const timestamp = nowIso();
  const patch = {
    permissions: clean,
    permissionsUpdatedAt: timestamp,
    permissionsUpdatedBy: actorName(actor),
    updatedAt: timestamp,
  };
  fsUpdate('users', userId, patch);

  const modLabel = (key) => ADMIN_MODULES.find((m) => m.key === key)?.label || key;
  const lvlLabel = (level) => ACCESS_LEVELS.find((l) => l.key === level)?.label || level;
  const summary = nextKeys.length
    ? nextKeys.map((key) => `${modLabel(key)} (${lvlLabel(clean[key])})`).join(', ')
    : 'All admin access removed';

  mutate((s) => ({
    ...s,
    users: s.users.map((u) => (u.id === userId ? { ...u, ...patch } : u)),
    logs: addLog(s, {
      type: 'participant',
      action: nextKeys.length ? 'Admin access updated' : 'Admin access removed',
      detail: `${target.name}'s admin access was changed by ${actorName(actor)}: ${summary}.`,
      actorName: actorName(actor),
    }),
    notifications: addNotification(s, {
      audience: userId,
      title: nextKeys.length ? 'Admin access updated' : 'Admin access removed',
      body: nextKeys.length
        ? `${actorName(actor)} gave you access to: ${summary}. These sections now appear in your workspace.`
        : `${actorName(actor)} removed your admin access. Those sections no longer appear in your workspace.`,
      type: nextKeys.length ? 'info' : 'warning',
      link: '/app',
    }),
  }));
  return { ok: true, permissions: clean };
}

export function updateOwnProfile(userId, patch) {
  const state = getState();
  const user = state.users.find((u) => u.id === userId);
  if (!user) return { ok: false, error: 'Account not found.' };
  const name = String(patch.name ?? user.name).trim();
  if (name.length < 2) return { ok: false, error: 'Full name is required.' };
  // Participants can change only their name and phone.
  // Role title, roll number, team, role and permissions are managed by the admin.
  const updatedPatch = {
    name,
    phone: String(patch.phone ?? user.phone).trim(),
    updatedAt: nowIso(),
  };
  fsUpdate('users', userId, updatedPatch);
  mutate((s) => ({
    ...s,
    users: s.users.map((u) => (u.id === userId ? { ...u, ...updatedPatch } : u)),
    allocations: s.allocations.map((a) => (a.participantId === userId ? { ...a, participantName: name } : a)),
    returnRequests: s.returnRequests.map((r) => (r.participantId === userId ? { ...r, participantName: name } : r)),
    logs: addLog(s, {
      type: 'auth',
      action: 'Profile updated',
      detail: `${name} updated their profile.`,
      actorName: name,
    }),
  }));
  return { ok: true };
}

// Save or clear the signed-in user's profile picture (stored in Supabase).
// Waits for the Firestore write so the app never shows a photo that was not saved.
export async function updateOwnPhoto(userId, { photoUrl = '', photoPath = '' } = {}) {
  const state = getState();
  const user = state.users.find((u) => u.id === userId);
  if (!user) return { ok: false, error: 'Account not found.' };
  const url = String(photoUrl || '').trim();
  const path = String(photoPath || '').trim();
  if (url && !/^https?:\/\//i.test(url)) {
    return { ok: false, error: 'That photo link is not valid.' };
  }
  const patch = { photoUrl: url, photoPath: url ? path : '', updatedAt: nowIso() };
  const saved = await fsUpdate('users', userId, patch);
  if (saved === false) {
    return { ok: false, error: 'Firestore refused to save your profile picture. Publish the latest firestore.rules in Firebase Console, then try again.' };
  }
  mutate((s) => ({
    ...s,
    users: s.users.map((u) => (u.id === userId ? { ...u, ...patch } : u)),
    logs: addLog(s, {
      type: 'auth',
      action: url ? 'Profile photo updated' : 'Profile photo removed',
      detail: url ? `${user.name} updated their profile picture.` : `${user.name} removed their profile picture.`,
      actorName: user.name,
    }),
  }));
  return { ok: true };
}

// ---------------------------------------------------------------- finance
export function addPrizeMoney(input, actor) {
  if (!canAccess(actor, 'finance', 'entry')) return noAccess(actor, 'finance', 'entry');
  const source = String(input.source || '').trim();
  const amount = Number(input.amount);
  if (source.length < 2) return { ok: false, error: 'Source / competition name is required.' };
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: 'Enter an amount greater than zero.' };
  if (!input.date) return { ok: false, error: 'Choose the date the money was received.' };
  const created = {
    id: uid('prz'),
    source,
    amount: Math.round(amount * 100) / 100,
    date: new Date(input.date).toISOString(),
    note: String(input.note || '').trim(),
    category: String(input.category || 'Competition').trim(),
    recordedBy: actorName(actor),
  };
  fsSet('prizes', created.id, created);
  mutate((s) => ({
    ...s,
    prizes: [created, ...s.prizes],
    logs: addLog(s, {
      type: 'finance',
      action: 'Prize money added',
      detail: `${source} — ${created.amount.toLocaleString('en-IN')} recorded as income.`,
      actorName: actorName(actor),
    }),
  }));
  return { ok: true, entry: created };
}

export function recordPurchase(input, actor) {
  if (!canAnyAccess(actor, ['purchases', 'finance'], 'entry')) return noAccess(actor, ['purchases', 'finance'], 'entry');
  const title = String(input.title || '').trim();
  const vendor = String(input.vendor || '').trim();
  const amount = Number(input.amount);
  const quantity = Math.max(1, Math.floor(Number(input.quantity) || 1));
  if (title.length < 2) return { ok: false, error: 'Purchase title is required.' };
  if (!vendor) return { ok: false, error: 'Vendor or payee is required.' };
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: 'Enter an amount greater than zero.' };
  if (!input.date) return { ok: false, error: 'Choose the purchase date.' };
  const state = getState();
  const linked = input.itemId ? state.inventory.find((i) => i.id === input.itemId) : null;
  const created = {
    id: uid('pur'),
    title,
    vendor,
    category: String(input.category || 'Components').trim(),
    amount: Math.round(amount * 100) / 100,
    quantity,
    date: new Date(input.date).toISOString(),
    paymentMethod: String(input.paymentMethod || 'UPI').trim(),
    itemId: linked?.id || null,
    note: String(input.note || '').trim(),
    recordedBy: actorName(actor),
  };
  fsSet('purchases', created.id, created);
  mutate((s) => {
    const inventory = linked
      ? s.inventory.map((it) => {
        if (it.id !== linked.id) return it;
        const updated = {
          ...it,
          quantityTotal: it.quantityTotal + quantity,
          quantityAvailable: it.quantityAvailable + quantity,
          updatedAt: nowIso(),
        };
        fsSet('inventory', it.id, updated);
        return updated;
      })
      : s.inventory;
    return {
      ...s,
      purchases: [created, ...s.purchases],
      inventory,
      logs: addLog(s, {
        type: 'finance',
        action: 'Purchase recorded',
        detail: `${title} from ${vendor} for ₹${created.amount.toLocaleString('en-IN')}${linked ? ` · ${quantity} ${linked.unit} added to stock` : ''}.`,
        actorName: actorName(actor),
      }),
    };
  });
  return { ok: true, entry: created, restocked: linked ? { item: linked, quantity } : null };
}

// ---------------------------------------------------------- notifications
export function markNotificationRead(id) {
  fsUpdate('notifications', id, { read: true });
  mutate((s) => ({
    ...s,
    notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
  }));
}

export function markAllNotificationsRead(user) {
  if (!user) return;
  const audience = user.role === 'admin' ? 'admin' : user.id;
  getState().notifications
    .filter((n) => n.audience === audience && !n.read)
    .forEach((n) => fsUpdate('notifications', n.id, { read: true }));
  mutate((s) => ({
    ...s,
    notifications: s.notifications.map((n) => (n.audience === audience ? { ...n, read: true } : n)),
  }));
}

// ------------------------------------------------------------- carry lists
export function createCarryList(input, actor) {
  if (!canAccess(actor, 'carry', 'entry')) return noAccess(actor, 'carry', 'entry');
  const event = String(input.event || '').trim();
  const collegeName = String(input.collegeName || '').trim();
  const collegeLocation = String(input.collegeLocation || '').trim();
  if (!event) return { ok: false, error: 'Select the event for this carry list.' };
  if (collegeName.length < 2) return { ok: false, error: 'Enter the college or venue name.' };
  if (collegeLocation.length < 2) return { ok: false, error: 'Enter the college location.' };

  const title = String(input.title || '').trim() || `${event} — ${collegeName}`;
  const state = getState();
  const initialItems = Array.isArray(input.items)
    ? input.items
      .map((entry) => {
        const item = state.inventory.find((it) => it.id === entry.itemId);
        if (!item || item.archived) return null;
        const qty = Math.max(1, Math.floor(Number(entry.quantity) || 1));
        return {
          itemId: item.id,
          itemCode: item.itemCode || '',
          itemName: item.name,
          unit: item.unit || 'pcs',
          quantity: qty,
          packedQty: 0,
          packedUnits: [],
          packedAt: null,
          packedBy: '',
        };
      })
      .filter(Boolean)
    : [];

  const timestamp = nowIso();
  const created = {
    id: uid('cry'),
    title,
    event,
    collegeName,
    collegeLocation,
    eventDate: input.eventDate ? new Date(input.eventDate).toISOString() : '',
    status: 'packing',
    notes: String(input.notes || '').trim(),
    items: initialItems,
    createdBy: actorName(actor),
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  fsSet('carryLists', created.id, created);
  mutate((s) => ({
    ...s,
    carryLists: [created, ...(s.carryLists || [])],
    logs: addLog(s, {
      type: 'inventory',
      action: 'Carry list created',
      detail: `${title} for ${event} at ${collegeName} (${collegeLocation}) with ${initialItems.length} item(s).`,
      actorName: actorName(actor),
    }),
  }));
  return { ok: true, list: created };
}

export function updateCarryList(listId, patch, actor) {
  if (!canAccess(actor, 'carry', 'entry')) return noAccess(actor, 'carry', 'entry');
  const state = getState();
  const existing = (state.carryLists || []).find((l) => l.id === listId);
  if (!existing) return { ok: false, error: 'Carry list not found.' };

  const event = String(patch.event ?? existing.event).trim();
  const collegeName = String(patch.collegeName ?? existing.collegeName).trim();
  const collegeLocation = String(patch.collegeLocation ?? existing.collegeLocation).trim();
  if (!event) return { ok: false, error: 'Event is required.' };
  if (collegeName.length < 2) return { ok: false, error: 'College name is required.' };
  if (collegeLocation.length < 2) return { ok: false, error: 'College location is required.' };

  const updated = {
    ...existing,
    title: String(patch.title ?? existing.title).trim() || `${event} — ${collegeName}`,
    event,
    collegeName,
    collegeLocation,
    eventDate:
      patch.eventDate === undefined
        ? existing.eventDate
        : patch.eventDate
          ? new Date(patch.eventDate).toISOString()
          : '',
    notes: String(patch.notes ?? existing.notes).trim(),
    status: patch.status ?? existing.status,
    updatedAt: nowIso(),
  };

  fsSet('carryLists', listId, updated);
  mutate((s) => ({
    ...s,
    carryLists: (s.carryLists || []).map((l) => (l.id === listId ? updated : l)),
    logs: addLog(s, {
      type: 'inventory',
      action: 'Carry list updated',
      detail: `${updated.title} (${updated.collegeName}, ${updated.collegeLocation}) updated.`,
      actorName: actorName(actor),
    }),
  }));
  return { ok: true, list: updated };
}

export function deleteCarryList(listId, actor) {
  if (!canAccess(actor, 'carry', 'full')) return noAccess(actor, 'carry', 'full');
  const state = getState();
  const existing = (state.carryLists || []).find((l) => l.id === listId);
  if (!existing) return { ok: false, error: 'Carry list not found.' };
  fsDelete('carryLists', listId);
  mutate((s) => ({
    ...s,
    carryLists: (s.carryLists || []).filter((l) => l.id !== listId),
    logs: addLog(s, {
      type: 'inventory',
      action: 'Carry list deleted',
      detail: `${existing.title} (${existing.event}) was deleted.`,
      actorName: actorName(actor),
    }),
  }));
  return { ok: true };
}

export function addCarryItem(listId, { itemId, quantity = 1 }, actor) {
  if (!canAccess(actor, 'carry', 'entry')) return noAccess(actor, 'carry', 'entry');
  const state = getState();
  const list = (state.carryLists || []).find((l) => l.id === listId);
  if (!list) return { ok: false, error: 'Carry list not found.' };
  const item = state.inventory.find((i) => i.id === itemId);
  if (!item || item.archived) return { ok: false, error: 'Item is not available in active inventory.' };

  const qty = Math.max(1, Math.floor(Number(quantity) || 1));
  const already = (list.items || []).find((e) => e.itemId === itemId);
  const nextItems = already
    ? list.items.map((e) => (e.itemId === itemId ? { ...e, quantity: e.quantity + qty } : e))
    : [
      ...(list.items || []),
      {
        itemId: item.id,
        itemCode: item.itemCode || '',
        itemName: item.name,
        unit: item.unit || 'pcs',
        quantity: qty,
        packedQty: 0,
        packedUnits: [],
        packedAt: null,
        packedBy: '',
      },
    ];

  const updated = { ...list, items: nextItems, updatedAt: nowIso() };
  fsSet('carryLists', listId, updated);
  mutate((s) => ({
    ...s,
    carryLists: (s.carryLists || []).map((l) => (l.id === listId ? updated : l)),
    logs: addLog(s, {
      type: 'inventory',
      action: 'Item added to carry list',
      detail: `${qty} × ${item.name} added to ${list.title}.`,
      actorName: actorName(actor),
    }),
  }));
  return { ok: true, list: updated };
}

export function updateCarryItemQty(listId, itemId, quantity, actor) {
  if (!canAccess(actor, 'carry', 'entry')) return noAccess(actor, 'carry', 'entry');
  const state = getState();
  const list = (state.carryLists || []).find((l) => l.id === listId);
  if (!list) return { ok: false, error: 'Carry list not found.' };
  const qty = Math.max(1, Math.floor(Number(quantity) || 1));
  const nextItems = (list.items || []).map((e) =>
    e.itemId === itemId
      ? { ...e, quantity: qty, packedQty: Math.min(e.packedQty || 0, qty) }
      : e,
  );
  const updated = { ...list, items: nextItems, updatedAt: nowIso() };
  fsSet('carryLists', listId, updated);
  mutate((s) => ({
    ...s,
    carryLists: (s.carryLists || []).map((l) => (l.id === listId ? updated : l)),
  }));
  return { ok: true, list: updated };
}

export function removeCarryItem(listId, itemId, actor) {
  if (!canAccess(actor, 'carry', 'entry')) return noAccess(actor, 'carry', 'entry');
  const state = getState();
  const list = (state.carryLists || []).find((l) => l.id === listId);
  if (!list) return { ok: false, error: 'Carry list not found.' };
  const nextItems = (list.items || []).filter((e) => e.itemId !== itemId);
  const updated = { ...list, items: nextItems, updatedAt: nowIso() };
  fsSet('carryLists', listId, updated);
  mutate((s) => ({
    ...s,
    carryLists: (s.carryLists || []).map((l) => (l.id === listId ? updated : l)),
  }));
  return { ok: true, list: updated };
}

/**
 * Mark an item (or unit sticker) on a carry list as packed.
 * Handles unit-wise v3 QR stickers without double counting the same unit.
 */
export function packCarryItem(listId, itemId, { quantity = 1, unitCode = null, setExact = false } = {}, actor) {
  if (!canAnyAccess(actor, ['carry', 'bags'], 'entry')) return noAccess(actor, ['carry', 'bags'], 'entry');
  const state = getState();
  const list = (state.carryLists || []).find((l) => l.id === listId);
  if (!list) return { ok: false, error: 'Carry list not found.' };
  const entry = (list.items || []).find((e) => e.itemId === itemId);
  if (!entry) return { ok: false, notInList: true, error: 'This item is not in the selected carry list.' };

  const currentPacked = Number(entry.packedQty) || 0;
  const currentUnits = Array.isArray(entry.packedUnits) ? entry.packedUnits : [];

  if (unitCode && currentUnits.includes(unitCode)) {
    return { ok: true, duplicateUnit: true, entry, list };
  }
  if (!setExact && currentPacked >= entry.quantity) {
    return { ok: true, alreadyPacked: true, entry, list };
  }

  const nextPacked = setExact
    ? Math.max(0, Math.min(entry.quantity, Math.floor(Number(quantity) || 0)))
    : Math.min(entry.quantity, currentPacked + Math.max(1, Math.floor(Number(quantity) || 1)));

  const nextUnits = unitCode ? [...currentUnits, unitCode] : currentUnits;
  const timestamp = nowIso();
  const nextEntry = {
    ...entry,
    packedQty: nextPacked,
    packedUnits: nextUnits,
    packedAt: nextPacked > 0 ? timestamp : null,
    packedBy: nextPacked > 0 ? actorName(actor) : '',
  };

  const nextItems = list.items.map((e) => (e.itemId === itemId ? nextEntry : e));
  const allPacked = nextItems.length > 0 && nextItems.every((e) => (Number(e.packedQty) || 0) >= e.quantity);
  const nextStatus = list.status === 'dispatched' ? 'dispatched' : allPacked ? 'ready' : 'packing';
  const updated = { ...list, items: nextItems, status: nextStatus, updatedAt: timestamp };

  fsSet('carryLists', listId, updated);
  mutate((s) => ({
    ...s,
    carryLists: (s.carryLists || []).map((l) => (l.id === listId ? updated : l)),
    logs: addLog(s, {
      type: 'inventory',
      action: nextPacked >= entry.quantity ? 'Carry item packed' : 'Carry packing updated',
      detail: `${entry.itemName}${unitCode ? ` (${unitCode})` : ''} packed for ${list.title} (${nextPacked}/${entry.quantity}).`,
      actorName: actorName(actor),
    }),
  }));
  return { ok: true, entry: nextEntry, list: updated, allPacked };
}

/**
 * When an item is scanned into a bag, mark the same item as packed on every
 * open carry list that still needs it. This keeps "Things to Carry" progress
 * in step with real bag packing.
 */
export function packItemInCarryLists(itemId, { unitCode = null, quantity = 1 } = {}, actor) {
  const state = getState();
  const lists = (state.carryLists || []).filter(
    (l) => l.status !== 'dispatched' && (l.items || []).some((e) => e.itemId === itemId),
  );
  const updated = [];
  lists.forEach((l) => {
    const entry = (l.items || []).find((e) => e.itemId === itemId);
    if (!entry || (Number(entry.packedQty) || 0) >= entry.quantity) return;
    const res = packCarryItem(l.id, itemId, { quantity, unitCode }, actor);
    if (res.ok && !res.duplicateUnit && !res.alreadyPacked) {
      updated.push({
        listId: l.id,
        title: l.title,
        entry: res.entry,
        allPacked: Boolean(res.allPacked),
      });
    }
  });
  return updated;
}

export function unpackCarryItem(listId, itemId, actor) {
  if (!canAnyAccess(actor, ['carry', 'bags'], 'entry')) return noAccess(actor, ['carry', 'bags'], 'entry');
  const state = getState();
  const list = (state.carryLists || []).find((l) => l.id === listId);
  if (!list) return { ok: false, error: 'Carry list not found.' };
  const entry = (list.items || []).find((e) => e.itemId === itemId);
  if (!entry) return { ok: false, error: 'Item not found in carry list.' };

  const nextItems = list.items.map((e) =>
    e.itemId === itemId
      ? { ...e, packedQty: 0, packedUnits: [], packedAt: null, packedBy: '' }
      : e,
  );
  const updated = {
    ...list,
    items: nextItems,
    status: list.status === 'dispatched' ? 'dispatched' : 'packing',
    updatedAt: nowIso(),
  };

  fsSet('carryLists', listId, updated);
  mutate((s) => ({
    ...s,
    carryLists: (s.carryLists || []).map((l) => (l.id === listId ? updated : l)),
  }));
  return { ok: true, list: updated };
}

// ---------------------------------------------------------------- settings
export function updateSettings(patch, actor) {
  if (!canAccess(actor, 'settings', 'full')) return noAccess(actor, 'settings', 'full');
  const nextSettings = { ...getState().settings, ...patch };
  fsSetSettings(nextSettings);
  mutate((s) => ({
    ...s,
    settings: nextSettings,
    logs: addLog(s, {
      type: 'system',
      action: 'Settings updated',
      detail: 'Workspace settings were updated.',
      actorName: actorName(actor),
    }),
  }));
  return { ok: true };
}

export { allocationStatus };
