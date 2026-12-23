import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { NoteDraftOutcome } from '../../utils/note/draftLifecycle';

const saveFailure = '保存失败，草稿已保留，请重试。';

/** Views own selection, placement and motion. Only a completed submission can
 * advance a dirty editor to another row or finish a save-and-close request. */
export function useNoteEditorHost(
  open: boolean,
  noteId: string | undefined,
  finish: (outcome: NoteDraftOutcome) => void
) {
  const saveDraftRef = useRef<(() => Promise<NoteDraftOutcome>) | null>(null);
  const hasUnsavedChangesRef = useRef(false);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<symbol | null>(null);

  useLayoutEffect(() => {
    // A late completion from the previous record must not close a new one.
    if (open) pending.current = null;
    setConfirming(false);
    setSaving(false);
    setError(null);
  }, [open, noteId]);

  useLayoutEffect(() => () => {
    pending.current = null;
  }, []);

  const discard = useCallback(() => {
    if (pending.current) return;
    setConfirming(false);
    finish('discarded');
  }, [finish]);

  const requestOutsideClose = useCallback(() => {
    if (pending.current) return;
    if (hasUnsavedChangesRef.current) setConfirming(true);
    else discard();
  }, [discard]);

  const submit = useCallback(async (complete: (outcome: NoteDraftOutcome) => void) => {
    const save = saveDraftRef.current;
    if (!save || pending.current) return;
    const token = Symbol();
    pending.current = token;
    setSaving(true);
    setError(null);
    let result: NoteDraftOutcome;
    try {
      result = await save();
      if (pending.current !== token) return;
    } catch {
      if (pending.current === token) setError(saveFailure);
      return;
    } finally {
      if (pending.current === token) {
        pending.current = null;
        setSaving(false);
      }
    }
    setConfirming(false);
    complete(result);
  }, []);

  const saveAndClose = () => submit(finish);
  const switchRecord = useCallback((activate: () => void) => {
    if (pending.current) return;
    if (!open || !hasUnsavedChangesRef.current) return activate();
    return submit(activate);
  }, [open, submit]);

  return {
    editorProps: {
      saveDraftRef, hasUnsavedChangesRef, onClose: discard,
      onRequestOutsideClose: requestOutsideClose, onRequestSave: saveAndClose,
      saving, saveError: confirming ? null : error
    },
    switchRecord,
    dialogProps: {
      open: confirming && open, saving, error,
      onCancel: () => setConfirming(false),
      onDiscard: discard,
      onSave: saveAndClose
    }
  };
}

export type EditorControls = ReturnType<typeof useNoteEditorHost>['editorProps'];
