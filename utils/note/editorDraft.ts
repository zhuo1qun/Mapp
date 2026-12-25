import type { Note, NoteMediaItem } from '../../types';
import { isImageRefCropActive } from '../persistence/mediaDisplay';
import type { PersistedNoteMedia } from '../persistence/noteMediaSync';
import { buildEditorModel, fromEditorModel } from './editorModel';
import { resolveNoteEmoji } from './textEmoji';

export type EditorDraft = Pick<Note,
  'text' | 'emoji' | 'tags' | 'isFavorite' | 'startYear' | 'endYear' | 'imageWidth' | 'imageHeight'
> & { media: NoteMediaItem[] };

// Compare content, not generated drag IDs, preview URLs or transient download state.
export function draftSignature(draft: Partial<EditorDraft>): string {
  return JSON.stringify({
    text: draft.text || '',
    emoji: resolveNoteEmoji(draft.text || '', draft.emoji || ''),
    favorite: draft.isFavorite ?? false,
    tags: draft.tags || [],
    startYear: draft.startYear ?? null,
    endYear: draft.endYear ?? null,
    imageWidth: draft.imageWidth ?? null,
    imageHeight: draft.imageHeight ?? null,
    media: (draft.media || []).map(item => ({
      kind: item.kind,
      assetId: item.assetId,
      source: item.source?.kind === 'remote'
        ? { kind: 'remote', url: item.source.url, cachedAssetId: item.source.cachedAssetId ?? null }
        : item.source?.kind === 'local' ? { kind: 'local' } : null,
      variantId: item.variantId ?? null,
      variantEnabled: item.variantEnabled !== false
    }))
  });
}

/** Build the same flat Note patch for all hosts. Only persisted media enters the patch. */
export function buildDraftPatch(
  initial: Partial<Note> | undefined,
  draft: EditorDraft,
  persisted: PersistedNoteMedia,
  compact: boolean
): Partial<Note> {
  const model = buildEditorModel({
    text: draft.text,
    emoji: compact ? '' : draft.emoji,
    tags: compact ? [] : draft.tags,
    startYear: draft.startYear,
    endYear: draft.endYear,
    images: persisted.images,
    imageRefs: persisted.imageRefs,
    sketch: persisted.sketch,
    id: initial?.id,
    createdAt: initial?.createdAt
  });

  // A leading sticker (or the first image after a sketch) still represents a map pin.
  const firstCrop = isImageRefCropActive(persisted.media[0]) ||
    isImageRefCropActive(draft.media.find(item => item.kind === 'image'));
  return fromEditorModel(model, {
    ...initial,
    ...persisted,
    variant: firstCrop ? 'standard' : initial?.variant || 'standard',
    imageWidth: draft.imageWidth,
    imageHeight: draft.imageHeight,
    isFavorite: draft.isFavorite,
    fontSize: initial?.fontSize ?? 3,
    isBold: false,
    color: '#FFFFFF'
  });
}
