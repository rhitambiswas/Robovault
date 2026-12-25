import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  IdCard,
  ImagePlus,
  KeyRound,
  Loader2,
  Palette,
  Printer,
  QrCode,
  RefreshCcw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  EmptyState,
  Modal,
  PageHeader,
  SearchInput,
  Select,
  Tabs,
  Textarea,
  buttonClasses,
} from '../../components/ui';
import {
  IdCardSheetPreview,
  IdCardStyles,
  useIdCardEntries,
} from '../../components/inventory/IdCardSheet';
import { useStore } from '../../lib/store';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  cancelParticipantIdCard,
  reissueParticipantIdCard,
  updateIdCardDesign,
  updateParticipantPhoto,
} from '../../lib/services';
import { compressImageFile } from '../../lib/images';
import {
  DEFAULT_ID_CARD_TERMS,
  DEFAULT_TEAM_NAME,
  ID_CARDS_PER_SHEET,
  MAX_ID_CARD_TERMS,
  MAX_ID_CARD_TERM_LENGTH,
  cardHtml,
  defaultTeamLogoDataUrl,
  draftIdCardTerms,
  printIdCards,
} from '../../lib/idCards';
import { memberBackupKey, memberSealId } from '../../lib/qr';
import { cn, formatDate, initials } from '../../lib/utils';

const CARD_POINTS = [
  {
    icon: ImagePlus,
    title: 'Photo, logo & lettering',
    body: 'Upload a team logo and a photo for each member. If a photo is missing, the card prints a clean initials monogram instead.',
  },
  {
    icon: QrCode,
    title: 'Signed secure QR',
    body: 'Each card carries a QR signed to that member and card secret. Edited, forged or revoked cards are rejected by the scanner.',
  },
  {
    icon: KeyRound,
    title: 'Backup key & member ID',
    body: 'If the QR is scratched or the camera is blocked, the MB-XXXX-XXXX backup key or member ID still finds the same person.',
  },
  {
    icon: RefreshCcw,
    title: 'Revoke with one reissue',
    body: 'Reissuing a member’s card rotates their secret, so every card printed earlier stops verifying immediately.',
  },
];

function termLinesOf(raw) {
  return String(raw || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function MemberThumb({ member }) {
  const src = member.photo || member.photoUrl;
  if (src) {
    return (
      <img
        src={src}
        alt=""
        className="h-10 w-10 shrink-0 rounded-full object-cover ring-1 ring-slate-200"
      />
    );
  }
  return <Avatar name={member.name} size="md" />;
}

/* --------------------------------------------------------- member card modal */

function MemberCardModal({ member, user, toast, onClose }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [confirmReissue, setConfirmReissue] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const fileRef = useRef(null);

  const photo = /^data:image\/(?:jpeg|png|webp);base64,/i.test(String(member.photo || ''))
    ? member.photo
    : '';
  const avatar = /^https:\/\//i.test(String(member.photoUrl || '')) ? member.photoUrl : '';
  const shownPhoto = photo || avatar;
  const backupKey = memberBackupKey(member);
  const seal = memberSealId(member);
  const monogram = initials(member.name) || 'RV';

  const handlePhoto = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    setBusy('photo');
    try {
      const dataUrl = await compressImageFile(file, { maxSize: 420, quality: 0.84 });
      const res = updateParticipantPhoto(member.id, dataUrl, user);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.success(`${member.name}'s photo updated`);
    } catch (err) {
      setError(err?.message || 'Could not process that image. Try another photo.');
    } finally {
      setBusy('');
    }
  };

  const removePhoto = () => {
    setError('');
    setBusy('photo');
    const res = updateParticipantPhoto(member.id, '', user);
    setBusy('');
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success(`${member.name}'s photo removed — the card will print their initials`);
  };

  const reissue = () => {
    setError('');
    setBusy('reissue');
    const res = reissueParticipantIdCard(member.id, user);
    setBusy('');
    setConfirmReissue(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success(`${member.name}'s card QR reissued — older printed cards are canceled`);
  };

  const cancelCard = () => {
    setError('');
    setBusy('cancel');
    const res = cancelParticipantIdCard(member.id, user, cancelReason || 'Canceled by administrator');
    setBusy('');
    setConfirmCancel(false);
    setCancelReason('');
    if (!res.ok) {
      setError(res.error);
      return;
    }
    toast.success(`${member.name}'s ID card canceled`);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Card for ${member.name}`}
      description="Photo, secure QR and backup key printed on this member’s ID card."
      size="md"
      footer={
        <div className="flex justify-end">
          <Button variant="secondary" size="md" onClick={onClose} className="w-full sm:w-auto">
            Done
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 min-[430px]:flex-row">
          <div className="mx-auto flex h-36 w-28 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-soft min-[430px]:mx-0">
            {shownPhoto ? (
              <img src={shownPhoto} alt={`${member.name} ID photo`} className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-blue-50 via-blue-100 to-teal-50 px-2 text-center">
                <span className="font-display text-3xl font-extrabold leading-none text-blue-700">{monogram}</span>
                <span className="mt-1.5 text-[9.5px] font-bold uppercase tracking-[0.13em] text-teal-700">
                  No photo yet
                </span>
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-navy-900">Member photo</p>
            <p className="mt-1 text-[12px] leading-relaxed text-slate-500">
              The card uses the member’s profile picture in the square photo box. Upload a photo here only if you want
              a different picture on the card. Without any photo, the card prints the member’s initials ({monogram}).
            </p>
            {!photo && avatar && (
              <p className="mt-1.5 text-[11.5px] font-medium text-teal-700">Using the profile picture from this member’s account.</p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="md"
                loading={busy === 'photo'}
                onClick={() => fileRef.current?.click()}
              >
                <ImagePlus className="h-4 w-4" aria-hidden="true" />
                {photo ? 'Replace photo' : 'Upload photo'}
              </Button>
              {photo && (
                <Button
                  variant="ghost"
                  size="md"
                  onClick={removePhoto}
                  disabled={busy === 'photo'}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Remove
                </Button>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              tabIndex={-1}
              aria-label={`Choose a photo for ${member.name}`}
              onChange={handlePhoto}
            />
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12px] font-medium leading-relaxed text-rose-700"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 p-4">
          <h3 className="flex items-center gap-2 text-[13px] font-semibold text-navy-900">
            <QrCode className="h-4 w-4 text-blue-600" aria-hidden="true" />
            Secure QR &amp; backup key
          </h3>
          <dl className="mt-3 grid grid-cols-1 gap-2.5 min-[400px]:grid-cols-2">
            <div className="min-w-0 rounded-xl bg-slate-50 px-3 py-2">
              <dt className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">Member ID</dt>
              <dd className="mt-0.5 truncate font-mono text-[12.5px] font-bold text-navy-900">
                {member.rollNo || '—'}
              </dd>
            </div>
            <div className="min-w-0 rounded-xl bg-teal-50/80 px-3 py-2">
              <dt className="text-[10px] font-bold uppercase tracking-[0.12em] text-teal-700/80">Backup key</dt>
              <dd className="mt-0.5 truncate font-mono text-[12.5px] font-bold text-navy-900">{backupKey}</dd>
            </div>
            <div className="min-w-0 rounded-xl bg-slate-50 px-3 py-2 min-[400px]:col-span-2">
              <dt className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">Card seal</dt>
              <dd className="mt-0.5 truncate font-mono text-[12px] font-bold text-slate-700">{seal}</dd>
            </div>
          </dl>
          <p className="mt-3 text-[12px] leading-relaxed text-slate-500">
            Scan the card QR in <span className="font-semibold text-slate-700">Who has what</span> to open every item
            held by {member.name}. If the QR is damaged, the backup key or member ID finds the same person.
            {member.idCardIssuedAt ? ` Last reissued ${formatDate(member.idCardIssuedAt)}.` : ''}
          </p>

          {member.idCardCanceledAt && (
            <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-[12px] text-rose-800">
              <p className="font-semibold">This ID card is currently canceled</p>
              <p className="mt-0.5 text-[11.5px]">
                Canceled on {formatDate(member.idCardCanceledAt)}
                {member.idCardCanceledBy ? ` by ${member.idCardCanceledBy}` : ''}.
                {member.idCardCancelReason ? ` Reason: ${member.idCardCancelReason}.` : ''} Reissue a new QR to reactivate.
              </p>
            </div>
          )}

          {!confirmReissue && !confirmCancel ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="md" onClick={() => setConfirmReissue(true)}>
                <RefreshCcw className="h-4 w-4" aria-hidden="true" />
                {member.idCardCanceledAt ? 'Issue new QR' : 'Reissue QR'}
              </Button>
              {!member.idCardCanceledAt && (
                <Button variant="dangerSoft" size="md" onClick={() => setConfirmCancel(true)}>
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  Cancel card
                </Button>
              )}
              <span className="w-full text-[11.5px] leading-relaxed text-slate-500">
                Canceled or replaced cards show the exact cancel date when scanned.
              </span>
            </div>
          ) : confirmCancel ? (
            <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50/80 p-3">
              <p className="text-[12px] font-semibold text-rose-900">
                Cancel {member.name}’s ID card?
              </p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-rose-900/80">
                Scanning this card will show “ID card canceled” with today’s date until you issue a new QR.
              </p>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Reason (e.g. Lost card, left team…)"
                maxLength={120}
                className="mt-2.5 block min-h-[38px] w-full rounded-lg border border-rose-200 bg-white px-3 text-xs text-navy-900 placeholder:text-slate-400 focus:border-rose-400 focus:outline-none"
              />
              <div className="mt-2.5 flex flex-wrap gap-2">
                <Button size="sm" variant="danger" loading={busy === 'cancel'} onClick={cancelCard}>
                  Yes, cancel card
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setConfirmCancel(false)} disabled={busy === 'cancel'}>
                  Keep active
                </Button>
              </div>
            </div>
          ) : (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/80 p-3">
              <p className="text-[12px] font-semibold text-amber-900">
                Reissue {member.name}’s card QR?
              </p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-amber-900/80">
                Every ID card printed before now stops verifying. Print a new card after reissuing. The backup key
                and seal change too.
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="danger"
                  loading={busy === 'reissue'}
                  onClick={reissue}
                >
                  <RefreshCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Yes, reissue QR
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setConfirmReissue(false)}
                  disabled={busy === 'reissue'}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------- page */

export default function IdCards() {
  const state = useStore();
  const { user } = useAuth();
  const toast = useToast();

  const participants = useMemo(
    () =>
      state.users
        .filter((u) => u.role === 'participant')
        .sort(
          (a, b) =>
            Number(Boolean(b.active)) - Number(Boolean(a.active)) || a.name.localeCompare(b.name),
        ),
    [state.users],
  );

  const [selected, setSelected] = useState(
    () => new Set(participants.filter((p) => p.active).map((p) => p.id)),
  );
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState(null);

  const [side, setSide] = useState('front');
  const [previewMode, setPreviewMode] = useState('sheet');
  const [focusId, setFocusId] = useState('');
  const [printSide, setPrintSide] = useState('both');
  const [printing, setPrinting] = useState(false);

  // ---- card design drafts ------------------------------------------------
  const savedLogo = useMemo(() => {
    const raw = String(state.settings.teamLogo || '').trim();
    return /^data:image\/(?:jpeg|png|webp);base64,/i.test(raw) ? raw : '';
  }, [state.settings.teamLogo]);
  const savedTerms = useMemo(
    () => draftIdCardTerms({ idCardTerms: state.settings.idCardTerms }),
    [state.settings.idCardTerms],
  );

  const [logoDraft, setLogoDraft] = useState(savedLogo);
  const [termsDraft, setTermsDraft] = useState(savedTerms);
  const [savingDesign, setSavingDesign] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [designError, setDesignError] = useState('');
  const logoInputRef = useRef(null);

  useEffect(() => {
    setLogoDraft(savedLogo);
  }, [savedLogo]);
  useEffect(() => {
    setTermsDraft(savedTerms);
  }, [savedTerms]);

  const termLines = useMemo(() => termLinesOf(termsDraft), [termsDraft]);
  const termsMissing = termLines.length === 0;
  const termsTooMany = termLines.length > MAX_ID_CARD_TERMS;
  const termsTooLong = termLines.some((line) => line.length > MAX_ID_CARD_TERM_LENGTH);
  const termsError = termsMissing
    ? 'Add at least one condition, or reset the default terms.'
    : termsTooMany
      ? `Use ${MAX_ID_CARD_TERMS} conditions or fewer — remove ${termLines.length - MAX_ID_CARD_TERMS}.`
      : termsTooLong
        ? `Each condition must be ${MAX_ID_CARD_TERM_LENGTH} characters or fewer.`
        : '';
  const logoDirty = logoDraft !== savedLogo;
  const termsDirty = termLines.join('\n') !== savedTerms;
  const designDirty = logoDirty || termsDirty;

  const teamName = String(state.settings.teamName || '').trim() || DEFAULT_TEAM_NAME;

  // ---- members + cards ---------------------------------------------------
  const filteredParticipants = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return participants;
    return participants.filter((p) =>
      `${p.name} ${p.rollNo || ''} ${p.team || ''} ${p.title || ''} ${p.event || ''} ${p.email || ''}`
        .toLowerCase()
        .includes(term),
    );
  }, [participants, query]);

  const selectedMembers = useMemo(
    () => participants.filter((p) => selected.has(p.id)),
    [participants, selected],
  );
  const { entries, loading: entriesLoading } = useIdCardEntries(selectedMembers);

  const focusedMember =
    selectedMembers.find((p) => p.id === focusId) || selectedMembers[0] || null;
  const focusedEntry = useMemo(
    () => entries.find((e) => e.member.id === focusedMember?.id) || null,
    [entries, focusedMember],
  );

  const sheetCount = Math.max(1, Math.ceil(selectedMembers.length / ID_CARDS_PER_SHEET));
  const previewSubtitle =
    selectedMembers.length === 0
      ? 'Select members to generate cards'
      : `${selectedMembers.length} card${selectedMembers.length === 1 ? '' : 's'} · ${sheetCount} A4 sheet${sheetCount === 1 ? '' : 's'} · ${ID_CARDS_PER_SHEET} cards per page`;

  // ---- responsive preview scale -----------------------------------------
  const previewRef = useRef(null);
  const [previewWidth, setPreviewWidth] = useState(0);

  useEffect(() => {
    const el = previewRef.current;
    if (!el) return undefined;
    const update = () => {
      const width = el.clientWidth;
      if (width > 0) setPreviewWidth(width);
    };
    update();
    let observer;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(update);
      observer.observe(el);
    }
    window.addEventListener('resize', update);
    return () => {
      if (observer) observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  const sheetScale =
    previewWidth > 0 ? Math.min(1, Math.max(0.28, (previewWidth - 8) / 794)) : 1;
  const singleScale =
    previewWidth > 0 ? Math.min(1.45, Math.max(0.4, (previewWidth - 8) / 324)) : 1;

  const editingMember = editingId
    ? participants.find((p) => p.id === editingId) || null
    : null;

  const toggle = (id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => setSelected(new Set(participants.map((p) => p.id)));
  const clearAll = () => setSelected(new Set());

  // ---- card design actions ----------------------------------------------
  const handleLogoUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setDesignError('');
    setLogoBusy(true);
    try {
      const dataUrl = await compressImageFile(file, { maxSize: 320, quality: 0.86 });
      setLogoDraft(dataUrl);
    } catch (err) {
      setDesignError(err?.message || 'Could not process that logo image. Try another file.');
    } finally {
      setLogoBusy(false);
    }
  };

  const resetTerms = () => {
    setTermsDraft(DEFAULT_ID_CARD_TERMS.join('\n'));
    setDesignError('');
  };

  const saveDesign = () => {
    if (termsError) {
      toast.error(termsError);
      return;
    }
    if (!designDirty) return;
    setDesignError('');
    setSavingDesign(true);
    const res = updateIdCardDesign(
      { teamLogo: logoDraft, idCardTerms: termLines.join('\n') },
      user,
    );
    setSavingDesign(false);
    if (!res.ok) {
      setDesignError(res.error);
      toast.error(res.error);
      return;
    }
    toast.success('ID card design saved');
  };

  // ---- print -------------------------------------------------------------
  const print = async () => {
    if (selectedMembers.length === 0) {
      toast.error('Select at least one member to print.');
      return;
    }
    if (entriesLoading || entries.length !== selectedMembers.length) {
      toast.error('Member QR codes are still being generated. Try again in a moment.');
      return;
    }
    setPrinting(true);
    try {
      const res = await printIdCards(entries, state.settings, printSide);
      if (printSide === 'both') {
        toast.success(
          `${res.cards} ID card${res.cards === 1 ? '' : 's'} ready — ${res.sheets} A4 sheet${res.sheets === 1 ? '' : 's'} each side. Print duplex with “flip on long edge”.`,
        );
      } else {
        toast.success(
          `${res.cards} ID card${res.cards === 1 ? '' : 's'} (${printSide === 'front' ? 'fronts' : 'backs'}) ready on ${res.sheets} A4 sheet${res.sheets === 1 ? '' : 's'} — print dialog opened`,
        );
      }
    } catch {
      toast.error('Could not prepare the ID cards for printing.');
    } finally {
      setPrinting(false);
    }
  };

  const printDisabled =
    printing ||
    selectedMembers.length === 0 ||
    entriesLoading ||
    entries.length !== selectedMembers.length;

  return (
    <div className="space-y-5">
      <IdCardStyles />

      <PageHeader
        title="ID cards"
        subtitle="Generate and print secure CR80 member ID cards — team logo, photo, signed QR and backup key on the front, terms & conditions on the back. Up to ten cards print together on one A4 sheet."
        actions={
          <Link
            to="/admin/participants"
            className={buttonClasses({ variant: 'secondary', size: 'md' })}
          >
            <Users className="h-4 w-4" aria-hidden="true" />
            Participants
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,352px)_minmax(0,1fr)]">
        {/* ----------------------------------------------------- member picker */}
        <div className="min-w-0">
          <Card>
            <CardHeader
              title="Team members"
              subtitle={`${selectedMembers.length} of ${participants.length} selected for printing`}
              icon={Users}
            />
            <div className="space-y-3 p-4 pt-3 sm:p-5 sm:pt-3">
              <SearchInput
                value={query}
                onChange={setQuery}
                placeholder="Search name, member ID, team…"
              />
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={selectAll}
                  disabled={
                    participants.length === 0 || selected.size === participants.length
                  }
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                >
                  Select all ({participants.length})
                </button>
                <button
                  type="button"
                  onClick={clearAll}
                  disabled={selected.size === 0}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-navy-900 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                >
                  Clear
                </button>
              </div>

              {participants.length === 0 ? (
                <EmptyState
                  icon={Users}
                  title="No team members yet"
                  description="Add participants first, then come back to create their ID cards."
                  action={
                    <Link
                      to="/admin/participants"
                      className={buttonClasses({ variant: 'primary', size: 'md' })}
                    >
                      Add participants
                    </Link>
                  }
                  className="py-8"
                />
              ) : filteredParticipants.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 px-4 py-6 text-center text-[13px] text-slate-500">
                  No members match “{query.trim()}”.
                </p>
              ) : (
                <ul className="max-h-[520px] space-y-1.5 overflow-y-auto pr-0.5">
                  {filteredParticipants.map((member) => {
                    const checked = selected.has(member.id);
                    const hasPhoto = Boolean(member.photo);
                    return (
                      <li key={member.id}>
                        <div
                          className={cn(
                            'flex items-center gap-2 rounded-xl border px-3 py-2 transition',
                            checked
                              ? 'border-blue-200 bg-blue-50/60'
                              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60',
                          )}
                        >
                          <label className="flex min-h-[48px] min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                            <Checkbox
                              checked={checked}
                              onChange={() => toggle(member.id)}
                              aria-label={`Select ${member.name} for ID cards`}
                            />
                            <MemberThumb member={member} />
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5">
                                <span className="truncate text-[13px] font-semibold leading-snug text-navy-900">
                                  {member.name}
                                </span>
                                {!member.active && <Badge tone="slate">Inactive</Badge>}
                              </span>
                              <span className="mt-0.5 block truncate text-[11.5px] text-slate-500">
                                {member.rollNo || 'No member ID'} · {member.team || 'General'}
                              </span>
                              <span className="mt-0.5 block truncate text-[11px] text-slate-400">
                                {member.title || 'Team Member'}
                                {member.event ? ` · ${member.event}` : ''}
                              </span>
                            </span>
                          </label>
                          <button
                            type="button"
                            onClick={() => setEditingId(member.id)}
                            aria-label={`Edit photo and QR for ${member.name}`}
                            title={hasPhoto ? 'Photo & QR added' : 'Add photo & manage QR'}
                            className={cn(
                              'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-500/15',
                              hasPhoto
                                ? 'bg-teal-50 text-teal-700 hover:bg-teal-100'
                                : 'text-slate-400 hover:bg-white hover:text-blue-600',
                            )}
                          >
                            <Camera className="h-[18px] w-[18px]" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              <p className="text-[11.5px] leading-relaxed text-slate-500">
                Tap the camera button on a member to upload their photo or reissue their secure QR. Cards print in
                this order, {ID_CARDS_PER_SHEET} to a sheet.
              </p>
            </div>
          </Card>
        </div>

        {/* ------------------------------------------------- preview + design */}
        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader
              title="ID card preview"
              subtitle={previewSubtitle}
              icon={IdCard}
              action={
                entriesLoading && selectedMembers.length > 0 ? (
                  <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-slate-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    Generating QRs
                  </span>
                ) : selectedMembers.length > 0 ? (
                  <Badge tone="teal" dot>
                    {ID_CARDS_PER_SHEET} cards per A4
                  </Badge>
                ) : null
              }
            />
            <div className="space-y-4 p-4 pt-3 sm:p-5 sm:pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Tabs
                  tabs={[
                    { value: 'front', label: 'Front side' },
                    { value: 'back', label: 'Back · Terms' },
                  ]}
                  value={side}
                  onChange={setSide}
                />
                <Tabs
                  tabs={[
                    { value: 'sheet', label: 'A4 sheets' },
                    { value: 'single', label: 'Single card' },
                  ]}
                  value={previewMode}
                  onChange={setPreviewMode}
                />
              </div>

              {previewMode === 'single' && selectedMembers.length > 1 && (
                <div className="flex flex-col gap-1.5 min-[420px]:flex-row min-[420px]:items-center">
                  <label
                    htmlFor="idcard-preview-member"
                    className="text-[12px] font-semibold text-slate-600"
                  >
                    Preview member
                  </label>
                  <Select
                    id="idcard-preview-member"
                    value={focusedMember?.id || ''}
                    onChange={(e) => setFocusId(e.target.value)}
                    className="min-w-0 sm:w-64"
                  >
                    {selectedMembers.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.name} · {member.rollNo || 'No ID'}
                      </option>
                    ))}
                  </Select>
                </div>
              )}

              {/* print layout controls */}
              <div className="flex flex-col gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 min-[520px]:flex-row min-[520px]:items-center min-[520px]:justify-between">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-navy-900">
                    <Printer className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                    Print layout
                  </p>
                  <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">
                    A4 portrait · CR80 85.6 × 54 mm · {ID_CARDS_PER_SHEET} cards per sheet
                  </p>
                </div>
                <div className="flex flex-col gap-2 min-[420px]:flex-row min-[420px]:items-center">
                  <Select
                    aria-label="Which card sides to print"
                    value={printSide}
                    onChange={(e) => setPrintSide(e.target.value)}
                    className="min-w-0 min-[420px]:w-48"
                  >
                    <option value="both">Front + back (duplex)</option>
                    <option value="front">Front sides only</option>
                    <option value="back">Back sides only</option>
                  </Select>
                  <Button
                    size="md"
                    onClick={print}
                    loading={printing}
                    disabled={printDisabled}
                    className="shrink-0"
                  >
                    <Printer className="h-4 w-4" aria-hidden="true" />
                    {printing
                      ? 'Preparing…'
                      : selectedMembers.length > 0
                        ? `Print ${selectedMembers.length} card${selectedMembers.length === 1 ? '' : 's'}`
                        : 'Print cards'}
                  </Button>
                </div>
              </div>

              <div className="min-w-0 rounded-2xl border border-slate-200 bg-slate-100/80 p-3 sm:p-4">
                <div ref={previewRef} className="w-full min-w-0">
                  {selectedMembers.length === 0 ? (
                    <EmptyState
                      icon={IdCard}
                      title="No members selected"
                      description="Choose team members on the left to place their ID cards on the sheet."
                      className="py-12"
                    />
                  ) : entriesLoading ? (
                    <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
                      <span
                        className="h-8 w-8 animate-spin rounded-full border-[3px] border-blue-200 border-t-blue-600"
                        aria-hidden="true"
                      />
                      <p className="text-[12.5px] text-slate-500">
                        Generating {selectedMembers.length} signed member QR
                        {selectedMembers.length === 1 ? '' : 's'}…
                      </p>
                    </div>
                  ) : previewMode === 'sheet' ? (
                    <div className="rv-id-sheet-wrap overflow-x-auto">
                      <IdCardSheetPreview
                        entries={entries}
                        side={side}
                        settings={state.settings}
                        scale={sheetScale}
                      />
                    </div>
                  ) : focusedEntry ? (
                    <div className="flex flex-col items-center gap-3 py-1">
                      <div className="rv-id-single" style={{ zoom: singleScale }}>
                        <div
                          dangerouslySetInnerHTML={{
                            __html: cardHtml(focusedEntry, side, state.settings),
                          }}
                        />
                      </div>
                      <p className="text-center text-[11.5px] text-slate-500">
                        {focusedMember?.name} · {focusedMember?.rollNo || 'No member ID'} ·{' '}
                        {side === 'front' ? 'front side' : 'back side'}
                      </p>
                    </div>
                  ) : (
                    <p className="py-16 text-center text-[12.5px] text-slate-500">
                      Generating the card preview…
                    </p>
                  )}
                </div>
              </div>

              <p className="text-[11.5px] leading-relaxed text-slate-500">
                Print at <span className="font-semibold text-slate-700">100% scale</span> on A4 card stock and cut
                along the card edges. Each card is 85.6 × 54 mm — the same shape as a bank or access card.{' '}
                {printSide === 'both' || previewMode === 'back'
                  ? 'Back sheets mirror each column pair so “flip on long edge” duplex lines every back up with its front.'
                  : 'Up to ten cards share one A4 page; extra cards continue on the next page automatically.'}
              </p>
            </div>
          </Card>

          {/* ------------------------------------------------ design & terms */}
          <Card>
            <CardHeader
              title="Card design & terms"
              subtitle="Team logo and the conditions printed on the back of every card"
              icon={Palette}
              action={designDirty ? <Badge tone="amber">Unsaved changes</Badge> : undefined}
            />
            <div className="p-4 pt-3 sm:p-5 sm:pt-3">
              <div className="grid gap-5 lg:grid-cols-[minmax(0,230px)_minmax(0,1fr)]">
                <div className="min-w-0">
                  <p className="text-[12.5px] font-semibold text-navy-900">Team logo</p>
                  <p className="mt-0.5 text-[11.5px] leading-relaxed text-slate-500">
                    Shown in the header of every card front and back. JPG, PNG or WebP up to 8 MB — resized
                    automatically.
                  </p>
                  <div className="mt-3 flex items-center gap-3">
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-2">
                      <img
                        src={logoDraft || defaultTeamLogoDataUrl()}
                        alt="Team logo preview"
                        className="h-full w-full object-contain"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="secondary"
                          size="md"
                          loading={logoBusy}
                          onClick={() => logoInputRef.current?.click()}
                        >
                          <Upload className="h-4 w-4" aria-hidden="true" />
                          {logoDraft ? 'Replace' : 'Upload logo'}
                        </Button>
                        {logoDraft && (
                          <Button
                            variant="ghost"
                            size="md"
                            onClick={() => setLogoDraft('')}
                            disabled={logoBusy}
                          >
                            <RotateCcw className="h-4 w-4" aria-hidden="true" />
                            Default
                          </Button>
                        )}
                      </div>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
                        {logoDraft ? 'Custom logo ready to save.' : 'Using the RoboVault mark.'}
                      </p>
                    </div>
                    <input
                      ref={logoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      tabIndex={-1}
                      aria-label="Choose a team logo image"
                      onChange={handleLogoUpload}
                    />
                  </div>
                  <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-[11.5px] leading-relaxed text-slate-500">
                    Team name on cards:{' '}
                    <span className="font-semibold text-slate-700">{teamName}</span>.{' '}
                    <Link
                      to="/admin/settings"
                      className="font-semibold text-blue-700 hover:underline"
                    >
                      Edit in Settings
                    </Link>
                  </p>
                </div>

                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="idcard-terms"
                      className="text-[12.5px] font-semibold text-navy-900"
                    >
                      Terms &amp; conditions (back of card)
                    </label>
                    <span
                      className={cn(
                        'shrink-0 text-[11px] font-semibold',
                        termsError ? 'text-rose-600' : 'text-slate-400',
                      )}
                    >
                      {termLines.length}/{MAX_ID_CARD_TERMS} conditions
                    </span>
                  </div>
                  <Textarea
                    id="idcard-terms"
                    value={termsDraft}
                    onChange={(e) => {
                      setTermsDraft(e.target.value);
                      if (designError) setDesignError('');
                    }}
                    rows={8}
                    maxLength={MAX_ID_CARD_TERMS * (MAX_ID_CARD_TERM_LENGTH + 1)}
                    placeholder="One condition per line…"
                    aria-invalid={Boolean(termsError)}
                    aria-describedby="idcard-terms-hint"
                    className="mt-2 text-[12.5px] leading-relaxed"
                  />
                  <p id="idcard-terms-hint" className="mt-1.5 text-[11.5px] leading-relaxed text-slate-500">
                    One condition per line, up to {MAX_ID_CARD_TERMS} conditions and{' '}
                    {MAX_ID_CARD_TERM_LENGTH} characters each. Use{' '}
                    <code className="rounded bg-slate-100 px-1 py-0.5 text-[11px] font-semibold text-slate-700">
                      {'{team}'}
                    </code>{' '}
                    to insert the team name. Numbers are added automatically on the card.
                  </p>
                  {termsError && (
                    <p role="alert" className="mt-1.5 text-[11.5px] font-medium leading-relaxed text-rose-600">
                      {termsError}
                    </p>
                  )}
                </div>
              </div>

              {designError && (
                <div
                  role="alert"
                  className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12px] font-medium leading-relaxed text-rose-700"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{designError}</span>
                </div>
              )}

              <div className="mt-4 flex flex-col-reverse gap-2.5 border-t border-slate-100 pt-3.5 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[11.5px] leading-relaxed text-slate-500">
                  Preview and print use the saved design. Save changes to update every card.
                </p>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button
                    variant="ghost"
                    size="md"
                    onClick={resetTerms}
                    disabled={termsDraft === DEFAULT_ID_CARD_TERMS.join('\n')}
                  >
                    Reset terms
                  </Button>
                  <Button
                    size="md"
                    onClick={saveDesign}
                    loading={savingDesign}
                    disabled={!designDirty || Boolean(termsError)}
                  >
                    <Save className="h-4 w-4" aria-hidden="true" />
                    Save design
                  </Button>
                </div>
              </div>
            </div>
          </Card>

          <Card className="p-4 sm:p-5">
            <h3 className="flex items-center gap-2 font-display text-[15px] font-bold text-navy-900">
              <ShieldCheck className="h-4 w-4 text-blue-600" aria-hidden="true" />
              Built into every ID card
            </h3>
            <dl className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {CARD_POINTS.map(({ icon: Icon, title, body }) => (
                <div
                  key={title}
                  className="flex min-w-0 gap-3 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-blue-600 ring-1 ring-slate-200">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <dt className="text-[13px] font-semibold leading-snug text-navy-900">{title}</dt>
                    <dd className="mt-1 text-[12px] leading-relaxed text-slate-500">{body}</dd>
                  </div>
                </div>
              ))}
            </dl>
            <p className="mt-3.5 rounded-xl bg-amber-50/70 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-amber-900">
              Physical note: any printed QR can be photographed. The signed QR and rotating card secret make
              tampering evident and let you revoke a copied card with Reissue QR. Print on matte PVC or card stock
              and reissue immediately if a card is lost.
            </p>
          </Card>
        </div>
      </div>

      {editingMember && (
        <MemberCardModal
          member={editingMember}
          user={user}
          toast={toast}
          onClose={() => setEditingId(null)}
        />
      )}
    </div>
  );
}
