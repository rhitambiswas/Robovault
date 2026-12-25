// Derived data selectors. Every screen reads from these helpers so switching the
// demo store for Firestore only requires re-implementing these queries.

export function itemStatus(item) {
  if (!item) return 'archived';
  if (item.archived) return 'archived';
  if (item.quantityAvailable <= 0) return 'out';
  if (item.quantityAvailable <= item.minStock) return 'low';
  return 'available';
}

export function allocationStatus(allocation, returnRequests = [], now = Date.now()) {
  if (allocation.returnedAt) return 'returned';
  const hasPending = returnRequests.some(
    (r) => r.allocationId === allocation.id && r.status === 'pending',
  );
  if (hasPending) return 'return_requested';
  const due = allocation.expectedReturnAt ? new Date(allocation.expectedReturnAt).getTime() : null;
  if (due && due < now) return 'overdue';
  return 'active';
}

export function visibleAllocations(allocations, returnRequests, now = Date.now()) {
  return allocations.map((a) => ({ ...a, status: allocationStatus(a, returnRequests, now) }));
}

export function activeAllocationsFor(allocations, filter = {}) {
  const { itemId, participantId } = filter;
  return allocations.filter(
    (a) =>
      !a.returnedAt &&
      a.quantity > 0 &&
      (!itemId || a.itemId === itemId) &&
      (!participantId || a.participantId === participantId),
  );
}

export function aggregate(state) {
  const activeItems = state.inventory.filter((i) => !i.archived);
  const totalUnits = activeItems.reduce((sum, i) => sum + (Number(i.quantityTotal) || 0), 0);
  const availableUnits = activeItems.reduce((sum, i) => sum + (Number(i.quantityAvailable) || 0), 0);
  const allocatedUnits = Math.max(0, totalUnits - availableUnits);
  const participants = state.users.filter((u) => u.role === 'participant');
  const pendingVerification = participants.filter((u) => u.approvalStatus === 'pending_verification');
  const pendingApprovals = participants.filter((u) => u.approvalStatus === 'pending');
  const rejectedParticipants = participants.filter((u) => u.approvalStatus === 'rejected');
  const activeParticipants = participants.filter(
    (u) => u.active && (!u.approvalStatus || u.approvalStatus === 'approved'),
  );
  const activeAllocs = state.allocations.filter((a) => !a.returnedAt && a.quantity > 0);
  const pendingReturns = state.returnRequests.filter((r) => r.status === 'pending');
  const pendingReturnUnits = pendingReturns.reduce((s, r) => s + r.quantity, 0);
  const overdueAllocs = activeAllocs.filter((a) => new Date(a.expectedReturnAt).getTime() < Date.now());
  const lowStock = activeItems
    .filter((i) => i.quantityAvailable <= i.minStock)
    .sort((a, b) => a.quantityAvailable - b.quantityAvailable);

  const totalPrize = state.prizes.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const totalExpenses = state.purchases.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const balance = totalPrize - totalExpenses;

  return {
    activeItems,
    itemTypes: activeItems.length,
    totalUnits,
    availableUnits,
    allocatedUnits,
    utilization: totalUnits ? Math.round((allocatedUnits / totalUnits) * 100) : 0,
    participants,
    pendingVerification,
    pendingApprovals,
    rejectedParticipants,
    activeParticipants,
    activeAllocs,
    activeAllocUnits: activeAllocs.reduce((s, a) => s + a.quantity, 0),
    pendingReturns,
    pendingReturnUnits,
    overdueAllocs,
    lowStock,
    totalPrize,
    totalExpenses,
    balance,
    archivedCount: state.inventory.filter((i) => i.archived).length,
  };
}

export function inventoryByCategory(items) {
  const map = new Map();
  items
    .filter((i) => !i.archived)
    .forEach((item) => {
      const cur = map.get(item.category) || { category: item.category, total: 0, available: 0, items: 0 };
      cur.total += item.quantityTotal;
      cur.available += item.quantityAvailable;
      cur.items += 1;
      map.set(item.category, cur);
    });
  return [...map.values()].sort((a, b) => b.total - a.total);
}

export function categoryOptions(state) {
  return [...new Set(state.inventory.map((i) => i.category))].sort((a, b) => a.localeCompare(b));
}

export function monthlyFinance(prizes, purchases, months = 6, now = new Date()) {
  const buckets = [];
  for (let i = months - 1; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    buckets.push({
      key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
      label: d.toLocaleDateString('en-IN', { month: 'short' }),
      year: d.getFullYear(),
      income: 0,
      expense: 0,
    });
  }
  const index = new Map(buckets.map((b, i) => [b.key, i]));
  const add = (date, field, amount) => {
    const d = new Date(date);
    if (Number.isNaN(d.getTime())) return;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    if (index.has(key)) buckets[index.get(key)][field] += Number(amount) || 0;
  };
  prizes.forEach((p) => add(p.date, 'income', p.amount));
  purchases.forEach((p) => add(p.date, 'expense', p.amount));
  return buckets;
}

export function ledger(prizes, purchases) {
  const income = prizes.map((p) => ({
    id: p.id,
    type: 'income',
    title: p.source,
    category: p.category || 'Prize money',
    amount: Number(p.amount) || 0,
    date: p.date,
    note: p.note || '',
    method: '—',
    recordedBy: p.recordedBy || 'Admin',
    itemId: null,
  }));
  const expense = purchases.map((p) => ({
    id: p.id,
    type: 'expense',
    title: p.title,
    category: p.category || 'Purchase',
    amount: -(Number(p.amount) || 0),
    date: p.date,
    note: p.note || '',
    method: p.paymentMethod || '—',
    vendor: p.vendor || '',
    quantity: p.quantity || 1,
    recordedBy: p.recordedBy || 'Admin',
    itemId: p.itemId || null,
  }));
  return [...income, ...expense].sort((a, b) => new Date(b.date) - new Date(a.date));
}

export function notificationsFor(state, user) {
  if (!user) return [];
  const audience = user.role === 'admin' ? 'admin' : user.id;
  return state.notifications
    .filter((n) => n.audience === audience)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

export function unreadCountFor(state, user) {
  return notificationsFor(state, user).filter((n) => !n.read).length;
}

export function participantSummary(state, participantId) {
  return state.allocations.filter((a) => a.participantId === participantId);
}

export function findItem(state, itemId) {
  return state.inventory.find((i) => i.id === itemId);
}

export function findUser(state, userId) {
  return state.users.find((u) => u.id === userId);
}

/** Packing progress helper for an event carry list. */
export function carryListStats(list) {
  const items = Array.isArray(list?.items) ? list.items : [];
  const totalTypes = items.length;
  const packedTypes = items.filter((i) => (Number(i.packedQty) || 0) >= (Number(i.quantity) || 1)).length;
  const totalUnits = items.reduce((s, i) => s + (Number(i.quantity) || 0), 0);
  const packedUnits = items.reduce(
    (s, i) => s + Math.min(Number(i.quantity) || 0, Number(i.packedQty) || 0),
    0,
  );
  const percent = totalUnits > 0 ? Math.round((packedUnits / totalUnits) * 100) : 0;
  return {
    totalTypes,
    packedTypes,
    unpackedTypes: Math.max(0, totalTypes - packedTypes),
    totalUnits,
    packedUnits,
    remainingUnits: Math.max(0, totalUnits - packedUnits),
    percent,
    isComplete: totalTypes > 0 && packedTypes === totalTypes,
  };
}
