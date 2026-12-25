import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ArrowLeft, Compass, LogIn, ShieldCheck } from 'lucide-react';
import { useAuth, homeFor } from './context/AuthContext';
import { Logo } from './components/Logo';
import { buttonClasses } from './components/ui';

import Landing, { AboutPage, ContactPage } from './pages/landing/Landing';
import Login from './pages/landing/Login';

import AdminLayout from './layouts/AdminLayout';
import Overview from './pages/admin/Overview';
import Inventory from './pages/admin/Inventory';
import AddItem from './pages/admin/AddItem';
import LabelSheet from './pages/admin/LabelSheet';
import IdCards from './pages/admin/IdCards';
import Scanner from './pages/admin/Scanner';
import Allocations from './pages/admin/Allocations';
import CarryLists from './pages/admin/CarryLists';
import EventRoster from './pages/admin/EventRoster';
import Participants from './pages/admin/Participants';
import Returns from './pages/admin/Returns';
import Finance from './pages/admin/Finance';
import Purchases from './pages/admin/Purchases';
import Reports from './pages/admin/Reports';
import ActivityLogs from './pages/admin/ActivityLogs';
import Settings from './pages/admin/Settings';

import ParticipantLayout from './layouts/ParticipantLayout';
import ParticipantDashboard from './pages/participant/Dashboard';
import MyEquipment from './pages/participant/MyEquipment';
import ParticipantCarryLists from './pages/participant/CarryLists';
import ReturnRequests from './pages/participant/ReturnRequests';
import HistoryPage from './pages/participant/History';
import Notifications from './pages/participant/Notifications';
import Profile from './pages/participant/Profile';

/** Gate a route subtree behind sign-in and a specific role. */
function RequireRole({ role, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F5F7FB] px-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="h-9 w-9 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-500">Connecting to RoboVault…</p>
        </div>
      </div>
    );
  }

  if (!user) {
    const from = `${location.pathname}${location.search}`;
    return <Navigate to="/login" replace state={{ from }} />;
  }
  if (user.role !== role) {
    return <Navigate to={homeFor(user)} replace />;
  }
  return children;
}

function NotFound() {
  const { user } = useAuth();
  return (
    <div className="flex min-h-dvh flex-col bg-[#F5F7FB]">
      <header className="border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Logo to="/" />
          {user ? (
            <Link to={homeFor(user)} className={buttonClasses({ variant: 'secondary', size: 'md' })}>
              Open workspace
            </Link>
          ) : (
            <Link to="/login" className={buttonClasses({ variant: 'primary', size: 'md' })}>
              <LogIn className="h-4 w-4" aria-hidden="true" /> Login
            </Link>
          )}
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-14 sm:px-6">
        <div className="w-full max-w-lg rounded-3xl border border-slate-200/80 bg-white p-6 text-center shadow-card sm:p-10">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
            <Compass className="h-7 w-7" aria-hidden="true" />
          </span>
          <p className="mt-5 font-display text-[13px] font-bold uppercase tracking-[0.18em] text-blue-600">Error 404</p>
          <h1 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-navy-900 sm:text-3xl">
            This shelf is empty
          </h1>
          <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-slate-500">
            The page you are looking for does not exist or may have been moved. Head back to the homepage or open your workspace.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-2.5 min-[420px]:flex-row">
            <Link to="/" className={buttonClasses({ variant: 'primary', size: 'md' })}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to homepage
            </Link>
            <Link to={user ? homeFor(user) : '/login'} className={buttonClasses({ variant: 'secondary', size: 'md' })}>
              <ShieldCheck className="h-4 w-4" aria-hidden="true" /> {user ? 'My workspace' : 'Sign in'}
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      {/* Public marketing + auth */}
      <Route path="/" element={<Landing />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/contact" element={<ContactPage />} />
      <Route path="/login" element={<Login />} />

      {/* Admin workspace */}
      <Route
        path="/admin"
        element={
          <RequireRole role="admin">
            <AdminLayout />
          </RequireRole>
        }
      >
        <Route index element={<Overview />} />
        <Route path="inventory" element={<Inventory />} />
        <Route path="add-item" element={<AddItem />} />
        <Route path="labels" element={<LabelSheet />} />
        <Route path="id-cards" element={<IdCards />} />
        <Route path="scan" element={<Scanner />} />
        <Route path="allocations" element={<Allocations />} />
        <Route path="carry" element={<CarryLists />} />
        <Route path="event-roster" element={<EventRoster />} />
        <Route path="participants" element={<Participants />} />
        <Route path="returns" element={<Returns />} />
        <Route path="finance" element={<Finance />} />
        <Route path="purchases" element={<Purchases />} />
        <Route path="reports" element={<Reports />} />
        <Route path="logs" element={<ActivityLogs />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>

      {/* Participant workspace */}
      <Route
        path="/app"
        element={
          <RequireRole role="participant">
            <ParticipantLayout />
          </RequireRole>
        }
      >
        <Route index element={<ParticipantDashboard />} />
        <Route path="equipment" element={<MyEquipment />} />
        <Route path="carry" element={<ParticipantCarryLists />} />
        <Route path="requests" element={<ReturnRequests />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="profile" element={<Profile />} />
        <Route path="*" element={<Navigate to="/app" replace />} />
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
