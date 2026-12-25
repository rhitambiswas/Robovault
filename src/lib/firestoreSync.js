import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import { mutate } from './store';
import { isStaffUser } from './permissions';
import { buildSeed } from './seed';

/**
 * Strip undefined values recursively because Firestore rejects undefined fields.
 */
export function sanitizeForFirestore(value) {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForFirestore(item)).filter((item) => item !== undefined);
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (v === undefined) continue;
      // Never store plaintext passwords in Firestore.
      if (k === 'password') continue;
      out[k] = sanitizeForFirestore(v);
    }
    return out;
  }
  return value;
}

const DEFAULT_SETTINGS = {
  teamName: 'RoboVault Robotics Lab',
  season: '2026–27',
  currency: 'INR',
  defaultMinStock: 5,
  lowStockAlerts: true,
  returnReminders: true,
  weeklyDigest: false,
  teamLogo: '',
  idCardTerms: '',
};

let activeUnsubs = [];
let activeSyncUserId = null;
let activeSyncStaff = null;

export function stopFirestoreSync() {
  activeUnsubs.forEach((unsub) => {
    try {
      unsub();
    } catch {
      /* ignore */
    }
  });
  activeUnsubs = [];
  activeSyncUserId = null;
  activeSyncStaff = null;
}

export function isFirestoreSyncActive() {
  return activeUnsubs.length > 0;
}

function handleSnapshotError(label, err) {
  console.warn(`[RoboVault Firestore] Listener error on ${label}:`, err?.code || err?.message || err);
}

/**
 * Return an empty workspace skeleton so authenticated Firebase users never see
 * stale local demo records mixed with live Firestore documents.
 */
export function emptyWorkspace(currentUser) {
  return {
    version: 'firestore',
    seededAt: new Date().toISOString(),
    users: currentUser ? [currentUser] : [],
    inventory: [],
    allocations: [],
    returnRequests: [],
    carryLists: [],
    deletedItems: [],
    canceledIdCards: [],
    qrRegistry: [],
    bags: [],
    bagContents: [],
    bagAuditLogs: [],
    prizes: [],
    purchases: [],
    notifications: [],
    logs: [],
    settings: { ...DEFAULT_SETTINGS },
  };
}

/**
 * Fetch a single user profile document from Firestore.
 */
export async function fetchUserProfile(uid) {
  const snap = await getDoc(doc(db, 'users', uid));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() };
}

/**
 * Create a new participant profile document awaiting email verification first,
 * then admin approval. Must satisfy firestore.rules.
 */
export async function createPendingUserProfile(uid, profile) {
  const now = new Date().toISOString();
  const payload = sanitizeForFirestore({
    id: uid,
    uid,
    role: 'participant',
    name: String(profile.name || '').trim(),
    email: String(profile.email || '').trim().toLowerCase(),
    phone: String(profile.phone || '').trim(),
    rollNo: String(profile.rollNo || '').trim(),
    team: String(profile.team || '').trim() || 'General',
    title: String(profile.title || '').trim() || 'Team Member',
    event: String(profile.event || '').trim(),
    active: false,
    emailVerified: false,
    approvalStatus: 'pending_verification',
    rejectionReason: '',
    createdAt: now,
    updatedAt: now,
  });
  await setDoc(doc(db, 'users', uid), payload);
  return payload;
}

/**
 * After Firebase Auth confirms emailVerified === true (and token is refreshed),
 * move the participant from 'pending_verification' to 'pending' (admin approval queue).
 */
export async function markUserEmailVerified(uid) {
  const now = new Date().toISOString();
  await updateDoc(doc(db, 'users', uid), {
    emailVerified: true,
    approvalStatus: 'pending',
    updatedAt: now,
  });
}

/**
 * Start real-time Firestore listeners scoped to the signed-in user's role.
 */
export function startFirestoreSync(user, onReady) {
  if (!user?.id) return () => {};
  const staffNow = isStaffUser(user);
  if (activeSyncUserId === user.id && activeUnsubs.length > 0 && activeSyncStaff === staffNow) {
    onReady?.();
    return stopFirestoreSync;
  }

  stopFirestoreSync();
  activeSyncUserId = user.id;
  activeSyncStaff = staffNow;

  // Reset store to live workspace shape with the signed-in user immediately.
  mutate(() => emptyWorkspace(user));

  const isAdmin = user.role === 'admin';
  // Participants with delegated admin access load the same collections as admins.
  // Firestore security rules decide which documents they can read or write.
  const fullAccess = isAdmin || isStaffUser(user);
  const loaded = new Set();
  const expected = fullAccess
    ? ['users', 'inventory', 'allocations', 'returnRequests', 'carryLists', 'deletedItems', 'canceledIdCards', 'qrRegistry', 'bags', 'bagContents', 'bagAuditLogs', 'prizes', 'purchases', 'notifications', 'logs', 'settings']
    : ['users', 'inventory', 'allocations', 'returnRequests', 'carryLists', 'notifications', 'settings'];

  let readyCalled = false;
  const markLoaded = (key) => {
    loaded.add(key);
    if (!readyCalled && expected.every((k) => loaded.has(k))) {
      readyCalled = true;
      onReady?.();
    }
  };

  // Fallback timeout so UI never stalls waiting for listeners on slow/offline networks.
  const readyTimer = setTimeout(() => {
    if (!readyCalled) {
      readyCalled = true;
      onReady?.();
    }
  }, 4000);

  const register = (unsub) => activeUnsubs.push(unsub);
  register(() => clearTimeout(readyTimer));

  if (fullAccess) {
    register(
      onSnapshot(
        collection(db, 'users'),
        (snap) => {
          const users = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          mutate((s) => ({ ...s, users }));
          markLoaded('users');
        },
        (err) => {
          handleSnapshotError('users', err);
          markLoaded('users');
        },
      ),
    );
  } else {
    register(
      onSnapshot(
        doc(db, 'users', user.id),
        (snap) => {
          if (snap.exists()) {
            const own = { id: snap.id, ...snap.data() };
            mutate((s) => ({
              ...s,
              users: [own, ...s.users.filter((u) => u.id !== own.id && u.role === 'admin')],
            }));
          } else {
            mutate((s) => ({
              ...s,
              users: s.users.filter((u) => u.id !== user.id),
            }));
          }
          markLoaded('users');
        },
        (err) => {
          handleSnapshotError('users/self', err);
          markLoaded('users');
        },
      ),
    );
  }

  register(
    onSnapshot(
      collection(db, 'inventory'),
      (snap) => {
        const inventory = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
        mutate((s) => ({ ...s, inventory }));
        markLoaded('inventory');
      },
      (err) => {
        handleSnapshotError('inventory', err);
        markLoaded('inventory');
      },
    ),
  );

  const allocRef = fullAccess
    ? collection(db, 'allocations')
    : query(collection(db, 'allocations'), where('participantId', '==', user.id));
  register(
    onSnapshot(
      allocRef,
      (snap) => {
        const allocations = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => String(b.allocatedAt || '').localeCompare(String(a.allocatedAt || '')));
        mutate((s) => ({ ...s, allocations }));
        markLoaded('allocations');
      },
      (err) => {
        handleSnapshotError('allocations', err);
        markLoaded('allocations');
      },
    ),
  );

  const reqRef = fullAccess
    ? collection(db, 'returnRequests')
    : query(collection(db, 'returnRequests'), where('participantId', '==', user.id));
  register(
    onSnapshot(
      reqRef,
      (snap) => {
        const returnRequests = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        mutate((s) => ({ ...s, returnRequests }));
        markLoaded('returnRequests');
      },
      (err) => {
        handleSnapshotError('returnRequests', err);
        markLoaded('returnRequests');
      },
    ),
  );

  if (fullAccess) {
    register(
      onSnapshot(
        collection(db, 'prizes'),
        (snap) => {
          const prizes = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
          mutate((s) => ({ ...s, prizes }));
          markLoaded('prizes');
        },
        (err) => {
          handleSnapshotError('prizes', err);
          markLoaded('prizes');
        },
      ),
    );

    register(
      onSnapshot(
        collection(db, 'purchases'),
        (snap) => {
          const purchases = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
          mutate((s) => ({ ...s, purchases }));
          markLoaded('purchases');
        },
        (err) => {
          handleSnapshotError('purchases', err);
          markLoaded('purchases');
        },
      ),
    );

    register(
      onSnapshot(
        collection(db, 'logs'),
        (snap) => {
          const logs = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
            .slice(0, 400);
          mutate((s) => ({ ...s, logs }));
          markLoaded('logs');
        },
        (err) => {
          handleSnapshotError('logs', err);
          markLoaded('logs');
        },
      ),
    );
  }

  const notifRef = fullAccess
    ? collection(db, 'notifications')
    : query(collection(db, 'notifications'), where('audience', '==', user.id));
  register(
    onSnapshot(
      notifRef,
      (snap) => {
        const notifications = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        mutate((s) => ({ ...s, notifications }));
        markLoaded('notifications');
      },
      (err) => {
        handleSnapshotError('notifications', err);
        markLoaded('notifications');
      },
    ),
  );

  register(
    onSnapshot(
      collection(db, 'carryLists'),
      (snap) => {
        const carryLists = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
        mutate((s) => ({ ...s, carryLists }));
        markLoaded('carryLists');
      },
      (err) => {
        handleSnapshotError('carryLists', err);
        markLoaded('carryLists');
      },
    ),
  );

  if (fullAccess) {
    register(
      onSnapshot(
        collection(db, 'deletedItems'),
        (snap) => {
          const deletedItems = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => String(b.deletedAt || '').localeCompare(String(a.deletedAt || '')));
          mutate((s) => ({ ...s, deletedItems }));
          markLoaded('deletedItems');
        },
        (err) => {
          handleSnapshotError('deletedItems', err);
          markLoaded('deletedItems');
        },
      ),
    );

    register(
      onSnapshot(
        collection(db, 'canceledIdCards'),
        (snap) => {
          const canceledIdCards = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => String(b.canceledAt || '').localeCompare(String(a.canceledAt || '')));
          mutate((s) => ({ ...s, canceledIdCards }));
          markLoaded('canceledIdCards');
        },
        (err) => {
          handleSnapshotError('canceledIdCards', err);
          markLoaded('canceledIdCards');
        },
      ),
    );

    register(
      onSnapshot(
        collection(db, 'qrRegistry'),
        (snap) => {
          const qrRegistry = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          mutate((s) => ({ ...s, qrRegistry }));
          markLoaded('qrRegistry');
        },
        (err) => {
          handleSnapshotError('qrRegistry', err);
          markLoaded('qrRegistry');
        },
      ),
    );

    // Bag Management collections (admin only).
    register(
      onSnapshot(
        collection(db, 'bags'),
        (snap) => {
          const bags = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => String(b.registrationDate || '').localeCompare(String(a.registrationDate || '')));
          mutate((s) => ({ ...s, bags }));
          markLoaded('bags');
        },
        (err) => {
          handleSnapshotError('bags', err);
          markLoaded('bags');
        },
      ),
    );

    register(
      onSnapshot(
        collection(db, 'bagContents'),
        (snap) => {
          const bagContents = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          mutate((s) => ({ ...s, bagContents }));
          markLoaded('bagContents');
        },
        (err) => {
          handleSnapshotError('bagContents', err);
          markLoaded('bagContents');
        },
      ),
    );

    register(
      onSnapshot(
        collection(db, 'bagAuditLogs'),
        (snap) => {
          const bagAuditLogs = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
            .slice(0, 500);
          mutate((s) => ({ ...s, bagAuditLogs }));
          markLoaded('bagAuditLogs');
        },
        (err) => {
          handleSnapshotError('bagAuditLogs', err);
          markLoaded('bagAuditLogs');
        },
      ),
    );
  }

  register(
    onSnapshot(
      doc(db, 'settings', 'workspace'),
      (snap) => {
        if (snap.exists()) {
          mutate((s) => ({ ...s, settings: { ...DEFAULT_SETTINGS, ...snap.data() } }));
        }
        markLoaded('settings');
      },
      (err) => {
        handleSnapshotError('settings', err);
        markLoaded('settings');
      },
    ),
  );

  return stopFirestoreSync;
}

// ------------------------------------------------------------ write helpers
export function fsSet(colName, docId, data) {
  if (!colName || !docId || !isFirestoreSyncActive()) return;
  setDoc(doc(db, colName, docId), sanitizeForFirestore(data), { merge: true }).catch((err) => {
    console.warn(`[RoboVault Firestore] Failed to set ${colName}/${docId}:`, err);
  });
}

export function fsUpdate(colName, docId, patch) {
  if (!colName || !docId || !isFirestoreSyncActive()) return Promise.resolve(true);
  return updateDoc(doc(db, colName, docId), sanitizeForFirestore(patch)).then(
    () => true,
    (err) => {
      console.warn(`[RoboVault Firestore] Failed to update ${colName}/${docId}:`, err);
      return false;
    },
  );
}

export function fsDelete(colName, docId) {
  if (!colName || !docId || !isFirestoreSyncActive()) return;
  deleteDoc(doc(db, colName, docId)).catch((err) => {
    console.warn(`[RoboVault Firestore] Failed to delete ${colName}/${docId}:`, err);
  });
}

export function fsSetSettings(settings) {
  if (!isFirestoreSyncActive()) return;
  setDoc(doc(db, 'settings', 'workspace'), sanitizeForFirestore(settings), { merge: true }).catch((err) => {
    console.warn('[RoboVault Firestore] Failed to save settings:', err);
  });
}

/**
 * Optional one-click action for admins to populate an empty Firestore project
 * with RoboVault's sample inventory, finance records, and settings.
 * Does NOT overwrite existing real admin/participant auth accounts.
 */
export async function seedSampleDataToFirestore(adminUser) {
  const seed = buildSeed();
  const batch = writeBatch(db);

  for (const item of seed.inventory) {
    batch.set(doc(db, 'inventory', item.id), sanitizeForFirestore(item), { merge: true });
  }
  for (const prize of seed.prizes) {
    batch.set(doc(db, 'prizes', prize.id), sanitizeForFirestore(prize), { merge: true });
  }
  for (const purchase of seed.purchases) {
    batch.set(doc(db, 'purchases', purchase.id), sanitizeForFirestore(purchase), { merge: true });
  }
  batch.set(doc(db, 'settings', 'workspace'), sanitizeForFirestore(seed.settings), { merge: true });

  const logEntry = {
    id: `log_seed_${Date.now()}`,
    type: 'system',
    action: 'Sample data loaded',
    detail: `${adminUser?.name || 'Admin'} loaded sample inventory, finance records and settings into Firestore.`,
    actorName: adminUser?.name || 'Admin',
    createdAt: new Date().toISOString(),
  };
  batch.set(doc(db, 'logs', logEntry.id), sanitizeForFirestore(logEntry));

  await batch.commit();
}

