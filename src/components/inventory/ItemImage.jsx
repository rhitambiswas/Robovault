import { useEffect, useState } from 'react';
import { Boxes, Tag } from 'lucide-react';
import { cn } from '../../lib/utils';

/**
 * Inventory item photo. Shows the Supabase image when the item has one,
 * otherwise falls back to the original tracking-type icon tile.
 */
export function ItemImage({
  item,
  sizeClass = 'h-10 w-10',
  roundedClass = 'rounded-xl',
  iconClass = 'h-[18px] w-[18px]',
  plain = false,
  className,
  alt,
}) {
  const url = item?.imageUrl || '';
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [url]);

  if (url && !broken) {
    return (
      <img
        src={url}
        alt={alt || `Photo of ${item?.name || 'inventory item'}`}
        loading="lazy"
        onError={() => setBroken(true)}
        className={cn('shrink-0 object-cover', sizeClass, roundedClass, className)}
      />
    );
  }

  const individual = item?.trackingType === 'individual';
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center',
        sizeClass,
        roundedClass,
        plain
          ? 'border border-dashed border-slate-300 bg-white text-slate-300'
          : individual
            ? 'bg-violet-50 text-violet-600'
            : 'bg-blue-50 text-blue-600',
        className,
      )}
      aria-hidden="true"
    >
      {individual ? <Tag className={iconClass} /> : <Boxes className={iconClass} />}
    </span>
  );
}
