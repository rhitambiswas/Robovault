import { formatCompactNumber, formatCurrency } from '../../lib/utils';

function niceCeil(value) {
  if (value <= 0) return 10;
  const exp = Math.floor(Math.log10(value));
  const base = 10 ** exp;
  const frac = value / base;
  let nice;
  if (frac <= 1) nice = 1;
  else if (frac <= 2) nice = 2;
  else if (frac <= 2.5) nice = 2.5;
  else if (frac <= 5) nice = 5;
  else nice = 10;
  return nice * base;
}

/**
 * Responsive grouped bar chart (pure SVG). Used for monthly income vs. spending.
 */
export function MonthlyBarChart({ data = [], height = 210, currency = 'INR' }) {
  const W = 360;
  const H = 200;
  const padL = 40;
  const padR = 6;
  const padT = 10;
  const padB = 26;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;
  const max = Math.max(1, ...data.map((d) => Math.max(d.income || 0, d.expense || 0)));
  const top = niceCeil(max);
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const groupW = data.length ? innerW / data.length : innerW;
  const barW = Math.max(6, Math.min(14, groupW / 3.4));
  const gap = 3;

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="h-auto w-full"
      style={{ maxHeight: height }}
      role="img"
      aria-label="Monthly income and spending chart"
    >
      {ticks.map((t) => {
        const y = padT + innerH * (1 - t);
        const val = top * t;
        return (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y} y2={y} stroke="#E6ECF5" strokeWidth="1" strokeDasharray={t === 0 ? '0' : '3 4'} />
            <text x={padL - 7} y={y + 3.5} textAnchor="end" fontSize="8.5" fill="#8A9AB5" fontWeight="500">
              {formatCompactNumber(val)}
            </text>
          </g>
        );
      })}
      {data.map((d, i) => {
        const cx = padL + i * groupW + groupW / 2;
        const incomeH = Math.max(0, ((d.income || 0) / top) * innerH);
        const expenseH = Math.max(0, ((d.expense || 0) / top) * innerH);
        const totalW = barW * 2 + gap;
        const x1 = cx - totalW / 2;
        const x2 = x1 + barW + gap;
        return (
          <g key={`${d.label}-${i}`}>
            {incomeH > 0 && (
              <rect x={x1} y={padT + innerH - incomeH} width={barW} height={incomeH} rx="3" fill="#2563EB">
                <title>{`${d.label}: ${formatCurrency(d.income || 0, currency)} received`}</title>
              </rect>
            )}
            {incomeH === 0 && <rect x={x1} y={padT + innerH - 2} width={barW} height="2" rx="1" fill="#DBEAFE" />}
            {expenseH > 0 && (
              <rect x={x2} y={padT + innerH - expenseH} width={barW} height={expenseH} rx="3" fill="#2DD4BF">
                <title>{`${d.label}: ${formatCurrency(d.expense || 0, currency)} spent`}</title>
              </rect>
            )}
            {expenseH === 0 && <rect x={x2} y={padT + innerH - 2} width={barW} height="2" rx="1" fill="#CCFBF1" />}
            <text x={cx} y={H - 8} textAnchor="middle" fontSize="9" fill="#64748B" fontWeight="600">
              {d.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Donut chart with responsive sizing. Segments: [{ label, value, color }].
 */
export function DonutChart({ segments = [], size = 168, stroke = 16, centerValue, centerLabel }) {
  const total = segments.reduce((s, seg) => s + (Number(seg.value) || 0), 0);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="relative mx-auto shrink-0" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="h-full w-full -rotate-90" role="img" aria-label={centerLabel || 'Distribution chart'}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#EEF2F7" strokeWidth={stroke} />
        {total > 0 &&
          segments.map((seg) => {
            const value = Number(seg.value) || 0;
            if (value <= 0) return null;
            const len = (value / total) * c;
            const dash = `${Math.max(0, len - 2.5)} ${c - Math.max(0, len - 2.5)}`;
            const el = (
              <circle
                key={seg.label}
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                stroke={seg.color}
                strokeWidth={stroke}
                strokeDasharray={dash}
                strokeDashoffset={-offset}
                strokeLinecap="round"
              >
                <title>{`${seg.label}: ${value}`}</title>
              </circle>
            );
            offset += len;
            return el;
          })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-display text-2xl font-extrabold leading-none tracking-tight text-navy-900">{centerValue}</span>
        {centerLabel && <span className="mt-1 text-[11px] font-medium text-slate-500">{centerLabel}</span>}
      </div>
    </div>
  );
}

export function Sparkline({ data = [], color = '#2563EB', className = 'h-10 w-full' }) {
  if (!data.length) return null;
  const W = 120;
  const H = 36;
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const span = max - min || 1;
  const pts = data.map((v, i) => {
    const x = (i / Math.max(1, data.length - 1)) * W;
    const y = H - 4 - ((v - min) / span) * (H - 8);
    return [x, y];
  });
  const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const area = `${line} L${W},${H} L0,${H} Z`;
  const id = `spark-${color.replace('#', '')}`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={className} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.18" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
