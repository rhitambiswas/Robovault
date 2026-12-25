/**
 * Weight helpers for the Bag Management system.
 *
 * All stored weights are converted to the bag's own weight unit for display
 * and comparison. Missing part weights are never treated as zero: they are
 * reported separately as "missing" so the UI can show an incomplete status.
 */

export const WEIGHT_UNITS = ['g', 'kg'];
const GRAMS_PER_UNIT = { g: 1, kg: 1000 };

/** Normalise an arbitrary unit string to the supported 'g' | 'kg' pair. */
export function normalizeWeightUnit(unit) {
  return String(unit || '').trim().toLowerCase() === 'kg' ? 'kg' : 'g';
}

/** Convert a weight value from one unit to another. Returns null when invalid. */
export function convertWeight(value, fromUnit, toUnit) {
  const v = Number(value);
  if (value === null || value === undefined || value === '' || !Number.isFinite(v)) return null;
  const from = GRAMS_PER_UNIT[normalizeWeightUnit(fromUnit)];
  const to = GRAMS_PER_UNIT[normalizeWeightUnit(toUnit)];
  return (v * from) / to;
}

/** True when a value is a usable, recorded weight (null/blank/NaN are missing). */
export function isRecordedWeight(value) {
  if (value === null || value === undefined || value === '') return false;
  const v = Number(value);
  return Number.isFinite(v) && v >= 0;
}

/** True when a part has a positive unit weight (0 or blank means missing). */
export function hasPartWeight(value) {
  if (value === null || value === undefined || value === '') return false;
  const v = Number(value);
  return Number.isFinite(v) && v > 0;
}

/** Format a weight for display. Missing weights show a clear message. */
export function formatWeight(value, unit = 'g') {
  if (!isRecordedWeight(value)) return 'Weight not recorded';
  const v = Number(value);
  const u = normalizeWeightUnit(unit);
  if (u === 'kg') return `${(Math.round(v * 100) / 100).toLocaleString('en-IN')} kg`;
  return `${(Math.round(v * 10) / 10).toLocaleString('en-IN')} g`;
}

/** Resolve the unit weight of a bag content row (snapshot first, then inventory). */
export function resolvePartUnitWeight(content, item) {
  const snapshot = content?.unitWeight;
  if (hasPartWeight(snapshot)) {
    return { weight: Number(snapshot), unit: normalizeWeightUnit(content.unitWeightUnit || item?.weightUnit), missing: false };
  }
  const fromItem = item?.weight;
  if (hasPartWeight(fromItem)) {
    return { weight: Number(fromItem), unit: normalizeWeightUnit(item?.weightUnit), missing: false };
  }
  return { weight: null, unit: normalizeWeightUnit(item?.weightUnit || content?.unitWeightUnit), missing: true };
}

/**
 * Calculate the full weight summary for a bag.
 *
 *   Contents Weight = Sum of (Part Unit Weight x Quantity)
 *   Gross Bag Weight = Empty Bag Weight + Contents Weight
 *
 * @param {object} params
 * @param {object} params.bag Registered bag record.
 * @param {object[]} params.contents Active bagContents rows for this bag.
 * @param {object[]} params.inventory Inventory items (for legacy rows).
 */
export function calculateBagWeight({ bag, contents = [], inventory = [] } = {}) {
  const displayUnit = normalizeWeightUnit(bag?.weightUnit);
  const emptyBagWeight = isRecordedWeight(bag?.emptyBagWeight) ? Number(bag.emptyBagWeight) : 0;
  const inventoryById = new Map((inventory || []).map((i) => [i.id, i]));

  let contentsWeight = 0;
  const missingWeightParts = [];
  let totalQuantity = 0;

  contents.forEach((content) => {
    const qty = Math.max(0, Number(content.quantity) || 0);
    totalQuantity += qty;
    const item = inventoryById.get(content.itemId);
    const resolved = resolvePartUnitWeight(content, item);
    if (resolved.missing) {
      missingWeightParts.push({
        id: content.id,
        partName: content.partName || item?.name || 'Unknown part',
        partNumber: content.partNumber || item?.itemCode || '',
        quantity: qty,
      });
      return;
    }
    const converted = convertWeight(resolved.weight, resolved.unit, displayUnit);
    if (converted === null) return;
    contentsWeight += converted * qty;
  });

  const grossWeight = emptyBagWeight + contentsWeight;
  const rawCapacity = bag?.maxLoadCapacity;
  const hasCapacity = rawCapacity !== null && rawCapacity !== undefined && rawCapacity !== '' && Number(rawCapacity) > 0;
  const maxLoadCapacity = hasCapacity ? Number(rawCapacity) : null;
  const remainingCapacity = hasCapacity ? maxLoadCapacity - grossWeight : null;
  const overweight = hasCapacity && grossWeight > maxLoadCapacity;
  const withinCapacity = !overweight;

  return {
    displayUnit,
    emptyBagWeight,
    contentsWeight,
    grossWeight,
    maxLoadCapacity,
    remainingCapacity,
    withinCapacity,
    overweight,
    hasMissingWeights: missingWeightParts.length > 0,
    missingWeightParts,
    partCount: contents.length,
    totalQuantity,
  };
}

/** Format a number in the bag display unit, e.g. "1.25 kg" or "320 g". */
export function formatBagWeight(value, unit) {
  return formatWeight(value, unit);
}
