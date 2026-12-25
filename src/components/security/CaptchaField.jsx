import { RefreshCw } from 'lucide-react';

const CAPTCHA_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Make a short, easy-to-read CAPTCHA code. It never uses 0/O or 1/I/L. */
export function makeCaptchaCode(length = 5) {
  let code = '';
  for (let i = 0; i < length; i += 1) {
    const idx = Math.floor(Math.random() * CAPTCHA_ALPHABET.length);
    code += CAPTCHA_ALPHABET[idx];
  }
  return code;
}

/**
 * A simple visual CAPTCHA. The code is shown with rotated, shifted letters
 * and two thin lines through it. The admin must type the same code to confirm
 * a change.
 */
export default function CaptchaField({ code, input, onInputChange, onRefresh, error, id = 'captcha-input' }) {
  const chars = String(code || '').split('');
  return (
    <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-semibold text-navy-900">CAPTCHA check</p>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-50"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          New code
        </button>
      </div>

      <div className="relative inline-flex select-none items-center overflow-hidden rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-soft">
        <div className="flex items-center gap-1.5" aria-label="CAPTCHA code">
          {chars.map((ch, index) => {
            const seed = ch.charCodeAt(0) + index * 37;
            const rotate = (seed % 31) - 15;
            const shift = (seed % 7) - 3;
            return (
              <span
                key={`${ch}-${index}`}
                aria-hidden="true"
                className="inline-block font-mono text-[22px] font-extrabold leading-none text-navy-900"
                style={{
                  transform: `rotate(${rotate}deg) translateY(${shift}px)`,
                  letterSpacing: '0.04em',
                  background: index % 2 === 0 ? 'linear-gradient(180deg,#0f172a,#334155)' : 'linear-gradient(180deg,#1e3a8a,#0f172a)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                  backgroundClip: 'text',
                }}
              >
                {ch}
              </span>
            );
          })}
        </div>
        <svg
          className="pointer-events-none absolute inset-0 h-full w-full"
          viewBox="0 0 160 52"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <line x1="4" y1="34" x2="156" y2="18" stroke="#64748b" strokeWidth="1.2" strokeOpacity="0.55" />
          <line x1="6" y1="14" x2="154" y2="40" stroke="#94a3b8" strokeWidth="1" strokeOpacity="0.6" />
        </svg>
        <span className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-slate-300/30" aria-hidden="true" />
      </div>

      <label htmlFor={id} className="block text-[13px] font-semibold text-navy-800">
        Type the CAPTCHA code
      </label>
      <input
        id={id}
        value={input}
        onChange={(e) => onInputChange(String(e.target.value || '').toUpperCase())}
        placeholder="Type the 5 characters shown above"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck="false"
        maxLength={8}
        className="block min-h-[44px] w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-base uppercase tracking-[0.22em] text-navy-900 shadow-soft placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 transition focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-500/10 sm:text-sm"
      />
      {error ? (
        <p className="text-xs font-medium text-rose-600" role="alert">{error}</p>
      ) : (
        <p className="text-xs leading-relaxed text-slate-500">
          You must type this code each time you save an access change.
        </p>
      )}
    </div>
  );
}
