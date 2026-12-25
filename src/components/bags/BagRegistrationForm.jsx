import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge, Button, Card, CardHeader, Field, Input, Select, Textarea } from '../ui';
import { createBag } from '../../lib/bags';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

const CATEGORY_OPTIONS = [
  'Equipment',
  'Materials',
  'Prototypes',
  'Tools',
  'Power',
  'Electronics',
  'Sensors',
  'Computing',
  'Fabrication',
  'Other',
];

const CONDITION_OPTIONS = [
  { value: 'new', label: 'New' },
  { value: 'good', label: 'Good' },
  { value: 'fair', label: 'Fair' },
  { value: 'needs_repair', label: 'Needs repair' },
];

/** Admin form to register a bag and generate its secure QR identity. */
export function BagRegistrationForm({ onClose }) {
  const [form, setForm] = useState({
    bagName: '',
    bagCategory: '',
    bagHeight: '',
    bagWidth: '',
    bagLength: '',
    dimensionUnit: 'cm',
    emptyBagWeight: '',
    weightUnit: 'kg',
    maxLoadCapacity: '',
    bagDescription: '',
    bagCondition: 'new',
  });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const nameRef = useRef(null);
  const toast = useToast();
  const { user } = useAuth();
  const navigate = useNavigate();

  const setField = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };

  const validate = () => {
    const e = {};
    const name = String(form.bagName || '').trim();
    const height = Number(form.bagHeight);
    const width = Number(form.bagWidth);
    const length = Number(form.bagLength);
    const weight = Number(form.emptyBagWeight);
    const capacity = form.maxLoadCapacity === '' ? null : Number(form.maxLoadCapacity);

    if (name.length < 2) e.bagName = 'Bag name is required (at least 2 characters).';
    if (!String(form.bagCategory || '').trim()) e.bagCategory = 'Bag category is required.';
    if (form.bagHeight === '' || !Number.isFinite(height) || height <= 0) e.bagHeight = 'Enter a height greater than 0.';
    if (form.bagWidth === '' || !Number.isFinite(width) || width <= 0) e.bagWidth = 'Enter a width greater than 0.';
    if (form.bagLength === '' || !Number.isFinite(length) || length <= 0) e.bagLength = 'Enter a length greater than 0.';
    if (form.emptyBagWeight === '' || !Number.isFinite(weight) || weight < 0) e.emptyBagWeight = 'Empty bag weight must be 0 or more.';
    if (capacity !== null && (!Number.isFinite(capacity) || capacity < 0)) e.maxLoadCapacity = 'Capacity must be 0 or more.';

    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    setErrors({});
    if (!validate()) return;
    setSubmitting(true);
    const res = createBag(
      {
        bagName: form.bagName,
        bagCategory: form.bagCategory,
        bagHeight: form.bagHeight,
        bagWidth: form.bagWidth,
        bagLength: form.bagLength,
        dimensionUnit: form.dimensionUnit,
        emptyBagWeight: form.emptyBagWeight,
        weightUnit: form.weightUnit,
        maxLoadCapacity: form.maxLoadCapacity === '' ? null : form.maxLoadCapacity,
        bagDescription: form.bagDescription,
        bagCondition: form.bagCondition,
      },
      user,
    );
    setSubmitting(false);
    if (res.ok) {
      toast.success(`Bag "${res.bag.bagName}" registered. Its secure QR code is ready to print.`);
      if (onClose) onClose(res.bag);
      navigate(`/admin/bags/${res.bag.id}`);
    } else {
      toast.error(res.error || 'Could not register the bag.');
    }
  };

  return (
    <Card className="p-4 sm:p-6">
      <CardHeader
        title="Register New Bag"
        subtitle="All fields marked with * are required. A unique secure QR code is generated automatically."
        className="!px-0 !pt-0"
      />
      <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Bag Name" htmlFor="bag-name" required error={errors.bagName} className="sm:col-span-2">
            <Input
              id="bag-name"
              ref={nameRef}
              value={form.bagName}
              onChange={(e) => setField('bagName', e.target.value)}
              maxLength={100}
              autoComplete="off"
              placeholder="e.g. Blue Robot Parts Bag"
            />
          </Field>

          <Field label="Bag Category / Type" htmlFor="bag-category" required error={errors.bagCategory}>
            <Input
              id="bag-category"
              list="rv-bag-category-options"
              value={form.bagCategory}
              onChange={(e) => setField('bagCategory', e.target.value)}
              maxLength={50}
              autoComplete="off"
              placeholder="e.g. Tools"
            />
            <datalist id="rv-bag-category-options">
              {CATEGORY_OPTIONS.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>

          <Field label="Bag Condition" htmlFor="bag-condition" required>
            <Select id="bag-condition" value={form.bagCondition} onChange={(e) => setField('bagCondition', e.target.value)}>
              {CONDITION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div>
          <p className="mb-2 text-[12.5px] font-semibold text-navy-800">Bag Dimensions <span className="text-rose-500">*</span></p>
          <div className="grid gap-4 sm:grid-cols-4">
            <Field label="Height" htmlFor="bag-height" required error={errors.bagHeight}>
              <Input id="bag-height" type="number" inputMode="decimal" min="0" step="0.1" value={form.bagHeight} onChange={(e) => setField('bagHeight', e.target.value)} autoComplete="off" />
            </Field>
            <Field label="Width" htmlFor="bag-width" required error={errors.bagWidth}>
              <Input id="bag-width" type="number" inputMode="decimal" min="0" step="0.1" value={form.bagWidth} onChange={(e) => setField('bagWidth', e.target.value)} autoComplete="off" />
            </Field>
            <Field label="Length" htmlFor="bag-length" required error={errors.bagLength}>
              <Input id="bag-length" type="number" inputMode="decimal" min="0" step="0.1" value={form.bagLength} onChange={(e) => setField('bagLength', e.target.value)} autoComplete="off" />
            </Field>
            <Field label="Dimension Unit" htmlFor="dimension-unit" required>
              <Select id="dimension-unit" value={form.dimensionUnit} onChange={(e) => setField('dimensionUnit', e.target.value)}>
                <option value="cm">Centimeters (cm)</option>
                <option value="mm">Millimeters (mm)</option>
                <option value="m">Meters (m)</option>
                <option value="in">Inches (in)</option>
              </Select>
            </Field>
          </div>
        </div>

        <div>
          <p className="mb-2 text-[12.5px] font-semibold text-navy-800">Bag Weight <span className="text-rose-500">*</span></p>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Empty Bag Weight" htmlFor="empty-bag-weight" required error={errors.emptyBagWeight}>
              <Input id="empty-bag-weight" type="number" inputMode="decimal" min="0" step="0.01" value={form.emptyBagWeight} onChange={(e) => setField('emptyBagWeight', e.target.value)} autoComplete="off" placeholder="e.g. 0.4" />
            </Field>
            <Field label="Weight Unit" htmlFor="weight-unit" required>
              <Select id="weight-unit" value={form.weightUnit} onChange={(e) => setField('weightUnit', e.target.value)}>
                <option value="kg">Kilograms (kg)</option>
                <option value="g">Grams (g)</option>
              </Select>
            </Field>
            <Field
              label="Maximum Load Capacity"
              htmlFor="max-load-capacity"
              error={errors.maxLoadCapacity}
              hint={`Optional. Same unit as bag weight (${form.weightUnit}).`}
            >
              <Input
                id="max-load-capacity"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={form.maxLoadCapacity}
                onChange={(e) => setField('maxLoadCapacity', e.target.value)}
                autoComplete="off"
                placeholder="Leave blank for no limit"
              />
            </Field>
          </div>
        </div>

        <Field label="Bag Description" htmlFor="bag-description">
          <Textarea
            id="bag-description"
            rows={3}
            value={form.bagDescription}
            onChange={(e) => setField('bagDescription', e.target.value)}
            maxLength={200}
            placeholder="Optional: what this bag is used for"
          />
        </Field>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3 text-[12px] leading-relaxed text-slate-600">
          <Badge tone="blue" className="mr-2">Auto</Badge>
          Bag ID, registration date, registered by and the secure QR identity are generated when you save.
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-end">
          <Button variant="secondary" size="md" onClick={() => (onClose ? onClose() : navigate('/admin/bags'))}>
            Cancel
          </Button>
          <Button type="submit" size="md" loading={submitting}>
            Register Bag &amp; Generate QR
          </Button>
        </div>
      </form>
    </Card>
  );
}
