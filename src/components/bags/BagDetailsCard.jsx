import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Archive,
  ArrowLeft,
  Calendar,
  History,
  QrCode,
  RefreshCcw,
  ScanLine,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { Badge, Button, Card, CardHeader, PageHeader, buttonClasses } from '../ui';
import { useStore } from '../../lib/store';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { archiveBag, getBagWeightSummary, reissueBagQr } from '../../lib/bags';
import { bagSealId } from '../../lib/bagQr';
import { BagDimensions } from './BagDimensions';
import { BagWeightSummary } from './BagWeightSummary';
import { BagContentsTable } from './BagContentsTable';
import { BagQrLabel } from './BagQrLabel';
import { BagPdfReport } from './BagPdfReport';
import { BagDeleteModal } from './BagDeleteModal';
import { conditionLabel, formatDate, formatDateTime } from '../../lib/utils';

/** Full Bag Details view: info, weight, QR label, contents and audit trail. */
export function BagDetailsCard({ bagId }) {
  const state = useStore();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [showDelete, setShowDelete] = useState(false);

  const bag = (state.bags || []).find((b) => b.id === bagId) || null;
  const contents = useMemo(
    () =>
      (state.bagContents || [])
        .filter((c) => c.bagId === bagId && !c.returnedAt)
        .sort((a, b) => String(a.allocatedAt || '').localeCompare(String(b.allocatedAt || ''))),
    [state.bagContents, bagId],
  );
  const summary = useMemo(
    () => (bag ? getBagWeightSummary(bagId, state) : null),
    [bag, bagId, state],
  );
  const logs = useMemo(
    () =>
      (state.bagAuditLogs || [])
        .filter((l) => l.targetId === bagId)
        .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
        .slice(0, 25),
    [state.bagAuditLogs, bagId],
  );

  if (!bag) {
    return (
      <div className="space-y-5">
        <PageHeader title="Bag Details" subtitle="This bag record was not found." />
        <Card className="p-8 text-center">
          <p className="text-[13.5px] text-slate-500">The bag does not exist or was removed from Firestore.</p>
          <Link to="/admin/bags" className={buttonClasses({ variant: 'secondary', size: 'md' }) + ' mt-4'}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to Bags
          </Link>
        </Card>
      </div>
    );
  }

  const handleReissue = () => {
    if (!window.confirm('Reissue this bag QR code? Every label printed before will stop verifying.')) return;
    setBusy(true);
    const res = reissueBagQr(bag.id, user);
    setBusy(false);
    if (res.ok) toast.success('New bag QR generated. Print and replace the old label.');
    else toast.error(res.error || 'Could not reissue the bag QR code.');
  };

  const handleArchive = () => {
    if (!window.confirm(`Archive ${bag.bagName}? Its QR label will be revoked.`)) return;
    setBusy(true);
    const res = archiveBag(bag.id, user);
    setBusy(false);
    if (res.ok) toast.success('Bag archived.');
    else toast.error(res.error || 'Could not archive the bag.');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title={bag.bagName}
        subtitle={`Bag ID: ${bag.id} · ${conditionLabel(bag.bagCondition)} · ${bag.status === 'active' ? 'Active' : 'Archived'}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/admin/bags" className={buttonClasses({ variant: 'secondary', size: 'md' })}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to Bags
            </Link>
            <Link
              to="/admin/bag-scanner"
              state={{ bagId: bag.id }}
              className={buttonClasses({ variant: 'teal', size: 'md' })}
            >
              <ScanLine className="h-4 w-4" aria-hidden="true" /> Scan Parts into Bag
            </Link>
          </div>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <Card className="p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-[15px] font-bold text-navy-900">Bag Information</h3>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={bag.status === 'active' ? 'teal' : 'slate'} dot>
                {bag.status === 'active' ? 'Active' : 'Archived'}
              </Badge>
              <Badge tone={bag.bagCondition === 'new' ? 'teal' : bag.bagCondition === 'needs_repair' ? 'red' : 'slate'}>
                Condition: {conditionLabel(bag.bagCondition)}
              </Badge>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-[12.5px] sm:grid-cols-3">
            {[
              ['Bag ID', bag.id],
              ['Bag Name', bag.bagName],
              ['Category / Type', bag.bagCategory || '—'],
              ['Dimensions', <BagDimensions bag={bag} />],
              ['Registration Date', formatDate(bag.registrationDate)],
              ['Registered By', bag.registeredBy || 'System'],
              ['Security ID', bagSealId(bag)],
              ['Empty Bag Weight', summary ? `${summary.emptyBagWeight} ${summary.displayUnit}` : '—'],
              ['Maximum Load Capacity', summary?.maxLoadCapacity !== null && summary ? `${summary.maxLoadCapacity} ${summary.displayUnit}` : 'No limit'],
            ].map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                  {label === 'Registration Date' && <Calendar className="h-3.5 w-3.5" aria-hidden="true" />}
                  {label === 'Security ID' && <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
                  {label}
                </dt>
                <dd className="mt-1 break-words font-medium text-navy-900">{value}</dd>
              </div>
            ))}
          </dl>
          {bag.bagDescription && (
            <div className="mt-4">
              <p className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">Description</p>
              <p className="mt-1 text-[13px] leading-relaxed text-slate-600">{bag.bagDescription}</p>
            </div>
          )}

          <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            <BagPdfReport bagId={bag.id} variant="primary" size="md" />
            {bag.status === 'active' && (
              <Button variant="secondary" size="md" onClick={handleReissue} loading={busy}>
                <RefreshCcw className="h-4 w-4" aria-hidden="true" /> Reissue QR
              </Button>
            )}
            {bag.status === 'active' && (
              <Button variant="dangerSoft" size="md" onClick={handleArchive} loading={busy}>
                <Archive className="h-4 w-4" aria-hidden="true" /> Archive Bag
              </Button>
            )}
            <Button variant="dangerSoft" size="md" onClick={() => setShowDelete(true)}>
              <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete Bag
            </Button>
          </div>
        </Card>

        <Card className="p-4 sm:p-5">
          <CardHeader
            title="Bag QR Label"
            subtitle="Large 8 cm QR label, print at actual size (100%)."
            icon={QrCode}
            className="!px-0 !pt-0"
          />
          <div className="mt-3">
            <BagQrLabel bag={bag} />
          </div>
        </Card>
      </div>

      {summary && <BagWeightSummary summary={summary} bagName={bag.bagName} />}

      <BagContentsTable bag={bag} contents={contents} />

      <Card className="p-4 sm:p-5">
        <h3 className="mb-3 flex items-center gap-2 font-display text-[15px] font-bold text-navy-900">
          <History className="h-4 w-4 text-blue-600" aria-hidden="true" /> Bag Audit History
        </h3>
        {logs.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 px-4 py-5 text-center text-[12.5px] text-slate-500">
            No audit entries yet.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200/80">
            {logs.map((log) => (
              <li key={log.id} className="flex items-start justify-between gap-3 px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="text-[12.5px] font-semibold text-navy-900">{log.action || 'Bag activity'}</p>
                  <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">{log.detail}</p>
                </div>
                <div className="shrink-0 text-right text-[10.5px] text-slate-400">
                  <p>{log.actorName || 'System'}</p>
                  <p>{formatDateTime(log.createdAt)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <BagDeleteModal
        open={showDelete}
        bag={bag}
        onClose={() => setShowDelete(false)}
        onDeleted={() => {
          setShowDelete(false);
          navigate('/admin/bags');
        }}
      />
    </div>
  );
}
