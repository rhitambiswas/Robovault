import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  History,
  LayoutDashboard,
  LogOut,
  Package,
  PackageCheck,
  ShieldCheck,
  Undo2,
  User,
} from 'lucide-react';
import { Logo } from '../components/Logo';
import { Avatar } from '../components/ui';
import NotificationsDrawer from '../components/layout/NotificationsDrawer';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../lib/store';
import { unreadCountFor } from '../lib/metrics';
import { cn } from '../lib/utils';
import { levelMeta, modulesWithAccess } from '../lib/permissions';

const NAV_ITEMS = [
  { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/app/equipment', label: 'My Equipment', icon: Package },
  { to: '/app/carry', label: 'Things to Carry', icon: PackageCheck },
  { to: '/app/requests', label: 'Return Requests', icon: Undo2, badge: 'requests' },
  { to: '/app/history', label: 'Allocation History', icon: History },
  { to: '/app/notifications', label: 'Notifications', icon: Bell, badge: 'unread' },
  { to: '/app/profile', label: 'Profile', icon: User },
];

const MOBILE_TABS = [
  { to: '/app', label: 'Home', icon: LayoutDashboard, end: true },
  { to: '/app/equipment', label: 'Equipment', icon: Package },
  { to: '/app/requests', label: 'Requests', icon: Undo2 },
  { to: '/app/notifications', label: 'Alerts', icon: Bell },
  { to: '/app/profile', label: 'Profile', icon: User },
];

export default function ParticipantLayout() {
  const { user, logout } = useAuth();
  const state = useStore();
  const unread = useMemo(() => unreadCountFor(state, user), [state, user]);
  const pendingRequests = useMemo(
    () => state.returnRequests.filter((r) => r.participantId === user?.id && r.status === 'pending').length,
    [state.returnRequests, user?.id],
  );
  const staffModules = useMemo(
    () => (user?.role === 'admin' ? [] : modulesWithAccess(user)),
    [user],
  );
  const navigate = useNavigate();
  const location = useLocation();
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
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

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const currentTitle =
    NAV_ITEMS.filter((i) => (i.end ? location.pathname === i.to : location.pathname.startsWith(i.to)))
      .sort((a, b) => b.to.length - a.to.length)[0]?.label || 'Dashboard';

  const badgeCount = (item) => (item.badge === 'requests' ? pendingRequests : item.badge === 'unread' ? unread : 0);

  return (
    <div className="min-h-dvh bg-[#F5F7FB]">
      {/* ---------------------------------------------------- Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[256px] flex-col border-r border-slate-200/80 bg-white lg:flex">
        <div className="flex h-16 shrink-0 items-center border-b border-slate-100 px-5">
          <Logo to="/app" />
        </div>

        <div className="px-4 pt-4">
          <Link
            to="/app/profile"
            title="Open profile"
            className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-3 transition hover:border-blue-200 hover:bg-blue-50/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
          >
            <Avatar name={user?.name} photo={user?.photoUrl || user?.photo} size="md" tone="teal" />
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-navy-900">{user?.name}</p>
              <p className="truncate text-[11px] text-slate-500">{user?.title || 'Team Member'} · {user?.rollNo}</p>
            </div>
          </Link>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Participant sections">
          <p className="mb-2 px-3 text-[10.5px] font-bold uppercase tracking-[0.14em] text-slate-400">My workspace</p>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const count = badgeCount(item);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'group relative flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors',
                    isActive ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-50 hover:text-navy-900',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-blue-600" aria-hidden="true" />}
                    <Icon className={cn('h-[18px] w-[18px] shrink-0', isActive ? 'text-blue-600' : 'text-slate-400 group-hover:text-navy-700')} aria-hidden="true" />
                    <span className="flex-1 truncate">{item.label}</span>
                    {count > 0 && (
                      <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-bold', item.badge === 'requests' ? 'bg-amber-100 text-amber-700' : 'bg-blue-100 text-blue-700')}>
                        {count}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            );
          })}

          {staffModules.length > 0 && (
            <>
              <p className="mb-2 mt-5 px-3 text-[10.5px] font-bold uppercase tracking-[0.14em] text-slate-400">Admin tools</p>
              {staffModules.map((mod) => (
                <NavLink
                  key={mod.key}
                  to={mod.path}
                  className={({ isActive }) =>
                    cn(
                      'group relative flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors',
                      isActive ? 'bg-blue-50 text-blue-700' : 'text-slate-600 hover:bg-slate-50 hover:text-navy-900',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-blue-600" aria-hidden="true" />}
                      <ShieldCheck className={cn('h-[18px] w-[18px] shrink-0', isActive ? 'text-blue-600' : 'text-slate-400 group-hover:text-navy-700')} aria-hidden="true" />
                      <span className="flex-1 truncate">{mod.label}</span>
                      <span className="shrink-0 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                        {levelMeta(mod.level)?.label || mod.level}
                      </span>
                    </>
                  )}
                </NavLink>
              ))}
            </>
          )}
        </nav>

        <div className="shrink-0 space-y-1 border-t border-slate-100 p-3">
          <Link
            to="/"
            className="flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-medium text-slate-600 transition hover:bg-slate-50 hover:text-navy-900"
          >
            <ExternalLink className="h-[18px] w-[18px] text-slate-400" aria-hidden="true" />
            Public website
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-rose-600 transition hover:bg-rose-50"
          >
            <LogOut className="h-[18px] w-[18px]" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </aside>

      {/* ------------------------------------------------------------- Content */}
      <div className="flex min-h-dvh min-w-0 flex-col lg:pl-[256px]">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200/70 bg-white/85 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center lg:hidden">
            <Logo to="/app" />
          </div>
          <div className="hidden min-w-0 items-center gap-1.5 text-sm lg:flex">
            <span className="text-slate-400">My workspace</span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-300" aria-hidden="true" />
            <span className="truncate font-semibold text-navy-900">{currentTitle}</span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              className="relative flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-navy-900"
              aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
            >
              <Bell className="h-[19px] w-[19px]" />
              {unread > 0 && (
                <span className="absolute right-2 top-2 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-blue-600 px-1 text-[9px] font-bold text-white ring-2 ring-white">
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </button>

            <div className="relative" ref={profileRef}>
              <button
                type="button"
                onClick={() => setProfileOpen((v) => !v)}
                className="flex min-h-[44px] items-center gap-2 rounded-xl px-1.5 transition hover:bg-slate-100"
                aria-haspopup="menu"
                aria-expanded={profileOpen}
                aria-label="Account menu"
              >
                <Avatar name={user?.name} photo={user?.photoUrl || user?.photo} size="sm" tone="teal" />
                <span className="hidden text-left lg:block">
                  <span className="block max-w-[130px] truncate text-[13px] font-semibold leading-tight text-navy-900">{user?.name}</span>
                  <span className="block text-[11px] leading-tight text-slate-500">Participant</span>
                </span>
                <ChevronDown className="hidden h-4 w-4 text-slate-400 lg:block" aria-hidden="true" />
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
                    <Link to="/app/profile" onClick={() => setProfileOpen(false)} role="menuitem" className="flex min-h-[44px] items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-navy-800 transition hover:bg-slate-50">
                      <User className="h-4 w-4 text-slate-400" aria-hidden="true" /> Profile
                    </Link>
                    <Link to="/app/history" onClick={() => setProfileOpen(false)} role="menuitem" className="flex min-h-[44px] items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-navy-800 transition hover:bg-slate-50">
                      <History className="h-4 w-4 text-slate-400" aria-hidden="true" /> Allocation history
                    </Link>
                    <button type="button" role="menuitem" onClick={handleLogout} className="flex min-h-[44px] w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-rose-600 transition hover:bg-rose-50">
                      <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-12 lg:pt-7">
          <div className="mx-auto w-full max-w-6xl">
            <Outlet />
          </div>
        </main>
      </div>

      {/* --------------------------------------------------- Mobile bottom nav */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
        aria-label="Mobile navigation"
      >
        <div className="mx-auto grid h-[62px] max-w-lg grid-cols-5 items-stretch px-1">
          {MOBILE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = tab.end
              ? location.pathname === tab.to
              : location.pathname.startsWith(tab.to);
            const count = tab.to === '/app/notifications' ? unread : 0;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.end}
                className={cn('flex flex-col items-center justify-center gap-1', active ? 'text-blue-700' : 'text-slate-500')}
              >
                <span className="relative">
                  <Icon className="h-[21px] w-[21px]" aria-hidden="true" />
                  {count > 0 && (
                    <span className="absolute -right-2 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-blue-600 px-1 text-[9px] font-bold text-white ring-2 ring-white">
                      {count > 9 ? '9+' : count}
                    </span>
                  )}
                </span>
                <span className="text-[10.5px] font-semibold">{tab.label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>

      <NotificationsDrawer open={notifOpen} onClose={() => setNotifOpen(false)} user={user} />
    </div>
  );
}
