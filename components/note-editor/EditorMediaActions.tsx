import { useRef } from 'react';
import { useMessages } from '../../utils/i18n';
import { Camera, Image as ImageIcon, PenTool } from 'lucide-react';
import {
  NOTE_EDITOR_ADD_PILL_ACTIVE,
  NOTE_EDITOR_ADD_PILL_CLASS,
  NOTE_EDITOR_ADD_PILL_IDLE,
  NoteEditorAddPillLabel
} from './addPillStyles';
import type { EditorMedia } from './useEditorMedia';

type Props = Pick<EditorMedia, 'mediaOverlay' | 'setMediaOverlay'> & {
  handleImageUpload: EditorMedia['media']['handleImageUpload'];
  dismissOverlays: () => void;
};

export function EditorMediaActions({ mediaOverlay, setMediaOverlay, handleImageUpload, dismissOverlays }: Props) {
  const msg = useMessages();
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <>
      <div className="flex items-center gap-1 shrink-0">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,.heic,.heif"
          multiple
          className="hidden"
          onChange={(e) => {
            dismissOverlays();
            handleImageUpload(e);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          onClick={() => {
            dismissOverlays();
            fileInputRef.current?.click();
          }}
          className={`${NOTE_EDITOR_ADD_PILL_CLASS} ${NOTE_EDITOR_ADD_PILL_IDLE}`}
          aria-label={msg("添加图片")}
        >
          <NoteEditorAddPillLabel>{msg("+ 图片")}</NoteEditorAddPillLabel>
          <ImageIcon size={14} strokeWidth={2} className="shrink-0" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => {
            dismissOverlays();
            setMediaOverlay('camera');
          }}
          className={`${NOTE_EDITOR_ADD_PILL_CLASS} ${mediaOverlay === 'camera' ? NOTE_EDITOR_ADD_PILL_ACTIVE : NOTE_EDITOR_ADD_PILL_IDLE}`}
          aria-label={msg("拍照")}
        >
          <NoteEditorAddPillLabel>{msg("+ 拍照")}</NoteEditorAddPillLabel>
          <Camera size={14} strokeWidth={2} className="shrink-0" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => {
            dismissOverlays();
            setMediaOverlay('sketch');
          }}
          className={`${NOTE_EDITOR_ADD_PILL_CLASS} ${mediaOverlay === 'sketch' ? NOTE_EDITOR_ADD_PILL_ACTIVE : NOTE_EDITOR_ADD_PILL_IDLE}`}
          aria-label={msg("添加涂鸦")}
        >
          <NoteEditorAddPillLabel>{msg("+ 涂鸦")}</NoteEditorAddPillLabel>
          <PenTool size={14} strokeWidth={2} className="shrink-0" aria-hidden />
        </button>
      </div>
    </>
  );
}
