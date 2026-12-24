import { Link } from 'react-router-dom';
import { cn } from '../lib/utils';

export function LogoMark({ className }) {
  return (
    <span className={cn('relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-navy-900 shadow-sm', className)}>
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
        <path d="M5 9.5 7.2 5h9.6L19 9.5V18a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 18V9.5Z" fill="#2563EB" />
        <rect x="8" y="11" width="8" height="5.2" rx="2.2" fill="#fff" />
        <circle cx="10" cy="13.6" r="1.05" fill="#0B1B3A" />
        <circle cx="14" cy="13.6" r="1.05" fill="#0B1B3A" />
        <path d="M12 5V2.8" stroke="#2DD4BF" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="12" cy="2.4" r="1.25" fill="#2DD4BF" />
      </svg>
    </span>
  );
}

export function Logo({ to = '/', dark = false, compact = false, className, markClassName }) {
  return (
    <Link to={to} className={cn('group inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 focus-visible:ring-offset-2', className)} aria-label="RoboVault home">
      <LogoMark className={markClassName} />
      {!compact && (
        <span className={cn('font-display text-[19px] font-extrabold leading-none tracking-tight', dark ? 'text-white' : 'text-navy-900')}>
          Robo<span className="text-blue-500">Vault</span>
        </span>
      )}
    </Link>
  );
}
