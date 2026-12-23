import { useEffect } from 'react';
import type { Note, Project } from '../../types';
import { decodePoints, isPointCode, pointData, isPointLink } from '../../utils/clipboard/pointCode';
import { isEditablePasteTarget } from '../../utils/clipboard/parseClipboard';
import { buildNewNotesFromProjectJsonRaws } from '../../utils/import/projectDataImport';
import { copyPoints } from '../note-editor/PointShare';

export function usePointClipboard(project: Project | undefined, update: ((p: Project) => void) | undefined,
  editing: boolean, selected: ReadonlySet<string>, after?: (notes: Note[]) => void, anchor?: () => {x:number;y:number}) {
  function pasteCode(text: string) {
    if (!isPointCode(text) || !project || !update || editing) return false;
    try {
      const rows = decodePoints(pointData(text));
      const origin = anchor?.();
      const notes = buildNewNotesFromProjectJsonRaws(rows as Note[], project.notes);
      if (!notes.length) throw Error('没有可添加的新点位');
      if (origin) notes.forEach((n,i) => {
        n.boardX = origin.x - 128 + i % 4 * 306;
        n.boardY = origin.y - 128 + Math.floor(i / 4) * 306;
      });
      if (notes.length > 1 && !confirm('向「' + project.name + '」添加 ' + notes.length + ' 个点位？\n' +
        notes.slice(0,5).map(n => n.text.slice(0,40) || n.coords.lat + ', ' + n.coords.lng).join('\n'))) return true;
      Promise.resolve(update({ ...project, notes: [...project.notes, ...notes] })).then(() => after?.(notes))
        .catch(() => alert('点位保存失败，请重试'));
    } catch (error) { alert(error instanceof SyntaxError ? '点位代码不完整' : (error as Error).message); }
    return true;
  }
  useEffect(() => {
    if (editing || !project) return;
    const paste = (e: ClipboardEvent) => {
      if (e.defaultPrevented || isEditablePasteTarget(e.target)) return;
      if (pasteCode(e.clipboardData?.getData('text/plain') || '')) {
        e.preventDefault(); e.stopImmediatePropagation();
      }
    };
    const copy = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'c' || !selected.size || isEditablePasteTarget(e.target) || window.getSelection()?.toString()) return;
      const notes = project.notes.filter(n => selected.has(n.id));
      if (notes.length) { e.preventDefault(); void copyPoints(notes); }
    };
    window.addEventListener('paste', paste, true);
    window.addEventListener('keydown', copy);
    return () => { window.removeEventListener('paste', paste, true); window.removeEventListener('keydown', copy); };
  });
  useEffect(() => {
    if (!project || editing || !update || typeof location === 'undefined') return;
    const receive = () => {
      const hash = location.hash;
      if (!isPointLink(hash)) return;
      try {
        const [point] = decodePoints(pointData(hash));
        if (confirm('添加到「' + project.name + '」？' + String.fromCharCode(10) + (point.text?.slice(0, 100) || '地图点位'))) pasteCode(hash);
      } catch { alert('无法读取点位，请检查分享链接是否完整。'); }
      history.replaceState(history.state, '', location.pathname + location.search);
    };
    receive();
    window.addEventListener('hashchange', receive);
    return () => window.removeEventListener('hashchange', receive);
  });
  return pasteCode;
}
