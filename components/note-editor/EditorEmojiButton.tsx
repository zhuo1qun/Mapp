import { Suspense, lazy, useRef } from 'react';
import { Minus, Smile } from 'lucide-react';
import {
  NOTE_EDITOR_ADD_PILL_ACTIVE,
  NOTE_EDITOR_ADD_PILL_CLASS,
  NOTE_EDITOR_ADD_PILL_IDLE,
  NoteEditorAddPillLabel
} from './addPillStyles';
import type { EditorSession } from './useEditorSession';
import type { EditorActions } from './useEditorActions';

const LazyEmojiPicker = lazy(async () => {
  const module = await import('./EmojiPicker');
  return { default: module.EmojiPicker };
});

type Props = {
  session: EditorSession;
  openEmojiPicker: EditorActions['openEmojiPicker'];
};

export function EditorEmojiButton({ session, openEmojiPicker }: Props) {
  const { msg, chromeAppearance, showEmojiPicker, setShowEmojiPicker, editorChromeStyle, setEmoji,
    inputEmoji, effectiveEmoji } = session;
  const { emoji } = session.noteState;
  const emojiAnchorRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <div className="relative group">
        <button
          ref={emojiAnchorRef}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (inputEmoji) return;
            openEmojiPicker();
          }}
          disabled={Boolean(inputEmoji)}
          className={`${NOTE_EDITOR_ADD_PILL_CLASS} ${
            showEmojiPicker || effectiveEmoji ? NOTE_EDITOR_ADD_PILL_ACTIVE : NOTE_EDITOR_ADD_PILL_IDLE
          } ${inputEmoji ? 'cursor-default opacity-70' : ''}`}
          aria-label={inputEmoji ? msg("已使用标题第一行输入的 Emoji") : emoji ? msg("更换表情") : msg("添加表情")}
          aria-expanded={showEmojiPicker}
        >
          {effectiveEmoji ? (
            <span className="text-[1.05rem] leading-none select-none" role="img" aria-label={msg("当前表情")}>
              {effectiveEmoji}
            </span>
          ) : (
            <>
              <NoteEditorAddPillLabel expanded={showEmojiPicker}>+ Emoji</NoteEditorAddPillLabel>
              <Smile size={14} strokeWidth={2} className="shrink-0" aria-hidden />
            </>
          )}
        </button>
        {emoji && !inputEmoji ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setEmoji('');
              setShowEmojiPicker(false);
            }}
            className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] flex items-center justify-center bg-red-500 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity z-10 border-0 cursor-pointer shadow-sm hover:bg-red-600"
            data-tooltip="" aria-label={msg("清除表情")}
          >
            <Minus size={11} strokeWidth={2.5} />
          </button>
        ) : null}
        {showEmojiPicker ? (
          <Suspense fallback={null}>
            <LazyEmojiPicker
              isOpen
              anchorRef={emojiAnchorRef}
              onClose={() => setShowEmojiPicker(false)}
              onSelectEmoji={(e) => setEmoji(e)}
              panelChromeStyle={editorChromeStyle}
              chromeAppearance={chromeAppearance}
            />
          </Suspense>
        ) : null}
      </div>
    </>
  );
}
