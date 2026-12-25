import { useEffect, useId } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Check, ChevronDown, Loader2, Search, X } from 'lucide-react';
import { cn, initials } from '../../lib/utils';

/* ------------------------------------------------------------------ Button */

const BUTTON_BASE =
  'inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-55 disabled:shadow-none';

const BUTTON_VARIANTS = {
  primary: 'bg-blue-600 text-white shadow-sm shadow-blue-600/25 hover:bg-blue-700 active:scale-[0.98]',
  secondary:
    'border border-slate-200 bg-white text-navy-800 shadow-soft hover:border-slate-300 hover:bg-slate-50 active:scale-[0.98]',
  ghost: 'text-navy-700 hover:bg-navy-900/5 active:bg-navy-900/10',
  subtle: 'bg-blue-50 text-blue-700 hover:bg-blue-100 active:scale-[0.98]',
  teal: 'bg-teal-600 text-white shadow-sm shadow-teal-600/25 hover:bg-teal-700 active:scale-[0.98]',
  danger: 'bg-rose-600 text-white shadow-sm shadow-rose-600/20 hover:bg-rose-700 active:scale-[0.98]',
  dangerSoft: 'bg-rose-50 text-rose-700 hover:bg-rose-100 active:scale-[0.98]',
  outline: 'border border-blue-200 bg-white text-blue-700 hover:border-blue-300 hover:bg-blue-50 active:scale-[0.98]',
  dark: 'bg-navy-900 text-white shadow-sm shadow-navy-900/20 hover:bg-navy-800 active:scale-[0.98]',
  white: 'bg-white text-navy-900 shadow-sm hover:bg-blue-50 active:scale-[0.98]',
};

const BUTTON_SIZES = {
  xs: 'h-8 px-2.5 text-xs',
  sm: 'h-9 px-3 text-xs',
  md: 'min-h-[44px] px-4 text-sm',
  lg: 'min-h-[48px] px-5 text-[15px] sm:px-6',
  icon: 'h-11 w-11',
  iconSm: 'h-9 w-9',
};

export function buttonClasses({ variant = 'primary', size = 'md', className } = {}) {
  return cn(BUTTON_BASE, BUTTON_VARIANTS[variant] || BUTTON_VARIANTS.primary, BUTTON_SIZES[size] || BUTTON_SIZES.md, className);
}

export function Button({ variant = 'primary', size = 'md', className, loading, children, disabled, type = 'button', ...props }) {
  return (
    <button type={type} disabled={disabled || loading} className={buttonClasses({ variant, size, className })} {...props}>
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function IconButton({ label, variant = 'ghost', size = 'icon', className, children, ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={buttonClasses({ variant, size, className: cn('!px-0', className) })}
      {...props}
    >
      {children}
    </button>
  );
}

/* -------------------------------------------------------------------- Card */

export function Card({ className, children, as: Tag = 'div', ...props }) {
  return (
    <Tag className={cn('rounded-2xl border border-slate-200/80 bg-white shadow-card', className)} {...props}>
      {children}
    </Tag>
  );
}

export function CardHeader({ title, subtitle, action, icon: Icon, className }) {
  return (
    <div className={cn('flex items-start justify-between gap-3 px-4 pt-4 sm:px-5 sm:pt-5', className)}>
      <div className="flex min-w-0 items-start gap-3">
        {Icon && (
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0">
          <h3 className="font-display text-[15px] font-bold tracking-tight text-navy-900 sm:text-base">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs leading-relaxed text-slate-500 sm:text-[13px]">{subtitle}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------- Badge */

const BADGE_TONES = {
  blue: 'bg-blue-50 text-blue-700 ring-blue-600/10',
  teal: 'bg-teal-50 text-teal-700 ring-teal-600/10',
  amber: 'bg-amber-50 text-amber-700 ring-amber-600/10',
  red: 'bg-rose-50 text-rose-700 ring-rose-600/10',
  slate: 'bg-slate-100 text-slate-600 ring-slate-500/10',
  navy: 'bg-navy-900/5 text-navy-800 ring-navy-900/10',
  violet: 'bg-violet-50 text-violet-700 ring-violet-600/10',
};

export function Badge({ tone = 'slate', className, children, dot = false }) {
  const dotColors = { blue: 'bg-blue-500', teal: 'bg-teal-500', amber: 'bg-amber-500', red: 'bg-rose-500', slate: 'bg-slate-400', navy: 'bg-navy-700', violet: 'bg-violet-500' };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold leading-none ring-1 ring-inset sm:text-xs',
        BADGE_TONES[tone] || BADGE_TONES.slate,
        className,
      )}
    >
      {dot && <span className={cn('h-1.5 w-1.5 rounded-full', dotColors[tone] || dotColors.slate)} aria-hidden="true" />}
      {children}
    </span>
  );
}

/* ------------------------------------------------------------ Form inputs */

const FIELD_BASE =
  'block w-full min-h-[44px] rounded-xl border border-slate-200 bg-white px-3.5 text-base text-navy-900 shadow-soft placeholder:text-slate-400 transition focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/10 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 sm:text-sm';

export function Field({ label, hint, error, required, htmlFor, className, children }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <label htmlFor={htmlFor} className="flex items-center gap-1 text-[13px] font-semibold text-navy-800">
          {label}
          {required && <span className="text-rose-500">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p className="flex items-start gap-1 text-xs font-medium text-rose-600">
          <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : (
        hint && <p className="text-xs leading-relaxed text-slate-500">{hint}</p>
      )}
    </div>
  );
}

export function Input({ className, icon: Icon, ...props }) {
  if (Icon) {
    return (
      <div className="relative">
        <Icon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input className={cn(FIELD_BASE, 'pl-10', className)} {...props} />
      </div>
    );
  }
  return <input className={cn(FIELD_BASE, className)} {...props} />;
}

export function Textarea({ className, rows = 3, ...props }) {
  return <textarea rows={rows} className={cn(FIELD_BASE, 'py-2.5 leading-relaxed', className)} {...props} />;
}

export function Select({ className, children, ...props }) {
  return (
    <div className="relative">
      <select className={cn(FIELD_BASE, 'appearance-none pr-9', className)} {...props}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Search…', className, ...props }) {
  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className={cn(FIELD_BASE, 'pl-10 pr-9')}
        {...props}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-navy-800"
          aria-label="Clear search"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function Checkbox({ checked, onChange, className, ...props }) {
  return (
    <span
      className={cn(
        'relative inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors',
        checked ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white',
        className,
      )}
    >
      <input
        type="checkbox"
        checked={Boolean(checked)}
        onChange={(e) => onChange?.(e.target.checked, e)}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        {...props}
      />
      {checked && <Check className="pointer-events-none h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />}
    </span>
  );
}

export function Switch({ checked, onChange, label, description, disabled }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        {label && (
          <label htmlFor={id} className="block text-sm font-semibold text-navy-900">
            {label}
          </label>
        )}
        {description && <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative mt-0.5 inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 focus-visible:ring-offset-2 disabled:opacity-50',
          checked ? 'bg-blue-600' : 'bg-slate-200',
        )}
      >
        <span
          className={cn(
            'inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform',
            checked ? 'translate-x-6' : 'translate-x-1',
          )}
        />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------- Modal */

const MODAL_SIZES = {
  sm: 'sm:max-w-md',
  md: 'sm:max-w-lg',
  lg: 'sm:max-w-2xl',
  xl: 'sm:max-w-4xl',
};

export function Modal({ open, onClose, title, description, children, footer, size = 'md', hideClose = false }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center sm:p-4">
          <motion.div
            className="absolute inset-0 bg-navy-950/50 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={typeof title === 'string' ? title : undefined}
            initial={{ opacity: 0, y: 44, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 28, scale: 0.985 }}
            transition={{ type: 'spring', damping: 30, stiffness: 320 }}
            className={cn(
              'relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-lift sm:rounded-2xl',
              MODAL_SIZES[size] || MODAL_SIZES.md,
            )}
          >
            <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-slate-200 sm:hidden" aria-hidden="true" />
            {(title || !hideClose) && (
              <div className="flex items-start justify-between gap-3 px-4 pb-3 pt-3 sm:px-6 sm:pb-4 sm:pt-5">
                <div className="min-w-0">
                  {title && (
                    <h2 className="font-display text-lg font-bold tracking-tight text-navy-900 sm:text-xl">{title}</h2>
                  )}
                  {description && <p className="mt-1 text-sm leading-relaxed text-slate-500">{description}</p>}
                </div>
                {!hideClose && (
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close dialog"
                    className="-mr-1.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-navy-900"
                  >
                    <X className="h-5 w-5" />
                  </button>
                )}
              </div>
            )}
            <div className="flex-1 overflow-y-auto px-4 pb-5 pt-1 sm:px-6 sm:pb-6">{children}</div>
            {footer && (
              <div className="safe-bottom border-t border-slate-100 bg-slate-50/70 px-4 pt-3 sm:px-6 sm:pb-4">{footer}</div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/* ------------------------------------------------------------------ Drawer */

export function Drawer({ open, onClose, title, description, children, footer, width = 'sm:max-w-md' }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[100] flex justify-end">
          <motion.div
            className="absolute inset-0 bg-navy-950/50 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            aria-hidden="true"
          />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label={typeof title === 'string' ? title : 'Panel'}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 32, stiffness: 340 }}
            className={cn('relative flex h-full w-full max-w-[92vw] flex-col bg-white shadow-lift', width)}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-6">
              <div className="min-w-0">
                {title && <h2 className="font-display text-lg font-bold tracking-tight text-navy-900">{title}</h2>}
                {description && <p className="mt-0.5 text-sm text-slate-500">{description}</p>}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close panel"
                className="-mr-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-navy-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">{children}</div>
            {footer && <div className="safe-bottom border-t border-slate-100 bg-slate-50/70 px-4 pt-3 sm:px-6 sm:pb-4">{footer}</div>}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/* -------------------------------------------------------------- Misc bits */

export function Avatar({ name = '', photo = '', size = 'md', className, tone = 'auto' }) {
  const sizes = {
    xs: 'h-7 w-7 text-[10px]',
    sm: 'h-9 w-9 text-xs',
    md: 'h-10 w-10 text-sm',
    lg: 'h-12 w-12 text-base',
    xl: 'h-16 w-16 text-xl',
  };
  const palettes = [
    'bg-blue-100 text-blue-700',
    'bg-teal-100 text-teal-700',
    'bg-violet-100 text-violet-700',
    'bg-amber-100 text-amber-700',
    'bg-rose-100 text-rose-700',
    'bg-navy-100 text-navy-800',
  ];
  const hash = [...String(name)].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const palette = tone === 'blue' ? palettes[0] : tone === 'teal' ? palettes[1] : palettes[hash % palettes.length];
  const src = String(photo || '').trim();
  if (src) {
    return (
      <span className={cn('inline-flex shrink-0 overflow-hidden rounded-full ring-1 ring-slate-200', sizes[size], className)}>
        <img src={src} alt={name ? `${name} profile picture` : 'Profile picture'} className="h-full w-full object-cover" loading="lazy" />
      </span>
    );
  }
  return (
    <span
      className={cn('inline-flex shrink-0 items-center justify-center rounded-full font-bold', sizes[size], palette, className)}
      aria-hidden="true"
    >
      {initials(name) || '?'}
    </span>
  );
}

export function EmptyState({ icon: Icon, title, description, action, className }) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-4 py-10 text-center sm:py-12', className)}>
      {Icon && (
        <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
          <Icon className="h-6 w-6" aria-hidden="true" />
        </span>
      )}
      <p className="text-sm font-semibold text-navy-900">{title}</p>
      {description && <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-slate-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ProgressBar({ value, tone = 'blue', className }) {
  const tones = { blue: 'bg-blue-600', teal: 'bg-teal-500', amber: 'bg-amber-500', red: 'bg-rose-500', navy: 'bg-navy-800' };
  const pct = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-slate-100', className)} role="presentation">
      <div className={cn('h-full rounded-full transition-all duration-500', tones[tone] || tones.blue)} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Tabs({ tabs, value, onChange, className }) {
  return (
    <div className={cn('no-scrollbar flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1', className)} role="tablist">
      {tabs.map((tab) => {
        const active = tab.value === value;
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.value)}
            className={cn(
              'inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg px-3.5 text-[13px] font-semibold transition-all',
              active ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-500 hover:text-navy-800',
            )}
          >
            {tab.label}
            {tab.count !== undefined && (
              <span className={cn('rounded-full px-1.5 py-0.5 text-[10px] font-bold', active ? 'bg-blue-50 text-blue-700' : 'bg-slate-200 text-slate-600')}>
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function ConfirmDialog({ open, onClose, onConfirm, title, description, confirmLabel = 'Confirm', tone = 'danger', loading }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm} loading={loading} className="w-full sm:w-auto">
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <p className="text-sm leading-relaxed text-slate-600">{description}</p>
    </Modal>
  );
}

export function PageHeader({ title, subtitle, actions, avatar, className }) {
  return (
    <div className={cn('flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="flex min-w-0 items-center gap-3">
        {avatar && <div className="shrink-0">{avatar}</div>}
        <div className="min-w-0">
          <h1 className="font-display text-[22px] font-extrabold leading-tight tracking-tight text-navy-900 sm:text-2xl lg:text-[28px]">
            {title}
          </h1>
          {subtitle && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-500">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Spinner({ className }) {
  return <Loader2 className={cn('h-5 w-5 animate-spin text-blue-600', className)} aria-hidden="true" />;
}
