/** Display bag dimensions in a consistent format. */
export function BagDimensions({ bag, className = '' }) {
  if (!bag) return null;
  return (
    <span className={className}>
      {bag.bagHeight} × {bag.bagWidth} × {bag.bagLength} {bag.dimensionUnit || 'cm'}
    </span>
  );
}
