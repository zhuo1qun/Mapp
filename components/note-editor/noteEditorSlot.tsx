import React, { type CSSProperties } from 'react';
import type { NoteEditorProps } from '../NoteEditor';
import { chromeNoteEditorSlotLayout, type ChromeNoteSlotSpec } from '../ui/ChromeNoteSlot';
import { DeferredNoteEditor } from './DeferredNoteEditor';

// Mapping and Board provide the window. Keep DeferredNoteEditor as the direct
// child so ChromeNoteSlot can retain it during exit and preview transitions.
export function noteEditorSlot(
  compact: boolean,
  surfaceStyle: CSSProperties,
  props: Omit<NoteEditorProps, 'shell'>,
  msg: (key: string) => string = key => key
): ChromeNoteSlotSpec {
  return {
    backdropLabel: msg('关闭编辑器'),
    'aria-label': msg('便签编辑器'),
    ...chromeNoteEditorSlotLayout(compact, surfaceStyle),
    children: <DeferredNoteEditor {...props} shell={false} />
  };
}
