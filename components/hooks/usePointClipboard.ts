import { useI18n } from '../../utils/i18n';
import { useEffect } from 'react';
import type { Note, Project } from '../../types';
import { decodePoints, isPointCode, pointData } from '../../utils/clipboard/pointCode';
import { isEditablePasteTarget } from '../../utils/clipboard/parseClipboard';
import { buildNewNotesFromProjectJsonRaws } from '../../utils/import/projectDataImport';
import { locationNoteText, parseSingleMapLink } from '../../utils/map/clipboardLocation';
import { copyPoints } from '../../utils/clipboard/copyPoints';

type PasteOptions = {
  after?: (notes: Note[]) => void;
  anchor?: () => { x: number; y: number };
  /** Mapping opens a draft and Board keeps the original link card. Table imports a single map URL here. */
  acceptMapLinks?: boolean;
};

export function usePointClipboard(project: Project | undefined, update: ((p: Project) => void) | undefined,
  editing: boolean, selected: ReadonlySet<string>, { after, anchor, acceptMapLinks }: PasteOptions = {}) {
  const { msg, t } = useI18n();
  function pasteCode(text: string) {
    if (!project || !update || editing || !text) return false;
    const code = isPointCode(text);
    const location = !code && acceptMapLinks ? parseSingleMapLink(text) : null;
    if (!code && !location) return false;
    try {
      const rows = location
        ? [{ coords: location.coords, text: locationNoteText(location) || text.trim() }]
        : decodePoints(pointData(text));
      const origin = anchor?.();
      const notes = buildNewNotesFromProjectJsonRaws(rows as Note[], project.notes);
      if (!notes.length) throw Error('没有可添加的新点位');
      if (origin) notes.forEach((n,i) => {
        n.boardX = origin.x - 128 + i % 4 * 306;
        n.boardY = origin.y - 128 + Math.floor(i / 4) * 306;
      });
      if (notes.length > 1 && !confirm(t(`向「${project.name}」添加 ${notes.length} 个点位？`, `Add ${notes.length} points to “${project.name}”?`) + '\n' +
        notes.slice(0,5).map(n => n.text.slice(0,40) || n.coords.lat + ', ' + n.coords.lng).join('\n'))) return true;
      Promise.resolve(update({ ...project, notes: [...project.notes, ...notes] })).then(() => after?.(notes))
        .catch(() => alert(msg('点位保存失败，请重试')));
    } catch (error) { alert(msg(error instanceof SyntaxError ? '点位代码不完整' : (error as Error).message)); }
    return true;
  }
  useEffect(() => {
    if (editing || !project) return;
    const paste = (e: ClipboardEvent) => {
      if (e.defaultPrevented || isEditablePasteTarget(e.target)) return;
      if (pasteCode(e.clipboardData?.getData('text/plain') || e.clipboardData?.getData('text/uri-list') || '')) {
        e.preventDefault(); e.stopImmediatePropagation();
      }
    };
    const copy = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'c' || !selected.size || isEditablePasteTarget(e.target) || window.getSelection()?.toString()) return;
      const notes = project.notes.filter(n => selected.has(n.id));
      if (notes.length) { e.preventDefault(); void copyPoints(notes); }
    };
    window.addEventListener('paste', paste, { capture: true });
    window.addEventListener('keydown', copy);
    return () => { window.removeEventListener('paste', paste, { capture: true }); window.removeEventListener('keydown', copy); };
  });
  return pasteCode;
}
