import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ID_CARDS_PER_SHEET,
  arrangeSheetCells,
  buildMemberQrMap,
  cardHtml,
  chunkIdCardEntries,
  idCardCss,
} from '../../lib/idCards';
import { memberCardQrKey } from '../../lib/qr';

/** Injects the scoped CR80 card + A4 sheet styles into the current document once. */
export function IdCardStyles() {
  const css = useMemo(() => idCardCss(), []);
  return <style data-rv-idcards="true">{css}</style>;
}

/**
 * Generates and caches signed QR images per member secret. When a member's
 * name, photo or team changes the cached QR is reused; when their member ID
 * or card salt changes (reissue) a fresh QR is generated. Entries always carry
 * the latest member object so photos and card text update instantly.
 */
export function useIdCardEntries(members) {
  const list = useMemo(() => members || [], [members]);
  const key = list.map((member) => memberCardQrKey(member)).join('|');
  const latest = useRef(list);
  latest.current = list;

  const [qrMap, setQrMap] = useState({});
  const qrMapRef = useRef(qrMap);
  qrMapRef.current = qrMap;
  const [pendingKey, setPendingKey] = useState('');

  useEffect(() => {
    const current = latest.current;
    if (!key || current.length === 0) {
      setPendingKey('');
      return undefined;
    }
    // Reuse QR images already generated for this card secret; only build the
    // missing ones (new selections, rotated salts or edited member IDs).
    const missing = current.filter((member) => !qrMapRef.current[memberCardQrKey(member)]);
    if (missing.length === 0) {
      setPendingKey('');
      return undefined;
    }
    let alive = true;
    setPendingKey(key);
    buildMemberQrMap(missing)
      .then((map) => {
        if (!alive) return;
        setQrMap((prev) => ({ ...prev, ...map }));
        setPendingKey('');
      })
      .catch(() => {
        if (alive) setPendingKey('');
      });
    return () => {
      alive = false;
    };
  }, [key]);

  return useMemo(() => {
    const entries = [];
    for (const member of list) {
      const memberKey = memberCardQrKey(member);
      const qr = qrMap[memberKey];
      if (qr) entries.push({ ...qr, key: memberKey, member });
    }
    return { entries, loading: pendingKey !== '' && entries.length < list.length };
  }, [list, qrMap, pendingKey]);
}

/**
 * A4 preview pages showing the exact markup used for printing. Pages are
 * chunked ten per sheet and, for the back side, column pairs are mirrored so
 * long-edge duplex printing lines every back up with its front.
 */
export function IdCardSheetPreview({ entries, side = 'front', settings = {}, scale = 1 }) {
  const pages = useMemo(() => chunkIdCardEntries(entries, ID_CARDS_PER_SHEET), [entries]);
  return (
    <div className="flex flex-col items-center gap-5">
      {pages.map((page, pageIndex) => {
        const cells = arrangeSheetCells(page, side);
        return (
          <div
            key={`${side}-${pageIndex}`}
            className="rv-id-sheet rv-id-sheet--preview"
            style={scale !== 1 ? { zoom: scale } : undefined}
            aria-label={`ID card ${side} sheet ${pageIndex + 1} of ${pages.length}`}
          >
            {cells.map((entry, index) => (
              <div
                key={entry?.key || `empty-${index}`}
                className={`rv-id-cell${entry ? '' : ' rv-id-cell--empty'}`}
                {...(entry
                  ? { dangerouslySetInnerHTML: { __html: cardHtml(entry, side, settings) } }
                  : {})}
              />
            ))}
          </div>
        );
      })}
    </div>
  );
}
