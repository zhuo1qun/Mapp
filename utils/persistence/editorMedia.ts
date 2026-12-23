import type { NoteMediaItem } from '../../types';
import { resolveNoteImageRefUrl } from '../media/imageMaskRender';
import { isMediaRefId } from './imageAssetStore';
import { isDisplayableImageSrc } from './mediaDisplay';
import { mediaFieldsFromItems, type PersistedNoteMedia } from './noteMediaSync';
import { loadImage, loadSketch, saveImage, saveSketch } from './storage';

export async function ensureAssetIdForKind(
  displaySrc: string,
  kind: 'image' | 'sketch',
  existingAssetId?: string
): Promise<string> {
  if (existingAssetId && isMediaRefId(existingAssetId)) return existingAssetId;
  if (isMediaRefId(displaySrc)) return displaySrc;
  if (displaySrc.startsWith('data:image/')) {
    return kind === 'sketch' ? saveSketch(displaySrc) : saveImage(displaySrc);
  }
  throw new Error('Cannot resolve asset id');
}

export async function loadAssetOriginal(assetId: string, kind: 'image' | 'sketch'): Promise<string | null> {
  if (kind === 'sketch') {
    return (await loadSketch(assetId)) || (await loadImage(assetId));
  }
  return (await loadImage(assetId)) || (await loadSketch(assetId));
}

export async function resolveEditorMedia(items: readonly NoteMediaItem[]): Promise<string[]> {
  return Promise.all(
    items.map(async (m) => {
      if (m.source?.kind === 'remote') return m.source.url;
      if (!isMediaRefId(m.assetId)) return '';
      try {
        const url = await resolveNoteImageRefUrl({
          assetId: m.assetId,
          variantId: m.variantId,
          variantEnabled: m.variantEnabled
        });
        if (url && isDisplayableImageSrc(url)) return url;
        const original = await (m.kind === 'sketch' ? loadSketch(m.assetId) : loadImage(m.assetId));
        return original && isDisplayableImageSrc(original) ? original : '';
      } catch {
        return '';
      }
    })
  );
}

/** Snapshot the ordered media without mutating live editor items or fetching remote URLs. */
export async function persistDraftMedia(
  items: readonly NoteMediaItem[],
  displaySrcs: readonly string[]
): Promise<PersistedNoteMedia> {
  const persisted: NoteMediaItem[] = [];
  for (const [index, item] of items.entries()) {
    if (item.source?.kind === 'remote') {
      persisted.push(item);
      continue;
    }
    const src = displaySrcs[index] || '';
    let assetId = item.assetId;
    if (!isMediaRefId(assetId) && isDisplayableImageSrc(src)) {
      assetId = await ensureAssetIdForKind(src, item.kind, assetId);
    }
    if (isMediaRefId(assetId)) persisted.push({ ...item, assetId });
  }
  return mediaFieldsFromItems(persisted);
}
