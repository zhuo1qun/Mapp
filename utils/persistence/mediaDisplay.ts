import type { Note, NoteImageRef, NoteMediaItem } from '../../types';
import { isMediaRefId } from './imageAssetStore';

/** 可直接作为 <img src> 的地址（排除资产 id） */
export function isDisplayableImageSrc(src: string | null | undefined): boolean {
  if (!src) return false;
  if (isMediaRefId(src)) return false;
  return (
    src.startsWith('data:image/') ||
    src.startsWith('blob:') ||
    src.startsWith('http://') ||
    src.startsWith('https://')
  );
}

/**
 * 按 media[] 的权威拖拽顺序还原当前已解析的展示地址。
 * legacy images/sketch 只负责承载像素，不再决定照片与涂鸦的先后。
 */
export function noteOrderedDisplayMediaSources(
  note: Pick<Note, 'images' | 'media' | 'sketch'>
): string[] {
  if (!note.media?.length) {
    return [...(note.images || []), note.sketch]
      .filter((src): src is string => isDisplayableImageSrc(src));
  }

  const ordered: string[] = [];
  let imageIndex = 0;
  let usedLegacySketch = false;
  for (const item of note.media) {
    if (item.kind === 'image') {
      const src = note.images?.[imageIndex++];
      if (isDisplayableImageSrc(src)) ordered.push(src!);
      continue;
    }
    // legacy.sketch 是解析后的第一张涂鸦；目前持久化结构只为它保留单独像素槽。
    if (!usedLegacySketch && isDisplayableImageSrc(note.sketch)) {
      ordered.push(note.sketch!);
      usedLegacySketch = true;
    }
  }
  return ordered;
}

/** 媒体引用是否正在使用裁剪/贴纸 Variant 展示 */
export function isImageRefCropActive(
  ref: Pick<NoteImageRef, 'variantId' | 'variantEnabled'> | null | undefined
): boolean {
  return !!ref?.variantId && ref.variantEnabled !== false;
}

export function isMediaItemCropActive(item: NoteMediaItem | null | undefined): boolean {
  return isImageRefCropActive(item);
}

/** 媒体栏第一项是否为有效套索裁剪贴纸（优先 media[0]） */
export function noteHasActiveFirstMediaCrop(
  note: Pick<Note, 'media' | 'imageRefs'>
): boolean {
  if (note.media && note.media.length > 0) {
    return isMediaItemCropActive(note.media[0]);
  }
  return isImageRefCropActive(note.imageRefs?.[0]);
}

/** 标题、正文任一有实际内容时，Board 保持便签卡呈现。 */
export function noteHasBoardTextContent(note: Pick<Note, 'text'>): boolean {
  const text = note.text || '';
  const firstNewline = text.indexOf('\n');
  const rawTitle = firstNewline === -1 ? text : text.slice(0, firstNewline);
  const detail = firstNewline === -1 ? '' : text.slice(firstNewline + 1);
  const title = rawTitle.replace(/^#+\s+/, '').trim();
  return title.length > 0 || detail.trim().length > 0;
}

/** 是否具备可在 Board 上单独呈现的媒体。 */
export function noteHasBoardMedia(
  note: Pick<Note, 'images' | 'imageRefs' | 'media' | 'sketch'>
): boolean {
  return Boolean(
    note.media?.length || note.imageRefs?.length || note.images?.length || note.sketch
  );
}

/**
 * Board 上是否应按媒体贴纸呈现（非文本卡片）。
 * 自动模式按内容决定，手动模式优先。没有媒体时回退到文字卡。
 * 套索裁剪仅决定媒体的像素来源，不改变此判断。
 */
export function noteRendersAsBoardSticker(
  note: Pick<Note, 'text' | 'images' | 'imageRefs' | 'media' | 'sketch' | 'boardPresentation'>
): boolean {
  if (!noteHasBoardMedia(note)) return false;
  if (note.boardPresentation === 'media') return true;
  if (note.boardPresentation === 'summary' || note.boardPresentation === 'detail') return false;
  return !noteHasBoardTextContent(note);
}

/**
 * Mapping 的点位图形按媒体优先：只要记录带有媒体，即以缩略图贴纸呈现。
 * 文本、emoji 和时间仍完整保留在预览卡 / 编辑器中，但不与媒体图钉争夺地图上的主视觉。
 * 这与 Board 的「文本便签优先」规则有意不同，不能复用 `noteRendersAsBoardSticker`。
 */
export function noteRendersAsMapMediaPin(
  note: Pick<Note, 'images' | 'imageRefs' | 'media' | 'sketch'>
): boolean {
  return noteHasBoardMedia(note);
}

/** Mapping「隐藏媒体」时需要完全隐藏的纯媒体记录。Emoji 仍算作点位内容。 */
export function noteIsMapMediaOnly(
  note: Pick<Note, 'text' | 'emoji' | 'images' | 'imageRefs' | 'media' | 'sketch'>
): boolean {
  return noteHasBoardMedia(note) && !noteHasBoardTextContent(note) && !note.emoji;
}

/**
 * 是否仍需从 IndexedDB / Variant 解析展示像素。
 */
export function noteNeedsMediaResolve(note: Note): boolean {
  if (note.media && note.media.length > 0) {
    if (note.media.some((m) => isMediaRefId(m.assetId))) return true;
    return false;
  }
  if ((note.images || []).some(isMediaRefId)) return true;
  if (note.sketch && isMediaRefId(note.sketch)) return true;

  const refs = note.imageRefs || [];
  if (refs.length === 0) return false;

  const images = note.images || [];
  if (images.length < refs.length) return true;
  if (images.some((img) => !isDisplayableImageSrc(img))) return true;
  return false;
}

export function boardPresentationOf(note: Pick<Note, 'boardPresentation' | 'boardSize'>): NonNullable<Note['boardPresentation']> {
  return note.boardPresentation ?? (note.boardSize === 'expanded' ? 'detail' : 'auto');
}
