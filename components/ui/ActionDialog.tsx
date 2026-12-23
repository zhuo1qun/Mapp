import React, { useId, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ChromeDialogSurface } from './ChromeDialogSurface';

type ActionDialogProps = React.PropsWithChildren<{
  title: string;
  themeColor: string;
  surfaceStyle: React.CSSProperties;
  confirmLabel: string;
  cancelLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}>;

export function ActionDialog({
  title, themeColor, surfaceStyle, confirmLabel, cancelLabel, busy, onConfirm, onCancel, children
}: ActionDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return createPortal(
    <dialog ref={ref} data-chrome-window-nested="" role="dialog" aria-modal="true"
      aria-labelledby={id} aria-describedby={id + '-detail'}
      className="m-auto w-[calc(100%-2rem)] max-w-sm max-h-[90dvh] overflow-y-auto bg-transparent p-0 backdrop:bg-black/40"
      onKeyDown={event => event.stopPropagation()}
      onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }}
      onClick={event => { event.stopPropagation(); if (!busy && event.target === event.currentTarget) onCancel(); }}>
      <ChromeDialogSurface className="p-5 text-sm chrome-dialog-entering" style={surfaceStyle}>
        <h2 id={id} className="mb-2 text-base font-bold text-gray-900">{title}</h2>
        <div id={id + '-detail'} className="mb-5 space-y-2 leading-relaxed text-gray-600">
          {children}
        </div>
        <div className="flex justify-end gap-2">
          {cancelLabel && <button type="button" className="rounded-xl px-4 py-2 font-semibold text-gray-600 hover:bg-gray-100" onClick={onCancel}>{cancelLabel}</button>}
          <button type="button" className="rounded-xl px-4 py-2 font-semibold text-theme-chrome-fg shadow-sm hover:opacity-90" style={{ backgroundColor: themeColor }} disabled={busy} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </ChromeDialogSurface>
    </dialog>, document.body
  );
}
