import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  ExternalLink,
  FileText,
  History,
  IdCard,
  LayoutDashboard,
  LogOut,
  Package,
  PackageCheck,
  PanelLeftClose,
  PanelLeftOpen,
  ScanLine,
  Search,
  Settings,
  ShoppingCart,
  Trophy,
  Undo2,
  User,
  Users,
  ShieldCheck,
  ArrowLeft,
  Wallet,
} from 'lucide-react';
import { Logo } from '../components/Logo';
import { Avatar, Badge, Button } from '../components/ui';
import NotificationsDrawer from '../components/layout/NotificationsDrawer';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../lib/store';
import { aggregate, unreadCountFor } from '../lib/metrics';
import { cn } from '../lib/utils';
import { canAccess, firstAdminPath, levelFor, levelMeta, moduleByKey, moduleForPath } from '../lib/permissions';

const NAV_GROUPS = [
  {
    label: 'Workspace',
    items: [
      { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true, module: null },
      { to: '/admin/inventory', label: 'Inventory', icon: Package, module: 'inventory' },
      { to: '/admin/id-cards', label: 'ID Cards', icon: IdCard, module: 'id-cards' },
      { to: '/admin/scan', label: 'QR Scanner', icon: ScanLine, module: 'scanner' },
    ],
  },
  {
    label: 'Operations',
    items: [
      { to: '/admin/allocations', label: 'Allocations', icon: ClipboardList, module: 'allocations' },
      { to: '/admin/carry', label: 'Things to Carry', icon: PackageCheck, module: 'carry' },
      { to: '/admin/event-roster', label: 'Event Manifest', icon: Trophy, module: 'event-roster' },
      { to: '/admin/participants', label: 'Participants', icon: Users, badge: 'approvals', module: 'participants' },
      { to: '/admin/returns', label: 'Returns', icon: Undo2, badge: 'returns', module: 'returns' },
    ],
  },
  {
    label: 'Bag Management',
    items: [{ to: '/admin/bags', label: 'Bag Management', icon: Package, module: 'bags' }],
  },
  {
    label: 'Finance',
    items: [
      { to: '/admin/finance', label: 'Finance', icon: Wallet, module: 'finance' },
      { to: '/admin/purchases', label: 'Purchases', icon: ShoppingCart, module: 'purchases' },
      { to: '/admin/reports', label: 'Reports', icon: FileText, module: 'reports' },
    ],
  },
  {
    label: 'System',
    items: [
      { to: '/admin/logs', label: 'Activity Logs', icon: History, module: 'logs' },
      { to: '/admin/settings', label: 'Settings', icon: Settings, module: 'settings' },
    ],
  },
];

const ALL_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

const MOBILE_TABS = [
  { to: '/admin', label: 'Home', icon: LayoutDashboard, end: true, module: null },
  { to: '/admin/inventory', label: 'Inventory', icon: Package, module: 'inventory' },
  { to: '/admin/scan', label: 'Scan', icon: ScanLine, center: true, module: 'scanner' },
  { to: '/admin/finance', label: 'Finance', icon: Wallet, module: 'finance' },
];

function pageTitleFor(pathname) {
  if (pathname === '/admin') return 'Overview';
  if (pathname.startsWith('/admin/bag')) return 'Bag Management';
  const matches = ALL_ITEMS.filter((i) => i.to !== '/admin' && pathname.startsWith(i.to)).sort((a, b) => b.to.length - a.to.length);
  return matches[0]?.label || 'Overview';
}

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const state = useStore();
  const agg = useMemo(() => aggregate(state), [state]);
  const unread = useMemo(() => unreadCountFor(state, user), [state, user]);
  const navigate = useNavigate();
  const location = useLocation();
  const isAdminRole = user?.role === 'admin';

  // Only show sections this user can open. Admins see all sections.
  const visibleGroups = useMemo(
    () =>
      NAV_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter(
          (item) => isAdminRole || (item.module && canAccess(user, item.module, 'view')),
        ),
      })).filter((group) => group.items.length > 0),
    [user, isAdminRole],
  );
  const visibleItems = useMemo(() => visibleGroups.flatMap((group) => group.items), [visibleGroups]);
  const mobileTabs = useMemo(() => {
    if (isAdminRole) return MOBILE_TABS;
    const allowed = MOBILE_TABS.filter((tab) => tab.module && canAccess(user, tab.module, 'view'));
    if (allowed.length > 0) return allowed;
    const path = firstAdminPath(user);
    return path ? [{ to: path, label: 'Section', icon: LayoutDashboard }] : [];
  }, [user, isAdminRole]);

  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem('rv.admin.collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [mobileMenu, setMobileMenu] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [query, setQuery] = useState('');
  const profileRef = useRef(null);

  const pendingReturns = agg.pendingReturns.length;
  const pendingApprovals = agg.pendingApprovals.length;
  const currentTitle = pageTitleFor(location.pathname);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    setMobileMenu(false);
    setProfileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!profileOpen) return undefined;
    const onDown = (e) => {
      if (profileRef.current && !profileRef.current.contains(e.target)) setProfileOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [profileOpen]);

  const toggleCollapsed = () => {
    setCollapsed((v) => {
      const next = !v;
      try {
        window.localStorage.setItem('rv.admin.collapsed', next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const submitSearch = (e) => {
    e.preventDefault();
    const q = query.trim();
    navigate(q ? `/admin/inventory?q=${encodeURIComponent(q)}` : '/admin/inventory');
    setQuery('');
  };

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const badgeFor = (item) => {
    if (item.badge === 'returns') return pendingReturns;
    if (item.badge === 'approvals') return pendingApprovals;
    return 0;
  };

  return (
    <div className="min-h-dvh bg-[#F5F7FB]">
      {/* ------------------------------------------------------ Desktop sidebar */}
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-slate-200/80 bg-white transition-[width] duration-300 lg:flex',
          collapsed ? 'w-[78px]' : 'w-[264px]',
        )}
      >
        <div className={cn('flex h-16 shrink-0 items-center border-b border-slate-100', collapsed ? 'justify-center px-2' : 'justify-between px-4')}>
          <Logo to="/admin" compact={collapsed} />
          {!collapsed && (
            <button
              type="button"
              onClick={toggleCollapsed}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-navy-900"
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
            >
              <PanelLeftClose className="h-[18px] w-[18px]" />
            </button>
          )}
        </div>

        {collapsed && (
          <button
            type="button"
            onClick={toggleCollapsed}
            className="mx-auto mt-3 flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-navy-900"
            aria-label="Expand sidebar"
            title="Expand sidebar"
          >
            <PanelLeftOpen className="h-[18px] w-[18px]" />
          </button>
        )}

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Admin sections">
          {visibleGroups.map((group) => (
            <div key={group.label}>
              {!collapsed && (
                <p className="mb-1.5 px-3 text-[10.5px] font-bold uppercase tracking-[0.14em] text-slate-400">{group.label}</p>
              )}
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const count = badgeFor(item);
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      title={collapsed ? item.label : undefined}
                      className={({ isActive }) =>
                        cn(
                          'group relative flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors',
                          isActive ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-50 hover:text-navy-900',
                          collapsed && 'justify-center px-0',
                        )
                      }
                    >
                      {({ isActive }) => (
                        <>
                          {isActive && <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-blue-600" aria-hidden="true" />}
                          <span className="relative">
                            <Icon className={cn('h-[18px] w-[18px] shrink-0', isActive ? 'text-blue-600' : 'text-slate-400 group-hover:text-navy-700')} aria-hidden="true" />
                            {collapsed && count > 0 && (
                              <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-white" aria-hidden="true" />
                            )}
                          </span>
                          {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                          {!collapsed && count > 0 && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700">{count}</span>
                          )}
                        </>
                      )}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className={cn('shrink-0 border-t border-slate-100 p-3', collapsed && 'flex flex-col items-center gap-2')}>
          {!isAdminRole && (
            <Link
              to="/app"
              title={collapsed ? 'My workspace' : undefined}
              className={cn(
                'mb-1 flex min-h-[40px] items-center gap-3 rounded-xl px-3 text-sm font-semibold text-blue-700 transition hover:bg-blue-50',
                collapsed && 'justify-center px-0',
              )}
            >
              <ArrowLeft className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
              {!collapsed && <span>My workspace</span>}
            </Link>
          )}
          <div className={cn('flex items-center gap-3 rounded-xl bg-slate-50 p-2.5', collapsed && 'justify-center bg-transparent p-0')}>
            <Avatar name={user?.name} size="sm" tone="blue" />
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold text-navy-900">{user?.name}</p>
                <p className="truncate text-[11px] text-slate-500">{isAdminRole ? 'Administrator' : 'Staff access'}</p>
              </div>
            )}
            {!collapsed && (
              <button
                type="button"
                onClick={handleLogout}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-white hover:text-rose-600"
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>
          {collapsed && (
            <button
              type="button"
              onClick={handleLogout}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      </aside>

      {/* ------------------------------------------------------------- Content */}
      <div className={cn('flex min-h-dvh min-w-0 flex-col transition-[padding] duration-300', collapsed ? 'lg:pl-[78px]' : 'lg:pl-[264px]')}>
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200/70 bg-white/85 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          {/* Mobile brand */}
          <div className="flex min-w-0 items-center gap-2 lg:hidden">
            <Logo to="/admin" />
          </div>

          {/* Desktop breadcrumb + search */}
          <div className="hidden min-w-0 flex-1 items-center gap-4 lg:flex">
            <div className="flex min-w-0 items-center gap-1.5 text-sm">
              <span className="text-slate-400">Workspace</span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300" aria-hidden="true" />
              <span className="truncate font-semibold text-navy-900">{currentTitle}</span>
            </div>
            <form onSubmit={submitSearch} className="relative ml-auto w-64 xl:w-80" role="search">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search inventory…"
                aria-label="Search inventory"
                className="block min-h-[40px] w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-3 text-sm text-navy-900 placeholder:text-slate-400 transition focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-blue-500/10"
              />
            </form>
          </div>

          {/* Right actions */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <span className="hidden rounded-full border border-teal-200/70 bg-teal-50 px-2.5 py-1 text-[11px] font-semibold text-teal-700 xl:inline-flex">
              {state.version === 'firestore' ? 'Firebase · live sync' : 'Demo workspace · local data'}
            </span>
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              className="relative flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-navy-900"
              aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
            >
              <Bell className="h-[19px] w-[19px]" />
              {unread > 0 && (
                <span className="absolute right-2 top-2 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white ring-2 ring-white">
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </button>

            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => setProfileOpen((v) => !v)}
                className="flex min-h-[44px] items-center gap-2 rounded-xl px-1 transition hover:bg-slate-100 lg:pl-2 lg:pr-2.5"
                aria-haspopup="menu"
                aria-expanded={profileOpen}
                aria-label="Account menu"
              >
                <Avatar name={user?.name} size="sm" tone="blue" className="hidden sm:inline-flex" />
                <span className="hidden text-left lg:block">
                  <span className="block max-w-[130px] truncate text-[13px] font-semibold leading-tight text-navy-900">{user?.name}</span>
                  <span className="block text-[11px] leading-tight text-slate-500">{isAdminRole ? 'Administrator' : 'Staff access'}</span>
                </span>
                <ChevronDown className="hidden h-4 w-4 text-slate-400 lg:block" aria-hidden="true" />
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700 lg:hidden">
                  <User className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
              </button>

              <AnimatePresence>
                {profileOpen && (
                  <motion.div
                    role="menu"
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.98 }}
                    transition={{ duration: 0.14 }}
                    className="absolute right-0 top-full z-50 mt-2 w-60 origin-top-right overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 shadow-lift"
                  >
                    <div className="px-3 py-2.5">
                      <p className="truncate text-sm font-semibold text-navy-900">{user?.name}</p>
                      <p className="truncate text-xs text-slate-500">{user?.email}</p>
                    </div>
                    <div className="my-1 h-px bg-slate-100" />
                    {!isAdminRole && (
                      <Link
                        to="/app"
                        role="menuitem"
                        onClick={() => setProfileOpen(false)}
                        className="flex min-h-[44px] items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-blue-700 transition hover:bg-blue-50"
                      >
                        <ArrowLeft className="h-4 w-4 text-blue-500" aria-hidden="true" />
                        My workspace
                      </Link>
                    )}
                    <Link
                      to="/admin/settings"
                      role="menuitem"
                      onClick={() => setProfileOpen(false)}
                      className="flex min-h-[44px] items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-navy-800 transition hover:bg-slate-50"
                    >
                      <Settings className="h-4 w-4 text-slate-400" aria-hidden="true" />
                      Settings
                    </Link>
                    <Link
                      to="/"
                      role="menuitem"
                      onClick={() => setProfileOpen(false)}
                      className="flex min-h-[44px] items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-navy-800 transition hover:bg-slate-50"
                    >
                      <ExternalLink className="h-4 w-4 text-slate-400" aria-hidden="true" />
                      Public website
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogout}
                      className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-rose-600 transition hover:bg-rose-50"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      Sign out
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-12 lg:pt-7">
          <div className="mx-auto w-full max-w-[1400px]">
            {!isAdminRole && (() => {
              const modKey = moduleForPath(location.pathname);
              const mod = moduleByKey(modKey);
              const lvl = modKey ? levelFor(user, modKey) : null;
              const meta = levelMeta(lvl);
              if (!mod || !meta) return null;
              return (
                <div className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-[13px] leading-relaxed text-blue-900">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
                  <span>
                    <strong className="font-semibold">{meta.label}</strong> access to {mod.label}. {meta.description}
                  </span>
                </div>
              );
            })()}
            <Outlet />
          </div>
        </main>
      </div>

      {/* --------------------------------------------------- Mobile bottom nav */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
        aria-label="Mobile navigation"
      >
        <div className="mx-auto grid h-[64px] max-w-lg items-stretch px-1" style={{ gridTemplateColumns: `repeat(${mobileTabs.length + 1}, minmax(0, 1fr))` }}>
          {mobileTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive =
              tab.end ? location.pathname === tab.to : location.pathname.startsWith(tab.to.split('?')[0]);
            if (tab.center) {
              return (
                <NavLink key={tab.to} to={tab.to} className="relative flex flex-col items-center justify-end pb-1.5" aria-label="QR Scanner">
                  <span
                    className={cn(
                      'absolute -top-6 flex h-14 w-14 items-center justify-center rounded-2xl text-white shadow-lg transition-all',
                      isActive ? 'bg-blue-700 shadow-blue-700/35' : 'bg-blue-600 shadow-blue-600/35',
                    )}
                  >
                    <Icon className="h-6 w-6" aria-hidden="true" />
                  </span>
                  <span className={cn('text-[10.5px] font-semibold', isActive ? 'text-blue-700' : 'text-slate-500')}>{tab.label}</span>
                </NavLink>
              );
            }
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.end}
                className={cn('flex flex-col items-center justify-center gap-1', isActive ? 'text-blue-700' : 'text-slate-500')}
              >
                <Icon className="h-[21px] w-[21px]" aria-hidden="true" />
                <span className="text-[10.5px] font-semibold">{tab.label}</span>
              </NavLink>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenu(true)}
            className={cn('flex flex-col items-center justify-center gap-1', mobileMenu ? 'text-blue-700' : 'text-slate-500')}
            aria-label="Open more sections and profile"
          >
            <span className="relative flex h-[21px] w-[21px] items-center justify-center">
              <User className="h-[21px] w-[21px]" aria-hidden="true" />
              {(pendingReturns > 0 || pendingApprovals > 0) && <span className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-white" />}
            </span>
            <span className="text-[10.5px] font-semibold">Profile</span>
          </button>
        </div>
      </nav>

      {/* --------------------------------------------------------- More drawer */}
      <AnimatePresence>
        {mobileMenu && (
          <div className="fixed inset-0 z-[95] lg:hidden">
            <motion.div
              className="absolute inset-0 bg-navy-950/50 backdrop-blur-[2px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileMenu(false)}
              aria-hidden="true"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Profile and all sections"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 32, stiffness: 340 }}
              className="absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col overflow-hidden rounded-t-3xl bg-white shadow-lift"
            >
              <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-slate-200" aria-hidden="true" />
              <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={user?.name} size="md" tone="blue" />
                  <div className="min-w-0">
                    <p className="truncate font-display text-[15px] font-bold text-navy-900">{user?.name}</p>
                    <p className="truncate text-xs text-slate-500">{user?.email}</p>
                  </div>
                </div>
                <Badge tone="navy">{isAdminRole ? 'Admin' : 'Staff'}</Badge>
              </div>

              <div className="flex-1 overflow-y-auto px-4 pb-4">
                <p className="px-1 pb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-slate-400">All sections</p>
                <div className="grid grid-cols-2 gap-2">
                  {visibleItems.filter((i) => !['/admin'].includes(i.to)).map((item) => {
                    const Icon = item.icon;
                    const count = badgeFor(item);
                    const active = location.pathname.startsWith(item.to);
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={() => setMobileMenu(false)}
                        className={cn(
                          'flex min-h-[52px] items-center gap-2.5 rounded-xl border px-3 py-2.5 text-[13px] font-semibold transition',
                          active ? 'border-blue-200 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white text-navy-800 active:bg-slate-50',
                        )}
                      >
                        <Icon className={cn('h-[18px] w-[18px] shrink-0', active ? 'text-blue-600' : 'text-slate-400')} aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {count > 0 && <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">{count}</span>}
                      </Link>
                    );
                  })}
                </div>
              </div>

              <div className="safe-bottom border-t border-slate-100 bg-slate-50/70 px-4 pt-3">
                <div className="grid grid-cols-2 gap-2">
                  <Link
                    to="/"
                    onClick={() => setMobileMenu(false)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-navy-800"
                  >
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    Website
                  </Link>
                  <Button variant="dangerSoft" size="md" onClick={handleLogout}>
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    Sign out
                  </Button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <NotificationsDrawer open={notifOpen} onClose={() => setNotifOpen(false)} user={user} />
    </div>
  );
}
