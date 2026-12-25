import { getState, mutate } from './store';
import { allocationStatus, activeAllocationsFor } from './metrics';
import { fsDelete, fsSet, fsSetSettings, fsUpdate } from './firestoreSync';
import { uid } from './utils';
import { DEMO_PASSWORD } from './seed';

/**
 * Service layer. Every function validates input, updates local reactive state
 * optimistically, and persists changes to Firestore when connected.
 */

const nowIso = () => new Date().toISOString();

function isAdmin(actor) {
  return actor && actor.role === 'admin';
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

export function createItem(input, actor) {
  if (!isAdmin(actor)) return { ok: false, error: 'Only administrators can add inventory.' };
  const name = String(input.name || '').trim();
  const category = String(input.category || '').trim();
  if (name.length < 2) return { ok: false, error: 'Item name is required.' };
  if (!category) return { ok: false, error: 'Please choose or enter a category.' };
  const trackingType = input.trackingType === 'individual' ? 'individual' : 'bulk';
  const total = trackingType === 'individual' ? 1 : Math.max(1, Math.floor(Number(input.quantityTotal) || 0));
  if (trackingType === 'bulk' && (!Number.isFinite(Number(input.quantityTotal)) || Number(input.quantityTotal) < 1)) {
    return { ok: false, error: 'Quantity must be at least 1.' };
  }
  const minStock = Math.max(0, Math.floor(Number(input.minStock) || 0));
  let created = null;
  mutate((s) => {
    created = {
      id: uid('itm'),
      itemCode: nextItemCode(s),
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
      qrSalt: uid('salt'),
      archived: false,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    return {
      ...s,
      inventory: [created, ...s.inventory],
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

export function updateItem(itemId, input, actor) {
  if (!isAdmin(actor)) return { ok: false, error: 'Only administrators can edit inventory.' };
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
  if (!isAdmin(actor)) return { ok: false, error: 'Only administrators can archive inventory.' };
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
  if (!isAdmin(actor)) return { ok: false, error: 'Only administrators can restore inventory.' };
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
  if (!isAdmin(actor)) return { ok: false, error: 'Only administrators can reissue QR labels.' };
  const state = getState();
  const item = state.inventory.find((i) => i.id === itemId);
  if (!item) return { ok: false, error: 'Item not found.' };
  const updated = { ...item, qrSalt: uid('salt'), updatedAt: nowIso() };
  fsSet('inventory', itemId, updated);
  mutate((s) => ({
    ...s,
    inventory: s.inventory.map((it) => (it.id === itemId ? updated : it)),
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
  if (!isAdmin(actor)) return { ok: false, error: 'Only administrators can delete inventory.' };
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
  fsDelete('inventory', itemId);
  mutate((s) => ({
    ...s,
    inventory: s.inventory.filter((it) => it.id !== itemId),
    logs: addLog(s, {
      type: 'inventory',
      action: 'Item deleted',
      detail: `${item.name} (${item.itemCode}) was permanently deleted from inventory by ${actorName(actor)}.`,
      actorName: actorName(actor),
    }),
  }));
  return { ok: true, item };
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
  if (!isAdmin(actor)) return { ok: false, error: 'Only administrators can allocate equipment.' };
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
  if (!isAdmin(actor)) return { ok: false, error: 'Only administrators can process returns.' };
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
  if (!isAdmin(actor)) return { ok: false, error: 'Only administrators can review return requests.' };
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
  if (!isAdmin(actor)) return { ok: false, error: 'Only administrators can add participants.' };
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
    rollNo: String(input.rollNo || '').trim() || `RV-${String(100 + state.users.length).padStart(3, '0')}`,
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
  if (!isAdmin(actor)) return { ok: false, error: 'Only administrators can edit participants.' };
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
  const updatedPatch = {
    name,
    email,
    phone: String(patch.phone ?? user.phone).trim(),
    rollNo: String(patch.rollNo ?? user.rollNo).trim(),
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

export function approveParticipant(userId, actor) {
  if (!isAdmin(actor)) return { ok: false, error: 'Only administrators can approve participants.' };
  const state = getState();
  const user = state.users.find((u) => u.id === userId && u.role === 'participant');
  if (!user) return { ok: false, error: 'Participant not found.' };
  const timestamp = nowIso();
  const patch = {
    active: true,
    approvalStatus: 'approved',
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
      body: `Welcome to RoboVault! Your account was approved by ${actorName(actor)}.`,
      type: 'success',
      link: '/app',
    }),
    logs: addLog(s, {
      type: 'participant',
      action: 'Account approved',
      detail: `${user.name} (${user.email}) was approved and activated by ${actorName(actor)}.`,
      actorName: actorName(actor),
    }),
  }));
  return { ok: true };
}

export function rejectParticipant(userId, reason, actor) {
  if (!isAdmin(actor)) return { ok: false, error: 'Only administrators can decline participants.' };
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
  if (!isAdmin(actor)) return { ok: false, error: 'Only administrators can change account status.' };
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

export function updateOwnProfile(userId, patch) {
  const state = getState();
  const user = state.users.find((u) => u.id === userId);
  if (!user) return { ok: false, error: 'Account not found.' };
  const name = String(patch.name ?? user.name).trim();
  if (name.length < 2) return { ok: false, error: 'Full name is required.' };
  const updatedPatch = {
    name,
    phone: String(patch.phone ?? user.phone).trim(),
    rollNo: String(patch.rollNo ?? user.rollNo ?? '').trim(),
    team: String(patch.team ?? user.team ?? '').trim(),
    title: String(patch.title ?? user.title ?? '').trim(),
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

// ---------------------------------------------------------------- finance
export function addPrizeMoney(input, actor) {
  if (!isAdmin(actor)) return { ok: false, error: 'Only administrators can record prize money.' };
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
  if (!isAdmin(actor)) return { ok: false, error: 'Only administrators can record purchases.' };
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

// ---------------------------------------------------------------- settings
export function updateSettings(patch, actor) {
  if (!isAdmin(actor)) return { ok: false, error: 'Only administrators can change settings.' };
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
