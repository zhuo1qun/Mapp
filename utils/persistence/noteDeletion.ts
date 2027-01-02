import type { Note } from '../../types';
import { deleteImage, deleteSketch, loadProject, loadProjectList } from './storage';

type NoteMediaAssets = {
  images: Set<string>;
  sketches: Set<string>;
};

/** 同一资产可被多个便签复用；删除记录时必须按剩余引用决定是否回收。 */
function collectNoteMediaAssets(notes: Note[]): NoteMediaAssets {
  const images = new Set<string>();
  const sketches = new Set<string>();
  notes.forEach((note) => {
    note.images?.forEach((assetId) => {
      if (assetId.startsWith('img-')) images.add(assetId);
    });
    note.imageRefs?.forEach((ref) => {
      if (ref.assetId.startsWith('img-')) images.add(ref.assetId);
    });
    note.media?.forEach((item) => {
      if (!item.assetId.startsWith('img-')) return;
      if (item.kind === 'sketch') sketches.add(item.assetId);
      else images.add(item.assetId);
    });
    if (note.sketch?.startsWith('img-')) sketches.add(note.sketch);
  });
  return { images, sketches };
}

// 项目副本复用原图。只在有待回收资产时读取项目，且不加载图片内容。
export async function reclaimDeletedNoteMedia(removed: Note[], remaining: Note[]): Promise<void> {
  const candidates = collectNoteMediaAssets(removed);
  const retain = (notes: Note[]) => {
    const used = collectNoteMediaAssets(notes);
    used.images.forEach(id => candidates.images.delete(id));
    used.sketches.forEach(id => candidates.sketches.delete(id));
  };
  const empty = () => !candidates.images.size && !candidates.sketches.size;
  if (empty()) return;
  retain(remaining);
  if (empty()) return;

  // 重新检查已落盘的当前项目，避免漏掉保存期间新增的引用。
  for (const id of await loadProjectList()) {
    const project = await loadProject(id, false);
    if (!project) return;
    retain(project.notes);
    if (empty()) return;
  }
  await Promise.all([
    ...Array.from(candidates.images, deleteImage),
    ...Array.from(candidates.sketches, deleteSketch)
  ]);
}
