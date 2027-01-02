import { requestSaveSubset } from '../../utils/ui/saveSubset';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { FolderPlus, Trash2, X } from 'lucide-react';
import type { Note } from '../../types';
import { parseNoteContent } from '../../utils';
import { useI18n } from '../../utils/i18n';
import type { NoteSelection } from '../hooks/useNoteSelection';
import { CopySelection } from '../note-editor/PointShare';
import { ChromeFloatingToolbar } from './ChromeFloatingToolbar';
import { DeleteConfirmDialog, type DeleteConfirmDialogProps } from './DeleteConfirmDialog';

type Props = Pick<DeleteConfirmDialogProps, 'themeColor' | 'panelChromeStyle'> & {
  enabled: boolean;
  inline?: boolean;
  notes: Note[];
  selection: NoteSelection;
  canDelete?: (note: Note) => boolean;
  editingTitle?: () => boolean;
  onDelete?: (ids: string[]) => void | Promise<void>;
  onClear?: () => void;
};

const button = 'rounded-lg p-2 hover:bg-black/5 disabled:opacity-40';

export function SelectionActions({
  enabled, inline, notes, selection, canDelete, editingTitle, onDelete, onClear, ...chrome
}: Props) {
  const { msg, t } = useI18n();
  const { selectedNoteIds, clearSelection } = selection;
  const selected = useMemo(() => selectedNoteIds.size
    ? notes.filter(note => selectedNoteIds.has(note.id)) : [], [notes, selectedNoteIds]);
  const [pending, setPending] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled || !selected.length) setPending(current => current.length ? [] : current);
  }, [enabled, selected.length]);
  const allowDelete = !!onDelete && selected.length > 0 && (!canDelete || selected.every(canDelete));

  useEffect(() => {
    if (!enabled || !allowDelete || pending.length) return;
    function onKey(event: KeyboardEvent) {
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      if (event.defaultPrevented || event.isComposing || event.repeat || editingTitle?.()) return;
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable ||
          event.target.closest('input, textarea, select, .ProseMirror, [role="dialog"], [data-chrome-window-nested]'))) return;
      event.preventDefault();
      event.stopPropagation();
      setPending(selected.map(note => note.id));
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled, allowDelete, pending, selected, editingTitle]);

  async function confirm() {
    if (busy || !onDelete || !pending.length) return;
    const ids = new Set(pending);
    const targets = selected.filter(note => ids.has(note.id));
    if (targets.length !== ids.size || (canDelete && !targets.every(canDelete))) {
      setPending([]);
      return;
    }
    setBusy(true);
    setFailed(false);
    try {
      await onDelete(pending);
      selection.filterSelection(id => !ids.has(id));
      setPending([]);
    } catch {
      setFailed(true);
      setPending([]);
    } finally {
      setBusy(false);
    }
  }

  if (!enabled || !selected.length) return null;
  const single = pending.length === 1;
  return <>
    <ChromeFloatingToolbar placement="none" style={chrome.panelChromeStyle} data-mapp-chrome-ui=""
      className={`gap-1! p-1! text-xs ${inline ? 'mb-2' : 'absolute left-1/2 top-[calc(var(--app-safe-top,0px)+4.5rem)] z-[1100] -translate-x-1/2'}`}>
      <span className="px-2 whitespace-nowrap tabular-nums">{msg('已选')} {selected.length}</span>
      <CopySelection className={button} notes={selected} />
      <button type="button" className={button} data-tooltip="" aria-label={msg('另存为项目')}
        onClick={() => requestSaveSubset(selected)}>
        <FolderPlus size={16} />
      </button>
      <button type="button" className={button} data-tooltip="" aria-label={msg('批量删除')}
        disabled={!allowDelete || busy} onClick={() => setPending(selected.map(note => note.id))}>
        <Trash2 size={16} />
      </button>
      <button type="button" className={button} data-tooltip="" aria-label={msg('取消选择')}
        onClick={onClear ?? clearSelection}><X size={16} /></button>
      {failed && <span role="alert">{t('删除失败，请重试', 'Delete failed. Try again.')}</span>}
    </ChromeFloatingToolbar>
    {createPortal(<DeleteConfirmDialog {...chrome} open={pending.length > 0} confirming={busy}
      variant={single ? 'note' : 'notes-batch'}
      titleHint={single ? parseNoteContent(selected.find(n => n.id === pending[0])?.text || '').title || msg('无标题') : undefined}
      batchCount={pending.length} onCancel={() => setPending([])} onConfirm={confirm} />, document.body)}
  </>;
}
