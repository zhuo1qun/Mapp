import { useLayoutEffect, useMemo, useRef, type MutableRefObject } from 'react';
import type { Note } from '../../types';
import { isNoteContentEmpty, submitNoteDraft, type NoteDraftOutcome } from '../../utils/note/draftLifecycle';
import { buildDraftPatch, draftSignature, type EditorDraft } from '../../utils/note/editorDraft';
import { initialEditorMedia, type PersistedNoteMedia } from '../../utils/persistence/noteMediaSync';

export interface NoteDraftHost {
  onClose: () => void;
  onSaveClose?: () => void;
  /** A host may submit before switching records without closing the editor. */
  saveDraftRef?: MutableRefObject<(() => Promise<NoteDraftOutcome>) | null>;
  hasUnsavedChangesRef?: MutableRefObject<boolean>;
  onSave: (note: Partial<Note>) => void | Promise<void>;
  onDelete?: (noteId: string) => void | Promise<void>;
}

type Session = NoteDraftHost & {
  initialNote?: Partial<Note>;
  isOpen: boolean;
  isNewNote: boolean;
  compact: boolean;
  draft: EditorDraft;
  persistMedia: () => Promise<PersistedNoteMedia>;
};

export function useNoteDraft({
  initialNote, isOpen, isNewNote, compact, draft, persistMedia,
  onSave, onDelete, onClose, onSaveClose, saveDraftRef, hasUnsavedChangesRef
}: Session) {
  const baseline = useRef<{ id?: string; signature: string } | null>(null);
  const signature = useMemo(() => draftSignature(draft), [draft]);
  const isDiscardableDraft = isNoteContentEmpty(draft, compact);

  // Freeze the baseline for this open session. Parent updates to the same note
  // must not silently turn a local edit into the new original.
  useLayoutEffect(() => {
    if (!isOpen) baseline.current = null;
    else if (!baseline.current || baseline.current.id !== initialNote?.id) {
      baseline.current = {
        id: initialNote?.id,
        signature: draftSignature({ ...initialNote, media: initialEditorMedia(initialNote).items })
      };
    }
    if (hasUnsavedChangesRef) {
      hasUnsavedChangesRef.current = !!baseline.current && signature !== baseline.current.signature;
    }
  }, [initialNote, isOpen, signature, hasUnsavedChangesRef]);

  async function handleSave(closeAfterSave = true): Promise<NoteDraftOutcome> {
    // Keep the draft and its media from the same render throughout the async save.
    const persisted = await persistMedia();
    const patch = buildDraftPatch(initialNote, draft, persisted, compact);
    const outcome = await submitNoteDraft(patch, { isNewNote, onSave, onDelete });
    if (closeAfterSave) {
      if (outcome === 'discarded') onClose();
      else (onSaveClose ?? onClose)();
    }
    return outcome;
  }

  // Publish only committed renders. Host clicks can read both refs synchronously.
  useLayoutEffect(() => {
    if (saveDraftRef) saveDraftRef.current = () => handleSave(false);
    return () => { if (saveDraftRef) saveDraftRef.current = null; };
  });
  useLayoutEffect(() => () => {
    if (hasUnsavedChangesRef) hasUnsavedChangesRef.current = false;
  }, [hasUnsavedChangesRef]);

  return { isDiscardableDraft, handleSave };
}
