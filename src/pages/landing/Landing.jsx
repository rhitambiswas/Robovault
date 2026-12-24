import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useInView } from 'framer-motion';
import {
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  LayoutDashboard,
  LockKeyhole,
  Mail,
  MapPin,
  Menu,
  Package,
  PackagePlus,
  Phone,
  QrCode,
  ReceiptText,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { Logo, LogoMark } from '../../components/Logo';
import { Button, buttonClasses } from '../../components/ui';
import { HeroDashboardPreview, PREVIEW_TABS, AppWindow } from '../../components/landing/AppPreviews';
import { useStore } from '../../lib/store';
import { aggregate } from '../../lib/metrics';
import { relativeTime, cn } from '../../lib/utils';
import { useToast } from '../../context/ToastContext';

/* ------------------------------------------------------------------ shared */

const NAV_LINKS = [
  { label: 'Home', href: '#home' },
  { label: 'Features', href: '#features' },
  { label: 'How It Works', href: '#how-it-works' },
  { label: 'Security', href: '#security' },
];

function LandingNav() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth >= 1024) setOpen(false);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return (
    <header
      className={cn(
        'fixed inset-x-0 top-0 z-50 transition-all duration-300',
        scrolled || open ? 'border-b border-slate-200/70 bg-white/85 shadow-[0_1px_16px_rgba(16,24,40,0.05)] backdrop-blur-xl' : 'bg-white/0',
      )}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:h-[72px] lg:px-8">
        <Logo to="/" />

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary">
          {NAV_LINKS.map((l) => (
            <a
              key={l.label}
              href={l.href}
              className="rounded-lg px-3.5 py-2 text-sm font-medium text-slate-600 transition hover:bg-navy-900/[0.04] hover:text-navy-900"
            >
              {l.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2 lg:flex">
          <Link to="/login" className={buttonClasses({ variant: 'ghost', size: 'md' })}>
            Login
          </Link>
          <Link to="/login" className={buttonClasses({ variant: 'primary', size: 'md' })}>
            Get Started
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-navy-900 shadow-soft transition hover:bg-slate-50 lg:hidden"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="mobile-menu"
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            id="mobile-menu"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden border-t border-slate-100 bg-white lg:hidden"
          >
            <nav className="mx-auto max-w-7xl space-y-1 px-4 py-4 sm:px-6" aria-label="Mobile">
              {NAV_LINKS.map((l) => (
                <a
                  key={l.label}
                  href={l.href}
                  onClick={() => setOpen(false)}
                  className="flex min-h-[48px] items-center justify-between rounded-xl px-3 text-[15px] font-medium text-navy-800 transition hover:bg-slate-50"
                >
                  {l.label}
                  <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                </a>
              ))}
              <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-4">
                <Link to="/login" onClick={() => setOpen(false)} className={buttonClasses({ variant: 'secondary', size: 'md' })}>
                  Login
                </Link>
                <Link to="/login" onClick={() => setOpen(false)} className={buttonClasses({ variant: 'primary', size: 'md' })}>
                  Get Started
                </Link>
              </div>
            </nav>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

function CountUp({ value, duration = 1300 }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: '-40px' });
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (!inView) return undefined;
    let raf;
    const start = performance.now();
    const tick = (t) => {
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - (1 - p) ** 3;
      setDisplay(Math.round(value * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, value, duration]);

  return <span ref={ref}>{display.toLocaleString('en-IN')}</span>;
}

function SectionHeading({ eyebrow, title, description, align = 'center', dark = false }) {
  return (
    <div className={cn('max-w-2xl', align === 'center' ? 'mx-auto text-center' : 'text-left')}>
      {eyebrow && (
        <span
          className={cn(
            'inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em]',
            dark ? 'text-teal-300' : 'text-blue-600',
          )}
        >
          {eyebrow}
        </span>
      )}
      <h2
        className={cn(
          'mt-3 font-display text-[26px] font-extrabold leading-[1.15] tracking-tight sm:text-4xl',
          dark ? 'text-white' : 'text-navy-900',
        )}
      >
        {title}
      </h2>
      {description && (
        <p className={cn('mt-3 text-[15px] leading-relaxed sm:text-base', dark ? 'text-navy-200' : 'text-slate-600')}>
          {description}
        </p>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------- hero */

function Hero() {
  return (
    <section id="home" className="relative overflow-hidden pb-4 pt-24 sm:pt-28 lg:pb-10 lg:pt-36">
      {/* backdrop */}
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
        <div className="absolute inset-0 bg-gradient-to-b from-blue-50/70 via-white to-white" />
        <div className="absolute inset-x-0 top-0 h-[560px] bg-grid [mask-image:radial-gradient(ellipse_at_top,black_20%,transparent_72%)]" />
        <div className="absolute -top-28 left-1/2 h-[420px] w-[720px] max-w-[140vw] -translate-x-1/2 rounded-full bg-blue-400/15 blur-3xl" />
        <div className="absolute left-[8%] top-40 h-56 w-56 rounded-full bg-teal-300/20 blur-3xl" />
      </div>

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto max-w-3xl text-center"
        >
          <span className="inline-flex items-center gap-2 rounded-full border border-slate-200/80 bg-white/80 px-3.5 py-1.5 text-xs font-semibold text-navy-700 shadow-soft backdrop-blur">
            <Sparkles className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
            Robotics Inventory &amp; Finance OS
            <span className="hidden h-1 w-1 rounded-full bg-slate-300 sm:block" aria-hidden="true" />
            <span className="hidden text-slate-500 sm:inline">Built for competition teams</span>
          </span>

          <h1 className="mt-5 text-balance font-display text-[34px] font-extrabold leading-[1.08] tracking-tight text-navy-900 min-[380px]:text-[38px] sm:text-5xl lg:text-[62px]">
            Every Component. Every Allocation.{' '}
            <span className="bg-gradient-to-r from-blue-600 via-blue-500 to-teal-500 bg-clip-text text-transparent">
              One Smart System.
            </span>
          </h1>

          <p className="mx-auto mt-5 max-w-2xl text-balance text-[15px] leading-relaxed text-slate-600 sm:text-lg">
            Manage your robotics team&apos;s inventory, track equipment allocations, scan QR codes and monitor prize money
            from one centralized platform.
          </p>

          <div className="mt-7 flex flex-col items-stretch justify-center gap-3 min-[420px]:flex-row">
            <Link to="/login" className={buttonClasses({ variant: 'primary', size: 'lg', className: 'w-full min-[420px]:w-auto' })}>
              Get Started
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <a href="#features" className={buttonClasses({ variant: 'secondary', size: 'lg', className: 'w-full min-[420px]:w-auto' })}>
              Explore Features
            </a>
          </div>

          <ul className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[13px] text-slate-500">
            {['Live demo workspace', 'Role-based access', 'QR-powered tracking'].map((t) => (
              <li key={t} className="flex items-center gap-1.5">
                <Check className="h-3.5 w-3.5 text-teal-600" aria-hidden="true" />
                {t}
              </li>
            ))}
          </ul>
        </motion.div>

        {/* Dashboard preview */}
        <motion.div
          initial={{ opacity: 0, y: 34 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
          className="relative mx-auto mt-10 max-w-5xl sm:mt-14"
        >
          <div className="absolute -inset-x-6 -bottom-6 top-10 -z-10 rounded-[2.5rem] bg-gradient-to-tr from-blue-200/50 via-sky-100/40 to-teal-200/40 blur-2xl sm:-inset-x-12" aria-hidden="true" />

          <HeroDashboardPreview />

          {/* Floating cards */}
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ delay: 0.55, duration: 0.5 }}
            className="absolute -right-4 top-14 hidden animate-float items-center gap-3 rounded-2xl border border-slate-200/80 bg-white/95 px-4 py-3 shadow-lift backdrop-blur md:flex lg:-right-10"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
              <CheckCircle2 className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-bold text-navy-900">Allocation confirmed</p>
              <p className="text-[11px] text-slate-500">2 × SG90 Micro Servo → Priya S.</p>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ delay: 0.75, duration: 0.5 }}
            className="absolute -left-4 bottom-16 hidden animate-float items-center gap-3 rounded-2xl border border-slate-200/80 bg-white/95 px-4 py-3 shadow-lift backdrop-blur [animation-delay:1.6s] md:flex lg:-left-10"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <QrCode className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-bold text-navy-900">QR label verified</p>
              <p className="text-[11px] text-slate-500">Pixhawk 2.4.8 · RV-1014</p>
            </div>
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------- stats band */

function StatsBand() {
  const state = useStore();
  const agg = useMemo(() => aggregate(state), [state]);
  const stats = [
    { label: 'Total components', value: agg.totalUnits, sub: `across ${agg.itemTypes} item types` },
    { label: 'Registered participants', value: agg.participants.length, sub: 'team accounts' },
    { label: 'Active allocations', value: agg.activeAllocs.length, sub: `${agg.activeAllocUnits} units in the field` },
    { label: 'Components available', value: agg.availableUnits, sub: 'ready to allocate' },
  ];

  return (
    <section className="relative z-10 pb-6 pt-8 sm:pt-10" aria-label="Workspace statistics">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-200/70 shadow-card lg:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="bg-white px-4 py-5 text-center sm:px-6 sm:py-6">
              <p className="font-display text-[28px] font-extrabold leading-none tracking-tight text-navy-900 sm:text-4xl">
                <CountUp value={s.value} />
              </p>
              <p className="mt-2 text-[13px] font-semibold text-navy-800 sm:text-sm">{s.label}</p>
              <p className="mt-0.5 hidden text-xs text-slate-500 sm:block">{s.sub}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-center text-[11px] text-slate-400">
          Aggregate figures from the live RoboVault workspace. No personal participant data is shown publicly.
        </p>
      </div>
    </section>
  );
}

/* ----------------------------------------------------------------- features */

const FEATURES = [
  {
    icon: Package,
    title: 'Smart Inventory Management',
    description: 'Track every board, sensor, motor and fastener by category, location, stock level and condition.',
  },
  {
    icon: QrCode,
    title: 'QR Code-Based Equipment Tracking',
    description: 'Generate signed QR labels for each item and scan them with a phone camera to allocate or return in seconds.',
  },
  {
    icon: Users,
    title: 'Participant Management',
    description: 'Create team accounts, keep rolls and roles up to date, and see who holds what at any moment.',
  },
  {
    icon: ArrowLeftRight,
    title: 'Equipment Allocation & Returns',
    description: 'Allocate in bulk or individually with due dates, overdue alerts and a clear return approval workflow.',
  },
  {
    icon: Trophy,
    title: 'Prize Money Management',
    description: 'Record competition winnings, grants and sponsorships in one transparent income ledger.',
  },
  {
    icon: ReceiptText,
    title: 'Purchase & Expense Tracking',
    description: 'Log every component purchase and team expense, link it to stock and watch the real balance.',
  },
  {
    icon: BarChart3,
    title: 'Inventory Analytics',
    description: 'Live visibility into stock health, utilisation, low-stock alerts and category-wise distribution.',
  },
  {
    icon: ShieldCheck,
    title: 'Secure Role-Based Access',
    description: 'Admins manage the vault. Participants see only their own allocations, requests and notifications.',
  },
];

function Features() {
  return (
    <section id="features" className="scroll-mt-20 border-y border-slate-200/70 bg-[#F6F8FC] py-16 sm:py-20 lg:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Features"
          title="Everything your robotics team needs to stay in control."
          description="Purpose-built for student robotics labs — from the first Arduino to the final prize ledger."
        />

        <motion.div
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, margin: '-60px' }}
          variants={{ hidden: {}, show: { transition: { staggerChildren: 0.055 } } }}
          className="mt-10 grid gap-4 sm:grid-cols-2 lg:mt-12 lg:grid-cols-4"
        >
          {FEATURES.map((f, i) => {
            const Icon = f.icon;
            const teal = i % 3 === 1;
            return (
              <motion.article
                key={f.title}
                variants={{
                  hidden: { opacity: 0, y: 18 },
                  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } },
                }}
                className="group relative flex h-full flex-col rounded-2xl border border-slate-200/80 bg-white p-5 shadow-soft transition-all duration-300 hover:-translate-y-1 hover:border-blue-200 hover:shadow-lift"
              >
                <span
                  className={cn(
                    'flex h-11 w-11 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-105',
                    teal ? 'bg-teal-50 text-teal-600' : 'bg-blue-50 text-blue-600',
                  )}
                >
                  <Icon className="h-[22px] w-[22px]" aria-hidden="true" />
                </span>
                <h3 className="mt-4 font-display text-[16px] font-bold leading-snug tracking-tight text-navy-900">{f.title}</h3>
                <p className="mt-2 text-[13.5px] leading-relaxed text-slate-600">{f.description}</p>
              </motion.article>
            );
          })}
        </motion.div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------- how it works */

const STEPS = [
  {
    icon: PackagePlus,
    title: 'Add components to inventory',
    description: 'Register items with category, location, quantity and condition — as bulk consumables or individually tracked assets.',
  },
  {
    icon: QrCode,
    title: 'Generate secure QR codes',
    description: 'Every item gets a signed QR label. Print a sheet of labels and stick them on bins, boxes or the hardware itself.',
  },
  {
    icon: ScanLine,
    title: 'Scan and allocate components',
    description: 'Point a phone camera at the label, choose a participant and quantity, and confirm. Stock updates instantly.',
  },
  {
    icon: LayoutDashboard,
    title: 'Track everything from the dashboard',
    description: 'Monitor returns, overdue items, low-stock alerts, prize money and spending from one live dashboard.',
  },
];

function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-20 bg-white py-16 sm:py-20 lg:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="How It Works"
          title="From shelf to dashboard in four simple steps."
          description="No spreadsheets, no sticky notes. A workflow that matches how robotics teams actually build."
        />

        {/* Desktop horizontal */}
        <div className="relative mt-12 hidden lg:block">
          <div className="absolute left-[12.5%] right-[12.5%] top-7 border-t-2 border-dashed border-slate-200" aria-hidden="true" />
          <ol className="relative grid grid-cols-4 gap-6">
            {STEPS.map((s, i) => {
              const Icon = s.icon;
              return (
                <motion.li
                  key={s.title}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: '-60px' }}
                  transition={{ duration: 0.45, delay: i * 0.08, ease: [0.22, 1, 0.36, 1] }}
                  className="text-center"
                >
                  <div className="relative mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white shadow-card ring-1 ring-slate-200">
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-navy-900 text-[10px] font-bold text-white">
                      {i + 1}
                    </span>
                  </div>
                  <h3 className="mt-5 font-display text-base font-bold tracking-tight text-navy-900">{s.title}</h3>
                  <p className="mx-auto mt-2 max-w-xs text-[13.5px] leading-relaxed text-slate-600">{s.description}</p>
                </motion.li>
              );
            })}
          </ol>
        </div>

        {/* Mobile vertical */}
        <ol className="relative mt-9 space-y-7 lg:hidden">
          <span className="absolute bottom-6 left-[23px] top-4 w-px border-l-2 border-dashed border-slate-200" aria-hidden="true" />
          {STEPS.map((s, i) => {
            const Icon = s.icon;
            return (
              <motion.li
                key={s.title}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-40px' }}
                transition={{ duration: 0.4, delay: i * 0.05 }}
                className="relative flex gap-4"
              >
                <div className="relative z-10 flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm shadow-blue-600/25">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-navy-900 text-[10px] font-bold text-white ring-2 ring-white">
                    {i + 1}
                  </span>
                </div>
                <div className="pt-0.5">
                  <h3 className="font-display text-[15px] font-bold leading-snug tracking-tight text-navy-900">{s.title}</h3>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-slate-600">{s.description}</p>
                </div>
              </motion.li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- previews */

function PreviewSection() {
  const [active, setActive] = useState('admin');
  const tab = PREVIEW_TABS.find((t) => t.value === active) || PREVIEW_TABS[0];
  const ActiveComponent = tab.Component;

  return (
    <section id="previews" className="scroll-mt-20 border-y border-slate-200/70 bg-[#F6F8FC] py-16 sm:py-20 lg:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Inside RoboVault"
          title="See the actual workspace — not a concept."
          description="Every preview below is rendered live from the same demo workspace that powers the application."
        />

        <div className="mt-10 lg:mt-12 lg:grid lg:grid-cols-[290px_minmax(0,1fr)] lg:items-start lg:gap-8">
          <div
            className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-col lg:gap-2 lg:overflow-visible lg:px-0 lg:pb-0"
            role="tablist"
            aria-label="Application previews"
          >
            {PREVIEW_TABS.map((t) => {
              const Icon = t.icon;
              const isActive = t.value === active;
              return (
                <button
                  key={t.value}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActive(t.value)}
                  className={cn(
                    'flex min-h-[44px] shrink-0 items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-[13px] font-semibold transition-all lg:w-full lg:items-start lg:gap-3 lg:rounded-2xl lg:p-3.5',
                    isActive
                      ? 'border-blue-200 bg-white text-navy-900 shadow-card'
                      : 'border-transparent bg-white/60 text-slate-600 hover:bg-white hover:text-navy-900',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors',
                      isActive ? 'bg-blue-600 text-white' : 'bg-white text-slate-500 ring-1 ring-slate-200',
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span className="lg:min-w-0 lg:flex-1">
                    <span className="block whitespace-nowrap lg:whitespace-normal">{t.label}</span>
                    <span className="mt-0.5 hidden text-xs font-normal leading-relaxed text-slate-500 lg:block">{t.description}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-4 min-w-0 lg:mt-0">
            <AppWindow label={`app.robovault.in/${tab.value}`}>
              <AnimatePresence mode="wait">
                <motion.div
                  key={tab.value}
                  role="tabpanel"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.22 }}
                >
                  <ActiveComponent />
                </motion.div>
              </AnimatePresence>
            </AppWindow>
            <p className="mt-3.5 flex items-start gap-2 px-1 text-[13px] leading-relaxed text-slate-500 lg:hidden">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500" aria-hidden="true" />
              {tab.description}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- security */

const SECURITY_POINTS = [
  {
    icon: LockKeyhole,
    title: 'Firebase Authentication',
    description: 'Every admin and participant signs in with a verified account, and sessions are scoped to that user.',
  },
  {
    icon: ShieldCheck,
    title: 'Role-based access control',
    description: 'Admins manage inventory and finance. Participants only ever see their own allocations and requests.',
  },
  {
    icon: Package,
    title: 'Protected inventory information',
    description: 'Stock levels, storage locations and finance records are restricted to authenticated team admins.',
  },
  {
    icon: QrCode,
    title: 'Secure QR token verification',
    description: 'Each printed label carries a signed token that is verified before an item is revealed, so random QR codes are rejected.',
  },
  {
    icon: Clock,
    title: 'Audit history',
    description: 'Allocations, returns, edits and finance entries are recorded in a searchable activity log.',
  },
];

function SecuritySection() {
  const state = useStore();
  const recentLogs = useMemo(() => state.logs.filter((l) => l.type !== 'system').slice(0, 3), [state.logs]);

  return (
    <section id="security" className="relative scroll-mt-20 overflow-hidden bg-navy-900 py-16 text-white sm:py-20 lg:py-24">
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute inset-0 bg-grid opacity-[0.15]" />
        <div className="absolute -right-24 top-0 h-96 w-96 rounded-full bg-blue-500/20 blur-3xl" />
        <div className="absolute -left-20 bottom-0 h-80 w-80 rounded-full bg-teal-400/15 blur-3xl" />
      </div>

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid items-start gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-teal-300">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Security
            </span>
            <h2 className="mt-4 text-balance font-display text-[26px] font-extrabold leading-[1.15] tracking-tight sm:text-4xl">
              Built so only the right people touch the vault.
            </h2>
            <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-navy-200 sm:text-base">
              Your team&apos;s equipment and money records deserve more than a shared spreadsheet. RoboVault layers
              authentication, roles, signed QR tokens and audit trails around every action.
            </p>

            <ul className="mt-8 space-y-5">
              {SECURITY_POINTS.map((p) => {
                const Icon = p.icon;
                return (
                  <li key={p.title} className="flex gap-3.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.06] text-teal-300">
                      <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="font-display text-[15px] font-bold tracking-tight text-white">{p.title}</h3>
                      <p className="mt-1 text-[13.5px] leading-relaxed text-navy-200">{p.description}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="relative">
            <div className="absolute -inset-3 -z-10 rounded-[2rem] bg-gradient-to-br from-blue-500/20 to-teal-400/10 blur-2xl" aria-hidden="true" />
            <div className="rounded-3xl border border-white/10 bg-white/[0.05] p-5 shadow-lift backdrop-blur sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-400/15 text-teal-300">
                    <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="font-display text-sm font-bold text-white">Vault protection</p>
                    <p className="text-xs text-navy-300">Access &amp; integrity controls</p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-400/10 px-2.5 py-1 text-[11px] font-semibold text-teal-300 ring-1 ring-inset ring-teal-300/20">
                  <span className="h-1.5 w-1.5 rounded-full bg-teal-300" /> Protected
                </span>
              </div>

              <div className="mt-5 space-y-2">
                {[
                  ['Authentication', 'Identity verified at sign-in'],
                  ['Role policy', 'Admin · Participant scopes'],
                  ['QR signature', 'Signed token verified on scan'],
                  ['Data access', 'Own-data-only participant reads'],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-white/[0.04] px-3.5 py-3">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-white">{k}</p>
                      <p className="truncate text-[11.5px] text-navy-300">{v}</p>
                    </div>
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-400/15 text-teal-300">
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-5">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-navy-300">Latest audit trail</p>
                <div className="mt-2.5 space-y-2.5">
                  {recentLogs.map((log) => (
                    <div key={log.id} className="flex items-start gap-3">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-400" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[12.5px] leading-snug text-white/90">
                          <span className="font-semibold">{log.action}</span> — {log.detail}
                        </p>
                        <p className="mt-0.5 text-[11px] text-navy-300">
                          {log.actorName} · {relativeTime(log.createdAt)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <p className="mt-5 rounded-xl border border-white/[0.07] bg-navy-950/40 px-3.5 py-3 text-[11.5px] leading-relaxed text-navy-300">
                This demo workspace currently runs on a local data layer shaped to map directly onto Firebase Authentication,
                Cloud Firestore, Storage and Cloud Functions.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* --------------------------------------------------------------------- CTA */

function FinalCTA() {
  return (
    <section className="bg-white py-16 sm:py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-60px' }}
          transition={{ duration: 0.5 }}
          className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-blue-600 via-blue-600 to-navy-900 px-5 py-12 text-center shadow-lift sm:px-10 sm:py-16"
        >
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            <div className="absolute inset-0 bg-grid opacity-[0.18]" />
            <div className="absolute -left-16 -top-16 h-64 w-64 rounded-full bg-teal-300/25 blur-3xl" />
            <div className="absolute -bottom-20 -right-10 h-72 w-72 rounded-full bg-blue-300/25 blur-3xl" />
          </div>
          <div className="relative mx-auto max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-white/90 ring-1 ring-inset ring-white/15">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Ready when you are
            </span>
            <h2 className="mt-4 text-balance font-display text-[28px] font-extrabold leading-[1.12] tracking-tight text-white sm:text-4xl lg:text-[44px]">
              Bring Your Robotics Inventory Under Control.
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-blue-100 sm:text-base">
              Open the demo workspace as an admin or a participant and explore the complete workflow — no setup required.
            </p>
            <div className="mt-7 flex flex-col items-stretch justify-center gap-3 min-[420px]:flex-row">
              <Link to="/login" className={buttonClasses({ variant: 'white', size: 'lg', className: 'w-full min-[420px]:w-auto' })}>
                Get Started
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <a
                href="#features"
                className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl border border-white/25 bg-white/5 px-6 text-[15px] font-semibold text-white transition hover:bg-white/10 min-[420px]:w-auto"
              >
                Explore Features
              </a>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ footer */

export function LandingFooter() {
  return (
    <footer className="border-t border-slate-200 bg-[#F8FAFC]">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1.1fr]">
          <div>
            <Logo to="/" />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-slate-600">
              The inventory, allocation, QR tracking and finance workspace built for robotics teams that take their build
              seriously.
            </p>
            <p className="mt-4 inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600">
              <span className="h-1.5 w-1.5 rounded-full bg-teal-500" aria-hidden="true" />
              Robotics Inventory &amp; Finance Management System
            </p>
          </div>

          <div>
            <h3 className="font-display text-sm font-bold text-navy-900">Product</h3>
            <ul className="mt-4 space-y-3 text-sm">
              <li><a href="#features" className="text-slate-600 transition hover:text-blue-700">Features</a></li>
              <li><a href="#how-it-works" className="text-slate-600 transition hover:text-blue-700">How It Works</a></li>
              <li><a href="#previews" className="text-slate-600 transition hover:text-blue-700">Application Previews</a></li>
              <li><a href="#security" className="text-slate-600 transition hover:text-blue-700">Security</a></li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-sm font-bold text-navy-900">Company</h3>
            <ul className="mt-4 space-y-3 text-sm">
              <li><Link to="/about" className="text-slate-600 transition hover:text-blue-700">About</Link></li>
              <li><Link to="/contact" className="text-slate-600 transition hover:text-blue-700">Contact</Link></li>
              <li><Link to="/login" className="text-slate-600 transition hover:text-blue-700">Login</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="font-display text-sm font-bold text-navy-900">Get started</h3>
            <p className="mt-4 text-sm leading-relaxed text-slate-600">
              Sign in to the demo workspace as an administrator or participant.
            </p>
            <Link to="/login" className={buttonClasses({ variant: 'primary', size: 'md', className: 'mt-4 w-full sm:w-auto' })}>
              Open demo workspace
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-slate-200 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} RoboVault. All rights reserved.</p>
          <p>Designed for robotics teams · Mobile-first · Role-based</p>
        </div>
      </div>
    </footer>
  );
}

/* ------------------------------------------------------------------- pages */

export default function Landing() {
  return (
    <div className="min-h-screen overflow-x-clip bg-white text-navy-900">
      <LandingNav />
      <main>
        <Hero />
        <StatsBand />
        <Features />
        <HowItWorks />
        <PreviewSection />
        <SecuritySection />
        <FinalCTA />
      </main>
      <LandingFooter />
    </div>
  );
}

export function AboutPage() {
  return (
    <div className="min-h-screen bg-white text-navy-900">
      <LandingNav />
      <main className="mx-auto max-w-3xl px-4 pb-20 pt-28 sm:px-6 sm:pt-36">
        <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-blue-600">About RoboVault</span>
        <h1 className="mt-3 text-balance font-display text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
          Built for robotics teams that would rather build than hunt for parts.
        </h1>
        <div className="mt-6 space-y-4 text-[15px] leading-relaxed text-slate-600">
          <p>
            RoboVault started from a familiar scene: a shared cupboard of microcontrollers, batteries and servo motors, a
            spreadsheet nobody updated, and a prize-money envelope nobody could quite reconcile.
          </p>
          <p>
            It brings inventory, QR-labelled equipment tracking, participant accounts, allocation and return workflows,
            prize money and purchase records into one focused workspace. Administrators get complete visibility;
            participants get a clean view of what they hold and when it is due back.
          </p>
          <p>
            The interface is designed mobile-first, because most checkouts happen standing in front of the shelf with a
            phone in hand — not at a desk.
          </p>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-3">
          {[
            ['4 steps', 'From adding an item to tracking it from the dashboard.'],
            ['2 roles', 'Administrators manage the vault. Participants see only their own data.'],
            ['1 ledger', 'Prize money in, purchases out, balance always visible.'],
          ].map(([k, v]) => (
            <div key={k} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
              <p className="font-display text-2xl font-extrabold text-navy-900">{k}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{v}</p>
            </div>
          ))}
        </div>

        <div className="mt-10 flex flex-wrap gap-3">
          <Link to="/" className={buttonClasses({ variant: 'secondary', size: 'md' })}>
            Back to home
          </Link>
          <Link to="/login" className={buttonClasses({ variant: 'primary', size: 'md' })}>
            Open demo workspace
          </Link>
        </div>
      </main>
      <LandingFooter />
    </div>
  );
}

export function ContactPage() {
  const toast = useToast();
  const [form, setForm] = useState({ name: '', email: '', message: '' });
  const [sent, setSent] = useState(false);

  const submit = (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim() || !form.message.trim()) {
      toast.error('Please fill in your name, email and message.');
      return;
    }
    setSent(true);
    toast.success('Message noted — this demo does not send email yet.');
  };

  return (
    <div className="min-h-screen bg-white text-navy-900">
      <LandingNav />
      <main className="mx-auto max-w-5xl px-4 pb-20 pt-28 sm:px-6 sm:pt-36">
        <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr]">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-blue-600">Contact</span>
            <h1 className="mt-3 font-display text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
              Questions about RoboVault?
            </h1>
            <p className="mt-4 text-[15px] leading-relaxed text-slate-600">
              Reach the team behind the workspace. In this demo, the form below simply records your message locally.
            </p>
            <ul className="mt-8 space-y-4 text-sm">
              <li className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600"><Mail className="h-4 w-4" aria-hidden="true" /></span>
                <div><p className="font-semibold text-navy-900">Email</p><p className="text-slate-500">hello@robovault.demo</p></div>
              </li>
              <li className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-600"><Phone className="h-4 w-4" aria-hidden="true" /></span>
                <div><p className="font-semibold text-navy-900">Team desk</p><p className="text-slate-500">Mon–Sat · 10:00 to 18:00</p></div>
              </li>
              <li className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600"><MapPin className="h-4 w-4" aria-hidden="true" /></span>
                <div><p className="font-semibold text-navy-900">Lab</p><p className="text-slate-500">RoboVault Robotics Lab, Innovation Block</p></div>
              </li>
            </ul>
          </div>

          <form onSubmit={submit} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-card sm:p-7">
            {sent ? (
              <div className="flex min-h-[280px] flex-col items-center justify-center text-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-teal-600">
                  <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
                </span>
                <h2 className="mt-4 font-display text-xl font-bold text-navy-900">Thanks, {form.name.split(' ')[0]}!</h2>
                <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-600">
                  Your message has been recorded in this demo session. Email delivery will be connected with the production
                  backend.
                </p>
                <button type="button" onClick={() => { setSent(false); setForm({ name: '', email: '', message: '' }); }} className={buttonClasses({ variant: 'secondary', size: 'md', className: 'mt-6' })}>
                  Send another message
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <label htmlFor="contact-name" className="mb-1.5 block text-[13px] font-semibold text-navy-800">Full name</label>
                  <input id="contact-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Your name" className="block min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-base text-navy-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/10 sm:text-sm" />
                </div>
                <div>
                  <label htmlFor="contact-email" className="mb-1.5 block text-[13px] font-semibold text-navy-800">Email address</label>
                  <input id="contact-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@example.com" className="block min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 text-base text-navy-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/10 sm:text-sm" />
                </div>
                <div>
                  <label htmlFor="contact-message" className="mb-1.5 block text-[13px] font-semibold text-navy-800">Message</label>
                  <textarea id="contact-message" rows={5} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="How can we help?" className="block w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base leading-relaxed text-navy-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/10 sm:text-sm" />
                </div>
                <Button type="submit" size="md" className="w-full">Send message</Button>
              </div>
            )}
          </form>
        </div>
        <div className="mt-10">
          <Link to="/" className={buttonClasses({ variant: 'ghost', size: 'md' })}>
            ← Back to home
          </Link>
        </div>
      </main>
      <LandingFooter />
    </div>
  );
}

export { LogoMark };
