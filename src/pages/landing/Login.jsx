import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Hash,
  KeyRound,
  Lock,
  Mail,
  MailCheck,
  Phone,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Trophy,
  User,
  UserPlus,
  Users,
} from 'lucide-react';
import { Logo, LogoMark } from '../../components/Logo';
import { Button, Field, Input, Select } from '../../components/ui';
import { useAuth, homeFor } from '../../context/AuthContext';
import { EVENT_NAMES } from '../../lib/events';
import { cn } from '../../lib/utils';

const HIGHLIGHTS = [
  { icon: QrCode, text: 'QR-powered allocations and returns' },
  { icon: MailCheck, text: 'Email verification on every new participant signup' },
  { icon: Users, text: 'Admin approval before accounts are activated' },
  { icon: BarChart3, text: 'Prize money, expenses and balance in one ledger' },
];

export default function Login() {
  const {
    user,
    login,
    registerParticipant,
    checkEmailVerification,
    resendVerificationEmail,
    cancelPendingVerification,
    resetPassword,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  // mode: 'signin' | 'signup' | 'verify' | 'pending_approval' | 'forgot'
  const [mode, setMode] = useState(() => (location.state?.mode === 'signup' ? 'signup' : 'signin'));

  // Sign-in state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Create-account state
  const [signupForm, setSignupForm] = useState({
    name: '',
    email: '',
    phone: '',
    rollNo: '',
    team: '',
    event: '',
    password: '',
    confirmPassword: '',
  });
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [signupError, setSignupError] = useState('');
  const [signupFieldErrors, setSignupFieldErrors] = useState({});
  const [signupSubmitting, setSignupSubmitting] = useState(false);

  // Email verification + pending approval state
  const [verifyEmail, setVerifyEmail] = useState('');
  const [verifyNotice, setVerifyNotice] = useState('');
  const [verifyError, setVerifyError] = useState('');
  const [checkingVerify, setCheckingVerify] = useState(false);
  const [resendingVerify, setResendingVerify] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  // Forgot-password state
  const [resetEmail, setResetEmail] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetSent, setResetSent] = useState(false);
  const [resetSubmitting, setResetSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      const target =
        location.state?.from && location.state.from.startsWith(homeFor(user))
          ? location.state.from
          : homeFor(user);
      navigate(target, { replace: true });
    }
  }, [user, navigate, location.state]);

  // Cooldown timer for resending verification email.
  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const switchMode = async (nextMode) => {
    if (mode === 'verify' && nextMode !== 'pending_approval') {
      await cancelPendingVerification();
    }
    setMode(nextMode);
    setError('');
    setErrorCode('');
    setSignupError('');
    setSignupFieldErrors({});
    setResetError('');
    setVerifyError('');
    setVerifyNotice('');
    if (nextMode === 'forgot') {
      setResetSent(false);
      setResetEmail((prev) => prev || email || signupForm.email);
    }
  };

  const updateSignupField = (key, value) => {
    setSignupForm((prev) => ({ ...prev, [key]: value }));
    setSignupFieldErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
    if (signupError) setSignupError('');
  };

  // -------------------------------------------------------------- Sign in
  const onSignIn = async (e) => {
    e.preventDefault();
    setError('');
    setErrorCode('');
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setSubmitting(true);
    try {
      const loggedIn = await login(email, password);
      const fallback = homeFor(loggedIn);
      const from = location.state?.from;
      navigate(from && from.startsWith(fallback) ? from : fallback, { replace: true });
    } catch (err) {
      if (err.authCode === 'email-not-verified') {
        const cleanEmail = (err.email || email).trim().toLowerCase();
        setVerifyEmail(cleanEmail);
        setVerifyNotice(
          'Your email is not verified yet. Open the verification link in your inbox or resend a new link below.',
        );
        setVerifyError('');
        setMode('verify');
        setSubmitting(false);
        return;
      }
      setError(err.message || 'Unable to sign in. Please try again.');
      setErrorCode(err.authCode || '');
      setSubmitting(false);
    }
  };

  // ------------------------------------------------------- Create account
  const onSignUp = async (e) => {
    e.preventDefault();
    setSignupError('');
    const nextErrors = {};
    const name = signupForm.name.trim();
    const cleanEmail = signupForm.email.trim().toLowerCase();

    if (name.length < 2) nextErrors.name = 'Enter your full name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) nextErrors.email = 'Enter a valid email address.';
    if (!signupForm.event.trim()) nextErrors.event = 'Select the event you are participating in.';
    if (signupForm.password.length < 6) nextErrors.password = 'Password must be at least 6 characters.';
    if (signupForm.confirmPassword !== signupForm.password) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setSignupFieldErrors(nextErrors);
      return;
    }

    setSignupSubmitting(true);
    try {
      const result = await registerParticipant({
        name,
        email: cleanEmail,
        phone: signupForm.phone.trim(),
        rollNo: signupForm.rollNo.trim(),
        team: signupForm.team.trim() || 'General',
        event: signupForm.event.trim(),
        password: signupForm.password,
      });

      setVerifyEmail(result.email);
      setEmail(result.email);
      setPassword('');
      setVerifyError('');
      setVerifyNotice(
        result.verificationSent
          ? 'We sent a verification link to your email inbox. Click the link, then press "I\'ve verified my email".'
          : 'Account created, but we could not send the email right now. Click "Resend verification email" below.',
      );
      setCooldown(result.verificationSent ? 30 : 0);
      setSignupForm({
        name: '',
        email: '',
        phone: '',
        rollNo: '',
        team: '',
        event: '',
        password: '',
        confirmPassword: '',
      });
      setMode('verify');
    } catch (err) {
      setSignupError(err.message || 'Unable to create your account. Please try again.');
    } finally {
      setSignupSubmitting(false);
    }
  };

  // ---------------------------------------------------- Email verification
  const onCheckVerified = async () => {
    setVerifyError('');
    setVerifyNotice('');
    setCheckingVerify(true);
    try {
      const res = await checkEmailVerification();
      if (res.verified) {
        setVerifyEmail(res.email || verifyEmail);
        setMode('pending_approval');
      } else {
        setVerifyError(
          'Your email is not verified yet. Please click the link we sent to your inbox (check spam/junk too), then try again.',
        );
      }
    } catch (err) {
      if (err.authCode === 'session-expired') {
        setError(err.message);
        setMode('signin');
      } else {
        setVerifyError(err.message || 'Could not check verification status. Please try again.');
      }
    } finally {
      setCheckingVerify(false);
    }
  };

  const onResendVerification = async () => {
    if (cooldown > 0) return;
    setVerifyError('');
    setVerifyNotice('');
    setResendingVerify(true);
    try {
      const res = await resendVerificationEmail();
      if (res.alreadyVerified) {
        setVerifyEmail(res.email || verifyEmail);
        setMode('pending_approval');
        return;
      }
      setVerifyNotice(`A fresh verification link was sent to ${res.email || verifyEmail}.`);
      setCooldown(45);
    } catch (err) {
      if (err.authCode === 'session-expired') {
        setError(err.message);
        setMode('signin');
      } else {
        setVerifyError(err.message || 'Unable to resend verification email. Please try again.');
      }
    } finally {
      setResendingVerify(false);
    }
  };

  // ------------------------------------------------------ Forgot password
  const onResetPassword = async (e) => {
    e.preventDefault();
    setResetError('');
    const cleanEmail = resetEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setResetError('Enter a valid email address.');
      return;
    }
    setResetSubmitting(true);
    try {
      await resetPassword(cleanEmail);
      setResetSent(true);
    } catch (err) {
      setResetError(err.message || 'Unable to send reset link. Please try again.');
    } finally {
      setResetSubmitting(false);
    }
  };

  const isPendingError = errorCode === 'pending-approval';
  const showTabs = mode === 'signin' || mode === 'signup';

  return (
    <div className="min-h-dvh bg-white lg:grid lg:grid-cols-[1.02fr_1fr]">
      {/* Brand panel */}
      <aside className="relative hidden overflow-hidden bg-navy-900 p-10 text-white lg:flex lg:flex-col xl:p-14">
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          <div className="absolute inset-0 bg-grid opacity-[0.16]" />
          <div className="absolute -left-24 top-1/4 h-96 w-96 rounded-full bg-blue-500/25 blur-3xl" />
          <div className="absolute -bottom-24 -right-16 h-96 w-96 rounded-full bg-teal-400/20 blur-3xl" />
        </div>

        <div className="relative flex items-center justify-between">
          <Logo to="/" dark />
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-navy-200 transition hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to website
          </Link>
        </div>

        <div className="relative my-auto py-10">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-teal-300">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Robotics Inventory &amp; Finance OS
          </span>
          <h1 className="mt-5 max-w-xl text-balance font-display text-4xl font-extrabold leading-[1.12] tracking-tight xl:text-[46px]">
            Every component accounted for.{' '}
            <span className="bg-gradient-to-r from-blue-300 to-teal-300 bg-clip-text text-transparent">
              Every rupee traceable.
            </span>
          </h1>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-navy-200">
            New participants verify their email address first, then wait for administrator approval before entering the lab workspace.
          </p>

          <ul className="mt-8 space-y-3.5">
            {HIGHLIGHTS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-sm text-navy-100">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.06] text-teal-300">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative rounded-2xl border border-white/10 bg-white/[0.05] p-4 backdrop-blur">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-400/15 text-teal-300">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[13px] font-semibold text-white">2-Step Account Activation</p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-navy-300">
                <span className="font-semibold text-teal-300">1.</span> Verify your email link →{' '}
                <span className="font-semibold text-teal-300">2.</span> Admin approves &amp; activates your account.
              </p>
            </div>
          </div>
        </div>
      </aside>

      {/* Form panel */}
      <main className="flex min-h-dvh flex-col px-4 py-6 sm:px-8 lg:overflow-y-auto lg:px-10 lg:py-10 xl:px-16">
        <div className="flex items-center justify-between lg:hidden">
          <Logo to="/" />
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-2 text-[13px] font-medium text-slate-500 transition hover:text-navy-900"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Website
          </Link>
        </div>

        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-6 lg:py-4">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          >
            {/* Segmented switcher for Sign in / Create account */}
            {showTabs && (
              <div
                className="mb-6 grid grid-cols-2 gap-1 rounded-2xl border border-slate-200 bg-slate-100/80 p-1"
                role="tablist"
                aria-label="Authentication options"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signin'}
                  onClick={() => switchMode('signin')}
                  className={cn(
                    'flex min-h-[42px] items-center justify-center gap-2 rounded-xl text-[13.5px] font-semibold transition-all',
                    mode === 'signin'
                      ? 'bg-white text-navy-900 shadow-soft'
                      : 'text-slate-500 hover:text-navy-800',
                  )}
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  Sign in
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'signup'}
                  onClick={() => switchMode('signup')}
                  className={cn(
                    'flex min-h-[42px] items-center justify-center gap-2 rounded-xl text-[13.5px] font-semibold transition-all',
                    mode === 'signup'
                      ? 'bg-white text-navy-900 shadow-soft'
                      : 'text-slate-500 hover:text-navy-800',
                  )}
                >
                  <UserPlus className="h-4 w-4" aria-hidden="true" />
                  Create account
                </button>
              </div>
            )}

            <AnimatePresence mode="wait">
              {/* ================================================= SIGN IN */}
              {mode === 'signin' && (
                <motion.div
                  key="signin"
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 10 }}
                  transition={{ duration: 0.2 }}
                >
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-teal-700">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Existing user login
                  </span>
                  <h2 className="mt-3 font-display text-[28px] font-extrabold leading-tight tracking-tight text-navy-900 sm:text-[32px]">
                    Welcome back
                  </h2>
                  <p className="mt-1.5 text-[14.5px] leading-relaxed text-slate-600">
                    Sign in to access your RoboVault dashboard.
                  </p>

                  <form onSubmit={onSignIn} className="mt-6 space-y-4" noValidate>
                    <Field label="Email address" htmlFor="login-email" required>
                      <Input
                        id="login-email"
                        type="email"
                        autoComplete="email"
                        inputMode="email"
                        icon={Mail}
                        placeholder="you@example.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        aria-invalid={Boolean(error)}
                      />
                    </Field>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="login-password"
                          className="flex items-center gap-1 text-[13px] font-semibold text-navy-800"
                        >
                          Password <span className="text-rose-500">*</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => switchMode('forgot')}
                          className="text-xs font-semibold text-blue-600 transition hover:text-blue-700 hover:underline"
                        >
                          Forgot password?
                        </button>
                      </div>
                      <div className="relative">
                        <Lock
                          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                          aria-hidden="true"
                        />
                        <input
                          id="login-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          placeholder="Enter your password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="block min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pl-10 pr-12 text-base text-navy-900 shadow-soft placeholder:text-slate-400 transition focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/10 sm:text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          className="absolute right-1.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-navy-800"
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                        >
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    <AnimatePresence>
                      {error && (
                        <motion.div
                          role="alert"
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          className="overflow-hidden"
                        >
                          <div
                            className={cn(
                              'flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-[13px] font-medium leading-relaxed',
                              isPendingError
                                ? 'border border-amber-200 bg-amber-50 text-amber-900'
                                : 'bg-rose-50 text-rose-700',
                            )}
                          >
                            {isPendingError ? (
                              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                            ) : (
                              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                            )}
                            <div>
                              {isPendingError && (
                                <p className="font-semibold text-amber-900">Admin approval required</p>
                              )}
                              <p className={isPendingError ? 'mt-0.5 text-[12.5px] font-normal text-amber-800' : ''}>
                                {error}
                              </p>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <Button type="submit" size="lg" loading={submitting} className="w-full">
                      {submitting ? 'Signing in…' : 'Sign in'}
                      {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                    </Button>
                  </form>

                  <p className="mt-6 text-center text-[13px] text-slate-600">
                    New participant?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('signup')}
                      className="font-semibold text-blue-600 transition hover:text-blue-700 hover:underline"
                    >
                      Create an account
                    </button>
                  </p>
                </motion.div>
              )}

              {/* ========================================== CREATE ACCOUNT */}
              {mode === 'signup' && (
                <motion.div
                  key="signup"
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  transition={{ duration: 0.2 }}
                >
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-blue-700">
                    <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    New participant registration
                  </span>
                  <h2 className="mt-3 font-display text-[28px] font-extrabold leading-tight tracking-tight text-navy-900 sm:text-[32px]">
                    Create account
                  </h2>
                  <p className="mt-1.5 text-[14.5px] leading-relaxed text-slate-600">
                    Verify your email first, then an admin approves and activates your account.
                  </p>

                  {/* 2-step indicator */}
                  <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 text-[11.5px]">
                    <div className="flex items-center gap-2 font-semibold text-blue-700">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[10px] font-bold text-white">
                        1
                      </span>
                      Email verification
                    </div>
                    <div className="flex items-center gap-2 font-medium text-slate-500">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[10px] font-bold text-slate-600">
                        2
                      </span>
                      Admin approval
                    </div>
                  </div>

                  <form onSubmit={onSignUp} className="mt-5 space-y-3.5" noValidate>
                    <Field label="Full name" htmlFor="signup-name" required error={signupFieldErrors.name}>
                      <Input
                        id="signup-name"
                        type="text"
                        autoComplete="name"
                        icon={User}
                        placeholder="e.g. Priya Sharma"
                        value={signupForm.name}
                        onChange={(e) => updateSignupField('name', e.target.value)}
                        maxLength={60}
                      />
                    </Field>

                    <Field label="Email address" htmlFor="signup-email" required error={signupFieldErrors.email}>
                      <Input
                        id="signup-email"
                        type="email"
                        autoComplete="email"
                        inputMode="email"
                        icon={Mail}
                        placeholder="you@example.com"
                        value={signupForm.email}
                        onChange={(e) => updateSignupField('email', e.target.value)}
                      />
                    </Field>

                    <div className="grid gap-3.5 sm:grid-cols-2">
                      <Field label="Phone" htmlFor="signup-phone">
                        <Input
                          id="signup-phone"
                          type="tel"
                          inputMode="tel"
                          icon={Phone}
                          placeholder="+91 …"
                          value={signupForm.phone}
                          onChange={(e) => updateSignupField('phone', e.target.value)}
                        />
                      </Field>
                      <Field label="Roll / member ID" htmlFor="signup-roll">
                        <Input
                          id="signup-roll"
                          icon={Hash}
                          placeholder="e.g. RV-058"
                          value={signupForm.rollNo}
                          onChange={(e) => updateSignupField('rollNo', e.target.value)}
                          maxLength={20}
                        />
                      </Field>
                    </div>

                    <div className="grid gap-3.5 sm:grid-cols-2">
                      <Field label="Sub-team" htmlFor="signup-team">
                        <Input
                          id="signup-team"
                          placeholder="e.g. Electronics"
                          value={signupForm.team}
                          onChange={(e) => updateSignupField('team', e.target.value)}
                          maxLength={40}
                        />
                      </Field>
                      <Field label="Event" htmlFor="signup-event" required error={signupFieldErrors.event}>
                        <Select
                          id="signup-event"
                          value={signupForm.event}
                          onChange={(e) => updateSignupField('event', e.target.value)}
                        >
                          <option value="" disabled>
                            Select event…
                          </option>
                          {EVENT_NAMES.map((name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                        </Select>
                      </Field>
                    </div>

                    <div className="grid gap-3.5 sm:grid-cols-2">
                      <Field
                        label="Password"
                        htmlFor="signup-password"
                        required
                        error={signupFieldErrors.password}
                      >
                        <div className="relative">
                          <Lock
                            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                            aria-hidden="true"
                          />
                          <input
                            id="signup-password"
                            type={showSignupPassword ? 'text' : 'password'}
                            autoComplete="new-password"
                            placeholder="Min. 6 chars"
                            value={signupForm.password}
                            onChange={(e) => updateSignupField('password', e.target.value)}
                            className="block min-h-[44px] w-full rounded-xl border border-slate-200 bg-white pl-10 pr-10 text-base text-navy-900 shadow-soft placeholder:text-slate-400 transition focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/10 sm:text-sm"
                          />
                          <button
                            type="button"
                            onClick={() => setShowSignupPassword((v) => !v)}
                            className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-navy-800"
                            aria-label={showSignupPassword ? 'Hide password' : 'Show password'}
                          >
                            {showSignupPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </Field>

                      <Field
                        label="Confirm password"
                        htmlFor="signup-confirm"
                        required
                        error={signupFieldErrors.confirmPassword}
                      >
                        <Input
                          id="signup-confirm"
                          type={showSignupPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          icon={Lock}
                          placeholder="Re-enter password"
                          value={signupForm.confirmPassword}
                          onChange={(e) => updateSignupField('confirmPassword', e.target.value)}
                        />
                      </Field>
                    </div>

                    <AnimatePresence>
                      {signupError && (
                        <motion.div
                          role="alert"
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          className="overflow-hidden"
                        >
                          <div className="flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-3 text-[13px] font-medium leading-relaxed text-rose-700">
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                            {signupError}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <Button type="submit" size="lg" loading={signupSubmitting} className="w-full">
                      {signupSubmitting ? 'Creating account…' : 'Create account & verify email'}
                      {!signupSubmitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                    </Button>
                  </form>

                  <p className="mt-5 text-center text-[13px] text-slate-600">
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('signin')}
                      className="font-semibold text-blue-600 transition hover:text-blue-700 hover:underline"
                    >
                      Sign in
                    </button>
                  </p>
                </motion.div>
              )}

              {/* =========================== STEP 1: EMAIL VERIFICATION */}
              {mode === 'verify' && (
                <motion.div
                  key="verify"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                >
                  {/* Step progress */}
                  <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 text-[11.5px]">
                    <div className="flex items-center gap-2 font-semibold text-blue-700">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[10px] font-bold text-white">
                        1
                      </span>
                      Verify email
                    </div>
                    <div className="flex items-center gap-2 font-medium text-slate-400">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[10px] font-bold text-slate-500">
                        2
                      </span>
                      Admin approval
                    </div>
                  </div>

                  <div className="rounded-3xl border border-blue-200/80 bg-blue-50/60 p-6 text-center">
                    <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-100 text-blue-600">
                      <MailCheck className="h-7 w-7" aria-hidden="true" />
                    </span>
                    <h2 className="mt-4 font-display text-2xl font-extrabold tracking-tight text-navy-900">
                      Verify your email
                    </h2>
                    <p className="mt-2 text-[14px] leading-relaxed text-slate-700">
                      We sent a verification link to{' '}
                      <span className="font-semibold text-navy-900">{verifyEmail}</span>.
                    </p>
                    <p className="mt-2 text-[12.5px] leading-relaxed text-slate-500">
                      Open the link in your email inbox (check spam/junk if needed), then click the button below to continue to the admin approval step.
                    </p>

                    {verifyNotice && (
                      <div className="mt-4 flex items-start gap-2 rounded-xl border border-blue-200 bg-white/90 px-3.5 py-2.5 text-left text-[12.5px] text-blue-900">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" aria-hidden="true" />
                        <span>{verifyNotice}</span>
                      </div>
                    )}

                    {verifyError && (
                      <div role="alert" className="mt-4 flex items-start gap-2 rounded-xl bg-rose-50 px-3.5 py-2.5 text-left text-[12.5px] font-medium text-rose-700">
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{verifyError}</span>
                      </div>
                    )}

                    <div className="mt-5 space-y-2.5">
                      <Button
                        size="lg"
                        className="w-full"
                        loading={checkingVerify}
                        onClick={onCheckVerified}
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        {checkingVerify ? 'Checking verification…' : "I've verified my email"}
                      </Button>

                      <Button
                        variant="secondary"
                        size="md"
                        className="w-full"
                        loading={resendingVerify}
                        disabled={cooldown > 0 || resendingVerify}
                        onClick={onResendVerification}
                      >
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        {cooldown > 0
                          ? `Resend email in ${cooldown}s`
                          : 'Resend verification email'}
                      </Button>
                    </div>

                    <button
                      type="button"
                      onClick={() => switchMode('signin')}
                      className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-navy-900"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      Back to Sign in
                    </button>
                  </div>
                </motion.div>
              )}

              {/* ======================= STEP 2: ADMIN APPROVAL REQUIRED */}
              {mode === 'pending_approval' && (
                <motion.div
                  key="pending_approval"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                >
                  {/* Step progress */}
                  <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50/80 p-2.5 text-[11.5px]">
                    <div className="flex items-center gap-2 font-semibold text-teal-700">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-600 text-white">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      Email verified
                    </div>
                    <div className="flex items-center gap-2 font-semibold text-amber-700">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-500 text-[10px] font-bold text-white">
                        2
                      </span>
                      Admin approval
                    </div>
                  </div>

                  <div className="rounded-3xl border border-amber-200/80 bg-amber-50/70 p-6 text-center">
                    <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-600">
                      <Clock className="h-7 w-7" aria-hidden="true" />
                    </span>
                    <h2 className="mt-4 font-display text-2xl font-extrabold tracking-tight text-navy-900">
                      Admin approval required
                    </h2>
                    <p className="mt-2 text-[14px] leading-relaxed text-slate-700">
                      Your email <span className="font-semibold text-navy-900">{verifyEmail}</span> has been verified!
                    </p>
                    <div className="mt-4 rounded-xl border border-amber-200 bg-white/85 p-3.5 text-left text-[12.5px] leading-relaxed text-slate-600">
                      <p className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" aria-hidden="true" />
                        <span>
                          Step 1 complete: Email verified.
                        </span>
                      </p>
                      <p className="mt-2 flex items-start gap-2">
                        <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                        <span>
                          Step 2 pending: An administrator must now <strong className="text-navy-900">approve &amp; activate</strong> your account before you can sign in.
                        </span>
                      </p>
                    </div>
                    <Button
                      size="lg"
                      className="mt-5 w-full"
                      onClick={() => switchMode('signin')}
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                      Back to Sign in
                    </Button>
                  </div>
                </motion.div>
              )}

              {/* ========================================= FORGOT PASSWORD */}
              {mode === 'forgot' && (
                <motion.div
                  key="forgot"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.2 }}
                >
                  <button
                    type="button"
                    onClick={() => switchMode('signin')}
                    className="mb-5 inline-flex items-center gap-1.5 rounded-lg px-1 py-1 text-[13px] font-semibold text-slate-500 transition hover:text-navy-900"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    Back to Sign in
                  </button>

                  {resetSent ? (
                    <div className="rounded-3xl border border-teal-200/80 bg-teal-50/70 p-6 text-center">
                      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-100 text-teal-600">
                        <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
                      </span>
                      <h2 className="mt-4 font-display text-2xl font-extrabold tracking-tight text-navy-900">
                        Check your inbox
                      </h2>
                      <p className="mt-2 text-[14px] leading-relaxed text-slate-700">
                        We sent a password reset link to{' '}
                        <span className="font-semibold text-navy-900">{resetEmail.trim().toLowerCase()}</span>.
                      </p>
                      <p className="mt-2 text-[12.5px] leading-relaxed text-slate-500">
                        If you don&apos;t see it within a minute, check your spam or junk folder.
                      </p>
                      <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
                        <Button
                          variant="secondary"
                          size="md"
                          className="flex-1"
                          onClick={() => {
                            setResetSent(false);
                            setResetError('');
                          }}
                        >
                          Send again
                        </Button>
                        <Button
                          size="md"
                          className="flex-1"
                          onClick={() => switchMode('signin')}
                        >
                          Back to Sign in
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                        <KeyRound className="h-6 w-6" aria-hidden="true" />
                      </span>
                      <h2 className="mt-4 font-display text-[28px] font-extrabold leading-tight tracking-tight text-navy-900 sm:text-[32px]">
                        Forgot password?
                      </h2>
                      <p className="mt-1.5 text-[14.5px] leading-relaxed text-slate-600">
                        Enter the email linked to your account and we&apos;ll send you a secure Firebase password reset link.
                      </p>

                      <form onSubmit={onResetPassword} className="mt-6 space-y-4" noValidate>
                        <Field label="Email address" htmlFor="reset-email" required error={resetError}>
                          <Input
                            id="reset-email"
                            type="email"
                            autoComplete="email"
                            inputMode="email"
                            icon={Mail}
                            placeholder="you@example.com"
                            value={resetEmail}
                            onChange={(e) => {
                              setResetEmail(e.target.value);
                              if (resetError) setResetError('');
                            }}
                          />
                        </Field>

                        <Button type="submit" size="lg" loading={resetSubmitting} className="w-full">
                          {resetSubmitting ? 'Sending reset link…' : 'Send reset link'}
                          {!resetSubmitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
                        </Button>
                      </form>
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </div>

        <p className="mx-auto mt-6 flex w-full max-w-md items-center justify-center gap-1.5 text-center text-[11.5px] text-slate-400">
          <LogoMark className="hidden" />
          <Trophy className="hidden" />
          © {new Date().getFullYear()} RoboVault · Secured with Firebase
        </p>
      </main>
    </div>
  );
}
