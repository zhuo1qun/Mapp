import React, { useEffect, useState } from 'react';
import type { Note } from '../../types';
import { parseNoteContent } from '../../utils';
import { useMessages } from '../../utils/i18n';
import { DeleteConfirmDialog, type DeleteConfirmDialogProps } from './DeleteConfirmDialog';

type Props = Pick<DeleteConfirmDialogProps, 'themeColor' | 'panelChromeStyle'> & {
  enabled: boolean;
  notes: Note[];
  selected: ReadonlySet<string>;
  fallbackId?: string | null;
  canDelete?: (note: Note) => boolean;
  editingTitle?: () => boolean;
  onDelete: (ids: string[]) => void;
};

export function SelectionDeleteDialog({
  enabled, notes, selected, fallbackId, canDelete, editingTitle, onDelete, ...chrome
}: Props) {
  const msg = useMessages();
  const [pending, setPending] = useState<string[]>([]);
  useEffect(() => {
    if (!enabled || pending.length || (!selected.size && !fallbackId)) return;
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.repeat || editingTitle?.()) return;
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable ||
          event.target.closest('input, textarea, select, .ProseMirror, [role="dialog"], [data-chrome-window-nested]'))) return;
      const ids = notes.filter(n => selected.has(n.id) && (!canDelete || canDelete(n))).map(n => n.id);
      if (!ids.length && fallbackId) {
        const note = notes.find(n => n.id === fallbackId);
        if (note && (!canDelete || canDelete(note))) ids.push(note.id);
      }
      if (!ids.length) return;
      event.preventDefault();
      event.stopPropagation();
      setPending(ids);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled, pending, selected, fallbackId, notes, canDelete, editingTitle]);

  const single = pending.length === 1;
  return <DeleteConfirmDialog {...chrome}
    open={pending.length > 0}
    variant={single ? 'note' : 'notes-batch'}
    titleHint={single ? parseNoteContent(notes.find(n => n.id === pending[0])?.text || '').title || msg('无标题') : undefined}
    batchCount={pending.length}
    onCancel={() => setPending([])}
    onConfirm={() => {
      setPending([]);
      const ids = new Set(pending);
      const allowed = notes.filter(n => ids.has(n.id) && (!canDelete || canDelete(n)));
      if (allowed.length) onDelete(allowed.map(n => n.id));
    }}
  />;
}
