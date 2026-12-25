import { useEffect, useMemo, useRef, useState } from 'react';
import {
  LABELS_PER_SHEET,
  buildLabelEntries,
  chunkLabels,
  labelHtml,
  labelKey,
  labelSheetCss,
  normalizeLabelSpec,
} from '../../lib/qr';

/** Injects the shared 30 mm sticker / A4 sheet styles once into the document head. */
export function StickerStyles() {
  const css = useMemo(() => labelSheetCss(), []);
  return <style data-rv-labels="true">{css}</style>;
}

/**
 * Generates QR images for the given label specs (plain items for one shared
 * sticker, or `{ item, unit }` for unique unit-wise stickers). Regenerates
 * whenever an item's salt, code, unit count or unit selection changes.
 */
export function useLabelEntries(specs) {
  const list = useMemo(() => (specs || []).map(normalizeLabelSpec), [specs]);
  const key = list
    .map(({ item, unit }) => `${item.id}:${item.itemCode}:${item.qrSalt}:${unit || ''}`)
    .join('|');
  const latest = useRef(list);
  latest.current = list;
  const [result, setResult] = useState(() => ({ entries: [], loading: list.length > 0 }));

  useEffect(() => {
    let alive = true;
    const current = latest.current;
    if (current.length === 0) {
      setResult({ entries: [], loading: false });
      return undefined;
    }
    setResult({ entries: [], loading: true });
    buildLabelEntries(current)
      .then((entries) => {
        if (alive) setResult({ entries, loading: false });
      })
      .catch(() => {
        if (alive) setResult({ entries: [], loading: false });
      });
    return () => {
      alive = false;
    };
    // `key` captures the identity, code, salt and unit of every label spec.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return result;
}

/** One sticker rendered with the exact markup used by the print sheet. */
export function Sticker({ entry }) {
  const html = useMemo(() => labelHtml(entry), [entry]);
  return (
    <div
      className="rv-sticker-host inline-block max-w-none align-top"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

/**
 * Single-sticker preview scaled to fit its container: comfortable to read on
 * desktop, never wider than the modal on a 320 px phone.
 */
export function StickerPreview({ entry, maxScale = 1.5 }) {
  const wrapRef = useRef(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const update = () => {
      const width = el.clientWidth;
      if (width > 0) setScale(Math.min(maxScale, Math.max(0.7, width / 365)));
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
  }, [maxScale]);

  if (!entry) return null;
  return (
    <>
      <StickerStyles />
      <div ref={wrapRef} className="flex w-full min-w-0 justify-center overflow-hidden">
        <div style={scale !== 1 ? { zoom: scale } : undefined}>
          <Sticker entry={entry} />
        </div>
      </div>
    </>
  );
}

/**
 * A4 preview pages. Labels per page are paged exactly like the printed sheet.
 * `scale` is applied with CSS zoom so the fixed A4 width fits its container.
 */
export function StickerSheetPreview({ entries, scale = 1 }) {
  const pages = useMemo(
    () =>
      chunkLabels(entries, LABELS_PER_SHEET).map((page) =>
        page.map((entry) => ({
          key: entry.key || labelKey({ item: entry.item, unit: entry.unit }),
          html: labelHtml(entry),
        })),
      ),
    [entries],
  );

  return (
    <div className="flex flex-col items-center gap-5">
      {pages.map((page, pageIndex) => (
        <div
          key={pageIndex}
          className="rv-sheet rv-sheet--preview"
          style={scale !== 1 ? { zoom: scale } : undefined}
          aria-label={`Label sheet page ${pageIndex + 1} of ${pages.length}`}
        >
          {page.map((entry) => (
            <div
              key={entry.key}
              className="contents"
              dangerouslySetInnerHTML={{ __html: entry.html }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
