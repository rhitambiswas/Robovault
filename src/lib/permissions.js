// Delegated admin access.
// The main administrator can give a participant access to some admin sections.
// Each section has a level: view only, entry only, or total control.

export const ADMIN_MODULES = [
  { key: 'inventory', label: 'Inventory', path: '/admin/inventory', description: 'Stock items, labels, archiving and damage/remove.' },
  { key: 'scanner', label: 'QR Scanner', path: '/admin/scan', description: 'Scan item and member QR codes to allocate or return.' },
  { key: 'id-cards', label: 'ID Cards', path: '/admin/id-cards', description: 'Member ID cards, photos and card design.' },
  { key: 'allocations', label: 'Allocations', path: '/admin/allocations', description: 'Allocated equipment and return processing.' },
  { key: 'carry', label: 'Things to Carry', path: '/admin/carry', description: 'Event packing lists and packing status.' },
  { key: 'event-roster', label: 'Event Manifest', path: '/admin/event-roster', description: 'Event roster and manifest PDFs.' },
  { key: 'participants', label: 'Participants', path: '/admin/participants', description: 'Team accounts, approvals and details.' },
  { key: 'returns', label: 'Returns', path: '/admin/returns', description: 'Return requests and return review.' },
  { key: 'bags', label: 'Bag Management', path: '/admin/bags', description: 'Bags, contents, bag scanner and reports.' },
  { key: 'finance', label: 'Finance', path: '/admin/finance', description: 'Prize money, purchases and the finance ledger.' },
  { key: 'purchases', label: 'Purchases', path: '/admin/purchases', description: 'Purchase records.' },
  { key: 'reports', label: 'Reports', path: '/admin/reports', description: 'Inventory and usage reports.' },
  { key: 'logs', label: 'Activity Logs', path: '/admin/logs', description: 'Activity history.' },
  { key: 'settings', label: 'Settings', path: '/admin/settings', description: 'Workspace settings.' },
];

export const ACCESS_LEVELS = [
  {
    key: 'view',
    label: 'View only',
    rank: 1,
    description: 'Can open this section and read the data. Cannot add or change anything.',
  },
  {
    key: 'entry',
    label: 'Entry only',
    rank: 2,
    description: 'Can add new records and do daily actions. Cannot edit or delete existing records.',
  },
  {
    key: 'full',
    label: 'Total control',
    rank: 3,
    description: 'Can view, add, edit and delete everything in this section.',
  },
];

// Admin paths that belong to each module, including sub-pages.
const PATH_TO_MODULE = [
  ['/admin/inventory', 'inventory'],
  ['/admin/add-item', 'inventory'],
  ['/admin/labels', 'inventory'],
  ['/admin/id-cards', 'id-cards'],
  ['/admin/scan', 'scanner'],
  ['/admin/allocations', 'allocations'],
  ['/admin/carry', 'carry'],
  ['/admin/event-roster', 'event-roster'],
  ['/admin/participants', 'participants'],
  ['/admin/returns', 'returns'],
  ['/admin/finance', 'finance'],
  ['/admin/purchases', 'purchases'],
  ['/admin/reports', 'reports'],
  ['/admin/bags', 'bags'],
  ['/admin/bag-registration', 'bags'],
  ['/admin/bag-scanner', 'bags'],
  ['/admin/bag-contents', 'bags'],
  ['/admin/bag-reports', 'bags'],
  ['/admin/logs', 'logs'],
  ['/admin/settings', 'settings'],
];

const MODULE_KEYS = new Set(ADMIN_MODULES.map((m) => m.key));
const LEVEL_BY_KEY = Object.fromEntries(ACCESS_LEVELS.map((l) => [l.key, l]));

/** Clean any stored permissions into { moduleKey: level }. */
export function normalizePermissions(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean = {};
  Object.entries(raw).forEach(([key, value]) => {
    if (MODULE_KEYS.has(key) && LEVEL_BY_KEY[value]) clean[key] = value;
  });
  return clean;
}

export function levelRank(level) {
  return LEVEL_BY_KEY[level]?.rank || 0;
}

export function levelMeta(level) {
  return LEVEL_BY_KEY[level] || null;
}

/** Access level for a user in a module. Admins always have total control. */
export function levelFor(user, moduleKey) {
  if (!user) return null;
  if (user.role === 'admin') return 'full';
  return normalizePermissions(user.permissions)[moduleKey] || null;
}

/** True when the user has at least the given level in the module. */
export function canAccess(user, moduleKey, minLevel = 'view') {
  const level = levelFor(user, moduleKey);
  if (!level) return false;
  return levelRank(level) >= levelRank(minLevel);
}

export function canAnyAccess(user, moduleKeys, minLevel = 'view') {
  return moduleKeys.some((key) => canAccess(user, key, minLevel));
}

/** Modules granted to a participant, with their level. Admin gets everything. */
export function modulesWithAccess(user) {
  if (!user) return [];
  if (user.role === 'admin') {
    return ADMIN_MODULES.map((m) => ({ ...m, level: 'full' }));
  }
  const perms = normalizePermissions(user.permissions);
  return ADMIN_MODULES.filter((m) => perms[m.key]).map((m) => ({ ...m, level: perms[m.key] }));
}

/** True when the user can enter the admin workspace (admin or any permission). */
export function isStaffUser(user) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return Object.keys(normalizePermissions(user.permissions)).length > 0;
}

export function moduleByKey(moduleKey) {
  return ADMIN_MODULES.find((m) => m.key === moduleKey) || null;
}

/** Find the module that owns an admin path. `/admin` (Overview) returns null. */
export function moduleForPath(pathname = '') {
  const clean = String(pathname || '').split('?')[0];
  if (!clean.startsWith('/admin')) return null;
  const match = PATH_TO_MODULE
    .filter(([prefix]) => clean === prefix || clean.startsWith(`${prefix}/`))
    .sort((a, b) => b[0].length - a[0].length)[0];
  return match ? match[1] : null;
}

/** First admin page a participant with access can open. */
export function firstAdminPath(user) {
  if (!user) return null;
  if (user.role === 'admin') return '/admin';
  const first = modulesWithAccess(user)[0];
  return first ? first.path : null;
}

export function accessDeniedMessage(user, moduleKey, minLevel = 'view') {
  const mod = moduleByKey(moduleKey);
  const label = mod?.label || 'this section';
  const level = levelFor(user, moduleKey);
  if (!level) {
    return `You do not have access to ${label}. Ask the main admin to give you access.`;
  }
  const meta = levelMeta(minLevel);
  return `You have view only access to ${label}. You need ${meta?.label?.toLowerCase() || minLevel} access to do this.`;
}

/** True when a user may do an action in any of the given modules. */
export function canUseAnyModule(user, moduleKeys, minLevel = 'entry') {
  return canAnyAccess(user, moduleKeys, minLevel);
}
